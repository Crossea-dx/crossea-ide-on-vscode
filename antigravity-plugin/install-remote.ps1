# /// [Crossea 註釈] Crossea IDE-ON 配布パッケージ（VS Code / Antigravity 拡張・サイドバー） — vscode-extension\antigravity-plugin\install-remote.ps1
# /// 役割: PowerShell 運用・CLI スクリプト（担当領域: 外部API・Webhook・HTTP通信・セキュリティ・秘匿情報保護・監査・FTP/SFTP・ファイル同期・CLI・デプロイ・自動化スクリプト）
# /// 主要定義: CLI/運用自動化エントリーポイント
# *** 重要要件・データ連動・セキュリティ制約: 外部入力/URL/パスの検証・タイムアウト・秘匿情報非露出を厳守 ***

param(
  [string]$Version = "latest",
  [string]$Repo = "Crossea-dx/crossea-ide-on-vscode"
)

$ErrorActionPreference = "Stop"

if ($Version -eq "latest") {
  $release = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases/latest" -Headers @{ "User-Agent" = "crossea-ide-on-installer" }
  $tag = [string]$release.tag_name
  $ver = $tag.TrimStart('v')
} else {
  $ver = $Version.TrimStart('v')
  $tag = "v$ver"
}

$zipName = "crossea-ide-on-antigravity-$ver.zip"
$baseUrl = "https://github.com/$Repo/releases/download/$tag"
$tmpDir = Join-Path ([System.IO.Path]::GetTempPath()) ("crossea-antigravity-" + [System.Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force -Path $tmpDir | Out-Null

try {
  $zipPath = Join-Path $tmpDir $zipName
  $shaPath = Join-Path $tmpDir "$zipName.sha256"

  Write-Host "[crossea-ide-on] Downloading $zipName ($tag)..."
  Invoke-WebRequest -Uri "$baseUrl/$zipName" -OutFile $zipPath -UseBasicParsing
  Invoke-WebRequest -Uri "$baseUrl/$zipName.sha256" -OutFile $shaPath -UseBasicParsing

  $expectedHash = ((Get-Content -Raw $shaPath).Trim() -split '\s+')[0].ToLowerInvariant()
  $actualHash = (Get-FileHash -Algorithm SHA256 -Path $zipPath).Hash.ToLowerInvariant()
  if ($actualHash -ne $expectedHash) {
    throw "SHA-256 verification failed! expected=$expectedHash actual=$actualHash"
  }
  Write-Host "[crossea-ide-on] SHA-256 verified: $actualHash"

  $extractDir = Join-Path $tmpDir "extracted"
  Expand-Archive -Path $zipPath -DestinationPath $extractDir -Force

  $installScript = Join-Path $extractDir "crossea-ide-on\install.ps1"
  if (-not (Test-Path $installScript)) {
    throw "Missing install.ps1 inside archive"
  }
  & $installScript
} finally {
  Remove-Item -Recurse -Force $tmpDir -ErrorAction SilentlyContinue
}
