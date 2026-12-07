/**
 * Lectura del inventario de Drops (https://www.twitch.tv/drops/inventory) desde el DOM
 * de la propia página del usuario. No usa endpoints internos de Twitch.
 */

export interface RawReward {
  name: string;
  requirement: string;
  percent: number;
  image: string | null;
  claimable: boolean;
}

export interface RawCampaign {
  id: string;
  name: string;
  endsAt: string;
  gameSlug: string;
  gameId: string;
  channels: string[];
  needsConnect: boolean;
  rewards: RawReward[];
}

export interface RawClaimed {
  name: string;
  when: string;
  image: string | null;
}

export interface RawInventory {
  loggedIn: boolean;
  campaigns: RawCampaign[];
  claimed: RawClaimed[];
}

/** Autocontenida: se serializa con toString() y se evalúa dentro de la página. */
export function parseInventory(): RawInventory {
  const text = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
  const loggedIn = !document.querySelector('[data-a-target="login-button"]');
  const campaigns: RawCampaign[] = [];
  const titleSelector = 'a[href*="/drops/campaigns?dropID="]';

  for (const link of Array.from(document.querySelectorAll<HTMLAnchorElement>(titleSelector))) {
    // Contenedor de la campaña: el ancestro más alto que solo contiene este título.
    let box: Element = link;
    while (box.parentElement && box.parentElement.querySelectorAll(titleSelector).length === 1) box = box.parentElement;

    const href = link.getAttribute("href") ?? "";
    const id = (href.match(/dropID=([^&]+)/) ?? [])[1] ?? text(link);
    const categoryHref = box.querySelector('a[href*="/directory/category/"]')?.getAttribute("href") ?? "";
    const gameSlug = ((categoryHref.match(/\/category\/([^/?#]+)/) ?? [])[1] ?? "").toLowerCase();
    const boxArt = box.querySelector('img[src*="ttv-boxart"]')?.getAttribute("src") ?? "";
    const gameId = (boxArt.match(/ttv-boxart\/(\d+)/) ?? [])[1] ?? "";

    let endsAt = "";
    for (const p of Array.from(box.querySelectorAll("p"))) {
      const spans = p.querySelectorAll("span");
      if (spans.length >= 2 && /finaliz|end/i.test(text(spans[0]))) {
        endsAt = text(spans[1]);
        break;
      }
    }

    const channels = Array.from(box.querySelectorAll('a[data-test-selector*="channels-hint-text"]'))
      .map(a => (a.getAttribute("href") ?? "").split("/").filter(Boolean).pop() ?? "")
      .map(login => login.replace(/[^A-Za-z0-9_]/g, "").toLowerCase())
      .filter(Boolean);

    const needsConnect = Boolean(box.querySelector('[data-test-selector*="connect-button"]'));

    const rewards: RawReward[] = [];
    const used: Element[] = [];
    const blockFor = (start: Element) => {
      let block: Element | null = start.parentElement;
      // El bloque de un Drop es el primero con su imagen y nombre, o con nombre + progreso.
      const isRewardBlock = (el: Element) => {
        const ps = el.querySelectorAll("p").length;
        return ps >= 2 || (ps >= 1 && Boolean(el.querySelector("img")));
      };
      while (block && block !== box && !isRewardBlock(block)) block = block.parentElement;
      return block ?? start;
    };
    // Imagen del Drop: sube desde el bloque sin pasar a un contenedor con otro Drop.
    const markers = (el: Element) =>
      el.querySelectorAll("[role=progressbar]").length +
      Array.from(el.querySelectorAll("button")).filter(b => /reclamar|claim/i.test(text(b))).length;
    const imageFor = (block: Element) => {
      let host: Element = block;
      while (!host.querySelector("img") && host.parentElement && host.parentElement !== box && markers(host.parentElement) <= 1) {
        host = host.parentElement;
      }
      return host.querySelector("img")?.getAttribute("src") ?? null;
    };
    for (const bar of Array.from(box.querySelectorAll("[role=progressbar]"))) {
      const block = blockFor(bar);
      used.push(block);
      const lines = Array.from(block.querySelectorAll("p")).map(p => text(p)).filter(Boolean);
      const requirement = lines.find(l => /\d+\s*%/.test(l)) ?? "";
      rewards.push({
        name: lines.find(l => !/\d+\s*%/.test(l)) ?? "",
        requirement,
        percent: Number(bar.getAttribute("aria-valuenow")) || 0,
        image: imageFor(block),
        claimable: Array.from(block.querySelectorAll("button")).some(b => /reclamar|claim/i.test(text(b)))
      });
    }
    // Drops completados: Twitch cambia la barra por un botón "Reclamar".
    for (const button of Array.from(box.querySelectorAll("button"))) {
      if (!/reclamar|claim/i.test(text(button)) || used.some(b => b.contains(button))) continue;
      const block = blockFor(button);
      used.push(block);
      const lines = Array.from(block.querySelectorAll("p")).map(p => text(p)).filter(Boolean);
      rewards.push({
        name: lines.find(l => !/reclamar|claim/i.test(l)) ?? "",
        requirement: "",
        percent: 100,
        image: imageFor(block),
        claimable: true
      });
    }

    campaigns.push({ id, name: text(link), endsAt, gameSlug, gameId, channels, needsConnect, rewards });
  }

  // Reclamados: elementos con imagen que aparecen después del encabezado "Reclamados".
  const claimed: RawClaimed[] = [];
  const heading = Array.from(document.querySelectorAll("h1,h2,h3,h4,h5,h6"))
    .find(h => /^(reclamados|claimed)$/i.test(text(h)));
  if (heading) {
    let section: Element | null = heading.parentElement;
    while (section && !section.querySelector("img")) section = section.parentElement;
    const imgs = section ? Array.from(section.querySelectorAll("img")) : [];
    for (const img of imgs) {
      if (!(heading.compareDocumentPosition(img) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
      let item: Element | null = img.parentElement;
      while (item && item !== section && item.querySelectorAll("p").length < 2) item = item.parentElement;
      const lines = item ? Array.from(item.querySelectorAll("p")).map(p => text(p)).filter(Boolean) : [];
      const when = lines.find(l => /hace|ago/i.test(l)) ?? "";
      const alt = (img.getAttribute("alt") ?? "").replace(/^.*?\b(para|for)\s+/i, "");
      claimed.push({ name: lines.find(l => l !== when) ?? alt, when, image: img.getAttribute("src") });
    }
  }

  return { loggedIn, campaigns, claimed };
}

export const INVENTORY_EXPRESSION = `(${parseInventory.toString()})()`;

/** La página está lista cuando aparecen campañas, la sección de reclamados o el botón de login. */
export const INVENTORY_READY_EXPRESSION = `(() => !!(
  document.querySelector('[role=progressbar], a[href*="/drops/campaigns?dropID="], [data-a-target="login-button"]') ||
  Array.from(document.querySelectorAll("h5")).some(h => /reclamados|claimed/i.test(h.textContent || ""))
))()`;

/** Convierte "40% de 1 hora", "6% de 15 minutos" o "10% of 4 hours" en minutos requeridos. */
export function requiredMinutes(requirement: string): number | null {
  const match = requirement.match(/(\d+(?:[.,]\d+)?)\s*(horas?|hours?|h\b|minutos?|minutes?|mins?)/i);
  if (!match) return null;
  const value = Number(match[1].replace(",", "."));
  return /^h/i.test(match[2]) ? Math.round(value * 60) : Math.round(value);
}
