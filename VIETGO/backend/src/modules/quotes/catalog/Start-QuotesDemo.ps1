param([ValidateSet('start','stop','status','sync')][string]$Action = 'start', [ValidateSet('production','hybrid')][string]$Profile = 'hybrid')
$ErrorActionPreference = 'Stop'
$backendRoot = (Resolve-Path (Join-Path $PSScriptRoot '../../../..')).Path
$frontendRoot = Join-Path (Split-Path $backendRoot -Parent) 'frontend'
$runtimeDirectory = Join-Path $env:TEMP $(if ($Profile -eq 'hybrid') { 'vietgo-quotes-hybrid' } else { 'vietgo-quotes-nationwide' })
New-Item -ItemType Directory -Path $runtimeDirectory -Force | Out-Null
$processFile = Join-Path $runtimeDirectory 'processes.json'
$nodeExe = Join-Path $env:TEMP 'vietgo-node24-runtime/node-v24.24.0-win-x64/node.exe'
if (-not (Test-Path -LiteralPath $nodeExe)) { $nodeExe = (Get-Command node -ErrorAction Stop).Source }
$nodeVersion = [version]((& $nodeExe --version).TrimStart('v'))
if ($nodeVersion -lt [version]'24.14.1' -or $nodeVersion -ge [version]'25.0.0') { throw 'Use Node >=24.14.1 <25; do not change package engines.' }
if ($Action -eq 'status') {
  foreach ($url in @('http://127.0.0.1:5187/dang-nhap', 'http://127.0.0.1:3036/api/v1/users/me')) {
    try { $r = Invoke-WebRequest -Uri $url -UseBasicParsing; Write-Output "$url HTTP $($r.StatusCode)" }
    catch { if ($_.Exception.Response) { Write-Output "$url HTTP $([int]$_.Exception.Response.StatusCode)" } else { Write-Output "$url unavailable" } }
  }
  exit
}
if ($Action -eq 'stop') {
  if (Test-Path -LiteralPath $processFile) {
    $state = Get-Content -LiteralPath $processFile -Raw | ConvertFrom-Json
    foreach ($processId in @($state.backend, $state.frontend)) {
      $process = Get-CimInstance Win32_Process -Filter "ProcessId=$processId" -ErrorAction SilentlyContinue
      if ($process -and ($process.CommandLine -like '*src/modules/quotes/catalog/demo.mts --quote-only*' -or $process.CommandLine -like '*vite.js*--port 5187*')) { Stop-Process -Id $processId }
    }
  }
  exit
}
$catalogPath = if ($Profile -eq 'hybrid') { Join-Path $backendRoot 'src/modules/quotes/catalog/hybrid.snapshot.json' } else { Join-Path $runtimeDirectory 'catalog-production.json' }
if ($Action -eq 'sync' -or -not (Test-Path -LiteralPath $catalogPath)) {
  Push-Location $backendRoot
  try { if ($Profile -eq 'hybrid') { & $nodeExe --import tsx src/modules/quotes/catalog/hybrid.mts sync } else { & $nodeExe --import tsx src/modules/quotes/catalog/sync.mts .env }; if ($LASTEXITCODE -ne 0) { throw 'Catalogue sync failed; last-known-good retained.' } }
  finally { Pop-Location }
  if ($Action -eq 'sync') { exit }
}
if ($Profile -eq 'production' -and -not (Test-Path -LiteralPath (Join-Path $backendRoot '.env'))) { throw 'Configure backend/.env from catalog/production.env.example locally; never paste tokens into chat.' }
foreach ($port in @(3036,5187)) {
  $client = [Net.Sockets.TcpClient]::new()
  try {
    if ($client.ConnectAsync('127.0.0.1', $port).Wait(500) -and $client.Connected) { throw "Port $port is already in use. Stop the owned demo first; do not stop an unknown process." }
  } catch [AggregateException] { } finally { $client.Dispose() }
}
$arguments = '--import tsx src/modules/quotes/catalog/demo.mts --quote-only' + $(if ($Profile -eq 'hybrid') { ' --hybrid' } else { '' })
if ($Profile -eq 'hybrid' -and -not (Test-Path -LiteralPath (Join-Path $backendRoot '.env.quotes-hybrid.local'))) { throw 'Run hybrid.mts prepare first; never paste credentials into chat.' }
$backend = Start-Process -FilePath $nodeExe -ArgumentList $arguments -WorkingDirectory $backendRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $runtimeDirectory 'backend.log') -RedirectStandardError (Join-Path $runtimeDirectory 'backend-error.log') -PassThru
$oldApi = $env:VITE_API_BASE_URL
$oldCatalog = $env:VITE_QUOTE_ADDRESS_CATALOG_URL
$oldProfile = $env:VITE_QUOTES_PROFILE
try {
  $env:VITE_API_BASE_URL = 'http://127.0.0.1:3036/api/v1'
  $env:VITE_QUOTE_ADDRESS_CATALOG_URL = ''
  $env:VITE_QUOTES_PROFILE = $Profile
  $frontend = Start-Process -FilePath $nodeExe -ArgumentList 'node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5187 --strictPort --bypass-lock' -WorkingDirectory $frontendRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $runtimeDirectory 'frontend.log') -RedirectStandardError (Join-Path $runtimeDirectory 'frontend-error.log') -PassThru
} finally { $env:VITE_API_BASE_URL = $oldApi; $env:VITE_QUOTE_ADDRESS_CATALOG_URL = $oldCatalog; $env:VITE_QUOTES_PROFILE = $oldProfile }
@{ backend = $backend.Id; frontend = $frontend.Id; startedAt = (Get-Date).ToString('o') } | ConvertTo-Json | Set-Content -LiteralPath $processFile -Encoding UTF8
Write-Output 'Quotes demo: http://127.0.0.1:5187/dang-ky ; API3036; official Auth; no shipment operations; backend TTL120min.'
