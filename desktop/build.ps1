[CmdletBinding()]
param(
    [string]$Version,
    [ValidateSet('Release', 'Debug')]
    [string]$Configuration = 'Release',
    [switch]$SkipInstaller,
    [switch]$SkipUninstaller,
    [switch]$Portable
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (-not $Version) {
    $Version = (Get-Content -LiteralPath (Join-Path $root 'VERSION') -Raw).Trim()
}
$project = Join-Path $root 'desktop\src\Quilldove.Desktop\Quilldove.Desktop.csproj'
$uninstallerProject = Join-Path $root 'desktop\src\Quilldove.Uninstaller\Quilldove.Uninstaller.csproj'
$outRoot = Join-Path $root 'desktop\out'
$stage = Join-Path $outRoot 'stage\Quilldove'
$release = Join-Path $outRoot 'release'
$parts = @($Version.Split('.') | ForEach-Object { [int]$_ })
while ($parts.Count -lt 4) { $parts += 0 }
$quad = ($parts[0..3] -join '.')

if (-not (Get-Command dotnet -ErrorAction SilentlyContinue)) {
    throw 'dotnet (.NET 10 SDK) was not found on PATH.'
}
if (Test-Path -LiteralPath $stage) {
    Remove-Item -LiteralPath $stage -Recurse -Force
}
New-Item -ItemType Directory -Path $stage, $release -Force | Out-Null

Write-Host "Publishing Quilldove Desktop $Version ($Configuration, win-x64, self-contained)..."
& dotnet publish $project -c $Configuration -r win-x64 --self-contained true `
    "-p:Version=$Version" "-p:AssemblyVersion=$quad" "-p:FileVersion=$quad" "-p:InformationalVersion=$Version" `
    -p:DebugType=none -p:DebugSymbols=false -p:GenerateDocumentationFile=false -o $stage
if ($LASTEXITCODE -ne 0) { throw "dotnet publish failed with exit code $LASTEXITCODE" }
Write-Host "Published to $stage"

if (-not $SkipUninstaller) {
    $uninstallerOut = Join-Path $outRoot 'uninstaller'
    if (Test-Path -LiteralPath $uninstallerOut) {
        Remove-Item -LiteralPath $uninstallerOut -Recurse -Force
    }
    New-Item -ItemType Directory -Path $uninstallerOut -Force | Out-Null
    Write-Host "Publishing Quilldove Uninstaller $Version ($Configuration, win-x64, self-contained single file)..."
    & dotnet publish $uninstallerProject -c $Configuration -r win-x64 --self-contained true `
        "-p:Version=$Version" "-p:AssemblyVersion=$quad" "-p:FileVersion=$quad" "-p:InformationalVersion=$Version" `
        -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -p:EnableCompressionInSingleFile=true `
        -p:DebugType=none -p:DebugSymbols=false -p:GenerateDocumentationFile=false -o $uninstallerOut
    if ($LASTEXITCODE -ne 0) { throw "uninstaller dotnet publish failed with exit code $LASTEXITCODE" }
    $uninstallerBuilt = Join-Path $uninstallerOut 'Quilldove.Uninstaller.exe'
    if (-not (Test-Path -LiteralPath $uninstallerBuilt)) {
        throw "Uninstaller executable was not produced at $uninstallerBuilt"
    }
    $uninstallerFinal = Join-Path $release "Quilldove-Uninstaller-$Version-win-x64.exe"
    Copy-Item -LiteralPath $uninstallerBuilt -Destination $uninstallerFinal -Force
    Write-Host "Uninstaller written to $uninstallerFinal"
}

if (-not $SkipInstaller) {
    $iscc = (Get-Command ISCC.exe -ErrorAction SilentlyContinue).Source
    if (-not $iscc) {
        $candidate = Join-Path $env:LOCALAPPDATA 'Programs\Inno Setup 6\ISCC.exe'
        if (Test-Path -LiteralPath $candidate) { $iscc = $candidate }
    }
    if (-not $iscc) {
        $candidate = Join-Path ${env:ProgramFiles(x86)} 'Inno Setup 6\ISCC.exe'
        if (Test-Path -LiteralPath $candidate) { $iscc = $candidate }
    }
    if ($iscc) {
        $iss = Join-Path $root 'desktop\installer\Quilldove.iss'
        Write-Host "Building installer with $iscc..."
        Push-Location $root
        try {
            & $iscc "/DStageDir=$stage" "/DOutDir=$release" "/DAppVersion=$Version" "/DVersionQuad=$quad" $iss
            if ($LASTEXITCODE -ne 0) { throw "ISCC failed with exit code $LASTEXITCODE" }
        } finally {
            Pop-Location
        }
        Write-Host "Installer written to $release"
    } else {
        Write-Warning 'Inno Setup 6 (ISCC.exe) was not found; skipped installer. Re-run without -SkipInstaller after installing Inno Setup 6.'
    }
}

if ($Portable) {
    $portableParent = Join-Path $outRoot 'portable'
    $portableDir = Join-Path $portableParent "Quilldove-$Version-win-x64-portable"
    if (Test-Path -LiteralPath $portableDir) {
        Remove-Item -LiteralPath $portableDir -Recurse -Force
    }
    New-Item -ItemType Directory -Path $portableDir -Force | Out-Null
    Copy-Item -Path (Join-Path $stage '*') -Destination $portableDir -Recurse -Force
    [System.IO.File]::WriteAllText((Join-Path $portableDir 'portable.flag'), "portable`n", [System.Text.UTF8Encoding]::new($false))
    $zip = Join-Path $release "Quilldove-$Version-win-x64-portable.zip"
    if (Test-Path -LiteralPath $zip) { Remove-Item -LiteralPath $zip -Force }
    Compress-Archive -Path $portableDir -DestinationPath $zip -CompressionLevel Optimal
    Write-Host "Portable ZIP written to $zip"
}
