param(
    [Parameter(Mandatory=$true)][string]$SiteUrl,
    [string]$Version = '0.10.9',
    [string]$Output = 'dist/haidou-setup.exe'
)
$ErrorActionPreference = 'Stop'
$uri = [Uri]$SiteUrl
if (-not $uri.IsAbsoluteUri -or $uri.UserInfo -or $uri.Query -or $uri.Fragment -or
    $uri.AbsolutePath -ne '/' -or ($uri.Scheme -ne 'https' -and $SiteUrl.TrimEnd('/') -ne 'http://127.0.0.1:18080') -or
    $SiteUrl -match '[\s"''`]' -or $Version -notmatch '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$') {
    throw 'SiteUrl must be an HTTPS origin (or the local test origin); Version must be a three-part release number.'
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
    $minimumMatch = [regex]::Match([IO.File]::ReadAllText((Join-Path $root 'internal/backend/syncer_version.go')), 'MinimumSyncerVersion\s*=\s*"([0-9.]+)"')
    if (-not $minimumMatch.Success -or [version]$Version -lt [version]$minimumMatch.Groups[1].Value) { throw 'Release must satisfy the server minimum version.' }
    $manifest = [ordered]@{
        version = $Version
        minimum_version = $minimumMatch.Groups[1].Value
        download_path = '/downloads/haidou-setup.exe'
        sha256 = (Get-FileHash -Algorithm SHA256 -LiteralPath $outputPath).Hash.ToLowerInvariant()
        size = (Get-Item -LiteralPath $outputPath).Length
    } | ConvertTo-Json -Compress
    [IO.File]::WriteAllText((Join-Path (Split-Path -Parent $outputPath) 'syncer-release.json'), $manifest, [Text.UTF8Encoding]::new($false))
    Write-Output "Built Windows syncer $Version for $destination"
    Get-FileHash -Algorithm SHA256 -LiteralPath $outputPath
} finally { $env:GOOS=$savedOS; $env:GOARCH=$savedArch; $env:CGO_ENABLED=$savedCGO; Pop-Location }
