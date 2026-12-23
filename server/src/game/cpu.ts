// CPU の動き。描く番ではパレットの色で小さな落書きを描き足し、見つける番では
// 加筆の多さと、元の絵との色の差に応じた確率で指摘する(広く目立つほど見つかりやすい)。
import type { Stroke } from "../../../shared/src/protocol";
import { ART_HEIGHT, ART_WIDTH } from "../../../shared/src/art";
import { DOODLES, placeDoodle } from "./doodles";
import type { Ink } from "./scoring";
import { cellCenter, type Grid } from "./paint";
import { pick, randInt, type Rng } from "./rng";

/**
 * 強さごとの動き。かんたん: 控えめに描き、あまり見破らない / むずかしい: 大胆に描き、よく見破る
 */
const LEVELS = [
  { doodles: [1, 1], radius: [26, 38], thick: 0, findScale: 0.5, cap: 0.5, oldChance: 0.05, guess: 0.3 },
  { doodles: [1, 2], radius: [30, 52], thick: 0.4, findScale: 1, cap: 0.8, oldChance: 0.15, guess: 0.2 },
  { doodles: [2, 3], radius: [38, 62], thick: 0.4, findScale: 1.5, cap: 0.95, oldChance: 0.3, guess: 0.1 },
] as const;

/** CPUごとの性格。draw は部屋で選んだ強さから上下させる段階、find は見破る割合に掛ける倍率 */
export interface Temper { draw: number; find: number }

function level(n: number) {
  return LEVELS[Math.max(0, Math.min(LEVELS.length - 1, Math.round(n)))];
}

const DRAW_BRUSHES = ["pen", "pen", "marker", "watercolor", "pencil"] as const; // 粒のスプレーは形が分からないので使わない
const LEAST_CONTRAST = 30; // これより元の絵に近い色は、描いてもほとんど見えない

/** 加筆1回分の線(強さに応じて1〜3個の落書き)。ink を渡すと、その場所の元の絵に溶けて見えなくなる色を避ける */
export function cpuStrokes(rng: Rng, palette: readonly string[], lv = 1, ink?: Ink): Stroke[] {
  const L = level(lv);
  const out: Stroke[] = [];
  const kinds = Object.values(DOODLES);
  const placed: { x: number; y: number; radius: number }[] = [];
  for (let k = randInt(rng, L.doodles[0], L.doodles[1]); k > 0; k--) {
    const radius = randInt(rng, L.radius[0], L.radius[1]);
    // 同じ回の落書きが重なると1つに数えられるので、離れた場所を探す
    let x = 0, y = 0;
    for (let tries = 0; tries < 12; tries++) {
      x = randInt(rng, 120, ART_WIDTH - 120);
      y = randInt(rng, 120, ART_HEIGHT - 120);
      if (placed.every((p) => Math.hypot(p.x - x, p.y - y) > 1.6 * (p.radius + radius))) break;
    }
    placed.push({ x, y, radius });
    const seen = ink ? palette.filter((c) => ink.contrast(c, x, y) >= LEAST_CONTRAST) : palette;
    const colors = seen.length ? seen : palette;
    const [color, second] = [pick(rng, colors), pick(rng, colors)];
    const brush = pick(rng, DRAW_BRUSHES);
    const size = radius >= 44 && rng() < L.thick ? 1 : 0; // 小さい落書きを太い筆で描くと、潰れて形が分からない
    const { main, accent } = placeDoodle(rng, pick(rng, kinds), x, y, radius);
    for (const points of main) out.push({ color, brush, size, points });
    for (const points of accent) out.push({ color: second, brush, size, points });
  }
  return out;
}

/** パレットから無作為に選んだ色で塗ったときの、1升の目立ち方の平均(全部の絵で測った値) */
const USUAL = 0.39;

/**
 * 見つける番の CPU の指摘。null なら指摘しない。
 * ink を渡すと色も見る。同じ広さでも、絵になじむ色は見つかりにくく、目立つ色は見つかりやすい。
 * keen は見破る割合に掛ける倍率(CPUの性格や人数で変える)
 */
export function cpuFind(rng: Rng, grid: Grid, cycle: number, found: ReadonlySet<number>, lv = 1, ink?: Ink, keen = 1): { x: number; y: number } | null {
  const L = level(lv);
  const fresh: number[] = [];
  const older: number[] = [];
  grid.forEach((v, i) => {
    if (v === cycle) fresh.push(i);
    else if (v >= 0 && !found.has(v)) older.push(i);
  });
  // 今回塗った量が多いほど気づきやすい(ふつうの目立ち方なら、升目600個ほどで8割)
  const eye = fresh.map((i) => ink ? ink.stand(i) / USUAL : 1);
  const seen = eye.reduce((a, b) => a + b, 0);
  const chance = Math.min(L.cap, (0.1 + seen / 850) * L.findScale) * keen;
  if (seen > 0 && rng() < chance) {
    // 目立つ所から先に目に入る
    let at = rng() * seen;
    const k = eye.findIndex((v) => (at -= v) < 0);
    return jitter(rng, cellCenter(fresh[k < 0 ? fresh.length - 1 : k]));
  }
  if (older.length && rng() < L.oldChance * keen) return jitter(rng, cellCenter(pick(rng, older)));
  if (rng() < L.guess) return { x: randInt(rng, 40, ART_WIDTH - 40), y: randInt(rng, 40, ART_HEIGHT - 40) }; // 当てずっぽう
  return null;
}

function jitter(rng: Rng, p: { x: number; y: number }) {
  return { x: Math.round(p.x + (rng() - 0.5) * 20), y: Math.round(p.y + (rng() - 0.5) * 20) };
}
