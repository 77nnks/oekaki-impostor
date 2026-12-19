import type { JudgeResult, RoundAnswer } from "../../shared/src/protocol";
import { partialStrokes } from "../../shared/src/replay";
import { drawAnswerLayer, drawStrokes } from "./paint";
import { sfx } from "./sound";

type View = "original" | "finished" | "answer" | "replay";
const views: Record<View, string> = { original: "元の絵", finished: "完成", answer: "答え", replay: "▶ 再生" };

export function replayControls() {
  return `<div class="replay-controls" role="group" aria-label="絵の比較と再生">${Object.entries(views)
    .map(([key, label]) => `<button data-view="${key}">${label}</button>`).join("")}</div>`;
}

export function bindReplay(
  root: HTMLElement, g: CanvasRenderingContext2D, image: CanvasImageSource, answer: RoundAnswer,
  marks: (judge?: JudgeResult) => void, signal: AbortSignal, focus?: (scale:number,x?:number,y?:number)=>void,
) {
  const { strokes, cycles, judges } = answer;
  const groups = cycles.map((_, c) => strokes.filter((s) => s.cycle === c));
  const label = root.querySelector<HTMLElement>(".answer-label")!;
  const controls = root.querySelectorAll<HTMLButtonElement>("[data-view]");
  const chips = root.querySelectorAll<HTMLButtonElement>(".cyc-chip");
  const base = document.createElement("canvas");
  base.width = g.canvas.width;
  base.height = g.canvas.height;
  const bg = base.getContext("2d")!;
  let timer: number | undefined;
  let current = -1;
  let shownJudge = -1;
  const reset = (view?: View) => {
    clearTimeout(timer);
    focus?.(1);
    marks();
    current = shownJudge = -1;
    controls.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === view)));
    chips.forEach((b) => b.setAttribute("aria-pressed", "false"));
  };
  signal.addEventListener("abort", () => clearTimeout(timer), { once: true });

  const frame = (cycle: number, progress: number, autoplay: boolean) => {
    if (cycle !== current) {
      // 固定済みの絵を保持し、消しゴムを現在の回だけに効かせる。
      bg.drawImage(image, 0, 0, base.width, base.height);
      for (let i = 0; i < cycle; i++) drawStrokes(bg, groups[i].map((x) => x.stroke), []);
      current = cycle;
      // 線が離れて描かれた回は全体を見せ、まとまっているときだけ寄る。
      let left = base.width, right = 0, top = base.height, bottom = 0;
      for (const {stroke} of groups[cycle]) {
        if (stroke.brush === "eraser") continue;
        const p = stroke.points;
        for (let i=0; i<p.length; i+=2) {
          left=Math.min(left,p[i]); right=Math.max(right,p[i]);
          top=Math.min(top,p[i+1]); bottom=Math.max(bottom,p[i+1]);
        }
      }
      if (right>=left && !reduced) {
        const scale=Math.min(1.7,base.width/(right-left+230),base.height/(bottom-top+230));
        focus?.(Math.max(1,scale),(left+right)/(2*base.width),(top+bottom)/(2*base.height));
      } else focus?.(1);
      marks();
      chips.forEach((b, i) => b.setAttribute("aria-pressed", String(i === cycle)));
      label.textContent = `${cycle + 1}回目の加筆`;
    }
    if (shownJudge === cycle) return;
    g.drawImage(base, 0, 0);
    drawStrokes(g, partialStrokes(groups[cycle], progress).map((x) => x.stroke), []);
    if (progress < 1) return;
    shownJudge = cycle;
    const judge = judges[cycle];
    marks(judge);
    const lost = judge.forfeitedCycles.reduce((n, i) => n + cycles[i].points, 0);
    label.textContent = `公開${cycle + 1} ・ 加筆 +${judge.cyclePoints}点` +
      (judge.forfeitedCycles.length ? ` ・ 没収 −${lost}点` : "");
    if (autoplay && judge.forfeitedCycles.length) sfx.bad();
  };

  const show = (view: View) => {
    reset(view);
    g.drawImage(image, 0, 0, base.width, base.height);
    if (view === "replay") {
      const start = performance.now();
      const tick = () => {
        const position = (performance.now() - start) / (6000 / cycles.length);
        const cycle = Math.floor(position);
        if (cycle >= cycles.length) return show("answer");
        frame(cycle, (position - cycle) / 0.55, true);
        timer = window.setTimeout(tick, 50);
      };
      tick();
      return;
    }
    label.textContent = view === "answer" ? "緑は成功 ・ 赤は見破られた加筆" : views[view];
    if (view !== "original") drawAnswerLayer(g, answer, view === "answer");
  };
  controls.forEach((b) => b.onclick = () => show(b.dataset.view as View));
  chips.forEach((b, i) => b.onclick = () => {
    reset();
    frame(i, 1, false);
  });
  const secs = Number(root.querySelector(".secs")?.textContent);
  const reduced = document.documentElement.classList.contains("still") || matchMedia("(prefers-reduced-motion: reduce)").matches;
  show(secs >= 7 && !reduced ? "replay" : "answer");
}
