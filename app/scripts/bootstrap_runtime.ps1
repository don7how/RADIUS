param(
    [string]$Root = '',
    [string]$Proxy = '',
    [switch]$VerifyOnly
)
# RADIUS first-run bootstrapper. Downloads only missing components, prefers the
# official source and falls back to mirrors, resuming partial files when possible.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
if (-not $Root) { $Root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot) }
$Root = [IO.Path]::GetFullPath($Root)
$manifestPath = Join-Path $Root 'app\config\bootstrap-manifest.json'
$manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
$logDir = Join-Path $env:LOCALAPPDATA 'RADIUS\logs'
New-Item -ItemType Directory -Path $logDir -Force | Out-Null
$logFile = Join-Path $logDir 'bootstrap.log'
$script:Need = New-Object System.Collections.Generic.List[string]

function Write-Log([string]$Message) {
    $line = '[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message
    Write-Host $line
    Add-Content -LiteralPath $logFile -Value $line -Encoding UTF8
}

function Get-Sha256([string]$Path) {
    return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}

function Test-Component([string]$Path, [long]$Size, [string]$Sha256) {
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { return $false }
    $item = Get-Item -LiteralPath $Path
    if ($Size -gt 0 -and $item.Length -ne $Size) { return $false }
    if ($Sha256) {
        if ((Get-Sha256 $Path) -ne $Sha256.ToLowerInvariant()) { return $false }
    }
    return $true
}

function Invoke-ResumableDownload([string]$Url, [string]$Destination, [long]$Size, [string]$Sha256, [string]$Label) {
    $parent = Split-Path -Parent $Destination
    New-Item -ItemType Directory -Path $parent -Force | Out-Null
    $part = "$Destination.part"
    if ($Size -gt 0 -and (Test-Path -LiteralPath $part) -and (Get-Item -LiteralPath $part).Length -gt $Size) {
        Remove-Item -LiteralPath $part -Force
    }
    $curl = Join-Path $env:SystemRoot 'System32\curl.exe'
    if (-not (Test-Path -LiteralPath $curl)) { throw 'Windows 自带的 curl.exe 不存在' }
    $arguments = @('--location', '--fail', '--show-error', '--progress-bar', '--connect-timeout', '25', '--speed-limit', '8192', '--speed-time', '120', '--retry', '2', '--retry-delay', '3', '--continue-at', '-', '--output', $part)
    if ($Proxy) { $arguments += @('--proxy', $Proxy) }
    $arguments += $Url
    Write-Log "$Label <- $Url"
    $previousPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try { & $curl @arguments } finally { $ErrorActionPreference = $previousPreference }
    $code = $LASTEXITCODE
    if ($code -ne 0) { throw "curl exit $code" }
    if (-not (Test-Path -LiteralPath $part)) { throw '下载未生成文件' }
    $length = (Get-Item -LiteralPath $part).Length
    if ($Size -gt 0 -and $length -ne $Size) { Remove-Item -LiteralPath $part -Force; throw "大小不符: 期望 $Size，实际 $length" }
    if ($Sha256) {
        $got = Get-Sha256 $part
        if ($got -ne $Sha256.ToLowerInvariant()) { Remove-Item -LiteralPath $part -Force; throw "SHA-256 不符: 期望 $Sha256，实际 $got" }
    }
    if (Test-Path -LiteralPath $Destination) { Remove-Item -LiteralPath $Destination -Force }
    Move-Item -LiteralPath $part -Destination $Destination
    Write-Log "$Label 完成 ($([math]::Round($length / 1MB, 1)) MiB, SHA-256 已校验)"
}

function Get-Component([string]$Label, [string[]]$Urls, [string]$Destination, [long]$Size, [string]$Sha256) {
    if (Test-Component $Destination $Size $Sha256) {
        Write-Log "$Label 已存在且校验通过，跳过下载"
        return
    }
    if ($VerifyOnly) { $script:Need.Add($Destination); return }
    $errors = @()
    foreach ($url in $Urls) {
        try {
            Invoke-ResumableDownload $url $Destination $Size $Sha256 $Label
            return
        } catch {
            $errors += "$url => $($_.Exception.Message)"
            Write-Log "WARN $Label 源失败，尝试下一个镜像: $($_.Exception.Message)"
        }
    }
    throw "$Label 所有下载源均失败:`n$($errors -join "`n")"
}

function Invoke-PythonStep([string]$Python, [string[]]$Arguments, [string]$Label) {
    Write-Log $Label
    $previousPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try { & $Python @Arguments } finally { $ErrorActionPreference = $previousPreference }
    $code = $LASTEXITCODE
    if ($code -ne 0) { throw "$Label 失败，退出码 $code" }
}

try {
    Write-Log "RADIUS 运行时初始化开始，目录 $Root"
    if ($VerifyOnly) { Write-Log '校验模式：只检查，不下载、不安装' }

    # 1. Python embeddable runtime (3.11.x; official first, domestic mirrors as fallback).
    $pythonDir = Join-Path $Root 'engine\python'
    $pythonExe = Join-Path $pythonDir 'python.exe'
    if (-not (Test-Path -LiteralPath $pythonExe)) {
        if ($VerifyOnly) { $script:Need.Add($pythonExe) }
        else {
            $zip = Join-Path $Root 'engine\python-embed.zip'
            $urls = @($manifest.python.urls)
            $errors = @()
            $got = $false
            foreach ($url in $urls) {
                try { Invoke-ResumableDownload $url $zip ([long]$manifest.python.size) ([string]$manifest.python.sha256) "Python $($manifest.python.version)"; $got = $true; break }
                catch { $errors += "$url => $($_.Exception.Message)"; Write-Log "WARN Python 源失败: $($_.Exception.Message)" }
            }
            if (-not $got) { throw "Python 运行时下载失败:`n$($errors -join "`n")" }
            if (Test-Path -LiteralPath $pythonDir) { Remove-Item -LiteralPath $pythonDir -Recurse -Force }
            New-Item -ItemType Directory -Path $pythonDir -Force | Out-Null
            Expand-Archive -LiteralPath $zip -DestinationPath $pythonDir -Force
            $pth = @(Get-ChildItem -LiteralPath $pythonDir -Filter 'python*._pth' -File)[0]
            $lines = @(Get-Content -LiteralPath $pth.FullName -Encoding ASCII)
            $lines = $lines | ForEach-Object { if ($_ -eq '#import site') { 'import site' } else { $_ } }
            if ($lines -notcontains 'Lib\site-packages') { $lines += 'Lib\site-packages' }
            [IO.File]::WriteAllLines($pth.FullName, [string[]]$lines, [Text.Encoding]::ASCII)
            New-Item -ItemType Directory -Path (Join-Path $pythonDir 'Lib\site-packages') -Force | Out-Null
            Remove-Item -LiteralPath $zip -Force
            Write-Log "Python 解压并启用 site-packages 完成"
        }
    } else { Write-Log 'Python 运行时已存在，跳过' }

    if ($VerifyOnly) {
        foreach ($f in @($manifest.files)) { Get-Component $f.name @($f.urls) (Join-Path $Root $f.dest) ([long]$f.size) ([string]$f.sha256) }
    } else {
        # 2. pip via get-pip.py, then base + vision requirements with index fallback.
        $pythonExe = Join-Path $Root 'engine\python\python.exe'
        if (-not (Test-Path -LiteralPath (Join-Path $Root 'engine\python\Lib\site-packages\pip\__init__.py'))) {
            $getPip = Join-Path $Root 'engine\get-pip.py'
            $pipErrors = @()
            $pipOk = $false
            foreach ($url in @($manifest.pip.getPipUrls)) {
                try {
                    Invoke-ResumableDownload $url $getPip 0 '' 'pip 引导脚本'
                    Invoke-PythonStep $pythonExe @($getPip, '--no-warn-script-location', '--disable-pip-version-check') '安装 pip'
                    $pipOk = $true
                    break
                } catch { $pipErrors += "$url => $($_.Exception.Message)"; Write-Log "WARN pip 引导失败: $($_.Exception.Message)" }
            }
            if (-not $pipOk) { throw "无法安装 pip:`n$($pipErrors -join "`n")" }
        }

        foreach ($reqName in @($manifest.pip.requirementFiles)) {
            $req = Join-Path $Root $reqName
            $indexErrors = @()
            $installed = $false
            foreach ($index in @($manifest.pip.indexes)) {
                try {
                    Invoke-PythonStep $pythonExe @('-m', 'pip', 'install', '--disable-pip-version-check', '--no-input', '--retries', '3', '--timeout', '90', '--index-url', [string]$index.url, '-r', $req) "安装依赖 $reqName（$($index.name)）"
                    $installed = $true
                    break
                } catch { $indexErrors += "$($index.name) => $($_.Exception.Message)"; Write-Log "WARN 依赖源 $($index.name) 失败，切换下一个: $($_.Exception.Message)" }
            }
            if (-not $installed) { throw "依赖 $reqName 所有镜像均失败:`n$($indexErrors -join "`n")" }
        }
        foreach ($extra in @($manifest.pip.extra)) {
            $extraErrors = @()
            $extraOk = $false
            foreach ($index in @($manifest.pip.indexes)) {
                try {
                    Invoke-PythonStep $pythonExe @('-m', 'pip', 'install', '--disable-pip-version-check', '--no-input', '--retries', '3', '--timeout', '90', '--index-url', [string]$index.url, [string]$extra) "安装可选依赖 $extra（$($index.name)）"
                    $extraOk = $true
                    break
                } catch { $extraErrors += "$($index.name) => $($_.Exception.Message)"; Write-Log "WARN $extra 源 $($index.name) 失败: $($_.Exception.Message)" }
            }
            if (-not $extraOk) { throw "依赖 $extra 所有镜像均失败:`n$($extraErrors -join "`n")" }
        }
        $sitePackages = Join-Path $Root 'engine\python\Lib\site-packages'
        $bundled = Join-Path $Root 'bootstrap\python-packages'
        if (Test-Path -LiteralPath $bundled) {
            Get-ChildItem -LiteralPath $bundled -Directory | ForEach-Object {
                Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $sitePackages $_.Name) -Recurse -Force
            }
            Write-Log '已复制随安装包附带的 GeoCalib 源码包'
        }

        # 3. Weight files. Each one has its own official -> mirror list and fixed hash.
        foreach ($f in @($manifest.files)) {
            $dest = Join-Path $Root $f.dest
            Get-Component $f.name @($f.urls) $dest ([long]$f.size) ([string]$f.sha256)
        }

        $ready = [ordered]@{ ready = $true; manifest = 1; python = $manifest.python.version; completedAt = (Get-Date).ToString('o') }
        [IO.File]::WriteAllText((Join-Path $Root 'engine\runtime-ready.json'), ($ready | ConvertTo-Json), (New-Object Text.UTF8Encoding($false)))
        Write-Log 'RADIUS 运行环境初始化完成'
        exit 0
    }

    if ($script:Need.Count -gt 0) {
        Write-Log ("校验模式：缺少 {0} 个组件：`n{1}" -f $script:Need.Count, ($script:Need -join "`n"))
        exit 2
    }
    Write-Log '校验模式：全部组件已存在且校验通过'
    exit 0
} catch {
    Write-Log "ERROR $($_.Exception.Message)"
    Write-Log "初始化失败。修复网络后重新运行即可从未完成的 .part 文件续传；日志：$logFile"
    exit 1
}
