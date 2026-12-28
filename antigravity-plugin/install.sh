#!/usr/bin/env bash
set -euo pipefail
SRC_DIR="$(cd "$(dirname "$0")" && pwd)"
DST_DIR="${HOME}/.gemini/config/plugins/crossea-ide-on"

mkdir -p "${DST_DIR}/assets" "${DST_DIR}/skills/crossea-ide-on" "${DST_DIR}/skills/adaptive-improvement-consult" "${DST_DIR}/skills/anti-slop-ui-design/references" "${DST_DIR}/rules"
cp -f "${SRC_DIR}/plugin.json" "${DST_DIR}/plugin.json"
if [ ! -f "${DST_DIR}/mcp_config.json" ] || ! grep -q '"Authorization"' "${DST_DIR}/mcp_config.json" 2>/dev/null; then
  cp -f "${SRC_DIR}/mcp_config.json" "${DST_DIR}/mcp_config.json"
fi
cp -f "${SRC_DIR}/README.md" "${DST_DIR}/README.md"
cp -f "${SRC_DIR}/assets/logo.svg" "${DST_DIR}/assets/logo.svg"
cp -f "${SRC_DIR}/skills/crossea-ide-on/SKILL.md" "${DST_DIR}/skills/crossea-ide-on/SKILL.md"
cp -f "${SRC_DIR}/skills/adaptive-improvement-consult/SKILL.md" "${DST_DIR}/skills/adaptive-improvement-consult/SKILL.md"
cp -f "${SRC_DIR}/skills/anti-slop-ui-design/SKILL.md" "${DST_DIR}/skills/anti-slop-ui-design/SKILL.md"
cp -f "${SRC_DIR}/skills/anti-slop-ui-design/references/"*.md "${DST_DIR}/skills/anti-slop-ui-design/references/"
cp -f "${SRC_DIR}/rules/AGENTS.md" "${DST_DIR}/rules/AGENTS.md"

echo "[crossea-ide-on] Installed Antigravity plugin v1.6.11 to ${DST_DIR}"
echo "Open Customizations -> Plugins -> crossea-ide-on to enable and sign in via OAuth 2.1."
