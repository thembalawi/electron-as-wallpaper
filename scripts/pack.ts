import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";

import { buildable, PLATFORMS } from "./platforms";

const root = path.join(import.meta.dir, "..");
const out = path.join(root, "target", "pack");
rmSync(out, {
	recursive: true,
	force: true,
});
mkdirSync(out, {
	recursive: true,
});

const own = buildable(process.platform, process.arch);
const packages = [
	root,
	...own.map((p) => path.join(root, "npm", p.key)),
];
const others = PLATFORMS.filter((p) => !own.includes(p)).map((p) => p.key);
console.log(
	`pack: platform packages built on ${process.platform}-${process.arch}: ${own.map((p) => p.key).join(", ") || "none"}; shape only: ${others.join(", ") || "none"}`,
);

for (const dir of packages) {
	if (dir !== root) {
		// Removed first: on a case-insensitive disk a copy onto an older `license` would keep that name.
		rmSync(path.join(dir, "LICENSE"), {
			force: true,
		});
		copyFileSync(path.join(root, "LICENSE"), path.join(dir, "LICENSE"));
	}
	const manifest = await Bun.file(path.join(dir, "package.json")).json();
	for (const file of manifest.files as string[]) {
		if (!existsSync(path.join(dir, file))) {
			console.error(`pack: ${manifest.name} is missing ${file}; build first`);
			process.exit(1);
		}
	}
	const proc = Bun.spawnSync(
		[
			"bun",
			"pm",
			"pack",
			"--destination",
			out,
		],
		{
			cwd: dir,
			stdout: "pipe",
			stderr: "pipe",
		},
	);
	const text = proc.stdout.toString() + proc.stderr.toString();
	console.log(`== ${manifest.name}@${manifest.version}\n${text.trim()}`);
	if (proc.exitCode !== 0) {
		console.error(`pack: bun pm pack failed for ${manifest.name} (exit ${proc.exitCode})`);
		process.exit(1);
	}
}

console.log("tarballs:");
for (const file of readdirSync(out)) {
	console.log(path.join(out, file));
}
