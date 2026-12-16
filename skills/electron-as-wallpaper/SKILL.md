---
name: electron-as-wallpaper
description: Writes correct Electron code with electron-as-wallpaper, the library that puts a BrowserWindow behind the desktop icons as a live wallpaper. Use when an Electron app should become a desktop wallpaper or live wallpaper, sit behind the icons on one monitor or all of them, take mouse and keyboard input on the desktop, pause while hidden, hide the desktop icons, or recover when the desktop restarts.
license: MIT
---

# electron-as-wallpaper

Puts an Electron `BrowserWindow` behind the desktop icons as the desktop wallpaper, on one monitor or all of them, with mouse and keyboard input, visibility events and recovery. This skill describes version 3.0.0; it needs Electron 45 or newer.

electron-as-wallpaper ships prebuilt for Windows 10 (22H2) and Windows 11 on x64 and Arm64, for Linux x64 with X11 or XWayland, and for macOS on Apple silicon and Intel.

## Install

```bash
bun add electron-as-wallpaper
```

npm, pnpm and yarn work the same way. The native addon ships prebuilt in an optional dependency, so installing needs no Rust and no `electron-rebuild`; never install with optional dependencies turned off. When the app is packaged into an asar archive, keep `.node` files unpacked.

## Minimal setup

Make a window the desktop wallpaper, behind the icons.

```ts
import { app, BrowserWindow } from "electron";
import { attach } from "electron-as-wallpaper";

void app.whenReady().then(() => {
	const window = new BrowserWindow({
		frame: false,
		show: false,
		skipTaskbar: true,
	});
	void window.loadFile("wallpaper.html");
	window.once("ready-to-show", () => window.showInactive());

	attach(window, {
		placement: {
			monitor: "primary",
		},
		forwardMouseInput: true,
	});
});
```

## Rules

1. **Main process only.** Import and call the library in Electron's main process: it takes a `BrowserWindow`. A renderer or preload script cannot load it, so when the page must start or stop the wallpaper, send an IPC message and call the library in the main process. Never call it from a worker thread.
2. **Window shape and order.** After `app.whenReady()`, create the window with `show: false`, `frame: false` and `skipTaskbar: true`, call `attach`, then show it with `showInactive()` once it is `ready-to-show`, as in the setup above.
3. **Check, then attach.** `capabilities()` needs no window: when `supported` is false, hide the wallpaper feature instead of calling `attach`. `attach` throws with the reason when it cannot (a destroyed or minimised window, a desktop it cannot use), so wrap it in `try`/`catch`. An error that names a Chromium switch means Electron must be started with that switch; the library never sets switches itself.
4. **Pending attaches.** A result with `pending: true` means the desktop was not ready: an `attached` or `attach-failed` event follows. Listen to both before relying on the window being in place.
5. **Lost windows.** Every app listens to `lost`: the desktop destroyed the window (its shell restarted or it rebuilt its layer). Check `isDestroyed()` on the old window, create a new `BrowserWindow` and `attach` it again (the `recreate-after-lost` recipe). `reattached` needs no action: the library already put the window back.
6. **Closing.** Closing an attached window needs no `detach`, and quitting needs no `reset`: the desktop is repainted once the window is gone. Never put `detach` in a `close` handler, because it also detaches a window whose close the app then cancels (hide to tray). Call `detach` only to turn a wallpaper back into a normal window that stays open.
7. **Placement and units.** `placement` is `"keep"` (the default), `"span"` (every monitor), `{ monitor }` (an index into `monitors()`, a `MonitorInfo.device` name, or `"primary"`) or a rect. Take monitor indexes and names from `monitors()`, never from `screen.getAllDisplays()`. Every rect the library takes or reports is in physical pixels, not DIPs: convert Electron rects with `screen.dipToScreenRect(null, rect)`. Move an attached window with `setPlacement`.
8. **Input.** A wallpaper gets no input unless `forwardMouseInput` or `forwardKeyboardInput` is set in `attach`, or turned on later with `setInput`. The page then receives ordinary DOM events without taking focus: never forward input by hand. Keys arrive only after a click on the wallpaper; `capabilities().keyboard` is `needsPermission` until the user grants a system permission.
9. **Pause while hidden.** Stop animating when `visibility()` or a `visibility` event reports `visible: false` for a monitor whose `windows` hold the wallpaper, and resume on `visible: true` (the `pause-when-hidden` recipe). Only `fullscreen`, `covered`, `locked` and `displayOff` hide it; `onBattery`, `batterySaver` and `remoteSession` are reported while it stays visible.
10. **GPU, transparency and icons.** Never call `app.disableHardwareAcceleration()` in a wallpaper app: where `capabilities().mode` is `raised`, a wallpaper painted without the GPU stays blank. For a see-through wallpaper, create the window with `transparent: true` and pass `transparent: true` to `attach`. `setDesktopIconsVisible` changes the user's desktop: keep what `desktopIconsVisible()` returned and restore it on quit.

`pin` and `unpin` are for normal windows (on top, kept through Show Desktop), not wallpapers.

## Functions

| Function | What it does |
| --- | --- |
| `attach(window, options?)` | Puts the window behind the desktop icons. |
| `detach(window)` | Restores the window exactly as it was before `attach`. |
| `isAttached(window)` | True while the window is attached, or waiting for the desktop to be ready. |
| `getState(window)` | What the library knows about the window, or `null`. |
| `setInput(window, input)` | Turns mouse or keyboard forwarding on or off for an attached window; a missing flag keeps its value. |
| `setPlacement(window, placement)` | Moves an attached window. |
| `pin(window)` | Keeps the window on top of others and visible through Show Desktop. |
| `unpin(window)` | Ends `pin`. |
| `visibility()` | Whether the wallpaper is visible on each monitor, and why not. |
| `monitors()` | Every display in physical pixels: primary first, then left to right. |
| `capabilities()` | What this machine supports. |
| `dumpDesktop()` | A text dump of the desktop layer, the attached windows and the monitors, for bug reports. |
| `desktopIconsVisible()` | Whether the desktop icons are shown. |
| `setDesktopIconsVisible(visible)` | Shows or hides the desktop icons; the desktop applies it a moment later. |
| `reset()` | Clears what a detached or closed wallpaper left on the desktop; never resets the system wallpaper setting. |

## Events

Listen on the `wallpaper` emitter in the main process: `wallpaper.on("lost", ({ window, cause }) => {})`.

| Event | Payload | When |
| --- | --- | --- |
| `attached` | `window`, `mode`, `rect`, `scale`, `monitor`, `pending`, `icons` | A window is behind the icons. |
| `attach-failed` | `window`, `error`, `dump` | An attach that waited for the desktop to be ready did not complete. |
| `detached` | `window` | A window left the desktop: by `detach`, or because it was closed. |
| `lost` | `window`, `cause` | The desktop took the window with it (its shell restarted or it rebuilt its layer; see `cause`). |
| `reattached` | `window`, `cause` | The library put a window back behind the icons after the desktop recovered, or the icons changed place relative to it. |
| `geometry` | `window`, `rect`, `scale`, `monitor` | An attached window's rect or scale changed: a display change, a scale change or a recovery. |
| `visibility` | `monitor`, `visible`, `reasons`, `windows` | Visibility changed on a monitor that holds an attached window. |
| `shell-restarted` | `crashLoop` | The desktop shell restarted; `crashLoop` is true on a second restart within 30 s. |

## References

- [references/api.md](references/api.md): read for exact signatures and every option, result, state and value type (`AttachOptions`, `Placement`, `Capabilities`, `DesktopMode`, `HiddenReason`).
- [references/events.md](references/events.md): read before writing a `wallpaper.on` listener, for each event's payload fields.
- [references/recipes.md](references/recipes.md): read for a complete, type-checked sample: `first-wallpaper` (make a window the desktop wallpaper, behind the icons), `hide-icons` (hide the desktop icons while the app runs, and give them back on quit), `one-per-monitor` (give every monitor a wallpaper window of its own), `pause-when-hidden` (pause the wallpaper while nothing of it can be seen), `recreate-after-lost` (build the wallpaper again when the desktop destroys it), `transparent-window` (show the desktop wallpaper image through the see-through parts of the page).
