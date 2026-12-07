// Genera los PNG del icono a partir de public/icon.svg (usa Edge/Chrome headless vía Playwright).
import { chromium } from "playwright";
import fs from "node:fs";

const svg = fs.readFileSync("public/icon.svg", "utf8");
const outputs = [
  ["build/icon.png", 256],
  ["public/icon.png", 256],
  ["public/tray.png", 32],
  ["public/tray@2x.png", 64]
];

const browser = await chromium.launch({ channel: process.env.ICON_BROWSER ?? "msedge", headless: true });
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const [file, size] of outputs) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${svg.replace("<svg ", `<svg width="${size}" height="${size}" `)}</body></html>`
  );
  await page.screenshot({ path: file, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  console.log("icono:", file, `${size}px`);
}
await browser.close();
