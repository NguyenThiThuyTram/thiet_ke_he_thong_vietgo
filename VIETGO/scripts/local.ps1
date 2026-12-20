param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('backend', 'frontend', 'database', 'db-status', 'sync-sandbox', 'quote-services', 'check', 'status')]
  [string]$Service
)

$repoRoot = Split-Path -Parent $PSScriptRoot
$envPath = Join-Path $repoRoot '.env.local'
if (-not (Test-Path -LiteralPath $envPath)) {
  throw "Missing $envPath. See BAO_CAO_DU_AN.md."
}

foreach ($line in [System.IO.File]::ReadAllLines($envPath)) {
  if ($line -notmatch '^([A-Za-z_][A-Za-z0-9_]*)=(.*)$') { continue }
  $name = $Matches[1]
  $value = $Matches[2]
  if ($value.Length -ge 2 -and (($value.StartsWith('"') -and $value.EndsWith('"')) -or ($value.StartsWith("'") -and $value.EndsWith("'")))) {
    $value = $value.Substring(1, $value.Length - 2)
  }
  [System.Environment]::SetEnvironmentVariable($name, $value, 'Process')
}
[System.Environment]::SetEnvironmentVariable('DOTENV_CONFIG_PATH', $envPath, 'Process')

if ($env:CARRIER_QUOTE_CATALOG_PATH -and -not [IO.Path]::IsPathRooted($env:CARRIER_QUOTE_CATALOG_PATH)) {
  $env:CARRIER_QUOTE_CATALOG_PATH = [IO.Path]::GetFullPath((Join-Path $repoRoot $env:CARRIER_QUOTE_CATALOG_PATH))
}

switch ($Service) {
  'backend' {
    Push-Location (Join-Path $repoRoot 'backend')
    try { & npm.cmd run start:dev } finally { Pop-Location }
  }
  'frontend' {
    Push-Location (Join-Path $repoRoot 'frontend')
    try { & npm.cmd run dev } finally { Pop-Location }
  }
  'database' {
    & docker compose --env-file $envPath -f (Join-Path $repoRoot 'backend/compose.yaml') up -d --wait postgres
  }
  'db-status' {
    Push-Location (Join-Path $repoRoot 'backend')
    try { & npm.cmd run db:status } finally { Pop-Location }
  }
  'quote-services' {
    Push-Location (Join-Path $repoRoot 'backend')
    try {
      & node --import tsx src/modules/quotes/live/provision-development-services.ts --apply-development-catalog
      if ($LASTEXITCODE) { throw "Development service provisioning failed" }
    } finally { Pop-Location }
  }
  'sync-sandbox' {
    Push-Location (Join-Path $repoRoot 'backend')
    try { & node --import tsx src/modules/quotes/catalog/sync-sandbox.mjs; if ($LASTEXITCODE) { throw "Catalog sync failed" } } finally { Pop-Location }
  }
  'check' {
    Push-Location (Join-Path $repoRoot 'backend')
    try {
      foreach ($name in @('typecheck', 'build', 'db:status')) {
        & npm.cmd run $name
        if ($LASTEXITCODE -ne 0) { throw "Backend $name failed." }
      }
    } finally { Pop-Location }
    Push-Location (Join-Path $repoRoot 'frontend')
    try {
      foreach ($name in @('lint', 'typecheck', 'test', 'build')) {
        & npm.cmd run $name
        if ($LASTEXITCODE -ne 0) { throw "Frontend $name failed." }
      }
    } finally { Pop-Location }
  }
  'status' {
    $ghnHost = ([uri]$env:GHN_BASE_URL).Host
    $ghtkHost = ([uri]$env:GHTK_BASE_URL).Host
    Write-Output "GHN: $ghnHost | GHTK: $ghtkHost"
    Write-Output "Catalog exists: $(Test-Path -LiteralPath $env:CARRIER_QUOTE_CATALOG_PATH)"
  }
}
