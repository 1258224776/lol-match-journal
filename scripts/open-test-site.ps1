param([switch]$NoBrowser, [switch]$NoDialog)

$ErrorActionPreference = 'Stop'

function ConvertTo-NativeArgument([string]$Value) {
    if ($Value.IndexOf([char]0) -ge 0 -or $Value.Contains("`r") -or $Value.Contains("`n")) {
        throw '启动参数包含无效字符。'
    }
    $escaped = [regex]::Replace($Value, '(\\*)"', '$1$1\"')
    $escaped = [regex]::Replace($escaped, '(\\+)$', '$1$1')
    return '"' + $escaped + '"'
}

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
        # Retain a handle while comparing the image and start time. A recycled
        # process ID alone never authorizes either reuse or termination.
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

function Get-TestPortListeners {
    # Query listeners first so an unused port is an empty result, whereas an
    # inability to inspect TCP ownership remains a terminating error.
    return @(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object { $_.LocalPort -eq 18080 })
}

function Test-OwnedListener($Listeners, [int]$ProcessId) {
    if (@($Listeners).Count -eq 0) { return $false }
    foreach ($listener in $Listeners) {
        if ($listener.OwningProcess -ne $ProcessId -or $listener.LocalAddress -ne '127.0.0.1') { return $false }
    }
    return $true
}

function Test-SiteReady([int]$TimeoutMilliseconds = 1000) {
    $response = $null
    try {
        $request = [Net.HttpWebRequest]::Create('http://127.0.0.1:18080/readyz')
        $request.Proxy = $null
        $request.AllowAutoRedirect = $false
        $request.Timeout = [Math]::Max(1, $TimeoutMilliseconds)
        $request.ReadWriteTimeout = $request.Timeout
        $request.KeepAlive = $false
        $response = $request.GetResponse()
        return ([int]$response.StatusCode -eq 200)
    } catch {
        return $false
    } finally {
        if ($null -ne $response) { $response.Close() }
    }
}

function Show-TestSiteFailure([string]$Message) {
    if (-not $NoDialog) {
        try {
            Add-Type -AssemblyName System.Windows.Forms
            [Windows.Forms.MessageBox]::Show($Message, '海斗测试入口', 'OK', 'Warning') | Out-Null
        } catch { }
    }
    Write-Host $Message
}

$lock = $null
$createdRecord = $null
$recordedProcess = $null
$siteReady = $false
$statePath = $null
try {
    $accessDirectory = Join-Path $env:LOCALAPPDATA 'HextechData\test-access'
    $keyPath = Join-Path $accessDirectory 'key'
    $knownHostsPath = Join-Path $accessDirectory 'known_hosts'
    $statePath = Join-Path $accessDirectory 'tunnel.pid.json'
    $sshPath = Join-Path ([Environment]::GetFolderPath('Windows')) 'System32\OpenSSH\ssh.exe'
    if (-not (Test-Path -LiteralPath $keyPath -PathType Leaf) -or
        -not (Test-Path -LiteralPath $knownHostsPath -PathType Leaf)) {
        throw '测试入口尚未配置好：缺少专用密钥或服务器指纹文件。请等待测试入口安装完成后重试。'
    }
    if ((Get-Item -LiteralPath $keyPath).Length -eq 0 -or (Get-Item -LiteralPath $knownHostsPath).Length -eq 0) {
        throw '测试入口的密钥或服务器指纹文件为空，请重新配置测试入口。'
    }
    if (-not (Test-Path -LiteralPath $sshPath -PathType Leaf)) {
        throw 'Windows OpenSSH 客户端未安装，暂时无法打开测试入口。'
    }
    $sshPath = (Resolve-Path -LiteralPath $sshPath).ProviderPath
    try {
        $lock = [IO.File]::Open((Join-Path $accessDirectory 'tunnel.lock'), [IO.FileMode]::OpenOrCreate, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
    } catch { throw '测试入口正在打开或关闭，请稍后再双击一次。' }

    $record = $null
    if (Test-Path -LiteralPath $statePath -PathType Leaf) {
        try { $record = Get-Content -LiteralPath $statePath -Raw -Encoding UTF8 | ConvertFrom-Json } catch { $record = $null }
    }
    $recordedProcess = Get-RecordedTunnel $record $sshPath
    $listeners = @(Get-TestPortListeners)
    if ($listeners.Count -gt 0) {
        if ($null -eq $recordedProcess -or -not (Test-OwnedListener $listeners $recordedProcess.Id)) {
            throw '本机 18080 端口已由其他进程占用。测试入口没有接管或停止该进程；请关闭占用端口的应用后重试。'
        }
        if (-not (Test-SiteReady)) { throw '测试连接仍在运行，但网站暂时未就绪。请稍后重试，或先双击“关闭海斗测试入口”再重新打开。' }
        $siteReady = $true
    } elseif ($null -ne $recordedProcess) {
        throw '上一次测试连接仍在运行，但没有提供可用入口。请先双击“关闭海斗测试入口”，再重新打开。'
    } else {
        if (Test-Path -LiteralPath $statePath -PathType Leaf) { Remove-Item -LiteralPath $statePath -Force }
        # -F NUL isolates the tunnel from unrelated user SSH config. Every
        # destination and forwarding address below is fixed, never user input.
        $sshArguments = @(
            '-N', '-T', '-F', 'NUL',
            '-L', '127.0.0.1:18080:127.0.0.1:18080',
            '-i', $keyPath,
            '-o', ('UserKnownHostsFile="' + $knownHostsPath.Replace('\', '/') + '"'),
            '-o', 'GlobalKnownHostsFile=NUL',
            '-o', 'StrictHostKeyChecking=yes',
            '-o', 'BatchMode=yes',
            '-o', 'IdentitiesOnly=yes',
            '-o', 'IdentityAgent=none',
            '-o', 'PasswordAuthentication=no',
            '-o', 'KbdInteractiveAuthentication=no',
            '-o', 'ExitOnForwardFailure=yes',
            '-o', 'ServerAliveInterval=30',
            '-o', 'ServerAliveCountMax=3',
            '-o', 'ConnectTimeout=8',
            '-o', 'ConnectionAttempts=1',
            '-o', 'UpdateHostKeys=no',
            '-o', 'GatewayPorts=no',
            'haidou-tunnel@43.156.179.215'
        )
        $argumentLine = ($sshArguments | ForEach-Object { ConvertTo-NativeArgument $_ }) -join ' '
        $recordedProcess = Start-Process -FilePath $sshPath -ArgumentList $argumentLine -WindowStyle Hidden -PassThru
        $null = $recordedProcess.Handle
        $createdRecord = [ordered]@{
            version = 1
            purpose = 'hextech-test-site'
            process_id = $recordedProcess.Id
            executable = $sshPath
            started_utc_ticks = $recordedProcess.StartTime.ToUniversalTime().Ticks.ToString()
            remote = 'haidou-tunnel@43.156.179.215'
            forward = '127.0.0.1:18080:127.0.0.1:18080'
        }
        $createdRecord | ConvertTo-Json | Set-Content -LiteralPath $statePath -Encoding UTF8
        $timer = [Diagnostics.Stopwatch]::StartNew()
        while ($timer.ElapsedMilliseconds -lt 10000) {
            $recordedProcess.Refresh()
            if ($recordedProcess.HasExited) { throw '测试连接启动失败，请确认网络可用，以及专用密钥和服务器指纹已经配置正确。' }
            $listeners = @(Get-TestPortListeners)
            if ($listeners.Count -gt 0) {
                if (-not (Test-OwnedListener $listeners $recordedProcess.Id)) { throw '18080 端口被其他进程占用，测试连接已停止，没有影响占用端口的进程。' }
                $remaining = [Math]::Min(1000, 10000 - $timer.ElapsedMilliseconds)
                if ($remaining -gt 0 -and (Test-SiteReady ([int]$remaining))) { $siteReady = $true; break }
            }
            if ($timer.ElapsedMilliseconds -lt 10000) { Start-Sleep -Milliseconds ([Math]::Min(200, 10000 - $timer.ElapsedMilliseconds)) }
        }
        if (-not $siteReady) { throw '网站在 10 秒内未就绪，本次测试连接已停止。请检查网络后重试。' }
    }
} catch {
    # Only a process created by this invocation is cleaned up on launch failure.
    # Existing or unverified listeners are never stopped.
    if ($null -ne $createdRecord -and -not $siteReady) {
        $removeRecord = $true
        $owned = Get-RecordedTunnel $createdRecord $sshPath
        if ($null -ne $owned) {
            try { $owned.Kill(); $removeRecord = $owned.WaitForExit(3000) } catch { $removeRecord = $false } finally { $owned.Dispose() }
        }
        if ($removeRecord -and $null -ne $statePath -and (Test-Path -LiteralPath $statePath -PathType Leaf)) { Remove-Item -LiteralPath $statePath -Force -ErrorAction SilentlyContinue }
    }
    Show-TestSiteFailure ([string]$_.Exception.Message)
    exit 1
} finally {
    if ($null -ne $recordedProcess) { $recordedProcess.Dispose() }
    if ($null -ne $lock) { $lock.Dispose() }
}

if (-not $NoBrowser) {
    try { Start-Process 'http://127.0.0.1:18080/' } catch {
        Show-TestSiteFailure '测试网站已连接，但无法启动默认浏览器。请在浏览器中打开 http://127.0.0.1:18080/。'
        exit 1
    }
}
Write-Host '测试网站已就绪：http://127.0.0.1:18080/。使用完成后可双击“关闭海斗测试入口”。'
