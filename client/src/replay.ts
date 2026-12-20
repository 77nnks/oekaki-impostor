import type { JudgeResult, RoundAnswer } from "../../shared/src/protocol";
import { moment } from "../../shared/src/moments";
import { partialStrokes } from "../../shared/src/replay";
import { drawAnswerLayer, drawStrokes } from "./paint";
import { compare } from "./compare";
import { sfx } from "./sound";

type View = "compare" | "original" | "finished" | "answer" | "replay";
const views: Record<View, string> = { original: "元の絵", finished: "完成", answer: "答え", compare: "比較", replay: "▶再生" };

export function replayControls() {
  return `<div class="replay-controls" role="group" aria-label="絵の比較と再生">${Object.entries(views)
    .map(([key, label]) => `<button data-view="${key}">${label}</button>`).join("")}</div>`;
}

export function bindReplay(
  root: HTMLElement, g: CanvasRenderingContext2D, image: CanvasImageSource, answer: RoundAnswer,
  players: {id:string; name:string}[], myId: string | null,
  marks: (judge?: JudgeResult, number?:number) => void, signal: AbortSignal, focus?: (scale:number,x?:number,y?:number)=>void,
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
  const viewport = g.canvas.parentElement!;
  const stage = viewport.parentElement!;
  const bar = document.createElement("div");
  bar.className = "find-review";
  bar.hidden = true;
  bar.innerHTML = '<select aria-label="指摘した人"></select><button aria-label="前の指摘">‹</button><output></output><button aria-label="次の指摘">›</button>';
  stage.append(bar);
  const who = bar.querySelector("select")!;
  const [prev,next] = bar.querySelectorAll("button");
  const score = bar.querySelector("output")!;
  const finders = players.filter(p=>p.id!==answer.drawerId);
  for (const p of finders) who.add(new Option(p.name,p.id));
  if (finders.some(p=>p.id===myId)) who.value=myId!;
  const all = new Option("全員","");
  who.add(all);
  let timer: number | undefined;
  let index = 0;
  function inspect(j:JudgeResult, number:number, automatic:boolean) {
    const list=j.finds.filter(f=>!who.value || f.playerId===who.value);
    const taps=list.filter(f=>f.tap);
    bar.hidden=false;
    index=Math.min(Math.max(0,number),Math.max(0,taps.length-1));
    prev.disabled=index===0;
    next.disabled=index>=taps.length-1;
    const item=taps[index];
    const tap=item?.tap;
    const total=list.reduce((sum,f)=>sum+f.delta,0);
    const signed=(n:number)=>n>0?"+"+n:String(n);
    score.textContent=tap ? `${index+1}/${taps.length} ${item.alreadyFound?"重複":item.hit?"○":"×"} ${signed(item.delta)}　計${signed(total)}` : "見送り";
    score.dataset.kind=!tap || item.alreadyFound?"neutral":item.hit?"hit":"miss";
    marks({...j,finds:item?[item]:[]},item ? j.finds.filter(f=>f.playerId===item.playerId).indexOf(item)+1 : 1);
    if(!automatic) {
      if(tap && !reduced) focus?.(1.65,tap.x/base.width,tap.y/base.height);
      else focus?.(1);
    }
    const move=(n:number)=>{
      clearTimeout(timer);
      controls.forEach(b=>b.setAttribute("aria-pressed","false"));
      inspect(j,n,false);
    };
    prev.onclick=()=>move(index-1);
    next.onclick=()=>move(index+1);
    who.onchange=()=>move(0);
  }
  let current = -1;
  let shownJudge = -1;
  const reset = (view?: View) => {
    clearTimeout(timer);
    focus?.(1);
    marks();
    current = shownJudge = -1;
    bar.hidden=true;
    viewport.querySelector(".compare-sheet")?.remove();
    controls.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === view)));
    chips.forEach((b) => b.setAttribute("aria-pressed", "false"));
  };
  signal.addEventListener("abort", () => clearTimeout(timer), { once: true });

  const frame = (cycle: number, progress: number, autoplay: boolean) => {
    if (cycle !== current) {
      bar.hidden=true;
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
    if (shownJudge === cycle) {
      const j = judges[cycle];
      const count = j.finds.filter(f=>f.tap && (!who.value || f.playerId===who.value)).length;
      const n = Math.min(count-1,Math.floor((progress-1)*.55/.45*count));
      if (n>index) inspect(j,n,true);
      return;
    }
    g.drawImage(base, 0, 0);
    drawStrokes(g, partialStrokes(groups[cycle], progress).map((x) => x.stroke), []);
    if (progress < 1) return;
    shownJudge = cycle;
    const judge = judges[cycle];
    inspect(judge,0,autoplay);
    const lost = judge.cyclePoints - judge.drawerGain;
    label.textContent = `公開${cycle + 1} ・ 加筆 +${judge.cyclePoints}点` +
      (judge.forfeitedCycles.length ? ` ・ 没収 −${lost}点` : "");
    const headline=moment(judge,players,answer.drawerId);
    if(headline)label.textContent+=" ・ "+headline;
    if (autoplay && judge.forfeitedCycles.length) sfx.bad();
  };

  const show = (view: View) => {
    reset(view);
    g.drawImage(image, 0, 0, base.width, base.height);
    if (view === "compare") {
      compare(viewport,image,answer);
      label.textContent = "元の絵 ◀ ▶ 完成";
      return;
    }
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
