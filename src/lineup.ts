import { wrapChannel, type Program } from "./broadcast";
import type { Screen } from "./cube-state";
import { machine, to, type Step } from "./machine";

export interface LineupRules {
  screens: readonly Screen[];
  program: Program;
  /** How many channels there are. */
  count: number;
  /** Seconds between line-ups; `Infinity` for never. */
  every: number;
  /** The most seconds a screen may lag behind the others when it switches. */
  ripple: number;
}

/** A screen still to switch, and when. */
export interface Switch {
  index: number;
  channel: number;
  at: number;
}

/**
 * Which channel each screen shows, as a timed automaton driven by the clock:
 *
 *   showing ──epoch turns over──▶ rippling ──last screen switched──▶ showing
 *                                   └─epoch turns over again: the switches to come are worked out anew─┘
 *
 * A new epoch is a new line-up, which ripples across the screens instead of cutting everywhere at once.
 */
export type LineupState =
  /** Every screen shows the line-up of `epoch`. */
  | { kind: "showing"; epoch: number; channels: readonly number[] }
  /** Some screens have still to switch to the line-up of `epoch`. */
  | { kind: "rippling"; epoch: number; channels: readonly number[]; pending: readonly Switch[] };

/** The clock reads `clock` seconds. */
export type LineupEvent = { type: "tick"; clock: number };

export type LineupEffect =
  /** A new line-up has begun. */
  | { type: "lineup"; epoch: number }
  /** Screen `index` switches to `channel` now. */
  | { type: "switch"; index: number; channel: number };

type Result = Step<LineupState, LineupEffect>;

const channelFor = (screen: Screen, epoch: number, rules: LineupRules) =>
  wrapChannel(rules.program(screen, epoch, rules.count), rules.count);

/** The state at the start, with every screen on its channel for epoch 0. */
export const startLineup = (rules: LineupRules): LineupState =>
  ({ kind: "showing", epoch: 0, channels: rules.screens.map((screen) => channelFor(screen, 0, rules)) });

/** Switches the screens whose time has come, and lands in `rippling` while any are left, else `showing`. */
const due = (epoch: number, channels: readonly number[], pending: readonly Switch[], clock: number,
  effects: LineupEffect[]): Result => {
  const now = pending.filter((change) => clock >= change.at);
  const later = pending.filter((change) => clock < change.at);
  if (now.length) {
    const next = [...channels];
    for (const { index, channel } of now) {
      next[index] = channel;
      effects.push({ type: "switch", index, channel });
    }
    channels = next;
  }
  return to<LineupState, LineupEffect>(later.length
    ? { kind: "rippling", epoch, channels, pending: later }
    : { kind: "showing", epoch, channels }, ...effects);
};

/** A tick in either mode: maybe a new line-up, then whatever switches are due. */
const tick = (state: LineupState, { clock }: LineupEvent, rules: LineupRules): Result => {
  const pending = state.kind === "rippling" ? state.pending : [];
  const epoch = Math.floor(clock / rules.every);
  if (epoch === state.epoch) return due(epoch, state.channels, pending, clock, []);
  // The switches to come are worked out anew; a screen already on its new channel has none.
  const next: Switch[] = [];
  for (const screen of rules.screens) {
    const channel = channelFor(screen, epoch, rules);
    if (channel !== state.channels[screen.index])
      next.push({ index: screen.index, channel, at: clock + screen.seed * rules.ripple });
  }
  return due(epoch, state.channels, next, clock, [{ type: "lineup", epoch }]);
};

/** The state after `event`, with the line-ups begun and the screens switched on the way. Pure. */
export const stepLineup: (state: LineupState, event: LineupEvent, rules: LineupRules) => Result =
  machine<LineupState, "kind", LineupEvent, LineupRules, LineupEffect>("kind", {
    showing: { tick },
    rippling: { tick },
  });
