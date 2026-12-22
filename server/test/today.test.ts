import { describe, expect, it } from "vitest";
import { dayOf, lastDays, longest, parseDays, questions, shareText, streak, type Days } from "../../client/src/today";
import { DOODLE_NAMES, planSpot, reach, spotStrokes } from "../../client/src/spot";
import { ART_HEIGHT, ART_WIDTH } from "../../shared/src/art";

const full = [2, 2, 1, 0, 2];
const played = (...days: string[]): Days => Object.fromEntries(days.map((d) => [d, full]));

describe("今日の挑戦", () => {
  it("日本時間の0時に日付が変わる", () => {
    expect(dayOf(Date.parse("2026-12-22T14:59:59Z"))).toBe("2026-12-22");
    expect(dayOf(Date.parse("2026-12-22T15:00:00Z"))).toBe("2026-12-23");
    expect(lastDays("2027-01-02", 4)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
  });

  it("同じ日は同じ5問、違う日は違う問題になり、だんだん印が小さくなる", () => {
    const today = questions("2026-12-22");
    expect(questions("2026-12-22")).toEqual(today);
    expect(questions("2026-12-23")).not.toEqual(today);
    expect(new Set(today.map((q) => q.art.id)).size).toBe(5);
    const sizes = today.map((q) => q.spot.radius);
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
  });

  it("1年分のどの問題も、印が絵の中に収まる", () => {
    for (const day of lastDays("2027-12-22", 365)) for (const { spot } of questions(day)) {
      expect(spot.x - spot.radius).toBeGreaterThan(0);
      expect(spot.x + spot.radius).toBeLessThan(ART_WIDTH);
      expect(spot.y - spot.radius).toBeGreaterThan(0);
      expect(spot.y + spot.radius).toBeLessThan(ART_HEIGHT);
      expect(reach(spot)).toBeGreaterThan(50);
    }
  });

  it("落書きは、どの種類もタップの届く範囲に収まり、同じ問題なら同じ形になる", () => {
    const colors = ["#ff0000", "#00ff00", "#0000ff"];
    for (let style = 0; style < DOODLE_NAMES.length; style++) for (let difficulty = 0; difficulty <= 8; difficulty++) {
      const spot = { ...planSpot(() => (style * 9 + difficulty) / 200, difficulty), style };
      const strokes = spotStrokes(spot, [0, 0, 0], colors);
      expect(spotStrokes(spot, [0, 0, 0], colors)).toEqual(strokes);
      for (const { points } of strokes) for (let i = 0; i < points.length; i += 2) {
        expect(Math.hypot(points[i] - spot.x, points[i + 1] - spot.y)).toBeLessThan(reach(spot));
      }
    }
  });

  it("連続日数は、今日がまだでも昨日までの分を保ち、1日空くと途切れる", () => {
    const days = played("2026-12-18", "2026-12-20", "2026-12-21");
    expect(streak(days, "2026-12-22")).toBe(2);
    expect(streak({ ...days, "2026-12-22": [2, 2] }, "2026-12-22")).toBe(2);
    expect(streak({ ...days, "2026-12-22": full }, "2026-12-22")).toBe(3);
    expect(streak(days, "2026-12-23")).toBe(0);
    expect(longest(played("2026-12-30", "2026-12-31", "2027-01-01", "2027-01-05"))).toBe(3);
    expect(longest({})).toBe(0);
  });

  it("壊れた保存は、その日だけ捨てる", () => {
    expect(parseDays(null)).toEqual({});
    expect(parseDays("{")).toEqual({});
    expect(parseDays("null")).toEqual({});
    expect(parseDays(JSON.stringify({ "2026-12-21": full, "2026-12-22": [3], "2026-99-99": full, x: full, "2026-12-20": [2, 2, 2, 2, 2, 2] })))
      .toEqual({ "2026-12-21": full });
  });

  it("送る文に点と連続日数が入る", () => {
    expect(shareText("2026-12-22", played("2026-12-21", "2026-12-22"), "https://example.com/"))
      .toBe("お絵描きインポスター 今日の挑戦 12/22\n🟢🟢🟡🔴🟢 7/10点\n🔥2日連続\nhttps://example.com/");
  });
});
