// お題のイラストの目録。絵そのものは R2 に置き、ここには名前・テーマ・パレットだけを持つ。
// 目録は scripts/stock-art.py が書き足す(手で編集しない)。
import manifest from "./art-manifest.json";

/** 1枚の絵の大きさ(すべてこの大きさにそろえて置く) */
export const ART_WIDTH = 1536;
export const ART_HEIGHT = 1024;
/** 1枚ごとのパレットの色数 */
export const PALETTE_SIZE = 12;

export interface ArtEntry {
  /** 絵の名前(R2 のキーは art/<id>.webp) */
  id: string;
  /** テーマ(docs/art-prompts.md の一覧の名前)。かぶり防止と出し分けに使う */
  theme: string;
  /** 絵から抜き出した色(#rrggbb、多く使われている順) */
  palette: string[];
  /** 目録に加えた日(YYYY-MM-DD) */
  addedAt: string;
}

export const ART: readonly ArtEntry[] = manifest as ArtEntry[];

/** R2 での置き場所 */
export function artKey(id: string): string {
  return `art/${id}.webp`;
}

/** 配信の URL(中継サーバーの /art/<id>.webp)から絵の id を取り出す。形が違えば null */
export function parseArtPath(pathname: string): string | null {
  const m = pathname.match(/^\/art\/([a-z0-9-]{4,40})\.webp$/);
  return m ? m[1] : null;
}

/** 目録の1件が正しい形か。正しくなければ理由を返す */
export function validateArtEntry(e: unknown): string | null {
  if (!e || typeof e !== "object") return "目録の1件がオブジェクトではありません";
  const a = e as Partial<ArtEntry>;
  if (typeof a.id !== "string" || !/^[a-z0-9-]{4,40}$/.test(a.id)) return `id が正しくありません: ${String(a.id)}`;
  if (typeof a.theme !== "string" || !a.theme.trim()) return `${a.id}: theme がありません`;
  if (!Array.isArray(a.palette) || a.palette.length !== PALETTE_SIZE) return `${a.id}: パレットが${PALETTE_SIZE}色ではありません`;
  if (!a.palette.every((c) => typeof c === "string" && /^#[0-9a-f]{6}$/.test(c))) return `${a.id}: パレットの色の形が正しくありません(#rrggbb の小文字)`;
  if (new Set(a.palette).size !== a.palette.length) return `${a.id}: パレットに同じ色があります`;
  if (typeof a.addedAt !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(a.addedAt)) return `${a.id}: addedAt が YYYY-MM-DD ではありません`;
  return null;
}

/** 目録全体の確認。問題の一覧を返す(空なら正しい) */
export function validateManifest(entries: readonly unknown[]): string[] {
  const errors = entries.map(validateArtEntry).filter((x): x is string => x !== null);
  const ids = entries.map((e) => (e as ArtEntry)?.id);
  const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (dup.length) errors.push(`id が重なっています: ${[...new Set(dup)].join(", ")}`);
  return errors;
}
