import json, socket, subprocess, tempfile, time
from pathlib import Path
with tempfile.TemporaryDirectory() as d:
    path=d+'/python.sock'
    script=Path('tools/coding.py').read_text().replace('/run/coding/python.sock',path)
    for code,expected in [('import os;print(os.getuid(),6*7)',b'65534 42'),('import time;time.sleep(8)',b'timeout'),('print("x"*50000)',b'Exit')]:
        p=subprocess.Popen(['python3','-IB','-c',script])
        with socket.socket(socket.AF_UNIX) as s:
            for i in range(100):
                try:
                    s.connect(path)
                    break
                except OSError: time.sleep(.02)
            s.sendall(json.dumps(dict(code=code)).encode()+b'\n')
            data=s.makefile('rb').read()
            print(len(data),data[:32])
            assert expected in data and len(data)<32800 and p.wait()==0
