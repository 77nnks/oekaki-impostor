import {souvenir} from "./souvenir";
import {STAMPS,type ArtworkPin,type ClientMsg,type ServerMsg} from "../../shared/src/protocol";
import {sound} from "./sound";
import {openMoments,momentCount} from "./gallery";
import {panel} from "./panel";

type Room=Extract<ServerMsg,{t:"room"}>;
export function nightBoard(room:Room){
  const board=panel("night-board","今夜の戦績",`
    <table><thead><tr><th>名前</th><th>種目</th><th>首位</th><th>発見</th><th>完封</th><th>賞・票</th></tr></thead><tbody></tbody></table>
    <p>この部屋で終えた種目の合計。首位は同率を含み、協力種目は除きます。完封は加筆を一度も発見されなかった回数です。</p>`);
  const photo=document.createElement("button");
  photo.textContent="記念画像を作る";
  photo.className="make-night";
  photo.onclick=()=>souvenir(room,board);
  board.append(photo);
  if(momentCount()){
    const album=document.createElement("button");
    album.textContent=`珍プレー名鑑（${momentCount()}）`;
    album.onclick=openMoments;
    board.append(album);
  }
  const body=board.querySelector("tbody")!;
  for(const p of room.players){
    const s=room.party?.night?.[p.id];
    const row=body.insertRow();
    for(const v of [p.name,s?.games,s?.wins,s?.hits,s?.escapes,s?.prizes])row.insertCell().textContent=String(v??0);
  }
}

const selector=".step-roundEnd .viewport canvas.ink, .workshop .piece canvas";
export function bindPins(root:HTMLElement,room:Room,send:(m:ClientMsg)=>void){
  const ph=room.phase;
  if(!sound.stamps || ph.kind!=="playing" || ph.step!=="roundEnd" ||
    (ph.studio && (ph.studio.stage!=="results" || ph.studio.hunt)))return;
  if(ph.studio && !ph.studio.hunt){
    const hint=document.createElement("small");
    hint.textContent="絵をタップで応援";
    root.querySelector(".workshop > nav:last-child")?.prepend(hint);
  }
  root.querySelectorAll<HTMLCanvasElement>(selector).forEach((canvas,piece)=>{
    const frame=canvas.parentElement!;
    canvas.title="絵をタップしてリアクション";
    canvas.classList.add("reactable");
    let down:PointerEvent|undefined;
    canvas.addEventListener("pointerdown",e=>{
      if(!e.isPrimary || e.button!==0)return;
      canvas.setPointerCapture(e.pointerId);
      down=e;
    });
    canvas.addEventListener("lostpointercapture",()=>down=undefined);
    canvas.addEventListener("pointerup",e=>{
      if(down?.pointerId!==e.pointerId || Math.hypot(e.clientX-down.clientX,e.clientY-down.clientY)>7)return;
      down=undefined;
      root.querySelector(".pin-picker")?.remove();
      const rect=canvas.getBoundingClientRect();
      const x=(e.clientX-rect.left)/rect.width,y=(e.clientY-rect.top)/rect.height;
      const picker=document.createElement("div");
      picker.className="pin-picker";
      frame.append(picker);
      for(const stamp of [8,1,0]){
        const b=document.createElement("button");
        b.textContent=STAMPS[stamp];
        b.onclick=()=>{
          picker.remove();
          send({t:"stamp",stamp,pin:{round:ph.round,page:ph.studio?.page,piece,x,y}});
        };
        picker.append(b);
      }
      place(canvas,picker,x,y);
      setTimeout(()=>picker.remove(),3500);
    });
  });
}

function place(canvas:HTMLCanvasElement,el:HTMLElement,x:number,y:number){
  const frame=canvas.parentElement!,r=canvas.getBoundingClientRect(),f=frame.getBoundingClientRect();
  const left=r.left-f.left+x*r.width,top=r.top-f.top+y*r.height;
  if(left<0 || left>f.width || top<0 || top>f.height){el.remove();return}
  el.style.left=Math.max(0,Math.min(left-el.offsetWidth/2,frame.clientWidth-el.offsetWidth))+"px";
  el.style.top=Math.max(0,Math.min(top-el.offsetHeight,frame.clientHeight-el.offsetHeight))+"px";
}

export function showPin(room:Room,pin:ArtworkPin,stamp:number,name:string){
  const ph=room.phase;
  if(!sound.stamps || ph.kind!=="playing" || ph.round!==pin.round || ph.studio?.page!==pin.page)return;
  const canvas=document.querySelectorAll<HTMLCanvasElement>(selector)[pin.piece];
  if(!canvas?.classList.contains("reactable"))return;
  const bubble=document.createElement("div");
  bubble.className="art-cheer";
  bubble.setAttribute("role","status");
  bubble.textContent=name+"　"+STAMPS[stamp];
  canvas.parentElement!.append(bubble);
  place(canvas,bubble,pin.x,pin.y);
  setTimeout(()=>bubble.remove(),1900);
}
