import { describe, expect, it } from "vitest";
import { startLifecycle, transition, type Conditions, type Lifecycle, type LifecycleEvent } from "../src/lifecycle";

const shown: Conditions = { paused: false, onScreen: true, hidden: false, reducedMotion: false };
const change = (conditions: Partial<Conditions>): LifecycleEvent => ({ type: "change", conditions });
const run = (state: Lifecycle, ...events: LifecycleEvent[]) => events.reduce(transition, state);

describe("lifecycle", () => {
  it("starts in the mode its conditions call for", () => {
    expect(startLifecycle(shown).mode).toBe("running");
    expect(startLifecycle({ ...shown, reducedMotion: true }).mode).toBe("still");
    expect(startLifecycle({ ...shown, hidden: true }).mode).toBe("halted");
    expect(startLifecycle({ ...shown, onScreen: false, reducedMotion: true }).mode).toBe("halted");
  });

  it("halts for any one of pause, hidden tab or off screen, and resumes only once all have cleared", () => {
    let state = run(startLifecycle(shown), change({ paused: true }), change({ hidden: true }));
    expect(state.mode).toBe("halted");
    state = transition(state, change({ paused: false }));
    expect(state.mode).toBe("halted");
    state = transition(state, change({ hidden: false }));
    expect(state.mode).toBe("running");
  });

  it("moves between running and still with reduced motion", () => {
    const still = transition(startLifecycle(shown), change({ reducedMotion: true }));
    expect(still.mode).toBe("still");
    expect(transition(still, change({ reducedMotion: false })).mode).toBe("running");
  });

  it("stays failed whatever the page does next", () => {
    const failed = run(startLifecycle(shown), { type: "fail" });
    expect(failed.mode).toBe("failed");
    const later = run(failed, change({ paused: true }), change({ paused: false }), change({}), { type: "fail" });
    expect(later.mode).toBe("failed");
    // The conditions are still kept up to date.
    expect(run(failed, change({ hidden: true })).conditions.hidden).toBe(true);
  });

  it("fails from halted too, and ends in disposed from anywhere", () => {
    expect(run(startLifecycle({ ...shown, paused: true }), { type: "fail" }).mode).toBe("failed");
    for (const start of [shown, { ...shown, reducedMotion: true }, { ...shown, paused: true }]) {
      const disposed = run(startLifecycle(start), { type: "dispose" });
      expect(disposed.mode).toBe("disposed");
      expect(run(disposed, change({ paused: false }), { type: "fail" }).mode).toBe("disposed");
    }
    expect(run(startLifecycle(shown), { type: "fail" }, { type: "dispose" }).mode).toBe("disposed");
  });
});
