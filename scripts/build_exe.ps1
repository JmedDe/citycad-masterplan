param(
  [switch]$SkipFrontend
)

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot
Set-Location $RootDir

if (-not $SkipFrontend) {
  Write-Host "[1/3] Compilando frontend (Vite + TypeScript)..." -ForegroundColor Cyan
  $env:PATH = "C:\Program Files\nodejs;" + $env:PATH
  Push-Location (Join-Path $RootDir "frontend")
  try {
    npm run build
    if ($LASTEXITCODE -ne 0) { throw "Falló npm run build" }
  } finally {
    Pop-Location
  }
}

Write-Host "[2/3] Ejecutando pruebas backend (pytest)..." -ForegroundColor Cyan
& (Join-Path $RootDir ".venv\Scripts\python.exe") -m pytest (Join-Path $RootDir "tests") -v
if ($LASTEXITCODE -ne 0) { throw "Fallaron las pruebas pytest" }

Write-Host "[3/3] Empaquetando ejecutable con PyInstaller..." -ForegroundColor Cyan
& (Join-Path $RootDir ".venv\Scripts\pyinstaller.exe") --noconfirm --clean (Join-Path $RootDir "CityCadMasterplan.spec")
if ($LASTEXITCODE -ne 0) { throw "Falló PyInstaller" }

$ExePath = Join-Path $RootDir "dist\CityCadMasterplan\CityCadMasterplan.exe"
Write-Host ""
Write-Host "Build completado: $ExePath" -ForegroundColor Green
