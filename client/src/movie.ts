// 答え合わせの加筆を描いた順に再生し、短い動画にする。録画はこの端末の中だけで行う。
import type { RoundAnswer } from "../../shared/src/protocol";
import { partialStrokes } from "../../shared/src/replay";
import { drawAnswerLayer, drawStrokes } from "./paint";

// iPhone やメッセージアプリでそのまま見られる mp4 を優先し、作れないブラウザでは webm にする
const TYPES = ["video/mp4;codecs=avc1.42E01F", "video/mp4", "video/webm;codecs=vp9", "video/webm"];
export const movieType = () => typeof MediaRecorder === "undefined" || !("captureStream" in HTMLCanvasElement.prototype)
  ? undefined : TYPES.find((t) => MediaRecorder.isTypeSupported(t));

const WIDTH = 1152, HEIGHT = 768; // 絵と同じ3:2。どちらも16の倍数にして、どの録画方式でも扱えるようにする
const BEFORE = 1200, DRAWING = 5000, AFTER = 1000, ANSWER = 2300;
export const MOVIE_MS = BEFORE + DRAWING + AFTER + ANSWER;

/** canvas に再生しながら録画する。中止したときや、画面を離れて録画が乱れるときは例外を投げる */
export async function makeMovie(canvas: HTMLCanvasElement, image: CanvasImageSource, answer: RoundAnswer, signal: AbortSignal, progress: (ratio: number) => void): Promise<Blob> {
  const type = movieType();
  if (!type) throw new Error("動画を作れないブラウザ");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const g = canvas.getContext("2d")!;
  const base = document.createElement("canvas");
  base.width = WIDTH;
  base.height = HEIGHT;
  const bg = base.getContext("2d")!;
  const scale = WIDTH / 1536;
  g.scale(scale, scale);
  bg.scale(scale, scale);
  const put = (to: CanvasRenderingContext2D, from: CanvasImageSource) => to.drawImage(from, 0, 0, 1536, 1024);
  put(bg, image);
  put(g, image);
  // 消しゴムがその回の線だけに効くよう、終わった回は base に固めておく
  const groups = answer.cycles.map((_, c) => answer.strokes.filter((s) => s.cycle === c)).filter((list) => list.length);
  let fixed = 0;
  let ended = false;

  function draw(ms: number) {
    const t = (ms - BEFORE) / DRAWING;
    if (t <= 0) return put(g, image);
    if (ms >= BEFORE + DRAWING + AFTER) {
      if (ended) return void put(g, base);
      ended = true;
      put(bg, image);
      drawAnswerLayer(bg, answer, true);
      return put(g, base);
    }
    const at = Math.min(groups.length, t * groups.length);
    for (; fixed < Math.floor(at); fixed++) drawStrokes(bg, groups[fixed].map((s) => s.stroke), []);
    put(g, base);
    if (fixed < groups.length) drawStrokes(g, partialStrokes(groups[fixed], at - fixed).map((s) => s.stroke), []);
  }

  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 5_000_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  let timer = 0;
  try {
    return await new Promise<Blob>((resolve, reject) => {
      const stop = () => reject(new DOMException("動画づくりを中止しました", "AbortError"));
      const hidden = () => { if (document.hidden) reject(new Error("画面を離れたため録画が乱れた")); };
      signal.addEventListener("abort", stop, { once: true });
      document.addEventListener("visibilitychange", hidden, { signal });
      recorder.onerror = () => reject(new Error("録画に失敗"));
      recorder.onstop = () => chunks.length ? resolve(new Blob(chunks, { type: type.split(";")[0] })) : reject(new Error("録画が空"));
      if (signal.aborted) return stop();
      hidden();
      recorder.start();
      const start = performance.now();
      const tick = () => {
        const ms = performance.now() - start;
        if (ms >= MOVIE_MS) return recorder.stop();
        draw(ms);
        progress(ms / MOVIE_MS);
        timer = window.setTimeout(tick, 33);
      };
      tick();
    });
  } finally {
    clearTimeout(timer);
    recorder.onstop = null;
    if (recorder.state !== "inactive") recorder.stop();
    stream.getTracks().forEach((track) => track.stop());
  }
}
