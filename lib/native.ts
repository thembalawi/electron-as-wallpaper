import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { DesktopIcons, DesktopMode, KeyboardAccess, Level, MonitorInfo, Rect, WallpaperState } from "./types";

export interface NativePlacement {
	kind: "keep" | "span" | "primary" | "index" | "device" | "rect";
	index?: number;
	device?: string;
	x?: number;
	y?: number;
	width?: number;
	height?: number;
}

export interface NativeInputFlags {
	mouse?: boolean;
	keyboard?: boolean;
}

export interface NativeAttachOptions {
	placement?: NativePlacement;
	input?: NativeInputFlags;
	transparent?: boolean;
}

export interface NativeAttached {
	mode: DesktopMode;
	rect: Rect;
	scale: number;
	monitor: string | null;
	pending: boolean;
	icons: DesktopIcons;
}

export interface NativeModifiers {
	shift: boolean;
	control: boolean;
	alt: boolean;
	meta: boolean;
}

export type NativeButton = "left" | "right" | "middle" | "back" | "forward" | "unknown";

export type NativeInput =
	| {
			kind: "mouseMove";
			x: number;
			y: number;
			modifiers: NativeModifiers;
	  }
	| {
			kind: "mouseDown" | "mouseUp";
			x: number;
			y: number;
			button: NativeButton;
			clickCount: number;
			modifiers: NativeModifiers;
	  }
	| {
			kind: "wheel";
			x: number;
			y: number;
			deltaX: number;
			deltaY: number;
			modifiers: NativeModifiers;
	  }
	| {
			kind: "mouseLeave";
	  }
	| {
			kind: "key";
			vk: number;
			scan: number;
			down: boolean;
			repeat: boolean;
			text: string | null;
			modifiers: NativeModifiers;
	  };

export interface NativeVisibility {
	monitor: string;
	hwnds: string[];
	visible: boolean;
	reasons: string[];
}

export type NativeEvent =
	| ({
			type: "attached";
			hwnd: string;
	  } & NativeAttached)
	| {
			type: "attach-failed";
			hwnd: string;
			error: string;
			dump: string;
	  }
	| {
			type: "reattached";
			hwnd: string;
			cause: string;
	  }
	| {
			type: "detached";
			hwnd: string;
	  }
	| {
			type: "lost";
			hwnd: string;
			cause: string;
	  }
	| {
			type: "geometry";
			hwnd: string;
			rect: Rect;
			scale: number;
			monitor: string | null;
	  }
	| ({
			type: "visibility";
	  } & NativeVisibility)
	| {
			type: "input";
			hwnd: string;
			input: NativeInput;
	  }
	| {
			type: "shell-restarted";
			crashLoop: boolean;
	  };

export interface NativeCapabilities {
	supported: boolean;
	build: number;
	mode: DesktopMode | null;
	remoteSession: boolean;
	icons: DesktopIcons;
	keyboard: KeyboardAccess;
}

export interface Native {
	init(callback: (event: NativeEvent) => void): void;
	attach(handle: Buffer, options?: NativeAttachOptions): NativeAttached;
	detach(handle: Buffer): void;
	setLevel(handle: Buffer, level: Level): void;
	setInput(handle: Buffer, input: NativeInputFlags): void;
	setPlacement(handle: Buffer, placement: NativePlacement): void;
	state(handle: Buffer): WallpaperState | null;
	visibility(): NativeVisibility[];
	monitors(): MonitorInfo[];
	capabilities(): NativeCapabilities;
	dumpDesktop(): string;
	repaintDesktop(): void;
	desktopIconsVisible(): boolean;
	setDesktopIconsVisible(visible: boolean): void;
	unlayer(handle: Buffer): void;
	wheelSettings(): {
		lines: number;
		chars: number;
		page: boolean;
	};
}

export const PREBUILT: Readonly<
	Record<
		string,
		{
			pkg: string;
			file: string;
		}
	>
> = {
	"win32-x64": {
		pkg: "@mbalawi/electron-as-wallpaper-win32-x64",
		file: "electron-as-wallpaper.win32-x64-msvc.node",
	},
	"win32-arm64": {
		pkg: "@mbalawi/electron-as-wallpaper-win32-arm64",
		file: "electron-as-wallpaper.win32-arm64-msvc.node",
	},
	"linux-x64": {
		pkg: "@mbalawi/electron-as-wallpaper-linux-x64",
		file: "electron-as-wallpaper.linux-x64-gnu.node",
	},
	"darwin-arm64": {
		pkg: "@mbalawi/electron-as-wallpaper-darwin-arm64",
		file: "electron-as-wallpaper.darwin-arm64.node",
	},
	"darwin-x64": {
		pkg: "@mbalawi/electron-as-wallpaper-darwin-x64",
		file: "electron-as-wallpaper.darwin-x64.node",
	},
};

export function waylandMessage(platform: string, ozonePlatform: string): string | null {
	if (platform !== "linux" || ozonePlatform !== "wayland") {
		return null;
	}
	return "electron-as-wallpaper: this app runs natively on Wayland, and a wallpaper needs an X11 window. Start Electron with --ozone-platform=x11 so its windows run on XWayland.";
}

export function nativeCandidates(platform: string, arch: string, libDir: string): string[] | null {
	const key = `${platform}-${arch}`;
	const prebuilt = PREBUILT[key];
	if (!prebuilt) {
		return null;
	}
	return [
		prebuilt.pkg,
		path.join(libDir, "..", "npm", key, prebuilt.file),
	];
}

export function unsupportedMessage(platform: string, arch: string): string {
	return `electron-as-wallpaper: ${platform}-${arch} is not supported yet. Prebuilt addons exist for ${Object.keys(PREBUILT).join(", ")}.`;
}

export function loadFailureMessage(key: string, failures: string[]): string {
	const pkg = PREBUILT[key]?.pkg ?? "the platform package";
	return [
		`electron-as-wallpaper: the native addon for ${key} could not be loaded.`,
		`In an app: the optional dependency ${pkg} is missing (installed with --no-optional or --omit=optional, or a lockfile made on another system), or the packaged app keeps .node files inside the asar archive. Unpack them: electron-builder "asarUnpack": ["**/*.node"], Electron Forge the auto-unpack-natives plugin.`,
		"In this repository: build the addon with `bun run build:native`.",
		...failures,
	].join("\n");
}

function libDir(): string {
	return path.dirname(fileURLToPath(import.meta.url));
}

let loaded: Native | undefined;

export function loadNative(): Native {
	if (loaded) {
		return loaded;
	}
	const { platform, arch } = process;
	const candidates = nativeCandidates(platform, arch, libDir());
	if (!candidates) {
		throw new Error(unsupportedMessage(platform, arch));
	}
	const require = createRequire(import.meta.url);
	const failures: string[] = [];
	for (const candidate of candidates) {
		try {
			loaded = require(candidate) as Native;
			return loaded;
		} catch (error) {
			failures.push(`${candidate}: ${(error as Error).message.split("\n")[0]}`);
		}
	}
	throw new Error(loadFailureMessage(`${platform}-${arch}`, failures));
}

/**
 * An 8-byte handle (HWND, NSView*) reads as a signed pointer, a 4-byte one (an X11 window ID) as an unsigned
 * ID, as the addon reads them.
 */
export function hwndKey(handle: Buffer): string {
	if (handle.length >= 8) {
		return handle.readBigInt64LE(0).toString();
	}
	if (handle.length >= 4) {
		return handle.readUInt32LE(0).toString();
	}
	throw new TypeError(`electron-as-wallpaper: invalid window handle buffer (${handle.length} bytes)`);
}

export function handleBuffer(key: string, platform: string): Buffer {
	if (platform === "linux") {
		const buffer = Buffer.alloc(4);
		buffer.writeUInt32LE(Number(key));
		return buffer;
	}
	const buffer = Buffer.alloc(8);
	buffer.writeBigInt64LE(BigInt(key));
	return buffer;
}
