import { describe, expect, it } from "vitest";
import { CELL, GRID_W, countByCycle, hitCycle, newGrid, paintStroke, validStroke } from "../src/game/paint";
import type { Stroke } from "../../shared/src/protocol";

const s = (points: number[], size: 0 | 1 | 2 = 1): Stroke => ({ color: "#000000", brush: "pen", size, points });

describe("升目に塗る", () => {
  it("指摘円が升目の辺や角に接すれば当たり、少しでも離れたら外れ", () => {
    const g = newGrid();
    g[10*GRID_W+10]=1;
    const hit=(x:number,y:number)=>hitCycle(g,x*CELL,y*CELL,4,new Set());
    expect(hit(6,10.5)).toBe(1);
    expect(hit(5.99,10.5)).toBeNull();
    expect(hit(7.6,6.8)).toBe(1);
    expect(hit(7.6,6.79)).toBeNull();
  });

  it("太い線ほど多く塗り、同じ場所を2度塗っても増えない", () => {
    const thin = paintStroke(newGrid(), s([100, 100, 500, 100], 0), 0);
    const thick = paintStroke(newGrid(), s([100, 100, 500, 100], 2), 0);
    expect(thick).toBeGreaterThan(thin * 2);
    const g = newGrid();
    const first = paintStroke(g, s([100, 100, 500, 100]), 0);
    expect(paintStroke(g, s([100, 100, 500, 100]), 1)).toBe(0);
    expect(countByCycle(g, 2)).toEqual([first, 0]);
  });

  it("消しゴムは、その回に塗った升目だけを戻す(前の回の分と元の絵はそのまま)", () => {
    const g = newGrid();
    const old = paintStroke(g, s([100, 100, 500, 100]), 0);
    const now = paintStroke(g, s([100, 300, 500, 300]), 1);
    const eraser = (pts: number[]): Stroke => ({ ...s(pts), brush: "eraser" });
    // 前の回の線の上を消しても変わらない
    expect(paintStroke(g, eraser([100, 100, 500, 100]), 1)).toBe(0);
    // この回の線の半分を消すと、その分だけ減る
    const removed = paintStroke(g, eraser([100, 300, 300, 300]), 1);
    expect(removed).toBeLessThan(0);
    expect(countByCycle(g, 2)).toEqual([old, now + removed]);
    // 消した場所にはまた塗れる
    expect(paintStroke(g, s([100, 300, 300, 300]), 1)).toBe(-removed);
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

describe("CPUの強さ", () => {
  it("むずかしいほど多く描き、よく見破る", async () => {
    const { cpuStrokes, cpuFind } = await import("../src/game/cpu");
    const { seededRng } = await import("../src/game/rng");
    const pal = ["#000000"];
    const area = (lv: number) => {
      const rng = seededRng(7);
      let cells = 0;
      for (let t = 0; t < 200; t++) {
        const g = newGrid();
        for (const st of cpuStrokes(rng, pal, lv)) cells += paintStroke(g, st, 0);
      }
      return cells;
    };
    expect(area(0)).toBeLessThan(area(1));
    expect(area(1)).toBeLessThan(area(2));
    // 同じ加筆に対して、何回指摘して当てられるか
    const g = newGrid();
    paintStroke(g, s([300, 300, 700, 300], 1), 0);
    const hits = (lv: number, keen = 1) => {
      const rng = seededRng(11);
      let n = 0;
      for (let t = 0; t < 500; t++) {
        const tap = cpuFind(rng, g, 0, new Set(), lv, undefined, keen);
        if (tap && hitCycle(g, tap.x, tap.y, 4, new Set()) === 0) n++;
      }
      return n;
    };
    expect(hits(0)).toBeLessThan(hits(1));
    expect(hits(1)).toBeLessThan(hits(2));
    expect(hits(1, .6)).toBeLessThan(hits(1)); // 性格や人数による倍率
  });
});

it("CPUは、同じ広さでも元の絵となじむ色は見逃しやすく、目立つ色はよく見破る", async () => {
  const { cpuFind } = await import("../src/game/cpu");
  const { Ink, background } = await import("../src/game/scoring");
  const { seededRng } = await import("../src/game/rng");
  const hits = (color: string) => {
    const g = newGrid();
    const ink = new Ink(background()); // 一面の灰色 #808080
    ink.draw(g, { ...s([300, 300, 700, 300], 1), color }, 0);
    const rng = seededRng(11);
    let n = 0;
    for (let t = 0; t < 500; t++) {
      const tap = cpuFind(rng, g, 0, new Set(), 1, ink);
      if (tap && hitCycle(g, tap.x, tap.y, 4, new Set()) === 0) n++;
    }
    return n;
  };
  const [same, near, far] = ["#808080", "#a08070", "#ffff00"].map(hits);
  expect(same).toBeLessThan(25); // 見えない線には、当てずっぽうでしか当たらない
  expect(same).toBeLessThan(near);
  expect(near).toBeLessThan(far);
});

describe("CPUの落書き", () => {
  it("どの形も、大きさや傾きが変わっても1つの加筆として数えられる", async () => {
    const { DOODLES, placeDoodle } = await import("../src/game/doodles");
    const { regions } = await import("../src/game/scoring");
    const { seededRng } = await import("../src/game/rng");
    const rng = seededRng(4);
    for (const [name, doodle] of Object.entries(DOODLES)) for (const radius of [26, 38, 50, 62]) for (let t = 0; t < 10; t++) {
      const g = newGrid();
      const { main, accent } = placeDoodle(rng, doodle, 500, 500, radius);
      for (const points of [...main, ...accent]) paintStroke(g, s(points), 0);
      expect(regions(g).parts.size, `${name} ${radius}`).toBe(1);
    }
  });

  it("正しい形の線だけを描き、元の絵に溶ける色は避ける", async () => {
    const { cpuStrokes } = await import("../src/game/cpu");
    const { Ink, background } = await import("../src/game/scoring");
    const { seededRng } = await import("../src/game/rng");
    const rng = seededRng(5);
    const ink = new Ink(background()); // 一面の灰色 #808080
    const pal = ["#828282", "#7a7a7a", "#ff0000"];
    for (let t = 0; t < 200; t++) for (const st of cpuStrokes(rng, pal, t % 3, ink)) {
      expect(validStroke(st, pal)).toBe(true);
      expect(st.color).toBe("#ff0000");
    }
    // 見える色が1つもないときも、描かずに終わらない
    expect(cpuStrokes(rng, pal.slice(0, 2), 1, ink).length).toBeGreaterThan(0);
  });
});

it("見えなくなる濃さや指定外の値を受け付けない", () => {
  const line=s([1,2,3,4]);
  for(const opacity of [70,85,100]) expect(validStroke({...line,opacity},[line.color])).toBe(true);
  for(const opacity of [0,69,101,"70",null]) expect(validStroke({...line,opacity},[line.color])).toBe(false);
});
