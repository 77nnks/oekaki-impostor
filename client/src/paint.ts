// 絵と線を canvas に描く。線の見た目は筆のタイプで変わるが、描く人と見つける人で同じに見えるよう
// 乱れ(かすれ・スプレーの粒)は線の座標から決まる乱数で作る。
import { BRUSH_RADII, type Stroke } from "../../shared/src/protocol";
import { findArt } from "../../shared/src/art";
import { getServerUrl } from "./net";
import { drawSampleArt } from "./sampleArt";

const cache = new Map<string, Promise<CanvasImageSource>>();

/** お題の絵を読み込む。試しの絵はその場で描く。読み込めなければ試しの絵で代わりにする */
export function loadArt(id: string, palette: readonly string[]): Promise<CanvasImageSource> {
  let p = cache.get(id);
  if (!p) {
    p = id.startsWith("sample-")
      ? Promise.resolve(drawSampleArt(id, palette))
      : new Promise<CanvasImageSource>((resolve) => {
          const img = new Image();
          img.crossOrigin = "anonymous";
          img.onload = () => resolve(img);
          img.onerror = () => resolve(drawSampleArt("sample-room", findArt(id)?.palette ?? palette));
          img.src = `${getServerUrl()}/art/${id}.webp`;
        });
    cache.set(id, p);
  }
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

/** 1本の線を描く(座標は絵の画素) */
export function drawStroke(g: CanvasRenderingContext2D, s: Stroke) {
  const r = BRUSH_RADII[s.size];
  const rnd = seeded(s);
  g.save();
  g.lineCap = "round";
  g.lineJoin = "round";
  g.strokeStyle = s.color;
  g.fillStyle = s.color;
  switch (s.brush) {
    case "pen":
      g.lineWidth = r * 2;
      path(g, s.points);
      g.stroke();
      break;
    case "watercolor":
      // にじむ: ぼかした太い線を薄く重ねる
      g.filter = `blur(${Math.max(1, r * 0.35)}px)`;
      g.globalAlpha = 0.45;
      g.lineWidth = r * 2.2;
      path(g, s.points);
      g.stroke();
      g.globalAlpha = 0.35;
      g.lineWidth = r * 1.4;
      path(g, s.points);
      g.stroke();
      break;
    case "pencil": {
      // かすれ: 細い線を少しずつずらして重ねる
      g.lineWidth = Math.max(1.2, r / 4);
      const n = Math.max(3, Math.round(r / 2));
      for (let k = 0; k < n; k++) {
        g.globalAlpha = 0.35 + rnd() * 0.45;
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

/** 線の周りに縁取りを描く(答え合わせで加筆の場所を示す) */
export function drawHalo(g: CanvasRenderingContext2D, s: Stroke, color: string) {
  const r = BRUSH_RADII[s.size];
  g.save();
  g.lineCap = "round";
  g.lineJoin = "round";
  g.strokeStyle = "#ffffff";
  g.lineWidth = r * 2 + 22;
  path(g, s.points);
  g.stroke();
  g.strokeStyle = color;
  g.lineWidth = r * 2 + 12;
  path(g, s.points);
  g.stroke();
  g.restore();
}
