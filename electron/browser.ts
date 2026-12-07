import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import WebSocket from "ws";

/**
 * Edge/Chrome se lanzan como un navegador normal (sin modo automatizado), para que
 * Twitch lo trate como cualquier navegador. DropPilot solo se conecta un instante
 * por DevTools Protocol en 127.0.0.1 para leer el estado del reproductor.
 */

export const DEBUG_PORT = 9333;
const BASE = `http://127.0.0.1:${DEBUG_PORT}`;

export type BrowserKind = "chrome" | "msedge";

interface CdpTarget {
  id: string;
  type: string;
  url: string;
  webSocketDebuggerUrl?: string;
}

export function findBrowser(): { kind: BrowserKind; exe: string } | null {
  const roots = [
    process.env["PROGRAMFILES"],
    process.env["PROGRAMFILES(X86)"],
    process.env["LOCALAPPDATA"]
  ].filter((root): root is string => Boolean(root));

  const candidates: Array<{ kind: BrowserKind; rel: string }> = [
    { kind: "chrome", rel: "Google/Chrome/Application/chrome.exe" },
    { kind: "msedge", rel: "Microsoft/Edge/Application/msedge.exe" }
  ];
  for (const { kind, rel } of candidates) {
    for (const root of roots) {
      const exe = path.join(root, rel);
      if (fs.existsSync(exe)) return { kind, exe };
    }
  }
  return null;
}

async function getJson<T>(pathname: string, method = "GET"): Promise<T> {
  const res = await fetch(`${BASE}${pathname}`, { method, signal: AbortSignal.timeout(3000) });
  if (!res.ok) throw new Error(`DevTools ${pathname}: HTTP ${res.status}`);
  return (await res.json()) as T;
}

export async function isRunning(): Promise<boolean> {
  try {
    await getJson("/json/version");
    return true;
  } catch {
    return false;
  }
}

export async function launchBrowser(exe: string, profileDir: string, url: string): Promise<void> {
  const child = spawn(exe, [
    `--user-data-dir=${profileDir}`,
    `--remote-debugging-port=${DEBUG_PORT}`,
    "--no-first-run",
    "--no-default-browser-check",
    // Mantiene la reproducción aunque la ventana esté minimizada o tapada.
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows",
    url
  ], { detached: true, stdio: "ignore" });
  child.unref();

  for (let i = 0; i < 40; i++) {
    if (await isRunning()) return;
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error("El navegador no respondió en el puerto de supervisión local.");
}

async function listPages(): Promise<CdpTarget[]> {
  const targets = await getJson<CdpTarget[]>("/json/list");
  return targets.filter(t => t.type === "page");
}

// Páginas de Twitch que no son un canal (inventario, directorio…): no son la pestaña del directo.
const NON_CHANNEL = /^https:\/\/www\.twitch\.tv\/(drops|directory|settings|inventory|wallet|subscriptions|search)(\/|\?|$)/i;

/** Pestaña del directo: la primera de Twitch que es un canal. */
export async function findTwitchPage(): Promise<CdpTarget | null> {
  const pages = await listPages();
  return pages.find(p => p.url.startsWith("https://www.twitch.tv/") && !NON_CHANNEL.test(p.url)) ?? null;
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Abre `url` en una pestaña en segundo plano (sin traer la ventana al frente), espera a que
 * `readyExpression` sea true, evalúa `expression` y cierra la pestaña.
 */
export async function readInBackground(
  url: string,
  readyExpression: string,
  expression: string,
  timeoutMs = 30_000
): Promise<unknown> {
  const version = await getJson<{ webSocketDebuggerUrl: string }>("/json/version");
  const { targetId } = await cdpCall(version.webSocketDebuggerUrl, "Target.createTarget", { url, background: true });
  try {
    let wsUrl: string | undefined;
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      await sleep(1000);
      wsUrl ??= (await listPages()).find(p => p.id === targetId)?.webSocketDebuggerUrl;
      if (!wsUrl) continue;
      const ready = await cdpCall(wsUrl, "Runtime.evaluate", { expression: readyExpression, returnByValue: true })
        .catch(() => null);
      if (ready?.result?.value === true) {
        await sleep(1500); // margen para que terminen de pintarse las listas
        const result = await cdpCall(wsUrl, "Runtime.evaluate", { expression, returnByValue: true });
        if (result?.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? "Error al leer la página");
        return result?.result?.value;
      }
    }
    throw new Error("La página no terminó de cargar a tiempo.");
  } finally {
    await cdpCall(version.webSocketDebuggerUrl, "Target.closeTarget", { targetId }).catch(() => undefined);
  }
}

/** Abre `url` en una pestaña visible y muestra la ventana del navegador. */
export async function openVisibleTab(url: string): Promise<void> {
  const version = await getJson<{ webSocketDebuggerUrl: string }>("/json/version");
  await cdpCall(version.webSocketDebuggerUrl, "Target.createTarget", { url });
  await setBrowserWindowState("normal").catch(() => undefined);
}

export async function openOrFocus(url: string): Promise<void> {
  const page = await findTwitchPage();
  await setBrowserWindowState("normal").catch(() => undefined);
  if (page) {
    await fetch(`${BASE}/json/activate/${page.id}`, { signal: AbortSignal.timeout(3000) });
    return;
  }
  await getJson(`/json/new?${encodeURI(url)}`, "PUT");
}

function cdpCall(wsUrl: string, method: string, params: object = {}): Promise<any> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const timer = setTimeout(() => {
      ws.terminate();
      reject(new Error(`DevTools ${method}: tiempo agotado`));
    }, 5000);
    ws.on("open", () => ws.send(JSON.stringify({ id: 1, method, params })));
    ws.on("message", data => {
      const msg = JSON.parse(String(data));
      if (msg.id !== 1) return;
      clearTimeout(timer);
      ws.close();
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    });
    ws.on("error", error => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

/** Evalúa una expresión en la pestaña de Twitch. null si no hay pestaña de Twitch. */
export async function evaluateInTwitch(expression: string): Promise<{ value: unknown; url: string } | null> {
  const page = await findTwitchPage();
  if (!page?.webSocketDebuggerUrl) return null;
  const result = await cdpCall(page.webSocketDebuggerUrl, "Runtime.evaluate", {
    expression,
    returnByValue: true
  });
  return { value: result?.result?.value, url: page.url };
}

/** Minimiza o restaura la ventana del navegador (sin cerrar ni pausar la pestaña). */
export async function setBrowserWindowState(state: "minimized" | "normal"): Promise<void> {
  const page = (await findTwitchPage()) ?? (await listPages())[0];
  if (!page) return;
  const version = await getJson<{ webSocketDebuggerUrl: string }>("/json/version");
  const { windowId } = await cdpCall(version.webSocketDebuggerUrl, "Browser.getWindowForTarget", { targetId: page.id });
  await cdpCall(version.webSocketDebuggerUrl, "Browser.setWindowBounds", { windowId, bounds: { windowState: state } });
}

/** Lleva la pestaña de Twitch a otra URL sin traer la ventana al frente. */
export async function navigateTwitch(url: string): Promise<void> {
  const page = await findTwitchPage();
  if (page?.webSocketDebuggerUrl) {
    await cdpCall(page.webSocketDebuggerUrl, "Page.navigate", { url });
  } else {
    await getJson(`/json/new?${encodeURI(url)}`, "PUT");
  }
}

export async function closeBrowser(): Promise<void> {
  const version = await getJson<{ webSocketDebuggerUrl: string }>("/json/version");
  await cdpCall(version.webSocketDebuggerUrl, "Browser.close").catch(() => undefined);
}
