param([switch]$UI,[switch]$Benchmark)
$ErrorActionPreference = 'Stop'
$password = [guid]::NewGuid().ToString('N')
$previous = $env:HARNESS_FIXTURE
$id = docker run --rm -d -p 127.0.0.1::5432 --tmpfs /var/lib/postgresql/data -e POSTGRES_DB=fixture -e POSTGRES_PASSWORD=$password postgres:16
if ($LASTEXITCODE -ne 0 -or $id -notmatch '^[a-f0-9]{64}$') { throw 'DB startup failed' }
try {
    foreach ($attempt in 1..60) {
        docker exec $id pg_isready -h 127.0.0.1 -U postgres *> $null
        if ($LASTEXITCODE -eq 0) { break }
        Start-Sleep -Seconds 1
    }
    function Invoke-FixtureSql([string]$sql) {
        $sql | docker exec -i $id psql -d fixture -X -v ON_ERROR_STOP=1 -U postgres
        if ($LASTEXITCODE -ne 0) { throw 'DB test failed' }
    }
    $sqlBatch = ''
    Get-ChildItem "$PSScriptRoot/../apps/gateway/src/storage/pg/migrations/*.sql" | Sort-Object Name | ForEach-Object {
        if ($_.Name -eq '012_runtime.sql') {
            ${sqlBatch} += "INSERT INTO lives(id,name) VALUES ('fixture','test') RETURNING id;`n"
        }
        Write-Output $_.Name
        $sqlBatch += (Get-Content -Raw $_.FullName) + "`n"
    }
    Invoke-FixtureSql $sqlBatch
    $port = (docker port $id 5432/tcp).Split(':')[-1]
    $env:HARNESS_FIXTURE = "postgresql://postgres:$password@127.0.0.1:$port/fixture"
    Push-Location "$PSScriptRoot/../apps/gateway"
    try {
        node --import tsx --test tests/legacy.test.ts tests/runtime.test.ts tests/security.test.ts tests/context.test.ts tests/interop.test.ts
        if ($LASTEXITCODE -ne 0) { throw 'Integration tests failed' }
        if ($UI) {
            node --import tsx tests/observatory.mjs
            if ($LASTEXITCODE -ne 0) { throw 'Observatory UI failed' }
        }
        if ($Benchmark) {
            $base = '96a61a298a931012c1c8e649cea28c0b7e7ccac7'
            $folder = 'dist/benchmark-' + [guid]::NewGuid().ToString('N')
            New-Item -ItemType Directory -Path $folder | Out-Null
            git -C ../.. archive --format=tar --output="apps/gateway/$folder/base.tar" "${base}:apps/gateway/src"
            if ($LASTEXITCODE -ne 0) { throw 'Baseline archive failed' }
            tar -xf "$folder/base.tar" -C $folder
            if ($LASTEXITCODE -ne 0) { throw 'Baseline extract failed' }
            node --import tsx tests/benchmark.mjs $folder
            if ($LASTEXITCODE -ne 0) { throw 'Benchmark failed' }
        }
    } finally { Pop-Location }
} finally {
    $env:HARNESS_FIXTURE = $previous
    docker stop -t 3 $id
}
