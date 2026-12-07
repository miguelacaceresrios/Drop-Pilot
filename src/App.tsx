import { useCallback, useEffect, useState } from "react";
import { EyeOff, ExternalLink, Gift, MonitorPlay, Power } from "lucide-react";
import type { MonitorState, MonitorStatus } from "./shared/types";
import { TARGET_ACCOUNT } from "./shared/config";
import { Intro } from "./components/Intro";
import { DroneGlyph } from "./components/DroneGlyph";

const initialStatus: MonitorStatus = {
  state: "unknown",
  message: "Iniciando…",
  checkedAt: "",
  monitoring: false,
  channel: null,
  watchMs: 0
};

type Tone = "armed" | "warn" | "fail" | "idle";

/** Traduce el estado del reproductor a un aviso de OSD. */
function osdFor(state: MonitorState, monitoring: boolean): { word: string; tone: Tone } {
  if (!monitoring) return { word: "DISARMED", tone: "idle" };
  switch (state) {
    case "playing": return { word: "ARMED", tone: "armed" };
    case "paused": return { word: "HOLD", tone: "warn" };
    case "buffering": return { word: "SYNC", tone: "warn" };
    case "offline":
    case "ended":
    case "no-video": return { word: "NO SIGNAL", tone: "warn" };
    case "logged-out": return { word: "FAILSAFE", tone: "fail" };
    case "error": return { word: "FAILSAFE", tone: "fail" };
    default: return { word: "STANDBY", tone: "idle" };
  }
}

function formatFlightTime(ms: number) {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

export default function App() {
  const [booting, setBooting] = useState(true);
  const [status, setStatus] = useState<MonitorStatus>(initialStatus);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());

  const finishBoot = useCallback(() => setBooting(false), []);

  useEffect(() => {
    void window.dropPilot.getStatus().then(current => setStatus(prev => ({ ...prev, ...current })));
    return window.dropPilot.onStatus(next => setStatus(prev => ({ ...prev, ...next })));
  }, []);

  // Reloj de 1 s para que el tiempo de vuelo avance entre comprobaciones.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  async function run(action: () => Promise<{ ok: boolean; message: string }>) {
    setBusy(true);
    try {
      const result = await action();
      setStatus(current => ({ ...current, message: result.message }));
    } catch (error) {
      setStatus(current => ({
        ...current,
        message: error instanceof Error ? error.message : "Ocurrió un error."
      }));
    } finally {
      setBusy(false);
    }
  }

  const monitoring = Boolean(status.monitoring);
  const osd = osdFor(status.state, monitoring);
  const liveExtra = osd.tone === "armed" && status.checkedAt
    ? Math.min(now - new Date(status.checkedAt).getTime(), 30_000)
    : 0;
  const flightTime = formatFlightTime((status.watchMs ?? 0) + Math.max(0, liveExtra));
  const lastCheck = status.checkedAt ? new Date(status.checkedAt).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }) : "--:--:--";

  return (
    <>
      {booting && <Intro onDone={finishBoot} />}

      <main className={`shell tone-${osd.tone}${booting ? " is-booting" : ""}`}>
        <header className="titlebar">
          <span className="title-mark"><DroneGlyph size={18} spinning={osd.tone === "armed"} /></span>
          <span className="title-name">DROPPILOT</span>
          <span className="title-ver">FC 1.2</span>
        </header>

        {/* Visor OSD */}
        <section className="viewfinder" aria-live="polite">
          <div className="scanlines" />
          <span className="corner tl" /><span className="corner tr" />
          <span className="corner bl" /><span className="corner br" />

          <div className="osd-row top">
            <span className="osd-item">
              <span className={`rec ${osd.tone === "armed" ? "on" : ""}`} /> VTX {status.channel ?? "----"}
            </span>
            <span className="osd-item">{monitoring ? "AUTO" : "MANUAL"}</span>
          </div>

          <div className="horizon">
            <span className="tick" /><span className="tick" />
            <div className="crosshair"><span /></div>
            <span className="tick" /><span className="tick" />
          </div>

          <div className="osd-center">
            <div className="osd-word">{osd.word}</div>
            <div className="osd-msg">{status.message}</div>
          </div>

          <div className="osd-row bottom">
            <span className="osd-item"><small>FLY</small> {flightTime}</span>
            <span className="osd-item"><small>CHK</small> {lastCheck}</span>
          </div>
        </section>

        <section className="pilot">
          <span className="label">PILOT</span>
          <strong>{TARGET_ACCOUNT}</strong>
          <span className="label right">BRAWLHALLA · DROPS</span>
        </section>

        <section className="controls">
          <button
            className={`arm ${monitoring ? "is-armed" : ""}`}
            disabled={busy}
            onClick={() => run(() => (monitoring ? window.dropPilot.stopMonitor() : window.dropPilot.startMonitor()))}
          >
            <Power size={15} /> {monitoring ? "DISARM" : "ARM"}
          </button>
          <button disabled={busy} onClick={() => run(() => window.dropPilot.openTwitch())}>
            <MonitorPlay size={15} /> VER TWITCH
          </button>
          <button className="ghost" onClick={() => void window.dropPilot.hideWindow()} title="Seguir en la bandeja">
            <EyeOff size={15} /> A LA BANDEJA
          </button>
          <a className="ghost-link" href="https://www.twitch.tv/drops/inventory" target="_blank" rel="noreferrer">
            <Gift size={14} /> Inventario de Drops <ExternalLink size={12} />
          </a>
        </section>

        <footer>cerrar = bandeja · sin credenciales guardadas</footer>
      </main>
    </>
  );
}
