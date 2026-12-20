$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$Py = Join-Path $Root ".venv\Scripts\python.exe"
$Frontend = Join-Path $Root "frontend"

$env:Path = "C:\Program Files\nodejs;$env:Path"

Write-Host "Iniciando Vite dev server..." -ForegroundColor Yellow
$viteProc = Start-Process -FilePath "npm.cmd" -ArgumentList "run","dev" -WorkingDirectory $Frontend -PassThru

Start-Sleep -Seconds 2

try {
  & $Py (Join-Path $Root "backend\main.py") --dev
} finally {
  if ($viteProc -and -not $viteProc.HasExited) {
    Stop-Process -Id $viteProc.Id -Force -ErrorAction SilentlyContinue
  }
}
