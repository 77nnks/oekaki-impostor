// 目録の絵がすべて art/images/ にあるか(main に入ると upload-art.yml がここから R2 に上げる)
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = new URL("../../", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("shared/src/art-manifest.json", root), "utf8"));

describe("絵のファイル", () => {
  it("目録の絵はすべて art/images/ にある", () => {
    const missing = manifest.filter((a) => !existsSync(fileURLToPath(new URL(`art/images/${a.id}.webp`, root)))).map((a) => a.id);
    expect(missing).toEqual([]);
  });
});
