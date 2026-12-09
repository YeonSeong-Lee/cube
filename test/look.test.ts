import { describe, expect, it } from "vitest";
import { createCube } from "../src/cube-state";
import { defaultLook, lookValues, plainLook } from "../src/look";

describe("look", () => {
  const { screens } = createCube();

  it("leaves most screens plain by default and fixes the rest by seed", () => {
    const looks = screens.map((screen) => lookValues(defaultLook(screen)));
    const plain = looks.filter(([tint, mirror, zoom]) => tint === 0 && !mirror && zoom < 1.05).length;
    expect(plain).toBeGreaterThan(0);
    expect(plain).toBeLessThan(screens.length);
    expect(screens.map((screen) => lookValues(defaultLook(screen)))).toEqual(looks);
  });

  it("shows every picture as it is with plainLook", () => {
    for (const screen of screens) expect(lookValues(plainLook(screen))).toEqual([0, 0, 1]);
  });

  it("brings values out of range back in", () => {
    expect(lookValues({ tint: 9, mirror: true, zoom: 0 })).toEqual([5, 1, 1]);
    expect(lookValues({ tint: -2.4, zoom: Number.NaN })).toEqual([0, 0, 1]);
    expect(lookValues({ tint: 2.6, zoom: 1.5 })).toEqual([3, 0, 1.5]);
  });
});
