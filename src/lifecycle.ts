/**
 * The cube's life as a state machine. Four conditions from the page decide between three live modes;
 * `failed` and `disposed` are final, and no condition brings the cube back from them.
 *
 *   running ⇄ still ⇄ halted     (any live mode, on `fail`)  → failed
 *      ↑________________↓         (any mode, on `dispose`)    → disposed
 */
export type Mode =
  /** On show and animating. */
  | "running"
  /** On show with motion reduced: drawn once per change, nothing animates. */
  | "still"
  /** Paused, hidden, or scrolled out of sight: nothing runs. */
  | "halted"
  /** WebGL was lost or a frame failed. Final. */
  | "failed"
  /** Released. Final. */
  | "disposed";

export interface Conditions {
  paused: boolean;
  /** The canvas is within the viewport. */
  onScreen: boolean;
  /** The tab is hidden. */
  hidden: boolean;
  reducedMotion: boolean;
}

export type LifecycleEvent =
  | { type: "change"; conditions: Partial<Conditions> }
  | { type: "fail" }
  | { type: "dispose" };

export interface Lifecycle {
  readonly mode: Mode;
  readonly conditions: Readonly<Conditions>;
}

const live = (conditions: Conditions): Mode =>
  conditions.paused || !conditions.onScreen || conditions.hidden ? "halted"
    : conditions.reducedMotion ? "still"
    : "running";

export const isFinal = (mode: Mode) => mode === "failed" || mode === "disposed";
/** Whether the cube is on show, so a frame may be drawn and a drag taken. */
export const isShown = (mode: Mode) => mode === "running" || mode === "still";

export function startLifecycle(conditions: Conditions): Lifecycle {
  return { mode: live(conditions), conditions: { ...conditions } };
}

/** The state after `event`. Pure: the caller acts on the difference between the two. */
export function transition(state: Lifecycle, event: LifecycleEvent): Lifecycle {
  switch (event.type) {
    case "dispose":
      return state.mode === "disposed" ? state : { ...state, mode: "disposed" };
    case "fail":
      return isFinal(state.mode) ? state : { ...state, mode: "failed" };
    case "change": {
      const conditions = { ...state.conditions, ...event.conditions };
      // Conditions are still recorded once final, but they no longer choose the mode.
      return { conditions, mode: isFinal(state.mode) ? state.mode : live(conditions) };
    }
  }
}
