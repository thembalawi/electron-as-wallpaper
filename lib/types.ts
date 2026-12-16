// Public types of electron-as-wallpaper.

import type { BrowserWindow } from "electron";

/**
 * A rectangle in screen coordinates, `y` growing downward, in physical
 * pixels, the unit of every rect this library reports or takes.
 */
export interface Rect {
	/** Left edge. */
	x: number;
	/** Top edge. */
	y: number;
	/** Width, in the same units as `x`. */
	width: number;
	/** Height, in the same units as `y`. */
	height: number;
}

/**
 * Where an attached window goes.
 *
 * - `"keep"`: the window's current position and size (the default).
 * - `"span"`: every monitor.
 * - `{ monitor }`: one monitor exactly, by index into {@link monitors} (primary
 *   first, then left to right), by device name as in {@link MonitorInfo.device},
 *   or `"primary"`.
 * - `{ x, y, width, height }`: a screen rect in physical pixels, the unit
 *   {@link monitors} reports. Convert Electron's DIP rects with
 *   `screen.dipToScreenRect(null, rect)`.
 */
export type Placement =
	| "keep"
	| "span"
	| {
			monitor: number | string | "primary";
	  }
	| Rect;

/** Options for {@link attach}; every one is optional. */
export interface AttachOptions {
	/**
	 * Layer the window so the see-through parts of a window created with
	 * `transparent: true` show the wallpaper behind it. Where
	 * `capabilities().mode` is `raised` the desktop needs every wallpaper
	 * layered, so this is always the case there.
	 * @default false
	 */
	transparent?: boolean;
	/**
	 * Forward mouse moves, clicks and the wheel to the window while the desktop
	 * is under the cursor.
	 * @default false
	 */
	forwardMouseInput?: boolean;
	/**
	 * Forward keys to the window after a click on it, until the user clicks
	 * elsewhere.
	 * @default false
	 */
	forwardKeyboardInput?: boolean;
	/** Where the window goes. @default "keep" */
	placement?: Placement;
}

/** Input forwarding for {@link setInput}: a flag left out keeps its current value. */
export interface InputOptions {
	/** Forward mouse moves, clicks and the wheel while the desktop is under the cursor. */
	mouse?: boolean;
	/** Forward keys after a click on the window, until the user clicks elsewhere. */
	keyboard?: boolean;
}

/**
 * How the wallpaper sits on the desktop: `raised`, in the layer that also holds the icons; `classic`, in a separate
 * layer behind the icons; `desktopType`, a managed window of the desktop type on every workspace; `desktopLevel`,
 * a window at the desktop window level on every workspace, below the icons.
 */
export type DesktopMode = "raised" | "classic" | "desktopType" | "desktopLevel" | "unknown";

/**
 * Where the desktop icons are relative to an attached wallpaper: `above` it, hidden because the wallpaper `covered`
 * the desktop's opaque icon window, or `absent` from this desktop. `unknown` is a value this version cannot name. Input
 * reaches the wallpaper either way: the library forwards it.
 */
export type DesktopIcons = "above" | "covered" | "absent" | "unknown";

/** Whether keys can reach an attached wallpaper; `needsPermission` until the user grants a system permission. */
export type KeyboardAccess = "available" | "needsPermission" | "unavailable" | "unknown";

/**
 * Where a window sits in the stacking order: `normal` (ordinary window
 * behaviour), `pinned` (on top and kept when the desktop is shown, see
 * {@link pin}) or `desktop` (bottom of the order, kept when the desktop is
 * shown; the core does not set it yet).
 */
export type Level = "normal" | "pinned" | "desktop";

/** What {@link attach} did: how and where the window now sits. */
export interface AttachResult {
	/** How the window sits on the desktop. */
	mode: DesktopMode;
	/** The window's screen rect after placement, physical pixels. */
	rect: Rect;
	/** {@link MonitorInfo.scale} of the monitor holding most of the window. */
	scale: number;
	/** Device name of that monitor. */
	monitor: string | null;
	/**
	 * True when the desktop was not ready yet: an `attached` or `attach-failed`
	 * event follows.
	 */
	pending: boolean;
	/** Where the desktop icons are relative to the window. */
	icons: DesktopIcons;
}

/** What the library knows about a window. */
export interface WallpaperState {
	/** True while the window is behind the icons. */
	attached: boolean;
	/** True while an attach waits for the desktop to be ready. */
	pending: boolean;
	/** Where the window sits in the stacking order. */
	level: Level;
	/**
	 * The placement the window was attached with; `{ monitor: { x, y } }` names
	 * the monitor that contains that screen point.
	 */
	placement:
		| Placement
		| {
				monitor: {
					x: number;
					y: number;
				};
		  };
	/** Whether mouse and keyboard input is forwarded to the window. */
	input: {
		mouse: boolean;
		keyboard: boolean;
	};
	/** The window's screen rect, in the units of {@link Rect}. */
	rect: Rect;
	/** {@link MonitorInfo.scale} of the monitor holding most of the window. */
	scale: number;
	/** Device name of that monitor, or `null` when none holds it. */
	monitor: string | null;
	/** Where the desktop icons are relative to the window; a `reattached` event follows a change. */
	icons: DesktopIcons;
}

/** One display, from {@link monitors}. */
export interface MonitorInfo {
	/**
	 * The device name the system reports for the display, stable for a session;
	 * `placement.monitor` takes it.
	 */
	device: string;
	/** True for the primary display. */
	primary: boolean;
	/** Full monitor area, in the units of {@link Rect}. */
	rect: Rect;
	/** The part of the monitor the system's own bars and panels leave free. */
	workArea: Rect;
	/** Physical pixels per DIP: the display's scale factor as the system reports it. */
	scale: number;
}

/**
 * Why a wallpaper is hidden on a monitor: `fullscreen`, `covered`, `locked`,
 * `displayOff`, `onBattery`, `batterySaver`, `remoteSession`.
 */
export type HiddenReason =
	| "fullscreen"
	| "covered"
	| "locked"
	| "displayOff"
	| "onBattery"
	| "batterySaver"
	| "remoteSession";

/** Wallpaper visibility on one monitor: {@link visibility} and the `visibility` event. */
export interface MonitorVisibility {
	/** Device name of the monitor, as in {@link MonitorInfo.device}. */
	monitor: string;
	/** True when nothing hides the desktop on this monitor. */
	visible: boolean;
	/**
	 * Conditions on the monitor. `fullscreen`, `covered`, `locked` and
	 * `displayOff` hide the wallpaper; `onBattery`, `batterySaver` and
	 * `remoteSession` are reported while it stays visible.
	 */
	reasons: HiddenReason[];
	/** The attached windows on this monitor that this library knows. */
	windows: BrowserWindow[];
}

/** What this machine supports, from {@link capabilities}. */
export interface Capabilities {
	/** True when a window can be attached on this desktop now. */
	supported: boolean;
	/** The system's build number; 0 when the system has none to report. */
	build: number;
	/** How `attach` places a window on this desktop; `null` when no desktop layer was found. */
	mode: DesktopMode | null;
	/** True when the app runs in a remote desktop session. */
	remoteSession: boolean;
	/** Where the desktop icons are relative to an attached wallpaper. */
	icons: DesktopIcons;
	/** Whether keys can reach an attached wallpaper, so `forwardKeyboardInput` has an effect. */
	keyboard: KeyboardAccess;
}

/** What triggered a recovery or a loss. */
export type Cause =
	| "shellRestarted"
	| "layerRebuilt"
	| "unlocked"
	| "resumed"
	| "displayChanged"
	| "verification"
	| "unknown";

/**
 * Event payloads. `window` is the BrowserWindow the event is about when this
 * library knows it; after `lost` it may already be destroyed.
 */
export interface WallpaperEvents {
	/**
	 * A window is behind the icons. It always follows an attach that returned
	 * `pending: true`, once the desktop is ready; it may follow other attaches too.
	 */
	attached: [
		event: {
			/** The window, when this library knows it. */
			window: BrowserWindow | null;
		} & AttachResult,
	];
	/** An attach that waited for the desktop to be ready did not complete. */
	"attach-failed": [
		event: {
			/** The window, when this library knows it. */
			window: BrowserWindow | null;
			/** Why the attach failed. */
			error: string;
			/** The {@link dumpDesktop} text at the failure, for a bug report. */
			dump: string;
		},
	];
	/** A window left the desktop: by {@link detach}, or because it was closed. */
	detached: [
		event: {
			/** The window, when this library knows it. */
			window: BrowserWindow | null;
		},
	];
	/**
	 * The desktop took the window with it (its shell restarted or it rebuilt its
	 * layer; see `cause`). Create a new window and attach it again.
	 */
	lost: [
		event: {
			/** The window, when this library knows it; it may already be destroyed. */
			window: BrowserWindow | null;
			/** What took the window. */
			cause: Cause;
		},
	];
	/**
	 * The library put a window back behind the icons after the desktop
	 * recovered, or the icons changed place relative to it.
	 */
	reattached: [
		event: {
			/** The window, when this library knows it. */
			window: BrowserWindow | null;
			/** What the library recovered from. */
			cause: Cause;
		},
	];
	/** An attached window's rect or scale changed: a display change, a scale change or a recovery. */
	geometry: [
		event: {
			/** The window, when this library knows it. */
			window: BrowserWindow | null;
			/** The window's new screen rect, in the units of {@link Rect}. */
			rect: Rect;
			/** {@link MonitorInfo.scale} of the monitor holding most of the window. */
			scale: number;
			/** Device name of that monitor. */
			monitor: string | null;
		},
	];
	/** Visibility changed on a monitor that holds an attached window. */
	visibility: [
		event: MonitorVisibility,
	];
	/** The desktop shell restarted; `crashLoop` is true on a second restart within 30 s. */
	"shell-restarted": [
		event: {
			/** True on a second restart within 30 s. */
			crashLoop: boolean;
		},
	];
}
