param(
  [ValidateSet('setup','start','stop','restart','status')][string]$Action = 'setup',
  [switch]$InstallDependencies,
  [switch]$StartDatabase,
  [switch]$Start
)
$ErrorActionPreference = 'Stop'
$backendRoot = (Resolve-Path (Join-Path $PSScriptRoot '../../../..')).Path
$frontendRoot = Join-Path (Split-Path $backendRoot -Parent) 'frontend'
$launcher = Join-Path $PSScriptRoot 'Start-QuotesDemo.ps1'
if ($Action -ne 'setup') {
  if ($Action -eq 'restart') { & $launcher -Action stop -Profile hybrid; & $launcher -Action start -Profile hybrid }
  else { & $launcher -Action $Action -Profile hybrid }
  exit
}
$nodeExe = Join-Path $env:TEMP 'vietgo-node24-runtime/node-v24.24.0-win-x64/node.exe'
if (-not (Test-Path -LiteralPath $nodeExe)) { $nodeExe = (Get-Command node -ErrorAction Stop).Source }
$version = [version]((& $nodeExe --version).TrimStart('v'))
if ($version -lt [version]'24.14.1' -or $version -ge [version]'25.0.0') { throw 'Use Node >=24.14.1 <25.' }
foreach ($file in @('.env','.env.sandbox.local')) {
  if (-not (Test-Path -LiteralPath (Join-Path $backendRoot $file))) { throw "Missing backend/$file. Receive private config or copy catalog/templates examples and configure locally." }
}
$oldPath = $env:PATH
try {
  $env:PATH = (Split-Path $nodeExe -Parent) + [IO.Path]::PathSeparator + $env:PATH
  if ($InstallDependencies) {
    foreach ($directory in @($backendRoot,$frontendRoot)) {
      Push-Location $directory
      try { & npm.cmd ci; if ($LASTEXITCODE -ne 0) { throw 'npm ci failed.' } }
      finally { Pop-Location }
    }
  }
  Push-Location $backendRoot
  try {
    if ($StartDatabase) {
      $docker = Get-Command docker -ErrorAction SilentlyContinue
      $dockerExe = if ($docker) { $docker.Source } else { Join-Path $env:ProgramFiles 'Docker/Docker/resources/bin/docker.exe' }
      if (-not (Test-Path -LiteralPath $dockerExe)) { throw 'Docker Engine/CLI required.' }
      & $dockerExe compose --env-file .env -f compose.yaml up -d --wait postgres
      if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL startup failed; existing database credentials must match .env. No volume reset is performed.' }
    }
    & $nodeExe node_modules/prisma/build/index.js generate
    if ($LASTEXITCODE -ne 0) { throw 'Prisma client generation failed.' }
    & $nodeExe --import tsx src/modules/quotes/catalog/hybrid.mts prepare
    if ($LASTEXITCODE -ne 0) { throw 'Hybrid prepare failed. Check local credentials/database; no production fallback.' }
  } finally { Pop-Location }
} finally { $env:PATH = $oldPath }
if ($Start) { & $launcher -Action start -Profile hybrid }
else { Write-Output 'Hybrid prepared. Use Setup-QuotesHybrid.ps1 -Action start.' }
