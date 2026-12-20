from PIL import Image,ImageDraw,ImageFont
from pathlib import Path
import tempfile, io, os, zipfile, subprocess,json

def test(ext,data,needle):
    with tempfile.TemporaryDirectory() as work:
        result=subprocess.run(['/usr/bin/python3','-B','/reader.py',ext],cwd=work,input=data,capture_output=True)
        if needle:
            assert result.returncode==0 and needle in json.loads(result.stdout)['text'],(ext,result.stderr[-220:],result.stdout[:90])
        else: assert result.returncode!=0
        print('PASS',ext)

def archive(files):
    stream=io.BytesIO()
    with zipfile.ZipFile(stream,'w',zipfile.ZIP_DEFLATED) as z:
        for name,value in files.items(): z.writestr(name,value)
    return stream.getvalue()

test('docx',archive({'word/document.xml':'<doc><p><t>DOCUMENTO</t></p></doc>'}),'DOCUMENTO')
test('pptx',archive({'ppt/slides/slide2.xml':'<slide><p><t>SLIDE</t></p></slide>'}),'SLIDE')
test('xlsx',archive({'xl/worksheets/sheet1.xml':'<sheet><row><c r="A1"><v>123456</v></c></row></sheet>'}),'A1=123456')
test('md',b'# File test','File test')
test('csv',b'name,amount\nitem,234','234')
test('docx',b'bad',None)
test('docx',archive({'word/document.xml':'<!DOCTYPE foo [<!ENTITY x "x">]><doc><p><t>&x;</t></p></doc>'}),None)
pic=Image.new('RGB',(1100,300),'white')
ImageDraw.Draw(pic).text((65,70),'DOCUMENTO TEST',fill='black',font=ImageFont.truetype('/usr/share/fonts/truetype/freefont/FreeMono.ttf',84))
for fmt in ('PNG','JPEG','PDF'):
    data=io.BytesIO()
    pic.save(data,fmt)
    test(fmt.lower(),data.getvalue(),'DOCUMENTO')
