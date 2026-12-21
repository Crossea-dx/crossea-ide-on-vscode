$ErrorActionPreference = 'Stop'
$SrcDir = $PSScriptRoot
$DstDir = Join-Path $env:USERPROFILE ".gemini\config\plugins\crossea-ide-on"

New-Item -ItemType Directory -Force -Path $DstDir | Out-Null
New-Item -ItemType Directory -Force -Path "$DstDir\assets" | Out-Null
New-Item -ItemType Directory -Force -Path "$DstDir\skills\crossea-ide-on" | Out-Null
New-Item -ItemType Directory -Force -Path "$DstDir\rules" | Out-Null

Copy-Item "$SrcDir\plugin.json" "$DstDir\plugin.json" -Force
Copy-Item "$SrcDir\mcp_config.json" "$DstDir\mcp_config.json" -Force
Copy-Item "$SrcDir\README.md" "$DstDir\README.md" -Force
Copy-Item "$SrcDir\assets\logo.svg" "$DstDir\assets\logo.svg" -Force
Copy-Item "$SrcDir\skills\crossea-ide-on\SKILL.md" "$DstDir\skills\crossea-ide-on\SKILL.md" -Force
Copy-Item "$SrcDir\rules\AGENTS.md" "$DstDir\rules\AGENTS.md" -Force

Write-Host "[crossea-ide-on] Installed Antigravity plugin v1.3.1 to $DstDir"
Write-Host "Open Customizations -> Plugins -> crossea-ide-on to enable and sign in via OAuth 2.1."
