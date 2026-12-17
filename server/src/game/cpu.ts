// CPU の動き。描く番ではパレットの色で少しずつ描き足し、見つける番では
// 加筆の多さに応じた確率で指摘する(多く塗るほど見つかりやすい)。
import { PAINT_BRUSHES, type Stroke } from "../../../shared/src/protocol";
import { ART_HEIGHT, ART_WIDTH } from "../../../shared/src/art";
import { cellCenter, type Grid } from "./paint";
import { pick, randInt, type Rng } from "./rng";

/**
 * 強さごとの動き。かんたん: 控えめに描き、あまり見破らない / むずかしい: 大胆に描き、よく見破る
 */
const LEVELS = [
  { strokes: [1, 1], steps: [4, 10], thick: 0.1, findScale: 0.5, cap: 0.5, oldChance: 0.05, guess: 0.3 },
  { strokes: [1, 2], steps: [6, 16], thick: 0.3, findScale: 1, cap: 0.8, oldChance: 0.15, guess: 0.2 },
  { strokes: [2, 3], steps: [10, 20], thick: 0.5, findScale: 1.5, cap: 0.95, oldChance: 0.3, guess: 0.1 },
] as const;

function level(n: number) {
  return LEVELS[Math.max(0, Math.min(LEVELS.length - 1, Math.round(n)))];
}

/** 加筆1回分の線(強さに応じて1〜3本の短い線) */
export function cpuStrokes(rng: Rng, palette: readonly string[], lv = 1): Stroke[] {
  const L = level(lv);
  const n = randInt(rng, L.strokes[0], L.strokes[1]);
  const out: Stroke[] = [];
  for (let k = 0; k < n; k++) {
    let x = randInt(rng, 120, ART_WIDTH - 120);
    let y = randInt(rng, 120, ART_HEIGHT - 120);
    let angle = rng() * Math.PI * 2;
    const points = [x, y];
    for (let i = randInt(rng, L.steps[0], L.steps[1]); i > 0; i--) {
      angle += (rng() - 0.5) * 1.2;
      x = Math.round(Math.min(ART_WIDTH - 1, Math.max(1, x + Math.cos(angle) * 18)));
      y = Math.round(Math.min(ART_HEIGHT - 1, Math.max(1, y + Math.sin(angle) * 18)));
      points.push(x, y);
    }
    out.push({ color: pick(rng, palette), brush: pick(rng, PAINT_BRUSHES), size: rng() < L.thick ? 1 : 0, points });
  }
  return out;
}

/** 見つける番の CPU の指摘。null なら指摘しない */
export function cpuFind(rng: Rng, grid: Grid, cycle: number, found: ReadonlySet<number>, lv = 1): { x: number; y: number } | null {
  const L = level(lv);
  const fresh: number[] = [];
  const older: number[] = [];
  grid.forEach((v, i) => {
    if (v === cycle) fresh.push(i);
    else if (v >= 0 && !found.has(v)) older.push(i);
  });
  // 今回塗った量が多いほど気づきやすい(升目600個ほどで8割)
  const chance = Math.min(L.cap, (0.1 + fresh.length / 850) * L.findScale);
  if (fresh.length && rng() < chance) return jitter(rng, cellCenter(pick(rng, fresh)));
  if (older.length && rng() < L.oldChance) return jitter(rng, cellCenter(pick(rng, older)));
  if (rng() < L.guess) return { x: randInt(rng, 40, ART_WIDTH - 40), y: randInt(rng, 40, ART_HEIGHT - 40) }; // 当てずっぽう
  return null;
}

function jitter(rng: Rng, p: { x: number; y: number }) {
  return { x: Math.round(p.x + (rng() - 0.5) * 20), y: Math.round(p.y + (rng() - 0.5) * 20) };
}
