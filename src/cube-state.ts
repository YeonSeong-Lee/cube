import { Matrix4, Quaternion, Vector3 } from "three";

export type Axis = 0 | 1 | 2;
/** A quarter turn of one 3×3 slice. `layer` is the slice's coordinate on `axis`. */
export interface Twist {
  axis: Axis;
  layer: -1 | 0 | 1;
  turns: 1 | -1;
}
export interface Cubie {
  /** Lattice coordinates, each -1, 0 or 1 when settled. */
  position: Vector3;
  quaternion: Quaternion;
}
/** One outward face of a cubie. `face`, `row` and `col` name where it sits on the solved cube. */
export interface Screen {
  index: number;
  cubie: number;
  face: number;
  row: number;
  col: number;
  /** A fixed pseudo-random number in [0, 1) that staggers and varies the screen. */
  seed: number;
  /** The screen's placement inside its cubie. */
  local: Matrix4;
}

const axes = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
const turn = new Quaternion();
const seeded = (n: number) => {
  const value = Math.sin(n * 12.9898 + 4.1414) * 43758.5453;
  return value - Math.floor(value);
};

/**
 * The solved cube: 27 cubies and the 54 screens on their outward faces. `inset` is how far a screen
 * sits from its cubie's centre; it must clear the cubie's own surface or the two will flicker.
 */
export function createCube(inset = 0.475) {
  const cubies: Cubie[] = [];
  const screens: Screen[] = [];
  for (let x = -1; x <= 1; x++)
    for (let y = -1; y <= 1; y++)
      for (let z = -1; z <= 1; z++) {
        const cubie = cubies.length;
        const cell = [x, y, z];
        cubies.push({ position: new Vector3(x, y, z), quaternion: new Quaternion() });
        cell.forEach((value, axis) => {
          if (!value) return;
          const normal = axes[axis].clone().multiplyScalar(value);
          // Side faces keep the picture upright; the top and bottom read from the front.
          const up = axis === 1 ? new Vector3(0, 0, -value) : new Vector3(0, 1, 0);
          const right = new Vector3().crossVectors(up, normal);
          const [u, v] = [0, 1, 2].filter((other) => other !== axis).map((other) => cell[other]);
          const index = screens.length;
          screens.push({
            index, cubie, face: axis * 2 + (value > 0 ? 0 : 1), row: v + 1, col: u + 1,
            seed: seeded(index + 1),
            local: new Matrix4().makeBasis(right, up, normal).setPosition(normal.multiplyScalar(inset)),
          });
        });
      }
  return { cubies, screens };
}

const inLayer = (cubie: Cubie, twist: Twist) =>
  Math.round(cubie.position.getComponent(twist.axis)) === twist.layer;

/** Writes where `cubie` is `amount` (0–1) of the way through `twist`; the settled state is not changed. */
export function poseDuring(cubie: Cubie, twist: Twist | null, amount: number,
  position: Vector3, quaternion: Quaternion) {
  position.copy(cubie.position);
  quaternion.copy(cubie.quaternion);
  if (!twist || !inLayer(cubie, twist)) return;
  turn.setFromAxisAngle(axes[twist.axis], amount * twist.turns * Math.PI / 2);
  position.applyQuaternion(turn);
  quaternion.premultiply(turn);
}

// Every settled orientation is a 90° multiple, so each quaternion component is one of these.
const steps = [0, 0.5, Math.SQRT1_2, 1];
const snap = (value: number) => {
  const size = Math.abs(value);
  const nearest = steps.reduce((best, step) => Math.abs(step - size) < Math.abs(best - size) ? step : best);
  return Math.sign(value) * nearest;
};

/** Finishes `twist`, snapping back to the lattice so thousands of turns never drift. */
export function settle(cubies: Cubie[], twist: Twist) {
  for (const cubie of cubies) {
    if (!inLayer(cubie, twist)) continue;
    poseDuring(cubie, twist, 1, cubie.position, cubie.quaternion);
    cubie.position.round();
    const q = cubie.quaternion;
    q.set(snap(q.x), snap(q.y), snap(q.z), snap(q.w)).normalize();
  }
}

/** A random quarter turn that neither repeats nor undoes the slice that has just moved. */
export function nextTwist(previous: Twist | null, random: () => number = Math.random): Twist {
  for (;;) {
    const twist: Twist = {
      axis: Math.floor(random() * 3) as Axis,
      layer: (Math.floor(random() * 3) - 1) as Twist["layer"],
      turns: random() < 0.5 ? 1 : -1,
    };
    if (!previous || twist.axis !== previous.axis || twist.layer !== previous.layer) return twist;
  }
}
