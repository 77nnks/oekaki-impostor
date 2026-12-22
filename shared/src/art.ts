// お題のイラストの目録。絵そのものは R2 に置き、ここには名前・テーマ・パレットと採点用の縮小色データを持つ。
// 目録は scripts/stock-art.py が書き足す(手で編集しない)。
// 採点用の縮小色データは大きいので art-colors.json に分け、読み込んだ側が attachColorMaps でつなぐ
// (サーバーは起動時、クライアントは最初の画面を出したあとに後から読み込む)。
import manifest from "./art-manifest.json";

/** 1枚の絵の大きさ(すべてこの大きさにそろえて置く) */
export const ART_WIDTH = 1536;
export const ART_HEIGHT = 1024;
// 1536px の原画を横240升で判定。操作用のつかみ幅とは別にする。
export const HIT_CELLS = 4;
export const GRID_COLUMNS = 240;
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
  world?: number;
  difficulty?: number;
  colorMap?: string; // 60×40 RGB565、試しの絵は省略
}

export const ART: readonly ArtEntry[] = manifest as ArtEntry[];

/** art-colors.json(id → 採点用の縮小色データ)を目録の各件につなぐ */
export function attachColorMaps(maps: Readonly<Record<string, string>>): void {
  for (const a of ART) a.colorMap ??= maps[a.id];
}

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

/**
 * 試しの絵。目録が空のとき・絵を読み込めないとき(開発中や自動テスト)に使う。
 * 絵はアプリの中で図形から描く(client/src/sampleArt.ts)ので、R2 には置かない。
 */
export const SAMPLE_ART: readonly ArtEntry[] = [
  {
    id: "sample-room",
    theme: "試し: 窓辺の部屋",
    palette: ["#f3e6c8", "#8a5a3b", "#d9824b", "#9fc7e8", "#4a6b8a", "#e8b04a", "#6b8e4e", "#c94f4f", "#2f2a35", "#ffffff", "#b58fc2", "#f2a7a0"],
    addedAt: "2026-12-17",
  },
  {
    id: "sample-park",
    theme: "試し: 公園",
    palette: ["#bfe3f2", "#7cb85a", "#4e8a3a", "#f4d35e", "#e07a5f", "#8d6e63", "#ffffff", "#3d5a80", "#f2cc8f", "#81b29a", "#2b2d42", "#ef8fb0"],
    addedAt: "2026-12-17",
  },
];

/** 同じ部屋では全種類を使い切ってから次の一巡へ。周回の境目でも同じ試合の絵は避ける。 */
export function stagePool(world: number, difficulty: number) {
  return ART.filter(a => (!world || a.world === world) && (!difficulty || a.difficulty === difficulty));
}

export function pickArt(rng: () => number, used: Set<string>, inMatch: ReadonlySet<string>, pool: readonly ArtEntry[] = ART.length ? ART : SAMPLE_ART): ArtEntry {
  if (!pool.length) pool = SAMPLE_ART;
  let fresh = pool.filter(a => !used.has(a.id));
  // 絞り込みを切り替えても、別のワールドの履歴を消さない。
  if (!fresh.length || (fresh.every(a => inMatch.has(a.id)) && pool.length > inMatch.size)) {
    for (const a of pool) used.delete(a.id);
    fresh = pool.filter(a => !used.has(a.id));
    if (!fresh.length) fresh = [...pool];
  }
  const unique = fresh.filter((a) => !inMatch.has(a.id));
  const themes = new Set(pool.filter(a => inMatch.has(a.id)).map(a => a.theme));
  const different = unique.filter(a => !themes.has(a.theme));
  const from = different.length ? different : unique.length ? unique : fresh;
  const art = from[Math.floor(rng() * from.length)];
  used.add(art.id);
  return art;
}

/** id から目録の1件を探す(試しの絵も含む) */
export function findArt(id: string): ArtEntry | undefined {
  return ART.find((a) => a.id === id) ?? SAMPLE_ART.find((a) => a.id === id);
}
