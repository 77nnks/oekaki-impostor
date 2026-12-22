// 「増えた印を1つ探す」問題の作り方。見破り挑戦と今日の挑戦で共通に使う(画面に触らないのでテストできる)。
import { ART_WIDTH as W, ART_HEIGHT as H } from "../../shared/src/art";
import type { Stroke } from "../../shared/src/protocol";
import type { Rng } from "../../server/src/game/rng";

export interface Spot { x: number; y: number; radius: number; style: number; tint: number; difficulty: number }

/** 印の場所と形を決める。difficulty は 0〜8 で、大きいほど小さい印になる */
export function planSpot(rng: Rng, difficulty: number): Spot {
  return {
    x: 145 + Math.floor(rng() * (W - 290)),
    y: 179 + Math.floor(rng() * (H - 280)),
    style: Math.floor(rng() * 3),
    tint: Math.floor(rng() * 3),
    radius: 66 - 5 * difficulty,
    difficulty,
  };
}

/** 印の線。色は、その場所の絵の色(pixel)との差が大きい3色から選ぶ */
export function spotStroke({ x, y, radius, style, tint, difficulty }: Spot, pixel: ArrayLike<number>, colors: readonly string[]): Stroke {
  const contrast = (color: string) => [0, 1, 2].reduce((v, i) => v + Math.abs(pixel[i] - parseInt(color.slice(1 + 2 * i, 3 + 2 * i), 16)), 0);
  const palette = [...colors].sort((a, b) => contrast(b) - contrast(a));
  const points: number[] = [];
  for (let i = 0; i <= 40; i++) {
    const a = i * Math.PI / 20;
    const r = style === 0 ? radius * (.72 + .23 * Math.cos(5 * a)) : radius * .77;
    points.push(x + Math.round(r * Math.cos(a)), y + Math.round(r * Math.sin(a) * (style === 1 ? .48 : 1)));
  }
  return { points, brush: "pen", size: difficulty >= 4 ? 0 : 1, color: palette[tint] };
}

export const memorizeSeconds = (difficulty: number) => Math.max(3, 7 - difficulty);
export const findSeconds = (difficulty: number) => 14 - difficulty;
/** タップがここまでの距離なら正解にする */
export const reach = (spot: Spot) => spot.radius + 34;
