#Requires -Version 5
$ErrorActionPreference = 'Stop'

Write-Host ""
Write-Host "  Secretlab MAGRGB (Nanoleaf NL72S2) -> SignalRGB installer" -ForegroundColor Cyan
Write-Host "  ---------------------------------------------------------"

$root = Join-Path $env:LOCALAPPDATA 'WhirlwindFX\SignalRgb\cache\addons'
if (-not (Test-Path $root)) {
    Write-Host "ERROR: SignalRGB addon cache not found at:" -ForegroundColor Red
    Write-Host "  $root"
    Write-Host "Install SignalRGB and launch it at least once (so it downloads the Nanoleaf"
    Write-Host "plugin), then run this installer again."
    exit 1
}

# Locate the Nanoleaf addon folder: a Nanoleaf.js that contains the nanoleaf mDNS service.
$target = $null
foreach ($dir in Get-ChildItem $root -Directory) {
    $js = Join-Path $dir.FullName 'Nanoleaf.js'
    if ((Test-Path $js) -and (Select-String -Path $js -Pattern '_nanoleafapi._tcp' -Quiet)) {
        $target = $dir.FullName
        break
    }
}

if (-not $target) {
    Write-Host "ERROR: Couldn't find SignalRGB's Nanoleaf plugin." -ForegroundColor Red
    Write-Host "Open SignalRGB once so it downloads the Nanoleaf addon, then re-run."
    exit 1
}
Write-Host "Found Nanoleaf addon:" -ForegroundColor Green
Write-Host "  $target"

$src = $PSScriptRoot
foreach ($f in @('Nanoleaf.js', 'Nanoleaf.qml')) {
    $from = Join-Path $src $f
    if (-not (Test-Path $from)) { Write-Host "ERROR: missing $f next to installer." -ForegroundColor Red; exit 1 }
    $dst = Join-Path $target $f
    if ((Test-Path $dst) -and -not (Test-Path "$dst.orig-backup")) {
        Copy-Item $dst "$dst.orig-backup"
        Write-Host "  backed up original $f -> $f.orig-backup"
    }
    Copy-Item $from $dst -Force
    Write-Host "  installed $f"
}

# Block SignalRGB's fast-forward auto-update from overwriting the fix by committing
# locally so the addon's git branch diverges from upstream.
if (Test-Path (Join-Path $target '.git')) {
    if (Get-Command git -ErrorAction SilentlyContinue) {
        Push-Location $target
        try {
            git config user.email "magrgb-fix@local" 2>$null
            git config user.name  "MAGRGB Fix"        2>$null
            git add Nanoleaf.js Nanoleaf.qml 2>$null
            git commit -m "Local NL72S2 (Secretlab MAGRGB) SignalRGB fix" 2>$null | Out-Null
            Write-Host "  committed locally (blocks auto-update overwrite)"
        } finally { Pop-Location }
    } else {
        Write-Host "  NOTE: git not found. Fix is installed, but a future SignalRGB update" -ForegroundColor Yellow
        Write-Host "        could revert it - just run this installer again if that happens." -ForegroundColor Yellow
    }
}

Write-Host ""
Write-Host "DONE." -ForegroundColor Green
Write-Host ""
Write-Host "Next steps:"
Write-Host "  1. Fully quit SignalRGB (tray icon > Quit), then relaunch it."
Write-Host "  2. Go to Devices, find your Nanoleaf / Secretlab MAGRGB strip, click Link."
Write-Host "  3. While it says 'Waiting for link...', open the Nanoleaf app's API auth"
Write-Host "     window once (Settings > Connect to API) to hand over the token."
Write-Host "  4. Keep the Nanoleaf app CLOSED during normal use, or it fights SignalRGB."
Write-Host ""
Write-Host "If your strip is a different length, set the zone count in SignalRGB:"
Write-Host "  the device's plugin settings expose 'MAGRGB / layout-less zone count' (default 41)."
