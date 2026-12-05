$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$composeFile = Join-Path $repoRoot 'docker-compose.yml'

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  throw 'Docker CLI was not found. Install Docker Desktop and enable its command-line tools.'
}

Push-Location $repoRoot
try {
  docker info *> $null
  if ($LASTEXITCODE -ne 0) { return }

  $runningServices = @(docker compose -f $composeFile ps --services --filter status=running)
  if ($LASTEXITCODE -ne 0) { throw 'Could not check the attendance service status.' }

  docker compose -f $composeFile pull
  if ($LASTEXITCODE -ne 0) { throw 'Could not pull the latest attendance images. Check GHCR login and network access.' }

  if (($runningServices -contains 'api') -and ($runningServices -contains 'web')) {
    docker compose -f $composeFile up --detach --remove-orphans
    if ($LASTEXITCODE -ne 0) { throw 'Could not update the running attendance services.' }
  }
} finally {
  Pop-Location
}
