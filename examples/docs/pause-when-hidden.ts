// Pause the wallpaper while nothing of it can be seen.

import type { BrowserWindow } from "electron";
import { visibility, wallpaper } from "electron-as-wallpaper";

function setPaused(window: BrowserWindow, paused: boolean): void {
	if (!window.isDestroyed()) {
		window.webContents.send("wallpaper:paused", paused);
	}
}

wallpaper.on("visibility", ({ visible, windows }) => {
	for (const window of windows) {
		setPaused(window, !visible);
	}
});

for (const monitor of visibility()) {
	for (const window of monitor.windows) {
		setPaused(window, !monitor.visible);
	}
}
