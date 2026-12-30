[CmdletBinding()]
param(
    [string]$Version,
    [ValidateSet('Release', 'Debug')]
    [string]$Configuration = 'Release',
    [switch]$SkipInstaller,
    [switch]$SkipUninstaller,
    [switch]$Portable,
    [string]$UpdateNotes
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
$versionDir = Join-Path $release "Quilldove-windows-v$Version"
$setupParent = Join-Path $outRoot 'setup'
$setupBundleDir = Join-Path $setupParent "Quilldove-windows-setup-v$Version"
$installerOut = Join-Path $outRoot 'installer-out'
$parts = @($Version.Split('.') | ForEach-Object { [int]$_ })
while ($parts.Count -lt 4) { $parts += 0 }
$quad = ($parts[0..3] -join '.')

if (-not (Get-Command dotnet -ErrorAction SilentlyContinue)) {
    throw 'dotnet (.NET 10 SDK) was not found on PATH.'
}
foreach ($dir in @($stage, $release, $setupParent, $installerOut, (Join-Path $outRoot 'portable'))) {
    if (Test-Path -LiteralPath $dir) {
        Remove-Item -LiteralPath $dir -Recurse -Force
    }
}
New-Item -ItemType Directory -Path $stage, $release, $versionDir -Force | Out-Null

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
    New-Item -ItemType Directory -Path $setupBundleDir -Force | Out-Null
    $uninstallerFinal = Join-Path $setupBundleDir "Quilldove-Uninstaller-$Version-win-x64.exe"
    Copy-Item -LiteralPath $uninstallerBuilt -Destination $uninstallerFinal -Force
    Write-Host "Uninstaller written to $uninstallerFinal"
}

if ((-not $SkipInstaller) -and (-not $SkipUninstaller)) {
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
        New-Item -ItemType Directory -Path $installerOut -Force | Out-Null
        Write-Host "Building installer with $iscc..."
        Push-Location $root
        try {
            & $iscc "/DStageDir=$stage" "/DOutDir=$installerOut" "/DAppVersion=$Version" "/DVersionQuad=$quad" $iss
            if ($LASTEXITCODE -ne 0) { throw "ISCC failed with exit code $LASTEXITCODE" }
        } finally {
            Pop-Location
        }
        $setupBuilt = Join-Path $installerOut "Quilldove-Setup-$Version-win-x64.exe"
        if (-not (Test-Path -LiteralPath $setupBuilt)) {
            throw "Installer executable was not produced at $setupBuilt"
        }
        Copy-Item -LiteralPath $setupBuilt -Destination $setupBundleDir -Force
        if (-not $UpdateNotes) {
            $notesFile = Join-Path $root 'desktop\update-notes.txt'
            if (Test-Path -LiteralPath $notesFile) {
                $UpdateNotes = ([System.IO.File]::ReadAllText($notesFile)).Trim()
            } else {
                $UpdateNotes = "Quilldove $Version"
            }
        }
        $setupSize = (Get-Item -LiteralPath $setupBuilt).Length
        $setupSha = (Get-FileHash -LiteralPath $setupBuilt -Algorithm SHA256).Hash.ToLowerInvariant()
        $innerManifest = [ordered]@{
            schema = 1
            version = $Version
            installer = [ordered]@{
                name = "Quilldove-Setup-$Version-win-x64.exe"
                size = $setupSize
                sha256 = $setupSha
            }
            notes = $UpdateNotes
        }
        $utf8NoBom = [System.Text.UTF8Encoding]::new($false)
        $innerJson = ($innerManifest | ConvertTo-Json -Depth 5) + "`n"
        [System.IO.File]::WriteAllText((Join-Path $setupBundleDir 'Quilldove-Update.json'), $innerJson, $utf8NoBom)
        $setupZip = Join-Path $versionDir "Quilldove-windows-setup-v$Version.zip"
        Compress-Archive -Path $setupBundleDir -DestinationPath $setupZip -CompressionLevel Optimal
        $zipItem = Get-Item -LiteralPath $setupZip
        $zipSha = (Get-FileHash -LiteralPath $setupZip -Algorithm SHA256).Hash.ToLowerInvariant()
        $manifest = [ordered]@{
            schema = 2
            version = $Version
            installer = [ordered]@{
                name = "Quilldove-windows-setup-v$Version.zip"
                size = $zipItem.Length
                sha256 = $zipSha
                entry = "Quilldove-windows-setup-v$Version/Quilldove-Setup-$Version-win-x64.exe"
                entry_size = $setupSize
                entry_sha256 = $setupSha
            }
            notes = $UpdateNotes
        }
        $manifestJson = ($manifest | ConvertTo-Json -Depth 5) + "`n"
        [System.IO.File]::WriteAllText((Join-Path $release 'Quilldove-Update.json'), $manifestJson, $utf8NoBom)
        Write-Host "Update manifest written to $release\Quilldove-Update.json (schema 2, setup ZIP)"
        Write-Host "Setup ZIP written to $setupZip"
    } elseif (-not $SkipInstaller) {
        Write-Warning 'Skipped the installer, update manifest, and setup ZIP because Inno Setup 6 was unavailable or -SkipUninstaller was supplied.'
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
    $zip = Join-Path $versionDir "Quilldove-$Version-win-x64-portable.zip"
    if (Test-Path -LiteralPath $zip) { Remove-Item -LiteralPath $zip -Force }
    Compress-Archive -Path $portableDir -DestinationPath $zip -CompressionLevel Optimal
    Write-Host "Portable ZIP written to $zip"
}
