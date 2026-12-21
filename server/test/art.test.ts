import { describe, expect, it } from "vitest";
import artColors from "../../shared/src/art-colors.json";
import { stagePool, pickArt, ART, PALETTE_SIZE, artKey, parseArtPath, validateArtEntry, validateManifest } from "../../shared/src/art";

const ok = {
  id: "a1b2c3d4",
  theme: "窓辺の部屋",
  palette: Array.from({ length: PALETTE_SIZE }, (_, i) => `#${(i * 0x111111).toString(16).padStart(6, "0")}`),
  addedAt: "2026-12-17",
};

describe("お題の絵の目録", () => {
  it("リポジトリの目録はすべて正しい形", () => {
    expect(validateManifest(ART)).toEqual([]);
  });
  it("採点用の縮小色データは目録の絵とちょうど対応し、目録の各件につながっている", () => {
    expect(Object.keys(artColors).sort()).toEqual(ART.map(a => a.id).sort());
    expect(ART.every(a => a.colorMap === (artColors as Record<string, string>)[a.id])).toBe(true);
  });
  it("全18通りで4人分の絵があり、絞り込みの周回で別ワールドの履歴を消さない", () => {
    for (let w = 1; w <= 6; w++) for (let d = 1; d <= 3; d++) {
      const pool = stagePool(w, d);
      expect(pool.length).toBeGreaterThanOrEqual(4);
      const used = new Set(ART.map(a => a.id));
      pickArt(() => 0, used, new Set(), pool);
      expect(used.size).toBe(ART.length - pool.length + 1);
    }
    expect(ART.every(a => a.world && a.difficulty)).toBe(true);
  });
  it("正しい1件は通す", () => {
    expect(validateArtEntry(ok)).toBeNull();
    expect(artKey(ok.id)).toBe("art/a1b2c3d4.webp");
  });
  it("パレットの色数・形・重なりを確かめる", () => {
    expect(validateArtEntry({ ...ok, palette: ok.palette.slice(1) })).toMatch(/12色/);
    expect(validateArtEntry({ ...ok, palette: [...ok.palette.slice(1), "#FFFFFF"] })).toMatch(/形/);
    expect(validateArtEntry({ ...ok, palette: [...ok.palette.slice(1), ok.palette[1]] })).toMatch(/同じ色/);
  });
  it("id の重なりを見つける", () => {
    expect(validateManifest([ok, ok])).toEqual([expect.stringMatching(/重なって/)]);
  });
});

describe("絵の配信 URL", () => {
  it("/art/<id>.webp から id を取り出す", () => {
    expect(parseArtPath("/art/a1b2c3d4.webp")).toBe("a1b2c3d4");
  });
  it("形が違う URL は受け付けない", () => {
    expect(parseArtPath("/art/../secret.webp")).toBeNull();
    expect(parseArtPath("/art/A1B2C3D4.webp")).toBeNull();
    expect(parseArtPath("/art/a1b2c3d4.png")).toBeNull();
    expect(parseArtPath("/art/abc.webp")).toBeNull();
  });
});
