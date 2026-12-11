param([ValidateSet('Serve', 'Browser', 'Http')][string]$Mode = 'Serve')

$ErrorActionPreference = 'Stop'
$shipmentBackend = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../../../..')).Path
$shipmentContainer = 'vietgo-shipment-qa-' + [Guid]::NewGuid().ToString('N').Substring(0, 12)
$shipmentBytes = New-Object byte[] 24
$shipmentRandom = [Security.Cryptography.RandomNumberGenerator]::Create()
$shipmentRandom.GetBytes($shipmentBytes)
$shipmentRandom.Dispose()
$shipmentPassword = [BitConverter]::ToString($shipmentBytes).Replace('-', '')
$shipmentSavedEnv = @{}
foreach ($shipmentEnvName in @('POSTGRES_PASSWORD', 'DOTENV_CONFIG_PATH', 'SHIPMENTS_TEST_DATABASE_URL', 'DATABASE_URL')) {
  $shipmentSavedEnv[$shipmentEnvName] = [Environment]::GetEnvironmentVariable($shipmentEnvName, 'Process')
}
$shipmentStarted = $false
Push-Location -LiteralPath $shipmentBackend
try {
  $env:POSTGRES_PASSWORD = $shipmentPassword
  $env:DOTENV_CONFIG_PATH = 'NUL'
  docker run --pull never --rm -d --name $shipmentContainer --tmpfs '/var/lib/postgresql/data:rw,size=128m' `
    -e POSTGRES_USER=shipment_test -e POSTGRES_DB=shipment_test -e POSTGRES_PASSWORD -p '127.0.0.1::5432' postgres:16-alpine | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Could not start isolated QA PostgreSQL.' }
  $shipmentStarted = $true
  $shipmentReady = $false
  for ($shipmentCheck = 0; $shipmentCheck -lt 40; $shipmentCheck++) {
    docker exec $shipmentContainer pg_isready -h 127.0.0.1 -U shipment_test -d shipment_test | Out-Null
    if ($LASTEXITCODE -eq 0) { $shipmentReady = $true; break }
    Start-Sleep -Milliseconds 500
  }
  if (-not $shipmentReady) { throw 'QA PostgreSQL did not become ready.' }
  $shipmentPortMapping = docker port $shipmentContainer 5432/tcp
  if ($shipmentPortMapping -notmatch '^127\.0\.0\.1:(\d+)$') { throw 'Expected a loopback PostgreSQL QA port.' }
  $shipmentPort = $Matches[1]
  $env:SHIPMENTS_TEST_DATABASE_URL = "postgresql://shipment_test:$shipmentPassword@127.0.0.1:$shipmentPort/shipment_test"
  $env:DATABASE_URL = $env:SHIPMENTS_TEST_DATABASE_URL
  npm.cmd run db:deploy
  if ($LASTEXITCODE -ne 0) { throw 'QA migration failed.' }

  switch ($Mode) {
    'Http' { node --import tsx --test --test-isolation=none src/modules/shipments/tests/booking-rules.test.ts src/modules/shipments/tests/shipments.integration.test.ts }
    'Browser' { node --import tsx src/modules/shipments/qa/start-shipment-qa.mjs --browser }
    'Serve' { node --import tsx src/modules/shipments/qa/start-shipment-qa.mjs }
  }
  if ($LASTEXITCODE -ne 0) { throw "Shipment QA $Mode failed." }
} finally {
  if ($shipmentStarted) { docker stop $shipmentContainer | Out-Null }
  foreach ($shipmentEnvName in $shipmentSavedEnv.Keys) {
    [Environment]::SetEnvironmentVariable($shipmentEnvName, $shipmentSavedEnv[$shipmentEnvName], 'Process')
  }
  Pop-Location
}
