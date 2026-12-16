# electron-as-wallpaper 3.0.0 API

Everything is exported from `electron-as-wallpaper` and runs in Electron's main process. Event payloads are in [events.md](events.md).

## Contents

- [Functions](#functions): `attach`, `detach`, `isAttached`, `getState`, `setInput`, `setPlacement`, `pin`, `unpin`, `visibility`, `monitors`, `capabilities`, `dumpDesktop`, `desktopIconsVisible`, `setDesktopIconsVisible`, `reset`
- [Constants](#constants): `wallpaper`
- [Types](#types): `AttachOptions`, `AttachResult`, `Capabilities`, `Cause`, `DesktopIcons`, `DesktopMode`, `HiddenReason`, `InputOptions`, `KeyboardAccess`, `Level`, `MonitorInfo`, `MonitorVisibility`, `Placement`, `Rect`, `WallpaperState`

## Functions

### `attach`

```ts
attach(window: BrowserWindow, options?: AttachOptions): AttachResult
```

Puts the window behind the desktop icons. Calling it again on an attached
window applies the new options. Throws with the core's message on failure,
e.g. when called on a minimised window.

The window must render with the GPU (Electron does unless hardware
acceleration is disabled): where `capabilities().mode` is `raised`, a
software-painted wallpaper is not shown.

### `detach`

```ts
detach(window: BrowserWindow): void
```

Restores the window exactly as it was before `attach`. Does nothing when it is not attached.

### `isAttached`

```ts
isAttached(window: BrowserWindow): boolean
```

True while the window is attached, or waiting for the desktop to be ready.

### `getState`

```ts
getState(window: BrowserWindow): WallpaperState | null
```

What the library knows about the window, or `null`.

### `setInput`

```ts
setInput(window: BrowserWindow, input: InputOptions): void
```

Turns mouse or keyboard forwarding on or off for an attached window; a missing flag keeps its value.

### `setPlacement`

```ts
setPlacement(window: BrowserWindow, placement: Placement): void
```

Moves an attached window.

### `pin`

```ts
pin(window: BrowserWindow): void
```

Keeps the window on top of others and visible through Show Desktop. Set on
an attached window, it applies after `detach`.

### `unpin`

```ts
unpin(window: BrowserWindow): void
```

Ends `pin`.

### `visibility`

```ts
visibility(): MonitorVisibility[]
```

Whether the wallpaper is visible on each monitor, and why not.

### `monitors`

```ts
monitors(): MonitorInfo[]
```

Every display in physical pixels: primary first, then left to right.

### `capabilities`

```ts
capabilities(): Capabilities
```

What this machine supports. Needs no running core, so a desktop the core
cannot start on answers `supported: false` instead of throwing.

### `dumpDesktop`

```ts
dumpDesktop(): string
```

A text dump of the desktop layer, the attached windows and the monitors, for bug reports.

### `desktopIconsVisible`

```ts
desktopIconsVisible(): boolean
```

Whether the desktop icons are shown.

### `setDesktopIconsVisible`

```ts
setDesktopIconsVisible(visible: boolean): void
```

Shows or hides the desktop icons; the desktop applies it a moment later.

### `reset`

```ts
reset(): void
```

Clears what a detached or closed wallpaper left on the desktop; never resets the system wallpaper setting.

## Constants

### `wallpaper`

```ts
const wallpaper: EventEmitter<WallpaperEvents>
```

Wallpaper events. Listeners run on the main process thread.

```ts
wallpaper.on("lost", ({ window }) => recreate(window));
```

## Types

### `AttachOptions`

Options for `attach`; every one is optional.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `transparent?` | `boolean` | `false` | Layer the window so the see-through parts of a window created with `transparent: true` show the wallpaper behind it. Where `capabilities().mode` is `raised` the desktop needs every wallpaper layered, so this is always the case there. |
| `forwardMouseInput?` | `boolean` | `false` | Forward mouse moves, clicks and the wheel to the window while the desktop is under the cursor. |
| `forwardKeyboardInput?` | `boolean` | `false` | Forward keys to the window after a click on it, until the user clicks elsewhere. |
| `placement?` | `Placement` | `"keep"` | Where the window goes. |

### `AttachResult`

What `attach` did: how and where the window now sits.

| Field | Type | Description |
| --- | --- | --- |
| `mode` | `DesktopMode` | How the window sits on the desktop. |
| `rect` | `Rect` | The window's screen rect after placement, physical pixels. |
| `scale` | `number` | `MonitorInfo.scale` of the monitor holding most of the window. |
| `monitor` | `string \| null` | Device name of that monitor. |
| `pending` | `boolean` | True when the desktop was not ready yet: an `attached` or `attach-failed` event follows. |
| `icons` | `DesktopIcons` | Where the desktop icons are relative to the window. |

### `Capabilities`

What this machine supports, from `capabilities`.

| Field | Type | Description |
| --- | --- | --- |
| `supported` | `boolean` | True when a window can be attached on this desktop now. |
| `build` | `number` | The system's build number; 0 when the system has none to report. |
| `mode` | `DesktopMode \| null` | How `attach` places a window on this desktop; `null` when no desktop layer was found. |
| `remoteSession` | `boolean` | True when the app runs in a remote desktop session. |
| `icons` | `DesktopIcons` | Where the desktop icons are relative to an attached wallpaper. |
| `keyboard` | `KeyboardAccess` | Whether keys can reach an attached wallpaper, so `forwardKeyboardInput` has an effect. |

### `Cause`

What triggered a recovery or a loss.

```ts
type Cause = "shellRestarted" | "layerRebuilt" | "unlocked" | "resumed" | "displayChanged" | "verification" | "unknown";
```

### `DesktopIcons`

Where the desktop icons are relative to an attached wallpaper: `above` it, hidden because the wallpaper `covered`
the desktop's opaque icon window, or `absent` from this desktop. `unknown` is a value this version cannot name. Input
reaches the wallpaper either way: the library forwards it.

```ts
type DesktopIcons = "above" | "covered" | "absent" | "unknown";
```

### `DesktopMode`

How the wallpaper sits on the desktop: `raised`, in the layer that also holds the icons; `classic`, in a separate
layer behind the icons; `desktopType`, a managed window of the desktop type on every workspace; `desktopLevel`,
a window at the desktop window level on every workspace, below the icons.

```ts
type DesktopMode = "raised" | "classic" | "desktopType" | "desktopLevel" | "unknown";
```

### `HiddenReason`

Why a wallpaper is hidden on a monitor: `fullscreen`, `covered`, `locked`,
`displayOff`, `onBattery`, `batterySaver`, `remoteSession`.

```ts
type HiddenReason = "fullscreen" | "covered" | "locked" | "displayOff" | "onBattery" | "batterySaver" | "remoteSession";
```

### `InputOptions`

Input forwarding for `setInput`: a flag left out keeps its current value.

| Field | Type | Description |
| --- | --- | --- |
| `mouse?` | `boolean` | Forward mouse moves, clicks and the wheel while the desktop is under the cursor. |
| `keyboard?` | `boolean` | Forward keys after a click on the window, until the user clicks elsewhere. |

### `KeyboardAccess`

Whether keys can reach an attached wallpaper; `needsPermission` until the user grants a system permission.

```ts
type KeyboardAccess = "available" | "needsPermission" | "unavailable" | "unknown";
```

### `Level`

Where a window sits in the stacking order: `normal` (ordinary window
behaviour), `pinned` (on top and kept when the desktop is shown, see
`pin`) or `desktop` (bottom of the order, kept when the desktop is
shown; the core does not set it yet).

```ts
type Level = "normal" | "pinned" | "desktop";
```

### `MonitorInfo`

One display, from `monitors`.

| Field | Type | Description |
| --- | --- | --- |
| `device` | `string` | The device name the system reports for the display, stable for a session; `placement.monitor` takes it. |
| `primary` | `boolean` | True for the primary display. |
| `rect` | `Rect` | Full monitor area, in the units of `Rect`. |
| `workArea` | `Rect` | The part of the monitor the system's own bars and panels leave free. |
| `scale` | `number` | Physical pixels per DIP: the display's scale factor as the system reports it. |

### `MonitorVisibility`

Wallpaper visibility on one monitor: `visibility` and the `visibility` event.

| Field | Type | Description |
| --- | --- | --- |
| `monitor` | `string` | Device name of the monitor, as in `MonitorInfo.device`. |
| `visible` | `boolean` | True when nothing hides the desktop on this monitor. |
| `reasons` | `HiddenReason[]` | Conditions on the monitor. `fullscreen`, `covered`, `locked` and `displayOff` hide the wallpaper; `onBattery`, `batterySaver` and `remoteSession` are reported while it stays visible. |
| `windows` | `BrowserWindow[]` | The attached windows on this monitor that this library knows. |

### `Placement`

Where an attached window goes.

- `"keep"`: the window's current position and size (the default).
- `"span"`: every monitor.
- `{ monitor }`: one monitor exactly, by index into `monitors` (primary
  first, then left to right), by device name as in `MonitorInfo.device`,
  or `"primary"`.
- `{ x, y, width, height }`: a screen rect in physical pixels, the unit
  `monitors` reports. Convert Electron's DIP rects with
  `screen.dipToScreenRect(null, rect)`.

```ts
type Placement = "keep" | "span" | { monitor: number | string | "primary"; } | Rect;
```

### `Rect`

A rectangle in screen coordinates, `y` growing downward, in physical
pixels, the unit of every rect this library reports or takes.

| Field | Type | Description |
| --- | --- | --- |
| `x` | `number` | Left edge. |
| `y` | `number` | Top edge. |
| `width` | `number` | Width, in the same units as `x`. |
| `height` | `number` | Height, in the same units as `y`. |

### `WallpaperState`

What the library knows about a window.

| Field | Type | Description |
| --- | --- | --- |
| `attached` | `boolean` | True while the window is behind the icons. |
| `pending` | `boolean` | True while an attach waits for the desktop to be ready. |
| `level` | `Level` | Where the window sits in the stacking order. |
| `placement` | `Placement \| { monitor: { x: number; y: number; }; }` | The placement the window was attached with; `{ monitor: { x, y } }` names the monitor that contains that screen point. |
| `input` | `{ mouse: boolean; keyboard: boolean; }` | Whether mouse and keyboard input is forwarded to the window. |
| `rect` | `Rect` | The window's screen rect, in the units of `Rect`. |
| `scale` | `number` | `MonitorInfo.scale` of the monitor holding most of the window. |
| `monitor` | `string \| null` | Device name of that monitor, or `null` when none holds it. |
| `icons` | `DesktopIcons` | Where the desktop icons are relative to the window; a `reattached` event follows a change. |
