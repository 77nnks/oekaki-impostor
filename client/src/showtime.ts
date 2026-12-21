import {portrait} from "./portrait";
import {sfx} from "./sound";
import type {ServerMsg} from "../../shared/src/protocol";
import { MODE } from "../../shared/src/modes";

type Room=Extract<ServerMsg,{t:"room"}>;

// 結果受信後だけ再生。既存のキャンバスをそのまま使い、拡大・保存用の絵を描き直さない。
export function showtime(root:HTMLElement,room:Room){
  const ph=room.phase;
  if(ph.kind!=="playing" || ph.studio?.stage!=="results")return;
  const {works,festival}=ph.studio;
  const replay=root.querySelector<HTMLButtonElement>(".show-replay");
  if(!replay || !works.length)return;
  const desk=root;
  const pieces=Array.from(desk.querySelectorAll<HTMLElement>(".piece"));
  const chain=room.settings.mode===MODE.chain;
  const banner=document.createElement("div");
  banner.className="show-banner";
  banner.innerHTML='<strong></strong><span role="status"></span><button class="skip-show">スキップ</button>';
  desk.querySelector(".works")!.before(banner);
  const caption=banner.querySelector("span")!;
  const author=banner.querySelector("strong")!;
  let timer=0;
  function finish(){
    clearTimeout(timer);
    desk.classList.remove("showing");
    pieces.forEach(el=>el.classList.remove("featured"));
    banner.querySelector(".burst")?.remove();
  }
  function frame(index:number,count:number){
    if(!desk.isConnected)return finish();
    if(index===works.length){finish();sfx.fanfare();return}
    const player=room.players.find(p=>p.id===works[index].authors?.[0]);
    const answer=festival?.labels?.[index]??"";
    const success=chain?answer.startsWith("○"):(festival?.points?.[index]??0)>0;
    if(count===3){
      banner.querySelector(".burst")?.remove();
      pieces.forEach((el,i)=>el.classList.toggle("featured",i===index));
      author.innerHTML=player?portrait(player.avatar,"focus"):"";
      author.append((index+1)+" / "+works.length+"　"+(player?.name??"ゲスト")+" の作品");
      sfx.drum();
    }
    caption.classList.toggle("revealed",!count);
    const question=chain?"何を描いた？ ":room.settings.mode===MODE.telepathy?"答えはそろった？ ":"みんなの評価は？ ";
    caption.textContent=count?question+count:answer;
    const guesses=festival?.predictions?.[index];
    if(!count && guesses?.length){
      const line=document.createElement("small");
      line.className="guess-list";
      line.textContent=guesses.map(g=>
        (room.players.find(p=>p.id===g.id)?.name??"ゲスト")+"「"+g.word+"」"+(g.hit?"◎":"")
      ).join(" ・ ");
      caption.append(line);
    }
    if(!count){
      if(success){
        sfx.good();
        banner.insertAdjacentHTML("beforeend",'<div class="burst" aria-hidden="true">'+Array.from({length:20},(_,i)=>
          `<i style="--angle:${i*18}deg;--delay:${i%4*45}ms;--color:${["#ef685e","#39bfab","#ffcf37","#a880ef"][i%4]}"></i>`).join("")+"</div>");
      }else if(chain)sfx.bad();
      else sfx.open();
    }
    timer=window.setTimeout(()=>count?frame(index,count-1):frame(index+1,3),count?600:guesses?.length?3500:2100);
  }
  banner.querySelector("button")!.onclick=finish;
  replay.onclick=()=>{
    finish();
    desk.classList.add("showing");
    frame(0,3);
  };
  replay.click();
}
