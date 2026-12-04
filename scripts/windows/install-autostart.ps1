$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$envFile = Join-Path $repoRoot '.env'
$exampleFile = Join-Path $repoRoot '.env.example'

if (-not (Test-Path $envFile)) {
  Copy-Item $exampleFile $envFile
  throw 'Created .env from .env.example. Edit its passwords, JWT secret, and LAN IP, then run this installer again.'
}

$envContents = Get-Content -Path $envFile -Raw
if ($envContents -match 'replace-with-') {
  throw 'Replace all example passwords and secrets in .env before installing the startup tasks.'
}

$startScript = Join-Path $PSScriptRoot 'start-attendance.ps1'
$updateScript = Join-Path $PSScriptRoot 'update-attendance.ps1'
$powershell = Join-Path $PSHOME 'powershell.exe'
$currentUser = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$principal = New-ScheduledTaskPrincipal -UserId $currentUser -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
$startAction = New-ScheduledTaskAction -Execute $powershell -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$startScript`""
$updateAction = New-ScheduledTaskAction -Execute $powershell -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$updateScript`""
$startTrigger = New-ScheduledTaskTrigger -AtLogOn -User $currentUser
$updateTrigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(5) -RepetitionInterval (New-TimeSpan -Minutes 5) -RepetitionDuration (New-TimeSpan -Days 3650)

Register-ScheduledTask -TaskName 'VScanAttendanceStart' -Action $startAction -Trigger $startTrigger -Principal $principal -Settings $settings -Description 'Start VScan attendance containers and open the web dashboard at Windows login.' -Force | Out-Null
Register-ScheduledTask -TaskName 'VScanAttendanceUpdate' -Action $updateAction -Trigger $updateTrigger -Principal $principal -Settings $settings -Description 'Check GHCR for attendance image updates every five minutes.' -Force | Out-Null
Start-ScheduledTask -TaskName 'VScanAttendanceStart'

Write-Host 'Installed Windows login startup and five-minute update tasks.'
Write-Host 'Ensure Docker Desktop is configured to start at login and sign in to ghcr.io if the packages are private.'
Write-Host 'To remove these tasks, run: Unregister-ScheduledTask -TaskName VScanAttendanceStart,VScanAttendanceUpdate -Confirm:$false'
