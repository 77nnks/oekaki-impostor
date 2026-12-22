import { describe, expect, it } from "vitest";
import { readPages, writePages, type Page } from "../../client/src/diary-file";

const TODAY = "2026-12-22";
const page = (over: Partial<Page> = {}): Page => ({
  day: "2026-12-20", topic: "空飛ぶクジラ", thumb: "data:image/jpeg;base64,AAAA",
  lines: [{ color: "#ff0000", width: 10, erase: false, points: [1, 2, 300, 400] }, { color: "#00ff00", width: 1, erase: false, fill: true, points: [5, 6] }], ...over,
});
const read = (pages: unknown[]) => readPages(JSON.stringify({ kind: "oekaki-diary", version: 1, pages }), TODAY);

describe("絵日記の控え", () => {
  it("書き出したものを、そのまま読み戻せる", () => {
    const pages = [page(), page({ day: TODAY })];
    expect(readPages(writePages(pages), TODAY)).toEqual({ pages, broken: 0 });
  });

  it("控えではないファイルと、新しい版の控えを見分ける", () => {
    for (const text of ["", "こんにちは", "null", "[]", "{}", '{"kind":"oekaki-diary","version":1}']) expect(readPages(text, TODAY)).toBeNull();
    expect(readPages('{"kind":"oekaki-diary","version":2,"pages":[]}', TODAY)).toBe("newer");
  });

  it("おかしなページだけを捨てる", () => {
    const line = page().lines[0];
    const bad = [
      null, { ...page(), day: "2026-02-30" }, { ...page(), day: "2026-12-23" }, { ...page(), topic: "" }, { ...page(), topic: "あ".repeat(41) },
      { ...page(), thumb: "https://example.com/a.png" }, { ...page(), thumb: 'data:image/jpeg;base64,A" onerror="x' }, { ...page(), lines: [] },
      ...[{ points: [1] }, { points: [1, 9999] }, { points: [1.5, 2] }, { color: "red" }, { width: 0 }, { width: "10" }].map((over) => ({ ...page(), lines: [{ ...line, ...over }] })),
    ];
    expect(read([page(), ...bad])).toEqual({ pages: [page()], broken: bad.length });
  });
});
