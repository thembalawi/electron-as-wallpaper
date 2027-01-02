# Changelog

All notable changes to electron-as-wallpaper are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com); versions follow
[SemVer](https://semver.org).

The release workflow creates a GitHub Release for each version it publishes; a version published by hand is tagged by hand.

## 3.0.1 - 2027-01-02

- Windows: a wallpaper no longer counts as hidden by a fullscreen app when Windows only reports one, as it does for overlays and its own fullscreen surfaces, and for a while after they close. The window in front must fill its monitor.
- Built on `as-wallpaper` 1.0.1.

## 3.0.0 - 2026-12-16

- Rewritten on the Rust core `as-wallpaper`, shared with `tauri-plugin-wallpaper`. The native addon ships prebuilt in five platform packages, `@mbalawi/electron-as-wallpaper-<key>`, optional dependencies of the main package: one per `process.platform` and `process.arch` pair the loader lists in its error message. One of them links against glibc 2.31, the glibc Chromium builds against. Installing compiles nothing and needs no Rust, so `electron-rebuild` and any rebuild step for this package can go.
- The addon links its C runtime statically, so no runtime installer is needed on the user's machine.
- `attach(window, { transparent, forwardMouseInput, forwardKeyboardInput })` and `detach(window)` work as before; `attach` now returns `{ mode, rect, scale, monitor, pending, icons }` instead of `undefined`.
- New `placement` option and `setPlacement`: one monitor, every monitor or a rect, kept through resolution, scale and layout changes. Replaces setting bounds by hand and listening to `display-metrics-changed`.
- New values of `mode`: `desktopType` (a managed window of the desktop type on every workspace) and `desktopLevel` (a window at the desktop window level on every workspace, below the icons), beside `raised` and `classic`.
- New `icons` value (`above`, `covered`, `absent`) in the attach result, `getState()`, `capabilities()` and the `attached` event says where the desktop icons sit against the wallpaper; `reattached` follows a change. New `capabilities().keyboard` (`available`, `needsPermission`, `unavailable`) says whether keys can reach the wallpaper; `needsPermission` until the user grants a system permission.
- `attach`, `detach`, `pin` and `unpin` run on Electron's main process thread. Where `mode` is `desktopType` they may wait for a repair the core is running, about 1 s, and `attach` and `detach` for the window manager, up to 3 s in all.
- A window of an app started on a display protocol whose windows the core cannot take is refused before any addon call, with an error that names the `--ozone-platform` value to start Electron with. The demo relaunches itself with it.
- Mouse and keyboard input are mirrored where the icons sit above the wallpaper, as `webContents.sendInputEvent` events; where the wallpaper covers them, the window takes input itself. A wheel notch scrolls as far as Chromium's own wheel does: 120 px where `capabilities().mode` is `desktopType`, 100 px where it is `desktopLevel`, the user's own lines setting where it is `raised` or `classic`. The wheel's sign is the same in every mode.
- `capabilities()` needs no running core: where the core cannot start it returns `supported: false` instead of throwing.
- New functions: `isAttached`, `getState`, `setInput`, `pin`, `unpin`, `visibility`, `monitors`, `capabilities`, `desktopIconsVisible`, `setDesktopIconsVisible` and `dumpDesktop`.
- New events on `wallpaper`: `attached`, `attach-failed`, `detached`, `lost`, `reattached`, `geometry`, `visibility` and `shell-restarted`. When the desktop rebuilds its layer, `lost` says to create a new window.
- The window handle is read in full, at the width Electron gives it (8 bytes as a signed pointer, 4 bytes as an unsigned window ID): v2 read only 32 of its 64 bits.
- `window.wallpaperState` is gone: use `isAttached(window)` or `getState(window)`.
- `reset()` repaints the desktop. It no longer resets the system wallpaper setting, which on the raised desktop destroys the desktop layer the wallpaper sits on.
- Closing an attached window needs no `detach` in its `close` handler and no `reset` on quit; both still work. Calling `detach` in `close` also detaches a window whose close is then cancelled.
- The demo's status line shows the desktop mode and where the icons sit.
- The package ships an Agent Skill in `skills/electron-as-wallpaper/`, generated from the API reference and the samples, so AI assistants that read Agent Skills write working code with the library.
- `transparent` is always on for the raised desktop, because it needs every wallpaper layered; on the classic desktop it layers the window as v2 did. Where `mode` is `desktopType` or `desktopLevel` there is no layered style, so it layers nothing.
