import { machine, to, type Step } from "./machine";
import type { Orbit } from "./orbit";

/**
 * A drag as a state machine, one pointer at a time:
 *
 *   idle ──down──▶ pressed ──move ≥ 4px across──▶ dragging ──up/cancel──▶ idle
 *                     │  └─move ≥ 4px, mostly down, on a scrolling touch─▶ idle (the page scrolls)
 *                     └─up/cancel──▶ idle
 *
 * Only `dragging` turns the cube. A second pointer is ignored until the first lets go.
 */
export type DragState =
  | { kind: "idle" }
  /** Down, but not yet far enough to say whether this is a drag. */
  | { kind: "pressed"; id: number; x: number; y: number; time: number; scrolls: boolean }
  | { kind: "dragging"; id: number; x: number; y: number; time: number };

export type DragEvent =
  /** `scrolls`: a touch the browser may also take for a vertical page scroll. */
  | { type: "down"; id: number; x: number; y: number; time: number; scrolls: boolean }
  | { type: "move"; id: number; x: number; y: number; time: number }
  /** The pointer let go, or the browser took it over. */
  | { type: "up"; id: number }
  /** Dropped from outside, as when dragging is switched off. Never flings or stops the cube. */
  | { type: "cancel" };

/** What a transition asks the outside world to do. */
export type DragEffect =
  /** A drag has begun. */
  | { type: "begin" }
  /** Turn by these angles now, and carry on at these rates, in radians a second. */
  | { type: "turn"; yaw: number; pitch: number; yawRate: number; pitchRate: number }
  /** The drag is over; `stop` the cube's turning if it should not carry on. */
  | { type: "end"; stop: boolean };

export interface DragRules {
  /** Radians per pixel dragged. */
  speed: number;
  /** Whether a fling carries on after letting go. */
  inertia: boolean;
}

const idle: DragState = { kind: "idle" };
// How far a pointer must move before it counts as a drag, in CSS pixels.
const threshold = 4;
// The shortest gap between two moves that a fling rate is worked out from, in seconds.
const shortest = 0.008;

type Pressed = Extract<DragState, { kind: "pressed" }>;
type Dragging = Extract<DragState, { kind: "dragging" }>;
type Move = Extract<DragEvent, { type: "move" }>;
type Up = Extract<DragEvent, { type: "up" }>;
type Result = Step<DragState, DragEffect>;

const stay = (state: DragState): Result => to(state);

/** Turns by a move from where the pointer last was, and keeps dragging from there. */
const turn = (state: Pressed | Dragging, event: Move, rules: DragRules, ...before: DragEffect[]): Result => {
  const seconds = Math.max(shortest, (event.time - state.time) / 1000);
  const yaw = (event.x - state.x) * rules.speed, pitch = (event.y - state.y) * rules.speed;
  // The last movement carries on as inertia after the pointer lets go.
  return to<DragState, DragEffect>({ kind: "dragging", id: state.id, x: event.x, y: event.y, time: event.time },
    ...before, { type: "turn", yaw, pitch, yawRate: yaw / seconds, pitchRate: pitch / seconds });
};
// Moves and ups from another pointer than the one that went down are ignored.
const mine = <S extends Pressed | Dragging, E extends Move | Up>(act: (state: S, event: E, rules: DragRules) => Result) =>
  (state: S, event: E, rules: DragRules) => event.id === state.id ? act(state, event, rules) : stay(state);

/** The state after `event`, and what to do about it. Pure. Pairs left out of the table change nothing. */
export const stepDrag: (state: DragState, event: DragEvent, rules: DragRules) => Result =
  machine<DragState, "kind", DragEvent, DragRules, DragEffect>("kind", {
    idle: {
      down: (_, { type, ...pointer }) => to({ kind: "pressed", ...pointer }),
    },
    pressed: {
      move: mine((state: Pressed, event: Move, rules) => {
        const dx = event.x - state.x, dy = event.y - state.y;
        if (Math.hypot(dx, dy) < threshold) return stay(state);
        // A touch that sets off more down than across is the page scrolling; leave the cube where it is.
        if (state.scrolls && Math.abs(dy) > Math.abs(dx)) return to(idle);
        return turn(state, event, rules, { type: "begin" });
      }),
      up: mine((_: Pressed, __: Up) => to(idle)),
      cancel: () => to(idle),
    },
    dragging: {
      move: mine((state: Dragging, event: Move, rules) => turn(state, event, rules)),
      up: mine((_: Dragging, __: Up, rules) => to<DragState, DragEffect>(idle, { type: "end", stop: !rules.inertia })),
      cancel: () => to(idle, { type: "end", stop: false }),
    },
  });

export interface DragOptions extends DragRules {
  /** The element a drag starts on. */
  target: HTMLElement;
  /** Gets `data-dragging` while a drag is under way, and `touch-action: pan-y` when it is the target. */
  canvas: HTMLCanvasElement;
  orbit: Orbit;
  /** Asked when a pointer goes down; false ignores it. */
  allowed: () => boolean;
  /** The cube turned and needs drawing. */
  moved: () => void;
}

/**
 * Turns `orbit` by dragging on `target`: turns pointer events into {@link DragEvent}s, runs them
 * through {@link stepDrag}, and carries out the effects. Owns its listeners and gives them back on `detach`.
 */
export function attachDrag(options: DragOptions) {
  const { target, canvas, orbit } = options;
  let state: DragState = idle;

  // What each effect does out here.
  const perform: { [T in DragEffect["type"]]: (effect: Extract<DragEffect, { type: T }>) => void } = {
    begin: () => { canvas.dataset.dragging = "true"; },
    turn: (effect) => {
      orbit.rotate(effect.yaw, effect.pitch);
      orbit.fling(effect.yawRate, effect.pitchRate);
      options.moved();
    },
    end: (effect) => { if (effect.stop) orbit.stop(); },
  };

  const send = (event: DragEvent) => {
    const result = stepDrag(state, event, options);
    state = result.state;
    for (const effect of result.effects) (perform[effect.type] as (effect: DragEffect) => void)(effect);
    if (state.kind !== "dragging") delete canvas.dataset.dragging;
  };

  const down = (event: PointerEvent) => {
    if (event.button !== 0 || !options.allowed()) return;
    if ((event.target as Element).closest("a, button, input, video")) return;
    // Whether a touch here may also scroll the page vertically, which the browser decides for itself.
    const scrolls = event.pointerType !== "mouse" &&
      /auto|manipulation|pan-y/.test(getComputedStyle(event.currentTarget as Element).touchAction);
    send({ type: "down", id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, scrolls });
  };
  const move = (event: PointerEvent) =>
    send({ type: "move", id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp });
  const up = (event: PointerEvent) => send({ type: "up", id: event.pointerId });

  // Let a page still scroll vertically over a canvas that is turned by dragging sideways.
  const touchAction = canvas.style.touchAction;
  if (target === canvas && !touchAction) canvas.style.touchAction = "pan-y";
  target.addEventListener("pointerdown", down);
  window.addEventListener("pointermove", move, { passive: true });
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", up);

  return {
    /** A pointer is down on the cube; the idle turn waits until it lets go. */
    get active() { return state.kind !== "idle"; },
    get state() { return state; },
    /** Drops a drag under way, as if the pointer had let go without a fling. */
    cancel() { send({ type: "cancel" }); },
    detach() {
      send({ type: "cancel" });
      target.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      canvas.style.touchAction = touchAction;
    },
  };
}

export type Drag = ReturnType<typeof attachDrag>;
