#Requires -Version 5
$ErrorActionPreference = 'Stop'

Write-Host ""
Write-Host "  Secretlab MAGRGB SignalRGB fix - UNINSTALL (restore original plugin)" -ForegroundColor Cyan

$root = Join-Path $env:LOCALAPPDATA 'WhirlwindFX\SignalRgb\cache\addons'
if (-not (Test-Path $root)) { Write-Host "SignalRGB addon cache not found; nothing to do."; exit 0 }

$target = $null
foreach ($dir in Get-ChildItem $root -Directory) {
    $js = Join-Path $dir.FullName 'Nanoleaf.js'
    if ((Test-Path $js) -and (Select-String -Path $js -Pattern '_nanoleafapi._tcp' -Quiet)) { $target = $dir.FullName; break }
}
if (-not $target) { Write-Host "Nanoleaf addon not found; nothing to do."; exit 0 }

$jsBak  = Join-Path $target 'Nanoleaf.js.orig-backup'
$qmlBak = Join-Path $target 'Nanoleaf.qml.orig-backup'

if (Test-Path $jsBak)  { Copy-Item $jsBak  (Join-Path $target 'Nanoleaf.js')  -Force; Write-Host "  restored Nanoleaf.js" }
if (Test-Path $qmlBak) { Copy-Item $qmlBak (Join-Path $target 'Nanoleaf.qml') -Force; Write-Host "  restored Nanoleaf.qml" }

# Reset the addon's git repo back to upstream so normal auto-updates resume.
if ((Test-Path (Join-Path $target '.git')) -and (Get-Command git -ErrorAction SilentlyContinue)) {
    Push-Location $target
    try {
        git fetch origin 2>$null
        git reset --hard origin/main 2>$null | Out-Null
        Write-Host "  reset addon to upstream (auto-updates re-enabled)"
    } finally { Pop-Location }
}

Write-Host ""
Write-Host "Done. Fully quit and relaunch SignalRGB." -ForegroundColor Green
