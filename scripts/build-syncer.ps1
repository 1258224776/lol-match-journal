param(
    [Parameter(Mandatory=$true)][string]$SiteUrl,
    [string]$Version = '0.10.1',
    [string]$Output = 'dist/haidou-setup.exe'
)
$ErrorActionPreference = 'Stop'
$uri = [Uri]$SiteUrl
if (-not $uri.IsAbsoluteUri -or $uri.UserInfo -or $uri.Query -or $uri.Fragment -or
    $uri.AbsolutePath -ne '/' -or ($uri.Scheme -ne 'https' -and $SiteUrl.TrimEnd('/') -ne 'http://127.0.0.1:18080') -or
    $SiteUrl -match '[\s"''`]' -or $Version -notmatch '^[A-Za-z0-9._-]+$') {
    throw 'SiteUrl must be an HTTPS origin (or the local test origin); Version must be a simple release identifier.'
}
$root = Split-Path -Parent $PSScriptRoot
$savedOS=$env:GOOS; $savedArch=$env:GOARCH; $savedCGO=$env:CGO_ENABLED
Push-Location $root
try {
    $env:GOOS='windows'; $env:GOARCH='amd64'; $env:CGO_ENABLED='0'
    $destination=$uri.AbsoluteUri.TrimEnd('/')
    $outputPath=[IO.Path]::GetFullPath((Join-Path $root $Output))
    New-Item -ItemType Directory -Force (Split-Path -Parent $outputPath) | Out-Null
    & 'C:/Program Files/Go/bin/go.exe' build -trimpath -ldflags "-s -w -H windowsgui -X main.siteURL=$destination -X main.version=$Version" -o $outputPath ./cmd/syncer
    if ($LASTEXITCODE -ne 0) { throw 'Syncer build failed' }
    Write-Output "Built Windows syncer $Version for $destination"
    Get-FileHash -Algorithm SHA256 -LiteralPath $outputPath
} finally { $env:GOOS=$savedOS; $env:GOARCH=$savedArch; $env:CGO_ENABLED=$savedCGO; Pop-Location }
