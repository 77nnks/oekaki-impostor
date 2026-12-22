// 絵日記の控えのファイル。中身は誰でも書き換えられるので、読むときは形と範囲をすべて確かめる。
import { ART_HEIGHT, ART_WIDTH } from "../../shared/src/art";
import type { SketchLine } from "../../shared/src/protocol";

export interface Page { day: string; topic: string; lines: SketchLine[]; thumb: string }

const KIND = "oekaki-diary";
const VERSION = 1;

export const writePages = (pages: readonly Page[]) => JSON.stringify({ kind: KIND, version: VERSION, pages });

function readLine(v: unknown): SketchLine | null {
  if (!v || typeof v !== "object") return null;
  const { color, width, erase, fill, points } = v as Partial<SketchLine>;
  if (typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color)) return null;
  if (typeof width !== "number" || !(width >= 1 && width <= 200)) return null;
  if (!Array.isArray(points) || points.length < 2 || points.length % 2) return null;
  if (!points.every((n, i) => Number.isInteger(n) && n >= 0 && n <= (i % 2 ? ART_HEIGHT : ART_WIDTH))) return null;
  return { color, width, erase: erase === true, points, ...(fill === true && { fill }) };
}

function readPage(v: unknown, today: string): Page | null {
  if (!v || typeof v !== "object") return null;
  const { day, topic, lines, thumb } = v as Partial<Page>;
  if (typeof day !== "string" || !/^20\d\d-\d\d-\d\d$/.test(day) || day > today) return null;
  const at = Date.parse(day);
  if (!Number.isFinite(at) || new Date(at).toISOString().slice(0, 10) !== day) return null;
  if (typeof topic !== "string" || !topic || topic.length > 40) return null;
  if (typeof thumb !== "string" || thumb.length > 200_000 || !/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(thumb)) return null;
  if (!Array.isArray(lines) || !lines.length) return null;
  const good = lines.map(readLine);
  return good.every((l) => l !== null) ? { day, topic, lines: good, thumb } : null;
}

/** 控えを読む。絵日記の控えでなければ null。壊れたページは捨てて、ほかのページは残す */
export function readPages(text: string, today: string): { pages: Page[]; broken: number } | "newer" | null {
  let data: { kind?: unknown; version?: unknown; pages?: unknown } | null;
  try { data = JSON.parse(text); } catch { return null; }
  if (data?.kind !== KIND || typeof data.version !== "number" || !Array.isArray(data.pages)) return null;
  if (data.version > VERSION) return "newer";
  const pages = data.pages.map((p) => readPage(p, today)).filter((p) => p !== null);
  return { pages, broken: data.pages.length - pages.length };
}
