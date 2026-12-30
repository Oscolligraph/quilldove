[CmdletBinding()]
param(
    [switch]$SkipWeb,
    [switch]$SkipBuild
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$tests = Join-Path $root 'tests'

if (-not $SkipWeb) {
    if (-not (Test-Path -LiteralPath (Join-Path $tests 'node_modules'))) {
        throw "Missing tests/node_modules. Run 'npm ci' in $tests first."
    }
    Push-Location $tests
    try {
        & npm test
        if ($LASTEXITCODE -ne 0) { throw "npm test failed with exit code $LASTEXITCODE" }
    } finally {
        Pop-Location
    }
}

if (-not $SkipBuild) {
    $project = Join-Path $root 'desktop\src\Quilldove.Desktop\Quilldove.Desktop.csproj'
    & dotnet build $project -c Release
    if ($LASTEXITCODE -ne 0) { throw "dotnet build failed with exit code $LASTEXITCODE" }
}

Write-Host 'Desktop checks finished. For WebView2 end-to-end verification, run the published app with a writable WebView2 data folder.'
