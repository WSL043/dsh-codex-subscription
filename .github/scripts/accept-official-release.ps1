[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string] $PackagePath,
    [string] $DshVersion = '0.2.2-rc.1',
    [string] $Profile = 'web',
    [ValidateSet('npx', 'pnpm')][string] $DshRunner = 'npx',
    [int] $StartupTimeoutSeconds = 45,
    [string] $RunnerPath,
    [switch] $SkipRuntimeTests
)

$ErrorActionPreference = 'Stop'
$package = (Resolve-Path -LiteralPath $PackagePath).Path
$acceptanceRoot = Join-Path ([IO.Path]::GetTempPath()) ('dsh-codex-official-' + [Guid]::NewGuid().ToString('N'))
$previousDshHome = $env:DSH_HOME
$previousPath = $env:PATH
$env:DSH_HOME = Join-Path $acceptanceRoot 'dsh-home'
New-Item -ItemType Directory -Path $acceptanceRoot | Out-Null

if ($RunnerPath) {
    $runner = Get-Command $RunnerPath -CommandType Application -ErrorAction Stop |
        Select-Object -First 1
    $runnerPrefix = @()
    $runnerBinDir = Split-Path -Parent $runner.Source
    if ($runnerBinDir) {
        $env:PATH = "$runnerBinDir$([IO.Path]::PathSeparator)$env:PATH"
    }
} else {
    $runner = Get-Command $DshRunner -CommandType Application -ErrorAction Stop |
        Select-Object -First 1
    $runnerPrefix = if ($DshRunner -eq 'npx') {
        @('-y', "@deepseek-ai/dsh@$DshVersion")
    } else {
        @()
    }
}

function Format-RedactedLog {
    param([string] $Text)
    if (-not $Text) { return '' }
    return ($Text -replace '(\btoken=)[A-Za-z0-9._~-]+', '$1<redacted>')
}

function Get-PackageVersionFromArchive {
    param([Parameter(Mandatory = $true)][string] $ArchivePath)

    $script = @'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
const tar = gunzipSync(readFileSync(process.argv[1]))
for (let offset = 0; offset + 512 <= tar.length;) {
  const header = tar.subarray(offset, offset + 512)
  if (header.every(byte => byte === 0)) break
  const name = header.subarray(0, 100).toString('utf8').replace(/\0.*$/u, '')
  const size = Number.parseInt(header.subarray(124, 136).toString('utf8').replace(/\0.*$/u, '').trim() || '0', 8)
  const start = offset + 512
  const end = start + size
  if (name === 'package/package.json' || name === './package/package.json') {
    console.log(JSON.parse(tar.subarray(start, end).toString('utf8')).version)
    process.exit(0)
  }
  offset = start + Math.ceil(size / 512) * 512
}
process.exit(1)
'@
    $version = (& node --input-type=module -e $script $ArchivePath | Out-String).Trim()
    if ($LASTEXITCODE -ne 0 -or -not $version) {
        throw "Could not read package.json version from candidate archive: $ArchivePath"
    }
    return $version
}

function Initialize-Runner {
    if ($RunnerPath) { return }
    if ($DshRunner -ne 'pnpm') { return }

    # Materialize the authenticated official package once. Re-resolving pnpm dlx
    # for every lifecycle command makes registry resets look like plugin failures.
    $runnerRoot = Join-Path $acceptanceRoot 'runner'
    New-Item -ItemType Directory -Path $runnerRoot | Out-Null
    [IO.File]::WriteAllText((Join-Path $runnerRoot 'package.json'), '{"private":true}')
    & node (Join-Path $PSScriptRoot 'pin-official-cohort.mjs') $runnerRoot $DshVersion
    if ($LASTEXITCODE -ne 0) { throw 'Official DSH cohort pinning failed.' }
    # Keep plugin-owned test dependencies separate from the official DSH cohort.
    # Project their exact roots from the checkout lockfile, without needing root node_modules.
    $testDependenciesRoot = Join-Path $acceptanceRoot 'test-dependencies'
    & node (Join-Path $PSScriptRoot 'prepare-official-test-dependencies.mjs') $testDependenciesRoot
    if ($LASTEXITCODE -ne 0) { throw 'Locked test dependency projection failed.' }
    & $runner.Source --dir $testDependenciesRoot --config.minimum-release-age=0 install --frozen-lockfile --ignore-scripts
    if ($LASTEXITCODE -ne 0) { throw 'Locked test dependency materialization failed.' }
    & $runner.Source `
        --dir $runnerRoot `
        --config.minimum-release-age=0 `
        add `
        --save-exact `
        '--allow-build=@deepseek-ai/dsh-subprocess-local' `
        '--allow-build=@google/genai' `
        '--allow-build=fs-ext' `
        '--allow-build=koffi' `
        '--allow-build=node-pty' `
        '--allow-build=protobufjs' `
        "@deepseek-ai/dsh@$DshVersion"
    if ($LASTEXITCODE -ne 0) { throw 'Official DSH runner materialization failed.' }

    $installedManifest = Get-Content -LiteralPath `
        (Join-Path $runnerRoot 'node_modules\@deepseek-ai\dsh\package.json') -Raw | ConvertFrom-Json
    if ($installedManifest.version -ne $DshVersion) {
        throw "Official DSH runner version mismatch: $($installedManifest.version)."
    }
    $script:runner = Get-Command (Join-Path $runnerRoot 'node_modules\.bin\dsh.cmd') `
        -CommandType Application -ErrorAction Stop
    $script:runnerPrefix = @()
    $runnerBinDir = Split-Path -Parent $script:runner.Source
    if ($runnerBinDir) {
        $env:PATH = "$runnerBinDir$([IO.Path]::PathSeparator)$env:PATH"
    }
    if (-not $SkipRuntimeTests) {
        & node (Join-Path $PSScriptRoot 'test-official-runtime.mjs') $runnerRoot $testDependenciesRoot
        if ($LASTEXITCODE -ne 0) { throw 'Subscription behavior failed against official DSH dependencies.' }
    }
}

function Invoke-Dsh {
    param([Parameter(Mandatory = $true)][string[]] $Arguments)

    # These official SDK dependencies are also approved for the runner above;
    # newer DSH cohorts may materialize them in the plugin profile instead.
    if ($Arguments[0] -eq 'plugin' -and $Arguments -contains 'add') {
        $Arguments += @('--allow-build=@google/genai', '--allow-build=protobufjs')
    }
    Write-Host "Official DSH: $($Arguments -join ' ')"
    & node (Join-Path $PSScriptRoot 'run-official-cli.mjs') $runner.Source @runnerPrefix @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "Official DSH command failed with exit code $LASTEXITCODE."
    }
}

function Get-PluginList {
    $output = & $runner.Source @runnerPrefix plugin --profile $Profile list dsh-codex-subscription --depth 0 2>&1 |
        Out-String
    if ($LASTEXITCODE -ne 0) { throw 'Official DSH plugin list failed.' }
    return $output
}

function Get-ComposedConfig {
    param([switch] $AfterRemoval)

    # Windows PowerShell turns native stderr into error records even for exit 0.
    $ErrorActionPreference = 'Continue'
    $output = & $runner.Source @runnerPrefix --profile $Profile --dump-config 2>&1
    if ($LASTEXITCODE -ne 0) { throw 'Official DSH config composition failed.' }
    foreach ($item in $output) {
        if ($item -isnot [System.Management.Automation.ErrorRecord]) { continue }
        # DSH may keep a saved settings patch for a later reinstall.
        if ($AfterRemoval -and [string] $item -match '^dsh: \[[^\r\n]+[\\/]cordis\.patch\.yml\] patch: entry "codex-subscription" not found$') {
            Write-Warning ([string] $item)
            continue
        }
        throw "Unexpected diagnostic from official DSH config composition: $item"
    }
    return $output | Where-Object { $_ -isnot [System.Management.Automation.ErrorRecord] } | Out-String
}

function Assert-InstalledOnce {
    $list = Get-PluginList
    $config = Get-ComposedConfig
    if ([regex]::Matches($list, 'dsh-codex-subscription@').Count -ne 1) {
        throw 'The candidate package is not installed exactly once.'
    }
    if ([regex]::Matches($config, 'id: codex-subscription').Count -ne 1) {
        throw 'The candidate bundle is not composed exactly once.'
    }
}

function Assert-Removed {
    $list = Get-PluginList
    $config = Get-ComposedConfig -AfterRemoval
    if ($list -match 'dsh-codex-subscription@' -or $config -match 'id: codex-subscription') {
        throw 'The plugin remains in the profile after removal.'
    }
}

function Assert-CleanWebLogs {
    param(
        [string] $StdoutText,
        [string] $StderrText
    )
    $combined = "$StdoutText`n$StderrText"
    if ($combined -match 'skipping profile bundle|already has an entry for key|\bUnhandled(?:Rejection|Exception|Error)?\b|Uncaught|Failed to load plugin|Error loading plugin|Plugin load failed') {
        $redactedOut = Format-RedactedLog $StdoutText
        $redactedErr = Format-RedactedLog $StderrText
        throw "DSH web logs reported plugin or host errors.`nSTDOUT:`n$redactedOut`nSTDERR:`n$redactedErr"
    }
}

function Invoke-SubscriptionRpc {
    param(
        [Parameter(Mandatory = $true)][int] $Port,
        [Parameter(Mandatory = $true)][string] $Endpoint,
        [Parameter(Mandatory = $true)][Microsoft.PowerShell.Commands.WebRequestSession] $WebSession,
        [int] $TimeoutSeconds = 15
    )

    $origin = "http://127.0.0.1:$Port"
    $uri = "$origin/api/codex-subscription/$Endpoint"
    $body = (@{
        type = 'client-request'
        rpcId = 'ps-acceptance'
        method = "codex-subscription/$Endpoint"
        payload = @{}
    } | ConvertTo-Json -Compress)

    $deadline = [DateTime]::UtcNow.AddSeconds($TimeoutSeconds)
    $lastError = $null
    while ([DateTime]::UtcNow -lt $deadline) {
        try {
            $rpcResponse = Invoke-WebRequest -UseBasicParsing $uri -Method POST -WebSession $WebSession `
                -ContentType 'application/json' -Headers @{ Origin = $origin } -Body $body -TimeoutSec 5
            if ($rpcResponse.StatusCode -eq 200) {
                $parsed = $rpcResponse.Content | ConvertFrom-Json
                if ($parsed.result -and $parsed.result.ok -eq $true) {
                    return $parsed.result.value
                }
                $errCode = if ($parsed.result -and $parsed.result.error) { $parsed.result.error.code } else { 'unknown' }
                $errMsg = if ($parsed.result -and $parsed.result.error) { $parsed.result.error.message } else { 'RPC returned not-ok' }
                throw "Subscription RPC '$Endpoint' failed ($errCode): $errMsg"
            }
        } catch {
            $lastError = $_
            Start-Sleep -Milliseconds 250
        }
    }
    throw "Timed out polling subscription RPC '$Endpoint': $lastError"
}

function Start-And-ProbeWeb {
    param([Parameter(Mandatory = $true)][string] $ExpectedVersion)

    $runnerBinDir = Split-Path -Parent $runner.Source
    if ($runnerBinDir -and ($env:PATH -split [IO.Path]::PathSeparator) -notcontains $runnerBinDir) {
        $env:PATH = "$runnerBinDir$([IO.Path]::PathSeparator)$env:PATH"
    }

    $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
    $listener.Start()
    $port = ([Net.IPEndPoint] $listener.LocalEndpoint).Port
    $listener.Stop()
    $stdout = Join-Path $acceptanceRoot 'web.stdout.log'
    $stderr = Join-Path $acceptanceRoot 'web.stderr.log'
    $arguments = @($runnerPrefix) + @('--profile', $Profile, '--no-open', '--port', [string] $port)
    $process = Start-Process -FilePath $runner.Source -ArgumentList $arguments -PassThru `
        -WindowStyle Hidden -RedirectStandardOutput $stdout -RedirectStandardError $stderr

    try {
        $deadline = [DateTime]::UtcNow.AddSeconds($StartupTimeoutSeconds)
        $response = $null
        $loggedUrl = $null
        $webSession = [Microsoft.PowerShell.Commands.WebRequestSession]::new()
        while ([DateTime]::UtcNow -lt $deadline) {
            if ($process.HasExited) {
                $outText = Format-RedactedLog (Get-Content -LiteralPath $stdout -Raw -ErrorAction SilentlyContinue)
                $errText = Format-RedactedLog (Get-Content -LiteralPath $stderr -Raw -ErrorAction SilentlyContinue)
                throw "DSH web exited before readiness.`nSTDOUT:`n$outText`nSTDERR:`n$errText"
            }
            try {
                $startupLog = Get-Content -LiteralPath $stdout -Raw -ErrorAction SilentlyContinue
                $loggedUrl = [regex]::Match([string] $startupLog, 'dsh web:\s+(http://127\.0\.0\.1:' + $port + '/(?:\?token=[A-Za-z0-9._~-]+)?)')
                $readinessUrl = if ($loggedUrl.Success) { $loggedUrl.Groups[1].Value } else { "http://127.0.0.1:$port/" }
                $response = Invoke-WebRequest -UseBasicParsing $readinessUrl -WebSession $webSession -TimeoutSec 2
                if ($response.StatusCode -eq 200 -and $loggedUrl.Success) { break }
            } catch {
                Start-Sleep -Milliseconds 250
            }
        }
        $outText = [string] (Get-Content -LiteralPath $stdout -Raw -ErrorAction SilentlyContinue)
        $errText = [string] (Get-Content -LiteralPath $stderr -Raw -ErrorAction SilentlyContinue)
        if (-not $response -or $response.StatusCode -ne 200 -or $response.Content -notmatch 'DeepSeek Harness') {
            throw "DSH web did not become ready with the candidate plugin.`nSTDOUT:`n$(Format-RedactedLog $outText)`nSTDERR:`n$(Format-RedactedLog $errText)"
        }
        if ($outText -notmatch 'dsh web:') {
            throw "DSH web readiness was not logged.`nSTDOUT:`n$(Format-RedactedLog $outText)`nSTDERR:`n$(Format-RedactedLog $errText)"
        }
        if ($loggedUrl -and $loggedUrl.Success) {
            # Ensure session cookie exchange uses the tokenized URL even if an earlier poll hit '/'.
            $null = Invoke-WebRequest -UseBasicParsing $loggedUrl.Groups[1].Value -WebSession $webSession -TimeoutSec 5
        }
        Assert-CleanWebLogs -StdoutText $outText -StderrText $errText

        try {
            $statusValue = Invoke-SubscriptionRpc -Port $port -Endpoint 'status' -WebSession $webSession
            $diagValue = Invoke-SubscriptionRpc -Port $port -Endpoint 'diagnostics' -WebSession $webSession
        } catch {
            $outNow = Format-RedactedLog ([string] (Get-Content -LiteralPath $stdout -Raw -ErrorAction SilentlyContinue))
            $errNow = Format-RedactedLog ([string] (Get-Content -LiteralPath $stderr -Raw -ErrorAction SilentlyContinue))
            throw "$($_.Exception.Message)`nSTDOUT:`n$outNow`nSTDERR:`n$errNow"
        }

        if ($diagValue.version -ne $ExpectedVersion) {
            throw "Diagnostics reported version '$($diagValue.version)', expected '$ExpectedVersion'."
        }
        if ($diagValue.runtime -and $diagValue.runtime.PSObject.Properties['dsh'] -and $diagValue.runtime.dsh -ne $DshVersion) {
            throw "Diagnostics reported DSH runtime '$($diagValue.runtime.dsh)', expected '$DshVersion'."
        }
        $outAfter = [string] (Get-Content -LiteralPath $stdout -Raw -ErrorAction SilentlyContinue)
        $errAfter = [string] (Get-Content -LiteralPath $stderr -Raw -ErrorAction SilentlyContinue)
        Assert-CleanWebLogs -StdoutText $outAfter -StderrText $errAfter
    } finally {
        if (-not $process.HasExited) {
            & taskkill.exe /PID $process.Id /T /F 2>$null | Out-Null
            $null = $process.WaitForExit(5000)
        }
    }
}

try {
    $candidateVersion = Get-PackageVersionFromArchive -ArchivePath $package
    Initialize-Runner
    $latest = (& pnpm view dsh-codex-subscription dist-tags.latest --json 2>$null | Out-String).Trim().Trim('"')
    if ($LASTEXITCODE -eq 0 -and $latest -match '^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$') {
        $publishedPeersJson = (& pnpm view "dsh-codex-subscription@$latest" peerDependencies --json 2>$null | Out-String).Trim()
        $publishedHostRange = if ($LASTEXITCODE -eq 0 -and $publishedPeersJson) {
            try { (ConvertFrom-Json $publishedPeersJson).'@deepseek-ai/dsh-web' } catch { $null }
        }
        # Check bounded ranges the same way as compatibility detection.
        $supportsPredecessor = $false
        if ($publishedHostRange) {
            $compatibilityModule = Join-Path $PSScriptRoot '../../src/dsh-compatibility.js'
            $rangeCheck = @'
import { pathToFileURL } from 'node:url'
const [modulePath, range, version] = process.argv.slice(1)
const { declaresDshCompatibility } = await import(pathToFileURL(modulePath).href)
console.log(declaresDshCompatibility({ engines: { dsh: range } }, version))
'@
            $supportsPredecessor = (& node --input-type=module -e $rangeCheck $compatibilityModule $publishedHostRange $DshVersion) -eq 'true'
            if ($LASTEXITCODE -ne 0) { throw 'Published plugin compatibility check failed.' }
        }
        if ($supportsPredecessor) {
            Invoke-Dsh @('plugin', '--profile', $Profile, 'add', "dsh-codex-subscription@$latest", '--reporter', 'append-only')
        } else {
            Write-Host "Skipping predecessor ${latest}: it does not declare DSH $DshVersion compatibility."
        }
    }

    Invoke-Dsh @('plugin', '--profile', $Profile, 'add', $package, '--reporter', 'append-only')
    Assert-InstalledOnce
    Start-And-ProbeWeb -ExpectedVersion $candidateVersion

    Invoke-Dsh @('plugin', '--profile', $Profile, 'remove', 'dsh-codex-subscription', '--reporter', 'append-only')
    Assert-Removed

    Invoke-Dsh @('plugin', '--profile', $Profile, 'add', $package, '--reporter', 'append-only')
    Assert-InstalledOnce
    Write-Host 'Official DSH end-to-end acceptance passed.'
} finally {
    $env:DSH_HOME = $previousDshHome
    $env:PATH = $previousPath
    $resolvedTemp = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd([IO.Path]::DirectorySeparatorChar)
    $resolvedAcceptance = [IO.Path]::GetFullPath($acceptanceRoot)
    if ($resolvedAcceptance.StartsWith($resolvedTemp + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase) -and
        (Split-Path -Leaf $resolvedAcceptance) -like 'dsh-codex-official-*') {
        Remove-Item -LiteralPath $resolvedAcceptance -Recurse -Force -ErrorAction SilentlyContinue
    }
}
