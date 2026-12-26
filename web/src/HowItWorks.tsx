// "How it works": a visual, interactive explainer of the real request pipeline.
//
// Everything stated here is checked against the backend (app/genie.py, app/catalogue.py,
// app/orders.py, app/voice_intent.py) and the README. Nothing on this page calls the server:
// the walkthrough shows call shapes, and the safety demo is a labelled client-side illustration
// that mirrors the order of `restrictions_detailed` in app/catalogue.py.
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  Ban,
  Bike,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Copy,
  Info,
  KeyRound,
  MessageSquareText,
  Mic,
  Pause,
  Play,
  Plug,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  UserRound,
  Wrench,
} from "lucide-react";
import { useT } from "./i18n";
import { angleURL, type Theme } from "./themes";
import { AnimatedScooter } from "./ThemeAccents";
import { foodUrl } from "./Kitchen";
import "./howItWorks.css";

type T = ReturnType<typeof useT>;

/** Time each step stays on screen while the walkthrough plays. */
const STEP_MS = 4200;
const STEPS = 6;
const NODE_ICONS = [UserRound, Sparkles, Wrench, ShieldCheck, KeyRound, Bike];

/** The app's motion switch: `data-motion` wins, the OS setting is the default. */
function readStill() {
  const mode = document.documentElement.dataset.motion;
  if (mode === "off") return true;
  if (mode === "on") return false;
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}
function useStill() {
  const [still, setStill] = useState(readStill);
  useEffect(() => {
    const sync = () => setStill(readStill());
    const watcher = new MutationObserver(sync);
    watcher.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    media.addEventListener("change", sync);
    sync();
    return () => {
      watcher.disconnect();
      media.removeEventListener("change", sync);
    };
  }, []);
  return still;
}

/** This component stays mounted inside a closed <dialog>; timers must only run while it is open. */
function useDialogOpen(ref: { current: HTMLElement | null }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const dialog = ref.current?.closest("dialog");
    if (!dialog) {
      setOpen(true);
      return;
    }
    const sync = () => setOpen(dialog.open);
    sync();
    const watcher = new MutationObserver(sync);
    watcher.observe(dialog, { attributes: true, attributeFilter: ["open"] });
    return () => watcher.disconnect();
  }, [ref]);
  return open;
}

export function HowItWorks({
  onAskGenie,
  onStartVoice,
  onBrowse,
  theme,
}: {
  onAskGenie(text: string): void;
  onStartVoice?: () => void;
  onBrowse(): void;
  theme: Theme;
}) {
  const t = useT();
  const root = useRef<HTMLDivElement>(null);
  const open = useDialogOpen(root);
  const still = useStill();
  return (
    <div className="hiw" ref={root}>
      <HeroStrip t={t} theme={theme} />
      <Flow t={t} open={open} still={still} />
      <SafetyDemo t={t} />
      <Ways t={t} onAskGenie={onAskGenie} onStartVoice={onStartVoice} />
      <TryThese t={t} onAskGenie={onAskGenie} />
      <div className="hiwNotes">
        <Info size={18} aria-hidden="true" />
        <ul>
          <li>{t("how.note_sim", "Delivery and payment are simulated: no real money moves and no courier is dispatched.")}</li>
          <li>{t("how.note_allergen", "Allergen labels come from the sample data. Kitchen cross-contact is unknown.")}</li>
          <li>{t("how.note_voice", "Voice needs Chrome or Edge on a computer.")}</li>
        </ul>
        <button type="button" className="hiwBtn primary" onClick={onBrowse}>
          {t("how.browse", "Browse dishes")} <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function HeroStrip({ t, theme }: { t: T; theme: Theme }) {
  return (
    <section className="hiwHero" aria-label={t("how.hero_label", "What Twiggy Genie is")}>
      <div className="hiwHeroText">
        <span className="hiwKicker">
          <Sparkles size={14} aria-hidden="true" /> {t("how.hero_kicker", "An AI agent with guardrails")}
        </span>
        <p className="hiwLead">
          {t("how.hero_a", "Tell Genie what you feel like eating, by typing or by voice. It finds the food and builds your cart with eight MCP tools, while")}{" "}
          <em>{t("how.hero_b", "server code, not the model,")}</em>{" "}
          {t("how.hero_c", "enforces your diet, allergens and budget. Nothing is ordered until you say yes.")}
        </p>
        <ul className="hiwStats">
          <li>
            <b>8</b> {t("how.stat_tools", "MCP tools")}
          </li>
          <li>
            <b>2</b> {t("how.stat_approvals", "approvals above ₹2,000")}
          </li>
          <li>
            <b>0</b> {t("how.stat_orders", "orders without your yes")}
          </li>
        </ul>
      </div>
      <div className="hiwHeroArt" aria-hidden="true">
        <span className="hiwHalo" />
        <img className="hiwDish" src={angleURL(theme, 0)} alt="" loading="lazy" decoding="async" />
        <img className="hiwOrbit o1" src={foodUrl("masala dosa", true)} alt="" loading="lazy" decoding="async" />
        <img className="hiwOrbit o2" src={foodUrl("paneer biryani", true)} alt="" loading="lazy" decoding="async" />
        <img className="hiwOrbit o3" src={foodUrl("gulab jamun", true)} alt="" loading="lazy" decoding="async" />
        <span className="hiwRide">
          <AnimatedScooter compact />
        </span>
      </div>
    </section>
  );
}

type Segment = { x1: number; y1: number; x2: number; y2: number };

function Flow({ t, open, still }: { t: T; open: boolean; still: boolean }) {
  const uid = useId();
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [finished, setFinished] = useState(false);
  const [travel, setTravel] = useState<{ segment: number; seq: number } | null>(null);
  const [wires, setWires] = useState<{ w: number; h: number; segments: Segment[] }>({ w: 0, h: 0, segments: [] });
  const flow = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const nodes = useRef<(HTMLButtonElement | null)[]>([]);
  const seq = useRef(0);
  const hover = useRef(0);
  const follow = useRef(false);

  const names = [
    t("how.n1_title", "You"),
    t("how.n2_title", "Genie agent"),
    t("how.n3_title", "8 MCP tools"),
    t("how.n4_title", "Guardrails in code"),
    t("how.n5_title", "Confirmation id"),
    t("how.n6_title", "Delivery tracking"),
  ];
  const subs = [
    t("how.n1_sub", "Type or speak"),
    t("how.n2_sub", "The model plans, code decides"),
    t("how.n3_sub", "Search, menu, cart, order"),
    t("how.n4_sub", "Diet, allergens, budget"),
    t("how.n5_sub", "Preview, your yes, then place"),
    t("how.n6_sub", "Simulated, stage by stage"),
  ];

  function go(next: number) {
    const target = Math.max(0, Math.min(STEPS - 1, next));
    setTravel(target === active + 1 ? { segment: active, seq: ++seq.current } : null);
    setActive(target);
  }
  /** A person choosing a step takes over from the walkthrough. */
  function choose(next: number) {
    setPlaying(false);
    setFinished(false);
    go(next);
  }

  // Start the walkthrough each time the dialog opens, unless motion is off.
  useEffect(() => {
    follow.current = false;
    setTravel(null);
    setFinished(false);
    setActive(0);
    setPlaying(open && !readStill());
  }, [open]);
  useEffect(() => {
    if (still) setPlaying(false);
  }, [still]);
  useEffect(() => {
    if (!playing || !open || still) return;
    const timer = window.setTimeout(() => {
      if (active >= STEPS - 1) {
        setPlaying(false);
        setFinished(true);
      } else go(active + 1);
    }, STEP_MS);
    return () => window.clearTimeout(timer);
  }, [playing, open, still, active]);
  // On a phone the explanation sits under the active step: keep it in view once the person pressed play.
  useEffect(() => {
    if (playing && follow.current) panel.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [active, playing]);
  useEffect(() => () => window.clearTimeout(hover.current), []);

  // Connectors are drawn from the laid-out boxes, so they stay true in every layout
  // (two rows on a desktop, one column on a phone). offset* ignores the dialog's opening scale.
  const measure = useCallback(() => {
    const box = flow.current;
    if (!box || !box.offsetWidth) return;
    const rects = nodes.current.slice(0, STEPS).map((el) =>
      el ? { l: el.offsetLeft, t: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight } : null,
    );
    const segments: Segment[] = [];
    for (let i = 0; i + 1 < rects.length; i++) {
      const a = rects[i];
      const b = rects[i + 1];
      if (!a || !b) return;
      const ay = a.t + a.h / 2;
      const by = b.t + b.h / 2;
      if (Math.abs(ay - by) < Math.min(a.h, b.h) / 2) {
        const y = Math.round((ay + by) / 2);
        segments.push(b.l >= a.l ? { x1: a.l + a.w, y1: y, x2: b.l, y2: y } : { x1: a.l, y1: y, x2: b.l + b.w, y2: y });
      } else {
        const column = Math.abs(a.l - b.l) < 2 && Math.abs(a.w - b.w) < 2 && a.w > 280;
        const x = Math.round(column ? a.l + 36 : (Math.max(a.l, b.l) + Math.min(a.l + a.w, b.l + b.w)) / 2);
        segments.push(b.t >= a.t ? { x1: x, y1: a.t + a.h, x2: x, y2: b.t } : { x1: x, y1: a.t, x2: x, y2: b.t + b.h });
      }
    }
    const next = { w: box.offsetWidth, h: box.offsetHeight, segments };
    setWires((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
  }, []);
  useLayoutEffect(measure, [measure, active, open]);
  useEffect(() => {
    const box = flow.current;
    if (!box || typeof ResizeObserver === "undefined") return;
    const watcher = new ResizeObserver(measure);
    watcher.observe(box);
    nodes.current.forEach((el) => el && watcher.observe(el));
    return () => watcher.disconnect();
  }, [measure]);

  function keys(e: KeyboardEvent<HTMLDivElement>) {
    const move =
      e.key === "ArrowRight" || e.key === "ArrowDown"
        ? active + 1
        : e.key === "ArrowLeft" || e.key === "ArrowUp"
          ? active - 1
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? STEPS - 1
              : -1;
    if (move < 0 || move >= STEPS) return;
    e.preventDefault();
    choose(move);
    nodes.current[move]?.focus();
  }
  function togglePlay() {
    if (playing) {
      setPlaying(false);
      return;
    }
    follow.current = true;
    setFinished(false);
    if (finished || active >= STEPS - 1) {
      setTravel(null);
      setActive(0);
    }
    setPlaying(true);
  }

  const travelling = travel && !still ? wires.segments[travel.segment] : undefined;
  const Icon = NODE_ICONS[active];
  return (
    <section className="hiwSection" aria-labelledby={uid + "flow"}>
      <div className="hiwHead">
        <h3 id={uid + "flow"}>
          {t("how.flow_title_a", "One request,")} <em>{t("how.flow_title_b", "start to finish")}</em>
        </h3>
        <div className="hiwControls">
          <button
            type="button"
            className="hiwBtn icon"
            onClick={() => choose(active - 1)}
            disabled={active === 0}
            aria-label={t("how.prev", "Previous step")}
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          {still ? (
            <span className="hiwStillNote">{t("how.still", "Motion is off. Step through with the arrows.")}</span>
          ) : (
            <button type="button" className="hiwBtn primary" onClick={togglePlay} aria-pressed={playing}>
              {playing ? <Pause size={16} aria-hidden="true" /> : finished ? <RotateCcw size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
              {playing ? t("how.pause", "Pause") : finished ? t("how.replay", "Replay") : t("how.play", "Walk me through it")}
            </button>
          )}
          <button
            type="button"
            className="hiwBtn icon"
            onClick={() => choose(active + 1)}
            disabled={active === STEPS - 1}
            aria-label={t("how.next", "Next step")}
          >
            <ChevronRight size={18} aria-hidden="true" />
          </button>
          <span className="hiwCount">{t("how.step_of", "Step {n} of {total}", { n: active + 1, total: STEPS })}</span>
        </div>
      </div>
      <div className="hiwFlow" ref={flow} style={{ "--hiwActive": active } as CSSProperties}>
        <svg className="hiwWires" width={wires.w} height={wires.h} aria-hidden="true" focusable="false">
          {wires.segments.map((s, i) => {
            const angle = (Math.atan2(s.y2 - s.y1, s.x2 - s.x1) * 180) / Math.PI;
            return (
              <g key={i} className={"hiwWire" + (i < active ? " done" : "") + (!still && travel?.segment === i && i === active - 1 ? " live" : "")}>
                <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} />
                <path d="M-7 -4.5 L0 0 L-7 4.5" transform={`translate(${s.x2} ${s.y2}) rotate(${angle})`} />
              </g>
            );
          })}
          {travelling && travel && (
            <g
              key={travel.seq}
              className="hiwPacket"
              style={
                {
                  "--x1": travelling.x1 + "px",
                  "--y1": travelling.y1 + "px",
                  "--x2": travelling.x2 + "px",
                  "--y2": travelling.y2 + "px",
                } as CSSProperties
              }
            >
              <circle r="11" />
              <circle r="5" />
            </g>
          )}
        </svg>
        <div className="hiwDeck">
          <p className="hiwAsk">
            <span>{t("how.example_label", "Example request")}</span>
            {t("how.example_text", "“Order something spicy under ₹300 in 30 minutes, no peanuts”")}
          </p>
        </div>
        <div className="hiwNodes" role="tablist" aria-label={t("how.flow_label", "Steps of one request")} onKeyDown={keys}>
          {names.map((name, i) => {
            const NodeIcon = NODE_ICONS[i];
            return (
              <button
                key={i}
                type="button"
                role="tab"
                id={uid + "tab" + i}
                aria-selected={i === active}
                aria-controls={uid + "panel"}
                tabIndex={i === active ? 0 : -1}
                className={"hiwNode" + (i === active ? " on" : i < active ? " done" : "")}
                style={{ "--i": i } as CSSProperties}
                ref={(el) => {
                  nodes.current[i] = el;
                }}
                onClick={() => choose(i)}
                onFocus={() => {
                  if (i !== active) choose(i);
                }}
                onPointerEnter={(e) => {
                  if (e.pointerType !== "mouse" || i === active) return;
                  window.clearTimeout(hover.current);
                  hover.current = window.setTimeout(() => choose(i), 220);
                }}
                onPointerLeave={() => window.clearTimeout(hover.current)}
              >
                <span className="hiwNodeIcon">
                  <NodeIcon size={22} aria-hidden="true" />
                  <i>{i + 1}</i>
                </span>
                <span className="hiwNodeText">
                  <b>{name}</b>
                  <small>{subs[i]}</small>
                </span>
              </button>
            );
          })}
        </div>
        <div className="hiwTrace">
          <span>{t("how.in_example", "In the example")}</span>
          <div key={"trace" + active}>
            <StepExample t={t} step={active} />
          </div>
        </div>
        <p className="hiwHint">{t("how.flow_hint", "Pick a step, or use the arrow keys, to see what happens there.")}</p>
        <div className="hiwPanel" role="tabpanel" id={uid + "panel"} aria-labelledby={uid + "tab" + active} tabIndex={0} ref={panel}>
          {playing && <span key={"bar" + active} className="hiwProgress" style={{ animationDuration: STEP_MS + "ms" }} aria-hidden="true" />}
          <div key={"body" + active} className="hiwPanelBody">
            <div className="hiwPanelHead">
              <span className="hiwPanelIcon">
                <Icon size={22} aria-hidden="true" />
              </span>
              <div>
                <small>{t("how.step_of", "Step {n} of {total}", { n: active + 1, total: STEPS })}</small>
                <h4>{names[active]}</h4>
              </div>
            </div>
            <StepBody t={t} step={active} />
          </div>
        </div>
      </div>
    </section>
  );
}

function Points({ items }: { items: ReactNode[] }) {
  return (
    <ul className="hiwPoints">
      {items.map((item, i) => (
        <li key={i}>
          <Check size={15} aria-hidden="true" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}
/** What happens to the example request at each step: call shapes only, never results. */
function StepExample({ t, step }: { t: T; step: number }) {
  if (step === 0) return <>{t("how.p1_ex", "One sentence carries four limits: spicy, under ₹300, within 30 minutes, no peanuts.")}</>;
  if (step === 1)
    return (
      <span className="hiwTags">
        <code>{t("how.p2_ex_budget", "total under ₹300")}</code>
        <code>{t("how.p2_ex_eta", "ETA ≤ 30 min")}</code>
        <code>{t("how.p2_ex_spice", "spice ≥ 4 of 5")}</code>
        <code>{t("how.p2_ex_allergen", "exclude peanut")}</code>
      </span>
    );
  if (step === 2)
    return (
      <>
        <span className="hiwChain">
          <code>search_restaurants</code>
          <ChevronRight size={14} aria-hidden="true" />
          <code>add_to_cart</code>
          <ChevronRight size={14} aria-hidden="true" />
          <code>preview_order</code>
        </span>
        {t("how.p3_ex", "The typical calls for an order like this.")}
      </>
    );
  if (step === 3) return <>{t("how.p4_ex", "A dish labelled with peanut comes back blocked as “Excluded allergen”.")}</>;
  if (step === 4) return <>{t("how.p5_ex", "Genie shows the review card with the total and ETA, then waits. The id itself never appears in the chat.")}</>;
  return <>{t("how.p6_ex", "The order moves from PLACED to DELIVERED on a simulated clock. No courier is dispatched.")}</>;
}

type Caller = "model" | "you" | "client";
const CALLER_ICONS = { model: Sparkles, you: KeyRound, client: UserRound };

function StepBody({ t, step }: { t: T; step: number }) {
  if (step === 0)
    return (
      <>
        <p>{t("how.p1_lead", "Say it the way you would to a friend, in English, Hinglish or a mix. Type it in the Ask Genie bar, or wake the voice agent with “Hey Genie”.")}</p>
        <Points
          items={[
            t("how.p1_a", "Your saved diet, allergens, budget and delivery pin travel with every request."),
            t("how.p1_b", "Guests can browse menus. Ordering needs a signed-in account."),
          ]}
        />
      </>
    );
  if (step === 1)
    return (
      <>
        <p>{t("how.p2_lead", "Genie is a bounded tool-calling agent. The language model proposes the next step; server code decides what is allowed.")}</p>
        <Points
          items={[
            t("how.p2_a", "The server reads the limits out of your sentence. A new price replaces the old one, never above your saved budget. Loosening a diet or removing an allergy needs your yes."),
            t("how.p2_b", "The model proposes function calls from a fixed list. It cannot place an order and never calculates a price or an ETA."),
            t("how.p2_c", "If the request is unclear, Genie asks one question and changes nothing."),
          ]}
        />
      </>
    );
  if (step === 2) {
    const tools: [string, string, Caller][] = [
      ["search_restaurants", t("how.tool_search", "Open kitchens, eligible dishes"), "model"],
      ["get_menu", t("how.tool_menu", "One kitchen's full menu"), "model"],
      ["add_to_cart", t("how.tool_add", "Add a dish, one kitchen per cart"), "model"],
      ["view_cart", t("how.tool_view", "Lines, total and ETA"), "model"],
      ["preview_order", t("how.tool_preview", "Single-use confirmation id"), "model"],
      ["place_order", t("how.tool_place", "Place the order with that id"), "you"],
      ["track_order", t("how.tool_track", "Current delivery stage"), "client"],
      ["cancel_order", t("how.tool_cancel", "Only before preparing starts"), "client"],
    ];
    const who: Record<Caller, string> = {
      model: t("how.who_model", "Genie's model may call it"),
      you: t("how.who_you", "Server calls it, only after your yes"),
      client: t("how.who_client", "You, or your own MCP client"),
    };
    return (
      <>
        <p>{t("how.p3_lead", "Every food, price and cart fact comes from a tool call over the real /mcp endpoint, the same one outside MCP clients use.")}</p>
        <ul className="hiwTools">
          {tools.map(([name, purpose, caller]) => {
            const CallerIcon = CALLER_ICONS[caller];
            return (
              <li key={name} data-who={caller}>
                <CallerIcon size={15} aria-hidden="true" />
                <code>{name}</code>
                <span>{purpose}</span>
                <i className="hiwSr">{who[caller]}</i>
              </li>
            );
          })}
        </ul>
        <ul className="hiwLegend" aria-hidden="true">
          {(["model", "you", "client"] as Caller[]).map((caller) => {
            const CallerIcon = CALLER_ICONS[caller];
            return (
              <li key={caller} data-who={caller}>
                <CallerIcon size={14} /> {who[caller]}
              </li>
            );
          })}
        </ul>
      </>
    );
  }
  if (step === 3) {
    const rules: [string, string][] = [
      [t("how.g_diet", "Diet"), t("how.g_diet_d", "A dish outside your diet is blocked.")],
      [t("how.g_allergen", "Allergens"), t("how.g_allergen_d", "A labelled allergen you exclude blocks the dish.")],
      [t("how.g_budget", "Budget"), t("how.g_budget_d", "Totals are computed by the server, never the model.")],
      [t("how.g_second", "₹2,000 second approval"), t("how.g_second_d", "A total above ₹2,000 needs a second, separate yes.")],
      [t("how.g_closed", "Closed kitchens"), t("how.g_closed_d", "Refused when you add and again at checkout.")],
      [t("how.g_inject", "Injected restaurant text"), t("how.g_inject_d", "Restaurant descriptions never reach the model.")],
    ];
    return (
      <>
        <p>{t("how.p4_lead", "The rules live in server code and run on every tool call, whoever is calling: Genie, the app, or an outside MCP client.")}</p>
        <ul className="hiwRules">
          {rules.map(([name, detail]) => (
            <li key={name}>
              <ShieldCheck size={16} aria-hidden="true" />
              <span>
                <b>{name}</b>
                {detail}
              </span>
            </li>
          ))}
        </ul>
      </>
    );
  }
  if (step === 4)
    return (
      <>
        <p>{t("how.p5_lead", "Ordering is three separate steps, and the model can only do the first.")}</p>
        <ol className="hiwSeq">
          <li>
            <code>preview_order</code>
            <span>{t("how.p5_a", "Returns a confirmation id bound to your cart, prices and address. Single use, valid for 5 minutes.")}</span>
          </li>
          <li>
            <b>{t("how.p5_yes", "Your explicit yes")}</b>
            <span>{t("how.p5_b", "The Approve button, or exactly “yes”, “confirm” or “haan”. By voice, only “confirm order”. “Yes, but…” does not count.")}</span>
          </li>
          <li>
            <code>place_order</code>
            <span>{t("how.p5_c", "Called by the server, not the model. If the cart or a price changed, the id is void and you preview again.")}</span>
          </li>
        </ol>
      </>
    );
  const stages = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
  return (
    <>
      <p>{t("how.p6_lead", "After the order is placed, the Orders screen follows it through five stages.")}</p>
      <ol className="hiwStages" aria-label={t("how.p6_stages", "Order stages")}>
        {stages.map((stage) => (
          <li key={stage}>
            <code>{stage}</code>
          </li>
        ))}
      </ol>
      <Points
        items={[
          t("how.p6_a", "Stages are computed from timestamps, so they survive a server restart."),
          t("how.p6_b", "Updates stream live to the Orders screen."),
          t("how.p6_c", "You can cancel only before PREPARING starts."),
        ]}
      />
      <p className="hiwSim">
        <AnimatedScooter compact />
        <span>{t("how.p6_sim", "Simulated delivery: there is no real courier and no real payment.")}</span>
      </p>
    </>
  );
}

type Diet = "nonveg" | "eggetarian" | "veg" | "jain";
type Sample = { name: string; veg: "veg" | "egg" | "nonveg"; jain: boolean; price: number; allergens: string[]; open: boolean };
type Reason = "closed" | "diet" | "allergen" | "budget";

/** Illustrative dishes for the demo only. They are not read from, or sent to, the menu database. */
const SAMPLES: Sample[] = [
  { name: "Jeera Rice", veg: "veg", jain: true, price: 110, allergens: [], open: true },
  { name: "Masala Dosa", veg: "veg", jain: false, price: 140, allergens: [], open: true },
  { name: "Peanut Chikki", veg: "veg", jain: true, price: 90, allergens: ["peanut"], open: true },
  { name: "Paneer Butter Masala", veg: "veg", jain: false, price: 260, allergens: ["dairy"], open: true },
  { name: "Aloo Paratha", veg: "veg", jain: false, price: 150, allergens: ["gluten", "dairy"], open: true },
  { name: "Egg Fried Rice", veg: "egg", jain: false, price: 190, allergens: ["egg", "soy"], open: true },
  { name: "Butter Chicken", veg: "nonveg", jain: false, price: 340, allergens: ["dairy"], open: true },
  { name: "Prawn Curry", veg: "nonveg", jain: false, price: 380, allergens: ["shellfish"], open: false },
];
const DEMO_ALLERGENS = ["peanut", "dairy", "gluten"];
const ORDER: Reason[] = ["closed", "diet", "allergen", "budget"];

/** Same conditions, in the same order, as `restrictions_detailed` in app/catalogue.py. */
function blockedBy(d: Sample, diet: Diet, excluded: string[], budget: number): Reason[] {
  const reasons: Reason[] = [];
  if (!d.open) reasons.push("closed");
  if (((diet === "veg" || diet === "jain") && d.veg !== "veg") || (diet === "jain" && !d.jain) || (diet === "eggetarian" && d.veg === "nonveg"))
    reasons.push("diet");
  if (d.allergens.some((a) => excluded.includes(a))) reasons.push("allergen");
  if (d.price > budget) reasons.push("budget");
  return reasons;
}

function SafetyDemo({ t }: { t: T }) {
  const uid = useId();
  const [diet, setDiet] = useState<Diet>("veg");
  const [excluded, setExcluded] = useState<string[]>(["peanut"]);
  const [budget, setBudget] = useState(300);
  const diets: [Diet, string][] = [
    ["nonveg", t("how.diet_nonveg", "Non-veg")],
    ["eggetarian", t("how.diet_egg", "Eggetarian")],
    ["veg", t("how.diet_veg", "Veg")],
    ["jain", t("how.diet_jain", "Jain")],
  ];
  const allergenName: Record<string, string> = {
    peanut: t("how.al_peanut", "peanut"),
    dairy: t("how.al_dairy", "dairy"),
    gluten: t("how.al_gluten", "gluten"),
    egg: t("how.al_egg", "egg"),
    soy: t("how.al_soy", "soy"),
    shellfish: t("how.al_shellfish", "shellfish"),
  };
  // These four names are the exact strings the server returns.
  const reasonName: Record<Reason, string> = {
    closed: t("how.r_closed", "Closed"),
    diet: t("how.r_diet", "Diet conflict"),
    allergen: t("how.r_allergen", "Excluded allergen"),
    budget: t("how.r_budget", "Above profile budget"),
  };
  const kind = { veg: t("how.kind_veg", "veg"), egg: t("how.kind_egg", "egg"), nonveg: t("how.kind_nonveg", "non-veg") };
  const results = SAMPLES.map((d) => ({ d, reasons: blockedBy(d, diet, excluded, budget) }));
  const eligible = results.filter((r) => !r.reasons.length).length;
  return (
    <section className="hiwSection" aria-labelledby={uid + "safe"}>
      <div className="hiwHead">
        <h3 id={uid + "safe"}>
          {t("how.safe_title_a", "Safety")} <em>{t("how.safe_title_b", "you can see")}</em>
        </h3>
        <p className="hiwFlag">
          <Info size={15} aria-hidden="true" />
          {t("how.safe_flag", "Illustration — the real checks run on the server for every tool call")}
        </p>
      </div>
      <div className="hiwSafe">
        <div className="hiwSafeControls">
          <fieldset>
            <legend>{t("how.safe_diet", "Diet")}</legend>
            <div className="hiwPills">
              {diets.map(([value, label]) => (
                <label key={value} className={diet === value ? "on" : undefined}>
                  <input type="radio" name={uid + "diet"} checked={diet === value} onChange={() => setDiet(value)} />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>{t("how.safe_allergens", "Exclude allergens")}</legend>
            <div className="hiwPills">
              {DEMO_ALLERGENS.map((a) => {
                const on = excluded.includes(a);
                return (
                  <label key={a} className={on ? "on" : undefined}>
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() => setExcluded(on ? excluded.filter((x) => x !== a) : [...excluded, a])}
                    />
                    {allergenName[a]}
                  </label>
                );
              })}
            </div>
          </fieldset>
          <div className="hiwField">
            <div className="hiwFieldHead">
              <label htmlFor={uid + "budget"}>{t("how.safe_budget", "Budget per dish")}</label>
              <output htmlFor={uid + "budget"}>₹{budget}</output>
            </div>
            <input
              id={uid + "budget"}
              className="hiwRange"
              type="range"
              min={80}
              max={400}
              step={10}
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value))}
            />
          </div>
          <div className="hiwOrder">
            <span>{t("how.safe_order", "Checked in this order")}</span>
            <ol>
              {ORDER.map((r) => {
                const hits = results.filter((x) => x.reasons.includes(r)).length;
                return (
                  <li key={r} className={hits ? "hit" : undefined}>
                    {reasonName[r]}
                    <b>{hits}</b>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
        <div className="hiwSafeResult">
          <p className="hiwTally" role="status">
            <b>{t("how.safe_tally", "{n} of {total} example dishes eligible", { n: eligible, total: SAMPLES.length })}</b>
            <span>{t("how.safe_sample", "Example dishes, not the live menu")}</span>
          </p>
          <ul className="hiwDishes">
            {results.map(({ d, reasons }) => (
              <li key={d.name} className={reasons.length ? "blocked" : "ok"}>
                <img src={foodUrl(d.name, true)} alt="" loading="lazy" decoding="async" />
                <div>
                  <b>{d.name}</b>
                  <small>
                    <i className={"hiwDot " + d.veg} aria-hidden="true" />
                    {kind[d.veg]}
                    {d.jain ? " · " + t("how.kind_jain", "Jain-friendly") : ""} · ₹{d.price}
                    {d.allergens.length ? " · " + d.allergens.map((a) => allergenName[a] ?? a).join(", ") : ""}
                    {d.open ? "" : " · " + t("how.kind_closed", "kitchen closed")}
                  </small>
                  {reasons.length ? (
                    <span className="hiwVerdict no">
                      <Ban size={13} aria-hidden="true" />
                      {reasons.map((r) => reasonName[r]).join(" · ")}
                    </span>
                  ) : (
                    <span className="hiwVerdict yes">
                      <CircleCheck size={13} aria-hidden="true" />
                      {t("how.safe_ok", "Eligible")}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Ways({ t, onAskGenie, onStartVoice }: { t: T; onAskGenie(text: string): void; onStartVoice?: () => void }) {
  const uid = useId();
  const [copied, setCopied] = useState<"" | "done" | "failed">("");
  const reset = useRef(0);
  const endpoint = window.location.origin + "/mcp";
  useEffect(() => () => window.clearTimeout(reset.current), []);
  async function copy() {
    let ok = false;
    try {
      await navigator.clipboard.writeText(endpoint);
      ok = true;
    } catch {
      ok = false;
    }
    setCopied(ok ? "done" : "failed");
    window.clearTimeout(reset.current);
    reset.current = window.setTimeout(() => setCopied(""), 2400);
  }
  return (
    <section className="hiwSection" aria-labelledby={uid + "ways"}>
      <div className="hiwHead">
        <h3 id={uid + "ways"}>
          {t("how.ways_title_a", "Three ways")} <em>{t("how.ways_title_b", "to use it")}</em>
        </h3>
      </div>
      <ul className="hiwWays">
        <li>
          <span className="hiwWayIcon">
            <MessageSquareText size={22} aria-hidden="true" />
          </span>
          <b>{t("how.way_chat", "Chat")}</b>
          <p>{t("how.way_chat_d", "Type what you want. Genie shows each tool step as it runs, then a review card before anything is ordered.")}</p>
          <button
            type="button"
            className="hiwBtn primary"
            onClick={() => onAskGenie(t("how.way_chat_prompt", "Show me spicy dishes under ₹300 that arrive in 30 minutes"))}
          >
            <Sparkles size={16} aria-hidden="true" /> {t("how.way_chat_cta", "Ask Genie")}
          </button>
        </li>
        <li>
          <span className="hiwWayIcon">
            <Mic size={22} aria-hidden="true" />
          </span>
          <b>{t("how.way_voice", "Voice")}</b>
          <p>{t("how.way_voice_d", "Start the orb, say “Hey Genie”, then just talk. An order needs the exact phrase “confirm order”. Works in Chrome and Edge.")}</p>
          {onStartVoice ? (
            <button type="button" className="hiwBtn" onClick={onStartVoice}>
              <Mic size={16} aria-hidden="true" /> {t("how.way_voice_cta", "Try voice")}
            </button>
          ) : (
            <small>{t("how.way_voice_hint", "Close this panel and tap the Genie orb at the bottom right.")}</small>
          )}
        </li>
        <li>
          <span className="hiwWayIcon">
            <Plug size={22} aria-hidden="true" />
          </span>
          <b>{t("how.way_mcp", "Any MCP client")}</b>
          <p>{t("how.way_mcp_d", "Point Claude Desktop, Cursor or MCP Inspector at the endpoint over Streamable HTTP with a bearer token. Same tools, same guardrails.")}</p>
          <code className="hiwEndpoint">{endpoint}</code>
          <button type="button" className="hiwBtn" onClick={() => void copy()}>
            {copied === "done" ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
            <span role="status">
              {copied === "done"
                ? t("how.copied", "Copied")
                : copied === "failed"
                  ? t("how.copy_failed", "Copy blocked. Select the address above")
                  : t("how.way_mcp_cta", "Copy MCP endpoint")}
            </span>
          </button>
        </li>
      </ul>
    </section>
  );
}

function TryThese({ t, onAskGenie }: { t: T; onAskGenie(text: string): void }) {
  const uid = useId();
  const prompts: [string, boolean][] = [
    [t("how.try_1", "Order something spicy under ₹300 that arrives in 30 minutes, no peanuts"), false],
    [t("how.try_2", "Find me a Jain lunch"), false],
    [t("how.try_3", "Kuch chatpata under 200"), false],
    [t("how.try_4", "Make it two"), true],
    [t("how.try_5", "Swap it for something less spicy"), true],
    [t("how.try_6", "Same as my last order, but ₹50 cheaper"), false],
    [t("how.try_7", "Plan a group order for 4: two veg, one Jain, one with no dairy"), false],
  ];
  return (
    <section className="hiwSection" aria-labelledby={uid + "try"}>
      <div className="hiwHead">
        <h3 id={uid + "try"}>
          {t("how.try_title_a", "Try")} <em>{t("how.try_title_b", "these")}</em>
        </h3>
        <p>{t("how.try_hint", "Each one opens Genie with that request.")}</p>
      </div>
      <ul className="hiwTry">
        {prompts.map(([text, followUp]) => (
          <li key={text}>
            <button type="button" onClick={() => onAskGenie(text)}>
              <Sparkles size={14} aria-hidden="true" />
              <span>{text}</span>
              {followUp && <i>{t("how.try_followup", "follow-up")}</i>}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
