import { it, expect } from "vitest";
import { ART } from "../../shared/src/art";
import { background, Ink, regions } from "../src/game/scoring";
import { newGrid, GRID_W } from "../src/game/paint";
import type { Stroke } from "../../shared/src/protocol";

it("全ステージの色データを復号できる", () => {
  for (const art of ART) expect(atob(art.colorMap!).length).toBe(60*40*2);
});

it("背景との差と濃さで点が変わり、上塗りと消しゴムも反映する", () => {
  const ink = new Ink(background().fill(0));
  const grid = newGrid();
  const stroke: Stroke = { color: "#ffffff", brush: "pen", size: 2, points: [50, 100, 1500, 100] };
  function score(s: Partial<Stroke>) {
    ink.draw(grid, { ...stroke, ...s }, 0);
    return regions(grid, 0, ink);
  }
  const dark = score({color: "#000000"});
  const faint = score({opacity: 70});
  const bold = score({});
  expect(dark.points).toBeLessThan(faint.points);
  expect(faint.points).toBeLessThan(bold.points);
  expect(bold.bonus).toBeGreaterThan(0);
  expect(score({ color: "#000000" }).points).toBe(dark.points);
  expect(score({brush: "eraser"}).points).toBe(0);
  expect(score({opacity: 70}).points).toBe(faint.points);
});

it("隙間1升はつなぎ、段の折り返しと別の回はつなげない", () => {
  const grid = newGrid();
  grid[0] = grid[2] = grid[GRID_W-1] = grid[GRID_W] = 0;
  grid[3] = 1;
  const {ids, parts} = regions(grid);
  expect(ids[0]).toBe(ids[2]);
  expect(parts.size).toBe(3);
});
