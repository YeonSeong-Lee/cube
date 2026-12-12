import type { Twist } from "./cube-state";
import { stepDrag, type DragEffect, type DragEvent, type DragRules, type DragState } from "./drag";
import { isFinal, isShown, transition, type Lifecycle, type LifecycleEvent } from "./lifecycle";
import { stepLineup, type LineupEffect, type LineupRules, type LineupState } from "./lineup";
import type { Pose } from "./options";
import { stepOrbit, type OrbitEvent, type OrbitRules, type OrbitState } from "./orbit";
import { stepTwist, type TwistEffect, type TwistEvent, type TwistRules, type TwistState } from "./twister";

/** What the caller has switched on and off while the cube runs. */
export interface Controls {
  spread: number;
  twisting: boolean;
  drifting: boolean;
  draggable: boolean;
}

export interface CubeRules {
  /** `false` when the cube takes no drags. */
  drag: DragRules | false;
  twist: TwistRules;
  orbit: OrbitRules;
  lineup: LineupRules;
}

/**
 * The whole cube as the product of its five machines: one state of each, and the clock and controls
 * they share. {@link stepCube} is the only place that says how they move together.
 */
export interface CubeState {
  life: Lifecycle;
  drag: DragState;
  twist: TwistState;
  orbit: OrbitState;
  lineup: LineupState;
  controls: Controls;
  /** Seconds the cube has spent running. */
  clock: number;
}

export type CubeEvent =
  | LifecycleEvent
  /** A frame is drawn, `dt` seconds after the last. */
  | { type: "frame"; dt: number }
  | { type: "controls"; controls: Partial<Controls> }
  | { type: "pointer"; pointer: DragEvent }
  | { type: "twist"; moves: readonly Twist[] }
  | { type: "pose"; pose: Pose };

/** What the cube asks of the page: turns that land, line-ups and switches, and a drag that begins. */
export type CubeEffect = TwistEffect | LineupEffect | { type: "begin" };

export interface CubeStep {
  state: CubeState;
  effects: readonly CubeEffect[];
}

type Handler<E> = (state: CubeState, event: E, rules: CubeRules, effects: CubeEffect[]) => CubeState;

const twist = (state: CubeState, event: TwistEvent, rules: CubeRules, effects: CubeEffect[]): CubeState => {
  const step = stepTwist(state.twist, event, rules.twist);
  effects.push(...step.effects);
  return { ...state, twist: step.state };
};
const orbit = (state: CubeState, event: OrbitEvent, rules: CubeRules): CubeState =>
  ({ ...state, orbit: stepOrbit(state.orbit, event, rules.orbit).state });

// What each effect of a drag does to the rest of the cube.
const dragged: { [T in DragEffect["type"]]: Handler<Extract<DragEffect, { type: T }>> } = {
  begin: (state, _, __, effects) => {
    effects.push({ type: "begin" });
    return state;
  },
  turn: (state, { yaw, pitch, yawRate, pitchRate }, rules) =>
    orbit(orbit(state, { type: "rotate", yaw, pitch }, rules), { type: "fling", yaw: yawRate, pitch: pitchRate }, rules),
  end: (state, { stop }, rules) => (stop ? orbit(state, { type: "stop" }, rules) : state),
};

/** Drops a drag under way, as if the pointer had let go without a fling. */
const cancel = (state: CubeState, rules: CubeRules, effects: CubeEffect[]): CubeState =>
  on.pointer(state, { type: "pointer", pointer: { type: "cancel" } }, rules, effects);

// What each event does to the product.
const on: { [T in CubeEvent["type"]]: Handler<Extract<CubeEvent, { type: T }>> } = {
  change: (state, event) => ({ ...state, life: transition(state.life, event) }),
  fail: (state, event) => ({ ...state, life: transition(state.life, event) }),
  dispose: (state, event) => ({ ...state, life: transition(state.life, event) }),
  controls: (state, event) => ({ ...state, controls: { ...state.controls, ...event.controls } }),
  // Time passes only while running. A drag holds the whole cube's turning, but not the slices or the screens.
  frame: (state, { dt }, rules, effects) => {
    if (state.life.mode !== "running") return state;
    let next: CubeState = { ...state, clock: state.clock + dt };
    next = twist(next, { type: "tick", dt, random: next.controls.twisting }, rules, effects);
    if (next.drag.kind === "idle") next = orbit(next, { type: "tick", dt, drifting: next.controls.drifting }, rules);
    const lineup = stepLineup(next.lineup, { type: "tick", clock: next.clock }, rules.lineup);
    effects.push(...lineup.effects);
    return { ...next, lineup: lineup.state };
  },
  pointer: (state, { pointer }, rules, effects) => {
    if (!rules.drag) return state;
    // A drag may begin only on a cube that is on show and draggable.
    if (pointer.type === "down" && !(isShown(state.life.mode) && state.controls.draggable)) return state;
    const step = stepDrag(state.drag, pointer, rules.drag);
    let next: CubeState = { ...state, drag: step.state };
    for (const effect of step.effects) next = (dragged[effect.type] as Handler<DragEffect>)(next, effect, rules, effects);
    return next;
  },
  // Nothing animates with motion reduced, so turns asked for then land straight away.
  twist: (state, { moves }, rules, effects) => {
    if (isFinal(state.life.mode)) return state;
    return twist(state, { type: state.life.conditions.reducedMotion ? "flush" : "enqueue", moves }, rules, effects);
  },
  pose: (state, { pose }, rules) => (isFinal(state.life.mode) ? state : orbit(state, { type: "pose", pose }, rules)),
};

/** The cube after `event`, and what the page should do about it. Pure. */
export function stepCube(state: CubeState, event: CubeEvent, rules: CubeRules): CubeStep {
  const effects: CubeEffect[] = [];
  let next = (on[event.type] as Handler<CubeEvent>)(state, event, rules, effects);
  // Whatever moved the cube out of reach of a drag (a pause, a hidden tab, a failure, being switched off)
  // drops one under way, so the cube never turns under a pointer it should not be listening to.
  if (next.drag.kind !== "idle" && !(isShown(next.life.mode) && next.controls.draggable)) next = cancel(next, rules, effects);
  return { state: next, effects };
}
