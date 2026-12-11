[CmdletBinding()]
param(
  [string]$AppDir = "D:\LayoutStudio",
  [string]$BindHost = "127.0.0.1",
  [int]$Port = 3001,
  [string]$TaskName = "LayoutStudioVectorizer",
  [string]$ModelPath = "",
  [switch]$WithAI,
  [switch]$SkipTaskRegistration
)

$ErrorActionPreference = "Stop"

function Resolve-PythonCommand {
  $candidates = @("python", "python3")
  foreach ($name in $candidates) {
    $cmd = Get-Command $name -ErrorAction SilentlyContinue
    if (-not $cmd) { continue }
    $verOut = (& $cmd.Source -c "import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}')" 2>$null)
    if ($LASTEXITCODE -eq 0 -and $verOut -match '^(\d+)\.(\d+)$') {
      $maj = [int]$Matches[1]
      $min = [int]$Matches[2]
      if ($maj -gt 3 -or ($maj -eq 3 -and $min -ge 11)) {
        Write-Host "Python verified: $verOut ($($cmd.Source))"
        return $cmd.Source
      }
    }
  }
  throw "Python >= 3.11 is required on PATH."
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

function Test-IsAdministrator {
  $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
  $principal = [Security.Principal.WindowsPrincipal]::new($identity)
  return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Stop-VectorizerProcess {
  param([Parameter(Mandatory = $true)][string]$ServerScript)
  $procs = Get-CimInstance Win32_Process -Filter "Name = 'python.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -and $_.CommandLine.IndexOf($ServerScript, [System.StringComparison]::OrdinalIgnoreCase) -ge 0 }
  foreach ($proc in $procs) {
    Write-Host "Stopping existing vectorizer python.exe (PID $($proc.ProcessId))..."
    Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue
    Wait-Process -Id $proc.ProcessId -Timeout 10 -ErrorAction SilentlyContinue
  }
}

if (-not (Test-Path -LiteralPath $AppDir)) {
  throw "AppDir not found: $AppDir"
}
$AppDir = (Resolve-Path -LiteralPath $AppDir).Path

$vectorizerDir = Join-Path $AppDir "vectorizer"
$serverScript = Join-Path $vectorizerDir "server.py"
$requirementsFile = Join-Path $vectorizerDir "requirements.txt"
$requirementsAiFile = Join-Path $vectorizerDir "requirements-ai.txt"

if (-not (Test-Path -LiteralPath $serverScript)) {
  throw "Vectorizer entrypoint not found: $serverScript"
}

if (-not $SkipTaskRegistration -and -not (Test-IsAdministrator)) {
  throw "Administrator PowerShell is required to register Windows Scheduled Tasks (or pass -SkipTaskRegistration)."
}

$pythonExe = Resolve-PythonCommand

if (-not $SkipTaskRegistration) {
  $existingTask = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
  if ($existingTask -and $existingTask.State -eq "Running") {
    Write-Host "Stopping existing Scheduled Task: $TaskName"
    Stop-ScheduledTask -TaskName $TaskName
    Start-Sleep -Seconds 2
  }
}
Stop-VectorizerProcess -ServerScript $serverScript

$venvDir = Join-Path $vectorizerDir ".venv"
$venvPython = Join-Path $venvDir "Scripts\python.exe"
if (-not (Test-Path -LiteralPath $venvPython)) {
  Write-Host "Creating Python virtual environment at $venvDir..."
  Invoke-CheckedCommand -FilePath $pythonExe -Arguments @("-m", "venv", $venvDir) -Description "python -m venv"
}

Write-Host "Upgrading pip and installing vectorizer requirements..."
Invoke-CheckedCommand -FilePath $venvPython -Arguments @("-m", "pip", "install", "--upgrade", "pip") -Description "pip upgrade"
Invoke-CheckedCommand -FilePath $venvPython -Arguments @("-m", "pip", "install", "-r", $requirementsFile) -Description "pip install requirements.txt"

if ($WithAI) {
  if (-not (Test-Path -LiteralPath $requirementsAiFile)) {
    throw "AI requirements file not found: $requirementsAiFile"
  }
  Write-Host "Installing optional PyTorch / OpenBIM-FloorPlan-AI requirements..."
  Invoke-CheckedCommand -FilePath $venvPython -Arguments @("-m", "pip", "install", "-r", $requirementsAiFile) -Description "pip install requirements-ai.txt"
}

$defaultModelPath = Join-Path $vectorizerDir "models\M2_DA_FT_v2_best.pt"
$resolvedModelPath = if (-not [string]::IsNullOrWhiteSpace($ModelPath)) { $ModelPath } elseif (Test-Path -LiteralPath $defaultModelPath) { $defaultModelPath } else { "" }

$runnerScript = Join-Path $vectorizerDir "run-vectorizer.ps1"
$runnerBody = @"
[CmdletBinding()]
param()
`$ErrorActionPreference = "Stop"
`$env:VECTORIZER_HOST = "$BindHost"
`$env:VECTORIZER_PORT = "$Port"
if ("$resolvedModelPath" -ne "" -and (Test-Path -LiteralPath "$resolvedModelPath")) {
  `$env:OPENBIM_MODEL_PATH = "$resolvedModelPath"
}
& "$venvPython" "$serverScript"
exit `$LASTEXITCODE
"@
Set-Content -LiteralPath $runnerScript -Value $runnerBody -Encoding UTF8

if ($SkipTaskRegistration) {
  Write-Host "SkipTaskRegistration set: venv ready at $venvDir (run $runnerScript manually)."
  exit 0
}

$action = New-ScheduledTaskAction `
  -Execute "powershell.exe" `
  -Argument "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$runnerScript`"" `
  -WorkingDirectory $vectorizerDir

$trigger = New-ScheduledTaskTrigger -AtStartup
$settings = New-ScheduledTaskSettingsSet `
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
  -Action $action `
  -Trigger $trigger `
  -Settings $settings `
  -Principal $principal `
  -Description "LayoutStudio AI/OpenCV Floorplan Vectorizer Sidecar" `
  -Force | Out-Null

Write-Host "Starting Scheduled Task: $TaskName"
Start-ScheduledTask -TaskName $TaskName

$probeHost = if ($BindHost -in @("0.0.0.0", "::", "")) { "127.0.0.1" } else { $BindHost }
$healthUrl = "http://$probeHost`:$Port/health"
$deadline = (Get-Date).AddSeconds(25)
$healthy = $false
while ((Get-Date) -lt $deadline) {
  try {
    $res = Invoke-RestMethod -Uri $healthUrl -Method Get -TimeoutSec 3
    if ($res.ok -eq $true) {
      $healthy = $true
      Write-Host "Vectorizer install complete. Health check passed: $healthUrl (mode=$($res.mode))"
      break
    }
  } catch {
    Start-Sleep -Milliseconds 500
  }
}

if (-not $healthy) {
  throw "Health check failed: $healthUrl (inspect Scheduled Task $TaskName or run $runnerScript manually)"
}
