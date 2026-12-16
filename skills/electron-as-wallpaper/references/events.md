# electron-as-wallpaper 3.0.0 events

Wallpaper events. Listeners run on the main process thread.

```ts
wallpaper.on("lost", ({ window }) => recreate(window));
```

Contents: [`attached`](#attached), [`attach-failed`](#attach-failed), [`detached`](#detached), [`lost`](#lost), [`reattached`](#reattached), [`geometry`](#geometry), [`visibility`](#visibility), [`shell-restarted`](#shell-restarted).

## `attached`

A window is behind the icons. It always follows an attach that returned
`pending: true`, once the desktop is ready; it may follow other attaches too.

Payload: `{ window: BrowserWindow | null; } & AttachResult`

| Field | Type | Description |
| --- | --- | --- |
| `window` | `BrowserWindow \| null` | The window, when this library knows it. |
| `mode` | `DesktopMode` | How the window sits on the desktop. |
| `rect` | `Rect` | The window's screen rect after placement, physical pixels. |
| `scale` | `number` | `MonitorInfo.scale` of the monitor holding most of the window. |
| `monitor` | `string \| null` | Device name of that monitor. |
| `pending` | `boolean` | True when the desktop was not ready yet: an `attached` or `attach-failed` event follows. |
| `icons` | `DesktopIcons` | Where the desktop icons are relative to the window. |

## `attach-failed`

An attach that waited for the desktop to be ready did not complete.

Payload: `{ window: BrowserWindow | null; error: string; dump: string; }`

| Field | Type | Description |
| --- | --- | --- |
| `window` | `BrowserWindow \| null` | The window, when this library knows it. |
| `error` | `string` | Why the attach failed. |
| `dump` | `string` | The `dumpDesktop` text at the failure, for a bug report. |

## `detached`

A window left the desktop: by `detach`, or because it was closed.

Payload: `{ window: BrowserWindow | null; }`

| Field | Type | Description |
| --- | --- | --- |
| `window` | `BrowserWindow \| null` | The window, when this library knows it. |

## `lost`

The desktop took the window with it (its shell restarted or it rebuilt its
layer; see `cause`). Create a new window and attach it again.

Payload: `{ window: BrowserWindow | null; cause: Cause; }`

| Field | Type | Description |
| --- | --- | --- |
| `window` | `BrowserWindow \| null` | The window, when this library knows it; it may already be destroyed. |
| `cause` | `Cause` | What took the window. |

## `reattached`

The library put a window back behind the icons after the desktop
recovered, or the icons changed place relative to it.

Payload: `{ window: BrowserWindow | null; cause: Cause; }`

| Field | Type | Description |
| --- | --- | --- |
| `window` | `BrowserWindow \| null` | The window, when this library knows it. |
| `cause` | `Cause` | What the library recovered from. |

## `geometry`

An attached window's rect or scale changed: a display change, a scale change or a recovery.

Payload: `{ window: BrowserWindow | null; rect: Rect; scale: number; monitor: string | null; }`

| Field | Type | Description |
| --- | --- | --- |
| `window` | `BrowserWindow \| null` | The window, when this library knows it. |
| `rect` | `Rect` | The window's new screen rect, in the units of `Rect`. |
| `scale` | `number` | `MonitorInfo.scale` of the monitor holding most of the window. |
| `monitor` | `string \| null` | Device name of that monitor. |

## `visibility`

Visibility changed on a monitor that holds an attached window.

Payload: `MonitorVisibility`

| Field | Type | Description |
| --- | --- | --- |
| `monitor` | `string` | Device name of the monitor, as in `MonitorInfo.device`. |
| `visible` | `boolean` | True when nothing hides the desktop on this monitor. |
| `reasons` | `HiddenReason[]` | Conditions on the monitor. `fullscreen`, `covered`, `locked` and `displayOff` hide the wallpaper; `onBattery`, `batterySaver` and `remoteSession` are reported while it stays visible. |
| `windows` | `BrowserWindow[]` | The attached windows on this monitor that this library knows. |

## `shell-restarted`

The desktop shell restarted; `crashLoop` is true on a second restart within 30 s.

Payload: `{ crashLoop: boolean; }`

| Field | Type | Description |
| --- | --- | --- |
| `crashLoop` | `boolean` | True on a second restart within 30 s. |
