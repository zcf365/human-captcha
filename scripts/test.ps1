$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot
& (Join-Path $PSScriptRoot 'node.ps1') 'scripts/run-tests.mjs' @args
exit $LASTEXITCODE
