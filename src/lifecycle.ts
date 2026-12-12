import { machine, to, type Row } from "./machine";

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

/** One state for each mode, each with the conditions last seen. */
export type Lifecycle = {
  [M in Mode]: { readonly mode: M; readonly conditions: Readonly<Conditions> };
}[Mode];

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

type Change = Extract<LifecycleEvent, { type: "change" }>;
const merged = (state: Lifecycle, event: Change): Conditions => ({ ...state.conditions, ...event.conditions });

// The three live modes share a row: the conditions choose among them, and `fail` or `dispose` leave them.
const alive: Row<Lifecycle, Lifecycle, LifecycleEvent, void, never> = {
  change: (state, event) => to(startLifecycle(merged(state, event))),
  fail: ({ conditions }) => to({ mode: "failed", conditions }),
  dispose: ({ conditions }) => to({ mode: "disposed", conditions }),
};
// Once final, conditions are still recorded but no longer choose the mode. Events left out stay put.
const record = (state: Lifecycle, event: Change) => to<Lifecycle>({ mode: state.mode, conditions: merged(state, event) });

const lifecycle = machine<Lifecycle, "mode", LifecycleEvent>("mode", {
  running: alive,
  still: alive,
  halted: alive,
  failed: { change: record, dispose: ({ conditions }) => to({ mode: "disposed", conditions }) },
  disposed: { change: record },
});

/** The state after `event`. Pure: the caller acts on the difference between the two. */
export const transition = (state: Lifecycle, event: LifecycleEvent): Lifecycle => lifecycle(state, event).state;
