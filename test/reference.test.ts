import { describe, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { apiOf, minimumOf, referenceOf, undocumented } from "../scripts/reference";
import { systemNamesIn } from "./system-names";

const root = join(import.meta.dir, "..");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
	version: string;
	peerDependencies: Record<string, string>;
};
const main = readFileSync(join(root, "lib", "main.ts"), "utf8");
const reference = referenceOf();

describe("reference", () => {
	test("every exported function, constant, type, field and event has a doc comment", () => {
		expect(undocumented(reference)).toEqual([]);
	});

	test("no description names a system, a desktop shell or a version of one", () => {
		expect(systemNamesIn(reference)).toEqual([]);
	});

	test("the system-name check finds a name in a description, a sample comment and a nested field", () => {
		for (const name of [
			"Windows",
			"on windows 11",
			"macOS",
			"X11",
			"Wayland",
			"Explorer took it",
			"24H2",
			"the Win+D key",
			"\\\\.\\DISPLAY1",
			"GNOME and KDE",
		]) {
			expect(
				systemNamesIn({
					doc: name,
				}),
			).toHaveLength(1);
		}
		expect(
			systemNamesIn({
				types: [
					{
						name: "T",
						fields: [
							{
								name: "f",
								doc: "Only on Linux.",
							},
						],
					},
				],
			}),
		).toEqual([
			".types[T].fields[f].doc: Only on Linux.",
		]);
		expect(
			systemNamesIn({
				samples: [
					{
						id: "s",
						code: "const x = 1; // runs on Windows\n",
					},
				],
			}),
		).toHaveLength(1);
		expect(
			systemNamesIn({
				samples: [
					{
						id: "s",
						code: "const windows = 1; // the attached windows\n",
					},
				],
			}),
		).toEqual([]);
		for (const clean of [
			"the attached windows on this monitor",
			"a BrowserWindow",
			"the desktop shell",
			"where `capabilities().mode` is `raised`",
		]) {
			expect(
				systemNamesIn({
					doc: clean,
				}),
			).toEqual([]);
		}
		expect(
			systemNamesIn({
				name: "Windows",
				signature: "x(): Windows",
				type: "Windows",
			}),
		).toEqual([]);
	});

	test("names every exported function of lib/main.ts and every event it emits", () => {
		const functions = [
			...main.matchAll(/^export function (\w+)/gm),
		].map((match) => match[1] ?? "");
		expect(reference.functions.map((fn) => fn.name)).toEqual(functions);
		const emitted = new Set(
			[
				...main.matchAll(/\bemit\("([\w-]+)"/g),
			].map((match) => match[1] ?? ""),
		);
		expect(emitted.size).toBeGreaterThan(0);
		for (const name of emitted) {
			expect(reference.events.map((event) => event.name)).toContain(name);
		}
		expect(reference.constants.map((constant) => constant.name)).toEqual([
			"wallpaper",
		]);
	});

	test("carries the version, the Electron minimum and the capabilities fields", () => {
		expect(reference.name).toBe("electron-as-wallpaper");
		expect(reference.version).toBe(pkg.version);
		expect(reference.requirements).toEqual([
			{
				name: "electron",
				minimum: minimumOf(pkg.peerDependencies.electron ?? ""),
				declared: pkg.peerDependencies.electron ?? "",
				file: "package.json",
			},
		]);
		expect(reference.capabilities.map((field) => field.name)).toContain("supported");
		expect(reference.capabilities).toEqual(reference.types.find((type) => type.name === "Capabilities")?.fields ?? []);
	});

	test("prints types as written, with their fields, defaults and literal values", () => {
		const attach = reference.functions.find((fn) => fn.name === "attach");
		expect(attach?.signature).toBe("attach(window: BrowserWindow, options?: AttachOptions): AttachResult");
		const options = reference.types.find((type) => type.name === "AttachOptions");
		expect(options?.fields.find((field) => field.name === "placement")).toMatchObject({
			type: "Placement",
			optional: true,
			default: '"keep"',
		});
		expect(reference.types.find((type) => type.name === "Level")?.values).toEqual([
			"normal",
			"pinned",
			"desktop",
		]);
		const lost = reference.events.find((event) => event.name === "lost");
		expect(lost?.payload).toBe("{ window: BrowserWindow | null; cause: Cause; }");
		expect(lost?.fields.map((field) => field.name)).toEqual([
			"window",
			"cause",
		]);
	});

	test("an undocumented function, field or event is named", () => {
		const dir = mkdtempSync(join(tmpdir(), "reference-"));
		const entry = join(dir, "entry.ts");
		writeFileSync(
			entry,
			[
				"export function bare(): void {}",
				"/** Documented. */",
				"export interface Thing {",
				"\t/** Documented. */",
				"\tsaid: number;",
				"\tunsaid: string;",
				"}",
				"/** Events. */",
				"export interface WallpaperEvents {",
				"\tquiet: [event: { value: number }];",
				"}",
				"",
			].join("\n"),
		);
		expect(undocumented(apiOf(entry))).toEqual([
			"function bare has no doc comment",
			"type Thing: field unsaid has no doc comment",
			"type WallpaperEvents: field quiet has no doc comment",
			"event quiet has no doc comment",
			"event quiet: field value has no doc comment",
		]);
	});

	test("embeds every .ts file of examples/docs by id, with its title line removed", () => {
		const dir = join(root, "examples", "docs");
		const files = readdirSync(dir)
			.filter((file) => file.endsWith(".ts"))
			.sort();
		expect(reference.samples.map((sample) => sample.file)).toEqual(files.map((file) => `examples/docs/${file}`));
		for (const sample of reference.samples) {
			const text = readFileSync(join(root, sample.file), "utf8");
			expect(text.startsWith(`// ${sample.title}\n\n`)).toBe(true);
			expect(`// ${sample.title}\n\n${sample.code}`).toBe(text);
		}
		expect(reference.samples.map((sample) => sample.id)).toEqual([
			"first-wallpaper",
			"hide-icons",
			"one-per-monitor",
			"pause-when-hidden",
			"recreate-after-lost",
			"transparent-window",
		]);
	});

	test("scripts/reference.ts writes it", async () => {
		const out = join(mkdtempSync(join(tmpdir(), "reference-")), "reference.json");
		const proc = Bun.spawn(
			[
				process.execPath,
				join(root, "scripts", "reference.ts"),
				out,
			],
			{
				stdout: "pipe",
				stderr: "pipe",
			},
		);
		const [, stderr, exitCode] = await Promise.all([
			new Response(proc.stdout).text(),
			new Response(proc.stderr).text(),
			proc.exited,
		]);
		expect(stderr).toBe("");
		expect(exitCode).toBe(0);
		const written = JSON.parse(readFileSync(out, "utf8"));
		expect(written).toEqual(JSON.parse(JSON.stringify(reference)));
		expect(systemNamesIn(written)).toEqual([]);
	});
});
