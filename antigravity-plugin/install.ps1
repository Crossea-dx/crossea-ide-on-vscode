# /// [Crossea 註釈] Crossea IDE-ON 配布パッケージ（VS Code / Antigravity 拡張・サイドバー） — vscode-extension\antigravity-plugin\install.ps1
# /// 役割: PowerShell 運用・CLI スクリプト（担当領域: 認証・OAuth・セッション・生成AI(Gemini/LLM)・プロンプト）
# /// 主要定義: CLI/運用自動化エントリーポイント
# *** 重要要件・データ連動・セキュリティ制約: 認証/テナント境界・署名検証(HMAC/CUP)をバイパスしない / 現行SDK(google-genai/@google/genai)とGemini 4規約(thinking_level)を遵守 ***

$ErrorActionPreference = 'Stop'
$SrcDir = $PSScriptRoot
$DstDir = Join-Path $env:USERPROFILE ".gemini\config\plugins\crossea-ide-on"

New-Item -ItemType Directory -Force -Path $DstDir | Out-Null
New-Item -ItemType Directory -Force -Path "$DstDir\assets" | Out-Null
New-Item -ItemType Directory -Force -Path "$DstDir\agents" | Out-Null
New-Item -ItemType Directory -Force -Path "$DstDir\scripts" | Out-Null
New-Item -ItemType Directory -Force -Path "$DstDir\skills\crossea-ide-on" | Out-Null
New-Item -ItemType Directory -Force -Path "$DstDir\skills\adaptive-improvement-consult" | Out-Null
New-Item -ItemType Directory -Force -Path "$DstDir\skills\anti-slop-ui-design\references" | Out-Null
New-Item -ItemType Directory -Force -Path "$DstDir\rules" | Out-Null

Copy-Item "$SrcDir\plugin.json" "$DstDir\plugin.json" -Force
Copy-Item "$SrcDir\hooks.json" "$DstDir\hooks.json" -Force
$DstMcpConfig = Join-Path $DstDir "mcp_config.json"
$PreserveAuthMcp = $false
if (Test-Path $DstMcpConfig) {
  try {
    $existingMcp = Get-Content -Raw $DstMcpConfig | ConvertFrom-Json
    if ($existingMcp.mcpServers.'crossea-ide-on'.headers.Authorization) {
      $PreserveAuthMcp = $true
    }
  } catch {
    $PreserveAuthMcp = $false
  }
}
if (-not $PreserveAuthMcp) {
  Copy-Item "$SrcDir\mcp_config.json" $DstMcpConfig -Force
}
Copy-Item "$SrcDir\README.md" "$DstDir\README.md" -Force
Copy-Item "$SrcDir\assets\logo.svg" "$DstDir\assets\logo.svg" -Force
Copy-Item "$SrcDir\agents\crossea-reference-reviewer.md" "$DstDir\agents\crossea-reference-reviewer.md" -Force
Copy-Item "$SrcDir\scripts\crossea-hook.cjs" "$DstDir\scripts\crossea-hook.cjs" -Force
Copy-Item "$SrcDir\skills\crossea-ide-on\SKILL.md" "$DstDir\skills\crossea-ide-on\SKILL.md" -Force
Copy-Item "$SrcDir\skills\adaptive-improvement-consult\SKILL.md" "$DstDir\skills\adaptive-improvement-consult\SKILL.md" -Force
Copy-Item "$SrcDir\skills\anti-slop-ui-design\SKILL.md" "$DstDir\skills\anti-slop-ui-design\SKILL.md" -Force
Copy-Item "$SrcDir\skills\anti-slop-ui-design\references\*.md" "$DstDir\skills\anti-slop-ui-design\references\" -Force
Copy-Item "$SrcDir\rules\AGENTS.md" "$DstDir\rules\AGENTS.md" -Force

Write-Host "[crossea-ide-on] Installed Antigravity plugin v1.6.15 to $DstDir"
Write-Host "Open Customizations -> Plugins -> crossea-ide-on to enable and sign in via OAuth 2.1."
