[CmdletBinding()]
param(
  [string]$AppDir = "D:\LayoutStudio",
  [string]$RepoUrl = "https://github.com/yong6330/LayoutStudio.git",
  [string]$Branch = "main",
  [string]$TaskName = "LayoutStudioServer",
  [string]$BackupTaskName = "LayoutStudioBackup",
  [switch]$SkipTaskRegistration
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
    $major = [int]$Matches[1]
    if ($major -lt $MinMajor) {
      throw "Node.js >= $MinMajor is required. Found: $rawVersion"
    }
    Write-Host "Node.js verified: $rawVersion ($nodeExe)"
    return $nodeExe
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
    Write-Host "Stopping existing LayoutStudio node.exe (PID $($proc.ProcessId))..."
    Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue
    Wait-Process -Id $proc.ProcessId -Timeout 10 -ErrorAction SilentlyContinue
  }
}

function Test-IsAdministrator {
  $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
  $principal = [Security.Principal.WindowsPrincipal]::new($identity)
  return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

$nodeExe = Assert-NodeVersion -MinMajor 24
Assert-Command -Name "git" | Out-Null
Assert-Command -Name "npm" | Out-Null

if (-not (Test-Path -LiteralPath $AppDir)) {
  $parentDir = Split-Path -Parent $AppDir
  if (-not [string]::IsNullOrWhiteSpace($parentDir) -and -not (Test-Path -LiteralPath $parentDir)) {
    New-Item -ItemType Directory -Path $parentDir -Force | Out-Null
  }
  Write-Host "Cloning $RepoUrl ($Branch) into $AppDir..."
  Invoke-CheckedCommand -FilePath "git" -Arguments @("clone", "--branch", $Branch, $RepoUrl, $AppDir) -Description "git clone"
} elseif (Test-Path -LiteralPath (Join-Path $AppDir ".git")) {
  Write-Host "Existing Git repository detected at $AppDir"
} elseif ((Get-ChildItem -LiteralPath $AppDir -Force | Measure-Object).Count -eq 0) {
  Write-Host "Cloning $RepoUrl ($Branch) into empty $AppDir..."
  Invoke-CheckedCommand -FilePath "git" -Arguments @("clone", "--branch", $Branch, $RepoUrl, $AppDir) -Description "git clone"
} else {
  throw "Directory $AppDir is not empty and is not a Git repository."
}

$AppDir = (Resolve-Path -LiteralPath $AppDir).Path
Set-Location -LiteralPath $AppDir

$envFile = Join-Path $AppDir ".env"
$envExample = Join-Path $AppDir ".env.example"
if (-not (Test-Path -LiteralPath $envFile)) {
  if (-not (Test-Path -LiteralPath $envExample)) {
    throw "Template .env.example not found at $envExample"
  }
  Copy-Item -LiteralPath $envExample -Destination $envFile
  if ($AppDir -ne "D:\LayoutStudio") {
    $defaultDataDir = Join-Path $AppDir "data"
    $content = Get-Content -LiteralPath $envFile -Raw -Encoding UTF8
    $content = [regex]::Replace($content, '(?m)^DATA_DIR=[^\r\n]*', { "DATA_DIR=$defaultDataDir" })
    Set-Content -LiteralPath $envFile -Value $content -Encoding UTF8
  }
  Write-Host "Created $envFile from .env.example (review PORT, ORIGIN, and INVITE_CODE if needed)."
} else {
  Write-Host "Keeping existing $envFile"
}

$envMap = Read-EnvMap -Path $envFile
$dataDir = if ($envMap.ContainsKey("DATA_DIR") -and -not [string]::IsNullOrWhiteSpace($envMap["DATA_DIR"])) { $envMap["DATA_DIR"] } else { Join-Path $AppDir "data" }
$port = if ($envMap.ContainsKey("PORT") -and -not [string]::IsNullOrWhiteSpace($envMap["PORT"])) { $envMap["PORT"] } else { "3000" }
$hostAddr = if ($envMap.ContainsKey("HOST") -and -not [string]::IsNullOrWhiteSpace($envMap["HOST"])) { $envMap["HOST"] } else { "127.0.0.1" }
$probeHost = if ($hostAddr -in @("0.0.0.0", "::", "")) { "127.0.0.1" } else { $hostAddr }

New-Item -ItemType Directory -Path $dataDir -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $dataDir "uploads") -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $AppDir "backups") -Force | Out-Null

if (-not $SkipTaskRegistration -and -not (Test-IsAdministrator)) {
  throw "Administrator PowerShell is required to register Windows Scheduled Tasks (or pass -SkipTaskRegistration)."
}

$entryPath = Join-Path $AppDir "build\index.js"
if (-not $SkipTaskRegistration) {
  $existingTask = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
  if ($existingTask -and $existingTask.State -eq "Running") {
    Write-Host "Stopping existing Scheduled Task: $TaskName"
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
Stop-LayoutStudioProcess -EntryPath $entryPath

# Keep NODE_ENV unset during npm ci so devDependencies (vite, adapter-node) are installed,
# then enforce NODE_ENV=production for vite build.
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

if ($SkipTaskRegistration) {
  Write-Host "SkipTaskRegistration set: skipped Windows Scheduled Task setup."
  exit 0
}

$runScript = Join-Path $AppDir "deploy\windows\run-server.ps1"
$backupScript = Join-Path $AppDir "deploy\windows\backup-sqlite.ps1"

$serverAction = New-ScheduledTaskAction `
  -Execute "powershell.exe" `
  -Argument "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$runScript`" -AppDir `"$AppDir`" -NodePath `"$nodeExe`"" `
  -WorkingDirectory $AppDir

$serverTrigger = New-ScheduledTaskTrigger -AtStartup
$serverSettings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -StartWhenAvailable `
  -RestartCount 999 `
  -RestartInterval (New-TimeSpan -Minutes 1) `
  -ExecutionTimeLimit ([TimeSpan]::Zero) `
  -MultipleInstances IgnoreNew

$principal = New-ScheduledTaskPrincipal -UserId "SYSTEM" -LogonType ServiceAccount -RunLevel Highest

Register-ScheduledTask `
  -TaskName $TaskName `
  -Action $serverAction `
  -Trigger $serverTrigger `
  -Settings $serverSettings `
  -Principal $principal `
  -Description "LayoutStudio v2 Node.js production server" `
  -Force | Out-Null

$backupAction = New-ScheduledTaskAction `
  -Execute "powershell.exe" `
  -Argument "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$backupScript`" -AppDir `"$AppDir`" -NodePath `"$nodeExe`"" `
  -WorkingDirectory $AppDir

$backupTrigger = New-ScheduledTaskTrigger -Daily -At "03:30"
$backupSettings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -StartWhenAvailable

Register-ScheduledTask `
  -TaskName $BackupTaskName `
  -Action $backupAction `
  -Trigger $backupTrigger `
  -Settings $backupSettings `
  -Principal $principal `
  -Description "LayoutStudio v2 daily SQLite online backup" `
  -Force | Out-Null

$existingTask = Get-ScheduledTask -TaskName $TaskName
if ($existingTask.State -eq "Running") {
  Stop-ScheduledTask -TaskName $TaskName
  Start-Sleep -Seconds 2
}
Stop-LayoutStudioProcess -EntryPath $entryPath

Write-Host "Starting Scheduled Task: $TaskName"
Start-ScheduledTask -TaskName $TaskName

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
  throw "Health check failed: $healthUrl (inspect Scheduled Task $TaskName or run $runScript manually)"
}

Write-Host "Install complete. Health check passed: $healthUrl -> ok=true, db=ok"
