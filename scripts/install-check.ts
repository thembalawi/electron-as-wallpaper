import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { buildable, PLATFORMS, tarballName } from "./platforms";

const root = path.join(import.meta.dir, "..");
const pack = path.join(root, "target", "pack");
const dir = path.join(root, "target", "install-check");
const version = (await Bun.file(path.join(root, "package.json")).json()).version as string;

const tarball = (name: string) => path.join(pack, name).replaceAll("\\", "/");
const main = tarball(`electron-as-wallpaper-${version}.tgz`);
const builtHere = buildable(process.platform, process.arch);
const ownKey = `${process.platform}-${process.arch}`;
const own = builtHere.find((p) => p.key === ownKey);
if (!own) {
	console.error(`install-check: no platform package loads on ${ownKey}`);
	process.exit(1);
}
for (const file of [
	main,
	...builtHere.map((p) => tarball(tarballName(p.pkg, version))),
]) {
	if (!existsSync(file)) {
		console.error(`install-check: missing ${file}; run bun run pack:all`);
		process.exit(1);
	}
}

function fail(message: string): never {
	console.error(`install-check: FAILED: ${message}`);
	process.exit(1);
}

rmSync(dir, {
	recursive: true,
	force: true,
});
mkdirSync(dir, {
	recursive: true,
});
const stub = path.join(dir, "electron-stub");
mkdirSync(stub, {
	recursive: true,
});
writeFileSync(
	path.join(stub, "package.json"),
	'{"name":"electron","version":"45.0.0","main":"index.js","types":"index.d.ts"}',
);
writeFileSync(path.join(stub, "index.js"), "exports.BrowserWindow = class {};\nexports.app = {};\n");
writeFileSync(
	path.join(stub, "index.d.ts"),
	"export declare class BrowserWindow {}\nexport declare const app: { commandLine: { getSwitchValue(name: string): string } };\n",
);
const overrides: Record<string, string> = {};
for (const p of PLATFORMS) {
	if (builtHere.includes(p)) {
		overrides[p.pkg] = `file:${tarball(tarballName(p.pkg, version))}`;
	} else {
		const standIn = path.join(dir, "stand-in", p.key);
		mkdirSync(standIn, {
			recursive: true,
		});
		writeFileSync(
			path.join(standIn, "package.json"),
			await Bun.file(path.join(root, "npm", p.key, "package.json")).text(),
		);
		overrides[p.pkg] = `file:./stand-in/${p.key}`;
	}
}
writeFileSync(
	path.join(dir, "package.json"),
	JSON.stringify(
		{
			name: "install-check",
			private: true,
			dependencies: {
				"electron-as-wallpaper": `file:${main}`,
				electron: "file:./electron-stub",
			},
			overrides,
		},
		null,
		2,
	),
);

const separator = process.platform === "win32" ? ";" : ":";
const noRust = (process.env.PATH ?? process.env.Path ?? "")
	.split(separator)
	.filter((entry) => !/[\\/]\.cargo[\\/]|[\\/]rustup[\\/]/i.test(entry))
	.join(separator);
const env = {
	...process.env,
	PATH: noRust,
	Path: noRust,
	CARGO: "",
	RUSTUP_TOOLCHAIN: "",
};
const cargo = Bun.which("cargo", {
	PATH: noRust,
});
console.log(`cargo on PATH for the install: ${cargo ?? "none"}`);
if (cargo) {
	fail("cargo is still reachable");
}

const install = Bun.spawnSync(
	[
		process.execPath,
		"install",
		"--no-cache",
	],
	{
		cwd: dir,
		env,
		stdout: "pipe",
		stderr: "pipe",
	},
);
console.log(install.stdout.toString() + install.stderr.toString());
if (install.exitCode !== 0) {
	fail(`bun install exited ${install.exitCode}`);
}

const installed = (name: string) => existsSync(path.join(dir, "node_modules", ...name.split("/"), "package.json"));
if (!installed("electron-as-wallpaper")) {
	fail("electron-as-wallpaper is not installed");
}
if (!installed(own.pkg)) {
	fail(`${own.pkg} is not installed`);
}
for (const p of PLATFORMS) {
	const how = builtHere.includes(p) ? "tarball" : "stand-in";
	console.log(`${p.pkg} (${how}): ${installed(p.pkg) ? "installed" : "skipped (other os or cpu)"}`);
}
if (existsSync(path.join(dir, "node_modules", "electron-as-wallpaper", "npm"))) {
	fail("the main package carries a local build folder");
}

for (const p of builtHere) {
	const file = path.join(dir, "node_modules", ...p.pkg.split("/"), p.file);
	if (!existsSync(file)) {
		fail(`missing ${file}`);
	}
	const text = Buffer.from(await Bun.file(file).arrayBuffer()).toString("latin1");
	if (p.os === "win32") {
		const imports = [
			...new Set(text.match(/(?:vcruntime|msvcp)[0-9_]*\.dll/gi) ?? []),
		];
		const crt = [
			...new Set(text.match(/api-ms-win-crt-[a-z0-9-]+\.dll/gi) ?? []),
		];
		console.log(
			`${p.key} addon runtime imports: ${imports.length ? imports.join(", ") : "none"}; ucrt: ${crt.length ? crt.join(", ") : "none"}`,
		);
		if (imports.length > 0) {
			fail(`${p.key} addon imports ${imports.join(", ")}`);
		}
	} else if (p.os === "linux") {
		const versions = [
			...new Set(text.match(/GLIBC_[0-9]+(?:\.[0-9]+)+/g) ?? []),
		].map((v) => v.slice("GLIBC_".length).split(".").map(Number));
		versions.sort((a, b) => {
			for (let i = 0; i < Math.max(a.length, b.length); i++) {
				const d = (a[i] ?? 0) - (b[i] ?? 0);
				if (d !== 0) {
					return d;
				}
			}
			return 0;
		});
		console.log(`${p.key} addon needs glibc ${versions.at(-1)?.join(".") ?? "(no versioned symbol)"} or newer`);
	}
}

const probe = `
const lib = require("electron-as-wallpaper");
const resolved = require.resolve("${own.pkg}", { paths: [require.resolve("electron-as-wallpaper")] });
console.log("addon package:", resolved);
console.log("capabilities():", JSON.stringify(lib.capabilities()));
console.log("monitors():", lib.monitors().length);
const reference = require("electron-as-wallpaper/reference.json");
if (reference.version !== require("electron-as-wallpaper/package.json").version || reference.functions.length === 0) {
	throw new Error("reference.json does not describe this version");
}
console.log("reference.json:", reference.functions.length, "functions,", reference.samples.length, "samples");
`;
const esmProbe = `
import { capabilities } from "electron-as-wallpaper";
console.log("esm capabilities():", JSON.stringify(capabilities()));
`;
writeFileSync(path.join(dir, "probe.cjs"), probe);
writeFileSync(path.join(dir, "probe.mjs"), esmProbe);
for (const file of [
	"probe.cjs",
	"probe.mjs",
]) {
	const run = Bun.spawnSync(
		[
			process.execPath,
			file,
		],
		{
			cwd: dir,
			env,
			stdout: "pipe",
			stderr: "pipe",
		},
	);
	console.log(run.stdout.toString() + run.stderr.toString());
	if (run.exitCode !== 0) {
		fail(`${file} exited ${run.exitCode}`);
	}
}

// A type that failed to resolve would be `any`, so the @ts-expect-error lines would fail.
const typeProbe = `
import { capabilities, type Capabilities, type Placement } from "electron-as-wallpaper";
const caps: Capabilities = capabilities();
export const supported: boolean = caps.supported;
// @ts-expect-error supported is a boolean
export const wrong: number = caps.supported;
// @ts-expect-error not a placement
export const placement: Placement = "everywhere";
`;
writeFileSync(path.join(dir, "types-esm.mts"), typeProbe);
writeFileSync(path.join(dir, "types-cjs.cts"), typeProbe);
writeFileSync(
	path.join(dir, "tsconfig.json"),
	JSON.stringify({
		compilerOptions: {
			module: "nodenext",
			moduleResolution: "nodenext",
			target: "es2022",
			strict: true,
			noEmit: true,
			skipLibCheck: false,
			types: [
				"node",
			],
			typeRoots: [
				path.join(root, "node_modules", "@types").replaceAll("\\", "/"),
			],
		},
		files: [
			"types-esm.mts",
			"types-cjs.cts",
		],
	}),
);
const tsc = Bun.spawnSync(
	[
		process.execPath,
		path.join(root, "node_modules", "typescript", "bin", "tsc"),
		"-p",
		"tsconfig.json",
	],
	{
		cwd: dir,
		env,
		stdout: "pipe",
		stderr: "pipe",
	},
);
if (tsc.exitCode !== 0) {
	console.log(tsc.stdout.toString() + tsc.stderr.toString());
	fail("the declarations do not typecheck under Node resolution (ESM and CommonJS)");
}
console.log("declarations: typecheck under Node resolution, ESM and CommonJS");
console.log(`install-check: passed in ${dir}`);
