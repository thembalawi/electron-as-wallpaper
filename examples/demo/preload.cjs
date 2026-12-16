const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("demo", {
	call: (channel, ...args) => ipcRenderer.invoke(channel, ...args),
	onLog: (listener) => ipcRenderer.on("log", (_event, line) => listener(line)),
	onStatus: (listener) => ipcRenderer.on("status", (_event, status) => listener(status)),
});
