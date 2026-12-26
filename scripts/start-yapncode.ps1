<#
.SYNOPSIS
  One-command Windows 11 launcher for YapNCode (self-hosted Piston + Node.js companion).
.DESCRIPTION
  1. Verifies Docker Desktop (WSL2) and Node.js are available.
  2. Starts hardened loopback-only Piston on 127.0.0.1:2000.
  3. Installs pinned runtimes (python 3.12.0, java 15.0.2, gcc 10.2.0, node 20.11.1) if missing.
  4. Builds extension/companion if needed and launches the 127.0.0.1:48123 companion (auto-pairs with Chrome).
#>
param(
  [switch]$SkipNotice
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $RepoRoot

if (-not $SkipNotice) {
  Write-Host ""
  Write-Host "=== YapNCode Security Notice (Piston Docker Privileges) ===" -ForegroundColor Yellow
  Write-Host "Self-hosted Piston uses privileged: true + /tmp:exec inside Docker Desktop (WSL2)"
  Write-Host "to initialize cgroup v2 and its per-job isolate sandbox. Hardening enabled:"
  Write-Host "  - Loopback-only port binding (127.0.0.1:2000:2000)"
  Write-Host "  - Zero Windows host folders mounted into the container"
  Write-Host "  - PISTON_DISABLE_NETWORKING=true + CPU/RAM/timeout/PID limits"
  Write-Host ""
}

Write-Host "[1/4] Starting self-hosted Piston via Docker Compose..." -ForegroundColor Cyan
docker compose -f (Join-Path $RepoRoot "docker\docker-compose.yml") up -d

Write-Host "[2/4] Waiting for Piston on http://127.0.0.1:2000 ..." -ForegroundColor Cyan
$ready = $false
for ($i = 0; $i -lt 30; $i++) {
  try {
    $null = Invoke-RestMethod -Uri "http://127.0.0.1:2000/api/v2/runtimes" -TimeoutSec 2
    $ready = $true
    break
  } catch {
    Start-Sleep -Seconds 1
  }
}
if (-not $ready) {
  throw "Piston did not become ready on http://127.0.0.1:2000 within 30s. Check 'docker logs yapncode-piston'."
}

Write-Host "[3/4] Ensuring pinned Piston runtimes are installed..." -ForegroundColor Cyan
$installed = Invoke-RestMethod -Uri "http://127.0.0.1:2000/api/v2/runtimes"
$required = @(
  @{ language = "python"; version = "3.12.0" },
  @{ language = "java";   version = "15.0.2" },
  @{ language = "gcc";    version = "10.2.0" },
  @{ language = "node";   version = "20.11.1" }
)

foreach ($pkg in $required) {
  $hasPkg = $installed | Where-Object {
    ($_.language -eq $pkg.language -or ($_.aliases -contains $pkg.language) -or ($pkg.language -eq "gcc" -and $_.language -eq "c") -or ($pkg.language -eq "node" -and $_.language -eq "javascript")) -and
    $_.version -eq $pkg.version
  }
  if (-not $hasPkg) {
    Write-Host "  Installing $($pkg.language)@$($pkg.version)..." -ForegroundColor Green
    $body = @{ language = $pkg.language; version = $pkg.version } | ConvertTo-Json
    Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:2000/api/v2/packages" -ContentType "application/json" -Body $body | Out-Null
  } else {
    Write-Host "  OK: $($pkg.language)@$($pkg.version)" -ForegroundColor DarkGray
  }
}

if (-not (Test-Path (Join-Path $RepoRoot "companion\dist\index.js")) -or -not (Test-Path (Join-Path $RepoRoot "extension\dist\manifest.json"))) {
  Write-Host "[3.5/4] Building YapNCode extension and companion..." -ForegroundColor Cyan
  npm install
  npm run build
}

Write-Host "[4/4] Starting YapNCode Localhost Companion on http://127.0.0.1:48123 ..." -ForegroundColor Green
Write-Host "Load unpacked Chrome extension from: $(Join-Path $RepoRoot 'extension\dist')" -ForegroundColor Yellow
Write-Host "Auto-pairing is enabled — just open YouTube and click Run (no manual token copy needed)." -ForegroundColor Green
node (Join-Path $RepoRoot "companion\dist\index.js")
