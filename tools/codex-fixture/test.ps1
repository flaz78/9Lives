$ErrorActionPreference = 'Stop'
$dir = (Resolve-Path "$PSScriptRoot/../../node_modules/.codex-fixture").Path
$archive = Join-Path $dir 'openai-codex-0.179.0-linux-x64.tgz'
if ((Get-FileHash $archive).Hash -ne 'D30846A4EC4CF6176887936B204AF7CF2125C06869958194856A4CC5D08E4810') { throw 'Unexpected binary package' }
$entry = 'package/vendor/x86_64-unknown-linux-musl/bin/codex'
tar -xf $archive -C $dir $entry
if ($LASTEXITCODE -ne 0) { throw 'Extraction failed' }
$bin = Join-Path $dir $entry
(Get-Item $bin).Length
$template = Join-Path $dir 'template'
git init -q --bare $template
if ($LASTEXITCODE -ne 0) { throw 'Fixture init failed' }
$result = Get-Content -Raw "$PSScriptRoot/probe.py" | docker run --rm -i --network none --user 65532:65532 --read-only --cap-drop ALL --security-opt no-new-privileges --pids-limit 96 --memory 768m --cpus 1 --tmpfs /tmp:uid=65532,gid=65532 --tmpfs /work:uid=65532,gid=65532 --mount "type=bind,source=$template,target=/template,readonly" --mount "type=bind,source=$PSScriptRoot/worker.py,target=/worker.py,readonly" --mount "type=bind,source=$bin,target=/codex,readonly" python@sha256:632b142d1919e68b62ff253ce73cec78dc0ea7ae7809f096f50e36311ac3d0b2 python -I -B -c "import sys; sys.path.insert(0,'/'); exec(sys.stdin.read())"
if ($LASTEXITCODE -ne 0) { throw 'Codex isolated test failed' }
$result | Where-Object { -not $_.StartsWith('EVENTS ') }
Push-Location "$PSScriptRoot/../../apps/gateway"
try {
    $result | Where-Object { $_.StartsWith('EVENTS ') } | node --import tsx --input-type=module -e "import {CodexEvents} from './src/runtime/codexAdapter.ts'; import fs from 'node:fs'; const lines=fs.readFileSync(0,'utf8').trim().split(/\r?\n/); if(lines.length!==2) throw Error('missing turns'); for(const line of lines){const stream=new CodexEvents();for(const event of JSON.parse(line.slice(7))) stream.accept(JSON.stringify(event)); stream.result(); console.log('CLI stream accepted')}"
    if ($LASTEXITCODE -ne 0) { throw 'Protocol check failed' }
} finally { Pop-Location }
