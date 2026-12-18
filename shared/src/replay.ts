import type { Stroke } from "./protocol";

/** 加筆を描いた順に並べ、全体の t(0〜1)まで描いた所で切る。消しゴムも同じ順で効く */
export function partialStrokes<T extends { stroke: Stroke }>(list: readonly T[], t: number): T[] {
  if (t >= 1) return [...list];
  const total = list.reduce((n, x) => n + x.stroke.points.length / 2, 0);
  let left = Math.floor(total * Math.max(0, t));
  const out: T[] = [];
  for (const x of list) {
    const n = x.stroke.points.length / 2;
    if (left <= 0) break;
    if (left >= n) out.push(x);
    else out.push({ ...x, stroke: { ...x.stroke, points: x.stroke.points.slice(0, left * 2) } });
    left -= n;
  }
  return out;
}
