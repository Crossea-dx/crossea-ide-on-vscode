# /// [Crossea 註釈] Crossea IDE-ON 配布パッケージ（VS Code / Antigravity 拡張・サイドバー） — vscode-extension\scripts\publish-antigravity-all.ps1
# /// 役割: PowerShell 運用・CLI スクリプト（担当領域: 認証・OAuth・セッション・生成AI(Gemini/LLM)・プロンプト・外部API・Webhook・HTTP通信・セキュリティ・秘匿情報保護・監査）
# /// 主要定義: 関数: Assert-LastExitCode
# *** 重要要件・データ連動・セキュリティ制約: 認証/テナント境界・署名検証(HMAC/CUP)をバイパスしない / 現行SDK(google-genai/@google/genai)とGemini 4規約(thinking_level)を遵守 / 外部入力/URL/パスの検証・タイムアウト・秘匿情報非露出を厳守 ***

<#
.SYNOPSIS
  Unified 3-Channel Antigravity Upload & Verification Orchestrator for Crossea IDE-ON.

.DESCRIPTION
  Automates all 3 Antigravity distribution channels without echoing any credentials:
    1. plugin       - Official Antigravity Agent Plugin (validate, build ZIP + SHA-256 + marketplace-submission.json, sync repo, install locally, upload to GitHub Release)
    2. openvsx      - Open VSX Registry (Antigravity IDE / Cursor / Windsurf extension marketplace via OVSX_PAT or GitHub Actions OIDC)
    3. mcp-registry - Official MCP Registry (info.crossea/ide-on via mcp-publisher DNS/HTTP Ed25519 key file)

.EXAMPLE
  .\scripts\publish-antigravity-all.ps1 -Channel all -DryRun
  .\scripts\publish-antigravity-all.ps1 -Channel mcp-registry
  .\scripts\publish-antigravity-all.ps1 -Channel plugin
  .\scripts\publish-antigravity-all.ps1 -Channel openvsx
#>
param(
  [ValidateSet("all", "plugin", "openvsx", "mcp-registry")]
  [string]$Channel = "all",

  [switch]$DryRun,
  [switch]$SkipLocalPluginInstall,
  [switch]$SkipGitHubReleaseUpload,
  [string]$McpPublisherPath = "$env:LOCALAPPDATA\Crossea\bin\mcp-publisher.exe",
  [string]$McpKeyFile = "$env:LOCALAPPDATA\Crossea\mcp-registry\crossea-info-ed25519.hex",
  [ValidateSet("dns", "http")]
  [string]$McpAuthMethod = "dns",
  [string]$GitHubRepo = "Crossea-dx/crossea-ide-on-vscode"
)

$ErrorActionPreference = "Stop"

# Resolve distribution root whether invoked from crossea-ide-on-distribution/scripts or vscode-extension/scripts
$scriptDir = $PSScriptRoot
$parentDir = Split-Path -Parent $scriptDir
if ((Test-Path (Join-Path $parentDir "antigravity-plugin\plugin.json")) -and (Test-Path (Join-Path $parentDir "vscode-extension\package.json"))) {
  $distRoot = $parentDir
  $vscodeDir = Join-Path $distRoot "vscode-extension"
  $pluginSrcDir = Join-Path $distRoot "antigravity-plugin"
  $mcpSrcDir = Join-Path $distRoot "mcp-registry"
} elseif ((Test-Path (Join-Path $parentDir "package.json")) -and (Test-Path (Join-Path $parentDir "antigravity-plugin\plugin.json"))) {
  $vscodeDir = $parentDir
  $distRoot = Split-Path -Parent $vscodeDir
  $pluginSrcDir = Join-Path $vscodeDir "antigravity-plugin"
  $mcpSrcDir = Join-Path $vscodeDir "mcp-registry"
} else {
  throw "Could not resolve crossea-ide-on-distribution root from $scriptDir"
}

function Assert-LastExitCode {
  param([string]$Step)
  if ($LASTEXITCODE -ne 0) {
    throw "Step failed ($Step) with exit code $LASTEXITCODE"
  }
}

$pkgJson = Get-Content -Raw (Join-Path $vscodeDir "package.json") | ConvertFrom-Json
$pluginJson = Get-Content -Raw (Join-Path $pluginSrcDir "plugin.json") | ConvertFrom-Json
$serverJson = Get-Content -Raw (Join-Path $mcpSrcDir "server.json") | ConvertFrom-Json

$version = [string]$pkgJson.version
if ($pluginJson.version -ne $version -or $serverJson.version -ne $version) {
  throw "Version mismatch! package.json=$version, plugin.json=$($pluginJson.version), server.json=$($serverJson.version)"
}
$tag = "v$version"

Write-Host "=== Crossea IDE-ON Antigravity 3-Channel Upload ($tag) ===" -ForegroundColor Cyan
Write-Host "  Channel : $Channel"
Write-Host "  DryRun  : $DryRun"
Write-Host "  Repo    : $GitHubRepo"
Write-Host ""

# Always sync canonical antigravity-plugin & mcp-registry into vscode-extension repo mirror when running from distRoot
if ($pluginSrcDir -ne (Join-Path $vscodeDir "antigravity-plugin")) {
  Write-Host "[Sync] Mirroring antigravity-plugin/ and mcp-registry/ into vscode-extension/..." -ForegroundColor Cyan
  $mirrorPlugin = Join-Path $vscodeDir "antigravity-plugin"
  $mirrorMcp = Join-Path $vscodeDir "mcp-registry"
  New-Item -ItemType Directory -Force -Path $mirrorPlugin, "$mirrorPlugin\assets", "$mirrorPlugin\agents", "$mirrorPlugin\scripts", "$mirrorPlugin\rules", "$mirrorPlugin\skills\crossea-ide-on", "$mirrorPlugin\skills\adaptive-improvement-consult", "$mirrorPlugin\skills\anti-slop-ui-design\references", $mirrorMcp | Out-Null

  foreach ($rel in @(
    "plugin.json", "mcp_config.json", "hooks.json", "README.md",
    "install.ps1", "install.sh", "install-remote.ps1", "install-remote.sh", "package-plugin.py",
    "assets\logo.svg", "scripts\crossea-hook.cjs", "agents\crossea-reference-reviewer.md",
    "rules\AGENTS.md",
    "skills\crossea-ide-on\SKILL.md",
    "skills\adaptive-improvement-consult\SKILL.md",
    "skills\anti-slop-ui-design\SKILL.md",
    "skills\anti-slop-ui-design\references\anti-slop-checklist.md",
    "skills\anti-slop-ui-design\references\design-systems-directory.md",
    "skills\anti-slop-ui-design\references\prompt-templates.md"
  )) {
    $srcFile = Join-Path $pluginSrcDir $rel
    if (Test-Path $srcFile) {
      Copy-Item $srcFile (Join-Path $mirrorPlugin $rel) -Force
    }
  }
  foreach ($rel in @("server.json", "validate-server-json.mjs", "PUBLISH-MCP-REGISTRY.md")) {
    $srcFile = Join-Path $mcpSrcDir $rel
    if (Test-Path $srcFile) {
      Copy-Item $srcFile (Join-Path $mirrorMcp $rel) -Force
    }
  }
}

$results = [ordered]@{}

# ==============================================================================
# CHANNEL 1: Official Antigravity Agent Plugin
# ==============================================================================
if ($Channel -eq "all" -or $Channel -eq "plugin") {
  Write-Host "`n--- [Channel 1] Official Antigravity Agent Plugin ---" -ForegroundColor Green
  python (Join-Path $pluginSrcDir "package-plugin.py")
  Assert-LastExitCode "package-plugin.py (canonical)"

  $mirrorPkgScript = Join-Path $vscodeDir "antigravity-plugin\package-plugin.py"
  if ($mirrorPkgScript -ne (Join-Path $pluginSrcDir "package-plugin.py") -and (Test-Path $mirrorPkgScript)) {
    python $mirrorPkgScript
    Assert-LastExitCode "package-plugin.py (mirror)"
  }

  $zipPath = Join-Path $pluginSrcDir "dist\crossea-ide-on-antigravity-$version.zip"
  $shaPath = "$zipPath.sha256"
  $subPath = Join-Path $pluginSrcDir "dist\marketplace-submission.json"
  $vsixPath = Join-Path $vscodeDir "dist\crossea-ide-on-$version.vsix"
  $srvPath = Join-Path $mcpSrcDir "server.json"

  if (-not (Test-Path $vsixPath)) {
    Push-Location $vscodeDir
    try {
      npm run package
      Assert-LastExitCode "npm run package"
    } finally {
      Pop-Location
    }
  }

  if (-not $SkipLocalPluginInstall) {
    if ($DryRun) {
      Write-Host "[DryRun] Would run install.ps1 to update $env:USERPROFILE\.gemini\config\plugins\crossea-ide-on"
    } else {
      & (Join-Path $pluginSrcDir "install.ps1")
      Assert-LastExitCode "install.ps1"
    }
  }

  if (-not $SkipGitHubReleaseUpload) {
    $assets = @($vsixPath, $zipPath, $shaPath, $subPath, $srvPath)
    if ($DryRun) {
      Write-Host "[DryRun] Would upload 5 assets to GitHub Release $tag ($GitHubRepo):"
      $assets | ForEach-Object { Write-Host "  - $_" }
      $results["channel1_plugin"] = "DRY_RUN_OK"
    } else {
      $null = gh release view $tag --repo $GitHubRepo 2>$null
      if ($LASTEXITCODE -eq 0) {
        gh release upload $tag @assets --repo $GitHubRepo --clobber
        Assert-LastExitCode "gh release upload"
      } else {
        gh release create $tag @assets --repo $GitHubRepo --title "Crossea IDE-ON $tag (VS Code + Antigravity Plugin + MCP Registry)" --generate-notes
        Assert-LastExitCode "gh release create"
      }
      $results["channel1_plugin"] = "PUBLISHED ($tag -> GitHub Release + local plugin)"
    }
  } else {
    $results["channel1_plugin"] = "PACKAGED_ONLY"
  }
}

# ==============================================================================
# CHANNEL 2: Open VSX Registry (Antigravity IDE / Cursor / Windsurf Extensions)
# ==============================================================================
if ($Channel -eq "all" -or $Channel -eq "openvsx") {
  Write-Host "`n--- [Channel 2] Open VSX Registry (crossea.crossea-ide-on) ---" -ForegroundColor Green
  $vsixPath = Join-Path $vscodeDir "dist\crossea-ide-on-$version.vsix"
  if (-not (Test-Path $vsixPath)) {
    Push-Location $vscodeDir
    try {
      npm run package
      Assert-LastExitCode "npm run package"
    } finally {
      Pop-Location
    }
  }

  $nsResp = Invoke-RestMethod -Uri "https://open-vsx.org/api/crossea" -TimeoutSec 15
  Write-Host ("Open VSX namespace 'crossea': verified={0}" -f $nsResp.verified)

  if ($DryRun) {
    Write-Host "[DryRun] Would publish $vsixPath to Open VSX via OVSX_PAT (if set) or GitHub Actions OIDC workflow publish-openvsx.yml"
    $results["channel2_openvsx"] = "DRY_RUN_OK"
  } elseif ($env:OVSX_PAT) {
    Write-Host "Publishing directly using OVSX_PAT environment variable..."
    npx -y ovsx publish $vsixPath -p $env:OVSX_PAT
    Assert-LastExitCode "ovsx publish"
    $results["channel2_openvsx"] = "PUBLISHED_DIRECT ($version)"
  } else {
    Write-Host "OVSX_PAT not set locally; triggering GitHub Actions OIDC workflow (publish-openvsx.yml)..."
    gh workflow run publish-openvsx.yml --repo $GitHubRepo
    Assert-LastExitCode "gh workflow run publish-openvsx.yml"
    $results["channel2_openvsx"] = "TRIGGERED_OIDC_WORKFLOW (verify Trusted Publisher at https://open-vsx.org/user-settings/trusted-publishers)"
  }
}

# ==============================================================================
# CHANNEL 3: Official MCP Registry (info.crossea/ide-on)
# ==============================================================================
if ($Channel -eq "all" -or $Channel -eq "mcp-registry") {
  Write-Host "`n--- [Channel 3] Official MCP Registry (info.crossea/ide-on) ---" -ForegroundColor Green
  node (Join-Path $mcpSrcDir "validate-server-json.mjs")
  Assert-LastExitCode "validate-server-json.mjs"

  if (-not (Test-Path $McpPublisherPath)) {
    throw "mcp-publisher not found at $McpPublisherPath"
  }

  Push-Location $mcpSrcDir
  try {
    & $McpPublisherPath validate .\server.json
    Assert-LastExitCode "mcp-publisher validate"

    if ($DryRun) {
      Write-Host "[DryRun] Would authenticate ($McpAuthMethod) using key file and run: mcp-publisher publish"
      $results["channel3_mcp_registry"] = "DRY_RUN_OK"
    } else {
      if (-not (Test-Path $McpKeyFile)) {
        throw "Ed25519 key file not found at $McpKeyFile. Pass -McpKeyFile <path>."
      }
      Write-Host "Authenticating with Official MCP Registry via $McpAuthMethod (key file never printed)..."
      & $McpPublisherPath login $McpAuthMethod --domain crossea.info --private-key-file $McpKeyFile
      Assert-LastExitCode "mcp-publisher login"

      Write-Host "Publishing info.crossea/ide-on v$version..."
      & $McpPublisherPath publish
      Assert-LastExitCode "mcp-publisher publish"

      Start-Sleep -Seconds 2
      $live = Invoke-RestMethod -Uri "https://registry.modelcontextprotocol.io/v0/servers?search=info.crossea" -TimeoutSec 15
      $hit = $live.servers | Where-Object { $_.server.name -eq "info.crossea/ide-on" -and $_.server.version -eq $version } | Select-Object -First 1
      if ($hit) {
        Write-Host ("Verified Official MCP Registry LIVE: {0} v{1}" -f $hit.server.name, $hit.server.version) -ForegroundColor Green
        $results["channel3_mcp_registry"] = "PUBLISHED_AND_VERIFIED (v$version)"
      } else {
        $results["channel3_mcp_registry"] = "PUBLISHED (propagation pending)"
      }
    }
  } finally {
    Pop-Location
  }
}

Write-Host "`n=== Summary ===" -ForegroundColor Cyan
foreach ($k in $results.Keys) {
  Write-Host ("  {0}: {1}" -f $k, $results[$k])
}
