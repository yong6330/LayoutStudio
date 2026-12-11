[CmdletBinding()]
param(
  [string]$AppDir = "D:\LayoutStudio",
  [string]$Branch = "main",
  [string]$TaskName = "LayoutStudioServer",
  [switch]$SkipTaskRestart
)

$ErrorActionPreference = "Stop"

function Assert-Command {
  param([Parameter(Mandatory = $true)][string]$Name)
  $cmd = Get-Command $Name -ErrorAction SilentlyContinue
  if (-not $cmd) {
    throw "Required command '$Name' was not found on PATH."
  }
  return $cmd.Source
}

function Assert-NodeVersion {
  param([int]$MinMajor = 24)
  $nodeExe = Assert-Command -Name "node"
  $rawVersion = (& $nodeExe -v).Trim()
  if ($rawVersion -match '^v?(\d+)\.') {
    if ([int]$Matches[1] -lt $MinMajor) {
      throw "Node.js >= $MinMajor is required. Found: $rawVersion"
    }
    return $rawVersion
  }
  throw "Unable to parse Node.js version: $rawVersion"
}

function Invoke-CheckedCommand {
  param(
    [Parameter(Mandatory = $true)][string]$FilePath,
    [string[]]$Arguments = @(),
    [string]$Description = $FilePath
  )
  $prevPref = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    & $FilePath @Arguments
    $exitCode = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $prevPref
  }
  if ($exitCode -ne 0) {
    throw "$Description failed with exit code $exitCode"
  }
}

function Read-EnvMap {
  param([Parameter(Mandatory = $true)][string]$Path)
  $map = @{}
  if (-not (Test-Path -LiteralPath $Path)) {
    return $map
  }
  foreach ($rawLine in (Get-Content -LiteralPath $Path -Encoding UTF8)) {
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
      $map[$key] = $val
    }
  }
  return $map
}

function Stop-LayoutStudioProcess {
  param([Parameter(Mandatory = $true)][string]$EntryPath)
  $procs = Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -and $_.CommandLine.IndexOf($EntryPath, [System.StringComparison]::OrdinalIgnoreCase) -ge 0 }
  foreach ($proc in $procs) {
    Write-Host "Stopping remaining LayoutStudio node.exe (PID $($proc.ProcessId))..."
    Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue
    Wait-Process -Id $proc.ProcessId -Timeout 10 -ErrorAction SilentlyContinue
  }
}

Assert-NodeVersion -MinMajor 24 | Out-Null
Assert-Command -Name "git" | Out-Null
Assert-Command -Name "npm" | Out-Null

if (-not (Test-Path -LiteralPath (Join-Path $AppDir ".git"))) {
  throw "Not a Git repository: $AppDir"
}

$AppDir = (Resolve-Path -LiteralPath $AppDir).Path
Set-Location -LiteralPath $AppDir

Write-Host "Pulling origin/$Branch..."
Invoke-CheckedCommand -FilePath "git" -Arguments @("fetch", "origin") -Description "git fetch origin"
Invoke-CheckedCommand -FilePath "git" -Arguments @("pull", "--ff-only", "origin", $Branch) -Description "git pull origin $Branch"

$entryPath = Join-Path $AppDir "build\index.js"
if (-not $SkipTaskRestart) {
  $task = Get-ScheduledTask -TaskName $TaskName -ErrorAction Stop
  if ($task.State -eq "Running") {
    Write-Host "Stopping Scheduled Task: $TaskName"
    Stop-ScheduledTask -TaskName $TaskName
    $stopDeadline = (Get-Date).AddSeconds(15)
    while ((Get-Date) -lt $stopDeadline) {
      $state = (Get-ScheduledTask -TaskName $TaskName).State
      if ($state -ne "Running") {
        break
      }
      Start-Sleep -Milliseconds 300
    }
  }
}
# Stop any running server process before npm ci/build so Windows does not hold EPERM/EBUSY locks on node_modules or build/.
Stop-LayoutStudioProcess -EntryPath $entryPath

$prevNodeEnv = $env:NODE_ENV
try {
  Remove-Item Env:NODE_ENV -ErrorAction SilentlyContinue
  Write-Host "Installing dependencies (npm ci)..."
  Invoke-CheckedCommand -FilePath "npm" -Arguments @("ci") -Description "npm ci"

  $env:NODE_ENV = "production"
  Write-Host "Building production bundle (NODE_ENV=production npm run build)..."
  Invoke-CheckedCommand -FilePath "npm" -Arguments @("run", "build") -Description "npm run build"
} finally {
  if ($null -eq $prevNodeEnv) {
    Remove-Item Env:NODE_ENV -ErrorAction SilentlyContinue
  } else {
    $env:NODE_ENV = $prevNodeEnv
  }
}

if ($SkipTaskRestart) {
  Write-Host "SkipTaskRestart set: build finished without restarting Scheduled Task."
  exit 0
}

Write-Host "Starting Scheduled Task: $TaskName"
Start-ScheduledTask -TaskName $TaskName

$envMap = Read-EnvMap -Path (Join-Path $AppDir ".env")
$port = if ($envMap.ContainsKey("PORT") -and -not [string]::IsNullOrWhiteSpace($envMap["PORT"])) { $envMap["PORT"] } else { "3000" }
$hostAddr = if ($envMap.ContainsKey("HOST") -and -not [string]::IsNullOrWhiteSpace($envMap["HOST"])) { $envMap["HOST"] } else { "127.0.0.1" }
$probeHost = if ($hostAddr -in @("0.0.0.0", "::", "")) { "127.0.0.1" } else { $hostAddr }

$healthUrl = "http://$probeHost`:$port/api/layoutstudio/health"
$deadline = (Get-Date).AddSeconds(25)
$healthy = $false
while ((Get-Date) -lt $deadline) {
  try {
    $res = Invoke-RestMethod -Uri $healthUrl -Method Get -TimeoutSec 3
    if ($res.ok -eq $true -and $res.db -eq "ok") {
      $healthy = $true
      break
    }
  } catch {
    Start-Sleep -Milliseconds 500
  }
}

if (-not $healthy) {
  throw "Health check failed after update: $healthUrl"
}

Write-Host "Update complete. Health check passed: $healthUrl -> ok=true, db=ok"
