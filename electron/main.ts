import { app, BrowserWindow, ipcMain, Menu, nativeImage, Notification, shell, Tray } from "electron";
import fs from "node:fs";
import path from "node:path";
import { DETECT_EXPRESSION, RESUME_EXPRESSION, toPlaybackState, type PlaybackState } from "./monitor/twitch-monitor";
import {
  closeBrowser, evaluateInTwitch, findBrowser, findTwitchPage, isRunning, launchBrowser, navigateTwitch,
  openOrFocus, setBrowserWindowState
} from "./browser";
import { findLiveDropsChannel } from "./channel-finder";
import {
  AUTO_RESUME, AUTO_START, AUTO_SWITCH_CHANNEL, CATEGORY_URL, DEFAULT_CHANNEL_URL, MINIMIZE_BROWSER,
  MONITOR_INTERVAL_MS, PREFERRED_TAG
} from "../src/shared/config";

interface StatusPayload {
  state: PlaybackState;
  message: string;
  checkedAt: string;
  monitoring: boolean;
  channel: string | null;
  watchMs: number;
}

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let monitorTimer: NodeJS.Timeout | null = null;
let lastState: PlaybackState = "unknown";
let browserStarted = false;
let quitting = false;
let trayHintShown = false;

// Tiempo real viendo un directo durante esta sesión ("tiempo de vuelo").
let watchMs = 0;
let lastCheckAt = 0;
let currentChannel: string | null = null;
let lastStatus: StatusPayload = {
  state: "unknown",
  message: "Iniciando…",
  checkedAt: "",
  monitoring: false,
  channel: null,
  watchMs: 0
};

// Comprobaciones seguidas en un estado "malo" antes de actuar (evita reaccionar a cortes breves).
const BAD_CHECKS_BEFORE_ACTION = 2;
const SWITCH_COOLDOWN_MS = 60_000;
const NO_CHANNEL_RETRY_MS = 5 * 60_000;
let badChecks = 0;
let switching = false;
let nextSwitchAt = 0;

const messages: Record<PlaybackState, string> = {
  unknown: "No se pudo determinar el estado.",
  playing: "Viendo un directo con Drops.",
  paused: "El directo está pausado.",
  buffering: "El reproductor está cargando.",
  ended: "La reproducción terminó.",
  error: "Twitch informa un error en el reproductor.",
  "no-video": "No hay reproductor en la pestaña de Twitch.",
  offline: "El canal no está en directo (Twitch muestra clips).",
  "logged-out": "No has iniciado sesión en Twitch: no se acumulan Drops."
};

// Solo se notifica lo que necesita intervención del usuario; el resto se resuelve solo.
const ALERT_STATES: PlaybackState[] = ["logged-out", "error"];

function assetPath(file: string) {
  // En desarrollo los recursos están en public/; en producción Vite los copia a dist/.
  const dev = path.join(__dirname, "../public", file);
  return fs.existsSync(dev) ? dev : path.join(__dirname, "../dist", file);
}

function logEvent(line: string) {
  const file = path.join(app.getPath("userData"), "droppilot.log");
  fs.appendFile(file, `${new Date().toISOString()} ${line}\n`, () => undefined);
}

function notify(body: string) {
  if (Notification.isSupported()) {
    new Notification({ title: "DropPilot", body, silent: true, icon: assetPath("icon.png") }).show();
  }
}

function publishStatus(state: PlaybackState, message: string) {
  lastStatus = {
    state,
    message,
    checkedAt: new Date().toISOString(),
    monitoring: monitorTimer !== null,
    channel: currentChannel,
    watchMs
  };
  mainWindow?.webContents.send("monitor:update", lastStatus);
  updateTray();
}

function channelFromUrl(url: string | undefined): string | null {
  const match = url?.match(/^https:\/\/www\.twitch\.tv\/([A-Za-z0-9_]+)/);
  if (!match || ["directory", "drops", "settings", "videos"].includes(match[1].toLowerCase())) return null;
  return match[1].toLowerCase();
}

/* ---------- Bandeja del sistema ---------- */

const trayLabels: Partial<Record<PlaybackState, string>> = {
  playing: "ARMED · viendo directo",
  paused: "HOLD · pausado",
  buffering: "SYNC · cargando",
  offline: "NO SIGNAL · buscando canal",
  ended: "NO SIGNAL · buscando canal",
  "no-video": "NO SIGNAL · buscando canal",
  "logged-out": "FAILSAFE · inicia sesión",
  error: "FAILSAFE · error"
};

function showWindow() {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function updateTray() {
  if (!tray) return;
  const label = monitorTimer ? trayLabels[lastStatus.state] ?? "STANDBY" : "DISARMED";
  tray.setToolTip(`DropPilot · ${label}${currentChannel ? ` · ${currentChannel}` : ""}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: `DropPilot · ${label}`, enabled: false },
    ...(currentChannel ? [{ label: `Canal: ${currentChannel}`, enabled: false }] : []),
    { type: "separator" },
    { label: "Mostrar DropPilot", click: showWindow },
    { label: "Ver Twitch", click: () => void openTwitch().catch(() => undefined) },
    { label: "Minimizar Twitch", click: () => void setBrowserWindowState("minimized").catch(() => undefined) },
    { type: "separator" },
    monitorTimer
      ? { label: "Desarmar (detener monitor)", click: () => stopMonitor() }
      : { label: "Armar (iniciar monitor)", click: () => startMonitor() },
    { label: "Inventario de Drops", click: () => void shell.openExternal("https://www.twitch.tv/drops/inventory") },
    { type: "separator" },
    { label: "Salir", click: () => { quitting = true; app.quit(); } }
  ]));
}

function createTray() {
  const image = nativeImage.createFromPath(assetPath("tray.png"));
  const hiDpi = nativeImage.createFromPath(assetPath("tray@2x.png"));
  if (!hiDpi.isEmpty()) image.addRepresentation({ scaleFactor: 2, buffer: hiDpi.toPNG() });
  tray = new Tray(image);
  tray.on("click", () => (mainWindow?.isVisible() ? mainWindow.hide() : showWindow()));
  updateTray();
}

/* ---------- Canales ---------- */

async function chooseChannelUrl(exclude: string[]): Promise<string | null> {
  const browser = findBrowser();
  if (!browser) return null;
  const channel = await findLiveDropsChannel(browser.kind, CATEGORY_URL, exclude, PREFERRED_TAG);
  return channel ? `https://www.twitch.tv/${channel.login}` : null;
}

async function switchChannel(reason: string) {
  if (switching || Date.now() < nextSwitchAt) return;
  switching = true;
  try {
    const current = channelFromUrl((await findTwitchPage())?.url);
    const url = await chooseChannelUrl(current ? [current] : []);
    if (!url) {
      nextSwitchAt = Date.now() + NO_CHANNEL_RETRY_MS;
      logEvent("sin canales de Brawlhalla con Drops en directo; reintento en 5 min");
      publishStatus(lastState, "No hay canales de Brawlhalla con Drops en directo. Reintento en 5 min.");
      return;
    }
    await navigateTwitch(url);
    await warmUpPlayer();
    badChecks = 0;
    nextSwitchAt = Date.now() + SWITCH_COOLDOWN_MS;
    logEvent(`canal: ${url} (${reason})`);
  } catch (error) {
    nextSwitchAt = Date.now() + SWITCH_COOLDOWN_MS;
    logEvent(`cambio de canal fallido: ${error instanceof Error ? error.message.split("\n")[0] : error}`);
  } finally {
    switching = false;
  }
}

/* ---------- Navegador ---------- */

async function openTwitch(initialUrl = DEFAULT_CHANNEL_URL) {
  if (await isRunning()) {
    await openOrFocus(initialUrl);
  } else {
    await startBrowser(initialUrl);
  }
  browserStarted = true;
  return { ok: true, message: "Twitch abierto. Inicia sesión manualmente si hace falta." };
}

async function startBrowser(url: string) {
  const browser = findBrowser();
  if (!browser) throw new Error("No se encontró Chrome ni Edge instalados.");
  const profileDir = path.join(app.getPath("userData"), `${browser.kind}-profile`);
  await launchBrowser(browser.exe, profileDir, url);
  browserStarted = true;
  logEvent(`navegador: ${browser.kind} -> ${url}`);
  await warmUpPlayer();
}

/**
 * Twitch no carga el stream si la página se abre con la ventana minimizada.
 * Se muestra el navegador un momento hasta que el vídeo tiene datos y se vuelve a minimizar;
 * una vez cargado, el directo sigue reproduciéndose minimizado.
 */
async function warmUpPlayer() {
  if (!MINIMIZE_BROWSER) return;
  await setBrowserWindowState("normal").catch(() => undefined);
  const loaded = "(() => { const v = document.querySelector('video'); return !!v && v.readyState >= 3; })()";
  for (let i = 0; i < 20; i++) {
    await new Promise(resolve => setTimeout(resolve, 1000));
    const result = await evaluateInTwitch(loaded).catch(() => null);
    if (result?.value === true) break;
  }
  await evaluateInTwitch(RESUME_EXPRESSION).catch(() => null);
  await setBrowserWindowState("minimized").catch(() => undefined);
  logEvent("reproductor cargado y navegador minimizado");
}

/* ---------- Monitor ---------- */

async function checkPlayback() {
  let state: PlaybackState;
  let message: string;
  try {
    const result = await evaluateInTwitch(DETECT_EXPRESSION);
    if (result === null) {
      state = "unknown";
      message = "No hay ninguna pestaña de Twitch abierta en el navegador de DropPilot.";
    } else {
      state = toPlaybackState(result.value);
      message = messages[state];
      currentChannel = channelFromUrl(result.url);
    }
  } catch {
    state = "unknown";
    message = "El navegador de DropPilot no está abierto.";
  }

  const now = Date.now();
  if (state === "playing" && lastState === "playing" && lastCheckAt) {
    // Tope por si el equipo se suspendió entre comprobaciones.
    watchMs += Math.min(now - lastCheckAt, MONITOR_INTERVAL_MS * 2);
  }
  lastCheckAt = now;

  if (state !== lastState) {
    logEvent(`estado: ${state}${currentChannel ? ` (${currentChannel})` : ""}`);
    if (ALERT_STATES.includes(state)) notify(message);
  }
  lastState = state;
  publishStatus(state, message);

  // Reacciones automáticas tras varias comprobaciones seguidas.
  const needsSwitch = state === "offline" || state === "ended" || state === "no-video";
  const needsResume = state === "paused";
  badChecks = needsSwitch || needsResume ? badChecks + 1 : 0;
  if (badChecks < BAD_CHECKS_BEFORE_ACTION) return;

  if (needsResume && AUTO_RESUME) {
    const loaded = await evaluateInTwitch("(() => (document.querySelector('video')?.readyState ?? 0) >= 3)()")
      .catch(() => null);
    if (loaded?.value === false) {
      await warmUpPlayer();
    } else {
      const resumed = await evaluateInTwitch(RESUME_EXPRESSION).catch(() => null);
      if (resumed?.value) logEvent("directo reanudado");
    }
    badChecks = 0;
  } else if (needsSwitch && AUTO_SWITCH_CHANNEL) {
    await switchChannel(state);
  }
}

function startMonitor() {
  if (monitorTimer) clearInterval(monitorTimer);
  monitorTimer = setInterval(() => void checkPlayback(), MONITOR_INTERVAL_MS);
  lastCheckAt = 0;
  void checkPlayback();
  logEvent("supervisión iniciada");
  updateTray();
  return { ok: true, message: "Supervisión iniciada." };
}

function stopMonitor() {
  if (monitorTimer) clearInterval(monitorTimer);
  monitorTimer = null;
  publishStatus("unknown", "Supervisión detenida.");
  logEvent("supervisión detenida");
  return { ok: true, message: "Supervisión detenida." };
}

async function autoStart() {
  try {
    publishStatus("unknown", "Buscando un directo de Brawlhalla con Drops…");
    let url: string | null = null;
    if (AUTO_SWITCH_CHANNEL) {
      url = await chooseChannelUrl([]).catch(error => {
        logEvent(`búsqueda de canal fallida: ${error instanceof Error ? error.message.split("\n")[0] : error}`);
        return null;
      });
    }
    const target = url ?? DEFAULT_CHANNEL_URL;
    if (await isRunning()) {
      await navigateTwitch(target);
      browserStarted = true;
      logEvent(`navegador ya abierto -> ${target}`);
      await warmUpPlayer();
    } else {
      await startBrowser(target);
    }
    nextSwitchAt = Date.now() + SWITCH_COOLDOWN_MS;
    startMonitor();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Error al iniciar automáticamente.";
    logEvent(`autoinicio fallido: ${message}`);
    publishStatus("unknown", message);
  }
}

/* ---------- Ventana ---------- */

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 420,
    height: 660,
    minWidth: 380,
    minHeight: 560,
    show: false,
    backgroundColor: "#1b1b1b",
    title: "DropPilot",
    icon: assetPath("icon.png"),
    titleBarStyle: "hidden",
    titleBarOverlay: { color: "#1b1b1b", symbolColor: "#41ead4", height: 34 },
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.once("ready-to-show", () => mainWindow?.show());

  // Cerrar la ventana la oculta en la bandeja; para salir, menú de la bandeja → Salir.
  mainWindow.on("close", event => {
    if (quitting) return;
    event.preventDefault();
    mainWindow?.hide();
    if (!trayHintShown) {
      trayHintShown = true;
      notify("Sigo en segundo plano. Búscame en la bandeja del sistema.");
    }
  });

  // Los enlaces externos (p. ej. inventario de Drops) se abren en el navegador del sistema.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) void shell.openExternal(url);
    return { action: "deny" };
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    // "localhost" puede resolver a ::1 y caer en otro servidor Vite del sistema.
    await mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL.replace("localhost", "127.0.0.1"));
  } else {
    await mainWindow.loadFile(path.join(__dirname, "../dist/index.html"));
  }
}

// Una sola instancia: abrir DropPilot otra vez muestra la ventana existente.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", showWindow);

  app.whenReady().then(async () => {
    app.setAppUserModelId("com.droppilot.desktop");
    ipcMain.handle("twitch:open", () => openTwitch());
    ipcMain.handle("monitor:start", startMonitor);
    ipcMain.handle("monitor:stop", stopMonitor);
    ipcMain.handle("monitor:status", () => lastStatus);
    ipcMain.handle("window:hide", () => mainWindow?.hide());
    createTray();
    await createWindow();
    if (AUTO_START) void autoStart();
  });
}

let browserClosed = false;
app.on("before-quit", event => {
  quitting = true;
  if (browserClosed || !browserStarted) return;
  // Electron no espera handlers async: se detiene la salida hasta cerrar el navegador.
  event.preventDefault();
  browserClosed = true;
  if (monitorTimer) clearInterval(monitorTimer);
  monitorTimer = null;
  logEvent("cerrando");
  void closeBrowser().catch(() => undefined).finally(() => app.quit());
});

// Con la bandeja activa la app sigue viva aunque no haya ventanas.
app.on("window-all-closed", () => undefined);
