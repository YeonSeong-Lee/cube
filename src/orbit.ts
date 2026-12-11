import { Euler, MathUtils, Quaternion, Vector3 } from "three";
import type { Pose } from "./options";

export interface OrbitOptions {
  /** The orientation to start in. Default a corner toward the viewer. */
  pose?: Pose;
  /** Radians a second the cube turns about the vertical while left alone. */
  speed: number;
  /** How quickly, per second, a fling eases back to the idle turn. */
  settle: number;
  /** Whether it starts out turning. */
  drifting: boolean;
}

const vertical = new Vector3(0, 1, 0), horizontal = new Vector3(1, 0, 0);
// The fastest a fling may turn the cube, in radians a second.
const fastest = 9;

/** Owns the whole cube's orientation and how fast it is turning. */
export function createOrbit(options: OrbitOptions) {
  // A corner faces the viewer, as on a cube held up to be looked at.
  const spin = new Quaternion().setFromEuler(new Euler(0.56, -0.74, 0.2));
  const velocity = { yaw: options.drifting ? options.speed : 0, pitch: 0 };
  const step = new Quaternion();

  const rotate = (yaw: number, pitch: number) => {
    spin.premultiply(step.setFromAxisAngle(vertical, yaw))
      .premultiply(step.setFromAxisAngle(horizontal, pitch)).normalize();
  };
  /** False, and nothing changed, for a pose that is not a usable quaternion. */
  const turnTo = (pose: Pose) => {
    const next = new Quaternion(pose[0], pose[1], pose[2], pose[3]);
    if (pose.length < 4 || !pose.every(Number.isFinite) || next.lengthSq() === 0) return false;
    spin.copy(next.normalize());
    return true;
  };
  if (options.pose) turnTo(options.pose);

  return {
    /** The orientation itself. Read it; change it only through the methods. */
    quaternion: spin as Readonly<Quaternion>,
    get pose(): [number, number, number, number] { return [spin.x, spin.y, spin.z, spin.w]; },
    get velocity() { return { ...velocity }; },
    /** Turns by these angles now, as a drag does. */
    rotate,
    /** Sets the rate, in radians a second, the cube carries on turning at. */
    fling(yaw: number, pitch: number) {
      velocity.yaw = MathUtils.clamp(yaw, -fastest, fastest);
      velocity.pitch = MathUtils.clamp(pitch, -fastest, fastest);
    },
    stop() {
      velocity.yaw = velocity.pitch = 0;
    },
    /** Turns to `pose` and stops; ignored if `pose` is not a usable quaternion. */
    setPose(pose: Pose) {
      if (turnTo(pose)) velocity.yaw = velocity.pitch = 0;
    },
    /** Moves `dt` seconds on, easing any fling back to the idle turn, or to stillness without `drifting`. */
    step(dt: number, drifting: boolean) {
      const pull = 1 - Math.exp(-dt * options.settle);
      velocity.yaw += ((drifting ? options.speed : 0) - velocity.yaw) * pull;
      velocity.pitch += (0 - velocity.pitch) * pull;
      rotate(velocity.yaw * dt, velocity.pitch * dt);
    },
  };
}

export type Orbit = ReturnType<typeof createOrbit>;
