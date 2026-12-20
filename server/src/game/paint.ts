// 塗った場所を粗い升目で数える。絵(横1536×縦1024)を 240×160 の升目に分け、
// 線が通った升目を「塗った」とする。得点(面積)と指摘の当たり判定に使う。
import { BRUSHES, BRUSH_RADII, type Stroke } from "../../../shared/src/protocol";
import { GRID_COLUMNS, ART_HEIGHT, ART_WIDTH } from "../../../shared/src/art";

export const GRID_W = GRID_COLUMNS;
export const GRID_H = 160;
export const CELL = ART_WIDTH / GRID_W; // 1升の大きさ(絵の画素) = 6.4
export const MAX_POINTS = 4000; // 1本の線の座標の数の上限(x,y で1点)

/** 升目ごとに、何回目の加筆で塗られたか(-1 は元の絵のまま) */
export type Grid = Int8Array;

export function newGrid(): Grid {
  return new Int8Array(GRID_W * GRID_H).fill(-1);
}

/** 受け取った線が正しい形か(パレットの色・決まった筆・絵の中の整数座標) */
export function validStroke(s: unknown, palette: readonly string[]): s is Stroke {
  if (!s || typeof s !== "object") return false;
  const st = s as Partial<Stroke>;
  if (typeof st.color !== "string" || !palette.includes(st.color)) return false;
  if (!BRUSHES.includes(st.brush as Stroke["brush"])) return false;
  if (st.size !== 0 && st.size !== 1 && st.size !== 2) return false;
  if (st.opacity !== undefined && ![70,85,100].includes(st.opacity)) return false;
  const pts = st.points;
  if (!Array.isArray(pts) || pts.length < 2 || pts.length % 2 !== 0 || pts.length > MAX_POINTS * 2) return false;
  for (let i = 0; i < pts.length; i += 2) {
    const x = pts[i];
    const y = pts[i + 1];
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x > ART_WIDTH || y > ART_HEIGHT) return false;
  }
  return true;
}

/**
 * 線を升目に塗る。まだ塗られていない升目だけに cycle を書き、新しく塗った升目の数を返す。
 * 消しゴムは、その回(cycle)に塗った升目だけを元に戻し、戻した升目の数を負の数で返す
 */
export function paintStroke(grid: Grid, s: Stroke, cycle: number, colorCell?: (i: number) => void, radius?:number): number {
  const erase = s.brush === "eraser";
  const r = radius ?? BRUSH_RADII[s.size];
  const r2 = (r + CELL / 2) ** 2; // 升目の中心が線の太さ+半升以内なら塗ったとみなす
  let added = 0;
  const stamp = (x: number, y: number) => {
    const c0 = Math.max(0, Math.floor((x - r) / CELL));
    const c1 = Math.min(GRID_W - 1, Math.floor((x + r) / CELL));
    const r0 = Math.max(0, Math.floor((y - r) / CELL));
    const r1 = Math.min(GRID_H - 1, Math.floor((y + r) / CELL));
    for (let row = r0; row <= r1; row++) {
      const cy = (row + 0.5) * CELL;
      for (let col = c0; col <= c1; col++) {
        const cx = (col + 0.5) * CELL;
        const i = row * GRID_W + col;
        if ((cx - x) ** 2 + (cy - y) ** 2 > r2) continue;
        if (erase) {
          if (grid[i] === cycle) {
            grid[i] = -1;
            added--;
          }
        } else if (grid[i] === -1 || grid[i] === cycle) {
          colorCell?.(i);
          if (grid[i] === -1) {
            grid[i] = cycle;
            added++;
          }
        }
      }
    }
  };
  const p = s.points;
  stamp(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) {
    const [x0, y0, x1, y1] = [p[i - 2], p[i - 1], p[i], p[i + 1]];
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (CELL / 2)));
    for (let k = 1; k <= steps; k++) stamp(x0 + ((x1 - x0) * k) / steps, y0 + ((y1 - y0) * k) / steps);
  }
  return added;
}

/** 回ごとに塗った升目の数 */
export function countByCycle(grid: Grid, cycles: number): number[] {
  const n = new Array<number>(cycles).fill(0);
  for (const v of grid) if (v >= 0 && v < cycles) n[v]++;
  return n;
}

/**
 * 指摘の当たり判定。指摘した位置から radiusCells 升以内に、まだ見破られていない加筆があれば当たり。
 * 当たったら、いちばん近い升目を塗った回を返す。外れなら null
 */
export function hitCycle(grid: Grid | Int32Array, x: number, y: number, radiusCells: number, found: ReadonlySet<number>): number | null {
  const col = Math.floor(x / CELL);
  const row = Math.floor(y / CELL);
  let best: { d: number; cycle: number } | null = null;
  // タップ座標を升目の左上に丸めず、表示円と塗った升目の交差を判定する。
  const reach = Math.ceil(radiusCells)+1;
  for (let dr = -reach; dr <= reach; dr++) {
    for (let dc = -reach; dc <= reach; dc++) {
      const r = row + dr;
      const c = col + dc;
      if (r < 0 || c < 0 || r >= GRID_H || c >= GRID_W) continue;
      const v = grid[r * GRID_W + c];
      if (v < 0 || found.has(v)) continue;
      const dx = Math.abs(x - (c + .5)*CELL);
      const dy = Math.abs(y - (r + .5)*CELL);
      const gap = Math.max(0,dx-CELL/2)**2 + Math.max(0,dy-CELL/2)**2;
      if (gap > (radiusCells*CELL)**2 + 1e-8) continue;
      const d = dx*dx + dy*dy;
      if (!best || d < best.d) best = { d, cycle: v };
    }
  }
  return best ? best.cycle : null;
}

/** 升目の中心(絵の画素) */
export function cellCenter(i: number): { x: number; y: number } {
  return { x: ((i % GRID_W) + 0.5) * CELL, y: (Math.floor(i / GRID_W) + 0.5) * CELL };
}
