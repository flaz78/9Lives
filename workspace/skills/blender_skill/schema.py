from copy import deepcopy
from typing import Any, Dict

from .utils import SkillError, coerce_float_tuple, coerce_number


SUPPORTED_OBJECT_TYPES = {"cube", "sphere", "cylinder", "plane", "cone", "torus", "text"}
SUPPORTED_LIGHT_TYPES = {"point", "sun", "area", "spot"}
SUPPORTED_RENDER_ENGINES = {"BLENDER_EEVEE", "EEVEE", "CYCLES"}
SUPPORTED_IMPORT_FORMATS = {"obj", "glb", "gltf"}
SUPPORTED_EXPORT_FORMATS = {"obj", "glb", "gltf", "fbx"}
SUPPORTED_COMPLEX_OUTPUT_FORMATS = {"obj", "glb", "gltf"}
SUPPORTED_MODIFY_OPERATIONS = {
    "move",
    "rotate",
    "scale",
    "delete",
    "duplicate",
    "rename",
    "set_origin",
    "parent",
}


def _require_string(payload: Dict[str, Any], field_name: str) -> str:
    value = payload.get(field_name)
    if not isinstance(value, str) or not value.strip():
        raise SkillError(f"'{field_name}' must be a non-empty string")
    return value.strip()


def _normalize_material(material: Dict[str, Any]) -> Dict[str, Any]:
    normalized = deepcopy(material)
    if "base_color" in normalized:
        normalized["base_color"] = coerce_float_tuple(normalized["base_color"], "base_color", 4)
    if "emission_color" in normalized:
        normalized["emission_color"] = coerce_float_tuple(normalized["emission_color"], "emission_color", 4)
    for field_name in ("metallic", "roughness", "transmission", "emission_strength", "ior"):
        if field_name in normalized:
            normalized[field_name] = coerce_number(normalized.get(field_name), field_name)
    return normalized


def _normalize_transform(payload: Dict[str, Any]) -> Dict[str, Any]:
    normalized = deepcopy(payload)
    for field_name in ("location", "rotation", "scale", "dimensions"):
        if field_name in normalized:
            normalized[field_name] = coerce_float_tuple(normalized.get(field_name), field_name, 3)
    return normalized


def _normalize_object_spec(payload: Dict[str, Any]) -> Dict[str, Any]:
    normalized = _normalize_transform(payload)
    object_type = _require_string(normalized, "type").lower()
    if object_type not in SUPPORTED_OBJECT_TYPES:
        raise SkillError(f"Unsupported object type '{object_type}'")
    normalized["type"] = object_type
    normalized["name"] = _require_string(normalized, "name")
    if object_type == "text":
        normalized["text"] = str(normalized.get("text", "Text"))
    if "material" in normalized:
        if not isinstance(normalized["material"], dict):
            raise SkillError("'material' must be an object")
        normalized["material"] = _normalize_material(normalized["material"])
    return normalized


def _normalize_light_spec(payload: Dict[str, Any]) -> Dict[str, Any]:
    normalized = _normalize_transform(payload)
    light_type = _require_string(normalized, "type").lower()
    if light_type not in SUPPORTED_LIGHT_TYPES:
        raise SkillError(f"Unsupported light type '{light_type}'")
    normalized["type"] = light_type
    normalized["name"] = _require_string(normalized, "name")
    normalized["energy"] = coerce_number(normalized.get("energy"), "energy", default=1000.0)
    if "color" in normalized:
        normalized["color"] = coerce_float_tuple(normalized["color"], "color", 4)
    return normalized


def _normalize_camera_spec(payload: Dict[str, Any]) -> Dict[str, Any]:
    normalized = _normalize_transform(payload)
    normalized["name"] = str(normalized.get("name", "Camera"))
    normalized["lens"] = coerce_number(normalized.get("lens"), "lens", default=50.0)
    normalized["set_active"] = bool(normalized.get("set_active", True))
    return normalized


def _normalize_render_spec(payload: Dict[str, Any]) -> Dict[str, Any]:
    normalized = deepcopy(payload)
    engine = str(normalized.get("engine", "CYCLES")).upper()
    if engine not in SUPPORTED_RENDER_ENGINES:
        raise SkillError(f"Unsupported render engine '{engine}'")
    normalized["engine"] = engine
    normalized["resolution_x"] = int(coerce_number(normalized.get("resolution_x"), "resolution_x", default=1920))
    normalized["resolution_y"] = int(coerce_number(normalized.get("resolution_y"), "resolution_y", default=1080))
    if "samples" in normalized:
        normalized["samples"] = int(coerce_number(normalized.get("samples"), "samples", default=64))
    normalized["transparent_background"] = bool(normalized.get("transparent_background", False))
    if "background_color" in normalized:
        normalized["background_color"] = coerce_float_tuple(normalized["background_color"], "background_color", 4)
    if "output_path" in normalized and not isinstance(normalized["output_path"], str):
        raise SkillError("'output_path' must be a string")
    return normalized


def _normalize_modify_spec(payload: Dict[str, Any]) -> Dict[str, Any]:
    normalized = _normalize_transform(payload)
    normalized["target_name"] = _require_string(normalized, "target_name")
    operation = _require_string(normalized, "operation").lower()
    if operation not in SUPPORTED_MODIFY_OPERATIONS:
        raise SkillError(f"Unsupported modify operation '{operation}'")
    normalized["operation"] = operation
    if operation == "rename":
        normalized["new_name"] = _require_string(normalized, "new_name")
    if operation == "duplicate":
        normalized["new_name"] = str(normalized.get("new_name", f"{normalized['target_name']}_copy"))
    if operation == "set_origin":
        normalized["origin_mode"] = str(normalized.get("origin_mode", "ORIGIN_GEOMETRY")).upper()
    if operation == "parent":
        normalized["parent_name"] = _require_string(normalized, "parent_name")
    return normalized


def _normalize_refinement_spec(payload: Dict[str, Any]) -> Dict[str, Any]:
    normalized = deepcopy(payload)
    if "target_name" in normalized and normalized.get("target_name"):
        normalized["target_name"] = _require_string(normalized, "target_name")
    if "target_names" in normalized:
        if not isinstance(normalized["target_names"], list) or not normalized["target_names"]:
            raise SkillError("'target_names' must be a non-empty array of strings")
        normalized["target_names"] = [_require_string({"value": item}, "value") for item in normalized["target_names"]]
    if not normalized.get("target_name") and not normalized.get("target_names"):
        raise SkillError("Either 'target_name' or 'target_names' is required for mesh refinement")
    for field_name in ("subdivision_levels", "voxel_remesh_size"):
        if field_name in normalized:
            normalized[field_name] = coerce_number(normalized.get(field_name), field_name)
    for field_name in ("decimate_ratio", "solidify_thickness"):
        if field_name in normalized:
            normalized[field_name] = coerce_number(normalized.get(field_name), field_name)
    for field_name in ("shade_smooth", "recalculate_normals"):
        if field_name in normalized:
            normalized[field_name] = bool(normalized.get(field_name))
    return normalized


def _normalize_generator_spec(payload: Dict[str, Any]) -> Dict[str, Any]:
    normalized = deepcopy(payload)
    normalized["prompt"] = _require_string(normalized, "prompt")
    if normalized.get("negative_prompt") is not None and not isinstance(normalized["negative_prompt"], str):
        raise SkillError("'negative_prompt' must be a string")
    if normalized.get("style") is not None and not isinstance(normalized["style"], str):
        raise SkillError("'style' must be a string")
    if normalized.get("reference_image_path") is not None and not isinstance(normalized["reference_image_path"], str):
        raise SkillError("'reference_image_path' must be a string")
    if normalized.get("output_path") is not None and not isinstance(normalized["output_path"], str):
        raise SkillError("'output_path' must be a string")
    if normalized.get("realism") is not None:
        normalized["realism"] = coerce_number(normalized.get("realism"), "realism")
    if normalized.get("seed") is not None:
        normalized["seed"] = int(coerce_number(normalized.get("seed"), "seed"))
    output_format = str(normalized.get("output_format", "glb")).lower()
    if output_format not in SUPPORTED_COMPLEX_OUTPUT_FORMATS:
        raise SkillError(f"Unsupported complex mesh output format '{output_format}'")
    normalized["output_format"] = output_format
    if "backend_options" in normalized and not isinstance(normalized["backend_options"], dict):
        raise SkillError("'backend_options' must be an object")
    if "material" in normalized:
        if not isinstance(normalized["material"], dict):
            raise SkillError("'material' must be an object")
        normalized["material"] = _normalize_material(normalized["material"])
    if "refinement" in normalized:
        if not isinstance(normalized["refinement"], dict):
            raise SkillError("'refinement' must be an object")
        normalized["refinement"] = _normalize_refinement_spec(normalized["refinement"])
    if "render" in normalized:
        if not isinstance(normalized["render"], dict):
            raise SkillError("'render' must be an object")
        normalized["render"] = _normalize_render_spec(normalized["render"])
    return normalized


def validate_action_payload(action: str, payload: Dict[str, Any]) -> Dict[str, Any]:
    if not isinstance(payload, dict):
        raise SkillError("Payload must be a JSON object")

    normalized = deepcopy(payload)
    if "project_path" in normalized and normalized["project_path"] is not None and not isinstance(normalized["project_path"], str):
        raise SkillError("'project_path' must be a string")
    if "save_path" in normalized and normalized["save_path"] is not None and not isinstance(normalized["save_path"], str):
        raise SkillError("'save_path' must be a string")
    if "timeout_seconds" in normalized:
        normalized["timeout_seconds"] = int(coerce_number(normalized.get("timeout_seconds"), "timeout_seconds", default=120))

    if action == "check_availability":
        return normalized
    if action == "generate_complex_mesh":
        return _normalize_generator_spec(normalized)
    if action == "generate_and_import_mesh":
        normalized = _normalize_generator_spec(normalized)
        return normalized
    if action == "new_project":
        normalized["scene_name"] = str(normalized.get("scene_name", "Scene"))
        return normalized
    if action == "open_project":
        normalized["project_path"] = _require_string(normalized, "project_path")
        return normalized
    if action == "save_project":
        normalized["save_path"] = _require_string(normalized, "save_path")
        return normalized
    if action == "reset_scene":
        normalized["scene_name"] = str(normalized.get("scene_name", "Scene"))
        return normalized
    if action == "create_object":
        normalized["object"] = _normalize_object_spec(normalized.get("object", {}))
        return normalized
    if action == "modify_object":
        normalized["operation_data"] = _normalize_modify_spec(normalized.get("operation_data", {}))
        return normalized
    if action == "refine_mesh":
        normalized["refinement"] = _normalize_refinement_spec(normalized.get("refinement", {}))
        return normalized
    if action == "assign_material":
        normalized["object_name"] = _require_string(normalized, "object_name")
        material = normalized.get("material")
        if not isinstance(material, dict):
            raise SkillError("'material' must be an object")
        normalized["material"] = _normalize_material(material)
        return normalized
    if action == "create_light":
        normalized["light"] = _normalize_light_spec(normalized.get("light", {}))
        return normalized
    if action == "create_camera":
        normalized["camera"] = _normalize_camera_spec(normalized.get("camera", {}))
        return normalized
    if action == "render_still":
        normalized["render"] = _normalize_render_spec(normalized.get("render", {}))
        return normalized
    if action == "import_asset":
        normalized["input_path"] = _require_string(normalized, "input_path")
        normalized["format"] = str(normalized.get("format", "")).lower() or None
        if normalized["format"] and normalized["format"] not in SUPPORTED_IMPORT_FORMATS:
            raise SkillError(f"Unsupported import format '{normalized['format']}'")
        return normalized
    if action == "export_asset":
        normalized["output_path"] = _require_string(normalized, "output_path")
        fmt = str(normalized.get("format", "")).lower() or None
        if fmt and fmt not in SUPPORTED_EXPORT_FORMATS:
            raise SkillError(f"Unsupported export format '{fmt}'")
        normalized["format"] = fmt
        return normalized
    if action == "build_scene":
        normalized["scene_name"] = str(normalized.get("scene_name", "Scene"))
        normalized["objects"] = [_normalize_object_spec(item) for item in normalized.get("objects", [])]
        normalized["lights"] = [_normalize_light_spec(item) for item in normalized.get("lights", [])]
        if normalized.get("camera") is not None:
            if not isinstance(normalized["camera"], dict):
                raise SkillError("'camera' must be an object")
            normalized["camera"] = _normalize_camera_spec(normalized["camera"])
        if normalized.get("render") is not None:
            if not isinstance(normalized["render"], dict):
                raise SkillError("'render' must be an object")
            normalized["render"] = _normalize_render_spec(normalized["render"])
        normalized["reset_first"] = bool(normalized.get("reset_first", True))
        return normalized

    raise SkillError(f"Unsupported action '{action}'")
