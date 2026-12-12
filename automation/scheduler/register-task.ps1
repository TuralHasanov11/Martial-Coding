# NOT ACTIVE: kept for possible later use. The Claude desktop scheduled task runs the pipeline now
# (see docs/adr/0014-storyboards-by-claude-desktop-scheduled-task.md).
<#
.SYNOPSIS
  Registers (or removes) the hourly Windows scheduled task for the Martial Coding pipeline.
  This is the alternative to the GitHub Actions schedule: it runs on this PC, also when no
  terminal is open and when you are signed out, but only while the PC is switched on.

.EXAMPLE
  # From an elevated PowerShell (Run as administrator):
  powershell -ExecutionPolicy Bypass -File .\automation\scheduler\register-task.ps1

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\automation\scheduler\register-task.ps1 -WakeToRun

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\automation\scheduler\register-task.ps1 -Unregister
#>
param(
  [string]$TaskName = "MartialCoding-VideoPipeline",
  [ValidateRange(15, 1440)][int]$EveryMinutes = 60,
  [switch]$WakeToRun,
  [switch]$Unregister
)
$ErrorActionPreference = "Stop"

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
  throw "Run this script from PowerShell opened with 'Run as administrator' (needed for a task that runs while you are signed out)."
}

if ($Unregister) {
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
  Write-Host "Removed scheduled task '$TaskName'."
  exit 0
}

$runner = Join-Path $PSScriptRoot "run-pipeline.ps1"
$automation = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path (Join-Path $automation ".env"))) {
  Write-Warning "automation\.env not found. Copy .env.example to .env and fill it in before the first run."
}

$action = New-ScheduledTaskAction -Execute "powershell.exe" `
  -Argument "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$runner`"" `
  -WorkingDirectory $automation

# Start in two minutes, then repeat forever at the chosen interval.
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(2) `
  -RepetitionInterval (New-TimeSpan -Minutes $EveryMinutes)

# S4U: runs whether or not you are signed in, without storing your password.
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType S4U -RunLevel Limited

$settingsArgs = @{
  StartWhenAvailable         = $true   # catch up after the PC was off or asleep
  MultipleInstances          = "IgnoreNew"
  ExecutionTimeLimit         = (New-TimeSpan -Hours 5)
  AllowStartIfOnBatteries    = $true
  DontStopIfGoingOnBatteries = $true
  RunOnlyIfNetworkAvailable  = $true
  WakeToRun                  = [bool]$WakeToRun
}
$settings = New-ScheduledTaskSettingsSet @settingsArgs

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal `
  -Settings $settings -Description "Martial Coding: scan blogs hourly and produce English Shorts." -Force | Out-Null

Write-Host "Registered '$TaskName': every $EveryMinutes minutes, first run at $((Get-Date).AddMinutes(2).ToString('HH:mm'))."
Write-Host "Logs: $automation\logs\pipeline-YYYY-MM-DD.log"
Write-Host "Run now:  Start-ScheduledTask -TaskName '$TaskName'"
