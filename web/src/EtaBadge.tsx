import { AlertTriangle, ArrowRightLeft, CheckCircle2, Clock3 } from "lucide-react";
import { useT } from "./i18n";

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
  const t = useT();
  if (!band) return null;
  const pct = band.on_time_prob !== null && band.on_time_prob !== undefined
    ? Math.round(band.on_time_prob * 100)
    : null;
  const tier = band.risk_tier || "safe";
  const Icon = tier === "high_risk" ? AlertTriangle : tier === "tight" ? Clock3 : CheckCircle2;
  const tierLabel = tier === "high_risk" ? t("eta.tier.high_risk", "High risk") : tier === "tight" ? t("eta.tier.tight", "Tight margin") : t("eta.tier.safe", "High confidence");
  const title = t("eta.range_title", "{low}–{high} min conformal range (±{u} min)", { low: band.eta_low, high: band.eta_high, u: band.uncertainty_min })
    + (pct !== null ? " · " + t("eta.prob_title", "{pct}% on-time probability ({tier})", { pct, tier: tierLabel }) : "");

  return (
    <span
      className={`etaBandPill ${tier}${compact ? " compact" : ""}`}
      title={title}
      aria-label={title}
    >
      <Icon size={compact ? 11 : 13} aria-hidden="true" />
      <span>{band.eta_low}–{band.eta_high}m</span>
      {pct !== null && (
        <span className="etaProbTag">· {t("eta.on_time", "{pct}% on-time", { pct })}</span>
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
  const t = useT();
  if (!advisory) return null;
  const pct = Math.round(advisory.on_time_prob * 100);
  return (
    <article
      className={`deadlineRiskCard ${advisory.risk_tier}`}
      role="region"
      aria-label={t("eta.advisory_aria", "Tight-margin deadline confidence advisory")}
    >
      <div className="deadlineRiskHead">
        <b>
          <AlertTriangle size={15} aria-hidden="true" />
          {t("eta.advisory_title", "Deadline Confidence Advisory")}
        </b>
        <span className={`etaBandPill ${advisory.risk_tier}`}>
          {t("eta.on_time", "{pct}% on-time", { pct })} · {advisory.eta_low}–{advisory.eta_high}m
        </span>
      </div>
      <p className="deadlineRiskMsg">{advisory.message}</p>
      {advisory.safer_swaps.length > 0 && (
        <div className="saferSwapList">
          <small>{t("eta.options", "Higher-confidence (≥85%) options fitting your active rules:")}</small>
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
                    {swPct !== null ? " (" + t("eta.on_time", "{pct}% on-time", { pct: swPct }) + ")" : ""}
                  </small>
                </div>
                <button
                  type="button"
                  className="chipBtn solid"
                  disabled={busy || hasLockedLines}
                  title={hasLockedLines ? t("eta.unlock_first_title", "Unlock pinned cart items before switching.") : t("eta.swap_to", "Swap to {dish}", { dish: sw.name })}
                  onClick={() => onSwap(sw)}
                >
                  <ArrowRightLeft size={13} aria-hidden="true" />
                  {t("eta.swap_safer", "Swap to safer dish")}
                </button>
              </div>
            );
          })}
          {hasLockedLines && (
            <small>{t("eta.unlock_first", "Unlock locked basket items first to apply a safer swap.")}</small>
          )}
        </div>
      )}
    </article>
  );
}
