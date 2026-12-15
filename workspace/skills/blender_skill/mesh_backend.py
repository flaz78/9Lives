import json
import os
import re
import time
from pathlib import Path
from typing import Any, Dict, Optional
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin
from urllib.request import Request, urlopen

from .utils import DEFAULT_ALLOWED_ROOT, SkillError, ensure_directory, make_error, make_success, resolve_safe_path


WINDOWS_ABSOLUTE_PATH_RE = re.compile(r"^[a-zA-Z]:[\\/]")
UNC_PATH_RE = re.compile(r"^[\/]{2}[^\/]+[\/][^\/]+")


def _is_foreign_host_path(raw_path: str) -> bool:
    if os.name == "nt":
        return False
    return bool(WINDOWS_ABSOLUTE_PATH_RE.match(raw_path) or UNC_PATH_RE.match(raw_path))


class MeshGeneratorClient:
    def __init__(self, workspace_root: Optional[Path] = None) -> None:
        self.workspace_root = (workspace_root or DEFAULT_ALLOWED_ROOT).resolve()
        self.base_url = os.environ.get("MESH_GENERATOR_BASE_URL", "").strip()
        self.token = os.environ.get("MESH_GENERATOR_TOKEN", "").strip()
        self.generate_path = os.environ.get("MESH_GENERATOR_GENERATE_PATH", "/generate").strip() or "/generate"
        self.job_path_template = os.environ.get("MESH_GENERATOR_JOB_PATH_TEMPLATE", "/jobs/{job_id}").strip() or "/jobs/{job_id}"
        self.output_root = resolve_safe_path(
            os.environ.get("MESH_GENERATOR_OUTPUT_DIR", str(self.workspace_root / "workspace" / "storage" / "generated_meshes")),
            root=self.workspace_root,
            create_parent=True,
            allow_external=True,
        )

    def ensure_configured(self) -> None:
        if not self.base_url:
            raise SkillError(
                "Mesh generator backend not configured. Set MESH_GENERATOR_BASE_URL to a local or remote 3D generation service."
            )

    def _request_json(self, method: str, url: str, payload: Optional[Dict[str, Any]] = None, timeout: int = 120) -> Dict[str, Any]:
        data = None
        headers = {"Accept": "application/json"}
        if payload is not None:
            data = json.dumps(payload).encode("utf-8")
            headers["Content-Type"] = "application/json"
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"
        request = Request(url, data=data, headers=headers, method=method)
        try:
            with urlopen(request, timeout=timeout) as response:
                raw = response.read().decode("utf-8")
                return json.loads(raw or "{}")
        except HTTPError as exc:
            body = exc.read().decode("utf-8", errors="replace")
            raise SkillError(f"Mesh generator HTTP error {exc.code}: {body}") from exc
        except URLError as exc:
            raise SkillError(f"Mesh generator network error: {exc.reason}") from exc

    def _download_file(self, file_url: str, output_path: Path, timeout: int) -> Path:
        headers = {}
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"
        request = Request(file_url, headers=headers, method="GET")
        try:
            with urlopen(request, timeout=timeout) as response:
                ensure_directory(output_path.parent)
                output_path.write_bytes(response.read())
                return output_path
        except HTTPError as exc:
            body = exc.read().decode("utf-8", errors="replace")
            raise SkillError(f"Mesh download HTTP error {exc.code}: {body}") from exc
        except URLError as exc:
            raise SkillError(f"Mesh download network error: {exc.reason}") from exc

    def _resolve_output_path(self, payload: Dict[str, Any], file_url: Optional[str], format_hint: str) -> Path:
        requested = payload.get("output_path")
        if requested:
            requested_raw = str(requested)
            if not _is_foreign_host_path(requested_raw):
                return resolve_safe_path(requested_raw, root=self.workspace_root, create_parent=True, allow_external=True)
        extension = format_hint or "glb"
        if file_url:
            suffix = Path(file_url.split("?")[0]).suffix
            if suffix:
                extension = suffix.lstrip(".")
        target = self.output_root / f"mesh_{int(time.time())}.{extension}"
        ensure_directory(target.parent)
        return target

    def _extract_final_result(self, result: Dict[str, Any], payload: Dict[str, Any], timeout: int) -> Dict[str, Any]:
        data = result.get("data") if isinstance(result.get("data"), dict) else result
        file_path = data.get("file_path") or data.get("output_path")
        if file_path:
            raw_file_path = str(file_path)
            if _is_foreign_host_path(raw_file_path):
                fmt = data.get("format") or Path(raw_file_path).suffix.lstrip(".").lower()
                return {
                    "mesh_path": raw_file_path,
                    "format": fmt,
                    "backend_response": result,
                    "path_mode": "host_passthrough",
                }
            resolved = resolve_safe_path(raw_file_path, root=self.workspace_root, must_exist=True, allow_external=True)
            fmt = data.get("format") or resolved.suffix.lstrip(".").lower()
            return {
                "mesh_path": str(resolved),
                "format": fmt,
                "backend_response": result,
                "path_mode": "local",
            }

        asset_url = data.get("asset_url") or data.get("download_url") or data.get("url")
        if asset_url:
            output_path = self._resolve_output_path(payload, str(asset_url), str(data.get("format") or payload.get("output_format") or "glb"))
            downloaded = self._download_file(str(asset_url), output_path, timeout)
            fmt = data.get("format") or downloaded.suffix.lstrip(".").lower()
            return {"mesh_path": str(downloaded), "format": fmt, "backend_response": result}

        raise SkillError("Mesh generator response did not include file_path, output_path, or downloadable asset_url")

    def _wait_for_job(self, job_id: str, payload: Dict[str, Any], timeout: int) -> Dict[str, Any]:
        deadline = time.time() + timeout
        status_url = urljoin(self.base_url.rstrip("/") + "/", self.job_path_template.format(job_id=job_id).lstrip("/"))
        while time.time() < deadline:
            status = self._request_json("GET", status_url, None, timeout=min(30, timeout))
            status_value = str(status.get("status") or status.get("data", {}).get("status") or "").lower()
            if status_value in {"completed", "succeeded", "success", "ready"}:
                return self._extract_final_result(status, payload, timeout)
            if status_value in {"failed", "error", "cancelled"}:
                raise SkillError(f"Mesh generator job '{job_id}' failed: {json.dumps(status)}")
            time.sleep(2)
        raise SkillError(f"Mesh generator job '{job_id}' timed out after {timeout} seconds")

    def generate_mesh(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        self.ensure_configured()
        timeout = int(payload.get("timeout_seconds", 600))
        request_payload = {
            "prompt": payload["prompt"],
            "negative_prompt": payload.get("negative_prompt"),
            "style": payload.get("style"),
            "realism": payload.get("realism"),
            "seed": payload.get("seed"),
            "output_format": payload.get("output_format", "glb"),
            "reference_image_path": payload.get("reference_image_path"),
            "backend_options": payload.get("backend_options", {}),
        }
        response = self._request_json(
            "POST",
            urljoin(self.base_url.rstrip("/") + "/", self.generate_path.lstrip("/")),
            request_payload,
            timeout=min(60, timeout),
        )
        response_data = response.get("data") if isinstance(response.get("data"), dict) else {}
        job_id = response.get("job_id") or response_data.get("job_id")
        status_value = str(response.get("status") or response_data.get("status") or "").lower()
        if job_id and status_value not in {"completed", "succeeded", "success", "ready"}:
            result = self._wait_for_job(str(job_id), payload, timeout)
        else:
            result = self._extract_final_result(response, payload, timeout)
            result["job_id"] = job_id
        return make_success(
            "Complex mesh generated",
            {
                "mesh_path": result["mesh_path"],
                "format": result["format"],
                "job_id": result.get("job_id"),
                "path_mode": result.get("path_mode", "local"),
                "backend_base_url": self.base_url,
                "backend_response": result.get("backend_response"),
            },
        )
