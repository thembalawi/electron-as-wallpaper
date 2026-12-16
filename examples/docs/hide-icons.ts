// Hide the desktop icons while the app runs, and give them back on quit.

import { app } from "electron";
import { desktopIconsVisible, setDesktopIconsVisible } from "electron-as-wallpaper";

void app.whenReady().then(() => {
	const shown = desktopIconsVisible();
	setDesktopIconsVisible(false);

	app.on("will-quit", () => {
		setDesktopIconsVisible(shown);
	});
});
