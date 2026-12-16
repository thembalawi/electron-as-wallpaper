import path from "node:path";
import url from "node:url";

import { app, BrowserWindow, ipcMain, screen } from "electron";

import {
	attach,
	capabilities,
	desktopIconsVisible,
	detach,
	dumpDesktop,
	getState,
	isAttached,
	monitors,
	pin,
	reset,
	setDesktopIconsVisible,
	setInput,
	unpin,
	visibility,
	wallpaper,
} from "../../dist/main.js";

const dirname = path.dirname(url.fileURLToPath(import.meta.url));
const noGpu = process.argv.includes("--no-hardware-acceleration");

if (process.platform === "linux" && process.env.WAYLAND_DISPLAY && !process.argv.includes("--ozone-platform=x11")) {
	// Electron picks its platform before this script runs and ignores a switch appended here, so the demo starts
	// again with the switch on its command line.
	app.relaunch({
		args: [
			...process.argv.slice(1),
			"--ozone-platform=x11",
		],
	});
	app.exit(0);
}

if (noGpu) {
	app.disableHardwareAcceleration();
}

/** @type {BrowserWindow} */
let control;
/** @type {BrowserWindow | null} */
let paper = null;

const wanted = {
	placement: "keep",
	transparent: false,
	forwardMouseInput: true,
	forwardKeyboardInput: true,
	attached: false,
};

function log(line) {
	console.log(line);
	if (control && !control.isDestroyed()) {
		control.webContents.send("log", line);
	}
}

function sendStatus() {
	if (!control || control.isDestroyed()) {
		return;
	}
	try {
		control.webContents.send("status", status());
	} catch (error) {
		console.error(`status failed: ${error.message}`);
	}
}

function createWallpaper() {
	const area = screen.getPrimaryDisplay().workArea;
	paper = new BrowserWindow({
		x: area.x + Math.round(area.width / 2),
		y: area.y + Math.round(area.height / 2),
		width: Math.round(area.width / 2),
		height: Math.round(area.height / 2),
		frame: false,
		show: false,
		skipTaskbar: true,
		transparent: wanted.transparent,
		backgroundColor: wanted.transparent ? "#00000000" : "#202830",
		icon: path.join(dirname, "icon.png"),
		webPreferences: {
			backgroundThrottling: false,
		},
	});
	void paper.loadFile(path.join(dirname, "wallpaper.html"), {
		query: {
			transparent: wanted.transparent ? "1" : "0",
		},
	});
	paper.once("ready-to-show", () => paper?.showInactive());
	paper.on("closed", () => {
		paper = null;
	});
	return paper;
}

function placementFrom(choice) {
	if (choice === "keep" || choice === "span") {
		return choice;
	}
	if (choice === "primary") {
		return {
			monitor: "primary",
		};
	}
	return {
		monitor: Number(choice),
	};
}

function attachWallpaper() {
	if (!paper) {
		createWallpaper();
	}
	const result = attach(paper, {
		placement: placementFrom(wanted.placement),
		transparent: wanted.transparent,
		forwardMouseInput: wanted.forwardMouseInput,
		forwardKeyboardInput: wanted.forwardKeyboardInput,
	});
	wanted.attached = true;
	return result;
}

function status() {
	return {
		capabilities: capabilities(),
		monitors: monitors(),
		visibility: visibility().map(({ windows, ...rest }) => ({
			...rest,
			windows: windows.length,
		})),
		attached: paper ? isAttached(paper) : false,
		state: paper && !paper.isDestroyed() ? getState(paper) : null,
		iconsVisible: desktopIconsVisible(),
		hardwareAcceleration: !noGpu,
		wanted,
	};
}

function handle(channel, fn) {
	ipcMain.handle(channel, async (_event, ...args) => {
		try {
			const value = await fn(...args);
			return {
				ok: true,
				value,
				status: status(),
			};
		} catch (error) {
			log(
				`error: ${JSON.stringify({
					action: channel,
					message: error.message,
				})}`,
			);
			return {
				ok: false,
				error: error.message,
				status: status(),
			};
		}
	});
}

handle("status", () => null);
handle("attach", (options) => {
	Object.assign(wanted, options);
	attachWallpaper();
});
handle("detach", () => {
	wanted.attached = false;
	if (paper) {
		detach(paper);
	}
});
handle("pin", () => paper && pin(paper));
handle("unpin", () => paper && unpin(paper));
handle("input", (input) => {
	wanted.forwardMouseInput = input.mouse;
	wanted.forwardKeyboardInput = input.keyboard;
	if (paper && isAttached(paper)) {
		setInput(paper, input);
	}
});
handle("transparent", (on) => {
	wanted.transparent = on;
	const reattach = paper ? isAttached(paper) : false;
	if (paper && reattach) {
		detach(paper);
	}
	paper?.destroy();
	paper = null;
	createWallpaper();
	if (reattach) {
		attachWallpaper();
	}
});
handle("icons", (visible) => setDesktopIconsVisible(visible));
handle("repaint", () => reset());
handle("dump", () => dumpDesktop());
handle("relaunch", (withoutGpu) => {
	const args = process.argv.slice(1).filter((arg) => arg !== "--no-hardware-acceleration");
	if (withoutGpu) {
		args.push("--no-hardware-acceleration");
	}
	app.relaunch({
		args,
	});
	app.exit(0);
});

for (const name of [
	"attached",
	"detached",
	"lost",
	"attach-failed",
	"visibility",
	"geometry",
	"shell-restarted",
	"reattached",
]) {
	wallpaper.on(name, ({ window: _window, windows: _windows, dump, ...rest }) => {
		log(`${name}: ${JSON.stringify(rest)}`);
		if (dump) {
			log(dump);
		}
		sendStatus();
	});
}

wallpaper.on("lost", ({ cause }) => {
	if (paper && !paper.isDestroyed()) {
		paper.destroy();
	}
	paper = null;
	if (wanted.attached) {
		setTimeout(() => {
			try {
				attachWallpaper();
				log(
					`recreated: ${JSON.stringify({
						cause,
					})}`,
				);
			} catch (error) {
				log(
					`error: ${JSON.stringify({
						action: "recreate",
						message: error.message,
					})}`,
				);
			}
			sendStatus();
		}, 1000);
	}
});

void app.whenReady().then(() => {
	createWallpaper();
	control = new BrowserWindow({
		width: 520,
		height: 720,
		title: "electron-as-wallpaper demo",
		icon: path.join(dirname, "icon.png"),
		autoHideMenuBar: true,
		webPreferences: {
			preload: path.join(dirname, "preload.cjs"),
		},
	});
	void control.loadFile(path.join(dirname, "control.html"));
	control.on("closed", () => app.quit());
});

app.on("before-quit", () => {
	if (paper && !paper.isDestroyed()) {
		detach(paper);
	}
});
