// Pure dispatcher for the server's ui_actions "navigation autopilot". No DOM, no network: it maps
// each validated action onto a caller-supplied handler, so Shop/Checkout keep ownership of their
// own state setters and this file stays unit-testable. Unknown actions are ignored (defence in
// depth — the server already drops them). PREFILL_AUTH_FIELD for a password is refused here too.

export type Panel =
  | "explore" | "genie" | "profile" | "cart" | "preview" | "orders"
  | "corridor" | "squad" | "ops" | "map" | "city_map" | "auth";

export interface UiAction {
  action: string;
  [k: string]: unknown;
}

export interface VoiceActionHandlers {
  openPanel?: (panel: Panel) => void;
  closePanels?: () => void;
  prefillAuthField?: (field: "name" | "email" | "city", value: string) => void;
  activatePrivacyShield?: (reason: string) => void;
  triggerQuickDemo?: () => void;
  switchDistanceRef?: (refType: string, refId?: string | null, label?: string | null) => void;
  highlightDish?: (dishId: string) => void;
  selectOutletPrompt?: (outlets: string[]) => void;
  setAreaFenceView?: (label: string, radiusKm: number) => void;
  openCorridorResults?: () => void;
  openBeatLastCard?: () => void;
  openSquadSplit?: () => void;
  runOpsProbe?: (probeId: string) => void;
  promptVoiceConfirm?: (kind: string, targetLabel: string, expectedPhrase: string) => void;
  focusTextInput?: (reason: string) => void;
}

const PANELS = new Set<string>([
  "explore", "genie", "profile", "cart", "preview", "orders",
  "corridor", "squad", "ops", "map", "city_map", "auth",
]);

export function dispatchUiAction(a: UiAction, h: VoiceActionHandlers): boolean {
  switch (a.action) {
    case "OPEN_PANEL":
      if (typeof a.panel === "string" && PANELS.has(a.panel)) { h.openPanel?.(a.panel as Panel); return true; }
      return false;
    case "CLOSE_PANELS":
      h.closePanels?.(); return true;
    case "PREFILL_AUTH_FIELD": {
      const field = a.field;
      if (field !== "name" && field !== "email" && field !== "city") return false; // never password
      h.prefillAuthField?.(field, String(a.value ?? "")); return true;
    }
    case "ACTIVATE_PRIVACY_SHIELD":
      h.activatePrivacyShield?.(String(a.reason ?? "password_entry")); return true;
    case "TRIGGER_QUICK_DEMO":
      h.triggerQuickDemo?.(); return true;
    case "SWITCH_DISTANCE_REF":
      h.switchDistanceRef?.(String(a.ref_type ?? "current"),
        (a.ref_id as string | null) ?? null, (a.label as string | null) ?? null); return true;
    case "HIGHLIGHT_DISH":
      if (typeof a.dish_id === "string") { h.highlightDish?.(a.dish_id); return true; }
      return false;
    case "SELECT_OUTLET_PROMPT":
      h.selectOutletPrompt?.(Array.isArray(a.outlets) ? (a.outlets as string[]) : []); return true;
    case "SET_AREA_FENCE_VIEW":
      h.setAreaFenceView?.(String(a.label ?? ""), Number(a.radius_km ?? 0)); return true;
    case "OPEN_CORRIDOR_RESULTS":
      h.openCorridorResults?.(); return true;
    case "OPEN_BEAT_LAST_CARD":
      h.openBeatLastCard?.(); return true;
    case "OPEN_SQUAD_SPLIT":
      h.openSquadSplit?.(); return true;
    case "RUN_OPS_PROBE":
      if (typeof a.probe_id === "string") { h.runOpsProbe?.(a.probe_id); return true; }
      return false;
    case "PROMPT_VOICE_CONFIRM":
      h.promptVoiceConfirm?.(String(a.kind ?? ""), String(a.target_label ?? ""),
        String(a.expected_phrase ?? "")); return true;
    case "FOCUS_TEXT_INPUT":
      h.focusTextInput?.(String(a.reason ?? "")); return true;
    default:
      return false; // unknown action -> ignored
  }
}

export function dispatchUiActions(actions: UiAction[] | undefined, h: VoiceActionHandlers): number {
  let applied = 0;
  for (const a of actions ?? []) {
    if (a && typeof a.action === "string" && dispatchUiAction(a, h)) applied += 1;
  }
  return applied;
}
