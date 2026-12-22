import { describe, expect, it } from "vitest";
import { decodeLetter, encodeLetter, letterCode, letterUrl, MAX_BYTES, spotsOf, tidy, type Letter } from "../../client/src/letter";
import { hitCycle, validStroke } from "../../server/src/game/paint";
import { ART } from "../../shared/src/art";

const art = ART[3];
const curve = tidy(Array.from({ length: 300 }, (_, i) => [300 + i * 2, Math.round(400 + 60 * Math.sin(i / 20))]).flat());
const letter: Letter = {
  art: art.id, name: "のん🎨", strokes: [
    { color: art.palette[11], brush: "pen", size: 0, points: curve },
    { color: art.palette[0], brush: "spray", size: 2, points: [1536, 1024] },
    { color: art.palette[5], brush: "watercolor", size: 1, points: tidy([0, 0, 1535, 2]) },
  ],
};

describe("挑戦状", () => {
  it("リンクにして戻しても、送った人と同じ線になる", () => {
    const url = letterUrl(letter, "https://example.com");
    expect(letterCode(new URL(url).hash)).toBe(encodeLetter(letter));
    expect(decodeLetter(encodeLetter(letter))).toEqual(letter);
    expect(letter.strokes.every((s) => validStroke(s, art.palette))).toBe(true);
  });

  it("線の点を減らしても、形はほとんど変わらない", () => {
    expect(curve.length).toBeLessThan(100);
    for (let i = 0; i < curve.length; i += 2) expect(Math.abs(curve[i + 1] - (400 + 60 * Math.sin((curve[i] - 300) / 40)))).toBeLessThan(4);
    expect(tidy([10, 10, 10, 10])).toEqual([10, 10]);
    const long = tidy([0, 0, 1536, 1024]);
    for (let i = 2; i < long.length; i++) expect(Math.abs(long[i] - long[i - 2])).toBeLessThanOrEqual(254);
  });

  it("途中で切れたリンクはどこで切れても開かない", () => {
    const code = encodeLetter(letter);
    for (let n = 0; n < code.length; n++) expect(decodeLetter(code.slice(0, n))).toBeNull();
  });

  it("でたらめな文字列や範囲外の値で落ちない", () => {
    for (const bad of ["", "<script>", "AAAA", "A".repeat(MAX_BYTES * 2), encodeLetter({ ...letter, strokes: [] })]) expect(decodeLetter(bad)).toBeNull();
    const bytes = [...atob(encodeLetter(letter).replace(/-/g, "+").replace(/_/g, "/"))].map((c) => c.charCodeAt(0));
    for (let i = 0; i < bytes.length; i++) for (const v of [0, 127, 255]) {
      const copy = [...bytes];
      copy[i] = v;
      const read = decodeLetter(btoa(String.fromCharCode(...copy)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""));
      if (read) expect(read.strokes.every((s) => validStroke(s, ART.find((a) => a.id === read.art)!.palette))).toBe(true);
    }
  });

  it("離れた加筆を別の場所として数え、それぞれ当てられる", () => {
    const { ids, boxes, count } = spotsOf(letter.strokes);
    expect(count).toBe(3);
    const first = hitCycle(ids, curve[0], curve[1], 4, new Set())!;
    expect(boxes.get(first)!.left).toBeLessThan(310);
    expect(hitCycle(ids, curve[0], curve[1], 4, new Set([first]))).toBeNull();
  });
});
