import { describe, expect, it } from "vitest";
import { resolveOptions } from "../src/options";

describe("resolveOptions", () => {
  it("fills in every default", () => {
    const settings = resolveOptions();
    expect(settings.sources).toHaveLength(6);
    expect(settings.twist).toMatchObject({ enabled: true, duration: 0.72, rest: 0.55 });
    expect(settings.drift).toEqual({ enabled: true, speed: 0.2, settle: 1.8 });
    expect(settings.drag).toMatchObject({ speed: 0.0075, inertia: true });
    expect(settings.lineup).toEqual({ every: 5.5, ripple: 1.4 });
    expect(settings.crossOrigin).toBe("anonymous");
  });

  it("turns `false` into off, and unusable numbers into the defaults", () => {
    const settings = resolveOptions({
      twist: false, drift: false, drag: false, lineup: false, crossOrigin: null,
      maxPixelRatio: -1, spreadShape: { distance: Number.NaN },
    });
    expect(settings.twist.enabled).toBe(false);
    expect(settings.drift.enabled).toBe(false);
    expect(settings.drag).toBeNull();
    expect(settings.lineup.every).toBe(Infinity);
    expect(settings.crossOrigin).toBeNull();
    expect(settings.maxPixelRatio).toBe(1.75);
    expect(settings.spread.distance).toBe(2.8);
    expect(resolveOptions({ twist: { duration: 0, rest: -3 } }).twist).toMatchObject({ duration: 0.72, rest: 0 });
  });

  it("refuses an empty line-up of sources", () => {
    expect(() => resolveOptions({ sources: [] })).toThrow(/at least one/);
  });
});

