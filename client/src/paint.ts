// 絵と線を canvas に描く。線の見た目は筆のタイプで変わるが、描く人と見つける人で同じに見えるよう
// 乱れ(かすれ・スプレーの粒)は線の座標から決まる乱数で作る。
import { BRUSH_RADII, type RoundAnswer, type Stroke } from "../../shared/src/protocol";
import { findArt } from "../../shared/src/art";
import { getServerUrl } from "./net";
import { checkServer } from "./offline";
import { GRID_W, GRID_H, newGrid, paintStroke } from "../../server/src/game/paint";
import { regions } from "../../server/src/game/scoring";
import { drawSampleArt } from "./sampleArt";
import type { Spot } from "./spot";

const cache = new Map<string, Promise<CanvasImageSource>>();

const artUrl = (id: string) => `${getServerUrl()}/art/${id}.webp`;
/** 覚えている絵を捨てて、次に loadArt を呼んだときに読み込み直す */
export const forgetArt = (id: string) => cache.delete(artUrl(id));

/** お題の絵を読み込む。試しの絵はその場で描く。読み込めなければ試しの絵で代わりにする */
export function loadArt(id: string, palette: readonly string[], prefetch = false): Promise<CanvasImageSource> {
  const url = artUrl(id);
  let p = cache.get(url);
  cache.delete(url);
  if (!p) {
    p = id.startsWith("sample-")
      ? Promise.resolve(drawSampleArt(id, palette))
      : new Promise<CanvasImageSource>((resolve) => {
          const img = new Image();
          img.crossOrigin = "anonymous";
          img.onload = () => resolve(img);
          img.onerror = () => {
            void checkServer();
            // 先読み失敗時は表示時に再取得。表示中の代替画像は回の途中で変えない。
            if (prefetch && cache.get(url) === p) cache.delete(url);
            resolve(drawSampleArt("sample-room", findArt(id)?.palette ?? palette));
          };
          img.src = url;
        });
  }
  cache.set(url, p);
  if (cache.size > 6) cache.delete(cache.keys().next().value!);
  return p;
}

function seeded(stroke: Stroke): () => number {
  let a = 2166136261;
  for (const v of stroke.points.slice(0, 40)) a = Math.imul(a ^ v, 16777619);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function path(g: CanvasRenderingContext2D, pts: number[], dx = 0, dy = 0) {
  g.beginPath();
  g.moveTo(pts[0] + dx, pts[1] + dy);
  if (pts.length === 2) g.lineTo(pts[0] + dx + 0.1, pts[1] + dy);
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i] + dx, pts[i + 1] + dy);
}

/**
 * 線をまとめて描く。回ごとに別の層に描いてから重ねるので、消しゴムはその回の線だけを消す
 * (元の絵や前の回の線は消えない)。starts は各回の始まりの位置(線の何本目から)。
 * halo を渡すと、層ごとに消した後の形に沿って縁取りする(答え合わせ用。引数は層の最初の線の位置)
 */
let layer: HTMLCanvasElement | null = null;
let tint: HTMLCanvasElement | null = null;
export function drawStrokes(
  g: CanvasRenderingContext2D,
  strokes: readonly Stroke[],
  starts: readonly number[],
  halo?: (first: number) => string | CanvasPattern | null,
) {
  if (!halo && !strokes.some((s) => s.brush === "eraser")) {
    for (const s of strokes) drawStroke(g, s);
    return;
  }
  const w = g.canvas.width;
  const h = g.canvas.height;
  layer ??= document.createElement("canvas");
  layer.width = w;
  layer.height = h;
  const lg = layer.getContext("2d")!;
  const cuts = [...new Set([0, ...starts.filter((i) => i > 0 && i < strokes.length), strokes.length])].sort((a, b) => a - b);
  const build = (k: number) => {
    lg.setTransform(1, 0, 0, 1, 0, 0);
    lg.clearRect(0, 0, w, h);
    lg.setTransform(g.getTransform());
    for (const s of strokes.slice(cuts[k], cuts[k + 1])) drawStroke(lg, s);
  };
  const put = (src: HTMLCanvasElement, dx = 0, dy = 0) => {
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(src, dx, dy);
    g.restore();
  };
  if (halo) {
    // 先に全部の層の縁取りを描き、その上に線を重ねる(縁取りが別の回の線を隠さないように)
    tint ??= document.createElement("canvas");
    tint.width = w;
    tint.height = h;
    const tg = tint.getContext("2d")!;
    const scale = Math.hypot(g.getTransform().a, g.getTransform().b) || 1;
    for (let k = 0; k + 1 < cuts.length; k++) {
      const color = halo(cuts[k]);
      if (!color) continue;
      build(k);
      for (const [c, rad] of [["#ffffff", 11], [color, 6]] as const) {
        tg.globalCompositeOperation = "source-over";
        tg.clearRect(0, 0, w, h);
        tg.drawImage(layer, 0, 0);
        tg.globalCompositeOperation = "source-in";
        tg.fillStyle = c;
        tg.fillRect(0, 0, w, h);
        const n = 16;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          put(tint, Math.cos(a) * rad * scale, Math.sin(a) * rad * scale);
        }
      }
    }
  }
  for (let k = 0; k + 1 < cuts.length; k++) {
    build(k);
    put(layer);
  }
}

/** 答え合わせと保存画像に同じ消しゴム・縁取りを使う。 */
export function drawAnswerLayer(g: CanvasRenderingContext2D, answer: RoundAnswer, outline: boolean) {
  const { strokes, cycles } = answer;
  const starts = strokes.map((s, i) => i === 0 || s.cycle !== strokes[i - 1].cycle ? i : -1).filter((i) => i >= 0);
  // 消しゴム適用後の升目を再現し、同じ回でも発見されたまとまりだけ赤くする。
  const lines = strokes.map(x => x.stroke);
  if (!outline || !answer.foundRegions.length) {
    return drawStrokes(g, lines, starts, outline ? () => "#2a7f74" : undefined);
  }
  const grid = newGrid();
  for (const s of strokes) paintStroke(grid, s.stroke, s.cycle);
  const ids = regions(grid).ids;
  const found = new Set(answer.foundRegions);
  function halo(first: number) {
    const cycle = strokes[first].cycle;
    if (!cycles[cycle].found) return "#2a7f74";
    const mask = document.createElement("canvas");
    mask.width = GRID_W;
    mask.height = GRID_H;
    const ctx = mask.getContext("2d")!;
    ctx.fillStyle = "#2a7f74";
    ctx.fillRect(0, 0, GRID_W, GRID_H);
    ctx.fillStyle = "#b0304f";
    ids.forEach((id, i) => {
      if (grid[i] === cycle && found.has(id)) ctx.fillRect(i % GRID_W, Math.floor(i / GRID_W), 1, 1);
    });
    const pattern = g.createPattern(mask, "no-repeat")!;
    pattern.setTransform(new DOMMatrix().scale(g.canvas.width / GRID_W, g.canvas.height / GRID_H));
    return pattern;
  }
  drawStrokes(g, lines, starts, halo);
}

/** 消しゴムを動かしている間の目印 */
export function drawEraserTrail(g: CanvasRenderingContext2D, s: Stroke) {
  g.save();
  g.lineCap = "round";
  g.lineJoin = "round";
  g.strokeStyle = "rgba(255,255,255,0.75)";
  g.lineWidth = BRUSH_RADII[s.size] * 2;
  path(g, s.points);
  g.stroke();
  g.setLineDash([6, 6]);
  g.strokeStyle = "rgba(40,40,40,0.6)";
  g.lineWidth = 1.5;
  path(g, s.points);
  g.stroke();
  g.restore();
}

/** 1本の線を描く(座標は絵の画素)。消しゴムは描いてある層を透明に戻す */
export function drawStroke(g: CanvasRenderingContext2D, s: Stroke) {
  const r = BRUSH_RADII[s.size];
  const rnd = seeded(s);
  g.save();
  g.lineCap = "round";
  g.lineJoin = "round";
  const strength = s.brush === "eraser" ? 1 : (s.opacity ?? 100)/100;
  g.globalAlpha = strength;
  g.strokeStyle = s.color;
  g.fillStyle = s.color;
  switch (s.brush) {
    case "pen":
      g.lineWidth = r * 2;
      path(g, s.points);
      g.stroke();
      break;
    case "marker":
      // 平たく半透明。1本の中で重なっても濃くならない
      g.globalAlpha = strength*0.55;
      // 点を1つ打っただけのときは端を伸ばさないと見えないので、四角い印にする(升目の数え方と同じ太さ)
      g.lineCap = s.points.length === 2 ? "square" : "butt";
      g.lineWidth = r * 2;
      path(g, s.points);
      g.stroke();
      break;
    case "eraser":
      // 縁のにじみが残らないよう、少しだけ太く消す
      g.globalCompositeOperation = "destination-out";
      g.lineWidth = r * 2 + 4;
      path(g, s.points);
      g.stroke();
      break;
    case "watercolor":
      // にじむ: ぼかした太い線を薄く重ねる
      g.filter = `blur(${Math.max(1, r * 0.35)}px)`;
      g.globalAlpha = strength*0.45;
      g.lineWidth = r * 2.2;
      path(g, s.points);
      g.stroke();
      g.globalAlpha = strength*0.35;
      g.lineWidth = r * 1.4;
      path(g, s.points);
      g.stroke();
      break;
    case "pencil": {
      // かすれ: 細い線を少しずつずらして重ねる
      g.lineWidth = Math.max(1.2, r / 4);
      const n = Math.max(3, Math.round(r / 2));
      for (let k = 0; k < n; k++) {
        g.globalAlpha = strength*(0.35 + rnd()*0.45);
        const off = (k / (n - 1 || 1) - 0.5) * r * 1.6;
        path(g, s.points, off * 0.6 + (rnd() - 0.5) * 2, off + (rnd() - 0.5) * 2);
        g.stroke();
      }
      break;
    }
    case "spray": {
      // 粒を散らす
      const p = s.points;
      const dot = Math.max(1, r / 8);
      const each = Math.round(r * 1.3);
      const stamp = (x: number, y: number) => {
        for (let k = 0; k < each; k++) {
          const a = rnd() * Math.PI * 2;
          const d = Math.sqrt(rnd()) * r;
          g.fillRect(x + Math.cos(a) * d, y + Math.sin(a) * d, dot, dot);
        }
      };
      stamp(p[0], p[1]);
      for (let i = 2; i < p.length; i += 2) {
        const steps = Math.max(1, Math.ceil(Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]) / (r * 0.6)));
        for (let k = 1; k <= steps; k++) stamp(p[i - 2] + ((p[i] - p[i - 2]) * k) / steps, p[i - 1] + ((p[i + 1] - p[i - 1]) * k) / steps);
      }
      break;
    }
  }
  g.restore();
}

/** 答えの場所に丸を付ける */
export function ring(g: CanvasRenderingContext2D, { x, y, radius }: Spot, color: string) {
  g.beginPath();
  g.arc(x, y, radius + 30, 0, Math.PI * 2);
  g.lineWidth = 14; g.strokeStyle = "white"; g.stroke();
  g.lineWidth = 8; g.strokeStyle = color; g.stroke();
}
