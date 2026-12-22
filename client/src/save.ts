// 記録の引き継ぎ: 端末に保存した戦績などを短い文字列にして、リンクだけで別の端末に渡す(サーバーには何も保存しない)。
// 受け取る文字列は誰でも作れるので、読むときは形と範囲をすべて確かめる。
import { byId, catalog, cleanAvatar, medals, type Avatar, type Totals } from "../../shared/src/avatar";
import { STAMPS } from "../../shared/src/protocol";
import { DOODLE_NAMES } from "./spot";
import { DAILY_KEY, lastDays, longest, parseDays, type Days } from "./today";

export interface Match { at: number; score: number; rank: number; players: number; hits: number }
export interface Records {
  bonus: number;
  positiveScore: number;
  games: number;
  wins: number;
  best: number | null;
  hits: number;
  awards: string[];
  recent: Match[];
}
export interface Save {
  name: string;
  solo: Records;
  online: Records;
  daily: Days;
  challenge: number;
  /** 落書き図鑑: 名前ごとの見つけた回数 */
  doodles: Record<string, number>;
  /** キャラごとの仲良し度 */
  bond: Record<string, number>;
  avatar: Avatar;
  purchases: string[];
  faves: number[];
}
/** localStorage のうち使う分だけ(テストでは手元の入れ物に替える) */
interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const VERSION = 1;
const MAX_CODE = 20000;
const BEFORE_KEY = "oi.before";
export const DOODLE_KEY = "oi.doodles";
const bodies = catalog.filter((i) => i.slot === "body").map((i) => i.id);
const KEYS = ["oi.name", "oi.records.solo", "oi.records.online", DAILY_KEY, "oi.challenge", DOODLE_KEY, "oi.atelier", "oi.faves",
  "oi.howtoSeen", "oi.tutorial", ...bodies.map((id) => `oi.bond.${id}`)];

export function parseRecords(raw: string | null): Records {
  const empty: Records = { positiveScore: 0, bonus: 0, games: 0, wins: 0, best: null, hits: 0, awards: [], recent: [] };
  if (!raw) return empty;
  const data = JSON.parse(raw) as Records;
  if (![data.games, data.wins, data.hits, data.best].every(Number.isSafeInteger)
    || !Array.isArray(data.awards) || !Array.isArray(data.recent)
    || !data.recent.every((m) => [m.at, m.score, m.rank, m.players, m.hits].every(Number.isSafeInteger))) {
    throw new Error("戦績の形式が不正です");
  }
  // 旧版では累計得点・称号の回数を保存していない。残っている履歴と獲得済みの称号から引き継ぐ。
  data.positiveScore ??= data.recent.reduce((sum, m) => sum + Math.max(0, m.score), 0);
  data.bonus ??= data.awards.length * 10;
  if (![data.positiveScore, data.bonus].every(Number.isSafeInteger)) throw new Error("戦績の形式が不正です");
  return data;
}

const count = (value: unknown) => {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : 0;
};
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const parse = (raw: string | null): any => JSON.parse(raw ?? "null") ?? {};

/** 保存した図鑑を読む。知らない名前や壊れた値は捨てる */
export function parseDoodles(raw: string | null): Record<string, number> {
  try {
    const data = parse(raw);
    return Object.fromEntries(DOODLE_NAMES.map((name) => [name, count(data[name])] as const).filter(([, n]) => n));
  } catch {
    return {};
  }
}

export function readSave(store: Pick<Store, "getItem">): Save {
  const look = parse(store.getItem("oi.atelier"));
  return {
    name: store.getItem("oi.name") ?? "",
    solo: parseRecords(store.getItem("oi.records.solo")),
    online: parseRecords(store.getItem("oi.records.online")),
    daily: parseDays(store.getItem(DAILY_KEY)),
    challenge: count(store.getItem("oi.challenge")),
    doodles: parseDoodles(store.getItem(DOODLE_KEY)),
    bond: Object.fromEntries(bodies.map((id) => [id, count(store.getItem(`oi.bond.${id}`))]).filter(([, n]) => n)),
    avatar: cleanAvatar(look.avatar),
    purchases: list(look.purchases).filter((id): id is string => typeof id === "string" && !!byId.get(id)?.price),
    faves: list(parse(store.getItem("oi.faves"))).filter((i): i is number => Number.isInteger(i) && !!STAMPS[i as number]).slice(0, 8),
  };
}

export function totalsOf({ solo, online, challenge, daily, doodles, bond }: Save): Totals {
  const games = solo.games + online.games;
  const wins = solo.wins + online.wins;
  return {
    challenge, daily: longest(daily), doodles: Object.keys(doodles).length, friendship: Math.max(0, ...Object.values(bond)),
    games, wins, online: online.games, hits: solo.hits + online.hits,
    score: solo.positiveScore + online.positiveScore,
    awards: [...new Set([...solo.awards, ...online.awards])],
    earned: games * 100 + wins * 30 + solo.bonus + online.bonus,
  };
}

/** 何か1つでも遊んだ記録があるか */
export const hasRecord = (save: Save) =>
  totalsOf(save).games + save.challenge + Object.keys(save.daily).length + Object.keys(save.bond).length > 0;

/** 毎日の記録は、最初の日と、1日ずつの結果の並びにすると半分以下になる */
function packDays(days: Days) {
  const keys = Object.keys(days).sort();
  if (!keys.length) return [];
  const span = Math.round((Date.parse(keys.at(-1)!) - Date.parse(keys[0])) / 86400000) + 1;
  // 端末の時計が大きくずれて付いた日があっても、間を埋めて膨らませない
  if (span > 5000) return days;
  return [keys.at(-1), lastDays(keys.at(-1)!, span).map((d) => days[d]?.join("") ?? "").join(",")];
}
function unpackDays(value: unknown): Days {
  if (!Array.isArray(value)) return parseDays(JSON.stringify(value ?? {}));
  const [end, marks] = value;
  if (typeof end !== "string" || !/^\d{4}-\d\d-\d\d$/.test(end) || typeof marks !== "string") return {};
  const rows = marks.split(",");
  if (rows.length > 5000) return {};
  const names = lastDays(end, rows.length);
  return parseDays(JSON.stringify(Object.fromEntries(rows.flatMap((r, i) => r ? [[names[i], [...r].map(Number)]] : []))));
}

const pipe = async (bytes: Uint8Array, through: CompressionStream | DecompressionStream) =>
  new Uint8Array(await new Response(new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(through as any)).arrayBuffer());

export async function encodeSave(save: Save): Promise<string> {
  const text = JSON.stringify({ v: VERSION, ...save, daily: packDays(save.daily) });
  const bytes = await pipe(new TextEncoder().encode(text), new CompressionStream("deflate"));
  return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** 途中で切れたものや、範囲外の値が入ったものは null。newer は、この版より新しい形式 */
export async function decodeSave(code: string): Promise<Save | "newer" | null> {
  if (!/^[\w-]+$/.test(code) || code.length > MAX_CODE) return null;
  try {
    const bytes = Uint8Array.from(atob(code.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    const data = JSON.parse(new TextDecoder().decode(await pipe(bytes, new DecompressionStream("deflate"))));
    if (data.v > VERSION) return "newer";
    if (data.v !== VERSION || typeof data.name !== "string") return null;
    const records = (value: Records): Records => {
      const r = value.games === 0 ? parseRecords(null) : parseRecords(JSON.stringify(value));
      if ([r.games, r.wins, r.hits, r.bonus, r.positiveScore].some((n) => n < 0) || r.wins > r.games) throw new Error("範囲外");
      return {
        games: r.games, wins: r.wins, best: r.best, hits: r.hits, bonus: r.bonus, positiveScore: r.positiveScore,
        awards: medals.filter((m) => r.awards.includes(m)),
        recent: r.recent.slice(0, 10).map(({ at, score, rank, players, hits }) => ({ at, score, rank, players, hits })),
      };
    };
    // 保存した値と同じ読み方に通して、知らないアイテムや範囲外の値を落とす
    const raw: Record<string, string> = {
      "oi.name": [...data.name as string].slice(0, 12).join(""),
      "oi.records.solo": "", "oi.records.online": "",
      "oi.challenge": String(count(data.challenge)),
      [DOODLE_KEY]: JSON.stringify(data.doodles ?? {}),
      "oi.atelier": JSON.stringify({ avatar: data.avatar, purchases: data.purchases }),
      "oi.faves": JSON.stringify(list(data.faves)),
      ...Object.fromEntries(bodies.map((id) => [`oi.bond.${id}`, String(count(data.bond?.[id]))])),
    };
    return {
      ...readSave({ getItem: (key) => raw[key] ?? null }),
      solo: records(data.solo), online: records(data.online), daily: unpackDays(data.daily),
    };
  } catch {
    return null;
  }
}

type Values = Record<string, string | null>;
/** まとめて書き換える。直前の値を1つだけ控え、途中で書けなくなったら全部元に戻す */
function replace(store: Store, values: Values, now: number) {
  const old: Values = Object.fromEntries(KEYS.map((key) => [key, store.getItem(key)]));
  const before = store.getItem(BEFORE_KEY);
  const put = (key: string, value: string | null) => value === null ? store.removeItem(key) : store.setItem(key, value);
  try {
    store.setItem(BEFORE_KEY, JSON.stringify({ at: now, values: old }));
    for (const key of KEYS) put(key, values[key] ?? null);
  } catch (e) {
    for (const key of [BEFORE_KEY, ...KEYS]) store.removeItem(key);
    for (const key of KEYS) put(key, old[key]);
    put(BEFORE_KEY, before);
    throw e;
  }
}

export function applySave(store: Store, save: Save, now: number) {
  const played = hasRecord(save);
  replace(store, {
    "oi.name": save.name || null,
    "oi.records.solo": save.solo.games ? JSON.stringify(save.solo) : null,
    "oi.records.online": save.online.games ? JSON.stringify(save.online) : null,
    [DAILY_KEY]: JSON.stringify(save.daily),
    "oi.challenge": save.challenge ? String(save.challenge) : null,
    [DOODLE_KEY]: Object.keys(save.doodles).length ? JSON.stringify(save.doodles) : null,
    "oi.atelier": JSON.stringify({ avatar: save.avatar, purchases: save.purchases }),
    "oi.faves": save.faves.length ? JSON.stringify(save.faves) : null,
    // 遊んだことのある人には、最初の案内を出さない
    "oi.howtoSeen": played ? "1" : store.getItem("oi.howtoSeen"),
    "oi.tutorial": played ? "skip" : store.getItem("oi.tutorial"),
    ...Object.fromEntries(Object.entries(save.bond).map(([id, n]) => [`oi.bond.${id}`, String(n)])),
  }, now);
}

/** 受け取る前の記録の控え。なければ null */
export function savedBefore(store: Pick<Store, "getItem">): { at: number; values: Values } | null {
  try {
    const data = JSON.parse(store.getItem(BEFORE_KEY) ?? "null");
    return Number.isSafeInteger(data?.at) && data.values && typeof data.values === "object" ? data : null;
  } catch {
    return null;
  }
}
/** 控えと今の記録を入れ替える。もう一度押せば、また入れ替わる */
export function undoSave(store: Store, now: number) {
  const before = savedBefore(store);
  if (before) replace(store, before.values, now);
}

const MARK = "#save=";
export const saveUrl = (code: string, server: string) => `${server}/${MARK}${code}`;
/** リンク・送られてきた文章・コードだけ、のどれからでもコードを取り出す */
export function saveCode(text: string): string | null {
  const at = text.indexOf(MARK);
  if (at >= 0) return /^[\w-]*/.exec(text.slice(at + MARK.length))![0];
  return /^[\w-]{40,}$/.test(text.trim()) ? text.trim() : null;
}
