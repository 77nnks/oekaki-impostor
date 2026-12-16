import { describe, expect, it } from "vitest";
import { ART, PALETTE_SIZE, artKey, validateArtEntry, validateManifest } from "../../shared/src/art";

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
