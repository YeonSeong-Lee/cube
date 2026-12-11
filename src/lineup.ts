import { wrapChannel, type Program } from "./broadcast";
import type { Screen } from "./cube-state";

export interface LineupOptions {
  program: Program;
  /** How many channels there are. */
  count: number;
  /** Seconds between line-ups; `Infinity` for never. */
  every: number;
  /** The most seconds a screen may lag behind the others when it switches. */
  ripple: number;
  onLineup?: (epoch: number) => void;
}

/** Owns which channel each screen shows, and when it switches to the next. */
export function createLineup(screens: readonly Screen[], options: LineupOptions) {
  const channelFor = (screen: Screen, epoch: number) =>
    wrapChannel(options.program(screen, epoch, options.count), options.count);
  const channels = screens.map((screen) => channelFor(screen, 0));
  const pending = new Map<number, { at: number; channel: number }>();
  let epoch = 0;

  return {
    /** The channel each screen shows now, by screen index. */
    channels: channels as readonly number[],
    get epoch() { return epoch; },
    /** Moves the clock to `clock` seconds; returns the screens that switched just now. */
    step(clock: number) {
      const current = Math.floor(clock / options.every);
      if (current !== epoch) {
        epoch = current;
        options.onLineup?.(epoch);
        // A new line-up ripples across the screens instead of cutting everywhere at once.
        for (const screen of screens) {
          const next = channelFor(screen, epoch);
          if (next !== channels[screen.index])
            pending.set(screen.index, { at: clock + screen.seed * options.ripple, channel: next });
          else pending.delete(screen.index);
        }
      }
      const switched: { index: number; channel: number }[] = [];
      for (const [index, change] of pending) {
        if (clock < change.at) continue;
        channels[index] = change.channel;
        switched.push({ index, channel: change.channel });
        pending.delete(index);
      }
      return switched;
    },
  };
}

export type Lineup = ReturnType<typeof createLineup>;
