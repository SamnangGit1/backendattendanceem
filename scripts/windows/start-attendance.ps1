$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$composeFile = Join-Path $repoRoot 'docker-compose.yml'

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  throw 'Docker CLI was not found. Install Docker Desktop and enable its command-line tools.'
}

$dockerDesktop = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
if (Test-Path $dockerDesktop) {
  Start-Process -FilePath $dockerDesktop
}

$deadline = (Get-Date).AddMinutes(5)
do {
  docker info *> $null
  if ($LASTEXITCODE -eq 0) { break }
  Start-Sleep -Seconds 5
} while ((Get-Date) -lt $deadline)

if ($LASTEXITCODE -ne 0) {
  throw 'Docker Desktop did not become ready within five minutes.'
}

Push-Location $repoRoot
try {
  docker compose -f $composeFile pull
  if ($LASTEXITCODE -ne 0) { throw 'Could not pull the attendance images. Check GHCR login and network access.' }
  docker compose -f $composeFile up --detach
  if ($LASTEXITCODE -ne 0) { throw 'Could not start the attendance services.' }
} finally {
  Pop-Location
}

$deadline = (Get-Date).AddMinutes(3)
$webReady = $false
$lastWebError = 'The web service did not respond.'
do {
  try {
    Invoke-WebRequest -Uri 'http://localhost:3001/' -TimeoutSec 5 -UseBasicParsing | Out-Null
    $webReady = $true
  } catch {
    $lastWebError = $_.Exception.Message
    Start-Sleep -Seconds 3
  }
} while (-not $webReady -and (Get-Date) -lt $deadline)

if (-not $webReady) {
  throw "The web service did not become ready within three minutes: $lastWebError"
}

Start-Process 'http://localhost:3001'
