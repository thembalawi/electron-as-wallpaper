<p align="center">
  <img src="media/logo.svg" alt="electron-as-wallpaper" width="96" height="96">
</p>

# electron-as-wallpaper

A library that sets an Electron window as the desktop wallpaper: behind the icons, on one monitor or all of them, with mouse and keyboard input, visibility events and recovery.

electron-as-wallpaper ships prebuilt for Windows 10 (22H2) and Windows 11 on x64 and Arm64, for Linux x64 with X11 or XWayland, and for macOS on Apple silicon and Intel.

## Install

```bash
bun add electron-as-wallpaper
```

npm, pnpm and yarn work the same way. Installing needs no Rust and no rebuild for your Electron version: the native addon ships prebuilt. The addon links the C runtime statically, so no separate runtime package is needed. Do not turn off optional dependencies (`--no-optional`, `--omit=optional`): the addon arrives in the platform package `@mbalawi/electron-as-wallpaper-<platform>-<arch>` that matches your system.

When you package the app with an asar archive, keep `.node` files unpacked (electron-builder does it by default; with Electron Forge, use the auto-unpack-natives plugin).

## Use

Call everything from Electron's main process.

```ts
import { app, BrowserWindow } from "electron";
import { attach, detach, wallpaper } from "electron-as-wallpaper";

app.whenReady().then(() => {
  const win = new BrowserWindow({ frame: false, show: false, skipTaskbar: true });
  win.loadURL("https://example.com");

  attach(win, {
    placement: { monitor: "primary" },
    forwardMouseInput: true,
    forwardKeyboardInput: true,
  });
  win.showInactive();

  // The desktop took the window with it (its shell restarted): make a new one.
  wallpaper.on("lost", () => {
    /* create and attach a new window */
  });
});
```

Closing an attached window needs no `detach`: once the window is gone the desktop is repainted, so no black area stays. A close the app cancels (hide to tray) keeps the wallpaper.

## API

### `attach(window, options?)`

Puts the window behind the desktop icons and returns `{ mode, rect, scale, monitor, pending, icons }`: `mode` and `icons` are [below](#desktop-modes-and-icons). Calling it again on an attached window applies the new options. Throws with the reason when it cannot, for example on a minimised window.

| Option                 | Default  | What it does                                                                                                                                                                                                                                                                                                                     |
| ---------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `placement`            | `"keep"` | Where the window goes (below).                                                                                                                                                                                                                                                                                                   |
| `forwardMouseInput`    | `false`  | Moves, clicks and the wheel reach the page while the desktop is under the cursor.                                                                                                                                                                                                                                                |
| `forwardKeyboardInput` | `false`  | Keys reach the page after a click on the wallpaper, until the user clicks elsewhere.                                                                                                                                                                                                                                             |
| `transparent`          | `false`  | Layers the window so a window created with `transparent: true` shows the wallpaper image through its see-through parts. Where `capabilities().mode` is `raised` it is always on, because the desktop needs every wallpaper layered; where it is `desktopType` or `desktopLevel` there is no layered style and it layers nothing. |

`placement` is one of:

- `"keep"`: the window's current position and size.
- `"span"`: every monitor.
- `{ monitor: 0 }`: one monitor, by index into `monitors()`; `{ monitor: monitors()[1].device }` by device name (`monitors()` lists them); `{ monitor: "primary" }`.
- `{ x, y, width, height }`: a screen rect in physical pixels, the unit `monitors()` uses. Convert Electron's DIP rects with `screen.dipToScreenRect(null, rect)`.

A window placed on a monitor stays on it through resolution, scale and layout changes; a `geometry` event reports each change.

`pending: true` means the desktop was not ready yet; an `attached` or `attach-failed` event follows.

### Other functions

| Function                                | What it does                                                                                                       |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `detach(window)`                        | Restores the window exactly as it was. Does nothing when it is not attached.                                       |
| `isAttached(window)`                    | True while attached, or while waiting for the desktop.                                                             |
| `getState(window)`                      | What the library knows: attached, level, placement, input, rect, scale, monitor, icons; or `null`.                 |
| `setInput(window, { mouse, keyboard })` | Turns input forwarding on or off; a missing flag keeps its value.                                                  |
| `setPlacement(window, placement)`       | Moves an attached window.                                                                                          |
| `pin(window)`, `unpin(window)`          | Keeps a normal window on top and visible through Show Desktop. Set on an attached window, it applies after detach. |
| `visibility()`                          | Per monitor: `visible`, `reasons` and the attached `windows`.                                                      |
| `monitors()`                            | Every display in physical pixels, primary first, then left to right.                                               |
| `capabilities()`                        | `{ supported, build, mode, remoteSession, icons, keyboard }` for this machine, with no window and no core running. |
| `desktopIconsVisible()`                 | Whether the desktop icons are shown.                                                                               |
| `setDesktopIconsVisible(visible)`       | Shows or hides the desktop icons.                                                                                  |
| `dumpDesktop()`                         | A text dump of the desktop windows, for bug reports.                                                               |
| `reset()`                               | Repaints the desktop to clear what a closed wallpaper left behind.                                                 |

### Events

```ts
import { wallpaper } from "electron-as-wallpaper";

wallpaper.on("visibility", ({ monitor, visible, reasons }) => {
  // Pause rendering while a fullscreen app, a maximised window or the lock screen hides the wallpaper.
});
```

| Event             | Payload                                                  | When                                                                                |
| ----------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `attached`        | `{ window, mode, rect, scale, monitor, pending, icons }` | A pending attach completed.                                                         |
| `attach-failed`   | `{ window, error, dump }`                                | A pending attach gave up.                                                           |
| `detached`        | `{ window }`                                             | The window was detached or closed.                                                  |
| `lost`            | `{ window, cause }`                                      | The desktop took the window with it. Create a new window and attach it.             |
| `reattached`      | `{ window, cause }`                                      | The library put the window back after a desktop change, or the icons changed place. |
| `geometry`        | `{ window, rect, scale, monitor }`                       | Placement or scale changed.                                                         |
| `visibility`      | `{ monitor, visible, reasons, windows }`                 | The wallpaper became visible or hidden on a monitor.                                |
| `shell-restarted` | `{ crashLoop }`                                          | The desktop shell restarted; `crashLoop` after a second restart within 30 s.        |

`reasons` holds `fullscreen`, `covered`, `locked`, `displayOff`, `onBattery`, `batterySaver` and `remoteSession`. `window` is `null` when the library does not know the window, and may already be destroyed after `lost`.

## Desktop modes and icons

`mode` (in the attach result, `attached` events and `capabilities()`) says how the window sits on the desktop:

- `raised`: in the layer that also holds the icons.
- `classic`: in a separate layer behind the icons.
- `desktopType`: a managed window of the desktop type on every workspace.
- `desktopLevel`: a window at the desktop window level on every workspace, below the icons.
- `unknown`: a mode this version does not name. `capabilities().mode` is `null` when no desktop layer was found.

`icons` (in the attach result, `getState()` and `capabilities()`) says where the icons are against the wallpaper: `above` it, hidden because the wallpaper `covered` them, or `absent`. `unknown` is a value this version cannot name. A `reattached` event follows a change.

`capabilities().keyboard` is `available`, `needsPermission` (until the user grants a system permission) or `unavailable`.

## Things to know

- **Window handles and threads.** The library reads `getNativeWindowHandle()`. `attach`, `detach`, `pin` and `unpin` run on Electron's main process thread, which owns every `BrowserWindow`: call them from there, never from a worker.
- **Start-up switch.** A window the core cannot take is refused before any addon call, with an error that names the Chromium switch to start Electron with. The library never sets Chromium switches.
- **Waits.** Where `capabilities().mode` is `desktopType`, `attach`, `detach`, `pin`, `unpin`, `setPlacement` and `setInput` may first wait for a repair the core is running, about 1 s. `attach` and `detach` then wait for the window manager, up to 3 s in all. `getState` and `visibility` never wait.
- **GPU rendering.** Where `capabilities().mode` is `raised`, only GPU-rendered wallpapers show. Electron renders with the GPU unless you call `app.disableHardwareAcceleration()`; with it, the wallpaper may stay blank there.
- **Input.** The library mirrors the mouse and keyboard and sends the page Electron input events (`webContents.sendInputEvent`); the window never takes focus. The core routes input by `icons`; there is nothing to forward yourself. Where the wallpaper covers the icons, the window gets input itself and the flags decide it. Keys arrive only after a click on the wallpaper. The desktop may still open its own menu on a right click. Typing through an input method editor (Chinese, Japanese, Korean) does not compose yet.
- **Desktop restarts.** When the desktop shell restarts, it destroys the windows on the desktop. Listen to `lost` and create a new window.

## Migrating from v2

Version 3 is a rewrite on the Rust core [as-wallpaper](https://github.com/thembalawi/as-wallpaper), shared with `tauri-plugin-wallpaper`.

- Installing no longer compiles Rust: remove Rust, `electron-rebuild` and any rebuild step for this package.
- `attach(window, { transparent, forwardMouseInput, forwardKeyboardInput })` and `detach(window)` work as before. `attach` now returns the attach result instead of `undefined`.
- The window handle is read in full: v2 read only 32 of its 64 bits.
- `window.wallpaperState` is gone: the state lives in the native core. Use `isAttached(window)` or `getState(window)`.
- `reset()` repaints the desktop. It no longer resets the system wallpaper setting, which where `capabilities().mode` is `raised` destroys the desktop layer the wallpaper sits on.
- You no longer need to call `detach` in the window's `close` handler or `reset` on quit; both still work. Calling `detach` in `close` also detaches a window whose close is then cancelled.
- Multiple monitors: pass `placement: { monitor }` instead of setting bounds by hand and listening to `display-metrics-changed`.
- `transparent` is always on where `capabilities().mode` is `raised`, because the desktop needs every wallpaper layered; where it is `classic` it layers the window as v2 did.

## Examples

[examples/demo](examples/demo/index.js) carries every control (monitor picker, pin, input, transparent, visibility, desktop icons, repaint, start without hardware acceleration), a status line with the desktop mode and where the icons sit, and recreation after `lost`. From the repository root, build once with `bun run build:native` and `bun run build` (Rust needed for the addon), fetch Electron's binary once with `bun node_modules/electron/install.js`, then run `bunx --bun electron examples/demo/index.js`. It opens real windows and puts one behind your desktop icons.

## Contributing

You need Bun, Rust and the core [as-wallpaper](https://github.com/thembalawi/as-wallpaper) cloned beside this repository:

```bash
git clone https://github.com/thembalawi/as-wallpaper ../as-wallpaper
bun install
bun run verify
```

`bun run verify` runs every check a pull request must pass: Rust format, Clippy and tests, the native build for your system, types, lint, the build, the tests, a load of the addon, and the packed tarballs. Run `cargo fmt --all` and `bun run fix` last.

- A change to how a window becomes a wallpaper belongs in as-wallpaper; this repository maps it to Electron.
- The package keeps no runtime dependencies.
- The sentence near the top of this README on which systems the package ships for stays as it is, and no other doc names a system.
- Update this README when behaviour changes, and `CHANGELOG.md` when users see the change.
- A commit message is one line saying what and why. A pull request holds one change.

## Use with AI

The library has an [Agent Skill](https://agentskills.io): the API of this version, the rules for using it and complete samples, so Claude Code, Cursor, Codex and other agents that read Agent Skills write working code with the library. Add it to your project with one command:

```bash
bunx skills add https://mbalawi.com/electron-as-wallpaper
```

[`skills`](https://github.com/vercel-labs/skills) asks which agents get it. The package ships the same skill in `skills/electron-as-wallpaper/`. In a project that installs the package, link it from there instead, so the skill follows package updates:

```bash
bunx skills sync
```

## Requirements

Electron 45 or newer.

## License

MIT. Not affiliated with Electron or the OpenJS Foundation.
