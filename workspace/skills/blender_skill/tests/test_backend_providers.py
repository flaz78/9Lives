import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1].parent))

from blender_skill.mesh_backend_providers import AssetLibraryMeshProvider


class BackendProviderTests(unittest.TestCase):
    def test_asset_library_provider_selects_best_match(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            root = Path(temp_dir)
            library = root / 'assets'
            library.mkdir(parents=True, exist_ok=True)

            chair = library / 'modern_armchair.glb'
            chair.write_bytes(b'chair')
            (library / 'modern_armchair.glb.json').write_text(json.dumps({'tags': ['chair', 'armchair', 'furniture'], 'realistic': True, 'complexity': 7}), encoding='utf-8')

            statue = library / 'marble_statue.glb'
            statue.write_bytes(b'statue')
            (library / 'marble_statue.glb.json').write_text(json.dumps({'tags': ['statue', 'marble', 'human'], 'realistic': True, 'complexity': 9}), encoding='utf-8')

            with patch.dict('os.environ', {'MESH_ASSET_LIBRARY_DIRS': str(library)}):
                provider = AssetLibraryMeshProvider(workspace_root=root)
                result = provider.generate({'prompt': 'realistic marble human statue', 'output_format': 'glb'})

            self.assertTrue(result['success'])
            self.assertEqual(result['data']['provider'], 'asset_library')
            self.assertTrue(Path(result['data']['file_path']).exists())
            self.assertEqual(Path(result['data']['source_asset_path']).name, 'marble_statue.glb')


if __name__ == '__main__':
    unittest.main()
