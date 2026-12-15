import json
import os
import re
import shutil
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

from .utils import DEFAULT_ALLOWED_ROOT, SkillError, ensure_directory, resolve_safe_path

SUPPORTED_ASSET_EXTENSIONS = {'.glb', '.gltf', '.obj', '.fbx'}
TOKEN_RE = re.compile(r"[a-z0-9_]+")


@dataclass
class AssetCandidate:
    source_path: Path
    metadata: Dict[str, Any]
    score: float
    matched_terms: List[str]


class MeshBackendProvider:
    name = 'base'

    def generate(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        raise NotImplementedError

    def health(self) -> Dict[str, Any]:
        return {'provider': self.name, 'status': 'ok'}


class AssetLibraryMeshProvider(MeshBackendProvider):
    name = 'asset_library'

    def __init__(self, workspace_root: Optional[Path] = None) -> None:
        self.workspace_root = (workspace_root or DEFAULT_ALLOWED_ROOT).resolve()
        configured_dirs = os.environ.get('MESH_ASSET_LIBRARY_DIRS', '').strip()
        self.asset_roots = self._parse_roots(configured_dirs)
        self.default_output_root = resolve_safe_path(
            os.environ.get('MESH_GENERATOR_OUTPUT_DIR', str(self.workspace_root / 'workspace' / 'storage' / 'generated_meshes')),
            root=self.workspace_root,
            create_parent=True,
            allow_external=True,
        )

    def _parse_roots(self, raw_value: str) -> List[Path]:
        if not raw_value:
            return []
        parts = [item.strip() for item in re.split(r'[;,]', raw_value) if item.strip()]
        roots: List[Path] = []
        for item in parts:
            path_value = resolve_safe_path(item, root=self.workspace_root, must_exist=True, allow_external=True)
            if path_value.is_dir():
                roots.append(path_value)
        return roots

    def _tokenize(self, *values: str) -> List[str]:
        tokens: List[str] = []
        for value in values:
            if not value:
                continue
            normalized = value.lower().replace('-', ' ').replace('/', ' ')
            tokens.extend(token for token in TOKEN_RE.findall(normalized) if len(token) > 1)
        return tokens

    def _load_metadata(self, asset_path: Path) -> Dict[str, Any]:
        sidecar = asset_path.with_suffix(asset_path.suffix + '.json')
        if sidecar.exists():
            try:
                return json.loads(sidecar.read_text(encoding='utf-8'))
            except json.JSONDecodeError:
                return {}
        return {}

    def _iter_assets(self, roots: Sequence[Path], backend_options: Dict[str, Any]) -> Iterable[Tuple[Path, Dict[str, Any]]]:
        explicit_asset = backend_options.get('asset_path')
        if explicit_asset:
            explicit_path = resolve_safe_path(str(explicit_asset), root=self.workspace_root, must_exist=True, allow_external=True)
            if explicit_path.is_file() and explicit_path.suffix.lower() in SUPPORTED_ASSET_EXTENSIONS:
                yield explicit_path, self._load_metadata(explicit_path)
            return

        allowed_extensions = backend_options.get('extensions')
        if isinstance(allowed_extensions, list) and allowed_extensions:
            extensions = {str(item).lower() if str(item).startswith('.') else f".{str(item).lower()}" for item in allowed_extensions}
        else:
            extensions = SUPPORTED_ASSET_EXTENSIONS

        for root in roots:
            for asset_path in root.rglob('*'):
                if asset_path.is_file() and asset_path.suffix.lower() in extensions:
                    yield asset_path, self._load_metadata(asset_path)

    def _score_candidate(self, asset_path: Path, metadata: Dict[str, Any], prompt_tokens: Sequence[str], output_format: str) -> AssetCandidate:
        file_tokens = self._tokenize(asset_path.stem, asset_path.parent.name)
        metadata_tokens = self._tokenize(
            str(metadata.get('title', '')),
            str(metadata.get('description', '')),
            ' '.join(str(item) for item in metadata.get('tags', []) if item is not None),
            str(metadata.get('category', '')),
        )
        combined = set(file_tokens + metadata_tokens)
        matched_terms = sorted({token for token in prompt_tokens if token in combined})
        score = float(len(matched_terms) * 10)

        if metadata.get('realistic') is True:
            score += 8.0
        if metadata.get('complexity'):
            try:
                score += min(float(metadata['complexity']), 10.0)
            except (TypeError, ValueError):
                pass
        if output_format and asset_path.suffix.lower() == f'.{output_format.lower()}':
            score += 5.0
        if 'human' in matched_terms or 'person' in matched_terms or 'statue' in matched_terms:
            score += 4.0
        score += min(len(file_tokens), 6) * 0.25

        return AssetCandidate(
            source_path=asset_path,
            metadata=metadata,
            score=score,
            matched_terms=matched_terms,
        )

    def _resolve_roots(self, payload: Dict[str, Any]) -> List[Path]:
        backend_options = payload.get('backend_options') if isinstance(payload.get('backend_options'), dict) else {}
        dynamic_dirs = backend_options.get('asset_library_dirs') if isinstance(backend_options, dict) else None
        roots = list(self.asset_roots)
        if isinstance(dynamic_dirs, list):
            for item in dynamic_dirs:
                path_value = resolve_safe_path(str(item), root=self.workspace_root, must_exist=True, allow_external=True)
                if path_value.is_dir():
                    roots.append(path_value)
        unique: List[Path] = []
        seen = set()
        for root in roots:
            root_key = str(root)
            if root_key not in seen:
                unique.append(root)
                seen.add(root_key)
        return unique

    def _pick_asset(self, payload: Dict[str, Any]) -> AssetCandidate:
        prompt = str(payload.get('prompt', '')).strip()
        if not prompt:
            raise SkillError("'prompt' is required")
        backend_options = payload.get('backend_options') if isinstance(payload.get('backend_options'), dict) else {}
        roots = self._resolve_roots(payload)
        if not roots and not backend_options.get('asset_path'):
            raise SkillError('No asset library configured. Set MESH_ASSET_LIBRARY_DIRS or provide backend_options.asset_path')

        prompt_tokens = self._tokenize(prompt, str(payload.get('style', '')), str(payload.get('negative_prompt', '')))
        output_format = str(payload.get('output_format', '')).lower().strip()

        candidates = [
            self._score_candidate(asset_path, metadata, prompt_tokens, output_format)
            for asset_path, metadata in self._iter_assets(roots, backend_options)
        ]
        candidates = [candidate for candidate in candidates if candidate.score > 0 or backend_options.get('asset_path')]
        if not candidates:
            raise SkillError(f"No matching asset found in configured libraries for prompt '{prompt}'")
        candidates.sort(key=lambda item: (item.score, item.source_path.stat().st_size), reverse=True)
        return candidates[0]

    def _resolve_output_path(self, payload: Dict[str, Any], source_path: Path) -> Path:
        requested = payload.get('output_path')
        if requested:
            target = resolve_safe_path(str(requested), root=self.workspace_root, create_parent=True, allow_external=True)
            if target.suffix:
                return target
            return target / source_path.name
        ensure_directory(self.default_output_root)
        timestamp = int(time.time())
        return self.default_output_root / f"asset_{timestamp}_{source_path.name}"

    def generate(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        candidate = self._pick_asset(payload)
        target_path = self._resolve_output_path(payload, candidate.source_path)
        ensure_directory(target_path.parent)
        shutil.copy2(candidate.source_path, target_path)
        return {
            'success': True,
            'message': 'Complex mesh resolved from asset library',
            'data': {
                'file_path': str(target_path),
                'format': target_path.suffix.lstrip('.').lower(),
                'provider': self.name,
                'source_asset_path': str(candidate.source_path),
                'match_score': candidate.score,
                'matched_terms': candidate.matched_terms,
                'metadata': candidate.metadata,
            },
            'error': None,
        }

    def health(self) -> Dict[str, Any]:
        return {
            'provider': self.name,
            'status': 'ok',
            'asset_roots': [str(root) for root in self.asset_roots],
            'asset_root_count': len(self.asset_roots),
        }


def create_mesh_backend_provider(provider_name: Optional[str] = None, workspace_root: Optional[Path] = None) -> MeshBackendProvider:
    provider = (provider_name or os.environ.get('MESH_BACKEND_PROVIDER', 'asset_library')).strip().lower()
    if provider == 'asset_library':
        return AssetLibraryMeshProvider(workspace_root=workspace_root)
    raise SkillError(f"Unsupported mesh backend provider '{provider}'")
