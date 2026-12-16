import { describe, expect, test } from "bun:test";
import path from "node:path";

import {
	handleBuffer,
	hwndKey,
	loadFailureMessage,
	loadNative,
	nativeCandidates,
	PREBUILT,
	unsupportedMessage,
	waylandMessage,
} from "../lib/native";

describe("nativeCandidates", () => {
	test("tries the prebuilt package, then the local build", () => {
		const lib = path.join("repo", "dist");
		expect(nativeCandidates("win32", "x64", lib)).toEqual([
			"@mbalawi/electron-as-wallpaper-win32-x64",
			path.join("repo", "npm", "win32-x64", "electron-as-wallpaper.win32-x64-msvc.node"),
		]);
		expect(nativeCandidates("win32", "arm64", lib)?.[0]).toBe("@mbalawi/electron-as-wallpaper-win32-arm64");
		expect(nativeCandidates("linux", "x64", lib)).toEqual([
			"@mbalawi/electron-as-wallpaper-linux-x64",
			path.join("repo", "npm", "linux-x64", "electron-as-wallpaper.linux-x64-gnu.node"),
		]);
		expect(nativeCandidates("darwin", "arm64", lib)?.[1]).toBe(
			path.join("repo", "npm", "darwin-arm64", "electron-as-wallpaper.darwin-arm64.node"),
		);
		expect(nativeCandidates("darwin", "x64", lib)?.[0]).toBe("@mbalawi/electron-as-wallpaper-darwin-x64");
	});

	test("has a prebuilt package for each platform package", () => {
		expect(Object.keys(PREBUILT)).toEqual([
			"win32-x64",
			"win32-arm64",
			"linux-x64",
			"darwin-arm64",
			"darwin-x64",
		]);
	});

	test("a system without a prebuilt package gets the not-supported error, listing the ones that have one", () => {
		expect(nativeCandidates("win32", "ia32", "dist")).toBeNull();
		expect(nativeCandidates("linux", "arm64", "dist")).toBeNull();
		expect(nativeCandidates("freebsd", "x64", "dist")).toBeNull();
		const message = unsupportedMessage("linux", "arm64");
		expect(message).toBe(
			"electron-as-wallpaper: linux-arm64 is not supported yet. Prebuilt addons exist for win32-x64, win32-arm64, linux-x64, darwin-arm64, darwin-x64.",
		);
		expect(message.toLowerCase()).not.toContain("windows only");
		expect(message).not.toMatch(/Windows|macOS|Ubuntu|22H2|\b1[0-9]\b/);
	});

	test.skipIf(`${process.platform}-${process.arch}` in PREBUILT)(
		"loading on this system throws that it is not supported yet",
		() => {
			expect(() => loadNative()).toThrow(unsupportedMessage(process.platform, process.arch));
		},
	);

	test("package names match the platform packages in npm/", async () => {
		for (const [key, { pkg, file }] of Object.entries(PREBUILT)) {
			const manifest = await Bun.file(path.join(import.meta.dir, "..", "npm", key, "package.json")).json();
			const root = await Bun.file(path.join(import.meta.dir, "..", "package.json")).json();
			expect(manifest.name).toBe(pkg);
			expect(manifest.main).toBe(file);
			expect(manifest.version).toBe(root.version);
			expect(root.optionalDependencies[pkg]).toBe(root.version);
		}
	});
});

describe("loadFailureMessage", () => {
	test("gives the app hint and the development hint apart", () => {
		const message = loadFailureMessage("win32-x64", [
			"a: Cannot find module",
		]);
		const lines = message.split("\n");
		expect(lines[1]).toStartWith("In an app:");
		expect(lines[1]).toContain("@mbalawi/electron-as-wallpaper-win32-x64");
		expect(lines[1]).toContain("--no-optional");
		expect(lines[1]).toContain("asarUnpack");
		expect(lines[2]).toStartWith("In this repository:");
		expect(lines[2]).toContain("bun run build:native");
		expect(lines[3]).toBe("a: Cannot find module");
	});
});

describe("hwndKey", () => {
	test("reads the full 64-bit handle, not only the low 32 bits", () => {
		const buffer = Buffer.alloc(8);
		buffer.writeBigInt64LE(0x1_0000_0010n);
		expect(hwndKey(buffer)).toBe("4294967312");
	});

	test("matches the addon's signed decimal text", () => {
		const buffer = Buffer.alloc(8);
		buffer.writeBigInt64LE(131844n);
		expect(hwndKey(buffer)).toBe("131844");
		buffer.writeBigInt64LE(-2n);
		expect(hwndKey(buffer)).toBe("-2");
	});

	test("reads a 4-byte X11 window ID unsigned, as the addon does", () => {
		const buffer = Buffer.alloc(4);
		buffer.writeUInt32LE(0xa0_00_02);
		expect(hwndKey(buffer)).toBe("10485762");
		buffer.writeUInt32LE(0xff_ff_ff_fe);
		expect(hwndKey(buffer)).toBe("4294967294");
		expect(() => hwndKey(Buffer.alloc(2))).toThrow("invalid window handle");
	});
});

describe("handleBuffer", () => {
	test("lays out a handle as Electron does on each system", () => {
		expect(handleBuffer("10485762", "linux")).toEqual(
			Buffer.from([
				0x02,
				0x00,
				0xa0,
				0x00,
			]),
		);
		expect(handleBuffer("131844", "win32").length).toBe(8);
		expect(handleBuffer("131844", "darwin").length).toBe(8);
	});

	test("is the inverse of hwndKey", () => {
		for (const [key, platform] of [
			[
				"10485762",
				"linux",
			],
			[
				"4294967294",
				"linux",
			],
			[
				"4294967312",
				"win32",
			],
			[
				"-2",
				"win32",
			],
			[
				"105553116266496",
				"darwin",
			],
		] as const) {
			expect(hwndKey(handleBuffer(key, platform))).toBe(key);
		}
	});
});

describe("waylandMessage", () => {
	test("refuses a native Wayland app on Linux and names the switch", () => {
		expect(waylandMessage("linux", "wayland")).toContain("--ozone-platform=x11");
	});
	test("lets X11, XWayland and other systems through", () => {
		expect(waylandMessage("linux", "x11")).toBeNull();
		expect(waylandMessage("linux", "")).toBeNull();
		expect(waylandMessage("win32", "wayland")).toBeNull();
		expect(waylandMessage("darwin", "")).toBeNull();
	});
});
