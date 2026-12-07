export type MonitorState =
  | "unknown"
  | "playing"
  | "paused"
  | "buffering"
  | "ended"
  | "error"
  | "no-video"
  | "offline"
  | "logged-out";

export interface MonitorStatus {
  state: MonitorState;
  message: string;
  checkedAt: string;
  monitoring?: boolean;
  /** Canal de Twitch que se está viendo. */
  channel?: string | null;
  /** Tiempo real viendo un directo en esta sesión, en milisegundos. */
  watchMs?: number;
}

export interface DropPilotAPI {
  openTwitch: () => Promise<{ ok: boolean; message: string }>;
  startMonitor: () => Promise<{ ok: boolean; message: string }>;
  stopMonitor: () => Promise<{ ok: boolean; message: string }>;
  getStatus: () => Promise<MonitorStatus>;
  hideWindow: () => Promise<void>;
  onStatus: (callback: (status: MonitorStatus) => void) => () => void;
}

declare global {
  interface Window {
    dropPilot: DropPilotAPI;
  }
}
