import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1].parent))

from blender_skill.mesh_backend import MeshGeneratorClient, _is_foreign_host_path


class MeshBackendTests(unittest.TestCase):
    def test_direct_file_path_response(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            root = Path(temp_dir)
            mesh_file = root / 'mesh.glb'
            mesh_file.write_bytes(b'mesh')
            with patch.dict('os.environ', {'MESH_GENERATOR_BASE_URL': 'http://mesh.local'}):
                client = MeshGeneratorClient(workspace_root=root)
                with patch.object(client, '_request_json', return_value={'data': {'file_path': str(mesh_file), 'format': 'glb'}}):
                    result = client.generate_mesh({'prompt': 'statue', 'output_format': 'glb'})
            self.assertTrue(result['success'])
            self.assertEqual(result['data']['mesh_path'], str(mesh_file))

    def test_windows_host_path_with_backslashes_is_detected_as_foreign(self):
        with patch('blender_skill.mesh_backend.os.name', 'posix'):
            self.assertTrue(_is_foreign_host_path('D:\ANTIGRAVITY\9Lives_Raspberry\9lives\workspace\storage\mesh_assets\human_statue.glb'))

    def test_foreign_windows_output_path_is_ignored_for_download_target(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            root = Path(temp_dir)
            with patch.dict('os.environ', {'MESH_GENERATOR_BASE_URL': 'http://mesh.local'}):
                client = MeshGeneratorClient(workspace_root=root)
                with patch('blender_skill.mesh_backend._is_foreign_host_path', return_value=True):
                    output_path = client._resolve_output_path(
                        {'output_path': 'D:\ANTIGRAVITY\9Lives_Raspberry\9lives\workspace\storage\generated\mesh.glb'},
                        'http://mesh.local/files/statue.glb',
                        'glb',
                    )
            self.assertTrue(str(output_path).startswith(str(root)))
            self.assertEqual(output_path.suffix.lower(), '.glb')

    def test_windows_host_path_is_preserved_for_live_import(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            root = Path(temp_dir)
            with patch.dict('os.environ', {'MESH_GENERATOR_BASE_URL': 'http://mesh.local'}):
                client = MeshGeneratorClient(workspace_root=root)
                response = {
                    'data': {
                        'file_path': 'D:\\ANTIGRAVITY\\9Lives_Raspberry\\9lives\\workspace\\storage\\mesh_assets\\human_statue.glb',
                        'format': 'glb',
                    }
                }
                with patch('blender_skill.mesh_backend._is_foreign_host_path', return_value=True):
                    with patch.object(client, '_request_json', return_value=response):
                        result = client.generate_mesh({'prompt': 'realistic human statue', 'output_format': 'glb'})
            self.assertTrue(result['success'])
            self.assertEqual(result['data']['mesh_path'], 'D:\\ANTIGRAVITY\\9Lives_Raspberry\\9lives\\workspace\\storage\\mesh_assets\\human_statue.glb')
            self.assertEqual(result['data']['path_mode'], 'host_passthrough')

    def test_job_response_polls_until_complete(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            root = Path(temp_dir)
            downloaded = root / 'workspace' / 'storage' / 'generated_meshes' / 'mesh_1.glb'
            with patch.dict('os.environ', {'MESH_GENERATOR_BASE_URL': 'http://mesh.local'}):
                client = MeshGeneratorClient(workspace_root=root)
                with patch.object(client, '_request_json', side_effect=[{'job_id': 'abc', 'status': 'queued'}]):
                    with patch.object(client, '_wait_for_job', return_value={'mesh_path': str(downloaded), 'format': 'glb', 'job_id': 'abc'}):
                        result = client.generate_mesh({'prompt': 'person', 'output_format': 'glb'})
            self.assertTrue(result['success'])
            self.assertEqual(result['data']['job_id'], 'abc')


if __name__ == '__main__':
    unittest.main()
