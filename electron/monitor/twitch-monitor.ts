import type { Page } from "playwright";

export type PlaybackState =
  | "unknown"
  | "playing"
  | "paused"
  | "buffering"
  | "ended"
  | "error"
  | "no-video"
  | "offline"
  | "logged-out";

/**
 * Lee el estado del reproductor desde el DOM. Debe ser autocontenida:
 * se serializa con toString() para evaluarla vía DevTools Protocol.
 */
export function detectPlaybackState(): PlaybackState {
  // Sin sesión iniciada Twitch no acumula progreso de Drops.
  if (document.querySelector('[data-a-target="login-button"]')) return "logged-out";
  // Con el canal offline Twitch reproduce clips o vídeos antiguos: no suman Drops.
  if (/\/(clip|videos)(\/|$)/.test(location.pathname)) return "offline";
  const video = document.querySelector("video");
  if (!video) return "no-video";
  if (video.error) return "error";
  // Un directo tiene duración infinita y contador de espectadores; un clip/VOD, duración finita.
  const liveCounter = document.querySelector('[data-a-target="animated-channel-viewers-count"]');
  if (Number.isFinite(video.duration) && !liveCounter) return "offline";
  if (video.ended) return "ended";
  if (video.paused) return "paused";
  if (video.readyState < 3) return "buffering";
  return "playing";
}

/** Pulsa "reproducir" en el reproductor de Twitch (o en el <video> si no hay botón). */
export function resumePlayback(): boolean {
  const button = document.querySelector<HTMLElement>('[data-a-target="player-play-pause-button"]');
  const video = document.querySelector("video");
  if (!video || !video.paused) return false;
  if (button) button.click();
  else void video.play();
  return true;
}

export const DETECT_EXPRESSION = `(${detectPlaybackState.toString()})()`;
export const RESUME_EXPRESSION = `(${resumePlayback.toString()})()`;

const VALID_STATES = new Set<PlaybackState>([
  "unknown", "playing", "paused", "buffering", "ended", "error", "no-video", "offline", "logged-out"
]);

export function toPlaybackState(value: unknown): PlaybackState {
  return typeof value === "string" && VALID_STATES.has(value as PlaybackState)
    ? (value as PlaybackState)
    : "unknown";
}

/** Variante para Playwright (usada en las pruebas). */
export async function inspectPlayback(page: Page): Promise<PlaybackState> {
  if (page.isClosed()) return "unknown";
  try {
    return toPlaybackState(await page.evaluate(DETECT_EXPRESSION));
  } catch {
    return "unknown";
  }
}
