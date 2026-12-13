$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$architecture = $env:PROCESSOR_ARCHITECTURE
if ($env:PROCESSOR_ARCHITEW6432) {
    $architecture = $env:PROCESSOR_ARCHITEW6432
}
if ($architecture -match "ARM64") {
    $goarch = "arm64"
} elseif ($architecture -match "AMD64") {
    $goarch = "amd64"
} else {
    throw "Focal Folio supports 64-bit Windows on AMD64 and ARM64."
}

$asset = "focal-folio-windows-$goarch.zip"
$releaseBase = "https://github.com/cw222444/focal-folio/releases/latest/download"
$tempRoot = Join-Path $env:TEMP ("focal-folio-" + [guid]::NewGuid().ToString("N"))
$archive = Join-Path $tempRoot $asset
$checksums = Join-Path $tempRoot "checksums.txt"
$expanded = Join-Path $tempRoot "expanded"
$installRoot = Join-Path $env:LOCALAPPDATA "Programs\FocalFolio"
$commandDir = Join-Path $installRoot "command"

try {
    New-Item -ItemType Directory -Path $tempRoot -Force | Out-Null
    Write-Host "Downloading Focal Folio for Windows/$goarch"
    Invoke-WebRequest -Uri "$releaseBase/$asset" -OutFile $archive -UseBasicParsing
    Invoke-WebRequest -Uri "$releaseBase/checksums.txt" -OutFile $checksums -UseBasicParsing

    $checksumLines = [regex]::Split((Get-Content -Raw $checksums), "\r?\n")
    $checksumLine = $checksumLines | Where-Object { $_.EndsWith("  $asset") } | Select-Object -First 1
    if (-not $checksumLine) {
        throw "The release checksum file does not list this download."
    }
    $expectedHash = ($checksumLine -split "\s+")[0].ToLowerInvariant()
    $actualHash = (Get-FileHash -Path $archive -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actualHash -ne $expectedHash) {
        throw "The download checksum did not match. Nothing was installed."
    }

    Expand-Archive -LiteralPath $archive -DestinationPath $expanded -Force
    $packageRoot = Join-Path $expanded "focal-folio"
    if (Test-Path $installRoot) {
        Remove-Item -LiteralPath $installRoot -Recurse -Force
    }
    New-Item -ItemType Directory -Path (Split-Path $installRoot -Parent) -Force | Out-Null
    Move-Item -LiteralPath $packageRoot -Destination $installRoot

    New-Item -ItemType Directory -Path $commandDir -Force | Out-Null
    $launcher = @'
@echo off
"%~dp0..\bin\focal-folio.exe" %*
'@
    Set-Content -Path (Join-Path $commandDir "focal-folio.cmd") -Value $launcher -Encoding ASCII

    $userPath = [Environment]::GetEnvironmentVariable("Path", "User")
    $pathParts = @($userPath -split ";" | Where-Object { $_ })
    if ($pathParts -notcontains $commandDir) {
        $newUserPath = (@($pathParts) + $commandDir) -join ";"
        [Environment]::SetEnvironmentVariable("Path", $newUserPath, "User")
    }
    $env:Path = "$commandDir;$env:Path"

    Write-Host "Install complete. Opening the dashboard in your browser."
    Write-Host "The app is served only from this computer. Press Ctrl+C to stop it."
    & (Join-Path $installRoot "bin\focal-folio.exe")
}
finally {
    if (Test-Path $tempRoot) {
        Remove-Item -LiteralPath $tempRoot -Recurse -Force
    }
}
