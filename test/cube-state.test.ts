import { describe, expect, it } from "vitest";
import { Quaternion, Vector3 } from "three";
import { createCube, nextTwist, poseDuring, settle, type Twist } from "../src/cube-state";
// A small deterministic generator, so a failing sequence can be replayed.
const random = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const cell = (v: Vector3) => `${v.x},${v.y},${v.z}`;

describe("the cube of screens stays a cube however long it turns", () => {
  it("starts solved, with nine upright screens on each of six faces", () => {
    const { cubies, screens } = createCube();
    expect(cubies).toHaveLength(27);
    expect(screens).toHaveLength(54);
    for (let face = 0; face < 6; face++) {
      const onFace = screens.filter((screen) => screen.face === face);
      expect(new Set(onFace.map((screen) => `${screen.row},${screen.col}`)).size).toBe(9);
    }
    for (const screen of screens) {
      const outward = new Vector3(0, 0, 1).transformDirection(screen.local);
      expect(outward.dot(cubies[screen.cubie].position)).toBeGreaterThan(0.9);
      expect(screen.seed).toBeGreaterThanOrEqual(0);
      expect(screen.seed).toBeLessThan(1);
    }
  });
  it("keeps every cubie on the lattice and every screen facing outward after 2,000 turns", () => {
    const { cubies, screens } = createCube();
    const next = random(7);
    let twist: Twist | null = null;
    for (let i = 0; i < 2000; i++) {
      const previous: Twist | null = twist;
      twist = nextTwist(previous, next);
      if (previous) expect(twist.axis !== previous.axis || twist.layer !== previous.layer).toBe(true);
      settle(cubies, twist);
    }
    expect(new Set(cubies.map((cubie) => cell(cubie.position))).size).toBe(27);
    for (const cubie of cubies) {
      expect(cubie.position.toArray().every((value) => [-1, 0, 1].includes(value))).toBe(true);
      expect(cubie.quaternion.length()).toBeCloseTo(1, 12);
    }
    const seen = new Set<string>();
    for (const screen of screens) {
      const cubie = cubies[screen.cubie];
      const outward = new Vector3(0, 0, 1).transformDirection(screen.local).applyQuaternion(cubie.quaternion);
      expect(outward.dot(cubie.position)).toBeCloseTo(1, 9);
      seen.add(`${cell(cubie.position)}|${cell(outward.round())}`);
    }
    expect(seen.size).toBe(54);
  });
  it("moves only the turning slice, and a finished turn equals its last frame", () => {
    const { cubies } = createCube();
    const twist: Twist = { axis: 1, layer: 1, turns: -1 };
    const position = new Vector3(), quaternion = new Quaternion();
    const home = cubies.map((cubie) => cubie.position.clone());
    for (const cubie of cubies) {
      poseDuring(cubie, twist, 0.5, position, quaternion);
      // Half-way through, the slice's centre has only turned on the spot; the rest have not moved at all.
      const still = position.distanceTo(cubie.position) < 1e-9 && Math.abs(quaternion.w) > 1 - 1e-9;
      expect(still).toBe(cubie.position.y !== 1);
    }
    const last = cubies.map((cubie) => {
      poseDuring(cubie, twist, 1, position, quaternion);
      return position.clone();
    });
    settle(cubies, twist);
    for (const [index, cubie] of cubies.entries())
      expect(cubie.position.distanceTo(last[index])).toBeLessThan(1e-9);
    // Four quarter turns of one slice bring it home.
    for (let i = 0; i < 3; i++) settle(cubies, twist);
    for (const [index, cubie] of cubies.entries()) {
      expect(cubie.position.equals(home[index])).toBe(true);
      expect(Math.abs(cubie.quaternion.w)).toBeCloseTo(1, 12);
    }
  });
});

