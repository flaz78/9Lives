"""Single-use Python runner. Docker restarts the container after each job."""
import json
import os
import resource
import socket
import subprocess
import sys
import tempfile

path = "/run/coding/python.sock"
if os.path.exists(path):
    os.unlink(path)
server = socket.socket(socket.AF_UNIX)
server.bind(path)
server.listen(1)
conn, _ = server.accept()
server.close()
conn.settimeout(4)
source = conn.makefile("rb").readline(65537)
code = json.loads(source)["code"]
if not isinstance(code, str) or len(source) > 65536:
    sys.exit(1)

def restrict():
    resource.setrlimit(resource.RLIMIT_CPU, (3, 3))
    resource.setrlimit(resource.RLIMIT_AS, (96 << 20, 96 << 20))
    resource.setrlimit(resource.RLIMIT_FSIZE, (32768, 32768))
    resource.setrlimit(resource.RLIMIT_NPROC, (1, 1))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))

with tempfile.TemporaryFile() as output:
    proc = subprocess.Popen([sys.executable, "-IBu", "-"], cwd="/tmp",
                            user=65534, group=65534, extra_groups=[],
                            stdin=subprocess.PIPE, stdout=output, stderr=output,
                            env={}, preexec_fn=restrict)
    try:
        proc.communicate(code.encode(), timeout=5)
        status = str(proc.returncode)
    except subprocess.TimeoutExpired:
        proc.kill()
        proc.wait()
        status = "timeout"
    output.seek(0)
    conn.sendall(("Exit " + status + "\n").encode() + output.read(32768))
conn.close()
