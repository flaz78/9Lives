# Build the previous UI separately. No dependency installation or source replacement.
$ErrorActionPreference='Stop'
Push-Location "$PSScriptRoot/../apps/control-ui"
try {
  $dir="dist/m6-"+[guid]::NewGuid().ToString('N')
  New-Item -ItemType Directory -Path $dir | Out-Null
  git -C ../.. archive --format=tar --output="apps/control-ui/$dir/base.tar" 7430244 -- apps/control-ui tsconfig.base.json
  if ($LASTEXITCODE) {throw 'Missing M6 in local history'}
  tar -xf "$dir/base.tar" -C $dir
  if ($LASTEXITCODE) {throw 'Archive error'}
  $dir="$dir/apps/control-ui"
  node node_modules/vite/bin/vite.js build $dir
  if ($LASTEXITCODE) {throw 'M6 build failed'}
  $env:M6_UI_DIR=(Resolve-Path "$dir/dist").Path
} finally {Pop-Location}
