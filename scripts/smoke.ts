import { createRequire } from "node:module";
import path from "node:path";

import { PREBUILT } from "../lib/native";

const root = path.join(import.meta.dir, "..");
const require = createRequire(import.meta.url);

function check(condition: unknown, message: string): asserts condition {
	if (!condition) {
		console.error(`smoke: FAILED: ${message}`);
		process.exit(1);
	}
}

const key = `${process.platform}-${process.arch}`;
const prebuilt = PREBUILT[key];
check(prebuilt, `no platform package loads on ${key}`);
const addon = require(path.join(root, "npm", key, prebuilt.file));
const caps = addon.capabilities();
console.log("addon capabilities():", JSON.stringify(caps));
check(typeof caps.supported === "boolean" && typeof caps.build === "number", "capabilities shape");

// Outside Electron the `electron` module is only a path, so a stub stands in.
Bun.plugin({
	name: "electron-stub",
	setup(build) {
		build.module("electron", () => ({
			exports: {
				BrowserWindow: function BrowserWindow() {},
				app: {},
			},
			loader: "object",
		}));
	},
});
const lib = require(path.join(root, "dist", "main.cjs"));
const viaLib = lib.capabilities();
console.log("dist capabilities():", JSON.stringify(viaLib));
check(viaLib.build === caps.build, "dist and addon agree");
const monitors = lib.monitors();
console.log("dist monitors():", JSON.stringify(monitors));
check(Array.isArray(monitors) && monitors.length > 0, "at least one monitor");
check(monitors[0].primary === true, "primary monitor first");
console.log("dist visibility():", JSON.stringify(lib.visibility()));
check(typeof lib.wallpaper.on === "function", "event emitter export");
const wheel = addon.wheelSettings();
console.log("addon wheelSettings():", JSON.stringify(wheel));
check(
	Number.isInteger(wheel.lines) && Number.isInteger(wheel.chars) && typeof wheel.page === "boolean",
	"wheel settings shape",
);

const esm = await import(path.join(root, "dist", "main.js"));
check(esm.wallpaper === lib.wallpaper, "ESM and CJS builds share one emitter");
const shared = (
	globalThis as Record<
		symbol,
		{
			native?: unknown;
		}
	>
)[Symbol.for("electron-as-wallpaper")];
check(shared?.native !== undefined, "one started core on the shared singleton");
check(esm.capabilities().build === caps.build, "ESM build answers");
console.log("smoke: passed");
