import { describe, expect, it } from "vitest";
import { lastDays } from "../../client/src/today";
import { monthDays, moveMonth, topicCount, topicOf } from "../../client/src/topics";

describe("今日のお題", () => {
  it("同じ日は同じお題で、一巡するまで重ならない", () => {
    expect(topicOf("2026-12-22")).toBe(topicOf("2026-12-22"));
    const start = Math.ceil(Date.parse("2026-12-22") / 86400000 / topicCount) * topicCount;
    const last = new Date((start + topicCount - 1) * 86400000).toISOString().slice(0, 10);
    const round = lastDays(last, topicCount).map(topicOf);
    expect(new Set(round).size).toBe(topicCount);
    expect(round.every((t) => t && t.length <= 14)).toBe(true);
    const next = lastDays(new Date((start + 2 * topicCount - 1) * 86400000).toISOString().slice(0, 10), topicCount).map(topicOf);
    expect(next).not.toEqual(round);
  });

  it("月の表は曜日がそろい、うるう年と年またぎも正しい", () => {
    const dec = monthDays("2026-12");
    expect(dec.slice(0, 3)).toEqual([null, null, "2026-12-01"]); // 火曜日
    expect(dec.at(-1)).toBe("2026-12-31");
    expect(monthDays("2028-02").at(-1)).toBe("2028-02-29");
    expect([moveMonth("2026-12", 1), moveMonth("2027-01", -1)]).toEqual(["2027-01", "2026-12"]);
  });
});
