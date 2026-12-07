import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import electron from "vite-plugin-electron";

const electronBuild = {
  build: {
    outDir: "dist-electron",
    rollupOptions: { external: ["electron", "ws", "bufferutil", "utf-8-validate", "playwright", "playwright-core"] }
  }
};

export default defineConfig({
  plugins: [
    react(),
    electron([
      {
        entry: "electron/main.ts",
        onstart(options) {
          options.startup();
        },
        vite: electronBuild
      },
      {
        entry: "electron/preload.ts",
        onstart(options) {
          // Recarga la ventana en lugar de reiniciar Electron al cambiar el preload.
          options.reload();
        },
        vite: electronBuild
      }
    ])
  ],
  server: { host: "127.0.0.1", port: 5183, strictPort: true }
});
