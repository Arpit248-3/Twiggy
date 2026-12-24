import { AlertTriangle, ArrowRightLeft, CheckCircle2, Clock3 } from "lucide-react";

export type EtaBand = {
  eta_min: number;
  eta_low: number;
  eta_high: number;
  uncertainty_min: number;
  on_time_prob: number | null;
  risk_tier: "safe" | "tight" | "high_risk";
};

export type SaferSwap = {
  dish_id: string;
  name: string;
  restaurant_id: string;
  restaurant_name: string;
  price: number;
  rating: number;
  eta_min: number;
  eta_band: EtaBand;
};

export type DeadlineRiskAdvisory = {
  risk_tier: "safe" | "tight" | "high_risk";
  on_time_prob: number;
  eta_min: number;
  eta_low: number;
  eta_high: number;
  deadline_minutes: number;
  message: string;
  safer_swaps: SaferSwap[];
};

export function EtaBandBadge({ band, compact = false }: { band?: EtaBand | null; compact?: boolean }) {
  if (!band) return null;
  const pct = band.on_time_prob !== null && band.on_time_prob !== undefined
    ? Math.round(band.on_time_prob * 100)
    : null;
  const tier = band.risk_tier || "safe";
  const Icon = tier === "high_risk" ? AlertTriangle : tier === "tight" ? Clock3 : CheckCircle2;
  const tierLabel = tier === "high_risk" ? "High risk" : tier === "tight" ? "Tight margin" : "High confidence";
  const title = `${band.eta_low}–${band.eta_high} min conformal range (±${band.uncertainty_min} min)`
    + (pct !== null ? ` · ${pct}% on-time probability (${tierLabel})` : "");

  return (
    <span
      className={`etaBandPill ${tier}${compact ? " compact" : ""}`}
      title={title}
      aria-label={title}
    >
      <Icon size={compact ? 11 : 13} aria-hidden="true" />
      <span>{band.eta_low}–{band.eta_high}m</span>
      {pct !== null && (
        <span className="etaProbTag">· {pct}% on-time</span>
      )}
    </span>
  );
}

export function DeadlineRiskAdvisoryCard({
  advisory,
  busy,
  hasLockedLines,
  onSwap,
}: {
  advisory?: DeadlineRiskAdvisory | null;
  busy: boolean;
  hasLockedLines?: boolean;
  onSwap: (swap: SaferSwap) => void;
}) {
  if (!advisory) return null;
  const pct = Math.round(advisory.on_time_prob * 100);
  return (
    <article
      className={`deadlineRiskCard ${advisory.risk_tier}`}
      role="region"
      aria-label="Tight-margin deadline confidence advisory"
    >
      <div className="deadlineRiskHead">
        <b>
          <AlertTriangle size={15} aria-hidden="true" />
          Deadline Confidence Advisory
        </b>
        <span className={`etaBandPill ${advisory.risk_tier}`}>
          {pct}% on-time · {advisory.eta_low}–{advisory.eta_high}m
        </span>
      </div>
      <p className="deadlineRiskMsg">{advisory.message}</p>
      {advisory.safer_swaps.length > 0 && (
        <div className="saferSwapList">
          <small>Higher-confidence (&ge;85%) options fitting your active rules:</small>
          {advisory.safer_swaps.map((sw) => {
            const swPct = sw.eta_band?.on_time_prob !== null && sw.eta_band?.on_time_prob !== undefined
              ? Math.round(sw.eta_band.on_time_prob * 100)
              : null;
            return (
              <div key={sw.dish_id} className="saferSwapRow">
                <div className="saferSwapMeta">
                  <strong>{sw.name}</strong>
                  <small>
                    {sw.restaurant_name} · ₹{sw.price} · ★ {sw.rating.toFixed(1)} ·{" "}
                    {sw.eta_band ? `${sw.eta_band.eta_low}–${sw.eta_band.eta_high}m` : `${sw.eta_min}m`}
                    {swPct !== null ? ` (${swPct}% on-time)` : ""}
                  </small>
                </div>
                <button
                  type="button"
                  className="chipBtn solid"
                  disabled={busy || hasLockedLines}
                  title={hasLockedLines ? "Unlock pinned cart items before switching." : `Swap to ${sw.name}`}
                  onClick={() => onSwap(sw)}
                >
                  <ArrowRightLeft size={13} aria-hidden="true" />
                  Swap to safer dish
                </button>
              </div>
            );
          })}
          {hasLockedLines && (
            <small>Unlock locked basket items first to apply a safer swap.</small>
          )}
        </div>
      )}
    </article>
  );
}
