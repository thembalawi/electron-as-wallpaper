import { describe, expect, test } from "bun:test";
import path from "node:path";

import { PREBUILT } from "../lib/native";
import { buildable, manifestProblems, PLATFORMS, shapeProblems, tarballName } from "../scripts/platforms";

const root = path.join(import.meta.dir, "..");
const rootManifest = await Bun.file(path.join(root, "package.json")).json();
const manifestOf = async (key: string) => await Bun.file(path.join(root, "npm", key, "package.json")).json();

describe("platforms", () => {
	test("lists every prebuilt package with its target, os, cpu and libc", () => {
		expect(
			PLATFORMS.map((p) => [
				p.key,
				p.target,
				p.os,
				p.cpu,
				p.libc ?? null,
			]),
		).toEqual([
			[
				"win32-x64",
				"x86_64-pc-windows-msvc",
				"win32",
				"x64",
				null,
			],
			[
				"win32-arm64",
				"aarch64-pc-windows-msvc",
				"win32",
				"arm64",
				null,
			],
			[
				"linux-x64",
				"x86_64-unknown-linux-gnu",
				"linux",
				"x64",
				"glibc",
			],
			[
				"darwin-arm64",
				"aarch64-apple-darwin",
				"darwin",
				"arm64",
				null,
			],
			[
				"darwin-x64",
				"x86_64-apple-darwin",
				"darwin",
				"x64",
				null,
			],
		]);
		expect(PLATFORMS.map((p) => p.key)).toEqual(Object.keys(PREBUILT));
	});

	test("each host builds only what it can link", () => {
		const keys = (platform: string, arch: string) => buildable(platform, arch).map((p) => p.key);
		expect(keys("win32", "x64")).toEqual([
			"win32-x64",
			"win32-arm64",
		]);
		expect(keys("win32", "arm64")).toEqual([
			"win32-x64",
			"win32-arm64",
		]);
		expect(keys("linux", "x64")).toEqual([
			"linux-x64",
		]);
		expect(keys("linux", "arm64")).toEqual([]);
		expect(keys("darwin", "arm64")).toEqual([
			"darwin-arm64",
			"darwin-x64",
		]);
	});

	test("names tarballs as bun pm pack does", () => {
		expect(tarballName("@mbalawi/electron-as-wallpaper-linux-x64", "3.0.0")).toBe(
			"mbalawi-electron-as-wallpaper-linux-x64-3.0.0.tgz",
		);
		expect(tarballName("electron-as-wallpaper", "3.0.0")).toBe("electron-as-wallpaper-3.0.0.tgz");
	});

	test("every platform package in npm/ has the right shape", async () => {
		for (const [key, problems] of await shapeProblems(root)) {
			expect({
				key,
				problems,
			}).toEqual({
				key,
				problems: [],
			});
		}
	});

	test("the linux package is for glibc; the others name no libc", async () => {
		expect((await manifestOf("linux-x64")).libc).toEqual([
			"glibc",
		]);
		for (const key of [
			"win32-x64",
			"win32-arm64",
			"darwin-arm64",
			"darwin-x64",
		]) {
			expect((await manifestOf(key)).libc).toBeUndefined();
		}
	});

	test("a wrong manifest is reported field by field", async () => {
		const linux = PLATFORMS.find((p) => p.key === "linux-x64");
		if (!linux) {
			throw new Error("linux-x64 missing");
		}
		const manifest = await manifestOf("linux-x64");
		expect(
			manifestProblems(
				linux,
				{
					...manifest,
					libc: undefined,
					cpu: [
						"arm64",
					],
					description: "Linux only",
					homepage: "https://example.com",
				},
				{
					...rootManifest,
					optionalDependencies: {},
					napi: {
						targets: [],
					},
				},
			),
		).toEqual([
			'description is "Linux only", expected "Prebuilt native addon of electron-as-wallpaper, the linux-x64 build"',
			'homepage is "https://example.com", expected "https://mbalawi.com/electron-as-wallpaper"',
			'cpu is ["arm64"], expected ["x64"]',
			'libc is undefined, expected ["glibc"]',
			"the main package's optionalDependencies do not pin @mbalawi/electron-as-wallpaper-linux-x64 to 3.0.0",
			"the main package's napi.targets lack x86_64-unknown-linux-gnu",
		]);
	});
});
