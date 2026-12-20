$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$Py = Join-Path $Root ".venv\Scripts\python.exe"
$Main = Join-Path $Root "backend\main.py"

if (-not (Test-Path $Py)) {
  Write-Error "No se encontró el entorno virtual en $Py"
  exit 1
}

& $Py $Main
