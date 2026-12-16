import { describe, expect, it } from "vitest";
import { CELL, GRID_W, countByCycle, hitCycle, newGrid, paintStroke, validStroke } from "../src/game/paint";
import type { Stroke } from "../../shared/src/protocol";

const s = (points: number[], size: 0 | 1 | 2 = 1): Stroke => ({ color: "#000000", brush: "pen", size, points });

describe("升目に塗る", () => {
  it("太い線ほど多く塗り、同じ場所を2度塗っても増えない", () => {
    const thin = paintStroke(newGrid(), s([100, 100, 500, 100], 0), 0);
    const thick = paintStroke(newGrid(), s([100, 100, 500, 100], 2), 0);
    expect(thick).toBeGreaterThan(thin * 2);
    const g = newGrid();
    const first = paintStroke(g, s([100, 100, 500, 100]), 0);
    expect(paintStroke(g, s([100, 100, 500, 100]), 1)).toBe(0);
    expect(countByCycle(g, 2)).toEqual([first, 0]);
  });

  it("点1つでも塗れる。絵の外にははみ出さない", () => {
    const g = newGrid();
    expect(paintStroke(g, s([0, 0, 0, 0], 2), 0)).toBeGreaterThan(0);
    expect(g[0]).toBe(0);
  });

  it("指摘の当たり判定: 近ければ当たり、見破り済みの回は当たらない", () => {
    const g = newGrid();
    paintStroke(g, s([300, 300, 400, 300]), 2);
    expect(hitCycle(g, 350, 300 + CELL * 3, 4, new Set())).toBe(2);
    expect(hitCycle(g, 350, 600, 4, new Set())).toBeNull();
    expect(hitCycle(g, 350, 300, 4, new Set([2]))).toBeNull();
  });

  it("線の形の確認", () => {
    const pal = ["#000000"];
    expect(validStroke(s([1, 2, 3, 4]), pal)).toBe(true);
    expect(validStroke(s([1, 2, 3]), pal)).toBe(false);
    expect(validStroke(s([1.5, 2]), pal)).toBe(false);
    expect(validStroke(s([-1, 2]), pal)).toBe(false);
    expect(validStroke({ ...s([1, 2]), color: "#ffffff" }, pal)).toBe(false);
    expect(validStroke(s(new Array(GRID_W * 100).fill(1)), pal)).toBe(false);
  });
});
