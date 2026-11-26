$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

# Read persisted PATH so this also works in terminals opened before installation.
$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' +
    [Environment]::GetEnvironmentVariable('Path', 'User') + ';' + $env:Path
$taskProjectRoot = Split-Path -Parent $PSScriptRoot
$taskGo = (Get-Command go.exe -ErrorAction Stop).Source

function Invoke-Go {
    & $taskGo @args
    if ($LASTEXITCODE -ne 0) {
        throw "Go command failed ($LASTEXITCODE): $args"
    }
}

$taskOriginalGOOS = $env:GOOS
$taskOriginalGOARCH = $env:GOARCH
$taskOriginalCGO = $env:CGO_ENABLED
Push-Location $taskProjectRoot
try {
    $env:GOOS = 'windows'
    $env:GOARCH = 'amd64'
    $env:CGO_ENABLED = '0'
    Invoke-Go version
    Invoke-Go mod verify
    Invoke-Go vet ./...
    New-Item -ItemType Directory -Path 'dist' -Force | Out-Null
    Invoke-Go build -trimpath -o dist/envcheck-windows-amd64.exe ./tools/envcheck
    & (Join-Path $taskProjectRoot 'dist/envcheck-windows-amd64.exe')
    if ($LASTEXITCODE -ne 0) { throw 'Windows environment check failed' }

    $env:GOOS = 'linux'
    Invoke-Go build -trimpath -o dist/envcheck-linux-amd64 ./tools/envcheck
    $taskLinuxPath = Join-Path $taskProjectRoot 'dist/envcheck-linux-amd64'
    $taskHeader = [IO.File]::ReadAllBytes($taskLinuxPath)
    if ($taskHeader.Length -lt 20 -or
        [BitConverter]::ToString($taskHeader, 0, 4) -ne '7F-45-4C-46' -or
        $taskHeader[4] -ne 2 -or $taskHeader[5] -ne 1 -or
        [BitConverter]::ToUInt16($taskHeader, 18) -ne 62) {
        throw 'Linux output is not a valid ELF x86-64 binary'
    }
    Invoke-Go version -m $taskLinuxPath
    Write-Output 'PASS: Windows execution and Linux amd64 cross-compilation.'
    Write-Output 'Linux execution and cloud database connectivity require the cloud server.'
} finally {
    $env:GOOS = $taskOriginalGOOS
    $env:GOARCH = $taskOriginalGOARCH
    $env:CGO_ENABLED = $taskOriginalCGO
    Pop-Location
}
