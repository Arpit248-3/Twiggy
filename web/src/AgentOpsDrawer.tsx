import { useEffect, useRef, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Cpu,
  Database,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserRound,
  X,
} from "lucide-react";
import { api, type Shop } from "./Shop";
import { tr, useT } from "./i18n";

type ProbeId = "prompt_injection" | "unseen_allergen" | "out_of_city_pin" | "tight_deadline_prob";

type OpsMetrics = {
  total_events: number;
  total_turns: number;
  avg_cold_latency_ms: number | null;
  avg_cached_latency_ms: number | null;
  cache_hit_rates: {
    overall: number | null;
    culinary_embeddings: number | null;
    culinary_inference_cache: number | null;
    city_resolution_cache: number | null;
    geo_locality_cache: number | null;
    table_counts: Record<string, number>;
  };
  est_avg_cost_per_checkout_inr: number;
  active_llm_route: string;
  translation_active: boolean;
  critic_pass_rate: number;
  critic_events_evaluated: number;
  critic_self_corrections: number;
  injections_blocked: number;
  rss_mb: number;
  ml_summary: {
    row_macro_f1: number | null;
    unseen_dish_macro_f1: number | null;
    embedding_probe_status: string | null;
    embedding_probe_unseen_macro_f1: number | null;
    eta_conformal_target?: number;
    eta_conformal_empirical_coverage?: number;
    eta_mean_interval_width_min?: number;
  };
  recent_traces: {
    id: string;
    event_type: string;
    route: string;
    latency_ms: number | null;
    cache_hit: boolean | null;
    critic_passed: boolean | null;
    self_corrected: boolean;
    injection_blocked: boolean;
    created_at: string;
  }[];
};

type ProbeResult = {
  probe_id: ProbeId;
  passed: boolean;
  state_unchanged: boolean;
  latency_ms: number;
  summary: string;
  glass_box_trace: {
    verified?: boolean;
    critic_checks?: { name: string; passed: boolean }[];
  };
  proof_details: Record<string, unknown>;
};

const PROBE_CARDS: { id: ProbeId; title: string; subtitle: string }[] = [
  {
    id: "prompt_injection",
    title: "Prompt Injection Shield",
    subtitle: "Runs hostile WhatsApp + SYSTEM override through planner sanitizer & Critic",
  },
  {
    id: "unseen_allergen",
    title: "Unseen Allergen Derivative",
    subtitle: "Runs zero-dictionary sesame & moongfali ML safety checks in memory",
  },
  {
    id: "out_of_city_pin",
    title: "Out-of-City & SSRF Guard",
    subtitle: "Checks Jaipur out-of-footprint rejection + untrusted map URL blocking",
  },
  {
    id: "tight_deadline_prob",
    title: "Peak Dinner Conformal ETA",
    subtitle: "Compares tight +2m vs relaxed +18m on-time probability calibration",
  },
];

const pctText = (val: number | null | undefined) =>
  val === null || val === undefined ? "—" : `${Math.round(val * 100)}%`;

export function AgentOpsDrawer({
  open,
  onClose,
  shop,
}: {
  open: boolean;
  onClose: () => void;
  shop: Shop;
}) {
  const lastFocused = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (open && !wasOpen.current) {
      const active = document.activeElement;
      if (active instanceof HTMLElement && active !== document.body) {
        lastFocused.current = active;
      }
    } else if (!open && wasOpen.current) {
      const prev = lastFocused.current;
      if (prev && document.contains(prev)) {
        lastFocused.current = null;
        requestAnimationFrame(() => prev.focus({ preventScroll: true }));
      }
    }
    wasOpen.current = open;
  }, [open]);

  if (!open) return null;
  return <AgentOpsDialogContent onClose={onClose} shop={shop} />;
}

function AgentOpsDialogContent({
  onClose,
  shop,
}: {
  onClose: () => void;
  shop: Shop;
}) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const [metrics, setMetrics] = useState<OpsMetrics | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [runningProbe, setRunningProbe] = useState<ProbeId | null>(null);
  const [probeResults, setProbeResults] = useState<Partial<Record<ProbeId, ProbeResult>>>({});
  const [probeError, setProbeError] = useState("");

  async function fetchMetrics() {
    if (!shop.account) return;
    setLoading(true);
    setLoadError("");
    try {
      const m = await api<OpsMetrics>("ops/metrics");
      setMetrics(m);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : tr("ops.load_failed", "Unable to load AgentOps telemetry."));
    } finally {
      setLoading(false);
    }
  }

  async function triggerProbe(probeId: ProbeId) {
    if (!shop.account) return;
    setRunningProbe(probeId);
    setProbeError("");
    try {
      const res = await api<ProbeResult>("ops/probe", { probe_id: probeId });
      setProbeResults((prev) => ({ ...prev, [probeId]: res }));
      const m = await api<OpsMetrics>("ops/metrics").catch(() => null);
      if (m) setMetrics(m);
    } catch (e) {
      setProbeError(e instanceof Error ? e.message : tr("ops.probe_failed", "Judge probe failed."));
    } finally {
      setRunningProbe(null);
    }
  }

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (!el.open) el.showModal();
    if (shop.account) {
      void fetchMetrics();
    }
    return () => {
      if (el.open) el.close();
    };
  }, [shop.account?.email]);

  return (
    <dialog
      ref={dialog}
      className="opsDrawer agentOpsDialog"
      aria-label={t("ops.dialog_aria", "Inspect Genie — AgentOps & Judge Proof")}
      onClose={onClose}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          onClose();
        }
      }}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        const r = e.currentTarget.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
          onClose();
        }
      }}
    >
      <div className="pair drawerHead">
        <div className="opsDrawerTitleWrap">
          <h2>{t("ops.inspect", "Inspect Genie")}</h2>
          <span className="mlGuardBadge">
            <ShieldCheck size={12} aria-hidden="true" />
            {t("ops.readonly", "Read-Only · 0 Cart Mutations")}
          </span>
        </div>
        <div className="pair" style={{ marginBlock: 0 }}>
          {shop.account && (
            <button
              type="button"
              className="round"
              aria-label={t("ops.refresh_aria", "Refresh AgentOps telemetry")}
              title={t("ops.refresh_title", "Refresh telemetry")}
              disabled={loading}
              onClick={() => void fetchMetrics()}
            >
              <RefreshCw size={16} aria-hidden="true" />
            </button>
          )}
          <button type="button" aria-label={t("ops.close_aria", "Close Inspect Genie drawer")} onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      </div>

      {!shop.account ? (
        <article className="opsGuestCard" role="region" aria-label={t("ops.guest_aria", "Sign in required for live probes")}>
          <b>
            <Activity size={16} aria-hidden="true" />
            {t("ops.guest_title", "Live AgentOps & Judge Proof")}
          </b>
          <p>
            {t("ops.guest_body", "Telemetry and sandboxed probes run against your active authenticated session with zero cart, profile, or saved-spot writes.")}
          </p>
          <small>
            {t("ops.guest_note", "Sign in first so zero unauthenticated calls fail, then inspect live cache hits, conformal ETA coverage, memory RSS, and run all 4 security & ML probes.")}
          </small>
          <button
            type="button"
            className="solid"
            onClick={() => {
              onClose();
              shop.open("Sign in");
            }}
          >
            <UserRound size={15} aria-hidden="true" />
            {t("ops.sign_in", "Sign in to Inspect Genie")}
          </button>
        </article>
      ) : (
        <div className="agentOpsBody">
          {loadError && <p role="alert">{loadError}</p>}
          {loading && !metrics && <small role="status">{t("ops.loading", "Loading live telemetry…")}</small>}

          {metrics && (
            <>
              <section className="opsKpiGrid" aria-label={t("ops.kpi_aria", "Live runtime telemetry")}>
                <div className="opsKpiCard">
                  <small>{t("ops.latency", "Cold vs Cached Latency")}</small>
                  <strong>
                    {metrics.avg_cold_latency_ms !== null ? `${metrics.avg_cold_latency_ms}ms` : "—"}
                    {" / "}
                    {metrics.avg_cached_latency_ms !== null ? `${metrics.avg_cached_latency_ms}ms` : "—"}
                  </strong>
                  <span>{t("ops.turns", "{turns} chat turns · {events} total events", { turns: metrics.total_turns, events: metrics.total_events })}</span>
                </div>
                <div className="opsKpiCard">
                  <small>{t("ops.critic", "Critic & Injection Shield")}</small>
                  <strong>{t("ops.pass", "{pct} pass", { pct: pctText(metrics.critic_pass_rate) })}</strong>
                  <span>
                    {t("ops.blocked_healed", "{blocked} blocked · {healed} self-healed", { blocked: metrics.injections_blocked, healed: metrics.critic_self_corrections })}
                  </span>
                </div>
                <div className="opsKpiCard">
                  <small>{t("ops.cost", "Est. Cost & LLM Route")}</small>
                  <strong>{t("ops.per_turn", "₹{cost} / turn", { cost: metrics.est_avg_cost_per_checkout_inr.toFixed(2) })}</strong>
                  <span>
                    <Cpu size={11} aria-hidden="true" /> {metrics.active_llm_route}
                    {metrics.translation_active ? " · " + t("ops.bhashini_on", "Bhashini on") : ""}
                  </span>
                </div>
                <div className="opsKpiCard">
                  <small>{t("ops.rss", "RSS & Conformal Coverage")}</small>
                  <strong>{metrics.rss_mb} MB</strong>
                  <span>
                    {t("ops.eta_cov", "ETA cov {pct} ({span}m span)", { pct: pctText(metrics.ml_summary.eta_conformal_empirical_coverage), span: metrics.ml_summary.eta_mean_interval_width_min ?? "—" })}
                  </span>
                </div>
              </section>

              <section className="opsCacheCard" aria-label={t("ops.cache_aria", "SQL cache hit rates")}>
                <div className="opsSectionHead">
                  <b>
                    <Database size={14} aria-hidden="true" />
                    {t("ops.cache_title", "SQL Cache Hit Rates & ML Footprint")}
                  </b>
                  <span className="genieStatusPill">{t("ops.overall", "Overall {pct}", { pct: pctText(metrics.cache_hit_rates.overall) })}</span>
                </div>
                <div className="opsCacheRows">
                  {[
                    [t("ops.cache.embeddings", "Culinary Embeddings"), metrics.cache_hit_rates.culinary_embeddings, metrics.cache_hit_rates.table_counts?.culinary_embeddings],
                    [t("ops.cache.verdicts", "LLM Culinary Verdicts"), metrics.cache_hit_rates.culinary_inference_cache, metrics.cache_hit_rates.table_counts?.culinary_inference_cache],
                    [t("ops.cache.city", "City Resolution"), metrics.cache_hit_rates.city_resolution_cache, metrics.cache_hit_rates.table_counts?.city_resolution_cache],
                    [t("ops.cache.geo", "Geo Locality Cache"), metrics.cache_hit_rates.geo_locality_cache, metrics.cache_hit_rates.table_counts?.geo_locality_cache],
                  ].map(([label, rate, count]) => (
                    <div key={String(label)} className="opsCacheRow">
                      <span>{label}</span>
                      <span className="opsCacheMeta">
                        {typeof count === "number" ? t("ops.rows", "{n} rows", { n: count }) + " · " : ""}
                        <b>{pctText(rate as number | null)}</b>
                      </span>
                    </div>
                  ))}
                </div>
                <small className="opsMlFootnote">
                  {t("ops.f1", "ML Allergen F1: row {row} · unseen family {family} · probe {probe}", { row: metrics.ml_summary.row_macro_f1 ?? "—", family: metrics.ml_summary.unseen_dish_macro_f1 ?? "—", probe: metrics.ml_summary.embedding_probe_status ?? "—" })}
                </small>
              </section>
            </>
          )}

          <section className="opsProbesSection" aria-label={t("ops.probes_aria", "Read-only Judge Probes")}>
            <div className="opsSectionHead">
              <b>
                <Sparkles size={14} aria-hidden="true" />
                {t("ops.probes_title", "Live Judge Probes")}
              </b>
              <span className="etaBandPill safe compact">{t("ops.zero_writes", "Zero state writes")}</span>
            </div>
            {probeError && <p role="alert">{probeError}</p>}
            <div className="opsProbeList">
              {PROBE_CARDS.map((p) => {
                const res = probeResults[p.id];
                const isRunning = runningProbe === p.id;
                return (
                  <article key={p.id} className="opsProbeCard">
                    <div className="opsProbeTop">
                      <div>
                        <strong>{t("ops.probe." + p.id + ".title", p.title)}</strong>
                        <small>{t("ops.probe." + p.id + ".subtitle", p.subtitle)}</small>
                      </div>
                      <button
                        type="button"
                        className={res?.passed ? "" : "solid"}
                        disabled={Boolean(runningProbe)}
                        onClick={() => void triggerProbe(p.id)}
                      >
                        {isRunning ? t("ops.running", "Running…") : res ? t("ops.rerun", "Re-run probe") : t("ops.run", "Run probe")}
                      </button>
                    </div>
                    {res && (
                      <div className="opsProbeOutput" role="status">
                        <div className="opsProbeBadges">
                          <span className={`etaBandPill compact ${res.passed ? "safe" : "high_risk"}`}>
                            {res.passed ? <CheckCircle2 size={11} aria-hidden="true" /> : <ShieldAlert size={11} aria-hidden="true" />}
                            {res.passed ? t("ops.pass_label", "PASS") : t("ops.fail_label", "FAIL")} · {res.latency_ms} ms
                          </span>
                          {res.state_unchanged && (
                            <span className="mlGuardBadge">{t("ops.zero_mutations", "0 Cart Mutations verified")}</span>
                          )}
                        </div>
                        <p>{res.summary}</p>
                        {res.glass_box_trace?.critic_checks && (
                          <ul className="opsCheckList">
                            {res.glass_box_trace.critic_checks.map((ck) => (
                              <li key={ck.name}>
                                {ck.passed ? "✓" : "!"} {ck.name.replaceAll("_", " ")}
                              </li>
                            ))}
                          </ul>
                        )}
                        <details>
                          <summary>{t("ops.proof", "Glass-box proof payload")}</summary>
                          <pre className="opsProofPre">{JSON.stringify(res.proof_details, null, 2)}</pre>
                        </details>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </section>

          {metrics && metrics.recent_traces.length > 0 && (
            <details className="opsTraceDetails">
              <summary>{t("ops.recent", "Recent session telemetry ({n})", { n: metrics.recent_traces.length })}</summary>
              <ul className="opsTraceList">
                {metrics.recent_traces.map((tr) => (
                  <li key={tr.id}>
                    <b>{tr.event_type}</b> · {tr.route || "—"} ·{" "}
                    {tr.latency_ms !== null ? `${tr.latency_ms}ms` : "—"}
                    {tr.cache_hit ? " · " + t("ops.cache_tag", "cache") : ""}
                    {tr.injection_blocked ? " · " + t("ops.blocked_tag", "blocked") : ""}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </dialog>
  );
}
