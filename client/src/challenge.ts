import { ART, ART_WIDTH as W, ART_HEIGHT as H, pickArt } from "../../shared/src/art";
import { onHand } from "./offline";
import { bookButton, collect, swapButton } from "./doodle-book";
import { drawStroke, loadArt } from "./paint";
import { panel } from "./panel";
import { myAvatar } from "./wardrobe";
import { best, bond } from "./bond";
import { sfx, setScene } from "./sound";
import { bindZoom, zoomButtons } from "./zoom";
import { portrait } from "./portrait";
import { doodleOf, findSeconds, memorizeSeconds, planSpot, reach, spotStrokes } from "./spot";

const themes = [
  ["すべて", /./], ["海・水辺", /海|港|水|川|河|釣|湖|池|船|渓流/],
  ["森・動物", /森|林|動物|牧場|猫|うさぎ|犬|鳥|庭/],
  ["和の風景", /和|寺|神社|祭|温泉|茶屋|桜|縁日|旅館/],
  ["空想・宇宙", /星|空中|月|魔|竜|妖精|人魚|宇宙|おばけ/],
  ["街・暮らし", /店|街|町|市場|工場|工房|屋|駅|台所/],
] as const;

export function challenge() {
  const avatar = myAvatar();
  const dialog = panel("challenge","見破り挑戦",`
    <div class="run-stats"></div>
    <div class="stage"><div class="viewport"><canvas class="art" width="1536" height="1024"></canvas>
    <canvas class="ink" width="1536" height="1024"></canvas></div>${zoomButtons}</div>
    <div class="mission" role="status"></div><div class="challenge-controls">
    <select aria-label="出題テーマ">${themes.map(([name],i)=>`<option value="${i}">${name}</option>`).join("")}</select>
    <button class="advance primary"></button></div>`);
  const get = <T extends HTMLElement>(sel:string) => dialog.querySelector<T>(sel)!;
  const ink = get<HTMLCanvasElement>(".ink");
  const art = get<HTMLCanvasElement>(".art").getContext("2d")!;
  const marks = ink.getContext("2d")!;
  const message = get(".mission");
  const next = get<HTMLButtonElement>(".advance");
  const stats = get(".run-stats");
  const focus = bindZoom(ink)!;
  const theme = get<HTMLSelectElement>("select");
  const book = bookButton(next);
  const swap = swapButton(next,art,marks);
  let pool = ART;
  theme.onchange = () => {
    pool = ART.filter(a => themes[Number(theme.value)][1].test(a.theme));
    used.clear();
  };
  const used = new Set<string>();
  let score=0, lives=3, combo=0, round=0;
  let timer=0;
  let active=false;
  const update = () => {
    stats.innerHTML = `<b aria-label="残り${lives}回">${"♥".repeat(lives)}${"♡".repeat(3-lives)}</b><span>${score}点 ・ ${combo}連続</span><span>最高 ${best()}点</span>`;
  };
  dialog.onclose = () => { clearInterval(timer); setScene("palette"); };
  setScene("clue");
  function countdown(seconds:number, title:string, done:()=>void) {
    const until = performance.now()+1000*seconds;
    const tick = () => {
      const left = Math.ceil((until-performance.now())/1000);
      if (left<=0) { clearInterval(timer); done(); }
      else message.textContent = title+"　"+left+"秒";
    };
    timer = window.setInterval(tick,100);
    tick();
  }
  async function play() {
    if (!lives) { lives=3; score=combo=round=0; }
    update();
    active=false;
    next.hidden=theme.hidden=true;
    swap.hide();
    book(false);
    message.textContent="絵を準備しています…";
    const entry = pickArt(Math.random,used,new Set(), onHand(pool));
    const img = await loadArt(entry.id,entry.palette);
    if (!dialog.open) return;
    round++;
    focus(1);
    marks.clearRect(0,0,W,H);
    art.drawImage(img,0,0,W,H);
    const difficulty = Math.min(8,Math.floor(combo/2));
    const spot = planSpot(Math.random,difficulty);
    const name = doodleOf(spot);
    const strokes = spotStrokes(spot,art.getImageData(spot.x,spot.y,1,1).data,entry.palette);
    function result(hit:boolean) {
      if (!active) return;
      active=false;
      clearInterval(timer);
      ink.classList.remove("tappable");
      const old = best();
      let extra = "";
      const reward = hit ? 100+20*combo : 0;
      if (hit) { combo++; score+=reward; bond(avatar,10); extra=collect(name); sfx.good(); }
      else { lives--; combo=0; sfx.bad(); }
      if (score>old) localStorage.setItem("oi.challenge",String(score));
      focus(1);
      swap.show(img,strokes,spot,hit?"#15876e":"#d54032");
      update();
      const bonus = old<600 && score>=600 ? "星探しのマント解放！" : old<300 && score>=300 ? "称号「星の目」解放！" : "";
      message.textContent = !lives ? `終了！ ${round}問で ${score}点　正解は「${name}」` : hit ? `「${name}」発見！ ＋${reward}点${extra}　${bonus}` : `正解は赤い丸の「${name}」！`;
      next.textContent=lives?"次の絵へ":"もう一度";
      theme.hidden=lives>0;
      book(!lives);
      next.hidden=false;
    }
    ink.onpointerdown=e=>{
      if(!active || !e.isPrimary) return;
      const b=ink.getBoundingClientRect();
      result(Math.hypot((e.clientX-b.x)*W/b.width-spot.x,(e.clientY-b.y)*H/b.height-spot.y)<=reach(spot));
    };
    countdown(memorizeSeconds(difficulty),"元の絵を覚えよう",()=>{
      focus(1);
      for (const s of strokes) drawStroke(art,s);
      active=true;
      ink.classList.add("tappable");
      sfx.step();
      countdown(findSeconds(difficulty),"増えた落書きをタップ！",()=>result(false));
    });
  }
  update();
  book(true);
  message.textContent="増えた落書きを1つ探そう。3ミスで終了。連続正解で難しくなるよ！";
  next.textContent="挑戦する";
  next.onclick=play;
  marks.fillStyle="#fff4d3"; marks.fillRect(0,0,W,H);
  marks.textAlign="center"; marks.fillStyle="#683820"; marks.font="bold 75px sans-serif";
  marks.fillText("300点で称号 ・ 600点でマント",W/2,760);
  marks.font="50px sans-serif"; marks.fillText("正解ごとに仲良し度 ＋10 XP",W/2,865);
  const hero = document.createElement("div");
  hero.className="challenge-hero";
  hero.innerHTML=portrait(avatar,"proud");
  ink.parentElement!.append(hero);
  next.addEventListener("click",()=>hero.remove(),{once:true});
  return dialog;
}
