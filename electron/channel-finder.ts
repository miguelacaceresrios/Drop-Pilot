import { chromium } from "playwright";
import type { BrowserKind } from "./browser";

export interface LiveChannel {
  login: string;
  tags: string[];
}

export interface DirectoryCard {
  href: string | null;
  tags: string[];
  text: string;
}

/**
 * Elige un canal en directo con Drops a partir de las tarjetas del directorio.
 * Orden: canales participantes de la campaña (si están en directo) → etiqueta de idioma
 * preferida → cualquier canal con Drops. Descarta repeticiones.
 */
export function pickChannel(
  cards: DirectoryCard[],
  exclude: string[],
  preferredTag: string,
  priorityLogins: string[] = []
): LiveChannel | null {
  const seen = new Set<string>();
  const candidates: LiveChannel[] = [];
  for (const card of cards) {
    const login = card.href?.match(/^\/([A-Za-z0-9_]+)$/)?.[1]?.toLowerCase();
    if (!login || seen.has(login) || exclude.includes(login)) continue;
    seen.add(login);
    const hasDrops = card.tags.some(tag => /^drops/i.test(tag)) || priorityLogins.includes(login);
    const isRerun = /rerun|repetir|repetición/i.test(card.text) || card.tags.some(tag => /rerun|repetir/i.test(tag));
    if (hasDrops && !isRerun) candidates.push({ login, tags: card.tags });
  }
  const participant = candidates.find(c => priorityLogins.includes(c.login));
  if (participant) return participant;
  const preferred = candidates.find(c => c.tags.some(tag => tag.toLowerCase() === preferredTag.toLowerCase()));
  return preferred ?? candidates[0] ?? null;
}

/**
 * Lee el directorio público de la categoría en un navegador headless aparte
 * (sin perfil ni sesión: no toca la ventana ni la cuenta del usuario).
 */
export async function findLiveDropsChannel(
  kind: BrowserKind,
  categoryUrl: string,
  exclude: string[],
  preferredTag: string,
  priorityLogins: string[] = []
): Promise<LiveChannel | null> {
  const browser = await chromium.launch({ channel: kind, headless: true });
  try {
    const page = await browser.newPage({ locale: "es-ES" });
    await page.goto(categoryUrl, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await page.waitForSelector("article a[href]", { timeout: 20_000 });
    // Desplaza un poco para cargar más tarjetas.
    for (let i = 0; i < 3; i++) {
      await page.mouse.wheel(0, 2500);
      await page.waitForTimeout(1200);
    }
    const cards = await page.evaluate((): DirectoryCard[] =>
      [...document.querySelectorAll("article")].map(article => ({
        href: article.querySelector("a[href]")?.getAttribute("href") ?? null,
        tags: [...article.querySelectorAll("button")]
          .map(b => (b.textContent ?? "").trim())
          .filter(Boolean),
        text: (article.textContent ?? "").replace(/\s+/g, " ")
      }))
    );
    return pickChannel(cards, exclude, preferredTag, priorityLogins);
  } finally {
    await browser.close();
  }
}
