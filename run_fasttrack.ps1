# Run from the Deep Weaver project root in its active venv.
param([switch]$AllowDbWrites, [switch]$LiveAI)
$ErrorActionPreference = "Stop"
if (-not $AllowDbWrites) { throw "Use -AllowDbWrites for disposable development DB fixtures." }
if (-not (Test-Path "backend/.env")) { throw "Run from the Deep Weaver project root." }
$python = (Get-Command python -ErrorAction Stop).Source
function Find-Test([string]$Name) {
    foreach ($dir in @("backend/tests", "tests/deepweaver")) {
        $candidate = Join-Path $dir $Name
        if (Test-Path $candidate) { return $candidate }
    }
    throw "Missing test: $Name. Extract the earlier reusable test suite first."
}
function Run-Test([string]$Name, [string[]]$Flags) {
    $file = Find-Test $Name
    & $python $file @Flags
    if ($LASTEXITCODE -ne 0) { throw "$Name failed (exit code $LASTEXITCODE)." }
}
& $python -m compileall -q backend
if ($LASTEXITCODE -ne 0) { throw "Compilation failed." }
Run-Test "test_backend_fasttrack.py" @("--allow-db-writes")
Run-Test "test_scoped_qa.py" @("--allow-db-writes")
foreach ($n in @("test_memory_m02.py", "test_memory_m03.py", "test_memory_m04.py")) {
    Run-Test $n @("--allow-db-writes")
}
if (-not $LiveAI) {
    Write-Host "Deterministic checks passed. Use -LiveAI to include live Gemini streaming and API/M01/M05 regression."
    exit 0
}
# Live mode consumes Gemini/search quota. Start our own server on an alternate port.
Run-Test "test_backend_fasttrack.py" @("--allow-db-writes", "--live-ai")
$port = 18010
$base = "http://127.0.0.1:$port"
$stateDir = "backend/tests/test-output/fasttrack-$([guid]::NewGuid().ToString('N'))"
New-Item -ItemType Directory -Path $stateDir | Out-Null
$stateFile = "$stateDir/memory-fixture.json"
$baseline = "$stateDir/m05-baseline.json"
$server = $null
function Start-TestServer {
    # Never terminate a previously running process; this uses a dedicated port.
    $probe = New-Object System.Net.Sockets.TcpClient
    try {
        try { $probe.Connect("127.0.0.1", $port) } catch {}
        if ($probe.Connected) { throw "Port $port already in use; stop that server separately." }
    } finally { $probe.Dispose() }
    $p = Start-Process -FilePath $python -ArgumentList @("-m","uvicorn","backend.main:app","--host","127.0.0.1","--port","$port") -PassThru -NoNewWindow
    try {
        for ($i=0; $i -lt 40; $i++) {
            if ($p.HasExited) { throw "Test server exited." }
            try {
                $health = Invoke-RestMethod "$base/api/health" -TimeoutSec 2
                if ($health.status -eq "ok") { return $p }
            } catch {}
            Start-Sleep -Milliseconds 500
        }
        throw "Test server did not become healthy."
    } catch {
        if (-not $p.HasExited) { Stop-Process -Id $p.Id -ErrorAction SilentlyContinue }
        throw
    }
}
function Stop-TestServer($p) {
    if ($null -ne $p -and -not $p.HasExited) {
        Stop-Process -Id $p.Id
        $p.WaitForExit()
    }
}
try {
    $server = Start-TestServer
    Run-Test "test_api.py" @("--allow-db-writes","--live-ai","--base-url",$base)
    Run-Test "test_memory_m01.py" @("--allow-db-writes","--live-ai","--base-url",$base,"--state",$stateFile)
    Run-Test "test_memory_m05.py" @("before","--base-url",$base,"--state",$stateFile,"--baseline",$baseline)
    Stop-TestServer $server
    $server = Start-TestServer
    Run-Test "test_memory_m05.py" @("after","--base-url",$base,"--state",$stateFile,"--baseline",$baseline)
    Write-Host "[SUCCESS] All fast-track and live regression checks passed."
    Write-Host "M05 evidence: $stateDir (new fixture retained; delete only after review)."
} finally {
    Stop-TestServer $server
}
