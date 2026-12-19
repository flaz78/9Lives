"""Fixed operations only. Never interpret client-provided code."""
import contextlib
import json
import os
import socket
import stat
import sys
import uuid

FLAGS = os.O_DIRECTORY | os.O_NOFOLLOW | os.O_RDONLY


def component(name):
    if (not name or name in ('.', '..') or '/' in name or '\\' in name
            or ':' in name or any(ord(c) < 32 for c in name)):
        raise ValueError()
    return name


@contextlib.contextmanager
def directory(folder, create):
    fd = os.open('/storage', FLAGS)
    try:
        for part in ([] if folder == '.' else folder.split('/')):
            component(part)
            if create:
                with contextlib.suppress(FileExistsError):
                    os.mkdir(part, 0o700, dir_fd=fd)
            child = os.open(part, FLAGS, dir_fd=fd)
            os.close(fd)
            fd = child
        yield fd
    finally:
        os.close(fd)


def regular(fd, name):
    info = os.stat(name, dir_fd=fd, follow_symlinks=False)
    if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
        raise ValueError()


def perform(tool, args):
    folder = args.get('subDir', '.')
    with directory(folder, tool == 'filesystem.saveFile') as fd:
        if tool == 'filesystem.list':
            items = []
            with os.scandir(fd) as entries:
                for entry in entries:
                    if entry.is_symlink():
                        continue
                    items.append(dict(name=entry.name, path=os.path.join(folder, entry.name),
                                      type='directory' if entry.is_dir(follow_symlinks=False) else 'file'))
                    if len(items) > 1000:
                        raise ValueError()
            return dict(subDir=folder, items=items)
        name = component(args['oldName'] if tool == 'filesystem.renameFile' else args['fileName'])
        if tool == 'filesystem.saveFile':
            with contextlib.suppress(FileNotFoundError):
                regular(fd, name)
            tmp = '.write-' + uuid.uuid4().hex
            handle = os.open(tmp, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW, 0o600, dir_fd=fd)
            try:
                with os.fdopen(handle, 'w', encoding='utf8') as output:
                    output.write(args['content'])
                os.replace(tmp, name, src_dir_fd=fd, dst_dir_fd=fd)
            finally:
                with contextlib.suppress(FileNotFoundError):
                    os.unlink(tmp, dir_fd=fd)
        elif tool == 'filesystem.renameFile':
            regular(fd, name)
            dest = component(args['newName'])
            with contextlib.suppress(FileNotFoundError):
                regular(fd, dest)
            os.rename(name, dest, src_dir_fd=fd, dst_dir_fd=fd)
            name = dest
        elif tool == 'filesystem.deleteFile':
            regular(fd, name)
            os.unlink(name, dir_fd=fd)
            return dict(success=True)
        else:
            raise ValueError()
        return dict(success=True, path=os.path.join(folder, name))


def serve():
    path = '/ipc/storage.sock'
    with contextlib.suppress(FileNotFoundError):
        os.unlink(path)
    with socket.socket(socket.AF_UNIX) as server:
        server.bind(path)
        server.listen(8)
        while True:
            conn, _ = server.accept()
            with conn:
                conn.settimeout(5)
                try:
                    with conn.makefile('rb') as stream:
                        line = stream.readline(4194305)
                    if len(line) > 4194304 or not line.endswith(b'\n'):
                        raise ValueError()
                    message = json.loads(line)
                    result = perform(message['tool'], message['args'])
                except Exception:
                    result = {'error': 'Storage operation rejected'}
                with contextlib.suppress(OSError):
                    conn.sendall(json.dumps(result).encode())


def test():
    assert os.getuid() != 0
    assert len(open('/proc/net/route').read().splitlines()) == 1
    for _, interface in socket.if_nameindex():
        if interface != 'lo':
            assert not int(open('/sys/class/net/' + interface + '/flags').read(), 16) & 1
    assert 'CapEff:\t0000000000000000' in open('/proc/self/status').read()
    fixture = dict(fileName='a', content='fixture', subDir='safe')
    perform('filesystem.saveFile', fixture)
    os.symlink('/tmp', '/storage/link')
    for folder in ('../tmp', '/tmp', 'link', 'safe/../../tmp'):
        try:
            perform('filesystem.saveFile', dict(fixture, subDir=folder))
        except (ValueError, OSError):
            continue
        raise AssertionError(folder)
    perform('filesystem.renameFile', dict(subDir='safe', oldName='a', newName='b'))
    assert perform('filesystem.list', dict(subDir='safe'))['items'][0]['name'] == 'b'
    perform('filesystem.deleteFile', dict(subDir='safe', fileName='b'))
    print('storage fixture passed')


if __name__ == '__main__':
    os.umask(0o077)
    test() if '--test' in sys.argv else serve()
