// Show the desktop wallpaper image through the see-through parts of the page.

import { app, BrowserWindow } from "electron";
import { attach } from "electron-as-wallpaper";

app.whenReady().then(() => {
	const window = new BrowserWindow({
		frame: false,
		show: false,
		skipTaskbar: true,
		transparent: true,
		backgroundColor: "#00000000",
	});
	window.loadFile("clock.html");
	window.once("ready-to-show", () => window.showInactive());

	attach(window, {
		transparent: true,
		placement: "keep",
	});
});
