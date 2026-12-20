import type {ClientMsg, ServerMsg} from "../../shared/src/protocol";
import {panel} from "./panel";
import "./party.css";
type Room = Extract<ServerMsg,{t:"room"}>;

export function openParty(room:Room,id:string|null,send:(m:ClientMsg)=>void) {
  const host=room.players.some(p=>p.id===id && p.isHost);
  const n=Math.max(2,room.players.length);
  const preset={mode:0,memorizeSec:n===2?12:15,drawSec:n===2?25:20,revealSec:n===2?30:25,cycles:n===4?2:3,quick:1};
  const dialog=panel("party-panel","パーティー広場",`
    <nav><button data-tab="tempo">遊び方</button></nav>
    <section data-page="tempo">
      <h3>${n}人のおすすめ ・ 通常対戦</h3>
      <p>記憶 ${preset.memorizeSec}秒 ／ 加筆 ${preset.drawSec}秒 ／ 探索 ${preset.revealSec}秒＋確認5秒 × ${preset.cycles}回</p>
      <button class="recommend primary" ${host?"":"disabled"}>${host?"待合室に適用":"部屋主が設定できます"}</button>
      <p>準備完了は合図です。全員が押す前でも部屋主が開始できます。</p>
    </section>`);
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
