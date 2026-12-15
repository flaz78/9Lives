import unittest
from pathlib import Path
from unittest.mock import patch
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1].parent))

from blender_skill.skill import BlenderSkill


class SkillTests(unittest.TestCase):
    def test_generate_complex_mesh_returns_structured_error_without_backend(self):
        with patch.dict('os.environ', {}, clear=True):
            skill = BlenderSkill()
            result = skill.execute('generate_complex_mesh', {'prompt': 'realistic human statue'})
        self.assertFalse(result['success'])
        self.assertEqual(result['error']['code'], 'BLENDER_MESH_BACKEND_ERROR')
        self.assertTrue(result['error']['details']['backend_optional'])


if __name__ == '__main__':
    unittest.main()
