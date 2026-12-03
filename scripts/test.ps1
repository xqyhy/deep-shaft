$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
& pwsh -NoProfile -File (Join-Path $PSScriptRoot "build-tests.ps1")
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& node (Join-Path $PSScriptRoot "run-tests.mjs")
exit $LASTEXITCODE
