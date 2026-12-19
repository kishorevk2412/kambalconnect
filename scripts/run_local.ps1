# KambalConnect — 1-Command Local Launcher (Windows PowerShell)
param(
    [int]$Port = 8005,
    [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$VenvDir = Join-Path $Root ".venv"
$PythonExe = Join-Path $VenvDir "Scripts\python.exe"

# Locate Python 3.12+ (falls back to py launcher or uv)
if (-not (Test-Path $PythonExe)) {
    Write-Host "Creating Python virtual environment in .venv..." -ForegroundColor Cyan
    $SysPy = "$env:LOCALAPPDATA\Programs\Python\Python312\python.exe"
    if (Test-Path $SysPy) {
        & $SysPy -m venv $VenvDir
    } elseif (Get-Command py -ErrorAction SilentlyContinue) {
        py -3 -m venv $VenvDir
    } elseif (Get-Command uv -ErrorAction SilentlyContinue) {
        uv venv $VenvDir --python 3.12
    } else {
        throw "Python 3.12+ not found. Install Python from https://www.python.org/downloads/ and re-run."
    }
}

Write-Host "Installing / verifying backend dependencies..." -ForegroundColor Cyan
& $PythonExe -m pip install --quiet -r (Join-Path $Root "backend\requirements-dev.txt")

$env:USE_MOCK_AWS = "true"
$env:SERVE_FRONTEND = "true"

$Url = "http://127.0.0.1:$Port"
Write-Host ""
Write-Host "KambalConnect is starting in Demo Mode at $Url" -ForegroundColor Green
Write-Host "API Docs available at $Url/docs" -ForegroundColor DarkGray
Write-Host "Press Ctrl+C to stop." -ForegroundColor DarkGray
Write-Host ""

if (-not $NoBrowser) {
    Start-Process $Url
}

Set-Location (Join-Path $Root "backend")
& $PythonExe -m uvicorn app.main:app --host 127.0.0.1 --port $Port --reload
