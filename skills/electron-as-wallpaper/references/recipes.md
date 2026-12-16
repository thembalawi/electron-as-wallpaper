# electron-as-wallpaper 3.0.0 recipes

Complete samples, each compiled against the library. Call everything from Electron's main process.

Contents: [first-wallpaper](#first-wallpaper), [hide-icons](#hide-icons), [one-per-monitor](#one-per-monitor), [pause-when-hidden](#pause-when-hidden), [recreate-after-lost](#recreate-after-lost), [transparent-window](#transparent-window).

## first-wallpaper

Make a window the desktop wallpaper, behind the icons.

```ts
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
```

## hide-icons

Hide the desktop icons while the app runs, and give them back on quit.

```ts
import { app } from "electron";
import { desktopIconsVisible, setDesktopIconsVisible } from "electron-as-wallpaper";

void app.whenReady().then(() => {
	const shown = desktopIconsVisible();
	setDesktopIconsVisible(false);

	app.on("will-quit", () => {
		setDesktopIconsVisible(shown);
	});
});
```

## one-per-monitor

Give every monitor a wallpaper window of its own.

```ts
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
```

## pause-when-hidden

Pause the wallpaper while nothing of it can be seen.

```ts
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
```

## recreate-after-lost

Build the wallpaper again when the desktop destroys it.

```ts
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
```

## transparent-window

Show the desktop wallpaper image through the see-through parts of the page.

```ts
import { app, BrowserWindow } from "electron";
import { attach } from "electron-as-wallpaper";

void app.whenReady().then(() => {
	const window = new BrowserWindow({
		frame: false,
		show: false,
		skipTaskbar: true,
		transparent: true,
		backgroundColor: "#00000000",
	});
	void window.loadFile("clock.html");
	window.once("ready-to-show", () => window.showInactive());

	attach(window, {
		transparent: true,
		placement: "keep",
	});
});
```
