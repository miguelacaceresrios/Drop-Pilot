import { useEffect, useState } from "react";
import { Loader2, Minimize2, Play, Square, Tv } from "lucide-react";
import type { DropsInventory, MonitorState, MonitorStatus } from "./shared/types";
import { TARGET_ACCOUNT } from "./shared/config";
import { DropsPanel } from "./components/DropsPanel";

const initialStatus: MonitorStatus = {
  state: "unknown",
  message: "Iniciando…",
  checkedAt: "",
  monitoring: false,
  channel: null,
  watchMs: 0,
  searching: false
};

type Tone = "ok" | "warn" | "error" | "idle";

function statusFor(status: MonitorStatus): { title: string; tone: Tone } {
  if (status.searching) return { title: "Buscando canal", tone: "warn" };
  if (!status.monitoring) return { title: "Detenido", tone: "idle" };
  switch (status.state as MonitorState) {
    case "playing": return { title: "Viendo directo", tone: "ok" };
    case "paused": return { title: "Pausado", tone: "warn" };
    case "buffering": return { title: "Cargando", tone: "warn" };
    case "offline":
    case "ended":
    case "no-video": return { title: "Canal sin emisión", tone: "warn" };
    case "logged-out": return { title: "Sin sesión en Twitch", tone: "error" };
    case "error": return { title: "Error del reproductor", tone: "error" };
    default: return { title: "En espera", tone: "idle" };
  }
}

function formatWatched(ms: number) {
  const minutes = Math.floor(ms / 60_000);
  const h = Math.floor(minutes / 60);
  return h ? `${h} h ${minutes % 60} min` : `${minutes} min`;
}

export default function App() {
  const [status, setStatus] = useState<MonitorStatus>(initialStatus);
  const [drops, setDrops] = useState<DropsInventory | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    void window.dropPilot.getStatus().then(current => setStatus(prev => ({ ...prev, ...current })));
    void window.dropPilot.getDrops().then(current => current && setDrops(current));
    const offStatus = window.dropPilot.onStatus(next => setStatus(prev => ({ ...prev, ...next })));
    const offDrops = window.dropPilot.onDrops(setDrops);
    return () => {
      offStatus();
      offDrops();
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  async function run(action: () => Promise<{ ok: boolean; message: string }>) {
    setBusy(true);
    try {
      const result = await action();
      setStatus(current => ({ ...current, message: result.message }));
    } catch (error) {
      setStatus(current => ({ ...current, message: error instanceof Error ? error.message : "Ocurrió un error." }));
    } finally {
      setBusy(false);
    }
  }

  const monitoring = Boolean(status.monitoring);
  const view = statusFor(status);
  const liveExtra = view.tone === "ok" && status.checkedAt
    ? Math.min(now - new Date(status.checkedAt).getTime(), 30_000)
    : 0;
  const watched = formatWatched((status.watchMs ?? 0) + Math.max(0, liveExtra));

  const rewards = drops?.campaigns.flatMap(c => c.rewards) ?? [];
  const readyCount = rewards.filter(r => r.claimable).length;
  const inProgress = rewards.length - readyCount;

  return (
    <main className="shell">
      <header className="titlebar">
        <img src="./icon.svg" alt="" width={18} height={18} />
        <span className="title-name">DropPilot</span>
      </header>

      <section className="summary">
        <div className="stat">
          <span className="stat-value">{drops ? inProgress : "–"}</span>
          <span className="stat-label">En curso</span>
        </div>
        <div className={`stat ${readyCount ? "highlight" : ""}`}>
          <span className="stat-value">{drops ? readyCount : "–"}</span>
          <span className="stat-label">Por reclamar</span>
        </div>
        <div className="stat">
          <span className="stat-value">{drops ? drops.claimed.length : "–"}</span>
          <span className="stat-label">Reclamados</span>
        </div>
      </section>

      <section className={`status tone-${view.tone}`} aria-live="polite">
        <div className="status-main">
          <div className="status-title">
            {status.searching ? <Loader2 size={14} className="spin" /> : <span className="dot" />}
            {view.title}
            {status.channel && !status.searching && <span className="status-channel">· {status.channel}</span>}
          </div>
          <div className="status-msg">{status.message}</div>
        </div>
        <div className="status-side">
          <span className="status-side-value">{watched}</span>
          <span className="status-side-label">visto hoy</span>
        </div>
      </section>

      <DropsPanel drops={drops} />

      <section className="controls">
        <button
          className={monitoring ? "" : "primary"}
          disabled={busy}
          onClick={() => run(() => (monitoring ? window.dropPilot.stopMonitor() : window.dropPilot.startMonitor()))}
        >
          {monitoring ? <><Square size={14} /> Detener</> : <><Play size={14} /> Iniciar</>}
        </button>
        <button disabled={busy} onClick={() => run(() => window.dropPilot.openTwitch())}>
          <Tv size={14} /> Abrir Twitch
        </button>
        <button className="icon-only" onClick={() => void window.dropPilot.hideWindow()} title="Minimizar a la bandeja">
          <Minimize2 size={14} />
        </button>
      </section>

      <footer>{TARGET_ACCOUNT}</footer>
    </main>
  );
}
