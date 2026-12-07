import { useState } from "react";
import { ChevronDown, Gift, RefreshCw } from "lucide-react";
import type { DropReward, DropsInventory } from "../shared/types";

function formatMinutes(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

function RewardRow({ reward }: { reward: DropReward }) {
  const detail = reward.claimable
    ? "¡Listo para reclamar!"
    : reward.remainingMinutes !== null && reward.requiredMinutes !== null
      ? `faltan ${formatMinutes(reward.remainingMinutes)} de ${formatMinutes(reward.requiredMinutes)}`
      : "";
  return (
    <li className={`reward ${reward.claimable ? "is-ready" : ""}`}>
      {reward.image ? <img src={reward.image} alt="" loading="lazy" /> : <span className="reward-ph" />}
      <div className="reward-body">
        <div className="reward-top">
          <span className="reward-name" title={reward.name}>{reward.name}</span>
          <span className="reward-pct">{reward.percent}%</span>
        </div>
        <div className="bar"><span style={{ width: `${Math.min(100, reward.percent)}%` }} /></div>
        <div className="reward-detail">{detail}</div>
      </div>
    </li>
  );
}

export function DropsPanel({ drops }: { drops: DropsInventory | null }) {
  const [busy, setBusy] = useState(false);

  async function refresh() {
    setBusy(true);
    try {
      await window.dropPilot.refreshDrops();
    } finally {
      setBusy(false);
    }
  }

  const loading = busy || Boolean(drops?.loading);
  const rewards = drops?.campaigns.flatMap(c => c.rewards) ?? [];
  const ready = rewards.filter(r => r.claimable);
  const updated = drops?.updatedAt
    ? new Date(drops.updatedAt).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", hour12: false })
    : null;

  return (
    <section className="drops">
      <header className="drops-head">
        <span className="label">Drops de Brawlhalla</span>
        {updated && <span className="drops-updated">{updated}</span>}
        <button className="icon-btn" onClick={() => void refresh()} disabled={loading} title="Actualizar">
          <RefreshCw size={14} className={loading ? "spin" : ""} />
        </button>
      </header>

      {ready.length > 0 && (
        <button className="claim-banner" onClick={() => void window.dropPilot.openInventory()}>
          <Gift size={16} />
          <span>{ready.length === 1 ? "1 Drop listo para reclamar" : `${ready.length} Drops listos para reclamar`}</span>
          <strong>Reclamar</strong>
        </button>
      )}

      <div className="drops-scroll">
        {!drops && <p className="drops-empty">{loading ? "Leyendo inventario…" : "Leyendo inventario en cuanto Twitch esté abierto…"}</p>}
        {drops?.error && <p className="drops-empty warn">{drops.error}</p>}
        {drops && !drops.error && drops.campaigns.length === 0 && (
          <p className="drops-empty">No hay campañas de Brawlhalla en curso en tu inventario.</p>
        )}

        {drops?.campaigns.map(campaign => (
          <article key={campaign.id} className="campaign">
            <div className="campaign-head">
              <strong>{campaign.name}</strong>
              {campaign.endsAt && <span>hasta {campaign.endsAt}</span>}
            </div>
            {campaign.needsConnect && (
              <p className="drops-empty warn">Conecta tu cuenta de Brawlhalla en Twitch para recibir estos Drops.</p>
            )}
            <ul className="rewards">
              {[...campaign.rewards]
                .sort((a, b) => Number(b.claimable) - Number(a.claimable) || b.percent - a.percent)
                .map(reward => <RewardRow key={reward.name} reward={reward} />)}
            </ul>
          </article>
        ))}

        {drops && drops.claimed.length > 0 && (
          <details className="claimed">
            <summary>
              <span>Reclamados ({drops.claimed.length})</span>
              <ChevronDown size={14} />
            </summary>
            <ul>
              {drops.claimed.map((item, i) => (
                <li key={`${item.name}-${i}`}>
                  {item.image ? <img src={item.image} alt="" loading="lazy" /> : <span className="reward-ph" />}
                  <span className="claimed-name">{item.name}</span>
                  <span className="claimed-when">{item.when}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </section>
  );
}
