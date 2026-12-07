import { describe, expect, it } from "vitest";
import { createCube } from "../src/cube-state";
import { defaultProgram, sheetLayout, wrapChannel } from "../src/broadcast";

describe("every screen always has a channel to show", () => {
  it("wraps whatever a program returns onto an existing channel", () => {
    expect(wrapChannel(0, 5)).toBe(0);
    expect(wrapChannel(7, 5)).toBe(2);
    expect(wrapChannel(-1, 5)).toBe(4);
    expect(wrapChannel(2.9, 5)).toBe(2);
    expect(wrapChannel(Number.NaN, 5)).toBe(0);
    expect(wrapChannel(Infinity, 5)).toBe(0);
  });
  it("keeps the default line-up in range and shows every channel over one cycle", () => {
    const { screens } = createCube();
    for (const count of [1, 2, 7, 12]) {
      for (let epoch = 0; epoch < 40; epoch++)
        for (const screen of screens) {
          const channel = defaultProgram(screen, epoch, count);
          expect(Number.isInteger(channel)).toBe(true);
          expect(channel).toBeGreaterThanOrEqual(0);
          expect(channel).toBeLessThan(count);
        }
      const cycle = new Set(Array.from({ length: count }, (_, epoch) =>
        screens.map((screen) => defaultProgram(screen, epoch, count))).flat());
      expect(cycle.size).toBe(count);
    }
  });
});

describe("the sheet of pictures", () => {
  it("has room for every channel, nearly square, and stays within 4096 pixels", () => {
    for (const count of [1, 2, 3, 4, 7, 9, 16, 50, 200]) {
      const { columns, rows, cell } = sheetLayout(count);
      expect(columns * rows).toBeGreaterThanOrEqual(count);
      expect(Math.abs(columns - rows)).toBeLessThanOrEqual(1);
      expect(columns * cell).toBeLessThanOrEqual(4096);
      expect(rows * cell).toBeLessThanOrEqual(4096);
    }
    expect(sheetLayout(7)).toEqual({ columns: 3, rows: 3, cell: 256 });
  });
});
