param([string]$SiteUrl = 'http://127.0.0.1:18080', [string]$SyncerVersion = '0.10.9')
$ErrorActionPreference = 'Stop'
$go = 'C:/Program Files/Go/bin/go.exe'
$root = Split-Path -Parent $PSScriptRoot
$savedOS = $env:GOOS; $savedArch = $env:GOARCH; $savedCGO = $env:CGO_ENABLED
function Invoke-Go { & $go @args; if ($LASTEXITCODE -ne 0) { throw "Go failed: $args" } }
Push-Location $root
try {
    python scripts/build-web-bundles.py
    if ($LASTEXITCODE -ne 0) { throw 'Web bundle build failed' }
    New-Item -ItemType Directory -Force dist/release/backend | Out-Null
    $env:GOARCH = 'amd64'; $env:CGO_ENABLED = '0'; $env:GOOS = 'windows'
    Invoke-Go test ./...
    Invoke-Go vet ./...
    Invoke-Go build -trimpath -ldflags '-s -w' -o dist/collector-windows-amd64.exe ./cmd/collector
    & "$PSScriptRoot/build-syncer.ps1" -SiteUrl $SiteUrl -Version $SyncerVersion
    $env:GOOS = 'linux'
    Invoke-Go build -trimpath -ldflags '-s -w' -o dist/release/backend/server ./cmd/server
    Invoke-Go test -c -o dist/release/backend/store.test ./internal/store
    Invoke-Go test -c -o dist/release/backend/backend.test ./internal/backend
    Copy-Item deploy/backend/Dockerfile dist/release/backend/Dockerfile -Force
    Write-Output 'PASS: tests, vet, Windows one-shot sync tool, collector and Linux server build.'
} finally { $env:GOOS=$savedOS; $env:GOARCH=$savedArch; $env:CGO_ENABLED=$savedCGO; Pop-Location }
