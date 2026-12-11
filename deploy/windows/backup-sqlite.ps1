[CmdletBinding()]
param(
  [string]$AppDir = "D:\LayoutStudio",
  [string]$DataDir = "",
  [string]$BackupDir = "",
  [string]$NodePath = "",
  [int]$RetentionDays = 14
)

$ErrorActionPreference = "Stop"

function Read-EnvValue {
  param(
    [Parameter(Mandatory = $true)][string]$Path,
    [Parameter(Mandatory = $true)][string]$Key
  )
  if (-not (Test-Path -LiteralPath $Path)) {
    return $null
  }
  foreach ($rawLine in (Get-Content -LiteralPath $Path -Encoding UTF8)) {
    $line = $rawLine.Trim()
    if ([string]::IsNullOrWhiteSpace($line) -or $line.StartsWith("#")) {
      continue
    }
    if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$' -and $Matches[1].Trim() -eq $Key) {
      $val = $Matches[2].Trim()
      if ($val.Length -ge 2) {
        if (($val.StartsWith('"') -and $val.EndsWith('"')) -or ($val.StartsWith("'") -and $val.EndsWith("'"))) {
          $val = $val.Substring(1, $val.Length - 2)
        }
      }
      return $val
    }
  }
  return $null
}

if ([string]::IsNullOrWhiteSpace($DataDir)) {
  $envDataDir = Read-EnvValue -Path (Join-Path $AppDir ".env") -Key "DATA_DIR"
  $DataDir = if (-not [string]::IsNullOrWhiteSpace($envDataDir)) { $envDataDir } else { Join-Path $AppDir "data" }
}

if ([string]::IsNullOrWhiteSpace($BackupDir)) {
  $BackupDir = Join-Path $AppDir "backups"
}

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

$dbPath = Join-Path $DataDir "layoutstudio.db"
if (-not (Test-Path -LiteralPath $dbPath)) {
  throw "SQLite database not found: $dbPath"
}

New-Item -ItemType Directory -Path $BackupDir -Force | Out-Null

$stamp = Get-Date -Format "yyyyMMdd"
$targetPath = Join-Path $BackupDir "layoutstudio-$stamp.db"
$tmpPath = "$targetPath.tmp"

# Keep single quotes only inside JS so PowerShell 5.1 / Windows CRT passes the script verbatim.
$nodeScript = "import { DatabaseSync, backup } from 'node:sqlite'; const db = new DatabaseSync(process.argv[1], { timeout: 5000 }); try { const pages = await backup(db, process.argv[2]); console.log('Backed up pages: ' + pages); } finally { db.close(); }"

try {
  $prevPref = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    & $nodeExe --input-type=module -e $nodeScript $dbPath $tmpPath
    $exitCode = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $prevPref
  }
  if ($exitCode -ne 0) {
    throw "SQLite online backup failed with exit code $exitCode"
  }
  Move-Item -LiteralPath $tmpPath -Destination $targetPath -Force
} finally {
  Remove-Item -LiteralPath $tmpPath -Force -ErrorAction SilentlyContinue
}

$cutoff = (Get-Date).AddDays(-$RetentionDays)
Get-ChildItem -LiteralPath $BackupDir -Filter "layoutstudio-*.db" -File |
  Where-Object { $_.LastWriteTime -lt $cutoff } |
  ForEach-Object {
    Remove-Item -LiteralPath $_.FullName -Force
    Write-Host "Pruned old backup: $($_.Name)"
  }

Write-Host "Backup complete: $targetPath"
