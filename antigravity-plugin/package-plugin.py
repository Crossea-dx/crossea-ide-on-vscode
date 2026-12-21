#!/usr/bin/env python3
"""Validate and package the official Crossea IDE-ON Antigravity plugin bundle."""

from __future__ import annotations

import hashlib
import json
import zipfile
from pathlib import Path

ALLOWED_PLUGIN_KEYS = {
    "name",
    "displayName",
    "version",
    "description",
    "author",
    "homepage",
    "repository",
    "logo",
    "suggestedPrompts",
    "disabled",
}

BUNDLE_FILES = [
    "plugin.json",
    "mcp_config.json",
    "README.md",
    "install.ps1",
    "install.sh",
    "assets/logo.svg",
    "skills/crossea-ide-on/SKILL.md",
    "rules/AGENTS.md",
]


def main() -> int:
    src = Path(__file__).resolve().parent
    dist = src / "dist"
    dist.mkdir(parents=True, exist_ok=True)

    pj = json.loads((src / "plugin.json").read_text(encoding="utf-8"))
    extra = set(pj.keys()) - ALLOWED_PLUGIN_KEYS
    if extra:
        raise SystemExit(f"Unknown top-level plugin.json keys: {sorted(extra)}")
    version = str(pj["version"])
    logo = str(pj["logo"])
    if not (src / logo).is_file():
        raise SystemExit(f"Missing logo asset: {logo}")

    mc = json.loads((src / "mcp_config.json").read_text(encoding="utf-8"))
    srv_url = mc["mcpServers"]["crossea-ide-on"]["serverUrl"]
    if srv_url != "https://hub.crossea.info/v1/ide-on/mcp":
        raise SystemExit(f"Unexpected MCP serverUrl: {srv_url}")

    zip_path = dist / f"crossea-ide-on-antigravity-{version}.zip"
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for rel in BUNDLE_FILES:
            p = src / rel
            if not p.is_file():
                raise SystemExit(f"Missing bundle file: {p}")
            zf.write(p, arcname=f"crossea-ide-on/{rel}")

    sha = hashlib.sha256(zip_path.read_bytes()).hexdigest()
    (dist / f"{zip_path.name}.sha256").write_text(f"{sha}  {zip_path.name}\n", encoding="utf-8")
    print(f"OK: Built {zip_path} ({zip_path.stat().st_size} bytes, sha256={sha})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
