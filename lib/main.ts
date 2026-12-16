import { EventEmitter } from "node:events";

import { app, BrowserWindow } from "electron";

import { DEFAULT_WHEEL, type InputState, newInputState, toElectronInput, type WheelSettings } from "./input";
import { handleBuffer, hwndKey, loadNative, type Native, type NativeEvent, waylandMessage } from "./native";
import { toNativePlacement } from "./placement";
import type {
	AttachOptions,
	AttachResult,
	Capabilities,
	Cause,
	HiddenReason,
	InputOptions,
	MonitorInfo,
	MonitorVisibility,
	Placement,
	WallpaperEvents,
	WallpaperState,
} from "./types";

export type {
	AttachOptions,
	AttachResult,
	Capabilities,
	Cause,
	DesktopIcons,
	DesktopMode,
	HiddenReason,
	InputOptions,
	KeyboardAccess,
	Level,
	MonitorInfo,
	MonitorVisibility,
	Placement,
	Rect,
	WallpaperEvents,
	WallpaperState,
} from "./types";

const FORGET_AFTER_MS = 5000;

interface Entry {
	window: BrowserWindow;
	handle: Buffer;
	scale: number;
	input: InputState;
}

interface Shared {
	entries: Map<string, Entry>;
	watched: WeakSet<BrowserWindow>;
	emitter: EventEmitter<WallpaperEvents>;
	native?: Native;
}

const SHARED = Symbol.for("electron-as-wallpaper");
const scope = globalThis as typeof globalThis & {
	[SHARED]?: Shared;
};
const shared: Shared = scope[SHARED] ?? {
	entries: new Map(),
	watched: new WeakSet(),
	emitter: new EventEmitter<WallpaperEvents>(),
};
scope[SHARED] = shared;
const { entries, watched } = shared;

/**
 * Wallpaper events. Listeners run on the main process thread.
 *
 * ```ts
 * wallpaper.on("lost", ({ window }) => recreate(window));
 * ```
 */
export const wallpaper: EventEmitter<WallpaperEvents> = shared.emitter;

function emit<K extends keyof WallpaperEvents>(name: K, ...args: WallpaperEvents[K]): void {
	try {
		(wallpaper.emit as (name: K, ...args: WallpaperEvents[K]) => boolean)(name, ...args);
	} catch (error) {
		// Rethrown outside the native callback, which runs on library threads.
		setImmediate(() => {
			throw error;
		});
	}
}

function windowOf(hwnd: string): BrowserWindow | null {
	return entries.get(hwnd)?.window ?? null;
}

function handleOf(hwnd: string): Buffer {
	return entries.get(hwnd)?.handle ?? handleBuffer(hwnd, process.platform);
}

function wheelSettings(): WheelSettings {
	try {
		return shared.native?.wheelSettings() ?? DEFAULT_WHEEL;
	} catch {
		return DEFAULT_WHEEL;
	}
}

function sendInput(
	entry: Entry,
	event: Extract<
		NativeEvent,
		{
			type: "input";
		}
	>,
): void {
	const { window } = entry;
	if (window.isDestroyed() || window.webContents.isDestroyed()) {
		return;
	}
	const wheel = event.input.kind === "wheel" ? wheelSettings() : DEFAULT_WHEEL;
	for (const input of toElectronInput(event.input, entry.scale, entry.input, wheel, process.platform)) {
		try {
			window.webContents.sendInputEvent(input);
		} catch {
			// The page is navigating or gone; the next event tries again.
		}
	}
}

function onNativeEvent(event: NativeEvent): void {
	switch (event.type) {
		case "input": {
			const entry = entries.get(event.hwnd);
			if (entry) {
				sendInput(entry, event);
			}
			return;
		}
		case "attached": {
			const entry = entries.get(event.hwnd);
			if (entry) {
				entry.scale = event.scale;
			}
			const { type: _type, hwnd, ...result } = event;
			emit("attached", {
				window: windowOf(hwnd),
				...result,
			});
			return;
		}
		case "attach-failed":
			try {
				shared.native?.unlayer(handleOf(event.hwnd));
			} catch {}
			emit("attach-failed", {
				window: windowOf(event.hwnd),
				error: event.error,
				dump: event.dump,
			});
			return;
		case "detached": {
			const entry = entries.get(event.hwnd);
			if (entry) {
				entry.input = newInputState();
			}
			emit("detached", {
				window: windowOf(event.hwnd),
			});
			return;
		}
		case "lost":
			emit("lost", {
				window: windowOf(event.hwnd),
				cause: event.cause as Cause,
			});
			return;
		case "reattached":
			emit("reattached", {
				window: windowOf(event.hwnd),
				cause: event.cause as Cause,
			});
			return;
		case "geometry": {
			const entry = entries.get(event.hwnd);
			if (entry) {
				entry.scale = event.scale;
			}
			emit("geometry", {
				window: windowOf(event.hwnd),
				rect: event.rect,
				scale: event.scale,
				monitor: event.monitor,
			});
			return;
		}
		case "visibility":
			emit("visibility", {
				monitor: event.monitor,
				visible: event.visible,
				reasons: event.reasons as HiddenReason[],
				windows: windowsOf(event.hwnds),
			});
			return;
		case "shell-restarted":
			emit("shell-restarted", {
				crashLoop: event.crashLoop,
			});
			return;
	}
}

function windowsOf(hwnds: string[]): BrowserWindow[] {
	return hwnds.map(windowOf).filter((window): window is BrowserWindow => window !== null);
}

function core(): Native {
	if (!shared.native) {
		const loaded = loadNative();
		loaded.init(onNativeEvent);
		shared.native = loaded;
	}
	return shared.native;
}

function assertWindow(window: unknown): asserts window is BrowserWindow {
	if (!(window instanceof BrowserWindow)) {
		throw new TypeError("electron-as-wallpaper: window must be an Electron BrowserWindow");
	}
	if (window.isDestroyed()) {
		throw new Error("electron-as-wallpaper: the window is destroyed");
	}
}

/**
 * No detach on close: the core reports a destroyed window as detached, and a close the app cancels keeps the
 * wallpaper.
 */
function track(window: BrowserWindow): Entry {
	const wayland = waylandMessage(process.platform, app.commandLine.getSwitchValue("ozone-platform"));
	if (wayland) {
		throw new Error(wayland);
	}
	const handle = window.getNativeWindowHandle();
	const key = hwndKey(handle);
	let entry = entries.get(key);
	if (!entry || entry.window !== window) {
		entry = {
			window,
			handle,
			scale: 1,
			input: newInputState(),
		};
		entries.set(key, entry);
	}
	if (!watched.has(window)) {
		watched.add(window);
		window.once("closed", () => {
			const timer = setTimeout(() => {
				if (entries.get(key)?.window === window) {
					entries.delete(key);
				}
			}, FORGET_AFTER_MS);
			timer.unref?.();
		});
	}
	return entry;
}

function isManaged(handle: Buffer): boolean {
	if (!shared.native) {
		return false;
	}
	const state = shared.native.state(handle);
	return state !== null && (state.attached || state.pending);
}

/**
 * Puts the window behind the desktop icons. Calling it again on an attached
 * window applies the new options. Throws with the core's message on failure,
 * e.g. when called on a minimised window.
 *
 * The window must render with the GPU (Electron does unless hardware
 * acceleration is disabled): where `capabilities().mode` is `raised`, a
 * software-painted wallpaper is not shown.
 */
export function attach(window: BrowserWindow, options: AttachOptions = {}): AttachResult {
	assertWindow(window);
	const addon = core();
	const entry = track(window);
	const result = addon.attach(entry.handle, {
		placement: toNativePlacement(options.placement),
		input: {
			mouse: options.forwardMouseInput ?? false,
			keyboard: options.forwardKeyboardInput ?? false,
		},
		transparent: options.transparent ?? false,
	});
	entry.scale = result.scale;
	return result;
}

/** Restores the window exactly as it was before {@link attach}. Does nothing when it is not attached. */
export function detach(window: BrowserWindow): void {
	assertWindow(window);
	const handle = window.getNativeWindowHandle();
	if (!isManaged(handle)) {
		return;
	}
	core().detach(handle);
	const entry = entries.get(hwndKey(handle));
	if (entry) {
		entry.input = newInputState();
	}
}

/** True while the window is attached, or waiting for the desktop to be ready. */
export function isAttached(window: BrowserWindow): boolean {
	if (!(window instanceof BrowserWindow) || window.isDestroyed()) {
		return false;
	}
	return isManaged(window.getNativeWindowHandle());
}

/** What the library knows about the window, or `null`. */
export function getState(window: BrowserWindow): WallpaperState | null {
	assertWindow(window);
	if (!shared.native) {
		return null;
	}
	return shared.native.state(window.getNativeWindowHandle());
}

/** Turns mouse or keyboard forwarding on or off for an attached window; a missing flag keeps its value. */
export function setInput(window: BrowserWindow, input: InputOptions): void {
	assertWindow(window);
	core().setInput(track(window).handle, {
		mouse: input.mouse,
		keyboard: input.keyboard,
	});
}

/** Moves an attached window. */
export function setPlacement(window: BrowserWindow, placement: Placement): void {
	assertWindow(window);
	core().setPlacement(track(window).handle, toNativePlacement(placement));
}

/**
 * Keeps the window on top of others and visible through Show Desktop. Set on
 * an attached window, it applies after {@link detach}.
 */
export function pin(window: BrowserWindow): void {
	assertWindow(window);
	core().setLevel(track(window).handle, "pinned");
}

/** Ends {@link pin}. */
export function unpin(window: BrowserWindow): void {
	assertWindow(window);
	core().setLevel(track(window).handle, "normal");
}

/** Whether the wallpaper is visible on each monitor, and why not. */
export function visibility(): MonitorVisibility[] {
	return core()
		.visibility()
		.map((v) => ({
			monitor: v.monitor,
			visible: v.visible,
			reasons: v.reasons as HiddenReason[],
			windows: windowsOf(v.hwnds),
		}));
}

/** Every display in physical pixels: primary first, then left to right. */
export function monitors(): MonitorInfo[] {
	return core().monitors();
}

/**
 * What this machine supports. Needs no running core, so a desktop the core
 * cannot start on answers `supported: false` instead of throwing.
 */
export function capabilities(): Capabilities {
	return (shared.native ?? loadNative()).capabilities();
}

/** A text dump of the desktop layer, the attached windows and the monitors, for bug reports. */
export function dumpDesktop(): string {
	return core().dumpDesktop();
}

/** Whether the desktop icons are shown. */
export function desktopIconsVisible(): boolean {
	return core().desktopIconsVisible();
}

/** Shows or hides the desktop icons; the desktop applies it a moment later. */
export function setDesktopIconsVisible(visible: boolean): void {
	core().setDesktopIconsVisible(visible);
}

/** Clears what a detached or closed wallpaper left on the desktop; never resets the system wallpaper setting. */
export function reset(): void {
	core().repaintDesktop();
}
