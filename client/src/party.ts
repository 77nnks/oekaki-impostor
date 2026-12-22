import type {ClientMsg, ServerMsg} from "../../shared/src/protocol";
import {ballotModes,STAMPS,PARTY_MODES} from "../../shared/src/protocol";
import {level} from "./bond";
import {myAvatar} from "./wardrobe";
import {portrait} from "./portrait";
import {nightBoard} from "./reactions";
import {panel} from "./panel";
import "./party.css";
import { MODE } from "../../shared/src/modes";
type Room = Extract<ServerMsg,{t:"room"}>;

export function favorites():number[] {
  try {
    const list=JSON.parse(localStorage.getItem("oi.faves")??"[]");
    if(Array.isArray(list)) return list.filter(i=>Number.isInteger(i) && STAMPS[i] && (i!==10 || level(myAvatar().body)>=2)).slice(0,8);
  } catch { /* 保存内容が壊れた場合は未設定 */ }
  return [];
}

export function openParty(room:Room,id:string|null,send:(m:ClientMsg)=>void) {
  const host=room.players.some(p=>p.id===id && p.isHost);
  const n=Math.max(2,room.players.filter(p=>p.connected).length);
  const preset={mode:0,memorizeSec:n===2?12:15,drawSec:n===2?25:20,revealSec:n===2?30:25,cycles:n===4?2:3,quick:1};
  const dialog=panel("party-panel","パーティー広場",`
    <nav><button data-tab="tour">ツアー</button><button data-tab="ballot">投票</button><button data-tab="tempo">遊び方</button><button data-tab="park">広場</button><button data-tab="games">新ゲーム</button><button data-tab="faves">スタンプ</button><button data-tab="prompt">お題</button></nav>
    <section data-page="tour">
      <div class="courses">
        <button data-course="5,2">サクッと<small>2種目</small></button>
        <button data-course="2,3,5,4,0">わいわい<small>5種目</small></button>
        <button data-course="2,3,6,5,4,7,0">じっくり<small>7種目</small></button>
        <button data-course="">クリア</button>
      </div>
      <div class="route"></div>
      <select class="add-leg" aria-label="種目追加"><option value="">＋ 種目を追加</option>${PARTY_MODES.map((m,i)=>i===1?"":`<option value="${i}">${m}</option>`).join("")}</select>
      <button class="set-tour primary">コース設定</button>
      <p>2〜8種目。順位点は最大3点。2人のお題正解・合作と伝言の全員完走は3点。探索はクリア面数。</p>
    </section>
    <section data-page="park">
      <div class="park" aria-label="タップで移動"></div>
      <small>タップで移動・ジャンプ</small> <button class="open-night">今夜の戦績</button>
      <div>${[6,7,8,9].map(i=>`<button data-park="${i}">${STAMPS[i]}</button>`).join("")}</div>
    </section>
    <section data-page="ballot">
      <h3>次は何して遊ぶ？</h3>
      <div class="ballot-status" role="status"></div>
      <div class="ballot-choice"><select aria-label="遊びたい種目"></select> <button class="primary">投票する</button></div>
      <p>全員の投票で決定。同票ならルーレット！<br>決まったら部屋主が待合室で開始します。</p>
    </section>
    <section data-page="games">
      <p>部屋主が選択 → 待合室ではじめる</p>
      <div class="party-games">${[5,6,7,8,9,10,11,12,13,14,15,16].map((mode,i)=>`<button class="party-game" data-mode="${mode}" ${host?"":"disabled"}><span aria-hidden="true" class="festival-icon" style="background-position:${([0,3,1,4,5,2,0,1,2,3,4,5][i]%3)*50}% ${[0,3,1,4,5,2,0,1,2,3,4,5][i]>=3?100:0}%"></span><span>${PARTY_MODES[mode]}<small>${["一筆でお題に挑戦","絵 → 言葉 → 絵","仲間と星探し","秘密の担当を一斉合成","顔や体を分担して合体","途中で注文が3回届く","3〜4人で少数派を探す","絵だけでつなぐ","10秒で覚えて描く","全員が描いて探す","相談せずに答えをそろえる","仲間の筆に制約をつける"][i]}</small></span></button>`).join("")}</div>
    </section>
    <section data-page="prompt">
      <h3>大喜利のお題を決めよう</h3>
      <input maxlength="60" aria-label="お題" placeholder="空欄でランダム" ${host?"":"disabled"}>
      <button class="prompt-save" ${host?"":"disabled"}>大喜利に設定</button>
      <h3>みんなのお題パック ・ <span class="pack-count"></span>件</h3>
      <input class="pack-word" aria-label="自分のお題" maxlength="32" placeholder="1人1件 ・ 空欄で取り消し">
      <button class="pack-save">匿名で登録</button>
      <p>大喜利・一筆・伝言で優先して抽選。投稿者は非公開。</p>
    </section>
    <section data-page="faves">
      <p>選んだ順に数字キー 1〜8 で送信。もう一度押すと解除。</p>
      <div class="favorites">${STAMPS.map((s,i)=>`<button data-fave="${i}" ${i===10 && level(myAvatar().body)<2?"disabled":""}>${s}</button>`).join("")}</div>
    </section>
    <section data-page="tempo">
      <h3>${n}人のおすすめ ・ 通常対戦</h3>
      <p>記憶 ${preset.memorizeSec}秒 ／ 加筆 ${preset.drawSec}秒 ／ 探索 ${preset.revealSec}秒＋確認5秒 × ${preset.cycles}回</p>
      <button class="recommend primary" ${host?"":"disabled"}>${host?"待合室に適用":"部屋主が設定できます"}</button>
      <p>準備完了は合図です。全員が押す前でも部屋主が開始できます。</p>
    </section>`);
  let modes=room.tour?.modes.slice()??[];
  const apply=dialog.querySelector<HTMLButtonElement>(".set-tour")!;
  const add=dialog.querySelector<HTMLSelectElement>(".add-leg")!;
  const route=()=>{
    dialog.querySelector(".route")!.textContent=modes.map(m=>PARTY_MODES[m]).join(" → ") || "単発プレイ";
    dialog.querySelectorAll<HTMLElement>("[data-course]").forEach(b=>b.classList.toggle("chosen",b.dataset.course===modes.join(",")));
    apply.disabled=!host || modes.length===1;
    apply.textContent=host?(modes.length?"コース設定":"単発に戻す"):"部屋主が設定";
    add.disabled=!host || modes.length>=8;
  };
  route();
  add.onchange=()=>{if(add.value)modes.push(Number(add.value));add.value="";route()};
  dialog.querySelectorAll<HTMLButtonElement>("[data-course]").forEach(b=>{
    b.disabled=!host;
    b.onclick=()=>{modes=b.dataset.course?b.dataset.course.split(",").map(Number):[];route()};
  });
  apply.onclick=()=>{send({t:"tour",modes});dialog.close()};
  dialog.querySelector<HTMLButtonElement>(".open-night")!.onclick=()=>nightBoard(room);
  const select=dialog.querySelector<HTMLSelectElement>(".ballot-choice select")!;
  dialog.querySelector<HTMLButtonElement>(".ballot-choice button")!.onclick=()=>send({t:"ballot",mode:Number(select.value)});
  updatePark(room);
  dialog.querySelector<HTMLElement>(".park")!.onclick=e=>{
    const rect=dialog.querySelector(".park")!.getBoundingClientRect();
    send({t:"move",x:100*(e.clientX-rect.x)/rect.width});
  };
  dialog.querySelectorAll<HTMLButtonElement>("[data-park]").forEach(b=>b.onclick=()=>send({t:"stamp",stamp:Number(b.dataset.park)}));
  dialog.querySelectorAll<HTMLButtonElement>(".party-game").forEach(b=>b.onclick=()=>{
    const mode=Number(b.dataset.mode);
    send({t:"settings",settings:{mode,drawSec:mode===MODE.oneStroke?15:mode===MODE.orders?60:45,memorizeSec:10,revealSec:30}});
    dialog.close();
  });
  const input=dialog.querySelector("input")!;
  input.value=room.party?.prompt??"";
  dialog.querySelector<HTMLButtonElement>(".prompt-save")!.onclick=()=>{
    send({t:"prompt",text:input.value});
    send({t:"settings",settings:{mode:3,drawSec:60}});
    dialog.close();
  };
  const word=dialog.querySelector<HTMLInputElement>(".pack-word")!;
  word.value=room.party?.ownPrompt??"";
  dialog.querySelector<HTMLButtonElement>(".pack-save")!.onclick=()=>{
    send({t:"pack",text:word.value});dialog.close();
  };
  const picks=favorites();
  const refresh=()=>dialog.querySelectorAll<HTMLButtonElement>("[data-fave]").forEach((b,i)=>{
    const pos=picks.indexOf(i);
    b.textContent=(pos<0?"":(pos+1)+" ")+STAMPS[i];
    b.setAttribute("aria-pressed",String(pos>=0));
    b.onclick=()=>{
      if(pos>=0) picks.splice(pos,1);
      else if(picks.length<8) picks.push(i);
      localStorage.setItem("oi.faves",JSON.stringify(picks));
      refresh();
    };
  });
  refresh();
  dialog.querySelector<HTMLButtonElement>(".recommend")!.onclick=()=>{
    send({t:"settings",settings:preset});
    dialog.close();
  };
  dialog.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach(b=>b.onclick=()=>{
    dialog.querySelectorAll<HTMLElement>("[data-page]").forEach(page=>page.hidden=page.dataset.page!==b.dataset.tab);
    dialog.querySelectorAll("[data-tab]").forEach(item=>item.setAttribute("aria-pressed",String(item===b)));
  });
  dialog.querySelector<HTMLButtonElement>("[data-tab]")!.click();
}
function updateBallot(room:Room){
  const page=document.querySelector<HTMLElement>(".party-panel[open] [data-page=ballot]");
  if(!page)return;
  const status=page.querySelector<HTMLElement>(".ballot-status")!;
  const choice=page.querySelector<HTMLElement>(".ballot-choice")!;
  const select=choice.querySelector("select")!;
  const vote=room.party?.ballot;
  const n=room.players.filter(p=>p.connected).length;
  const key=JSON.stringify([vote,n,room.settings.mode,!!room.tour]);
  if(page.dataset.state===key)return;
  page.dataset.state=key;
  choice.hidden=true;
  status.textContent="";
  if(room.tour || n<2){
    status.textContent=room.tour?"単発に戻すと投票できます":"2人以上で投票できます";
    return;
  }
  if(vote?.finalists){
    const reel=document.createElement("div");
    const options=vote.finalists;
    const tie=options.length>1;
    const names=tie?Array.from({length:12},(_,i)=>PARTY_MODES[options[i%options.length]]):[];
    names.push(PARTY_MODES[room.settings.mode]);
    for(const name of names){
      const item=document.createElement("strong");
      item.textContent=name;
      reel.append(item);
    }
    reel.className=tie?"roulette":"";
    status.append(reel);
    return;
  }
  choice.hidden=false;
  const modes=ballotModes(n);
  const selected=select.value;
  select.replaceChildren(...modes.map(m=>new Option(PARTY_MODES[m],String(m))));
  select.value=selected && modes.includes(Number(selected))?selected:String(vote?.mine??0);
  choice.querySelector("button")!.textContent=vote?.mine===undefined?"投票する":"変更する";
  status.textContent=(vote?.count??0)+" / "+n+"人が投票"+(vote?.mine===undefined?"":" ・ あなたは"+PARTY_MODES[vote.mine]);
}

export function updatePark(room:Room){
  updateBallot(room);
  const count=document.querySelector(".pack-count");
  if(count)count.textContent=String(room.party?.packCount??0);
  const park=document.querySelector<HTMLElement>(".party-panel .park");
  if(!park)return;
  const members=new Map(Array.from(park.children).map(c=>[(c as HTMLElement).dataset.id,c as HTMLElement]));
  room.players.forEach((p,i)=>{
    const actor=members.get(p.id)??document.createElement("div");
    members.delete(p.id);
    actor.dataset.id=p.id;
    const mood=room.party?.ready.includes(p.id)?"proud":"happy";
    const look=JSON.stringify([p.avatar,mood]);
    if(actor.dataset.look!==look){
      actor.dataset.look=look;
      actor.innerHTML=portrait(p.avatar,mood)+"<small></small>";
    }
    actor.querySelector("small")!.textContent=p.name;
    actor.style.left=(room.party?.spots[p.id]??(i+.5)*100/room.players.length)+"%";
    actor.style.bottom=(6+12*(i%2))+"%";
    if(!actor.parentElement)park.append(actor);
  });
  members.forEach(el=>el.remove());
}
