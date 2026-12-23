# =============================================================================
# Modern Store Desktop ERP — Automated Local PostgreSQL 16 Setup Script
# =============================================================================
param(
  [string]$PgInstaller = "F:\temp\postgresql-16.16-4-windows-x64.exe",
  [string]$PgPassword  = "",
  [int]$PgPort         = 5432,
  [string]$DbName      = "modern_store_erp"
)

if ([string]::IsNullOrWhiteSpace($PgPassword)) {
  $sec = Read-Host "Enter a local PostgreSQL password for user 'postgres'" -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
  $PgPassword = [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
}

$ErrorActionPreference = "Stop"

if (-not (Test-Path $PgInstaller)) {
  throw "PostgreSQL installer not found at: $PgInstaller"
}

Write-Host "[1/4] Installing PostgreSQL 16 (minimal UI, port $PgPort)..." -ForegroundColor Cyan
$argsList = @(
  "--mode", "unattended",
  "--unattendedmodeui", "minimal",
  "--superpassword", $PgPassword,
  "--servicename", "postgresql-x64-16",
  "--serverport", "$PgPort",
  "--prefix", "`"C:\Program Files\PostgreSQL\16`"",
  "--datadir", "`"C:\Program Files\PostgreSQL\16\data`"",
  "--enable-components", "server,commandlinetools"
)

$proc = Start-Process -FilePath $PgInstaller -ArgumentList $argsList -Verb RunAs -Wait -PassThru
if ($proc.ExitCode -ne 0) {
  throw "PostgreSQL installer exited with code $($proc.ExitCode)"
}

Write-Host "[2/4] Ensuring PostgreSQL service is running..." -ForegroundColor Cyan
Start-Service -Name "postgresql-x64-16" -ErrorAction SilentlyContinue
Start-Sleep -Seconds 3

$psql = "C:\Program Files\PostgreSQL\16\bin\psql.exe"
$env:PGPASSWORD = $PgPassword

Write-Host "[3/4] Creating UTF-8 database '$DbName' if missing..." -ForegroundColor Cyan
$exists = & $psql -h 127.0.0.1 -p $PgPort -U postgres -tAc "SELECT 1 FROM pg_database WHERE datname='$DbName';"
if ($exists -ne "1") {
  & $psql -h 127.0.0.1 -p $PgPort -U postgres -c "CREATE DATABASE $DbName WITH ENCODING 'UTF8';"
}

Write-Host "[4/4] Writing local .env and running Prisma migrations + seed..." -ForegroundColor Cyan
$encodedPw = [System.Uri]::EscapeDataString($PgPassword)
$envContent = @"
NODE_ENV=development
API_HOST=127.0.0.1
API_PORT=4100
CORS_ORIGIN=http://127.0.0.1:5173
DATABASE_URL="postgresql://postgres:$encodedPw@127.0.0.1:$PgPort/$DbName?schema=public"
ERP_RUNTIME_DATA_DIR="./runtime-data"
APP_TIMEZONE="Africa/Cairo"
DEFAULT_CURRENCY="EGP"
"@
Set-Content -Path "f:\modern_store\.env" -Value $envContent -Encoding utf8

Set-Location "f:\modern_store"
$env:DATABASE_URL = "postgresql://postgres:$encodedPw@127.0.0.1:$PgPort/$DbName?schema=public"
npm.cmd run db:migrate:deploy
npm.cmd run db:seed

Write-Host "SUCCESS! PostgreSQL 16 is installed, migrated, and seeded!" -ForegroundColor Green
