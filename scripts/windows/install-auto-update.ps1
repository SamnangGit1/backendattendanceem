$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$envFile = Join-Path $repoRoot '.env'

if (-not (Test-Path $envFile)) {
  throw 'Create and configure the repository .env file before enabling image updates.'
}

$updateScript = Join-Path $PSScriptRoot 'update-attendance.ps1'
$powershell = Join-Path $PSHOME 'powershell.exe'
$currentUser = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$principal = New-ScheduledTaskPrincipal -UserId $currentUser -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
$action = New-ScheduledTaskAction -Execute $powershell -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$updateScript`""
$logonTrigger = New-ScheduledTaskTrigger -AtLogOn -User $currentUser
$repeatTrigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(5) -RepetitionInterval (New-TimeSpan -Minutes 5) -RepetitionDuration (New-TimeSpan -Days 3650)

Register-ScheduledTask -TaskName 'VScanAttendanceUpdate' -Action $action -Trigger @($logonTrigger, $repeatTrigger) -Principal $principal -Settings $settings -Description 'Pull newly published VScan attendance images from GHCR. Does not start stopped services.' -Force | Out-Null

Write-Host 'Installed the five-minute GHCR image update task. It does not start Docker Desktop or stopped attendance services.'
Write-Host 'Double-click start-attendance.cmd whenever you want to start the server and open the dashboard.'
Write-Host 'To remove automatic image updates, run: Unregister-ScheduledTask -TaskName VScanAttendanceUpdate -Confirm:$false'
