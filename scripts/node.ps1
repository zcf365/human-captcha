# Selects Node 22+ runtime for current session without modifying global PATH
$ErrorActionPreference = 'Stop'

function Resolve-Node22 {
  if ($env:NODE22_BIN -and (Test-Path -LiteralPath $env:NODE22_BIN)) {
    return $env:NODE22_BIN
  }
  $cmd = Get-Command node -ErrorAction SilentlyContinue
  if ($cmd) {
    $ver = (& $cmd.Source -v) 2>$null
    if ($ver -match '^v(\d+)\.' -and [int]$matches[1] -ge 22) {
      return $cmd.Source
    }
    throw "Node.js >= 22 is required (found $ver). Install Node.js 22+ or set NODE22_BIN."
  }
  throw 'Node.js >= 22 not found. Install Node.js 22+ or set NODE22_BIN.'
}

$nodeExe = Resolve-Node22
& $nodeExe @args
exit $LASTEXITCODE
