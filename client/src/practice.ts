import { ART_HEIGHT, ART_WIDTH, findArt } from "../../shared/src/art";
import type { Stroke } from "../../shared/src/protocol";
import { DEFAULT_RULES } from "../../server/src/game/game";
import { GRID_W, GRID_H, hitCycle, MAX_POINTS, newGrid, paintStroke } from "../../server/src/game/paint";
import { Ink, regions } from "../../server/src/game/scoring";
import { drawSampleArt } from "./sampleArt";
import { drawStroke } from "./paint";
import { panel } from "./panel";
import park from "./assets/ui/park.webp";

const colors = [[6, "白"], [3, "黄色"], [7, "青"]] as const;

export function openPractice(startSolo: () => void, first = false) {
  const { id, palette } = findArt("sample-park")!;
  const original = drawSampleArt(id, palette);
  const bird: Stroke = { brush: "pen", size: 1, color: palette[7], points: [610, 322, 635, 315, 668, 324, 700, 350, 724, 320, 755, 304, 784, 307] };
  const grid = newGrid();
  const dialog = panel("practice", first ? "はじめての遊び方" : "おためし練習", `
    <ol class="steps"><li>① 描く</li><li>② 覚える</li><li>③ 見つける</li></ol>
    <p class="task" aria-live="polite"></p>
    <canvas width="${ART_WIDTH}" height="${ART_HEIGHT}" aria-label="練習用の公園の絵"></canvas>
    <div class="practice-tools" role="group" aria-label="描く道具">
      ${colors.map(([i, label]) => `<button aria-label="${label}" style="background:${palette[i]}" data-color="${i}"></button>`).join("")}
      <button class="example">お手本</button><button class="undo">戻す</button>
    </div>
    <p class="feedback" role="status"></p>
    <div class="actions"><button class="hint">ヒント</button><button class="next primary"></button></div>`);
  if (first) {
    const skip = dialog.querySelector<HTMLButtonElement>(".dismiss")!;
    skip.textContent = "スキップ";
    skip.addEventListener("click", () => {
      localStorage.setItem("oi.tutorial", "skip");
      startSolo();
    });
  }
  const canvas = dialog.querySelector("canvas")!;
  const ctx = canvas.getContext("2d")!;
  const task = dialog.querySelector<HTMLElement>(".task")!;
  const tools = dialog.querySelector<HTMLElement>(".practice-tools")!;
  const feedback = dialog.querySelector<HTMLElement>(".feedback")!;
  const next = dialog.querySelector<HTMLButtonElement>(".next")!;
  const undo = dialog.querySelector<HTMLButtonElement>(".undo")!;
  const hint = dialog.querySelector<HTMLButtonElement>(".hint")!;
  let step: "draw" | "memorize" | "find" | "done" = "draw";
  let color = 6;
  const strokes: Stroke[] = [];
  let drawing: Stroke | null = null;
  let mark: { x: number; y: number } | null = null;
  let showHint = false;

  function redraw() {
    ctx.drawImage(original, 0, 0);
    if (step === "draw") {
      for (const stroke of strokes) drawStroke(ctx, stroke);
      if (drawing) drawStroke(ctx, drawing);
    }
    if (step !== "find" && step !== "done") return;
    drawStroke(ctx, bird);
    if (showHint || step === "done") {
      ctx.beginPath();
      ctx.ellipse(700, 330, 155, 98, 0, 0, Math.PI * 2);
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 18;
      ctx.stroke();
      ctx.strokeStyle = "#b63259";
      ctx.lineWidth = 10;
      ctx.stroke();
    }
    if (mark) {
      ctx.beginPath();
      ctx.arc(mark.x, mark.y, 34, 0, Math.PI * 2);
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 16;
      ctx.stroke();
      ctx.strokeStyle = "#232942";
      ctx.lineWidth = 8;
      ctx.stroke();
    }
  }

  function score() {
    grid.fill(-1);
    const sample = document.createElement("canvas");
    sample.width = GRID_W;
    sample.height = GRID_H;
    const g = sample.getContext("2d")!;
    g.drawImage(original, 0, 0, GRID_W, GRID_H);
    const rgb = g.getImageData(0, 0, GRID_W, GRID_H).data.filter((_, i) => i % 4 !== 3);
    const ink = new Ink(rgb);
    for (const stroke of strokes) ink.draw(grid, stroke, 0);
    const { points } = regions(grid, 0, ink, DEFAULT_RULES.cellsPerPoint);
    next.disabled = undo.disabled = strokes.length === 0;
    feedback.textContent = strokes.length
      ? `今の加筆は ${points} 点。${points ? "見つかった部分だけ点を失います。" : "もう少し長い線を引いてみよう。"}`
      : "広く目立つ色ほど高得点。時間制限はありません。";
    redraw();
  }

  function selectColor(value: number) {
    color = value;
    tools.querySelectorAll<HTMLButtonElement>("[data-color]").forEach((b) =>
      b.setAttribute("aria-pressed", String(Number(b.dataset.color) === color)));
  }
  tools.querySelectorAll<HTMLButtonElement>("[data-color]").forEach((b) =>
    b.onclick = () => selectColor(Number(b.dataset.color)));
  tools.querySelector("button.example")!.addEventListener("click", () => {
    strokes.push({ brush: "pen", size: 2, color: palette[color], points: [422, 135, 451, 135, 466, 112, 484, 107, 500, 122, 506, 140, 450, 147, 517, 143] });
    score();
  });
  undo.onclick = () => {
    strokes.pop();
    score();
  };

  function point(ev: PointerEvent) {
    const box = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(ART_WIDTH, Math.round((ev.clientX - box.left) * ART_WIDTH / box.width))),
      y: Math.max(0, Math.min(ART_HEIGHT, Math.round((ev.clientY - box.top) * ART_HEIGHT / box.height))),
    };
  }
  function place(x: number, y: number) {
    mark = { x, y };
    next.disabled = false;
    feedback.textContent = "決めるまでは何度でも印を動かせます。";
    redraw();
  }
  canvas.onpointerdown = (ev) => {
    if (!ev.isPrimary || ev.button !== 0) return;
    const { x, y } = point(ev);
    if (step === "find") return place(x, y);
    if (step !== "draw") return;
    canvas.setPointerCapture(ev.pointerId);
    drawing = { brush: "pen", size: 2, color: palette[color], points: [x, y] };
    redraw();
  };
  canvas.onpointermove = (ev) => {
    if (!drawing || !canvas.hasPointerCapture(ev.pointerId)) return;
    const { x, y } = point(ev);
    const pts = drawing.points;
    if (pts.length >= MAX_POINTS * 2 || Math.hypot(x - pts[pts.length - 2], y - pts[pts.length - 1]) < 3) return;
    pts.push(x, y);
    redraw();
  };
  canvas.onlostpointercapture = (ev) => {
    if (!drawing || step !== "draw" || !ev.isPrimary) return;
    strokes.push(drawing);
    drawing = null;
    score();
  };
  dialog.onkeydown = (ev) => {
    if (step !== "find" || !ev.key.startsWith("Arrow")) return;
    ev.preventDefault();
    const { x, y } = mark ?? { x: ART_WIDTH / 2, y: ART_HEIGHT / 2 };
    const dx = ev.key === "ArrowRight" ? 24 : ev.key === "ArrowLeft" ? -24 : 0;
    const dy = ev.key === "ArrowDown" ? 24 : ev.key === "ArrowUp" ? -24 : 0;
    place(Math.max(0, Math.min(ART_WIDTH, x + dx)), Math.max(0, Math.min(ART_HEIGHT, y + dy)));
  };

  function update() {
    const index = step === "draw" ? 0 : step === "memorize" ? 1 : 2;
    dialog.querySelectorAll("li").forEach((li, i) => li.setAttribute("aria-current", i === index ? "step" : "false"));
    tools.hidden = step !== "draw";
    hint.hidden = step !== "find" && step !== "done";
    next.disabled = false;
    if (step === "draw") {
      task.textContent = "絵をなぞって、雲や花を描き足そう。";
      next.textContent = "見つける練習へ";
      score();
    } else if (step === "memorize") {
      task.textContent = "今度は見つける番。元の公園を覚えよう。";
      feedback.textContent = "さっきの線を消しました。次に何かが1つ増えます。";
      next.textContent = "覚えた！";
    } else if (step === "find") {
      task.textContent = "新しく描き足されたところはどこ？";
      feedback.textContent = matchMedia("(pointer: coarse)").matches ? "怪しい所をタップして印を付けよう。" : "絵をクリックするか、矢印キーで印を付けよう。";
      next.textContent = "ここを指摘";
      next.disabled = true;
      hint.textContent = "ヒント";
    } else {
      task.textContent = `正解！ 空に鳥が増えました。＋${DEFAULT_RULES.findPoints}点`;
      feedback.textContent = "練習クリア！ 本番では自信がなければ見送れます。";
      hint.textContent = "もう一度練習";
      next.textContent = "1人で遊ぶ";
    }
    redraw();
  }
  hint.onclick = () => {
    if (step === "done") {
      mark = null;
      drawing = null;
      strokes.length = 0;
      step = "draw";
      showHint = false;
      update();
      return;
    }
    showHint = !showHint;
    hint.textContent = showHint ? "ヒントを隠す" : "ヒント";
    redraw();
  };
  next.onclick = () => {
    if (drawing) return;
    if (step === "draw") step = "memorize";
    else if (step === "memorize") {
      grid.fill(-1);
      paintStroke(grid, bird, 0);
      step = "find";
    } else if (step === "find") {
      if (!mark || hitCycle(grid, mark.x, mark.y, DEFAULT_RULES.hitRadiusCells, new Set()) === null) {
        feedback.textContent = `そこは元の絵。本番なら −${DEFAULT_RULES.missPenalty}点。もう一度探そう！`;
        next.disabled = true;
        return;
      }
      localStorage.setItem("oi.tutorial", "done");
      step = "done";
    } else {
      dialog.close();
      startSolo();
      return;
    }
    update();
  };
  // 読み込めない場合は見本の絵で遊べる。描き始めたら背景を入れ替えない。
  const background = new Image();
  background.onload = () => {
    if (!dialog.open || step !== "draw" || drawing || strokes.length) return;
    original.getContext("2d")!.drawImage(background, 0, 0, ART_WIDTH, ART_HEIGHT);
    redraw();
  };
  background.src = park;
  selectColor(color);
  update();
}
