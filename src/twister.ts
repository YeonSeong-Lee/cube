import { settle, type Cubie, type Twist } from "./cube-state";

/** Whether `move` is a quarter turn that exists, whatever a caller or a `next` function handed over. */
export const isTwist = (move: Twist | null | undefined): move is Twist =>
  !!move && [0, 1, 2].includes(move.axis) && [-1, 0, 1].includes(move.layer) &&
  (move.turns === 1 || move.turns === -1);

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export interface TwisterOptions {
  /** Seconds one quarter turn takes. */
  duration: number;
  /** Seconds between random turns. */
  rest: number;
  /** Picks the next random turn. */
  next: (previous: Twist | null) => Twist;
  /** Seconds before the first random turn, so the screens can warm up first. Default 1.6. */
  delay?: number;
  onTwist?: (twist: Twist, count: number) => void;
}

/** Owns the quarter turns: the one in progress, the ones asked for, and when the next random one comes. */
export function createTwister(cubies: Cubie[], options: TwisterOptions) {
  let current: Twist | null = null, previous: Twist | null = null;
  let amount = 0, wait = options.delay ?? 1.6, count = 0;
  const queue: Twist[] = [];

  const finish = (done: Twist) => {
    settle(cubies, done);
    previous = done;
    count++;
    options.onTwist?.(done, count);
  };
  const begin = (twist: Twist) => {
    current = twist;
    amount = 0;
  };

  return {
    /** The turn under way, if any. */
    get current() { return current; },
    /** How far through `current` the slice has turned, eased, 0–1. */
    get progress() { return current ? ease(Math.min(1, amount)) : 0; },
    /** Quarter turns finished so far. */
    get count() { return count; },
    /** Moves `dt` seconds on. `random` says whether a random turn may start. */
    step(dt: number, random: boolean) {
      if (current) {
        amount += dt / options.duration;
        if (amount < 1) return;
        const done = current;
        current = null;
        wait = options.rest;
        finish(done);
      } else if (queue.length) {
        // Asked-for turns follow one another without the rest that random ones take.
        begin(queue.shift()!);
      } else if (random && (wait -= dt) <= 0) {
        const next = options.next(previous);
        if (isTwist(next)) begin(next);
        else wait = options.rest;
      }
    },
    /** Plays these turns next, in order; any that do not exist are dropped. */
    enqueue(moves: readonly Twist[]) {
      queue.push(...moves.filter(isTwist));
    },
    /** Lands the turn under way, everything queued, and then `moves`, all at once. */
    flush(moves: readonly Twist[] = []) {
      if (current) {
        const done = current;
        current = null;
        finish(done);
      }
      for (const move of [...queue.splice(0), ...moves.filter(isTwist)]) finish(move);
    },
  };
}

export type Twister = ReturnType<typeof createTwister>;
