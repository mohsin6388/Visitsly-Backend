# Visitsly - Task B tests (v2). Read-only, kuch change nahi karta.
# Backend root se chalao:
#   powershell -ExecutionPolicy Bypass -File .\check-tenant-strict-v2.ps1

$envFile = Get-ChildItem -Recurse -Filter env.js |
  Where-Object { $_.FullName -notmatch "node_modules" -and $_.FullName -match "config" } |
  Select-Object -First 1
if (-not $envFile) { Write-Host "env.js nahi mila" -ForegroundColor Red; exit 1 }
Write-Host "env.js: $($envFile.FullName)" -ForegroundColor Cyan

# JS ko temp file mein likho (quotes ka issue nahi)
$tmp = Join-Path $env:TEMP "tenant-test.js"
$lines = @(
  'try {',
  '  const e = require(process.argv[2]);',
  '  const v = e.metaWhatsapp.accessToken;',
  '  console.log("OK accessToken:", v ? "(value present)" : String(v));',
  '  console.log("verifyToken/appSecret readable:", typeof e.metaWhatsapp.verifyToken, typeof e.metaWhatsapp.appSecret);',
  '} catch (err) {',
  '  console.log("THROW:", err.code || "", err.message);',
  '}'
)
Set-Content -Path $tmp -Value $lines -Encoding UTF8

function Run-Test($label, $vars) {
  Write-Host ""
  Write-Host "--- $label ---" -ForegroundColor Yellow
  $old = @{}
  foreach ($k in $vars.Keys) {
    $old[$k] = [Environment]::GetEnvironmentVariable($k)
    Set-Item "Env:$k" $vars[$k]
  }
  node $tmp $envFile.FullName
  foreach ($k in $vars.Keys) {
    if ($null -eq $old[$k]) { Remove-Item "Env:$k" -ErrorAction SilentlyContinue }
    else { Set-Item "Env:$k" $old[$k] }
  }
}

Run-Test "Test 1: env var nahi (expected: OK)" @{}
Run-Test "Test 2: STRICT=true (expected: THROW TENANT_CONTEXT_MISSING)" @{ STRICT_TENANT_CONTEXT = "true" }
Run-Test "Test 3: STRICT=true + SAAS_MODE=false (expected: OK)" @{ STRICT_TENANT_CONTEXT = "true"; SAAS_MODE = "false" }

Remove-Item $tmp -ErrorAction SilentlyContinue