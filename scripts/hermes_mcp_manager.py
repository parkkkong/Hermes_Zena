#!/usr/bin/env python3
"""Manage Hermes MCP servers across root, zena, and zena-fast profiles."""

from __future__ import annotations

import json
import os
import re
import shutil
import sys
from pathlib import Path
from typing import Any, Dict, List

import yaml

HERMES_HOME = Path(os.environ.get("HERMES_HOME", r"C:\Users\zenabyss\AppData\Local\hermes"))
ROOT_CFG = HERMES_HOME / "config.yaml"
ZENA_CFG = HERMES_HOME / "profiles" / "zena" / "config.yaml"
FAST_CFG = HERMES_HOME / "profiles" / "zena-fast" / "config.yaml"
META_FILE = HERMES_HOME / "mcp_ui_meta.json"

ID_RE = re.compile(r"^[a-zA-Z0-9_-]{2,48}$")

KNOWN_META: Dict[str, Dict[str, Any]] = {
    "zenos-comfy": {
        "name": "5090 미디어 렌더팜",
        "description": "영상·이미지·음악 생성 (B-Node)",
        "weight": "light",
        "tools": [
            {"name": "generate_video_minimax", "description": "H3 영상+음향"},
            {"name": "generate_image_minimax", "description": "H3 2K/4K 이미지"},
            {"name": "generate_image_minimax_ref", "description": "H3 레퍼런스 키프레임"},
            {"name": "generate_image_flux", "description": "FLUX.1 이미지·포즈"},
            {"name": "generate_music", "description": "ACE-Step 음악"},
            {"name": "concat_videos", "description": "클립 합치기·BGM"},
            {"name": "run_custom_workflow", "description": "커스텀 워크플로"},
            {"name": "list_available_workflows_and_outputs", "description": "워크플로·출력 목록"},
            {"name": "manage_b_node_mode", "description": "Basalt↔ComfyUI 전환"},
        ],
    },
    "zenos-comfy-3090": {
        "name": "3090 이미지 스튜디오",
        "description": "이미지 생성·편집, 캐릭터 시트 (로컬)",
        "weight": "light",
        "tools": [
            {"name": "generate_image_flux", "description": "FLUX 이미지 (klein·dev)"},
            {"name": "edit_image_klein", "description": "레퍼런스 편집·포즈"},
            {"name": "generate_image_sdxl", "description": "SDXL 이미지"},
            {"name": "run_custom_workflow", "description": "커스텀 워크플로"},
            {"name": "list_outputs_and_workflows", "description": "출력·워크플로 목록"},
            {"name": "manage_3090_comfy", "description": "상태·시작·정지"},
        ],
    },
    "vault-ai4pkm": {
        "name": "Vault AI4PKM",
        "description": "옵시디언 볼트 읽기·쓰기·검색",
        "weight": "heavy",
        "tools": [
            {"name": "read_text_file", "description": "문서 읽기"},
            {"name": "write_file", "description": "노트 작성"},
            {"name": "edit_file", "description": "노트 수정"},
            {"name": "search_files", "description": "파일 검색"},
            {"name": "directory_tree", "description": "폴더 트리"},
        ],
    },
    "filesystem": {
        "name": "Local Filesystem",
        "description": "로컬 파일 읽기·쓰기",
        "weight": "heavy",
        "tools": [
            {"name": "read_file", "description": "파일 읽기"},
            {"name": "write_file", "description": "파일 쓰기"},
            {"name": "edit_file", "description": "파일 수정"},
            {"name": "list_directory", "description": "폴더 목록"},
            {"name": "search_files", "description": "파일 검색"},
        ],
    },
    "time": {
        "name": "Time MCP",
        "description": "현재 시각·타임존 변환",
        "weight": "light",
        "tools": [
            {"name": "get_current_time", "description": "현재 시각"},
            {"name": "convert_time", "description": "타임존 변환"},
        ],
    },
    "suno": {
        "name": "Suno Music MCP",
        "description": "AI 음악 생성",
        "weight": "light",
        "tools": [],
    },
}


def load_yaml(path: Path) -> Dict[str, Any]:
    if not path.exists():
        return {}
    text = path.read_text(encoding="utf-8")
    data = yaml.safe_load(text)
    return data if isinstance(data, dict) else {}


def save_yaml_atomic(path: Path, data: Dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        bak = path.with_suffix(path.suffix + ".bak")
        shutil.copy2(path, bak)
    dumped = yaml.safe_dump(
        data,
        allow_unicode=True,
        sort_keys=False,
        default_flow_style=False,
    )
    tmp_path = path.with_suffix(path.suffix + ".tmp")
    tmp_path.write_text(dumped, encoding="utf-8")
    tmp_path.replace(path)


def load_ui_meta() -> Dict[str, Dict[str, Any]]:
    if not META_FILE.exists():
        return {}
    try:
        raw = json.loads(META_FILE.read_text(encoding="utf-8"))
        return raw if isinstance(raw, dict) else {}
    except Exception:
        return {}


def save_ui_meta(meta: Dict[str, Dict[str, Any]]) -> None:
    META_FILE.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = META_FILE.with_suffix(".json.tmp")
    tmp_path.write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp_path.replace(META_FILE)


def get_mcp_dict(cfg: Dict[str, Any]) -> Dict[str, Dict[str, Any]]:
    raw = cfg.get("mcp_servers")
    if not isinstance(raw, dict):
        return {}
    return {str(k): v for k, v in raw.items() if isinstance(v, dict)}


def infer_transport(entry: Dict[str, Any]) -> str:
    if entry.get("url"):
        return "sse"
    return "stdio"


def infer_weight(server_id: str, entry: Dict[str, Any]) -> str:
    if server_id in KNOWN_META:
        return KNOWN_META[server_id]["weight"]
    joined = f"{server_id} {entry.get('command', '')} {' '.join(map(str, entry.get('args') or []))}".lower()
    if "filesystem" in joined or "vault" in joined or "github" in joined:
        return "heavy"
    return "light"


def build_server_list() -> List[Dict[str, Any]]:
    root_cfg = load_yaml(ROOT_CFG)
    zena_cfg = load_yaml(ZENA_CFG)
    fast_cfg = load_yaml(FAST_CFG)
    ui_meta = load_ui_meta()

    root_mcps = get_mcp_dict(root_cfg)
    zena_mcps = get_mcp_dict(zena_cfg)
    fast_mcps = get_mcp_dict(fast_cfg)

    all_ids: List[str] = []
    for source in (zena_mcps, fast_mcps, root_mcps):
        for sid in source.keys():
            if sid not in all_ids:
                all_ids.append(sid)

    servers: List[Dict[str, Any]] = []
    for sid in all_ids:
        entry = zena_mcps.get(sid) or fast_mcps.get(sid) or root_mcps.get(sid) or {}
        known = KNOWN_META.get(sid, {})
        custom = ui_meta.get(sid, {})

        transport = infer_transport(entry)
        zena_enabled = sid in zena_mcps and zena_mcps[sid].get("enabled", True) is not False
        fast_enabled = sid in fast_mcps and fast_mcps[sid].get("enabled", True) is not False
        is_connected = zena_enabled or fast_enabled

        tools = list(known.get("tools") or [])
        cmd = str(entry.get("command", "") or "")
        args = [str(a) for a in (entry.get("args") or [])] if isinstance(entry.get("args"), list) else []
        url = str(entry.get("url", "") or "")
        env_keys = sorted(str(k) for k in (entry.get("env") or {}).keys()) if isinstance(entry.get("env"), dict) else []
        header_keys = sorted(str(k) for k in (entry.get("headers") or {}).keys()) if isinstance(entry.get("headers"), dict) else []
        timeout_val = entry.get("timeout")

        fallback_desc = f"SSE 엔드포인트: {url}" if transport == "sse" else f"STDIO 실행: {cmd} {' '.join(args)}".strip()
        description = str(custom.get("description") or known.get("description") or fallback_desc)
        display_name = str(custom.get("name") or known.get("name") or sid)

        servers.append({
            "id": sid,
            "name": display_name,
            "description": description,
            "status": "connected" if is_connected else "disconnected",
            "type": transport,
            "endpoint": url or cmd or undefined_none(cmd),
            "command": cmd or None,
            "args": args,
            "url": url or None,
            "timeout": int(timeout_val) if isinstance(timeout_val, (int, float)) else None,
            "envKeys": env_keys,
            "headerKeys": header_keys,
            "auth": entry.get("auth") or None,
            "weight": infer_weight(sid, entry),
            "profiles": {
                "zena": zena_enabled,
                "zenaFast": fast_enabled,
            },
            "toolsCount": len(tools),
            "tools": tools,
        })

    return servers


def undefined_none(val: Any) -> Any:
    return val if val else None


def find_server_definition(server_id: str) -> Dict[str, Any] | None:
    for cfg_path in (ZENA_CFG, FAST_CFG, ROOT_CFG):
        mcps = get_mcp_dict(load_yaml(cfg_path))
        if server_id in mcps:
            return dict(mcps[server_id])
    return None


def build_profile_summary(cfg: Dict[str, Any], profile_id: str) -> Dict[str, Any]:
    platform_toolsets = cfg.get("platform_toolsets") or {}
    raw_toolsets = platform_toolsets.get("api_server") if isinstance(platform_toolsets, dict) else []
    toolsets = [str(t) for t in raw_toolsets] if isinstance(raw_toolsets, list) else []

    memory_cfg = cfg.get("memory") or {}
    memory_enabled = bool(memory_cfg.get("memory_enabled", False)) if isinstance(memory_cfg, dict) else False

    agent_cfg = cfg.get("agent") or {}
    default_turns = 12 if profile_id == "zena" else 6
    default_effort = "low" if profile_id == "zena" else "none"
    max_turns_raw = agent_cfg.get("max_turns", default_turns) if isinstance(agent_cfg, dict) else default_turns
    try:
        max_turns = int(max_turns_raw)
    except (TypeError, ValueError):
        max_turns = default_turns
    reasoning_effort = str(
        (agent_cfg.get("reasoning_effort", default_effort) if isinstance(agent_cfg, dict) else default_effort) or default_effort
    )

    mcps = get_mcp_dict(cfg)
    mcp_ids = [
        sid
        for sid, entry in mcps.items()
        if entry.get("enabled", True) is not False
    ]

    return {
        "id": profile_id,
        "label": "풀 스펙 (zena)" if profile_id == "zena" else "고속 로컬 (zena-fast)",
        "toolsets": toolsets,
        "memoryEnabled": memory_enabled,
        "maxTurns": max_turns,
        "reasoningEffort": reasoning_effort,
        "mcpIds": mcp_ids,
    }


def build_profiles_map() -> Dict[str, Dict[str, Any]]:
    return {
        "zena": build_profile_summary(load_yaml(ZENA_CFG), "zena"),
        "zena-fast": build_profile_summary(load_yaml(FAST_CFG), "zena-fast"),
    }


def action_list(_payload: Dict[str, Any]) -> Dict[str, Any]:
    return {"ok": True, "servers": build_server_list(), "profiles": build_profiles_map()}


def action_toggle(payload: Dict[str, Any]) -> Dict[str, Any]:
    server_id = str(payload.get("id", "")).strip()
    profile = str(payload.get("profile", "")).strip()
    enabled = bool(payload.get("enabled"))

    if not ID_RE.match(server_id):
        raise ValueError("유효하지 않은 MCP 서버 ID입니다.")
    if profile not in ("zena", "zena-fast"):
        raise ValueError("profile은 'zena' 또는 'zena-fast'여야 합니다.")

    server_def = find_server_definition(server_id)
    if server_def is None:
        raise ValueError(f"MCP 서버 '{server_id}' 정의를 찾을 수 없습니다.")

    # 루트 config.yaml에 마스터 정의를 항상 보존
    root_cfg = load_yaml(ROOT_CFG)
    root_mcps = get_mcp_dict(root_cfg)
    if server_id not in root_mcps:
        root_mcps[server_id] = dict(server_def)
        root_cfg["mcp_servers"] = root_mcps
        save_yaml_atomic(ROOT_CFG, root_cfg)

    target_path = ZENA_CFG if profile == "zena" else FAST_CFG
    target_cfg = load_yaml(target_path)
    target_mcps = get_mcp_dict(target_cfg)

    if enabled:
        clean_def = dict(root_mcps.get(server_id) or server_def)
        clean_def.pop("enabled", None)
        target_mcps[server_id] = clean_def
    else:
        target_mcps.pop(server_id, None)

    target_cfg["mcp_servers"] = target_mcps

    if profile == "zena-fast" and len(target_mcps) > 0:
        # 로컬 20~30B 모델은 3단계 deferred 브릿지 대신 1단계 직통 툴 노출을 강제
        target_cfg["tool_search"] = {"enabled": "off"}

    save_yaml_atomic(target_path, target_cfg)
    return {
        "ok": True,
        "servers": build_server_list(),
        "profiles": build_profiles_map(),
        "needsReload": True,
    }


def action_add(payload: Dict[str, Any]) -> Dict[str, Any]:
    server_id = str(payload.get("id", "")).strip()
    if not ID_RE.match(server_id):
        raise ValueError("서버 ID는 영문/숫자/하이픈(-)/언더스코어(_) 2~48자여야 합니다.")

    transport = str(payload.get("type", "stdio")).strip().lower()
    if transport not in ("stdio", "sse"):
        raise ValueError("전송 방식(type)은 'stdio' 또는 'sse'여야 합니다.")

    entry: Dict[str, Any] = {}
    if transport == "stdio":
        command = str(payload.get("command", "")).strip()
        if not command:
            raise ValueError("STDIO 방식에서는 command가 필수입니다.")
        raw_args = payload.get("args") or []
        if isinstance(raw_args, str):
            args = [line.strip() for line in raw_args.splitlines() if line.strip()]
        elif isinstance(raw_args, list):
            args = [str(a).strip() for a in raw_args if str(a).strip()]
        else:
            args = []
        entry["command"] = command
        entry["args"] = args
        raw_env = payload.get("env")
        if isinstance(raw_env, dict):
            clean_env = {str(k).strip(): str(v) for k, v in raw_env.items() if str(k).strip()}
            if clean_env:
                entry["env"] = clean_env
    else:
        url = str(payload.get("url", "")).strip()
        if not url or not (url.startswith("http://") or url.startswith("https://")):
            raise ValueError("SSE/HTTP 방식에서는 http:// 또는 https:// URL이 필수입니다.")
        entry["url"] = url
        raw_headers = payload.get("headers")
        if isinstance(raw_headers, dict):
            clean_headers = {str(k).strip(): str(v) for k, v in raw_headers.items() if str(k).strip()}
            if clean_headers:
                entry["headers"] = clean_headers
        if str(payload.get("auth", "")).strip().lower() == "oauth":
            entry["auth"] = "oauth"

    timeout_val = payload.get("timeout")
    if timeout_val is not None and str(timeout_val).strip() != "":
        timeout_int = int(timeout_val)
        if timeout_int > 0:
            entry["timeout"] = timeout_int

    enable_zena = bool(payload.get("enableZena", True))
    enable_fast = bool(payload.get("enableZenaFast", False))

    root_cfg = load_yaml(ROOT_CFG)
    root_mcps = get_mcp_dict(root_cfg)
    root_entry = dict(entry)
    if root_entry.get("auth") == "oauth":
        # 기본(root) 프로필이 백그라운드에서 OAuth 토큰을 경쟁 갱신하지 않도록 비활성화
        root_entry["enabled"] = False
    root_mcps[server_id] = root_entry
    root_cfg["mcp_servers"] = root_mcps
    save_yaml_atomic(ROOT_CFG, root_cfg)

    for flag, path, is_fast in ((enable_zena, ZENA_CFG, False), (enable_fast, FAST_CFG, True)):
        cfg = load_yaml(path)
        mcps = get_mcp_dict(cfg)
        if flag:
            mcps[server_id] = dict(entry)
            if is_fast:
                cfg["tool_search"] = {"enabled": "off"}
        else:
            mcps.pop(server_id, None)
        cfg["mcp_servers"] = mcps
        save_yaml_atomic(path, cfg)

    description = str(payload.get("description", "")).strip()
    name = str(payload.get("name", "")).strip()
    if description or name:
        meta = load_ui_meta()
        entry_meta = dict(meta.get(server_id) or {})
        if description:
            entry_meta["description"] = description
        if name:
            entry_meta["name"] = name
        meta[server_id] = entry_meta
        save_ui_meta(meta)

    return {
        "ok": True,
        "servers": build_server_list(),
        "profiles": build_profiles_map(),
        "needsReload": True,
    }


def action_delete(payload: Dict[str, Any]) -> Dict[str, Any]:
    server_id = str(payload.get("id", "")).strip()
    if not ID_RE.match(server_id):
        raise ValueError("유효하지 않은 MCP 서버 ID입니다.")

    for path in (ROOT_CFG, ZENA_CFG, FAST_CFG):
        if not path.exists():
            continue
        cfg = load_yaml(path)
        mcps = get_mcp_dict(cfg)
        if server_id in mcps:
            mcps.pop(server_id, None)
            cfg["mcp_servers"] = mcps
            save_yaml_atomic(path, cfg)

    meta = load_ui_meta()
    if server_id in meta:
        meta.pop(server_id, None)
        save_ui_meta(meta)

    return {
        "ok": True,
        "servers": build_server_list(),
        "profiles": build_profiles_map(),
        "needsReload": True,
    }


def main() -> int:
    try:
        if hasattr(sys.stdin, "reconfigure"):
            sys.stdin.reconfigure(encoding="utf-8")
        if hasattr(sys.stdout, "reconfigure"):
            sys.stdout.reconfigure(encoding="utf-8")
        raw = sys.stdin.read().lstrip("\ufeff").strip()
        payload = json.loads(raw) if raw else {"action": "list"}
        action = str(payload.get("action", "list")).strip()

        handlers = {
            "list": action_list,
            "toggle": action_toggle,
            "add": action_add,
            "delete": action_delete,
        }
        if action not in handlers:
            raise ValueError(f"지원하지 않는 action입니다: {action}")

        result = handlers[action](payload)
        sys.stdout.write(json.dumps(result, ensure_ascii=False))
        return 0
    except Exception as exc:
        sys.stdout.write(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
