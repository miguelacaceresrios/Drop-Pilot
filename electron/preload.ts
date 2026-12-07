import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("dropPilot", {
  openTwitch: () => ipcRenderer.invoke("twitch:open"),
  startMonitor: () => ipcRenderer.invoke("monitor:start"),
  stopMonitor: () => ipcRenderer.invoke("monitor:stop"),
  getStatus: () => ipcRenderer.invoke("monitor:status"),
  hideWindow: () => ipcRenderer.invoke("window:hide"),
  onStatus: (callback: (status: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, status: unknown) => callback(status);
    ipcRenderer.on("monitor:update", listener);
    return () => ipcRenderer.removeListener("monitor:update", listener);
  }
});
