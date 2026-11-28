param([switch]$NoDialog)

$ErrorActionPreference = 'Stop'

function Get-RecordedTunnel($Record, [string]$ExpectedPath) {
    if ($null -eq $Record -or $Record.version -ne 1 -or $Record.purpose -ne 'hextech-test-site' -or
        $Record.remote -ne 'haidou-tunnel@43.156.179.215' -or
        $Record.forward -ne '127.0.0.1:18080:127.0.0.1:18080' -or
        -not [string]::Equals([string]$Record.executable, $ExpectedPath, [StringComparison]::OrdinalIgnoreCase)) {
        return $null
    }
    $processId = 0
    if (-not [int]::TryParse([string]$Record.process_id, [ref]$processId) -or $processId -le 0) { return $null }
    $process = Get-Process -Id $processId -ErrorAction SilentlyContinue
    if ($null -eq $process) { return $null }
    try {
        $null = $process.Handle
        if ($process.HasExited -or
            -not [string]::Equals($process.Path, $ExpectedPath, [StringComparison]::OrdinalIgnoreCase) -or
            $process.StartTime.ToUniversalTime().Ticks.ToString() -ne [string]$Record.started_utc_ticks) {
            $process.Dispose()
            return $null
        }
        return $process
    } catch {
        $process.Dispose()
        return $null
    }
}

function Show-TestSiteMessage([string]$Message, [switch]$Failed) {
    if (-not $NoDialog) {
        try {
            Add-Type -AssemblyName System.Windows.Forms
            $icon = 'Information'
            if ($Failed) { $icon = 'Warning' }
            [Windows.Forms.MessageBox]::Show($Message, '海斗测试入口', 'OK', $icon) | Out-Null
        } catch { }
    }
    Write-Host $Message
}

$lock = $null
$process = $null
$result = '测试入口已经关闭。'
try {
    $accessDirectory = Join-Path $env:LOCALAPPDATA 'HextechData\test-access'
    $statePath = Join-Path $accessDirectory 'tunnel.pid.json'
    $sshPath = Join-Path ([Environment]::GetFolderPath('Windows')) 'System32\OpenSSH\ssh.exe'
    if (Test-Path -LiteralPath $accessDirectory -PathType Container) {
        try {
            $lock = [IO.File]::Open((Join-Path $accessDirectory 'tunnel.lock'), [IO.FileMode]::OpenOrCreate, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
        } catch { throw '测试入口正在打开或关闭，请稍后再双击一次。' }
        if (Test-Path -LiteralPath $statePath -PathType Leaf) {
            $record = $null
            try { $record = Get-Content -LiteralPath $statePath -Raw -Encoding UTF8 | ConvertFrom-Json } catch { $record = $null }
            $process = Get-RecordedTunnel $record $sshPath
            if ($null -ne $process) {
                $process.Kill()
                if (-not $process.WaitForExit(3000)) { throw '测试连接尚未退出，请稍后重试。' }
                $result = '海斗测试入口已关闭。需要访问时，双击“打开海斗测试网站”即可。'
            } else {
                $result = '没有找到与本次测试记录一致的连接进程。已清理过期记录，其他进程未受影响。'
            }
            Remove-Item -LiteralPath $statePath -Force
        }
    }
} catch {
    Show-TestSiteMessage ([string]$_.Exception.Message) -Failed
    exit 1
} finally {
    if ($null -ne $process) { $process.Dispose() }
    if ($null -ne $lock) { $lock.Dispose() }
}
Show-TestSiteMessage $result
