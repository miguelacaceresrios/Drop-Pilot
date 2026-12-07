import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { chromium, type Browser, type Page } from "playwright";
import { inspectPlayback, RESUME_EXPRESSION } from "../electron/monitor/twitch-monitor.ts";
import { pickChannel } from "../electron/channel-finder.ts";

let browser: Browser;

before(async () => {
  browser = await chromium.launch({
    channel: process.env.DROPPILOT_TEST_CHANNEL ?? "msedge",
    headless: true,
    args: ["--autoplay-policy=no-user-gesture-required"]
  });
});

after(async () => {
  await browser?.close();
});

async function freshPage(html = "<!doctype html><body></body>"): Promise<Page> {
  const page = await browser.newPage();
  await page.setContent(html);
  return page;
}

// Vídeo real alimentado por un canvas animado: reproduce sin red ni ficheros.
async function addLiveVideo(page: Page) {
  await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 32;
    const ctx = canvas.getContext("2d")!;
    let n = 0;
    setInterval(() => { ctx.fillStyle = `hsl(${n++ % 360} 80% 50%)`; ctx.fillRect(0, 0, 32, 32); }, 30);
    const video = document.createElement("video");
    video.muted = true;
    video.srcObject = canvas.captureStream(30);
    document.body.append(video);
    await new Promise<void>(resolve => {
      video.addEventListener("playing", () => resolve(), { once: true });
      void video.play();
    });
  });
}

test("sin elemento <video> -> no-video", async () => {
  const page = await freshPage();
  assert.equal(await inspectPlayback(page), "no-video");
  await page.close();
});

test("vídeo reproduciéndose -> playing", async () => {
  const page = await freshPage();
  await addLiveVideo(page);
  await page.waitForFunction(() => document.querySelector("video")!.readyState >= 3);
  assert.equal(await inspectPlayback(page), "playing");
  await page.close();
});

test("vídeo pausado -> paused", async () => {
  const page = await freshPage();
  await addLiveVideo(page);
  await page.evaluate(() => document.querySelector("video")!.pause());
  assert.equal(await inspectPlayback(page), "paused");
  await page.close();
});

test("fuente de vídeo inválida -> error", async () => {
  const page = await freshPage();
  await page.evaluate(async () => {
    const video = document.createElement("video");
    document.body.append(video);
    await new Promise<void>(resolve => {
      video.addEventListener("error", () => resolve(), { once: true });
      video.src = "data:video/mp4;base64,AAAAAAAA";
    });
  });
  assert.equal(await inspectPlayback(page), "error");
  await page.close();
});

test("vídeo sin datos todavía -> buffering", async () => {
  const page = await freshPage();
  await page.evaluate(() => {
    const video = document.createElement("video");
    // Se fuerza "no pausado" con readyState 0, como un directo que aún no carga.
    Object.defineProperty(video, "paused", { get: () => false });
    document.body.append(video);
  });
  assert.equal(await inspectPlayback(page), "buffering");
  await page.close();
});

test("botón de iniciar sesión visible -> logged-out (prioritario)", async () => {
  const page = await freshPage('<button data-a-target="login-button">Log In</button>');
  await addLiveVideo(page);
  assert.equal(await inspectPlayback(page), "logged-out");
  await page.close();
});

test("pestaña cerrada -> unknown", async () => {
  const page = await freshPage();
  await page.close();
  assert.equal(await inspectPlayback(page), "unknown");
});

test("vídeo con duración finita sin contador en directo -> offline", async () => {
  const page = await freshPage();
  await addLiveVideo(page);
  await page.evaluate(() => Object.defineProperty(document.querySelector("video")!, "duration", { get: () => 35.7 }));
  assert.equal(await inspectPlayback(page), "offline");
  await page.close();
});

test("duración finita pero con contador de espectadores -> sigue en directo", async () => {
  const page = await freshPage('<span data-a-target="animated-channel-viewers-count">14</span>');
  await addLiveVideo(page);
  await page.waitForFunction(() => document.querySelector("video")!.readyState >= 3);
  await page.evaluate(() => Object.defineProperty(document.querySelector("video")!, "duration", { get: () => 120 }));
  assert.equal(await inspectPlayback(page), "playing");
  await page.close();
});

test("URL de clip de Twitch -> offline", async () => {
  const page = await browser.newPage();
  // Se sirve una página local en la URL de Twitch: no hay tráfico real.
  await page.route("https://www.twitch.tv/**", route =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html><body></body>" }));
  await page.goto("https://www.twitch.tv/brawlhalla/clip/AlgoClip-123");
  await addLiveVideo(page);
  assert.equal(await inspectPlayback(page), "offline");
  await page.close();
});

test("reanudar un directo pausado -> playing", async () => {
  const page = await freshPage();
  await addLiveVideo(page);
  await page.evaluate(() => document.querySelector("video")!.pause());
  assert.equal(await inspectPlayback(page), "paused");
  assert.equal(await page.evaluate(RESUME_EXPRESSION), true);
  await page.waitForFunction(() => !document.querySelector("video")!.paused);
  await page.waitForFunction(() => document.querySelector("video")!.readyState >= 3);
  assert.equal(await inspectPlayback(page), "playing");
  await page.close();
});

test("pickChannel: solo canales con Drops, sin repeticiones, prioriza idioma y excluye el actual", () => {
  const cards = [
    { href: "/shenmace", tags: ["Español", "brawlhallaranked"], text: "Shenmace EN DIRECTO" },
    { href: "/lootbrawlhalla", tags: ["DropsEnabled", "English"], text: "RERUN LootBrawlhalla" },
    { href: "/atalex_", tags: ["BuildingCommunity", "DropsEnabled"], text: "atalex_" },
    { href: "/osorawrr", tags: ["DropsActivados", "Español"], text: "osorawrr" },
    { href: "/osorawrr/videos", tags: ["DropsActivados"], text: "vídeos" }
  ];
  assert.equal(pickChannel(cards, [], "Español")?.login, "osorawrr");
  assert.equal(pickChannel(cards, ["osorawrr"], "Español")?.login, "atalex_");
  assert.equal(pickChannel(cards, ["osorawrr", "atalex_"], "Español"), null);
});
