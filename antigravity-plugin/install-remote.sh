#!/usr/bin/env bash
set -euo pipefail

VERSION="${1:-latest}"
REPO="${CROSSEA_REPO:-Crossea-dx/crossea-ide-on-vscode}"

if [ "${VERSION}" = "latest" ]; then
  TAG="$(curl -fsSL -H 'User-Agent: crossea-ide-on-installer' "https://api.github.com/repos/${REPO}/releases/latest" | python3 -c 'import json,sys; print(json.load(sys.stdin)["tag_name"])')"
  VER="${TAG#v}"
else
  VER="${VERSION#v}"
  TAG="v${VER}"
fi

ZIP_NAME="crossea-ide-on-antigravity-${VER}.zip"
BASE_URL="https://github.com/${REPO}/releases/download/${TAG}"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "${TMP_DIR}"' EXIT

echo "[crossea-ide-on] Downloading ${ZIP_NAME} (${TAG})..."
curl -fsSL "${BASE_URL}/${ZIP_NAME}" -o "${TMP_DIR}/${ZIP_NAME}"
curl -fsSL "${BASE_URL}/${ZIP_NAME}.sha256" -o "${TMP_DIR}/${ZIP_NAME}.sha256"

EXPECTED_SHA="$(awk '{print tolower($1)}' "${TMP_DIR}/${ZIP_NAME}.sha256")"
if command -v sha256sum >/dev/null 2>&1; then
  ACTUAL_SHA="$(sha256sum "${TMP_DIR}/${ZIP_NAME}" | awk '{print tolower($1)}')"
else
  ACTUAL_SHA="$(shasum -a 256 "${TMP_DIR}/${ZIP_NAME}" | awk '{print tolower($1)}')"
fi

if [ "${ACTUAL_SHA}" != "${EXPECTED_SHA}" ]; then
  echo "ERROR: SHA-256 mismatch! expected=${EXPECTED_SHA} actual=${ACTUAL_SHA}" >&2
  exit 1
fi
echo "[crossea-ide-on] SHA-256 verified: ${ACTUAL_SHA}"

unzip -q "${TMP_DIR}/${ZIP_NAME}" -d "${TMP_DIR}/extracted"
bash "${TMP_DIR}/extracted/crossea-ide-on/install.sh"
