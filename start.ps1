# Starts SORA: data service on :8000, web app on http://localhost:3000
$root = $PSScriptRoot
if (Get-NetTCPConnection -State Listen -LocalPort 3000,8000 -ErrorAction SilentlyContinue) {
    Write-Host "Ports 3000 or 8000 are in use. Close the SORA window that is already running (Ctrl+C), then try again."
    exit 1
}
if (-not (Test-Path "$root\.venv")) {
    python -m venv "$root\.venv"
    & "$root\.venv\Scripts\python.exe" -m pip install -r "$root\backend\requirements.txt"
}
$python = "$root\.venv\Scripts\python.exe"
Push-Location "$root\backend"
if (-not (Test-Path "$root\backend\data\sora.db")) { & $python -m sora.build }
$api = Start-Process $python -ArgumentList "-m uvicorn sora.api:app --port 8000" -PassThru -NoNewWindow
Pop-Location
Push-Location "$root\frontend"
try {
    if (-not (Test-Path node_modules)) { npm install }
    npm run build
    npm run start
} finally {
    Stop-Process -Id $api.Id -ErrorAction SilentlyContinue
    Pop-Location
}
