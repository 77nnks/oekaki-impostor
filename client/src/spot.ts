// 「増えた落書きを1つ探す」問題の作り方。見破り挑戦と今日の挑戦で共通に使う(画面に触らないのでテストできる)。
import { ART_WIDTH as W, ART_HEIGHT as H } from "../../shared/src/art";
import type { Stroke } from "../../shared/src/protocol";
import { DOODLES, placeDoodle } from "../../server/src/game/doodles";
import { seededRng, type Rng } from "../../server/src/game/rng";

export const DOODLE_NAMES = Object.keys(DOODLES);
/** 印の半径に対する落書きの大きさ。前の丸や花の形と、塗る広さの平均がそろう値 */
const SCALE = 0.93;

export interface Spot { x: number; y: number; radius: number; style: number; tint: number; difficulty: number }

/** 印の場所と形を決める。difficulty は 0〜8 で、大きいほど小さい印になる */
export function planSpot(rng: Rng, difficulty: number): Spot {
  return {
    x: 145 + Math.floor(rng() * (W - 290)),
    y: 179 + Math.floor(rng() * (H - 280)),
    style: Math.floor(rng() * DOODLE_NAMES.length),
    tint: Math.floor(rng() * 3),
    radius: 66 - 5 * difficulty,
    difficulty,
  };
}

/** 増える落書きの名前 */
export const doodleOf = (spot: Spot) => DOODLE_NAMES[spot.style];

/** 落書きの線。色は、その場所の絵の色(pixel)との差が大きい3色から選ぶ */
export function spotStrokes({ x, y, radius, style, tint, difficulty }: Spot, pixel: ArrayLike<number>, colors: readonly string[]): Stroke[] {
  const contrast = (color: string) => [0, 1, 2].reduce((v, i) => v + Math.abs(pixel[i] - parseInt(color.slice(1 + 2 * i, 3 + 2 * i), 16)), 0);
  const palette = [...colors].sort((a, b) => contrast(b) - contrast(a));
  // 傾きなどは場所から決める。今日の挑戦で、全員が同じ形になるように
  const { main, accent } = placeDoodle(seededRng(x * H + y), DOODLES[DOODLE_NAMES[style]], x, y, radius * SCALE);
  const line = (tone: number) => (points: number[]): Stroke => ({ points, brush: "pen", size: difficulty >= 4 ? 0 : 1, color: palette[tone % 3] });
  return [...main.map(line(tint)), ...accent.map(line(tint + 1))];
}

export const memorizeSeconds = (difficulty: number) => Math.max(3, 7 - difficulty);
export const findSeconds = (difficulty: number) => 14 - difficulty;
/** タップがここまでの距離なら正解にする */
export const reach = (spot: Spot) => spot.radius + 34;
