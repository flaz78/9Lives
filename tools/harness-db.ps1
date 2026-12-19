$ErrorActionPreference = 'Stop'
$id = docker run --rm -d --network none --tmpfs /var/lib/postgresql/data -e POSTGRES_PASSWORD=fixture postgres:16
if ($LASTEXITCODE -ne 0 -or $id -notmatch '^[a-f0-9]{64}$') { throw 'DB startup failed' }
try {
    foreach ($attempt in 1..60) {
        docker exec $id pg_isready -h 127.0.0.1 -U postgres *> $null
        if ($LASTEXITCODE -eq 0) { break }
        Start-Sleep -Seconds 1
    }
    function Invoke-FixtureSql([string]$sql) {
        $sql | docker exec -i $id psql -X -v ON_ERROR_STOP=1 -U postgres
        if ($LASTEXITCODE -ne 0) { throw 'DB test failed' }
    }
    Get-ChildItem "$PSScriptRoot/../apps/gateway/src/storage/pg/migrations/*.sql" | Sort-Object Name | ForEach-Object {
        Write-Output $_.Name
        Invoke-FixtureSql (Get-Content -Raw $_.FullName)
    }
    Invoke-FixtureSql "INSERT INTO lives(id,name) VALUES ('fixture','test') RETURNING id"
} finally {
    docker stop -t 3 $id
}
