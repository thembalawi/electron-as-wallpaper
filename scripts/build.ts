import { readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { $ } from "bun";

interface Target {
	types: string;
	default: string;
}

interface PackageJson {
	exports: Record<
		string,
		| string
		| {
				import: Target;
				require: Target;
		  }
	>;
}

function nameOf(output: string, extension: ".js" | ".cjs"): string {
	const match = /^\.\/dist\/(.+)(\.c?js)$/.exec(output);
	if (match?.[1] === undefined || match[2] !== extension) {
		throw new Error(`package.json: ${output} is not a ./dist/<name>${extension} output`);
	}
	return match[1];
}

const pkg = (await Bun.file("package.json").json()) as PackageJson;
const codeExports = Object.values(pkg.exports).filter((entry) => typeof entry !== "string");
const names = codeExports.map((entry) => {
	const name = nameOf(entry.import.default, ".js");
	if (nameOf(entry.require.default, ".cjs") !== name) {
		throw new Error(`package.json: ${entry.import.default} and ${entry.require.default} name different entries`);
	}
	return name;
});
const entrypoints = names.map((name) => `lib/${name}.ts`);

rmSync("dist", {
	recursive: true,
	force: true,
});

const shared = {
	entrypoints,
	root: "lib",
	outdir: "dist",
	target: "node",
	external: [
		"electron",
	],
	minify: false,
	sourcemap: "none",
} satisfies Partial<Bun.BuildConfig>;

const builds = [
	await Bun.build({
		...shared,
		format: "esm",
	}),
	// Bun writes the build machine's own path for `import.meta.url` into a CommonJS bundle, so that build reads
	// it from __filename: the loader finds the addon relative to the installed file.
	await Bun.build({
		...shared,
		format: "cjs",
		naming: "[dir]/[name].cjs",
		define: {
			"import.meta.url": "__moduleUrl",
		},
		banner: 'const __moduleUrl = require("node:url").pathToFileURL(__filename).href;',
	}),
];
for (const result of builds) {
	if (!result.success) {
		for (const log of result.logs) {
			console.error(log);
		}
		process.exit(1);
	}
}

const tsconfig = "dist/tsconfig.entries.json";
await Bun.write(
	tsconfig,
	JSON.stringify({
		extends: "../tsconfig.build.json",
		include: entrypoints.map((entry) => `../${entry}`),
	}),
);
try {
	await $`bunx --bun tsc -p ${tsconfig}`;
} finally {
	rmSync(tsconfig, {
		force: true,
	});
}

// tsc writes extensionless relative imports, which Node's ESM resolution rejects: give each import its
// format's extension.
const relative = /(from\s+|import\s*\(\s*)(["'])(\.{1,2}\/[^"']+)\2/g;
const reached = new Set<string>();
const queue = names.map((name) => `${name}.d.ts`);
for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
	if (reached.has(file)) {
		continue;
	}
	reached.add(file);
	const text = await Bun.file(path.join("dist", file)).text();
	for (const match of text.matchAll(relative)) {
		queue.push(`${path.posix.join(path.posix.dirname(file), match[3] ?? "")}.d.ts`);
	}
}
for (const file of readdirSync("dist", {
	recursive: true,
	encoding: "utf8",
})) {
	const posix = file.replaceAll("\\", "/");
	if (posix.endsWith(".d.ts") && !reached.has(posix)) {
		rmSync(path.join("dist", file));
	}
}
for (const file of reached) {
	const text = await Bun.file(path.join("dist", file)).text();
	await Bun.write(path.join("dist", file), text.replaceAll(relative, "$1$2$3.js$2"));
	await Bun.write(path.join("dist", file.replace(/\.d\.ts$/, ".d.cts")), text.replaceAll(relative, "$1$2$3.cjs$2"));
}

for (const entry of codeExports) {
	for (const file of [
		entry.import.default,
		entry.import.types,
		entry.require.default,
		entry.require.types,
	]) {
		if (!(await Bun.file(file).exists())) {
			console.error(`build: ${file} (package.json exports) was not produced`);
			process.exit(1);
		}
	}
}

console.log("built dist/");
