// 挑戦状: 絵の名前と加筆を短い文字列にして、リンクだけで渡せるようにする(サーバーには何も保存しない)。
// 受け取る文字列は誰でも作れるので、読むときは形と範囲をすべて確かめる。
import { ART_HEIGHT, ART_WIDTH, findArt } from "../../shared/src/art";
import { PAINT_BRUSHES, type BrushSize, type Stroke } from "../../shared/src/protocol";
import { cellCenter, newGrid, paintStroke } from "../../server/src/game/paint";
import { regions } from "../../server/src/game/scoring";

export interface Letter { art: string; name: string; strokes: Stroke[] }

const VERSION = 1;
/** リンクがメッセージアプリで扱える長さ(約1600文字)に収まる量 */
export const MAX_BYTES = 1200;
/** 1通に描ける加筆のまとまりの数 */
export const MAX_SPOTS = 5;
const NAME_LENGTH = 12;

/** 差を1バイトで書けるよう、座標を2画素刻みにして、まっすぐな部分の点を減らす。描いた直後にかけるので見た目は送る人と同じになる */
export function tidy(points: number[]): number[] {
  const even = (v: number, max: number) => Math.min(max, Math.max(0, 2 * Math.round(v / 2)));
  const p: [number, number][] = [];
  for (let i = 0; i < points.length; i += 2) {
    const x = even(points[i], ART_WIDTH), y = even(points[i + 1], ART_HEIGHT);
    const last = p.at(-1);
    if (!last || last[0] !== x || last[1] !== y) p.push([x, y]);
  }
  const keep = new Set([0, p.length - 1]);
  const stack = [[0, p.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const dx = p[b][0] - p[a][0], dy = p[b][1] - p[a][1];
    const square = dx * dx + dy * dy;
    let far = 2.5, at = -1;
    for (let i = a + 1; i < b; i++) {
      const u = p[i][0] - p[a][0], v = p[i][1] - p[a][1];
      const t = square ? Math.max(0, Math.min(1, (u * dx + v * dy) / square)) : 0;
      const d = Math.hypot(u - t * dx, v - t * dy);
      if (d > far) { far = d; at = i; }
    }
    if (at >= 0) { keep.add(at); stack.push([a, at], [at, b]); }
  }
  const out: number[] = [];
  for (const i of [...keep].sort((a, b) => a - b)) {
    const [x, y] = p[i];
    if (out.length) {
      // 1バイトに入らない長い区間は、途中に点を足して分ける
      const x0 = out.at(-2)!, y0 = out.at(-1)!;
      const n = Math.ceil(Math.max(Math.abs(x - x0), Math.abs(y - y0)) / 250);
      for (let k = 1; k < n; k++) out.push(even(x0 + (x - x0) * k / n, ART_WIDTH), even(y0 + (y - y0) * k / n, ART_HEIGHT));
    }
    out.push(x, y);
  }
  return out;
}

function pack({ art, name, strokes }: Letter): number[] {
  const text = [...new TextEncoder().encode([...name].slice(0, NAME_LENGTH).join(""))];
  const bytes = [VERSION, ...art.match(/../g)!.map((h) => parseInt(h, 16)), text.length, ...text, strokes.length];
  const palette = findArt(art)!.palette;
  for (const { color, brush, size, points } of strokes) {
    bytes.push(palette.indexOf(color) * 16 + PAINT_BRUSHES.indexOf(brush), size);
    for (const n of [points.length / 2, points[0], points[1]]) bytes.push(n >> 8, n & 255);
    for (let i = 2; i < points.length; i++) bytes.push((points[i] - points[i - 2]) / 2 & 255);
  }
  return bytes;
}
export const letterBytes = (letter: Letter) => pack(letter).length;
export const encodeLetter = (letter: Letter) =>
  btoa(String.fromCharCode(...pack(letter))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** 途中で切れたリンクや、範囲外の値が入ったものは null */
export function decodeLetter(code: string): Letter | null {
  if (!/^[\w-]+$/.test(code) || code.length > MAX_BYTES * 4 / 3 + 4) return null;
  try {
    const bytes = Uint8Array.from(atob(code.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    let at = 0;
    const take = () => {
      if (at >= bytes.length) throw new Error("途中で切れている");
      return bytes[at++];
    };
    const word = () => take() * 256 + take();
    if (take() !== VERSION) return null;
    const art = Array.from({ length: 4 }, () => take().toString(16).padStart(2, "0")).join("");
    const palette = findArt(art)?.palette;
    if (!palette) return null;
    const name = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(Uint8Array.from({ length: take() }, take));
    if ([...name].length > NAME_LENGTH) return null;
    const strokes: Stroke[] = [];
    for (let n = take(); n > 0; n--) {
      const tool = take(), size = take(), count = word();
      const color = palette[tool >> 4], brush = PAINT_BRUSHES[tool & 15];
      if (!color || !brush || size > 2 || !count) return null;
      const points = [word(), word()];
      for (let i = 2; i < count * 2; i++) points.push(points[i - 2] + (take() << 24 >> 24) * 2);
      if (points.some((v, i) => v < 0 || v > (i % 2 ? ART_HEIGHT : ART_WIDTH))) return null;
      strokes.push({ color, brush, size: size as BrushSize, points });
    }
    if (at !== bytes.length) return null;
    const { count } = spotsOf(strokes);
    return count >= 1 && count <= MAX_SPOTS ? { art, name, strokes } : null;
  } catch {
    return null;
  }
}

/** つながった加筆を1か所と数える(対戦の採点と同じ数え方)。ids は当たり判定に使う升目、boxes は答えの丸を付ける範囲 */
export function spotsOf(strokes: readonly Stroke[]) {
  const grid = newGrid();
  for (const s of strokes) paintStroke(grid, s, 0);
  const { ids, parts } = regions(grid);
  const boxes = new Map([...parts.keys()].map((id) => [id, { left: ART_WIDTH, top: ART_HEIGHT, right: 0, bottom: 0 }]));
  ids.forEach((id, i) => {
    const box = boxes.get(id);
    if (!box) return;
    const { x, y } = cellCenter(i);
    box.left = Math.min(box.left, x);
    box.right = Math.max(box.right, x);
    box.top = Math.min(box.top, y);
    box.bottom = Math.max(box.bottom, y);
  });
  return { ids, boxes, count: boxes.size };
}

const MARK = "#duel=";
export const letterUrl = (letter: Letter, server: string) => `${server}/${MARK}${encodeLetter(letter)}`;
/** アドレスに挑戦状が付いていれば、その文字列を返す。# より後ろなのでサーバーには送られない */
export const letterCode = (hash: string) => hash.startsWith(MARK) ? hash.slice(MARK.length) : null;
