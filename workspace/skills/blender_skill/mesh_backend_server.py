import argparse
import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Dict, Optional
from urllib.parse import urlparse

if __package__ in (None, ''):
    import sys
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from blender_skill.mesh_backend_providers import create_mesh_backend_provider
    from blender_skill.utils import DEFAULT_ALLOWED_ROOT, SkillError, make_error, make_success
else:
    from .mesh_backend_providers import create_mesh_backend_provider
    from .utils import DEFAULT_ALLOWED_ROOT, SkillError, make_error, make_success


class MeshBackendService:
    def __init__(self, workspace_root: Optional[Path] = None) -> None:
        self.workspace_root = (workspace_root or DEFAULT_ALLOWED_ROOT).resolve()
        self.provider = create_mesh_backend_provider(workspace_root=self.workspace_root)
        self.token = os.environ.get('MESH_BACKEND_TOKEN', '').strip()

    def _authorize(self, headers: Any) -> None:
        if not self.token:
            return
        header = headers.get('Authorization', '')
        if header != f'Bearer {self.token}':
            raise SkillError('Unauthorized mesh backend request')

    def health(self) -> Dict[str, Any]:
        return make_success('Mesh backend is available', self.provider.health())

    def generate(self, payload: Dict[str, Any], headers: Any) -> Dict[str, Any]:
        self._authorize(headers)
        return self.provider.generate(payload)


class MeshBackendHandler(BaseHTTPRequestHandler):
    service: MeshBackendService

    def _write_json(self, status: int, payload: Dict[str, Any]) -> None:
        body = json.dumps(payload).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self) -> Dict[str, Any]:
        length = int(self.headers.get('Content-Length', '0') or 0)
        raw = self.rfile.read(length).decode('utf-8') if length else '{}'
        try:
            return json.loads(raw or '{}')
        except json.JSONDecodeError as exc:
            raise SkillError(f'Invalid JSON body: {exc}') from exc

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path == '/health':
            payload = self.service.health()
            self._write_json(200, payload)
            return
        self._write_json(404, make_error('Endpoint not found', code='MESH_BACKEND_NOT_FOUND'))

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path != '/generate':
            self._write_json(404, make_error('Endpoint not found', code='MESH_BACKEND_NOT_FOUND'))
            return
        try:
            payload = self._read_json()
            result = self.service.generate(payload, self.headers)
            self._write_json(200, result)
        except SkillError as exc:
            status = 401 if 'Unauthorized' in str(exc) else 400
            self._write_json(status, make_error(str(exc), code='MESH_BACKEND_REQUEST_FAILED'))
        except Exception as exc:
            self._write_json(500, make_error(f'Mesh backend internal error: {exc}', code='MESH_BACKEND_INTERNAL_ERROR'))

    def log_message(self, format: str, *args: Any) -> None:
        return


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description='Optional 9Lives mesh backend server')
    parser.add_argument('--host', default=os.environ.get('MESH_BACKEND_HOST', '127.0.0.1'))
    parser.add_argument('--port', type=int, default=int(os.environ.get('MESH_BACKEND_PORT', '8787')))
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    service = MeshBackendService()
    MeshBackendHandler.service = service
    server = ThreadingHTTPServer((args.host, args.port), MeshBackendHandler)
    print(json.dumps({'success': True, 'message': 'Mesh backend server started', 'data': {'host': args.host, 'port': args.port, 'provider': service.provider.name}, 'error': None}))
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
