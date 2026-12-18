import { describe, expect, it } from "vitest";
import { partialStrokes } from "../../shared/src/replay";
import type { Stroke } from "../../shared/src/protocol";

const s = (n: number): Stroke => ({ color: "#000", brush: "pen", size: 1, points: Array.from({ length: n * 2 }, (_, i) => i) });

describe("答え合わせの再生", () => {
  const list = [{ stroke: s(4), cycle: 0 }, { stroke: s(4), cycle: 1 }];
  it("始めは何も描かない", () => {
    expect(partialStrokes(list, 0)).toEqual([]);
  });
  it("途中では描いた順に途中の線まで出す", () => {
    const half = partialStrokes(list, 0.5);
    expect(half).toHaveLength(1);
    expect(half[0].stroke.points).toHaveLength(8);
    const more = partialStrokes(list, 0.75);
    expect(more).toHaveLength(2);
    expect(more[1].cycle).toBe(1);
    expect(more[1].stroke.points).toHaveLength(4);
  });
  it("最後はすべての線をそのまま出す", () => {
    expect(partialStrokes(list, 1)).toEqual(list);
  });
});
