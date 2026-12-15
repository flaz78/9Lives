import argparse
import json
import sys
from pathlib import Path
from typing import Any, Dict, Optional

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from blender_skill.blender_runner import run_cli_action
    from blender_skill.mesh_backend import MeshGeneratorClient
    from blender_skill.schema import validate_action_payload
    from blender_skill.utils import DEFAULT_ALLOWED_ROOT, SkillError, make_error
else:
    from .blender_runner import run_cli_action
    from .mesh_backend import MeshGeneratorClient
    from .schema import validate_action_payload
    from .utils import DEFAULT_ALLOWED_ROOT, SkillError, make_error


class BlenderSkill:
    def __init__(self) -> None:
        self.workspace_root = DEFAULT_ALLOWED_ROOT

    def _generate_complex_mesh(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        client = MeshGeneratorClient(workspace_root=self.workspace_root)
        return client.generate_mesh(payload)

    def _generate_and_import_mesh(self, payload: Dict[str, Any], blender_executable: Optional[str]) -> Dict[str, Any]:
        generated = self._generate_complex_mesh(payload)
        mesh_path = generated["data"]["mesh_path"]
        mesh_format = generated["data"]["format"]

        current_project = payload.get("save_path") or payload.get("project_path")
        import_payload: Dict[str, Any] = {
            "input_path": mesh_path,
            "format": mesh_format,
            "project_path": payload.get("project_path"),
            "save_path": payload.get("save_path"),
            "timeout_seconds": payload.get("timeout_seconds", 600),
        }
        imported = run_cli_action("import_asset", import_payload, blender_executable=blender_executable)
        if not imported.get("success"):
            return imported

        imported_objects = imported.get("data", {}).get("imported_objects", [])
        active_project = payload.get("save_path") or payload.get("project_path") or current_project

        if payload.get("refinement") and imported_objects:
            refinement_payload = {
                "project_path": active_project,
                "save_path": payload.get("save_path") or active_project,
                "refinement": {
                    **payload["refinement"],
                    "target_names": imported_objects,
                },
                "timeout_seconds": payload.get("timeout_seconds", 600),
            }
            refined = run_cli_action("refine_mesh", refinement_payload, blender_executable=blender_executable)
            if not refined.get("success"):
                return refined

        if payload.get("material") and imported_objects:
            for object_name in imported_objects:
                material_payload = {
                    "project_path": active_project,
                    "save_path": payload.get("save_path") or active_project,
                    "object_name": object_name,
                    "material": payload["material"],
                    "timeout_seconds": payload.get("timeout_seconds", 600),
                }
                material_result = run_cli_action("assign_material", material_payload, blender_executable=blender_executable)
                if not material_result.get("success"):
                    return material_result

        render_result = None
        if payload.get("render"):
            render_payload = {
                "project_path": active_project,
                "save_path": payload.get("save_path") or active_project,
                "render": payload["render"],
                "timeout_seconds": payload.get("timeout_seconds", 600),
            }
            render_result = run_cli_action("render_still", render_payload, blender_executable=blender_executable)
            if not render_result.get("success"):
                return render_result

        return {
            "success": True,
            "message": "Complex mesh generated and imported into Blender",
            "data": {
                "mesh_path": mesh_path,
                "format": mesh_format,
                "imported_objects": imported_objects,
                "project_path": active_project,
                "render_output_path": render_result.get("data", {}).get("output_path") if render_result else None,
                "generator": generated.get("data", {}),
                "import": imported.get("data", {}),
            },
            "error": None,
        }

    def execute(self, action: str, payload: Dict[str, Any], blender_executable: Optional[str] = None) -> Dict[str, Any]:
        try:
            normalized_payload = validate_action_payload(action, payload)
        except SkillError as exc:
            return make_error(str(exc), code="BLENDER_VALIDATION_ERROR")

        try:
            if action == "generate_complex_mesh":
                return self._generate_complex_mesh(normalized_payload)
            if action == "generate_and_import_mesh":
                return self._generate_and_import_mesh(normalized_payload, blender_executable)

            return run_cli_action(action, normalized_payload, blender_executable=blender_executable)
        except SkillError as exc:
            return make_error(
                str(exc),
                code="BLENDER_MESH_BACKEND_ERROR",
                details={
                    "action": action,
                    "backend_optional": True,
                },
            )


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="9Lives Blender skill CLI")
    parser.add_argument("--action", required=True, help="Action to execute")
    parser.add_argument("--payload-json", default="{}", help="JSON payload string")
    parser.add_argument("--blender-executable", default=None, help="Optional Blender executable path")
    return parser.parse_args()


def main() -> int:
    args = parse_args()

    try:
        payload = json.loads(args.payload_json)
    except json.JSONDecodeError as exc:
        result = make_error(f"Invalid JSON payload: {exc}", code="BLENDER_INVALID_JSON")
        print(json.dumps(result))
        return 1

    skill = BlenderSkill()
    result = skill.execute(args.action, payload, blender_executable=args.blender_executable)
    print(json.dumps(result))
    return 0 if result.get("success") else 1


if __name__ == "__main__":
    raise SystemExit(main())
