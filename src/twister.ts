import { settle, type Cubie, type Twist } from "./cube-state";
import { machine, to, type Step } from "./machine";

/** Whether `move` is a quarter turn that exists, whatever a caller or a `next` function handed over. */
export const isTwist = (move: Twist | null | undefined): move is Twist =>
  !!move && [0, 1, 2].includes(move.axis) && [-1, 0, 1].includes(move.layer) &&
  (move.turns === 1 || move.turns === -1);

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export interface TwistRules {
  /** Seconds one quarter turn takes. */
  duration: number;
  /** Seconds between random turns. */
  rest: number;
  /** Picks the next random turn. */
  next: (previous: Twist | null) => Twist;
}

/**
 * The turns as a hybrid automaton: two modes, each with a clock that runs on `tick`, and a guard on
 * that clock that moves to the other mode.
 *
 *   resting(wait) ──queue not empty, or random and wait ≤ 0──▶ turning(amount)
 *        ▲                                                           │
 *        └────────────── amount ≥ 1, the turn lands ─────────────────┘
 *
 * Both carry the turns asked for and the last one that landed, which `next` is given to avoid.
 */
export type TwistState =
  /** Waiting `wait` more seconds before a random turn. Asked-for turns do not wait. */
  | { kind: "resting"; wait: number; queue: readonly Twist[]; previous: Twist | null }
  /** `amount` of the way through `twist`, 0–1, not eased. */
  | { kind: "turning"; twist: Twist; amount: number; queue: readonly Twist[]; previous: Twist | null };

export type TwistEvent =
  /** `dt` seconds pass. `random` says whether a random turn may start. */
  | { type: "tick"; dt: number; random: boolean }
  /** Play these next, in order. */
  | { type: "enqueue"; moves: readonly Twist[] }
  /** Land the turn under way, everything queued, and then `moves`, all at once. */
  | { type: "flush"; moves: readonly Twist[] };

/** A turn has finished, and the cubies should settle into it. */
export type TwistEffect = { type: "land"; twist: Twist };

type Resting = Extract<TwistState, { kind: "resting" }>;
type Turning = Extract<TwistState, { kind: "turning" }>;
type Result = Step<TwistState, TwistEffect>;

const begin = (state: TwistState, twist: Twist, queue = state.queue): Result =>
  to({ kind: "turning", twist, amount: 0, queue, previous: state.previous });
const enqueue = (state: TwistState, event: Extract<TwistEvent, { type: "enqueue" }>): Result =>
  to({ ...state, queue: [...state.queue, ...event.moves.filter(isTwist)] });
/** Lands `moves` one after another, and rests for `wait` once they have. */
const land = (state: TwistState, moves: readonly Twist[], wait: number): Result =>
  to<TwistState, TwistEffect>({ kind: "resting", wait, queue: [], previous: moves.at(-1) ?? state.previous },
    ...moves.map((twist) => ({ type: "land" as const, twist })));

/** The state after `event`, and the turns that landed on the way. Pure. */
export const stepTwist: (state: TwistState, event: TwistEvent, rules: TwistRules) => Result =
  machine<TwistState, "kind", TwistEvent, TwistRules, TwistEffect>("kind", {
    resting: {
      tick: (state: Resting, { dt, random }, rules) => {
        // Asked-for turns follow one another without the rest that random ones take.
        if (state.queue.length) return begin(state, state.queue[0], state.queue.slice(1));
        if (!random) return to(state);
        const wait = state.wait - dt;
        if (wait > 0) return to({ ...state, wait });
        const next = rules.next(state.previous);
        return isTwist(next) ? begin(state, next) : to({ ...state, wait: rules.rest });
      },
      enqueue,
      flush: (state: Resting, event) => land(state, [...state.queue, ...event.moves.filter(isTwist)], state.wait),
    },
    turning: {
      tick: (state: Turning, { dt }, rules) => {
        const amount = state.amount + dt / rules.duration;
        if (amount < 1) return to({ ...state, amount });
        const landed = land(state, [state.twist], rules.rest);
        // Turns asked for while this one was under way stay queued.
        return { ...landed, state: { ...landed.state, queue: state.queue } };
      },
      enqueue,
      flush: (state: Turning, event, rules) =>
        land(state, [state.twist, ...state.queue, ...event.moves.filter(isTwist)], rules.rest),
    },
  });

export interface TwisterOptions extends TwistRules {
  /** Seconds before the first random turn, so the screens can warm up first. Default 1.6. */
  delay?: number;
  onTwist?: (twist: Twist, count: number) => void;
}

/**
 * Owns the quarter turns: keeps the {@link TwistState}, runs events through {@link stepTwist},
 * and settles the cubies into each turn that lands.
 */
export function createTwister(cubies: Cubie[], options: TwisterOptions) {
  let state: TwistState = { kind: "resting", wait: options.delay ?? 1.6, queue: [], previous: null };
  let count = 0;

  const send = (event: TwistEvent) => {
    const result = stepTwist(state, event, options);
    state = result.state;
    for (const { twist } of result.effects) {
      settle(cubies, twist);
      count++;
      options.onTwist?.(twist, count);
    }
  };

  return {
    /** The turn under way, if any. */
    get current() { return state.kind === "turning" ? state.twist : null; },
    /** How far through `current` the slice has turned, eased, 0–1. */
    get progress() { return state.kind === "turning" ? ease(Math.min(1, state.amount)) : 0; },
    /** Quarter turns finished so far. */
    get count() { return count; },
    get state() { return state; },
    /** Moves `dt` seconds on. `random` says whether a random turn may start. */
    step(dt: number, random: boolean) { send({ type: "tick", dt, random }); },
    /** Plays these turns next, in order; any that do not exist are dropped. */
    enqueue(moves: readonly Twist[]) { send({ type: "enqueue", moves }); },
    /** Lands the turn under way, everything queued, and then `moves`, all at once. */
    flush(moves: readonly Twist[] = []) { send({ type: "flush", moves }); },
  };
}

export type Twister = ReturnType<typeof createTwister>;
