// Give every monitor a wallpaper window of its own.

import { BrowserWindow } from "electron";
import { attach, monitors } from "electron-as-wallpaper";

const windows = monitors().map((monitor) => {
	const window = new BrowserWindow({
		frame: false,
		show: false,
		skipTaskbar: true,
	});
	void window.loadFile("wallpaper.html", {
		query: {
			monitor: monitor.device,
		},
	});
	window.once("ready-to-show", () => window.showInactive());
	attach(window, {
		placement: {
			monitor: monitor.device,
		},
	});
	return window;
});

console.log(`${windows.length} wallpaper windows attached`);
