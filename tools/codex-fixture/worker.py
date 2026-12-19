import hashlib
"""One-shot private Unix socket worker. Launch only in a dedicated no-network container."""
import json
import os
from pathlib import Path
import re
import select
import signal
import socket
import subprocess
import tempfile
import time

VERSION = 'codex-cli 0.179.0'


def isolated():
    status = Path('/proc/self/status').read_text()
    if (os.geteuid() == 0 or 'CapEff:\t0000000000000000' not in status or
            'NoNewPrivs:\t1' not in status or len(Path('/proc/net/route').read_text().splitlines()) != 1):
        raise RuntimeError('Isolation required')
    for _, name in socket.if_nameindex():
        if name != 'lo' and int(Path('/sys/class/net', name, 'flags').read_text(), 16) & 1:
            raise RuntimeError('Network interface enabled')


def execute(conn, prompt, model, port, root):
    isolated()
    with open('/codex','rb') as binary:
        if hashlib.file_digest(binary,'sha256').hexdigest() != 'edfc602904a8b44824d8741ee1c38574ba880734157e17181de72aa56deac316':
            raise RuntimeError('Unexpected Codex binary')
    if not re.fullmatch(r'[A-Za-z0-9._:-]{1,100}', model) or not 1 <= port <= 65535:
        raise ValueError()
    home = root.parent / 'home'
    home.mkdir(mode=0o700)
    env = dict(HOME=str(home), CODEX_HOME=str(home), PATH='/usr/bin:/bin', LANG='C.UTF-8')
    version = subprocess.check_output(['/codex','--version'], env=env, text=True, timeout=5).strip()
    if version != VERSION:
        raise RuntimeError('Version mismatch')
    conn.sendall((json.dumps(dict(type='version',version=version))+'\n').encode())
    (home/'config.toml').write_text(f"""
model_provider = "isolated"
model = "{model}"
web_search = "disabled"
[analytics]
enabled = false
[model_providers.isolated]
name = "isolated"
base_url = "http://127.0.0.1:{port}/v1"
wire_api = "responses"
""")
    proc = subprocess.Popen(['/codex','exec','--json','--ephemeral','--skip-git-repo-check',
                             '--sandbox','read-only','-'], cwd=root, env=env, stdin=subprocess.PIPE,
                            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, start_new_session=True, bufsize=0)
    try:
        deadline = time.monotonic()+120
        with proc.stdin:
            data = prompt.encode()
            while data:
                data = data[proc.stdin.write(data):]
        total = 0
        while time.monotonic()<deadline:
            ready = select.select([conn,proc.stdout],[],[],1)[0]
            if conn in ready:
                raise RuntimeError('Cancelled')
            if proc.stdout in ready:
                data = proc.stdout.read(65536)
                if not data:
                    if proc.wait(timeout=3):
                        raise RuntimeError('Execution failed')
                    return
                total += len(data)
                if total > 1048576:
                    raise RuntimeError('Event limit')
                conn.sendall(data)
        raise TimeoutError()
    finally:
        if proc.poll() is None:
            os.killpg(proc.pid, signal.SIGKILL)
            proc.wait()


def main():
    isolated()
    os.umask(0o077)
    path = Path('/engine/codex.sock')
    path.unlink(missing_ok=True)
    with socket.socket(socket.AF_UNIX) as server:
        server.bind(str(path))
        server.listen(1)
        conn, _ = server.accept()
        with conn, tempfile.TemporaryDirectory(dir='/work') as tmp:
            conn.settimeout(10)
            try:
                line = conn.makefile('rb').readline(32769)
                if len(line)>32768 or not line.endswith(b'\n'):
                    raise ValueError()
                request = json.loads(line)
                root = Path(tmp)/'repo'
                root.mkdir()
                execute(conn,request['prompt'],request['model'],int(os.environ['RESPONSES_PORT']),root)
            except Exception:
                conn.sendall(b'{"type":"error"}\n')


if __name__ == '__main__':
    main()
