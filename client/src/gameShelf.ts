import {PARTY_MODES} from "../../shared/src/protocol";
import {MODE as M,recommendedTimes} from "../../shared/src/modes";
import {modeSeconds,needsThree} from "../../server/src/game/modes";
import "./gameShelf.css";

const hints=[
  "こっそり描いて探し合う","誰の加筆か推理","全員同時に仕込む","絵でボケよう","順番に描き足す",
  "ペンを離さず描く","絵と言葉を交互に","仲間と星を探す","秘密の担当を合成","体のパーツを合体",
  "途中で注文が増える","少数派を見破る","絵だけでつなぐ","10秒で覚えて描く","全員で描いて探す",
  "相談せず答えをそろえる","仲間の筆に制約を付ける"
];
function read(key:string):number[]{
  try{
    const list=JSON.parse(localStorage.getItem(key)??"[]");
    return Array.isArray(list)?list.filter(m=>Number.isInteger(m)&&PARTY_MODES[m]):[];
  }catch{return []}
}
function save(key:string,data:number[]){
  try{localStorage.setItem(key,JSON.stringify(data))}catch{/* 保存不可でも遊べる */}
}
function duration(mode:number,n:number){
  const t=recommendedTimes(mode);
  const times={drawMs:t.drawSec*1000,revealMs:(t.revealSec+5)*1000,memorizeMs:t.memorizeSec*1000,judgeMs:4000,roundEndMs:10000};
  const seconds=mode===M.classic?n*(15+3*(20+35+4)+10):modeSeconds(mode,times,n,4);
  return Math.ceil(seconds/60);
}
export function gameShelf(root:HTMLElement,n:number,host:boolean,current:number,choose:(mode:number)=>void){
  const recent=read("oi.recentModes").slice(0,6);
  let stars=read("oi.starModes");
  const recommendations=()=>n<3?[M.telepathy,M.chain,M.memory,M.dare,M.classic,M.montage]:[M.wolf,M.battle,M.dare,M.telephone,M.oogiri,M.telepathy];
  const groups:Record<string,number[]>={
    "おすすめ":recommendations(),
    "対戦":[M.classic,M.guessDrawer,M.together,M.wolf,M.battle],
    "協力":[M.telephone,M.relay,M.hunt,M.montage,M.chain,M.yaminabe],
    "お絵描き":[M.oogiri,M.oneStroke,M.orders,M.memory,M.telepathy,M.dare],
    "お気に入り":stars,"最近選んだ":recent
  };
  root.innerHTML=`<div class="shelf-bar"><select aria-label="種目の分類">${Object.keys(groups).map(g=>`<option>${g}</option>`).join("")}</select>
    <button class="shuffle" ${host?"":"disabled"}>🎲 おまかせ</button></div>
    <div class="game-grid"></div><div class="shelf-foot"><button>前へ</button><small></small><button>次へ</button></div>`;
  const filter=root.querySelector("select")!,grid=root.querySelector<HTMLElement>(".game-grid")!;
  const [prev,next]=root.querySelectorAll<HTMLButtonElement>(".shelf-foot button");
  let page=0;
  function select(mode:number){
    save("oi.recentModes",[mode,...recent.filter(m=>m!==mode)].slice(0,6));
    choose(mode);
  }
  function draw(){
    groups["お気に入り"]=stars;
    const list=groups[filter.value],pages=Math.max(1,Math.ceil(list.length/6));
    page=Math.min(page,pages-1);
    prev.hidden=next.hidden=pages===1;
    prev.disabled=!page;next.disabled=page+1===pages;
    root.querySelector(".shelf-foot small")!.textContent=(host?"初期設定の目安":"選択は部屋主")+" ・ "+n+"人向け"+(pages>1?"　"+(page+1)+"/"+pages:"");
    grid.replaceChildren();
    if(!list.length)grid.textContent=filter.value==="お気に入り"?"☆を押すとここに並びます":"ここで選んだ種目が並びます";
    for(const m of list.slice(page*6,page*6+6)){
      const fav=stars.includes(m),min=needsThree(m)?3:2;
      const item=document.createElement("div");
      item.innerHTML=`<button data-mode="${m}" ${host?"":"disabled"}>
        <i style="background-position:${m%6*20}% ${Math.floor(m/6)*50}%"></i>
        <span>${PARTY_MODES[m]}<small>${hints[m]}</small><b>${min}〜4人 ・ 約${duration(m,Math.max(min,n))}分</b></span></button>
        <button class="star-mode" aria-label="${PARTY_MODES[m]}のお気に入り" aria-pressed="${fav}">${fav?"★":"☆"}</button>`;
      item.querySelector("button")!.onclick=()=>select(m);
      item.querySelector<HTMLButtonElement>(".star-mode")!.onclick=()=>{
        stars=fav?stars.filter(v=>v!==m):[m,...stars];save("oi.starModes",stars);draw();
      };
      grid.append(item);
    }
  }
  filter.onchange=()=>{page=0;draw()};
  prev.onclick=()=>{page--;draw()};next.onclick=()=>{page++;draw()};
  const shuffle=root.querySelector<HTMLButtonElement>(".shuffle")!;
  shuffle.title="今の種目と最近選んだ6種目を除いて選びます";
  shuffle.onclick=()=>{
    const choices=Object.values(M).filter(m=>m!==current && !recent.includes(m) && (n>=3||!needsThree(m)));
    if(choices.length)select(choices[Math.floor(Math.random()*choices.length)]);
  };
  draw();
  return (count:number,isHost:boolean,mode:number)=>{
    current=mode;
    if(n===count && host===isHost)return;
    n=count;
    host=isHost;
    shuffle.disabled=!host;
    groups["おすすめ"]=recommendations();
    draw();
  };
}
