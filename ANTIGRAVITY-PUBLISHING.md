# Antigravity 3-Channel Publishing Guide (`Crossea IDE-ON`)

Crossea IDE-ON ships to Antigravity through **all 3 official channels**, orchestrated by a single script (`scripts/publish-antigravity-all.ps1`) and 3 GitHub Actions workflows.

## 1. Unified Local Command (All 3 Channels)

```powershell
# Dry-run validation across all 3 channels
pwsh -NoProfile -ExecutionPolicy Bypass -File .\scripts\publish-antigravity-all.ps1 -Channel all -DryRun

# Publish individual channels or all at once
pwsh -NoProfile -ExecutionPolicy Bypass -File .\scripts\publish-antigravity-all.ps1 -Channel plugin
pwsh -NoProfile -ExecutionPolicy Bypass -File .\scripts\publish-antigravity-all.ps1 -Channel openvsx
pwsh -NoProfile -ExecutionPolicy Bypass -File .\scripts\publish-antigravity-all.ps1 -Channel mcp-registry
```

## 2. Channel Overview & CI/CD Workflows

| Channel | Target | Workflow | Auth |
| --- | --- | --- | --- |
| **Channel 1** | Official Antigravity Agent Plugin (ZIP + SHA-256 + `marketplace-submission.json` + GitHub Release) | `.github/workflows/publish-antigravity-release.yml` | `GITHUB_TOKEN` (automatic) |
| **Channel 2** | Open VSX Registry (`crossea.crossea-ide-on`, namespace `crossea` verified) | `.github/workflows/publish-openvsx.yml` | Open VSX OIDC Trusted Publishing (`publish-openvsx.yml`) or `OVSX_PAT` secret |
| **Channel 3** | Official MCP Registry (`info.crossea/ide-on` on `registry.modelcontextprotocol.io`) | `.github/workflows/publish-mcp-registry.yml` | Local Ed25519 key (`--private-key-file`) or optional `MCP_REGISTRY_PRIVATE_KEY` GitHub Secret |

## 3. End-User 1-Line Install (Channel 1 Official Plugin)

- **Windows (PowerShell)**:
  ```powershell
  irm https://raw.githubusercontent.com/Crossea-dx/crossea-ide-on-vscode/main/antigravity-plugin/install-remote.ps1 | iex
  ```
- **macOS / Linux**:
  ```bash
  curl -fsSL https://raw.githubusercontent.com/Crossea-dx/crossea-ide-on-vscode/main/antigravity-plugin/install-remote.sh | bash
  ```
  Both scripts verify the archive SHA-256 against the GitHub Release `.sha256` file before installing to `~/.gemini/config/plugins/crossea-ide-on`.
