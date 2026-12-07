import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { chromium, type Browser, type Page } from "playwright";
import { inspectPlayback, RESUME_EXPRESSION } from "../electron/monitor/twitch-monitor.ts";
import { pickChannel } from "../electron/channel-finder.ts";
import { INVENTORY_EXPRESSION, requiredMinutes } from "../electron/drops/inventory.ts";
import { readFileSync } from "node:fs";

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

test("pickChannel: prioriza canales participantes de la campaña aunque no tengan etiqueta", () => {
  const cards = [
    { href: "/osorawrr", tags: ["DropsActivados", "Español"], text: "osorawrr" },
    { href: "/official", tags: ["English"], text: "official" }
  ];
  assert.equal(pickChannel(cards, [], "Español", ["vecinaa", "official"])?.login, "official");
  assert.equal(pickChannel(cards, [], "Español", ["vecinaa"])?.login, "osorawrr");
});

test("requiredMinutes: horas y minutos en español e inglés", () => {
  assert.equal(requiredMinutes("45% de 1 hora"), 60);
  assert.equal(requiredMinutes("11% de 4 horas"), 240);
  assert.equal(requiredMinutes("6% de 15 minutos"), 15);
  assert.equal(requiredMinutes("10% of 2 hours"), 120);
  assert.equal(requiredMinutes("sin datos"), null);
});

test("inventario: campañas, juego, canales, progreso, reclamables y reclamados", async () => {
  const page = await browser.newPage();
  await page.route("https://www.twitch.tv/**", route =>
    route.fulfill({ contentType: "text/html", body: readFileSync("tests/fixtures/inventory.html", "utf8") }));
  await page.goto("https://www.twitch.tv/drops/inventory");
  const inv: any = await page.evaluate(INVENTORY_EXPRESSION);
  await page.close();

  assert.equal(inv.loggedIn, true);
  assert.equal(inv.campaigns.length, 2);
  const [brawl, zzz] = inv.campaigns;
  assert.equal(brawl.name, "Brawl Comm. Tourney Dec26");
  assert.equal(brawl.id, "abc-123");
  assert.equal(brawl.gameSlug, "brawlhalla");
  assert.equal(brawl.gameId, "460316");
  assert.equal(brawl.endsAt, "mar, 8 dic, 17:59 GMT-5");
  assert.deepEqual(brawl.channels, ["vecinaa", "official"]);
  assert.equal(brawl.needsConnect, false);
  assert.deepEqual(
    brawl.rewards.map((r: any) => [r.name, r.percent, r.requirement, r.claimable]),
    [
      ["Bodvar Esports v6", 45, "45% de 1 hora", false],
      ["Imugi Esports v6", 11, "11% de 4 horas", false],
      ["Vivi Esports v6", 100, "", true]
    ]
  );
  assert.equal(brawl.rewards[0].image, "https://cdn/bodvar.png");
  assert.equal(zzz.gameId, "456845141");
  assert.equal(zzz.needsConnect, true);
  assert.deepEqual(inv.claimed.map((c: any) => [c.name, c.when]), [
    ["Ragnir CCv2 Color", "hace 3 meses"],
    ["Artemis Esports", "hace 3 meses"]
  ]);
});
