"""Networkless attachment parser. Only bytes and a format cross the Unix socket."""
import base64, io, json, os, re, resource, socketserver, subprocess, sys, tempfile, zipfile
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from defusedxml import ElementTree as XML
from PIL import Image, ImageOps

MAX=10*1024*1024
Image.MAX_IMAGE_PIXELS=16000000

def check(ok):
    if not ok: raise ValueError('invalid document')

def command(*args):
    with open('output','wb') as out:
        subprocess.run(args,stdout=out,stderr=subprocess.DEVNULL,timeout=22,check=True)
    return Path('output').read_bytes()[:400000].decode('utf8','replace')

def image(filename):
    with Image.open(filename) as pic:
        check(pic.width*pic.height<=16000000)
        pic=ImageOps.exif_transpose(pic)
        pic.thumbnail((2000,2000))
        pic.convert('RGB').save('page.png')
        text=command('tesseract','page.png','stdout','-l','ita+eng')
        pic.thumbnail((1250,1250))
        buf=io.BytesIO()
        pic.convert('RGB').save(buf,'JPEG',quality=82)
        return text,base64.b64encode(buf.getvalue()).decode()

def office(data,ext):
    z=zipfile.ZipFile(io.BytesIO(data))
    check(len(z.infolist())<=3000 and sum(i.file_size for i in z.infolist())<=32000000)
    def xml(n):
        check(z.getinfo(n).file_size<=14000000)
        return XML.fromstring(z.read(n))
    names=z.namelist()
    def ordered(pat):
        return sorted([n for n in names if re.fullmatch(pat,n)],key=lambda n:int(re.search(r'\d+',n)[0]))
    def text(node):
        return ''.join(t.text or '' for t in node.iter() if t.tag.rsplit('}',1)[-1]=='t')
    if ext in ('docx','pptx'):
        parts=(['word/document.xml']+ordered(r'word/(?:header|footer)\d+\.xml') if ext=='docx'
               else ordered(r'ppt/slides/slide\d+\.xml'))
        for n in parts:
            if ext=='pptx': yield 'Slide '+re.search(r'\d+',n)[0]
            for p in xml(n).iter():
                if p.tag.rsplit('}',1)[-1]=='p': yield text(p)
        return
    shared=[text(x) for x in xml('xl/sharedStrings.xml')] if 'xl/sharedStrings.xml' in names else []
    sheets=ordered(r'xl/worksheets/sheet\d+\.xml')
    labels=[s.get('name') for s in xml('xl/workbook.xml').findall('.//{*}sheet')] if 'xl/workbook.xml' in names else []
    for i,n in enumerate(sheets):
        yield 'Foglio '+(labels[i] if i<len(labels) else str(i+1))
        for row in xml(n).iterfind('.//{*}row'):
            values=[]
            for c in row.findall('{*}c'):
                val=c.findtext('{*}v') or ''
                if c.get('t')=='s': val=shared[int(val)]
                elif c.get('t')=='inlineStr': val=text(c)
                elif not val and c.find('{*}f') is not None: val='='+str(c.findtext('{*}f'))
                values.append(c.get('r','')+'='+val[:2048])
                check(len(values)<=2048)
            yield ' | '.join(values)

def parse(ext,data):
    name='input.'+ext
    Path(name).write_bytes(data)
    if ext in ('docx','pptx','xlsx'):
        lines=[]; size=0
        for line in office(data,ext):
            if line.strip():
                lines.append(line)
                size+=len(line)+1
                if size>80000: break
        return '\n'.join(lines),None
    if ext=='xls':
        import xlrd
        book=xlrd.open_workbook(file_contents=data,on_demand=True)
        return '\n'.join(s.name+'\n'+'\n'.join(' | '.join(map(str,s.row_values(i))) for i in range(min(s.nrows,2000))) for s in book.sheets()[:20]),None
    if ext in ('doc','ppt'):
        return command('antiword' if ext=='doc' else 'catppt',name),None
    if ext=='pdf':
        content=command('pdftotext','-layout','-f','1','-l','100',name,'-')
        pages=content.split('\f')
        if not pages[-1].strip(): pages.pop()
        count=0
        for i,page in enumerate(pages):
            if not page.strip() and count<5:
                count+=1
                command('pdftoppm','-singlefile','-scale-to','1600','-f',str(i+1),'-l',str(i+1),'-png',name,'scan')
                pages[i]=image('scan.png')[0]
        if len(pages)>5 and count==5: pages.append('[OCR limitato a 5 pagine]')
        if len(pages)>=100: pages.append('[PDF limitato a 100 pagine]')
        return '\n'.join('Pagina '+str(i+1)+'\n'+x for i,x in enumerate(pages) if x.strip()),None
    if ext in ('png','jpg','jpeg','gif','webp','tiff','tif','bmp'): return image(name)
    if ext in ('md','txt','csv','tsv','json','xml','log','markdown'):
        if data.startswith((b'\xff\xfe',b'\xfe\xff')): return data.decode('utf-16'),None
        check(b'\x00' not in data)
        try: return data.decode('utf-8-sig'),None
        except UnicodeDecodeError: return data.decode('cp1252'),None
    raise ValueError()

def limits():
    for k,v in [(resource.RLIMIT_AS,384<<20),(resource.RLIMIT_FSIZE,24<<20),(resource.RLIMIT_CPU,35)]:
        resource.setrlimit(k,(v,v))

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def do_POST(self):
        try:
            self.connection.settimeout(8)
            n=int(self.headers['content-length'])
            check(0<n<=MAX and re.fullmatch('/[a-z0-9]{1,10}',self.path))
            data=self.rfile.read(n)
            check(len(data)==n)
            with tempfile.TemporaryDirectory() as work:
                raw=subprocess.run([sys.executable,'-B',os.path.abspath(__file__),self.path[1:]],input=data,cwd=work,
                    stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=60,check=True).stdout
            self.send_response(200);self.end_headers();self.wfile.write(raw)
        except Exception:
            self.send_response(422);self.end_headers()

if __name__=='__main__':
    if len(sys.argv)>1:
        limits()
        text,preview=parse(sys.argv[1],sys.stdin.buffer.read(MAX+1))
        check(text.strip() or preview)
        print(json.dumps(dict(text=text[:80000],truncated=len(text)>80000,preview=preview)))
    else:
        check(os.getuid()!=0 and set(os.listdir('/sys/class/net'))<={'lo'})
        os.umask(0o077)
        path='/ipc/read.sock'
        Path(path).unlink(missing_ok=True)
        with socketserver.UnixStreamServer(path,Handler) as server: server.serve_forever()
