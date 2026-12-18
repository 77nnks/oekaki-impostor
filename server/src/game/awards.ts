/** 試合中は公開せず、全員の描く番が終わってから表彰に使う。 */
export function emptyStats() {
  return { score: 0, drawPoints: 0, findPoints: 0, hits: 0, attempts: 0, cells: 0, caught: false, bestCycle: 0 };
}

type Stats = ReturnType<typeof emptyStats>;

/** 同点なら全員に贈る。描かなかった人や全員ゼロの部門は対象外。 */
export function awardsFor(p: Stats, all: Stats[]): string[] {
  const best = (key: "hits" | "cells" | "drawPoints" | "bestCycle") =>
    p[key] > 0 && all.every((other) => other[key] <= p[key]);
  const awards: string[] = [];
  if (p.drawPoints > 0 && !p.caught) awards.push("完全犯罪");
  if (best("hits")) awards.push("名探偵");
  if (best("cells")) awards.push("大胆な画家");
  if (p.attempts >= 3 && p.hits === p.attempts) awards.push("百発百中");
  if (best("drawPoints")) awards.push("ステルスマスター");
  if (best("bestCycle")) awards.push("一攫千金");
  return awards;
}
