export const APP_NAME = "DropPilot";
export const TARGET_ACCOUNT = "3lgatocomunista";
// Directorio público de la categoría: de aquí se eligen canales en directo con Drops.
export const CATEGORY_URL = "https://www.twitch.tv/directory/category/brawlhalla";
// Canal de respaldo si no se puede leer el directorio.
export const DEFAULT_CHANNEL_URL = "https://www.twitch.tv/brawlhalla";
// Etiqueta preferida al elegir canal (Twitch la muestra en las tarjetas del directorio).
export const PREFERRED_TAG = "Español";
export const MONITOR_INTERVAL_MS = 15_000;
// Al iniciar, abre un canal y empieza a supervisar sin pulsar botones.
export const AUTO_START = true;
// Cambia de canal solo cuando el actual deja de emitir o pasa a clips.
export const AUTO_SWITCH_CHANNEL = true;
// Reanuda el directo si se queda pausado.
export const AUTO_RESUME = true;
// Lanza el navegador de Twitch minimizado (sigue reproduciendo en segundo plano).
export const MINIMIZE_BROWSER = true;
// Juego cuyas campañas de Drops se muestran (slug de Twitch e ID de la carátula).
export const GAME_SLUG = "brawlhalla";
export const GAME_ID = "460316";
// Cada cuánto se relee el inventario de Drops.
export const DROPS_REFRESH_MS = 10 * 60_000;
