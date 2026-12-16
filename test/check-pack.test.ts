import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { packProblems, packTargets } from "../scripts/check-pack";

const read = (...parts: string[]) =>
	JSON.parse(readFileSync(join(import.meta.dir, "..", ...parts, "package.json"), "utf8")) as {
		main?: string;
		types?: string;
		exports?: unknown;
		files?: string[];
	};
const pkg = read();
const x64 = read("npm", "win32-x64");
const arm64 = read("npm", "win32-arm64");
const linux = read("npm", "linux-x64");
const macArm = read("npm", "darwin-arm64");
const macX64 = read("npm", "darwin-x64");
const complete = (manifest: typeof pkg) => [
	...packTargets(manifest).map((path) => `package/${path}`),
	...(manifest.files ?? [])
		.filter((entry) => entry === "skills")
		.map(() => "package/skills/electron-as-wallpaper/SKILL.md"),
	"package/README.md",
	"package/LICENSE",
];

describe("check-pack", () => {
	test("names every exports condition, main and types of the main package", () => {
		expect(packTargets(pkg)).toEqual([
			"dist/main.cjs",
			"dist/main.d.cts",
			"dist/main.d.ts",
			"dist/main.js",
			"dist/reference.json",
			"package.json",
		]);
	});

	test("a main tarball without dist/reference.json fails", () => {
		expect(
			packProblems(
				pkg,
				complete(pkg).filter((entry) => entry !== "package/dist/reference.json"),
			),
		).toEqual([
			"missing dist/reference.json (named by package.json exports, bin, main, module or types)",
		]);
	});

	test("a main tarball without the skills folder fails", () => {
		expect(pkg.files).toContain("skills");
		expect(
			packProblems(
				pkg,
				complete(pkg).filter((entry) => !entry.startsWith("package/skills/")),
			),
		).toEqual([
			"missing skills (named by package.json files)",
		]);
	});

	test("names the addon of each platform package through its main", () => {
		expect(packTargets(x64)).toEqual([
			"electron-as-wallpaper.win32-x64-msvc.node",
		]);
		expect(packTargets(arm64)).toEqual([
			"electron-as-wallpaper.win32-arm64-msvc.node",
		]);
		expect(packProblems(x64, complete(x64))).toEqual([]);
		expect(packProblems(arm64, complete(arm64))).toEqual([]);
		expect(packTargets(linux)).toEqual([
			"electron-as-wallpaper.linux-x64-gnu.node",
		]);
		expect(packTargets(macArm)).toEqual([
			"electron-as-wallpaper.darwin-arm64.node",
		]);
		expect(packTargets(macX64)).toEqual([
			"electron-as-wallpaper.darwin-x64.node",
		]);
		for (const manifest of [
			linux,
			macArm,
			macX64,
		]) {
			expect(packProblems(manifest, complete(manifest))).toEqual([]);
		}
	});

	test("a tarball without a declared file fails; a complete one passes", () => {
		expect(packProblems(pkg, complete(pkg))).toEqual([]);
		expect(
			packProblems(
				pkg,
				complete(pkg).filter((entry) => entry !== "package/dist/main.d.cts"),
			),
		).toEqual([
			"missing dist/main.d.cts (named by package.json exports, bin, main, module or types)",
		]);
	});

	test("a tarball without README.md or LICENSE fails", () => {
		expect(
			packProblems(
				pkg,
				complete(pkg).filter((entry) => entry !== "package/LICENSE" && entry !== "package/README.md"),
			),
		).toEqual([
			"missing README.md",
			"missing LICENSE",
		]);
	});

	test("the main package ships no native file and no local build folder", () => {
		expect(
			packProblems(pkg, [
				...complete(pkg),
				"package/npm/win32-x64/electron-as-wallpaper.win32-x64-msvc.node",
				"package/dist/addon.node",
			]),
		).toEqual([
			"ships the native file npm/win32-x64/electron-as-wallpaper.win32-x64-msvc.node, which package.json main does not name",
			"ships the native file dist/addon.node, which package.json main does not name",
			"ships the local build folder file npm/win32-x64/electron-as-wallpaper.win32-x64-msvc.node",
		]);
	});

	test("a platform package ships no second native file", () => {
		expect(
			packProblems(x64, [
				...complete(x64),
				"package/electron-as-wallpaper.win32-arm64-msvc.node",
			]),
		).toEqual([
			"ships the native file electron-as-wallpaper.win32-arm64-msvc.node, which package.json main does not name",
		]);
	});

	test("a source map in the tarball fails", () => {
		expect(
			packProblems(pkg, [
				...complete(pkg),
				"package/dist/main.js.map",
			]),
		).toEqual([
			"ships the source map dist/main.js.map",
		]);
	});

	test("a string bin and a module field count too", () => {
		expect(
			packTargets({
				bin: "./bin/x.js",
				module: "./m.js",
				exports: {
					".": {
						import: {
							types: "./a.d.ts",
							default: "./a.js",
						},
					},
				},
			}),
		).toEqual([
			"a.d.ts",
			"a.js",
			"bin/x.js",
			"m.js",
		]);
	});
});
