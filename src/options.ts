import { defaultProgram, defaultSources, type Program, type Source } from "./broadcast";
import { nextTwist, type Twist } from "./cube-state";
import { defaultLook, type LookFor } from "./look";

export type Pose = readonly [number, number, number, number];

export interface ScreenCubeOptions {
  /** One entry per channel. At least one. Default {@link defaultSources}: the six colours of a Rubik's cube. */
  sources?: readonly Source[];
  /** Which channel each screen shows, and when; see {@link defaultProgram}. */
  program?: Program;
  /** Glow, and the title on a card. Any CSS colour. Default `#d6fb41`. */
  accent?: string;
  /** The cube's own plastic. Default `#111311`. */
  bodyColor?: string;
  /**
   * The quarter turns. `duration` is the seconds one takes (default 0.72), `rest` the seconds between
   * them (default 0.55), and `next` picks each one (default `randomTwist`). `false` leaves the cube
   * solved unless `ScreenCube.twist` asks for a turn.
   */
  twist?: false | { duration?: number; rest?: number; next?: (previous: Twist | null) => Twist };
  /**
   * The slow turn of the whole cube while nobody drags it. `speed` is radians a second about the
   * vertical, negative to go the other way (default 0.2); `settle` is how quickly a fling eases back to
   * it, per second (default 1.8). `false` holds the cube still once a fling has died down.
   */
  drift?: false | { speed?: number; settle?: number };
  /**
   * Turning the cube by hand. `target` is the element that takes the drag (default the canvas), `speed`
   * radians per pixel dragged (default 0.0075), and `inertia` whether a fling carries on after letting
   * go (default true). `false` switches dragging off.
   */
  drag?: false | { target?: HTMLElement; speed?: number; inertia?: boolean };
  /**
   * When the screens change channel. `every` is the seconds between line-ups (default 5.5); `ripple`
   * the most seconds a screen may lag behind the others when it switches (default 1.4, 0 for a hard
   * cut). `false` keeps every screen on its first channel.
   */
  lineup?: false | { every?: number; ripple?: number };
  /** Each screen's tint, mirroring and zoom. Default {@link defaultLook}; `plainLook` leaves every picture as it is. */
  look?: LookFor;
  /** The orientation to start in, as a quaternion `[x, y, z, w]` like `state.pose`. Default a corner toward the viewer. */
  pose?: Pose;
  /**
   * What `spread` does at 1. `distance` is how far the cubies move apart, in cubie widths (default
   * 2.8); `shrink` the fraction they lose of their size (0.25); `turn` the radians the cube swings
   * about the vertical (1.9); `dim` the fraction of brightness the screens lose (0.35).
   */
  spreadShape?: { distance?: number; shrink?: number; turn?: number; dim?: number };
  /**
   * Where the cube sits in the canvas, asked again whenever the canvas is resized. `fit` is the cube's
   * size as a fraction of the canvas's shorter side (default 0.72); `lift` moves it up by that fraction
   * of the canvas's height (negative moves it down, default 0).
   */
  layout?: (size: { width: number; height: number }) => { fit?: number; lift?: number };
  /** Most videos to play at once. Default: all of them, 3 on a small or touch screen, none on Save-Data. */
  maxVideos?: number;
  /** Needed for media from another origin, which must also send CORS headers. Default `"anonymous"`. */
  crossOrigin?: "anonymous" | "use-credentials" | null;
  /** Pixels on a side given to each channel on the sheet. Default 256. */
  resolution?: number;
  /** The most the renderer's pixel ratio may reach. Default 1.75. */
  maxPixelRatio?: number;
  /** Start still and silent. Default: follows the visitor's `prefers-reduced-motion`. */
  reducedMotion?: boolean;
  /** WebGL was lost or a frame could not be drawn. The cube stops; this is where to show something else. */
  onError?: (error: Error) => void;
  /** A quarter turn has finished. `count` is how many have, this one included. */
  onTwist?: (twist: Twist, count: number) => void;
  /** A new line-up has started; `epoch` counts them from 0, the one the cube starts on. */
  onLineup?: (epoch: number) => void;
}

const positive = (value: number | undefined, fallback: number) =>
  value !== undefined && Number.isFinite(value) && value > 0 ? value : fallback;
const finite = (value: number | undefined, fallback: number) =>
  value !== undefined && Number.isFinite(value) ? value : fallback;
const atLeastZero = (value: number | undefined, fallback: number) => Math.max(0, finite(value, fallback));

/**
 * Every option with its default filled in and anything unusable replaced by the default, so the rest
 * of the cube never checks a number again. Throws only for an empty `sources`.
 */
export function resolveOptions(options: ScreenCubeOptions = {}) {
  const sources = options.sources ?? defaultSources;
  if (!sources.length) throw new Error("screen-cube: `sources` needs at least one channel");
  const twist = options.twist || {};
  const drift = options.drift || {};
  const drag = options.drag || {};
  const lineup = options.lineup || {};
  const shape = options.spreadShape ?? {};
  return {
    sources,
    program: options.program ?? defaultProgram,
    accent: options.accent ?? "#d6fb41",
    bodyColor: options.bodyColor ?? "#111311",
    look: options.look ?? defaultLook,
    pose: options.pose,
    twist: {
      enabled: options.twist !== false,
      duration: positive(twist.duration, 0.72),
      rest: atLeastZero(twist.rest, 0.55),
      next: twist.next ?? ((previous: Twist | null) => nextTwist(previous)),
    },
    drift: {
      enabled: options.drift !== false,
      speed: finite(drift.speed, 0.2),
      settle: atLeastZero(drift.settle, 1.8),
    },
    drag: options.drag === false ? null : {
      target: drag.target,
      speed: finite(drag.speed, 0.0075),
      inertia: drag.inertia ?? true,
    },
    lineup: {
      every: options.lineup === false ? Infinity : positive(lineup.every, 5.5),
      ripple: atLeastZero(lineup.ripple, 1.4),
    },
    spread: {
      distance: finite(shape.distance, 2.8),
      shrink: finite(shape.shrink, 0.25),
      turn: finite(shape.turn, 1.9),
      dim: finite(shape.dim, 0.35),
    },
    layout: options.layout,
    maxVideos: options.maxVideos,
    crossOrigin: options.crossOrigin === undefined ? "anonymous" as const : options.crossOrigin,
    resolution: options.resolution,
    maxPixelRatio: positive(options.maxPixelRatio, 1.75),
    reducedMotion: options.reducedMotion,
    onError: options.onError,
    onTwist: options.onTwist,
    onLineup: options.onLineup,
  };
}

export type Settings = ReturnType<typeof resolveOptions>;
