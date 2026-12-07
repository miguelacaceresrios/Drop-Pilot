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
  /** Buscando un canal en directo con Drops. */
  searching?: boolean;
}

export interface DropReward {
  name: string;
  percent: number;
  requiredMinutes: number | null;
  remainingMinutes: number | null;
  claimable: boolean;
  image: string | null;
}

export interface DropCampaign {
  id: string;
  name: string;
  endsAt: string;
  channels: string[];
  needsConnect: boolean;
  rewards: DropReward[];
}

export interface ClaimedDrop {
  name: string;
  when: string;
  image: string | null;
}

export interface DropsInventory {
  campaigns: DropCampaign[];
  claimed: ClaimedDrop[];
  updatedAt: string;
  loading?: boolean;
  error?: string;
}

export interface DropPilotAPI {
  openTwitch: () => Promise<{ ok: boolean; message: string }>;
  startMonitor: () => Promise<{ ok: boolean; message: string }>;
  stopMonitor: () => Promise<{ ok: boolean; message: string }>;
  getStatus: () => Promise<MonitorStatus>;
  hideWindow: () => Promise<void>;
  getDrops: () => Promise<DropsInventory | null>;
  refreshDrops: () => Promise<void>;
  openInventory: () => Promise<void>;
  onDrops: (callback: (drops: DropsInventory) => void) => () => void;
  onStatus: (callback: (status: MonitorStatus) => void) => () => void;
}

declare global {
  interface Window {
    dropPilot: DropPilotAPI;
  }
}
