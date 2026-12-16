import path from "node:path";

import { buildable, PLATFORMS } from "./platforms";

const root = path.join(import.meta.dir, "..");
const own = buildable(process.platform, process.arch);
const asked = process.argv.slice(2);
for (const key of asked) {
	if (!PLATFORMS.some((p) => p.key === key)) {
		console.error(
			`build-native: unknown package ${key}; known: ${PLATFORMS.map((p) => p.key).join(", ")}`,
		);
		process.exit(2);
	}
	if (!own.some((p) => p.key === key)) {
		console.error(`build-native: ${key} is not built on ${process.platform}-${process.arch}`);
		process.exit(2);
	}
}
const targets = asked.length > 0 ? own.filter((p) => asked.includes(p.key)) : own;
if (targets.length === 0) {
	console.error(
		`build-native: no platform package is built on ${process.platform}-${process.arch}`,
	);
	process.exit(1);
}

for (const p of targets) {
	console.log(`== ${p.key} (${p.target})`);
	const proc = Bun.spawnSync(
		[
			"bunx",
			"--bun",
			"napi",
			"build",
			"--platform",
			"--release",
			"--target",
			p.target,
			"--output-dir",
			path.join("npm", p.key),
			"--binary-only",
		],
		{ cwd: root, stdout: "inherit", stderr: "inherit" },
	);
	if (proc.exitCode !== 0) {
		console.error(`build-native: ${p.key} failed (exit ${proc.exitCode})`);
		process.exit(1);
	}
	if (!(await Bun.file(path.join(root, "npm", p.key, p.file)).exists())) {
		console.error(`build-native: ${p.key} built, but npm/${p.key}/${p.file} is missing`);
		process.exit(1);
	}
}
