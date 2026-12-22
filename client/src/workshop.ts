import {festivalHtml,bindFestival} from "./festival";
import { ART } from "../../shared/src/art";
import { PARTY_MODES, MEDALS, STAMPS, type Sketch, type ClientMsg, type ServerMsg } from "../../shared/src/protocol";
import { easel, sketch, toolbox } from "./sketch";
import { panel } from "./panel";
import { portrait } from "./portrait";
import { myAvatar } from "./wardrobe";
import { setScene, sfx } from "./sound";
import { menuButton } from "./settings";
import "./workshop.css";
import { openDiary } from "./diary";
import { dayOf } from "./today";
import { topicOf } from "./topics";
import { MODE } from "../../shared/src/modes";

type Room = Extract<ServerMsg,{t:"room"}>;
const escapeText = (text:string) => {
  const node=document.createElement("span");
  node.textContent=text;
  return node.innerHTML;
};

/** 部屋の「パーティー」から選ぶ、ほかの種目 */
export const MORE_GAMES=-2;
/** リンクで送る挑戦状 */
export const LETTER=-3;
/** 毎日変わるお題で描く絵日記 */
const DIARY=-4;
export function chooseGame(start:(mode:number)=>void) {
  const choices=[
    [DIARY,"今日のお題","「"+topicOf(dayOf(Date.now()))+"」を描いて絵日記に残そう"],
    [0,"インポスター","加筆を見破ろう"],
    [3,"お絵描き大喜利","お題で笑わせよう"],
    [4,"リレーお絵描き","絵を回して合作"],
    [-1,"自由お絵描き","ひとりで気ままに"],
    [LETTER,"挑戦状を送る","加筆をリンクで友達へ。部屋はいらないよ"],
    [MORE_GAMES,"ほかの12種目","しりとり・ワードウルフ・うろ覚えなど"]
  ];
  const dialog=panel("game-choices","遊び方を選ぼう",`<div class="workshop-art"></div><div class="choices-grid">${choices.map(([mode,name,hint])=>
    `<button data-game="${mode}">${name}<small>${hint}</small></button>`).join("")}</div>`);
  dialog.querySelectorAll<HTMLButtonElement>("[data-game]").forEach(b=>b.onclick=()=>{
    dialog.close();
    const mode=Number(b.dataset.game);
    if(mode===-1) freeDraw();
    else if(mode===DIARY) openDiary();
    else start(mode);
  });
}

const saveKey="oi.sketch.";
/** 保存する前の描きかけ。別のアプリへ移って画面が閉じられても続きから描ける */
const draftKey="oi.sketch.draft";
function freeDraw() {
  const dialog=panel("free-draw","自由お絵描き",`<div class="desk">
    <nav><select aria-label="背景"><option value="">白紙</option>${ART.map((a,i)=>`<option value="${a.id}">${i+1}. ${escapeText(a.theme)}</option>`).join("")}</select>
    <select aria-label="保存先">${[1,2,3,4,5].map(i=>`<option value="${i}">作品 ${i}</option>`).join("")}</select>
    <button class="save">保存</button><button class="load">読込</button><button class="png">PNG</button><button class="movie">再生</button>
    <button class="focus-sheet" aria-pressed="false">集中</button><small role="status"></small></nav>
    <div class="paper-area">${easel}${toolbox}</div></div>`);
  setScene("cloud");
  dialog.addEventListener("close",()=>setScene("palette"));
  const [bg,slot]=dialog.querySelectorAll("select");
  const status=dialog.querySelector("small")!;
  let work:Sketch={art:"",layers:[[]]};
  let dirty=false;
  const keepDraft=()=>{
    try {localStorage.setItem(draftKey,JSON.stringify(work));} catch {/* 容量不足のときは残さない */}
  };
  const discard=()=>{
    if(dirty && !window.confirm("保存していない変更を破棄しますか？"))return false;
    localStorage.removeItem(draftKey);
    return true;
  };
  dialog.oncancel=e=>{if(!discard()) e.preventDefault();};
  dialog.querySelector(".dismiss")!.addEventListener("click",e=>{
    if(!discard()) e.stopImmediatePropagation();
  },true);
  const focus=dialog.querySelector<HTMLButtonElement>(".focus-sheet")!;
  focus.onclick=()=>{
    const on=dialog.classList.toggle("focus-sheet-on");
    focus.setAttribute("aria-pressed",String(on));
    focus.textContent=on?"道具を表示":"集中";
  };
  function mount() {
    dialog.querySelector(".paper-area")!.innerHTML=easel+toolbox;
    bg.value=work.art;
    dirty=false;
    status.textContent="";
    const api=sketch(dialog,work,lines=>{
      work.layers=[lines];
      dirty=true;
      status.textContent="未保存";
      keepDraft();
    });
    dialog.querySelector<HTMLButtonElement>(".png")!.onclick=api.download;
    dialog.querySelector<HTMLButtonElement>(".movie")!.onclick=api.replay;
  }
  let draft:Sketch|undefined;
  try {draft=JSON.parse(localStorage.getItem(draftKey) ?? "null") ?? undefined;} catch {/* 壊れていたら白紙から */}
  if(draft?.layers?.[0]?.length)work=draft;
  bg.value=work.art;
  mount();
  if(work===draft) {
    dirty=true;
    status.textContent="前回の続き（未保存）";
  }
  bg.onchange=()=>{
    if(!discard()) {bg.value=work.art;return;}
    work={art:bg.value,layers:[[]]};
    mount();
  };
  dialog.querySelector<HTMLButtonElement>(".save")!.onclick=()=>{
    const key=saveKey+slot.value;
    try {
      if(localStorage.getItem(key) && !confirm("作品 "+slot.value+" に上書きしますか？")) return;
      localStorage.setItem(key,JSON.stringify(work));
      dirty=false;
      localStorage.removeItem(draftKey);
      status.textContent="この端末に保存済み";
    } catch {status.textContent="容量不足。PNGで保存してください";}
  };
  dialog.querySelector<HTMLButtonElement>(".load")!.onclick=()=>{
    const raw=localStorage.getItem(saveKey+slot.value);
    if(!raw) {status.textContent="空き枠です";return;}
    if(discard()) {work=JSON.parse(raw);mount();}
  };
}

/** 部屋主以外には、結果のあと何を待っているかを出す(進めるのは部屋主だけなので) */
export function waitNext(room:Room) {
  const host=room.players.find(p=>p.isHost);
  return host?`<span class="wait-next">${escapeText(host.name)}さんが次へ進めます</span>`:"";
}

export function workshopHtml(room:Room,id:string|null) {
  const ph=room.phase;
  if(ph.kind!=="playing" || !ph.studio) return "";
  if(ph.studio.festival)return festivalHtml(room,id);
  const {stage,prompt,works,own,voted,tasks}=ph.studio;
  const {chain,hunt,choices,reviews,page}=ph.studio;
  const one=room.settings.mode===MODE.oneStroke;
  const mode=room.settings.mode;
  const combined=mode===MODE.yaminabe || mode===MODE.montage;
  const relay=mode===MODE.relay || combined;
  const telephone=room.settings.mode===MODE.telephone;
  const guess=stage==="guess";
  const me=room.players.find(p=>p.id===id);
  const paint=stage==="paint";
  const edit=paint && me && !ph.ready;
  const results=stage==="results";
  const top=Math.max(...works.map(w=>w.votes??0));
  const player=(pid:string)=>room.players.find(p=>p.id===pid)!;
  const solvers=reviews?.flatMap((r,i)=>r.guess===r.task?[player(works[1-i].authors![0]).name]:[]);
  const summary=solvers?.length===2?"ふたりとも正解！":solvers?.length?solvers[0]+" が正解！":"ふたりとも正解ならず";
  const label=combined?(paint?PARTY_MODES[mode]:results?"合作の完成！":mode===MODE.yaminabe?"一斉公開！":"合体！"):
    mode===MODE.orders && paint?"注文の多いお絵描き":hunt?`協力探索 ${ph.round+1}/3　♥${hunt.lives}　★${hunt.found}/${hunt.total}　${results?hunt.cleared+"面クリア":""}`:
    telephone?`伝言 ${results?"おしまい":stage==="show"?"作品 "+(ph.round+1):"第"+(ph.round+1)+"走"}`:
    reviews?"お題当て 結果":choices?(voted!=null?"回答済み":"お題当て"):
    one && paint?"一筆入魂 ・ 離すと提出":paint?(relay?`第${ph.round+1}走 / ${ph.rounds}`:"大喜利"):stage==="show"?`作品 ${ph.round+1} / ${ph.rounds}`:results?(relay?"合作の完成！":top?(mode===MODE.oogiri?"大喜利":PARTY_MODES[mode])+" 表彰式":"作品発表"):"お気に入りに1票";
  const gallery=works.map((w,i)=>{
    const review=reviews?.[i];
    const winner=review?review.task===review.guess:results && !relay && top && w.votes===top;
    const badge=review?.medal!==undefined?MEDALS[review.medal]+"賞":"";
    const authors=w.authors?.map(pid=>escapeText(player(pid).name)).join(" → ");
    const verdict=review?`${authors}の絵「${review.task}」 ${badge}<br>${escapeText(player(works[1-i].authors![0]).name)}の答え「${review.guess??"未回答"}」${winner?"◎ 正解":"×"}`:"";
    const avatar=w.authors && player(w.authors[0]).avatar;
    return `<article class="piece ${winner?"gold":""}">${easel}
      <footer>${avatar && !relay?portrait(avatar,winner?"proud":"happy"):""}
      ${hunt || telephone?"":results?`<b>${verdict || ((winner?"★ 大賞 ":"")+authors+(relay?"":" "+w.votes+"票"))}</b><button class="movie">再生</button><button class="png">PNG</button>`:
        choices?own===i?"自分の作品":voted!=null?"回答済み":`<select aria-label="秘密の絵" class="guess-choice">${choices.map((v,j)=>`<option value="${j}">${v}</option>`).join("")}</select><select aria-label="贈る賞" class="duo-medal">${MEDALS.map((m,j)=>`<option value="${j}">${m}賞</option>`).join("")}</select><button data-vote="${i}">回答</button>`:
        stage==="vote"?`<button data-vote="${i}" ${!me || own===i || voted!=null?"disabled":""}>${own===i?"自分の作品":voted===i?"投票済み":me?"作品 "+(i+1)+" に投票":"作品 "+(i+1)}</button>`:""}</footer></article>`;
  }).join("");
  return `<div class="room workshop desk" tabindex="-1"><nav>${portrait(me?.avatar??myAvatar(),results?"happy":"focus")}
    <strong>${label}</strong>${results?"":'<b class="clock"></b>'}
    ${one && edit?"":edit?'<button class="submit-art primary">完成！</button>':paint?(me?"提出済み":"観戦中"):" "}
    ${results?me?.isHost?'<button class="rematch primary">待合室へ</button>':waitNext(room):""}
    ${menuButton}<button class="leave-game">退出</button></nav>
    <div class="prompt${mode===MODE.orders && paint?" order-ticket":""}" aria-live="polite">${chain?chain.map(escapeText).join(" → "):tasks?(combined?escapeText(prompt)+" ／ ":"")+tasks.map((t,i)=>escapeText(player(combined?works[0].authors![i]:works[i].authors![0]).name)+"："+escapeText(t)).join("　"):escapeText(reviews?summary:prompt)}${mode===MODE.montage && edit?" ・ 青い印まで線をつなごう":""}</div>
    ${guess && me && !ph.ready?'<form class="caption"><input required maxlength="32" placeholder="何に見えた？"><button>伝える</button></form>':guess && ph.ready?"送信済み":""}
    ${paint || guess || hunt?`<div class="paper-area">${works.length?easel:"みんなが制作中です"}${edit?toolbox:""}</div>`:
      `<section class="works count-${works.length}">${gallery}</section>
      <nav>${chain && results?Array.from({length:ph.rounds},(_,i)=>`<button data-chain="${i}" aria-pressed="${page===i}">伝言 ${i+1}</button>`).join(""):""}${[0,1,3,5,8].map(i=>`<button data-cheer="${i}">${STAMPS[i]}</button>`).join("")}</nav>`}
  </div>`;
}

export function bindWorkshop(root:HTMLElement,room:Room,send:(m:ClientMsg)=>void) {
  const ph=room.phase;
  if(ph.kind!=="playing" || !ph.studio) return;
  if(ph.studio.festival)return bindFestival(root,room,send);
  const {works,stage}=ph.studio;
  if(stage==="results" && ph.studio.chain) sfx.click();
  else if(stage==="results") sfx.fanfare();
  else sfx.step();
  const caption=root.querySelector<HTMLFormElement>(".caption");
  if(caption) caption.onsubmit=e=>{
    e.preventDefault();
    const text=caption.querySelector("input")!.value.trim();
    if(text) send({t:"caption",turn:ph.round,text});
  };
  if((ph.studio.hunt || stage==="guess") && works.length) {
    const api=sketch(root,works[0]);
    const canvas=root.querySelector("canvas")!;
    if(stage==="search") void api.ready.then(()=>{
      canvas.onpointerdown=e=>{
        if(!e.isPrimary || e.button!==0 || canvas.closest(".moving"))return;
        canvas.setPointerCapture(e.pointerId);
      };
      canvas.onpointerup=e=>{
        if(!canvas.hasPointerCapture(e.pointerId))return;
        const rect=canvas.getBoundingClientRect();
        send({t:"hunt",turn:ph.round,x:(e.clientX-rect.left)*canvas.width/rect.width,y:(e.clientY-rect.top)*canvas.height/rect.height});
      };
    });
    return;
  }
  if(stage==="paint" && works.length) {
    const segment=ph.studio.segment;
    if(room.settings.mode===MODE.yaminabe || room.settings.mode===MODE.montage)root.querySelector(".sketch-tool option[value=fill]")?.remove();
    if(segment!==undefined){
      const guide=document.createElement("div");
      guide.className="join-guide";
      guide.setAttribute("aria-hidden","true");
      if(segment>0)guide.append(document.createElement("i"));
      if(segment+1<ph.rounds)guide.append(document.createElement("b"));
      root.querySelector(".sheet")!.append(guide);
    }
    const one=room.settings.mode===MODE.oneStroke && !!root.querySelector(".kit");
    if(one)root.classList.add("one-stroke");
    const submit=root.querySelector<HTMLButtonElement>(".submit-art");
    let lines=works[0].layers.at(-1)!;
    sketch(root,works[0],submit || one?next=>{
      lines=next;
      send({t:"sketch",turn:ph.round,lines,done:one});
    }:undefined);
    if(submit) submit.onclick=()=>send({t:"sketch",turn:ph.round,lines,done:true});
  }
  root.querySelectorAll<HTMLElement>(".piece").forEach((piece,i)=>{
    const api=sketch(piece,works[i]);
    const play=piece.querySelector<HTMLButtonElement>(".movie");
    if(play) play.onclick=api.replay;
    if(stage==="show" && room.settings.mode===MODE.relay) void api.replay();
    if(stage==="show" && (room.settings.mode===MODE.yaminabe || room.settings.mode===MODE.montage))piece.classList.add("joint-reveal");
    const png=piece.querySelector<HTMLButtonElement>(".png");
    if(png) png.onclick=api.download;
  });
  root.querySelectorAll<HTMLButtonElement>("[data-chain]").forEach(b=>b.onclick=()=>send({t:"chainPage",page:Number(b.dataset.chain)}));
  root.querySelectorAll<HTMLButtonElement>("[data-vote]").forEach(b=>b.onclick=()=>{
    const guess=root.querySelector<HTMLSelectElement>(".guess-choice");
    const medal=root.querySelector<HTMLSelectElement>(".duo-medal");
    send({t:"vote",index:Number(b.dataset.vote),...(guess && medal?{guess:Number(guess.value),medal:Number(medal.value)}:{})});
  });
  root.querySelectorAll<HTMLButtonElement>("[data-cheer]").forEach(b=>b.onclick=()=>send({t:"stamp",stamp:Number(b.dataset.cheer)}));
}
