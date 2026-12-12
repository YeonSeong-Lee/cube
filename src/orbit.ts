import { Euler, MathUtils, Quaternion, Vector3 } from "three";
import { machine, to, type Step } from "./machine";
import type { Pose } from "./options";

export interface OrbitRules {
  /** Radians a second the cube turns about the vertical while left alone. */
  speed: number;
  /** How quickly, per second, a fling eases back to the idle turn. */
  settle: number;
}

type Quat = readonly [number, number, number, number];

/**
 * The whole cube's turning as a hybrid automaton. Each mode says how the orientation flows on `tick`;
 * `coasting` eases its rate toward the one `drifting` asks for and lands in that rate's mode once there.
 *
 *   drifting ◀──rate reached, drifting──  coasting  ──rate reached, not drifting──▶ resting
 *       └──drifting switched off──▶ coasting ◀──drifting switched on──┘
 *
 *   From any mode: `fling` → coasting; `stop`, or a usable `pose` → resting; `rotate` stays.
 */
export type OrbitState =
  /** Turning about the vertical at the idle speed. */
  | { kind: "drifting"; pose: Quat }
  /** Turning at a rate of its own, in radians a second, easing toward the rate `drifting` asks for. */
  | { kind: "coasting"; pose: Quat; yaw: number; pitch: number }
  /** Not turning. */
  | { kind: "resting"; pose: Quat };

export type OrbitEvent =
  /** `dt` seconds pass. `drifting` says whether the cube should turn when left alone. */
  | { type: "tick"; dt: number; drifting: boolean }
  /** Turn by these angles now, as a drag does, in whatever mode. */
  | { type: "rotate"; yaw: number; pitch: number }
  /** Carry on turning at these rates, in radians a second. */
  | { type: "fling"; yaw: number; pitch: number }
  | { type: "stop" }
  /** Turn to `pose` and stop. A pose that is not a usable quaternion changes nothing. */
  | { type: "pose"; pose: Pose };

type Result = Step<OrbitState, never>;

// The fastest a fling may turn the cube, in radians a second.
const fastest = 9;
// A rate this close to the one it eases toward has reached it, in radians a second.
const near = 1e-4;

const vertical = new Vector3(0, 1, 0), horizontal = new Vector3(1, 0, 0);
const work = new Quaternion(), turn = new Quaternion();

/** `pose` turned by `yaw` about the vertical, then `pitch` about the horizontal. */
const rotated = (pose: Quat, yaw: number, pitch: number): Quat => {
  work.set(...pose).premultiply(turn.setFromAxisAngle(vertical, yaw))
    .premultiply(turn.setFromAxisAngle(horizontal, pitch)).normalize();
  return [work.x, work.y, work.z, work.w];
};
/** `pose` normalised, or null if it is not a usable quaternion. */
const usable = (pose: Pose): Quat | null => {
  if (pose.length < 4 || !pose.every(Number.isFinite)) return null;
  work.set(pose[0], pose[1], pose[2], pose[3]);
  if (work.lengthSq() === 0) return null;
  work.normalize();
  return [work.x, work.y, work.z, work.w];
};

/** One tick of easing from `yaw` and `pitch` toward the idle rate, landing in that rate's mode once there. */
const coast = (pose: Quat, yaw: number, pitch: number, dt: number, drifting: boolean, rules: OrbitRules): Result => {
  const target = drifting ? rules.speed : 0;
  const pull = 1 - Math.exp(-dt * rules.settle);
  yaw += (target - yaw) * pull;
  pitch -= pitch * pull;
  const next = rotated(pose, yaw * dt, pitch * dt);
  if (Math.abs(yaw - target) > near || Math.abs(pitch) > near) return to({ kind: "coasting", pose: next, yaw, pitch });
  return to(target !== 0 ? { kind: "drifting", pose: next } : { kind: "resting", pose: next });
};

// What every mode does with these events.
type Rates = { yaw: number; pitch: number };
const any = {
  rotate: (state: OrbitState, { yaw, pitch }: Rates): Result => to({ ...state, pose: rotated(state.pose, yaw, pitch) }),
  fling: (state: OrbitState, { yaw, pitch }: Rates): Result => to({
    kind: "coasting", pose: state.pose,
    yaw: MathUtils.clamp(yaw, -fastest, fastest), pitch: MathUtils.clamp(pitch, -fastest, fastest),
  }),
  stop: (state: OrbitState): Result => to({ kind: "resting", pose: state.pose }),
  pose: (state: OrbitState, event: { pose: Pose }): Result => {
    const pose = usable(event.pose);
    return to(pose ? { kind: "resting", pose } : state);
  },
};

/** The state after `event`. Pure. */
export const stepOrbit: (state: OrbitState, event: OrbitEvent, rules: OrbitRules) => Result =
  machine<OrbitState, "kind", OrbitEvent, OrbitRules>("kind", {
    drifting: {
      ...any,
      tick: (state, { dt, drifting }, rules) => drifting
        ? to({ kind: "drifting", pose: rotated(state.pose, rules.speed * dt, 0) })
        : coast(state.pose, rules.speed, 0, dt, false, rules),
    },
    coasting: {
      ...any,
      tick: (state, { dt, drifting }, rules) => coast(state.pose, state.yaw, state.pitch, dt, drifting, rules),
    },
    resting: {
      ...any,
      tick: (state, { dt, drifting }, rules) => drifting && rules.speed !== 0
        ? coast(state.pose, 0, 0, dt, true, rules)
        : to(state),
    },
  });

/** The rates the cube is turning at in `state`, in radians a second. */
export const velocityOf = (state: OrbitState, rules: OrbitRules) =>
  state.kind === "coasting" ? { yaw: state.yaw, pitch: state.pitch }
    : { yaw: state.kind === "drifting" ? rules.speed : 0, pitch: 0 };

export interface OrbitOptions extends OrbitRules {
  /** The orientation to start in. Default a corner toward the viewer. */
  pose?: Pose;
  /** Whether it starts out turning. */
  drifting: boolean;
}

/** Owns the whole cube's orientation and how fast it is turning, kept as an {@link OrbitState}. */
export function createOrbit(options: OrbitOptions) {
  // A corner faces the viewer, as on a cube held up to be looked at.
  const corner = new Quaternion().setFromEuler(new Euler(0.56, -0.74, 0.2));
  const start: Quat = (options.pose && usable(options.pose)) || [corner.x, corner.y, corner.z, corner.w];
  let state: OrbitState = options.drifting && options.speed !== 0
    ? { kind: "drifting", pose: start } : { kind: "resting", pose: start };
  // The stage reads this every frame, so it is kept in step rather than made anew.
  const spin = new Quaternion(...start);

  const send = (event: OrbitEvent) => {
    state = stepOrbit(state, event, options).state;
    spin.set(...state.pose);
  };

  return {
    /** The orientation itself. Read it; change it only through the methods. */
    quaternion: spin as Readonly<Quaternion>,
    get pose(): [number, number, number, number] { return [...state.pose]; },
    get velocity() { return velocityOf(state, options); },
    get state() { return state; },
    /** Turns by these angles now, as a drag does. */
    rotate(yaw: number, pitch: number) { send({ type: "rotate", yaw, pitch }); },
    /** Sets the rate, in radians a second, the cube carries on turning at. */
    fling(yaw: number, pitch: number) { send({ type: "fling", yaw, pitch }); },
    stop() { send({ type: "stop" }); },
    /** Turns to `pose` and stops; ignored if `pose` is not a usable quaternion. */
    setPose(pose: Pose) { send({ type: "pose", pose }); },
    /** Moves `dt` seconds on, easing any fling back to the idle turn, or to stillness without `drifting`. */
    step(dt: number, drifting: boolean) { send({ type: "tick", dt, drifting }); },
  };
}

export type Orbit = ReturnType<typeof createOrbit>;
