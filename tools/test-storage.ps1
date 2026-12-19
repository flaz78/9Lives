$ErrorActionPreference = 'Stop'
Get-Content -Raw "$PSScriptRoot/storage-worker/worker.py" | docker run --rm -i --network none --user 65532:65532 --read-only --cap-drop ALL --security-opt no-new-privileges --pids-limit 12 --memory 96m --cpus 0.5 --tmpfs /storage:uid=65532,gid=65532 --tmpfs /tmp python@sha256:632b142d1919e68b62ff253ce73cec78dc0ea7ae7809f096f50e36311ac3d0b2 python -I -B - --test
if ($LASTEXITCODE -ne 0) { throw 'Storage worker test failed' }
