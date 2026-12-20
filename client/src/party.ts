import type {ClientMsg, ServerMsg} from "../../shared/src/protocol";
import {STAMPS,PARTY_MODES} from "../../shared/src/protocol";
import {level} from "./bond";
import {myAvatar} from "./wardrobe";
import {panel} from "./panel";
import "./party.css";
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
  const n=Math.max(2,room.players.length);
  const preset={mode:0,memorizeSec:n===2?12:15,drawSec:n===2?25:20,revealSec:n===2?30:25,cycles:n===4?2:3,quick:1};
  const dialog=panel("party-panel","パーティー広場",`
    <nav><button data-tab="tempo">遊び方</button><button data-tab="games">新ゲーム</button><button data-tab="faves">スタンプ</button><button data-tab="prompt">お題</button></nav>
    <section data-page="games">
      <p>部屋主が選択 → 待合室ではじめる</p>
      ${[5,6,7].map((mode,i)=>`<button class="party-game" data-mode="${mode}" ${host?"":"disabled"}>${PARTY_MODES[mode]}<small>${["一筆で描いて投票","絵 → 言葉 → 絵","仲間と星探し"][i]}</small></button>`).join("")}
    </section>
    <section data-page="prompt">
      <h3>大喜利のお題を決めよう</h3>
      <input maxlength="60" aria-label="お題" placeholder="空欄でランダム" ${host?"":"disabled"}>
      <button class="prompt-save" ${host?"":"disabled"}>大喜利に設定</button>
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
  dialog.querySelectorAll<HTMLButtonElement>(".party-game").forEach(b=>b.onclick=()=>{
    const mode=Number(b.dataset.mode);
    send({t:"settings",settings:{mode,drawSec:mode===5?15:45,memorizeSec:10,revealSec:30}});
    dialog.close();
  });
  const input=dialog.querySelector("input")!;
  input.value=room.party?.prompt??"";
  dialog.querySelector<HTMLButtonElement>(".prompt-save")!.onclick=()=>{
    send({t:"prompt",text:input.value});
    send({t:"settings",settings:{mode:3,drawSec:60}});
    dialog.close();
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
