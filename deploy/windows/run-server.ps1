[CmdletBinding()]
param(
  [string]$AppDir = "",
  [string]$NodePath = ""
)

$ErrorActionPreference = "Stop"

if ([string]::IsNullOrWhiteSpace($AppDir)) {
  $AppDir = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
}

if (-not (Test-Path -LiteralPath $AppDir)) {
  throw "AppDir not found: $AppDir"
}

$envFile = Join-Path $AppDir ".env"
if (Test-Path -LiteralPath $envFile) {
  foreach ($rawLine in (Get-Content -LiteralPath $envFile -Encoding UTF8)) {
    $line = $rawLine.Trim()
    if ([string]::IsNullOrWhiteSpace($line) -or $line.StartsWith("#")) {
      continue
    }
    if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') {
      $key = $Matches[1].Trim()
      $val = $Matches[2].Trim()
      if ($val.Length -ge 2) {
        if (($val.StartsWith('"') -and $val.EndsWith('"')) -or ($val.StartsWith("'") -and $val.EndsWith("'"))) {
          $val = $val.Substring(1, $val.Length - 2)
        }
      }
      [System.Environment]::SetEnvironmentVariable($key, $val, "Process")
    }
  }
}

$env:NODE_ENV = "production"
if ([string]::IsNullOrWhiteSpace($env:HOST)) { $env:HOST = "127.0.0.1" }
if ([string]::IsNullOrWhiteSpace($env:PORT)) { $env:PORT = "3000" }
if ([string]::IsNullOrWhiteSpace($env:ORIGIN)) { $env:ORIGIN = "https://layout.onestudio.kr" }
if ([string]::IsNullOrWhiteSpace($env:DATA_DIR)) { $env:DATA_DIR = Join-Path $AppDir "data" }
if ([string]::IsNullOrWhiteSpace($env:BODY_SIZE_LIMIT)) { $env:BODY_SIZE_LIMIT = "20M" }

$uploadsDir = Join-Path $env:DATA_DIR "uploads"
New-Item -ItemType Directory -Path $env:DATA_DIR -Force | Out-Null
New-Item -ItemType Directory -Path $uploadsDir -Force | Out-Null

$nodeExe = $NodePath
if ([string]::IsNullOrWhiteSpace($nodeExe) -or -not (Test-Path -LiteralPath $nodeExe)) {
  $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
  if (-not $nodeCmd) {
    throw "Node.js not found. Please install Node.js 24 or newer."
  }
  $nodeExe = $nodeCmd.Source
}

$nodeVersion = (& $nodeExe -v).Trim()
if ($nodeVersion -notmatch '^v?(\d+)\.' -or [int]$Matches[1] -lt 24) {
  throw "Node.js >= 24 is required. Found: $nodeVersion"
}

$entryPath = Join-Path $AppDir "build\index.js"
if (-not (Test-Path -LiteralPath $entryPath)) {
  throw "Production build entry not found: $entryPath (run NODE_ENV=production npm run build first)"
}

Set-Location -LiteralPath $AppDir
Write-Host "Starting LayoutStudio ($nodeVersion) at http://$($env:HOST):$($env:PORT) (DATA_DIR=$($env:DATA_DIR), ORIGIN=$($env:ORIGIN))"
& $nodeExe $entryPath
exit $LASTEXITCODE
