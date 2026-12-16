// Make a window the desktop wallpaper, behind the icons.

import { app, BrowserWindow } from "electron";
import { attach } from "electron-as-wallpaper";

void app.whenReady().then(() => {
	const window = new BrowserWindow({
		frame: false,
		show: false,
		skipTaskbar: true,
	});
	void window.loadFile("wallpaper.html");
	window.once("ready-to-show", () => window.showInactive());

	attach(window, {
		placement: {
			monitor: "primary",
		},
		forwardMouseInput: true,
	});
});
