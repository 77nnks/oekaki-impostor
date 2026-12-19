import { ART, ART_WIDTH as W, ART_HEIGHT as H, pickArt } from "../../shared/src/art";
import { drawStroke, loadArt } from "./paint";
import { panel } from "./panel";
import { myAvatar } from "./wardrobe";
import { best, bond } from "./bond";
import { sfx, setScene } from "./sound";
import { bindZoom, zoomButtons } from "./zoom";
import { portrait } from "./portrait";
import type { Stroke } from "../../shared/src/protocol";

const themes = [
  ["すべて", /./], ["海・水辺", /海|港|水|川|河|釣|湖|池|船|渓流/],
  ["森・動物", /森|林|動物|牧場|猫|うさぎ|犬|鳥|庭/],
  ["和の風景", /和|寺|神社|祭|温泉|茶屋|桜|縁日|旅館/],
  ["空想・宇宙", /星|空中|月|魔|竜|妖精|人魚|宇宙|おばけ/],
  ["街・暮らし", /店|街|町|市場|工場|工房|屋|駅|台所/],
] as const;

export function challenge() {
  const avatar = myAvatar();
  const dialog = panel("challenge","見破りチャレンジ",`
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
    message.textContent="絵を準備しています…";
    const entry = pickArt(Math.random,used,new Set(), pool);
    const img = await loadArt(entry.id,entry.palette);
    if (!dialog.open) return;
    round++;
    focus(1);
    marks.clearRect(0,0,W,H);
    art.drawImage(img,0,0,W,H);
    const x = 145+Math.floor(Math.random()*(W-290));
    const y = 179+Math.floor(Math.random()*(H-280));
    const difficulty = Math.min(8,Math.floor(combo/2));
    const radius = 66-5*difficulty;
    const pixel = art.getImageData(x,y,1,1).data;
    const contrast = (color:string) => [0,1,2].reduce((v,i)=>v+Math.abs(pixel[i]-parseInt(color.slice(1+2*i,3+2*i),16)),0);
    const palette = [...entry.palette].sort((a,b)=>contrast(b)-contrast(a));
    const points:number[]=[];
    const style = Math.floor(Math.random()*3);
    for(let i=0;i<=40;i++) {
      const a=i*Math.PI/20;
      const r=style===0 ? radius*(.72+.23*Math.cos(5*a)) : radius*.77;
      points.push(x+Math.round(r*Math.cos(a)), y+Math.round(r*Math.sin(a)*(style===1?.48:1)));
    }
    const stroke:Stroke = {points,brush:"pen",size:difficulty>=4?0:1,color:palette[Math.floor(Math.random()*3)]};
    function result(hit:boolean) {
      if (!active) return;
      active=false;
      clearInterval(timer);
      ink.classList.remove("tappable");
      const old = best();
      const reward = hit ? 100+20*combo : 0;
      if (hit) { combo++; score+=reward; bond(avatar,10); sfx.good(); }
      else { lives--; combo=0; sfx.bad(); }
      if (score>old) localStorage.setItem("oi.challenge",String(score));
      focus(1);
      marks.beginPath();
      marks.arc(x,y,radius+30,0,Math.PI*2);
      marks.lineWidth=14; marks.strokeStyle="white"; marks.stroke();
      marks.lineWidth=8; marks.strokeStyle=hit?"#15876e":"#d54032"; marks.stroke();
      update();
      const bonus = old<600 && score>=600 ? "星探しのマント解放！" : old<300 && score>=300 ? "称号「星の目」解放！" : "";
      message.textContent = !lives ? "終了！ "+round+"問で "+score+"点" : hit ? "正解！ ＋"+reward+"点　"+bonus : "正解は赤い丸の中！";
      next.textContent=lives?"次の絵へ":"もう一度";
      theme.hidden=lives>0;
      next.hidden=false;
    }
    ink.onpointerdown=e=>{
      if(!active || !e.isPrimary) return;
      const b=ink.getBoundingClientRect();
      result(Math.hypot((e.clientX-b.x)*W/b.width-x,(e.clientY-b.y)*H/b.height-y)<=radius+34);
    };
    countdown(Math.max(3,7-difficulty),"元の絵を覚えよう",()=>{
      focus(1);
      drawStroke(art,stroke);
      active=true;
      ink.classList.add("tappable");
      sfx.step();
      countdown(14-difficulty,"増えた印をタップ！",()=>result(false));
    });
  }
  update();
  message.textContent="加筆を1つ探そう。3ミスで終了。連続正解で難しくなるよ！";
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
