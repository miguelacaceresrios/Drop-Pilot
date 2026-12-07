import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("dropPilot", {
  openTwitch: () => ipcRenderer.invoke("twitch:open"),
  startMonitor: () => ipcRenderer.invoke("monitor:start"),
  stopMonitor: () => ipcRenderer.invoke("monitor:stop"),
  getStatus: () => ipcRenderer.invoke("monitor:status"),
  hideWindow: () => ipcRenderer.invoke("window:hide"),
  getDrops: () => ipcRenderer.invoke("drops:get"),
  refreshDrops: () => ipcRenderer.invoke("drops:refresh"),
  openInventory: () => ipcRenderer.invoke("drops:open-inventory"),
  onDrops: (callback: (drops: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, drops: unknown) => callback(drops);
    ipcRenderer.on("drops:update", listener);
    return () => ipcRenderer.removeListener("drops:update", listener);
  },
  onStatus: (callback: (status: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, status: unknown) => callback(status);
    ipcRenderer.on("monitor:update", listener);
    return () => ipcRenderer.removeListener("monitor:update", listener);
  }
});
