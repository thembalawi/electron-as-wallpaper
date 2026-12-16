import { readdirSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

import { buildable, shapeProblems } from "./platforms";

interface Manifest {
	main?: string;
	module?: string;
	types?: string;
	bin?: string | Record<string, string>;
	exports?: unknown;
	files?: string[];
}

const strip = (path: string): string => path.replace(/^\.\//, "");

export function packTargets(manifest: Manifest): string[] {
	const found = new Set<string>();
	const add = (path: string): void => {
		found.add(strip(path));
	};
	const walk = (value: unknown): void => {
		if (typeof value === "string") {
			add(value);
		} else if (typeof value === "object" && value !== null) {
			for (const inner of Object.values(value)) {
				walk(inner);
			}
		}
	};
	walk(manifest.exports);
	if (typeof manifest.bin === "string") {
		add(manifest.bin);
	} else if (manifest.bin !== undefined) {
		for (const path of Object.values(manifest.bin)) {
			add(path);
		}
	}
	for (const field of [
		manifest.main,
		manifest.module,
		manifest.types,
	]) {
		if (field !== undefined) {
			add(field);
		}
	}
	return [
		...found,
	].sort();
}

export function packProblems(manifest: Manifest, entries: readonly string[]): string[] {
	const files = new Set(entries.map((entry) => entry.replace(/^package\//, "")));
	const main = manifest.main === undefined ? undefined : strip(manifest.main);
	return [
		...packTargets(manifest)
			.filter((target) => !files.has(target))
			.map((target) => `missing ${target} (named by package.json exports, bin, main, module or types)`),
		...(manifest.files ?? [])
			.map((entry) => strip(entry).replace(/\/+$/, ""))
			.filter(
				(entry) =>
					![
						...files,
					].some((file) => file === entry || file.startsWith(`${entry}/`) || new Bun.Glob(entry).match(file)),
			)
			.map((entry) => `missing ${entry} (named by package.json files)`),
		...[
			"README.md",
			"LICENSE",
		]
			.filter((file) => !files.has(file))
			.map((file) => `missing ${file}`),
		...[
			...files,
		]
			.filter((file) => file.endsWith(".map"))
			.map((file) => `ships the source map ${file}`),
		...[
			...files,
		]
			.filter((file) => file.endsWith(".node") && file !== main)
			.map((file) => `ships the native file ${file}, which package.json main does not name`),
		...[
			...files,
		]
			.filter((file) => file.startsWith("npm/"))
			.map((file) => `ships the local build folder file ${file}`),
	];
}

/** Run next to the tarball: GNU tar reads a drive letter as a remote host. */
async function tar(tarball: string, flags: string, members: readonly string[] = []): Promise<string> {
	const proc = Bun.spawn(
		[
			"tar",
			flags,
			basename(tarball),
			...members,
		],
		{
			cwd: dirname(tarball),
			stdout: "pipe",
			stderr: "inherit",
		},
	);
	const [out, code] = await Promise.all([
		new Response(proc.stdout).text(),
		proc.exited,
	]);
	if (code !== 0) {
		throw new Error(`tar ${flags} ${tarball} exited with code ${code}`);
	}
	return out;
}

function tarballsOf(arg: string): string[] {
	const path = resolve(arg);
	if (!statSync(path).isDirectory()) {
		return [
			path,
		];
	}
	return readdirSync(path)
		.filter((file) => file.endsWith(".tgz"))
		.sort()
		.map((file) => join(path, file));
}

if (import.meta.main) {
	const args = process.argv.slice(2);
	if (args.length === 0) {
		process.stderr.write("usage: bun scripts/check-pack.ts <package.tgz | folder>...\n");
		process.exit(2);
	}
	const tarballs = args.flatMap(tarballsOf);
	if (tarballs.length === 0) {
		process.stderr.write(`check-pack: no .tgz in ${args.join(", ")}\n`);
		process.exit(1);
	}
	let failed = false;
	for (const tarball of tarballs) {
		const entries = (await tar(tarball, "-tzf"))
			.split(/\r?\n/)
			.map((line) => line.trim())
			.filter((line) => line !== "");
		const manifest = JSON.parse(
			await tar(tarball, "-xzOf", [
				"package/package.json",
			]),
		) as Manifest;
		const problems = packProblems(manifest, entries);
		for (const problem of problems) {
			process.stderr.write(
				`${process.env.GITHUB_ACTIONS === "true" ? "::error::" : ""}${basename(tarball)}: ${problem}\n`,
			);
		}
		if (problems.length > 0) {
			failed = true;
		} else {
			console.log(
				`${basename(tarball)}: ${packTargets(manifest).length} targets and every files entry present, README.md and LICENSE, no source map, no stray native file`,
			);
		}
	}
	const own = buildable(process.platform, process.arch).map((p) => p.key);
	for (const [key, problems] of await shapeProblems(join(import.meta.dir, ".."))) {
		for (const problem of problems) {
			process.stderr.write(`${process.env.GITHUB_ACTIONS === "true" ? "::error::" : ""}npm/${key}: ${problem}\n`);
		}
		if (problems.length > 0) {
			failed = true;
		} else {
			console.log(`npm/${key}: shape ok${own.includes(key) ? "" : " (built on its own system; shape only here)"}`);
		}
	}
	if (failed) {
		process.exit(1);
	}
}
