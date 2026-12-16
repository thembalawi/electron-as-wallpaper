import { existsSync } from "node:fs";
import path from "node:path";

import { PREBUILT } from "../lib/native";

export interface Platform {
	key: string;
	pkg: string;
	file: string;
	target: string;
	os: string;
	cpu: string;
	libc?: string;
	host: {
		platform: string;
		arch: string | null;
	};
}

function platform(key: string, target: string, host: Platform["host"], libc?: string): Platform {
	const prebuilt = PREBUILT[key];
	if (!prebuilt) {
		throw new Error(`platforms: ${key} is not in PREBUILT (lib/native.ts)`);
	}
	const [os = "", cpu = ""] = key.split("-");
	return {
		key,
		...prebuilt,
		target,
		os,
		cpu,
		...(libc === undefined
			? {}
			: {
					libc,
				}),
		host,
	};
}

export const PLATFORMS: readonly Platform[] = [
	platform("win32-x64", "x86_64-pc-windows-msvc", {
		platform: "win32",
		arch: null,
	}),
	platform("win32-arm64", "aarch64-pc-windows-msvc", {
		platform: "win32",
		arch: null,
	}),
	platform(
		"linux-x64",
		"x86_64-unknown-linux-gnu",
		{
			platform: "linux",
			arch: "x64",
		},
		"glibc",
	),
	platform("darwin-arm64", "aarch64-apple-darwin", {
		platform: "darwin",
		arch: null,
	}),
	platform("darwin-x64", "x86_64-apple-darwin", {
		platform: "darwin",
		arch: null,
	}),
];

export function buildable(hostPlatform: string, hostArch: string): Platform[] {
	return PLATFORMS.filter(
		(p) => p.host.platform === hostPlatform && (p.host.arch === null || p.host.arch === hostArch),
	);
}

export function tarballName(pkg: string, version: string): string {
	return `${pkg.replace(/^@/, "").replace("/", "-")}-${version}.tgz`;
}

interface PlatformManifest {
	name?: unknown;
	version?: unknown;
	description?: unknown;
	author?: unknown;
	license?: unknown;
	homepage?: unknown;
	repository?: {
		directory?: unknown;
	};
	os?: unknown;
	cpu?: unknown;
	libc?: unknown;
	main?: unknown;
	files?: unknown;
	publishConfig?: {
		access?: unknown;
	};
}

interface RootManifest {
	version: string;
	author: string;
	license: string;
	homepage: string;
	optionalDependencies?: Record<string, string>;
	napi?: {
		targets?: string[];
	};
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

export function manifestProblems(p: Platform, manifest: PlatformManifest, root: RootManifest): string[] {
	const problems: string[] = [];
	const expect = (field: string, actual: unknown, wanted: unknown) => {
		if (!same(actual, wanted)) {
			problems.push(`${field} is ${JSON.stringify(actual)}, expected ${JSON.stringify(wanted)}`);
		}
	};
	expect("name", manifest.name, p.pkg);
	expect("version", manifest.version, root.version);
	expect("description", manifest.description, `Prebuilt native addon of electron-as-wallpaper, the ${p.key} build`);
	expect("author", manifest.author, root.author);
	expect("license", manifest.license, root.license);
	expect("homepage", manifest.homepage, root.homepage);
	expect("repository.directory", manifest.repository?.directory, `npm/${p.key}`);
	expect("os", manifest.os, [
		p.os,
	]);
	expect("cpu", manifest.cpu, [
		p.cpu,
	]);
	expect(
		"libc",
		manifest.libc,
		p.libc === undefined
			? undefined
			: [
					p.libc,
				],
	);
	expect("main", manifest.main, p.file);
	expect("files", manifest.files, [
		p.file,
	]);
	expect("publishConfig.access", manifest.publishConfig?.access, "public");
	if (root.optionalDependencies?.[p.pkg] !== root.version) {
		problems.push(`the main package's optionalDependencies do not pin ${p.pkg} to ${root.version}`);
	}
	if (!root.napi?.targets?.includes(p.target)) {
		problems.push(`the main package's napi.targets lack ${p.target}`);
	}
	return problems;
}

export async function shapeProblems(root: string): Promise<Map<string, string[]>> {
	const main = (await Bun.file(path.join(root, "package.json")).json()) as RootManifest;
	const found = new Map<string, string[]>();
	for (const p of PLATFORMS) {
		const dir = path.join(root, "npm", p.key);
		const problems: string[] = [];
		if (!existsSync(path.join(dir, "package.json"))) {
			problems.push(`npm/${p.key}/package.json is missing`);
		} else {
			problems.push(...manifestProblems(p, await Bun.file(path.join(dir, "package.json")).json(), main));
		}
		if (!existsSync(path.join(dir, "README.md"))) {
			problems.push(`npm/${p.key}/README.md is missing`);
		}
		found.set(p.key, problems);
	}
	return found;
}
