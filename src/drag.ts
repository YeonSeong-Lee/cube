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

/** The state after `event`, and what to do about it. Pure. */
export function stepDrag(state: DragState, event: DragEvent, rules: DragRules): { state: DragState; effects: DragEffect[] } {
  const stay = { state, effects: [] };
  switch (event.type) {
    case "down":
      if (state.kind !== "idle") return stay;
      return { state: { kind: "pressed", ...event }, effects: [] };
    case "cancel":
      return { state: idle, effects: state.kind === "dragging" ? [{ type: "end", stop: false }] : [] };
    case "up":
      if (state.kind === "idle" || event.id !== state.id) return stay;
      return { state: idle, effects: state.kind === "dragging" ? [{ type: "end", stop: !rules.inertia }] : [] };
    case "move": {
      if (state.kind === "idle" || event.id !== state.id) return stay;
      const dx = event.x - state.x, dy = event.y - state.y;
      const effects: DragEffect[] = [];
      if (state.kind === "pressed") {
        if (Math.hypot(dx, dy) < threshold) return stay;
        // A touch that sets off more down than across is the page scrolling; leave the cube where it is.
        if (state.scrolls && Math.abs(dy) > Math.abs(dx)) return { state: idle, effects: [] };
        effects.push({ type: "begin" });
      }
      const seconds = Math.max(shortest, (event.time - state.time) / 1000);
      const yaw = dx * rules.speed, pitch = dy * rules.speed;
      // The last movement carries on as inertia after the pointer lets go.
      effects.push({ type: "turn", yaw, pitch, yawRate: yaw / seconds, pitchRate: pitch / seconds });
      return { state: { kind: "dragging", id: state.id, x: event.x, y: event.y, time: event.time }, effects };
    }
  }
}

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

  const send = (event: DragEvent) => {
    const result = stepDrag(state, event, options);
    state = result.state;
    for (const effect of result.effects) {
      switch (effect.type) {
        case "begin":
          canvas.dataset.dragging = "true";
          break;
        case "turn":
          orbit.rotate(effect.yaw, effect.pitch);
          orbit.fling(effect.yawRate, effect.pitchRate);
          options.moved();
          break;
        case "end":
          if (effect.stop) orbit.stop();
          break;
      }
    }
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
