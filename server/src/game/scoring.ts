import type { Stroke } from "../../../shared/src/protocol";
import { CELL, GRID_W, GRID_H, paintStroke, type Grid } from "./paint";

const size = GRID_W * GRID_H;

/** 4×4升の平均色を展開する。試しの絵は中間色で代用。 */
export function background(map?: string) {
  const rgb = new Uint8ClampedArray(size * 3);
  if (!map) return rgb.fill(128);
  const bytes = atob(map);
  for (let i = 0; i < size; i++) {
    const j = 2 * (Math.floor(i / (GRID_W * 4)) * (GRID_W / 4) + Math.floor(i % GRID_W / 4));
    const v = bytes.charCodeAt(j) * 256 + bytes.charCodeAt(j + 1);
    rgb[3*i] = (v >> 11) * 255 / 31;
    rgb[3*i+1] = ((v >> 5) & 63) * 255 / 63;
    rgb[3*i+2] = (v & 31) * 255 / 31;
  }
  return rgb;
}

// ブラシのかすれや粒の隙間も含めた概算の被覆率。
const coverage = { pen: 1, marker: .55, watercolor: .64, pencil: .55, spray: .4, eraser: 0 };

export class Ink {
  private colors = new Uint8ClampedArray(size * 3);
  private touched = new Uint8Array(size);
  constructor(private original: Uint8ClampedArray) {}

  draw(grid: Grid, stroke: Stroke, cycle: number) {
    const alpha = (stroke.opacity ?? 100) / 100 * coverage[stroke.brush];
    const rgb = [1, 3, 5].map(k => parseInt(stroke.color.slice(k, k+2), 16));
    this.touched.fill(0);
    paintStroke(grid, stroke, cycle, i => {
      // 1本の線が同じ升を何度通っても、色の合成は1回。
      if (this.touched[i]) return;
      this.touched[i] = 1;
      const base = grid[i] === cycle ? this.colors : this.original;
      for (let k = 0; k < 3; k++) {
        const j = 3*i+k;
        this.colors[j] = base[j] + alpha * (rgb[k] - base[j]);
      }
    });
  }

  /** 元の絵のその場所と、color との差(採点と同じ測り方。0〜255) */
  contrast(color: string, x: number, y: number) {
    const i = 3 * (Math.min(GRID_H - 1, Math.floor(y / CELL)) * GRID_W + Math.min(GRID_W - 1, Math.floor(x / CELL)));
    const [r, g, b] = [1, 3, 5].map((k, n) => parseInt(color.slice(k, k + 2), 16) - this.original[i + n]);
    return Math.sqrt(.3 * r * r + .59 * g * g + .11 * b * b);
  }

  weight(i: number) {
    return .1 + this.stand(i);
  }

  /** その升の目立ち方。元の絵と同じ色なら0 */
  stand(i: number) {
    const j = 3*i;
    const dr = this.colors[j] - this.original[j];
    const dg = this.colors[j+1] - this.original[j+1];
    const db = this.colors[j+2] - this.original[j+2];
    const contrast = Math.sqrt(.3*dr*dr + .59*dg*dg + .11*db*db);
    return 1.1 * contrast / 160;
  }
}

export type Region = { cycle: number; points: number; bonus: number };

/** 同じ回の連結した升をまとめる。1升分の隙間は許し、先頭の升番号を固定IDにする。 */
export function regions(grid: Grid, only?: number, ink?: Ink, cellsPerPoint = 40) {
  const ids = new Int32Array(size).fill(-1);
  const parts = new Map<number, Region>();
  const queue = new Int32Array(size);
  let points = 0, bonus = 0, raw = 0;
  for (let start = 0; start < size; start++) {
    const cycle = grid[start];
    if (cycle < 0 || ids[start] >= 0 || (only !== undefined && cycle !== only)) continue;
    ids[start] = queue[0] = start;
    let count = 1, weight = 0;
    for (let n = 0; n < count; n++) {
      const i = queue[n];
      if (ink) weight += ink.weight(i);
      for (let dy = -2; dy <= 2; dy++) {
        const width = 2 - Math.abs(dy);
        for (let dx = -width; dx <= width; dx++) {
          const x = i % GRID_W + dx;
          const j = i + dy*GRID_W + dx;
          if (x < 0 || x >= GRID_W || grid[j] !== cycle || ids[j] !== -1) continue;
          ids[j] = start;
          queue[count++] = j;
        }
      }
    }
    // 小さな線を分割しても端数が失われないよう、回内で繰り越す。
    const value = weight / cellsPerPoint;
    const base = Math.floor(raw + value) - Math.floor(raw);
    raw += value;
    const rate = value >= 100 ? .30 : value >= 50 ? .20 : value >= 25 ? .10 : value >= 10 ? .05 : 0;
    const extra = Math.floor(value * rate);
    parts.set(start, { cycle, points: base + extra, bonus: extra });
    points += base + extra;
    bonus += extra;
  }
  return { ids, parts, points, bonus };
}
