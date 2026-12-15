import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1].parent))

from blender_skill.schema import validate_action_payload


class GeneratorSchemaTests(unittest.TestCase):
    def test_generate_complex_mesh_validation(self):
        payload = validate_action_payload('generate_complex_mesh', {
            'prompt': 'realistic marble david statue',
            'output_format': 'glb',
            'realism': 0.95,
        })
        self.assertEqual(payload['output_format'], 'glb')
        self.assertEqual(payload['prompt'], 'realistic marble david statue')

    def test_generate_and_import_mesh_validation(self):
        payload = validate_action_payload('generate_and_import_mesh', {
            'prompt': 'realistic seated human figure',
            'output_format': 'obj',
            'project_path': 'workspace/storage/blender/projects/test.blend',
            'save_path': 'workspace/storage/blender/projects/test.blend',
            'refinement': {
                'target_name': 'generated',
                'subdivision_levels': 2,
                'shade_smooth': True,
            }
        })
        self.assertEqual(payload['output_format'], 'obj')
        self.assertEqual(payload['refinement']['subdivision_levels'], 2)


if __name__ == '__main__':
    unittest.main()
