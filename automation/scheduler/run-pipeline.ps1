# NOT ACTIVE: kept for possible later use. The Claude desktop scheduled task runs the pipeline now
# (see docs/adr/0014-storyboards-by-claude-desktop-scheduled-task.md).
<#
.SYNOPSIS
  One run of the Martial Coding video pipeline (scan sources, produce queued videos).
  Windows Task Scheduler calls this every hour; see register-task.ps1.

  Reads settings from automation\.env (copy .env.example). Output goes to
  automation\logs\pipeline-YYYY-MM-DD.log; logs older than 30 days are removed.
#>
$ErrorActionPreference = "Stop"
$automation = Split-Path -Parent $PSScriptRoot
Set-Location $automation

$logDir = Join-Path $automation "logs"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$log = Join-Path $logDir ("pipeline-{0:yyyy-MM-dd}.log" -f (Get-Date))
Get-ChildItem $logDir -Filter "pipeline-*.log" | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-30) } | Remove-Item -Force

# Only one run at a time: a long render can outlast the hourly trigger.
$mutex = New-Object System.Threading.Mutex($false, "Local\MartialCodingVideoPipeline")
if (-not $mutex.WaitOne(0)) {
  Add-Content $log ("{0:s} Previous run still active; skipping." -f (Get-Date))
  exit 0
}

try {
  $npm = (Get-Command npm.cmd -ErrorAction SilentlyContinue).Source
  if (-not $npm) { throw "npm.cmd not found on PATH. Install Node.js 22+ for all users, then re-run register-task.ps1." }
  Add-Content $log ("{0:s} Run started" -f (Get-Date))
  & $npm run run *>> $log
  $code = $LASTEXITCODE
  Add-Content $log ("{0:s} Run finished with exit code {1}" -f (Get-Date), $code)
  exit $code
}
catch {
  Add-Content $log ("{0:s} Run failed: {1}" -f (Get-Date), $_.Exception.Message)
  exit 1
}
finally {
  $mutex.ReleaseMutex()
  $mutex.Dispose()
}
