# Secretlab MAGRGB → SignalRGB (Nanoleaf NL72S2 fix)

Control the **Secretlab MAGRGB™ smart lightstrip** (a re-badged **Nanoleaf Essentials
Matter-over-WiFi** strip, model **`NL72S2`**) **natively inside [SignalRGB](https://signalrgb.com)** —
all zones, real-time effects, music/screen sync, synced with the rest of your RGB gear.

> Out of the box, SignalRGB *pairs* this strip but it stays **completely black with no
> lighting zones**. This plugin fixes that. If you searched the SignalRGB forums and found
> "Secretlab MagRGB pairable but has no lighting zones" with no solution — this is the fix.

---

## Why it doesn't work by default

The NL72S2 speaks the standard Nanoleaf OpenAPI **except** it does **not** report a panel
layout:

| Request | Normal Nanoleaf (Shapes/Canvas) | NL72S2 |
|---|---|---|
| `GET /api/v1/<token>/` | full object incl. `panelLayout` + `effects` | only name/serial/firmware/**state** |
| `GET /api/v1/<token>/panelLayout/layout` | layout JSON | **HTTP 500** |
| `PUT /effects` extControl v2 | `204`, streaming on `60222` | `204`, streaming on `60222` ✅ |

SignalRGB's stock Nanoleaf plugin reads `panelLayout.layout.numPanels`, throws on the
missing field, and registers the device with **zero LEDs** → black strip.

**This plugin** detects that case, **synthesizes a linear zone layout**, skips the calls
that 500/throw, and streams `extControl v2` directly. That's it.

---

## Compatibility

- **OS:** Windows (SignalRGB is Windows-only).
- **Device:** Secretlab MAGRGB / Nanoleaf Essentials **NL72S2** (Matter-over-WiFi).
  The layout-less fallback also helps other Nanoleaf devices that don't report a layout.
- **Connection:** strip must be on your **2.4 GHz Wi-Fi** (set up once via the Nanoleaf app).

---

## Install (automatic)

1. **Download** this repo (green **Code** button → *Download ZIP*) and unzip it,
   or `git clone` it.
2. Make sure **SignalRGB is installed and has been launched at least once** (so it has
   downloaded its Nanoleaf plugin).
3. **Double-click `install.cmd`.** It will:
   - find SignalRGB's Nanoleaf plugin automatically,
   - back up the original,
   - install the fixed plugin,
   - commit it locally so SignalRGB's auto-update can't overwrite it.
4. **Fully quit SignalRGB** (system-tray icon → **Quit**) and **relaunch** it.

> `install.cmd` is safe to run again any time — it doubles as the "re-apply" if an update
> ever reverts the fix.

### Install (manual)
Copy `Nanoleaf.js` and `Nanoleaf.qml` over the files in:
```
%LOCALAPPDATA%\WhirlwindFX\SignalRgb\cache\addons\<nanoleaf-addon-id>\
```
(The `<nanoleaf-addon-id>` is the folder whose `Nanoleaf.js` contains `_nanoleafapi._tcp`.)

---

## Pair it in SignalRGB

1. Open **SignalRGB → Devices**. Your strip appears as **"Secretlab MAGRGB …"**.
2. Click **Link**. It shows **"Waiting for link…"**.
3. While it's waiting, open the **Nanoleaf app → your strip → Settings → "Connect to API /
   open the device authentication window."** (Or hold the controller's power button briefly
   until the LEDs flash — a *short* hold, **not** the long one that factory-resets.)
4. The plugin grabs the token, the device registers with its zones, and it lights up. 🎉

**Keep the Nanoleaf app (phone *and* desktop) closed during normal use** — if it's open it
fights SignalRGB for control, which looks like flickering.

---

## Configuration

In the device's plugin settings inside SignalRGB:

- **MAGRGB / layout-less zone count** (default **41**): the number of addressable zones.
  41 matches the ~57″ strip (~1.4″/zone). If your strip is a different length and effects
  don't span the whole thing (or wrap), adjust this and re-link.
- **Max FPS** (default **30**): streaming frame cap. Raise for snappier reactive effects,
  lower if you see instability.

**Orientation:** zone 0 is one physical end (the right end on the reference unit). If
effects run "backwards," flip/rotate the device in SignalRGB's layout view.

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| Strip is **black / no zones** in SignalRGB | Run `install.cmd` again, then fully quit + relaunch SignalRGB. |
| **Flickering** | The Nanoleaf phone/desktop app (or another RGB tool) is also controlling it — close it. |
| Strip goes black **after a SignalRGB update** | The update reverted the plugin; run `install.cmd` again. |
| Effects don't cover the whole strip / wrap around | Set the correct **zone count** in plugin settings. |
| Can't get a token | Open the Nanoleaf app's API auth window *while* SignalRGB says "Waiting for link." |

To revert completely, run `uninstall.cmd` (restores the original plugin and re-enables
SignalRGB's auto-updates).

---

## How it works (technical)

- Discovery: mDNS `_nanoleafapi._tcp.local.` (unchanged from stock).
- Token: `POST /api/v1/new` during the device auth window.
- Layout: synthesized as a 1×N strip (`x = i`, ScaleFactor 1) when the device reports no
  layout; every zone including id 0 is treated as a real light.
- Streaming: `PUT /effects {"write":{"command":"display","animType":"extControl","extControlVersion":"v2"}}`
  → UDP frames to port `60222`, format `nPanels(2 BE)` then per zone
  `panelId(2 BE), R, G, B, W, transition(2 BE)`.

---

## Credits & license

This is a derivative of the **official SignalRGB Nanoleaf plugin** by WhirlwindFX
(<https://gitlab.com/signalrgb/signal-plugins>) — all credit to them for the original.
Modifications in this repo (the NL72S2 layout-less handling) are released under the
**MIT License** (see `LICENSE`). The original plugin's terms apply to the original portions.

Not affiliated with Secretlab, Nanoleaf, or WhirlwindFX/SignalRGB. Use at your own risk.
