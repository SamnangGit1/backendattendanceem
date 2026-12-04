$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$composeFile = Join-Path $repoRoot 'docker-compose.yml'

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  throw 'Docker CLI was not found. Install Docker Desktop and enable its command-line tools.'
}

Push-Location $repoRoot
try {
  docker info *> $null
  if ($LASTEXITCODE -ne 0) { throw 'Docker Desktop is not running.' }
  docker compose -f $composeFile pull
  if ($LASTEXITCODE -ne 0) { throw 'Could not pull the latest attendance images. Check GHCR login and network access.' }
  docker compose -f $composeFile up --detach --remove-orphans
  if ($LASTEXITCODE -ne 0) { throw 'Could not update the attendance services.' }
} finally {
  Pop-Location
}
