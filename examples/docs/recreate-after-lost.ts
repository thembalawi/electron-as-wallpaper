// Build the wallpaper again when the desktop destroys it.

import { BrowserWindow } from "electron";
import { attach, wallpaper } from "electron-as-wallpaper";

function createWallpaper(): BrowserWindow {
	const window = new BrowserWindow({
		frame: false,
		show: false,
		skipTaskbar: true,
	});
	void window.loadFile("wallpaper.html");
	window.once("ready-to-show", () => window.showInactive());
	attach(window, {
		placement: "span",
	});
	return window;
}

let paper = createWallpaper();

wallpaper.on("lost", ({ cause }) => {
	console.log(`wallpaper lost: ${cause}`);
	if (!paper.isDestroyed()) {
		paper.destroy();
	}
	setTimeout(() => {
		paper = createWallpaper();
	}, 1000);
});
