#!/usr/bin/env python3
# /// [Crossea 註釈] Crossea IDE-ON 配布パッケージ（VS Code / Antigravity 拡張・サイドバー） — vscode-extension\antigravity-plugin\package-plugin.py
# /// 役割: Validate and package the official Crossea IDE-ON Antigravity plugin bundle.（担当領域: 認証・OAuth・セッション・外部API・Webhook・HTTP通信・セキュリティ・秘匿情報保護・監査・FTP/SFTP・ファイル同期）
# /// 主要定義: 関数: _check_skill_frontmatter, _check_version_parity, main
# *** 重要要件・データ連動・セキュリティ制約: 認証/テナント境界・署名検証(HMAC/CUP)をバイパスしない / 外部入力/URL/パスの検証・タイムアウト・秘匿情報非露出を厳守 ***

"""Validate and package the official Crossea IDE-ON Antigravity plugin bundle."""

from __future__ import annotations

import hashlib
import json
import sys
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
    "hooks.json",
    "README.md",
    "install.ps1",
    "install.sh",
    "assets/logo.svg",
    "scripts/crossea-hook.cjs",
    "agents/crossea-reference-reviewer.md",
    "skills/crossea-ide-on/SKILL.md",
    "skills/adaptive-improvement-consult/SKILL.md",
    "skills/anti-slop-ui-design/SKILL.md",
    "skills/anti-slop-ui-design/references/anti-slop-checklist.md",
    "skills/anti-slop-ui-design/references/design-systems-directory.md",
    "skills/anti-slop-ui-design/references/prompt-templates.md",
    "rules/AGENTS.md",
]


def _check_skill_frontmatter(skill_path: Path) -> None:
    text = skill_path.read_text(encoding="utf-8")
    if not text.startswith("---"):
        raise SystemExit(f"Missing YAML frontmatter in {skill_path}")
    parts = text.split("---", 2)
    if len(parts) < 3 or "name:" not in parts[1] or "description:" not in parts[1]:
        raise SystemExit(f"Invalid YAML frontmatter (requires name & description) in {skill_path}")


def _check_version_parity(src: Path, version: str) -> None:
    candidates = [
        src.parent / "package.json",
        src.parent / "vscode-extension" / "package.json",
        src.parent / "mcp-registry" / "server.json",
    ]
    for cand in candidates:
        if cand.is_file():
            data = json.loads(cand.read_text(encoding="utf-8"))
            other_ver = str(data.get("version", ""))
            if other_ver and other_ver != version:
                raise SystemExit(
                    f"Version mismatch: plugin.json={version} vs {cand.name}={other_ver}"
                )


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
    if len(pj.get("suggestedPrompts", [])) > 3:
        raise SystemExit("suggestedPrompts must contain at most 3 prompts")

    _check_skill_frontmatter(src / "skills/crossea-ide-on/SKILL.md")
    _check_skill_frontmatter(src / "skills/adaptive-improvement-consult/SKILL.md")
    _check_skill_frontmatter(src / "skills/anti-slop-ui-design/SKILL.md")
    _check_skill_frontmatter(src / "agents/crossea-reference-reviewer.md")
    _check_version_parity(src, version)

    mc = json.loads((src / "mcp_config.json").read_text(encoding="utf-8"))
    srv_cfg = mc["mcpServers"]["crossea-ide-on"]
    srv_url = srv_cfg.get("url") or srv_cfg.get("serverUrl")
    if srv_url != "https://hub.crossea.info/v1/ide-on/mcp":
        raise SystemExit(f"Unexpected MCP endpoint URL: {srv_url}")

    hooks_cfg = json.loads((src / "hooks.json").read_text(encoding="utf-8"))
    if not isinstance(hooks_cfg, dict) or not hooks_cfg:
        raise SystemExit("hooks.json must contain at least one named hook")

    for sh_name in ("install.sh", "install-remote.sh"):
        sh_path = src / sh_name
        if sh_path.is_file() and b"\r" in sh_path.read_bytes():
            raise SystemExit(f"{sh_name} must use LF line endings (found CR/CRLF)")

    zip_path = dist / f"crossea-ide-on-antigravity-{version}.zip"
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for rel in BUNDLE_FILES:
            p = src / rel
            if not p.is_file():
                raise SystemExit(f"Missing bundle file: {p}")
            zf.write(p, arcname=f"crossea-ide-on/{rel}")

    sha = hashlib.sha256(zip_path.read_bytes()).hexdigest()
    sha_path = dist / f"{zip_path.name}.sha256"
    sha_path.write_text(f"{sha}  {zip_path.name}\n", encoding="utf-8")

    submission = {
        "schemaVersion": "1.0.0",
        "pluginName": pj["name"],
        "displayName": pj["displayName"],
        "version": version,
        "description": pj["description"],
        "author": pj["author"],
        "homepage": pj["homepage"],
        "repository": pj["repository"],
        "sourceDirectory": "antigravity-plugin",
        "mcpServer": {
            "name": "crossea-ide-on",
            "transport": "streamable-http",
            "serverUrl": srv_url,
            "auth": "oauth2.1-pkce-dcr",
            "mcpRegistryId": "info.crossea/ide-on",
        },
        "distribution": {
            "githubRelease": f"https://github.com/Crossea-dx/crossea-ide-on-vscode/releases/tag/v{version}",
            "archiveFile": zip_path.name,
            "archiveUrl": f"https://github.com/Crossea-dx/crossea-ide-on-vscode/releases/download/v{version}/{zip_path.name}",
            "sha256": sha,
            "openVsxExtensionId": "crossea.crossea-ide-on",
            "vsCodeMarketplaceId": "crossea.crossea-ide-on",
        },
        "bundledComponents": {
            "skills": ["crossea-ide-on", "adaptive-improvement-consult", "anti-slop-ui-design"],
            "agents": ["crossea-reference-reviewer"],
            "hooks": ["hooks.json"],
            "scripts": ["scripts/crossea-hook.cjs"],
            "rules": ["rules/AGENTS.md"],
            "mcpServers": ["crossea-ide-on"],
            "logo": logo,
        },
    }
    sub_path = dist / "marketplace-submission.json"
    sub_path.write_text(json.dumps(submission, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(f"OK: Built {zip_path} ({zip_path.stat().st_size} bytes, sha256={sha})")
    print(f"OK: Wrote {sub_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
