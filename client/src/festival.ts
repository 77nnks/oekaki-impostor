import {portrait} from "./portrait";
import {showtime} from "./showtime";
import {ART_WIDTH as W,ART_HEIGHT as H,GRID_COLUMNS,HIT_CELLS} from "../../shared/src/art";
import {DARES,DARE_COLOR,DARE_WIDTH,withinBattleLimit,PARTY_MODES,STAMPS,type ServerMsg,type ClientMsg,type Tap} from "../../shared/src/protocol";
import {easel,toolbox,sketch} from "./sketch";
import {menuButton} from "./settings";
import {sfx} from "./sound";
import {waitNext} from "./workshop";
import "./festival.css";
import { MODE } from "../../shared/src/modes";

type Room=Extract<ServerMsg,{t:"room"}>;
function esc(s:string){
  const node=document.createElement("span");
  node.textContent=s;
  return node.innerHTML;
}
function sample(i:number){
  return `<div class="memory-card${i>=12?" jobs":i>=6?" animals":""}" role="img" aria-label="お手本" style="background-position:${(i%3)*50}% ${Math.floor((i%6)/3)*100}%"></div>`;
}
/** 絵を押して選ぶ投票の欄。2人のうろ覚え・無茶振りは相手に星を付けるだけなので使わない */
function voteSlots(mode:number,players:number):string[]{
  if(mode===MODE.wolf)return ["ウルフ"];
  if(players===2)return [];
  return mode===MODE.memory?["似てる","爆笑"]:mode===MODE.dare?["お見事","爆笑"]:[];
}
export function festivalHtml(room:Room,id:string|null){
  const ph=room.phase;
  if(ph.kind!=="playing" || !ph.studio?.festival)return "";
  const {festival:f,works,stage,prompt,own}=ph.studio;
  const mode=room.settings.mode;
  const me=room.players.find(p=>p.id===id);
  const result=stage==="results",paint=stage==="paint";
  const active=me && !ph.ready;
  const name=(pid:string)=>esc(room.players.find(p=>p.id===pid)?.name??"");
  let controls="",content="",hint=prompt;
  if(mode===MODE.chain && paint && !f.active){
    const actor=room.players.find(p=>p.id===ph.drawerId)??room.players[ph.round%room.players.length];
    const next=room.players[(room.players.indexOf(actor)+1)%room.players.length];
    hint=actor.name+"さんが描いています";
    content=ph.round===ph.rounds-1?"この絵で答え合わせ！":next.id===id?"次はあなたの番！":"次は"+next.name+"さんの番";
  }
  if(stage==="study" && mode===MODE.dare){
    const next=room.players[((own??0)+1)%room.players.length];
    content=active?`<section class="dare-menu">${portrait(next.avatar,"happy")}<strong>${name(next.id)}さんへの無茶振りを選ぼう</strong>
      <div>${DARES.map((rule,i)=>`<button data-dare="${i}"><svg viewBox="0 0 84 54" aria-hidden="true"><path d="${i===2?"M12 40 Q10 12 30 17 Q42 0 54 17 Q76 11 72 40 Q40 55 12 40":"M11 36 Q22 5 35 29 T72 16"}" fill="none" stroke="${i===0?DARE_COLOR:"#53334b"}" stroke-width="${[5,15,3][i]}" stroke-linecap="round"/></svg>${rule}</button>`).join("")}</div>
      <small>15秒で自動選択 ・ 自分の制約は描き始めに発表！</small></section>`:
      '<div class="rest-art">みんなの無茶振りを待っています…</div>';
  }else if(stage==="study")content=sample(f.sample!);
  else if(paint || stage==="search"){
    if(f.previous)controls+='<div class="previous">'+easel+'</div>';
    if(f.previous && me && room.players[(room.players.findIndex(p=>p.id===ph.drawerId)+room.players.length-1)%room.players.length].id!==id){
      controls+='<form class="predict"><input aria-label="前の絵の読み予想" placeholder="前の絵は？（かな）" maxlength="16" required pattern="[ぁ-ゖァ-ヶ][ぁ-ゖァ-ヶー]{0,15}"><button>予想する</button></form>';
    }
    if(paint && f.active && active){
      if(mode===MODE.chain || mode===MODE.telepathy)controls+='<input class="reading" aria-label="絵の読み" maxlength="16" placeholder="ひらがなで入力" required>';
      controls+='<button class="submit-art primary">完成！</button>';
    }
    if(stage==="search" && active)controls+='<button class="battle-done primary">探索を終了</button>';
    if(ph.ready)controls+="提出済み";
    content=works.length?`<div class="paper-area festival-sheet">${easel}${paint && active?toolbox:""}</div>`:
      `<div class="rest-art">${esc(content||"次の絵を待っています…")}</div>`;
  }else{
    if(f.sample!==undefined)controls+=sample(f.sample);
    if(stage==="vote" && active && mode===MODE.telepathy){
      controls+='<button class="cast primary">確認完了</button>';
    }else if(stage==="vote" && active){
      const slots=voteSlots(mode,room.players.length);
      if(slots.length){
        controls+='<div class="vote-slots">'+slots.map((label,i)=>`<button data-slot="${i}" aria-pressed="${!i}">${label}：<b>絵を押して選ぶ</b></button>`).join("")+'</div><button class="cast primary" disabled>投票</button>';
      }else controls+=`<input type="hidden" class="pick" value="${1-own!}"><label>${mode===MODE.dare?"お見事度":"再現度"} <select class="funny"><option value="3">★★★</option><option value="2">★★</option><option value="1">★</option></select></label><button class="cast primary">投票</button>`;
    }else if(stage==="guess" && f.active)controls+='<input class="reading" maxlength="20" required aria-label="多数派のお題" placeholder="かなで入力"><button class="cast primary">回答</button>';
    else if(stage==="vote" && me){
      if(mode===MODE.telepathy)controls+=f.labels?.[own!]?"確認済み":"未提出 ・ 確認不要";
      else controls+="投票済み";
    }
    const best=Math.max(...(f.points??[0]));
    content='<section class="works count-'+works.length+'">'+works.map((w,i)=>{
      const author=w.authors?.[0];
      const score=result && mode!==MODE.chain?f.points?.[room.players.findIndex(p=>p.id===author)]:undefined;
      const gold=best>0 && score===best;
      const match=mode===MODE.telepathy && stage==="vote" && active && own!==undefined && f.labels?.[own] && f.labels[i] && i!==own;
      return `<article class="piece ${gold?"gold":""}">${easel}<footer>
      <b>${gold?"★ ":""}${i+1} ${author?name(author):own===i?"あなた":""} ${esc(f.labels?.[i] || (mode===MODE.telepathy?"未提出":""))} ${score!==undefined?score+"点":""}</b>
      ${match?f.labels![own!]===f.labels![i]?"自動一致":`<label><input type="checkbox" class="same-answer" value="${i}">同じ意味</label>`:""}
      ${result?'<button class="movie">再生</button><button class="png">PNG</button>':""}</footer></article>`;
    }).join("")+"</section>";
  }
  return `<div class="room workshop desk festival game-${mode} phase-${stage}"><nav>
    <strong>${PARTY_MODES[mode]}${mode===MODE.chain && paint?" "+(ph.round+1)+"/"+ph.rounds:""}</strong>
    ${result?me?.isHost?'<button class="rematch primary">待合室へ</button>':waitNext(room):'<b class="clock"></b>'}
    ${menuButton}<button class="leave-game">退出</button></nav>
    <div class="prompt" role="status">${esc(hint)}</div>
    ${controls?'<div class="festival-actions">'+controls+'</div>':""}
    ${content}
    ${mode===MODE.chain && result && works.length>4?'<div class="pages"><button>前へ</button><b></b><button>次へ</button></div>':""}
    <nav>${result && (mode===MODE.chain || mode===MODE.memory || mode===MODE.dare || mode===MODE.telepathy)?'<button class="show-replay">発表を再生</button>':""}${(result?[0,1,8,7,11]:[0,1,8]).map(i=>`<button data-cheer="${i}">${STAMPS[i]}</button>`).join("")}</nav></div>`;
}

export function bindFestival(root:HTMLElement,room:Room,send:(m:ClientMsg)=>void){
  const ph=room.phase;
  if(ph.kind!=="playing" || !ph.studio?.festival)return;
  const {festival:f,stage,works}=ph.studio;
  const turn=ph.round;
  if(stage!=="results")sfx.step();else if(!root.querySelector(".show-replay"))sfx.fanfare();
  const button=(sel:string)=>root.querySelector<HTMLButtonElement>(sel);
  root.querySelectorAll<HTMLButtonElement>("[data-dare]").forEach(b=>b.onclick=()=>{
    send({t:"festival",turn,choice:Number(b.dataset.dare)});
  });
  const word=root.querySelector<HTMLInputElement>(".reading");
  const note=(text:string)=>root.querySelector(".prompt")!.textContent=text;
  root.querySelectorAll<HTMLButtonElement>("[data-cheer]").forEach(b=>b.onclick=()=>send({t:"stamp",stamp:Number(b.dataset.cheer)}));
  const predict=root.querySelector<HTMLFormElement>(".predict");
  if(predict){
    const input=predict.querySelector("input")!,save=predict.querySelector("button")!;
    input.value=f.prediction??"";
    if(f.prediction)save.textContent="予想済み";
    input.oninput=()=>save.textContent="予想する";
    predict.onsubmit=e=>{
      e.preventDefault();
      send({t:"festival",turn,prediction:input.value,pending:true});
      save.textContent="予想済み";
    };
  }
  if(f.previous)sketch(root.querySelector<HTMLElement>(".previous")!,f.previous);
  const sheet=root.querySelector<HTMLElement>(".festival-sheet");
  if(sheet && stage==="paint"){
    const submit=button(".submit-art");
    let lines=works[0].layers[0];
    if(submit && room.settings.mode===MODE.dare){
      if(f.dare===0){
        const picker=sheet.querySelector<HTMLInputElement>("input[type=color]")!;
        picker.value=DARE_COLOR;
        picker.disabled=true;
        sheet.querySelector("option[value=sample]")?.remove();
        sheet.classList.add("pink-only");
      }else if(f.dare===1){
        const width=sheet.querySelector<HTMLInputElement>("input[type=range]")!;
        width.value=String(DARE_WIDTH);
        width.disabled=true;
        sheet.querySelector("output")!.value=width.value;
        sheet.querySelector("option[value=fill]")?.remove();
      }else if(f.dare===2){
        sheet.classList.add("one-stroke");
        sheet.querySelectorAll(".sketch-tool option:not([value=pen])").forEach(o=>o.remove());
        sheet.querySelector<HTMLButtonElement>(".rub")!.disabled=true;
      }
    }
    if(room.settings.mode===MODE.battle)sheet.querySelector("option[value=fill]")?.remove();
    sketch(sheet,works[0],submit?next=>{
      lines=next;
      if(room.settings.mode===MODE.battle){
        submit.disabled=!withinBattleLimit(lines);
        note(submit.disabled?"線が長すぎます。「戻す」で短くしてね":ph.studio!.prompt);
        if(submit.disabled)return;
      }
      send({t:"sketch",turn,lines,done:false});
    }:undefined);
    if(word && submit){
      word.onkeydown=e=>{
        if(e.key==="Enter" && !e.isComposing && !e.repeat)submit.click();
      };
      word.oninput=()=>note(ph.studio!.prompt);
    }
    if(submit)submit.onclick=()=>{
      if(room.settings.mode===MODE.dare && !lines.some(l=>!l.erase))return note("絵を描いてから完成を押そう");

      if(word){
        if(!lines.some(l=>!l.erase))return note("絵を描いてから渡そう");
        const text=word.value.normalize("NFKC").trim();
        if(!/^[ぁ-ゖァ-ヶ][ぁ-ゖァ-ヶー]{0,15}$/.test(text))return note("読みをかなで入力してね");
        send({t:"festival",turn,text,lines});
      }else send({t:"sketch",turn,lines,done:true});
    };
  }
  if(sheet && stage==="search"){
    const api=sketch(sheet,works[0]);
    const done=button(".battle-done");
    const canvas=sheet.querySelector("canvas")!;
    const taps:Tap[]=f.taps??[];
    const overlay=document.createElement("div");
    overlay.className="battle-marks";
    canvas.parentElement!.append(overlay);
    const refresh=()=>{
      overlay.replaceChildren();
      for(const tap of taps){
        const mark=document.createElement("i");
        mark.style.left=tap.x*100/W+"%";mark.style.top=tap.y*100/H+"%";
        mark.style.width=(200*HIT_CELLS/GRID_COLUMNS)+"%";
        overlay.append(mark);
      }
      if(done)done.textContent="探索を終了 "+taps.length+"/"+(room.players.length-1);
    };
    refresh();
    if(done){
      done.onclick=()=>send({t:"festival",turn,taps});
      void api.ready.then(()=>{
        canvas.onpointerdown=e=>{if(e.isPrimary && !e.button)canvas.setPointerCapture(e.pointerId)};
        canvas.onpointerup=e=>{
          if(!canvas.hasPointerCapture(e.pointerId))return;
          const r=canvas.getBoundingClientRect();
          const x=Math.round((e.clientX-r.left)*W/r.width),y=Math.round((e.clientY-r.top)*H/r.height);
          if(x<0 || y<0 || x>W || y>H)return;
          const k=taps.findIndex(p=>Math.hypot(x-p.x,y-p.y)<40);
          if(k>=0)taps.splice(k,1);else if(taps.length<room.players.length-1)taps.push({x,y});else return;
          refresh();
          send({t:"festival",turn,taps,pending:true});
        };
      });
    }
  }
  const thumb=root.querySelector<HTMLElement>(".festival-actions :is(.memory-card,.previous)");
  if(thumb){
    thumb.tabIndex=0;
    thumb.setAttribute("role","button");
    const title=f.previous?"前の絵":"お手本";
    thumb.querySelector("canvas")?.setAttribute("tabindex","-1");
    thumb.setAttribute("aria-label",title+"を拡大");
    thumb.setAttribute("aria-expanded","false");
    thumb.onclick=()=>{
      const large=thumb.classList.toggle("large");
      thumb.setAttribute("aria-expanded",String(large));
      thumb.setAttribute("aria-label",title+(large?"を閉じる":"を拡大"));
    };
    thumb.onkeydown=e=>{
      if(e.key==="Enter" || e.key===" "){e.preventDefault();thumb.click()}
    };
  }
  const cast=button(".cast");
  const slotButtons=Array.from(root.querySelectorAll<HTMLButtonElement>("[data-slot]"));
  const picks:(number|undefined)[]=slotButtons.map(()=>undefined);
  if(cast && slotButtons.length){
    const labels=voteSlots(room.settings.mode,room.players.length);
    const pieces=Array.from(root.querySelectorAll<HTMLElement>(".piece"));
    const own=ph.studio.own;
    let slot=0;
    const refresh=()=>{
      slotButtons.forEach((b,i)=>{
        const at=picks[i];
        b.setAttribute("aria-pressed",String(i===slot));
        const author=at===undefined?undefined:room.players.find(p=>p.id===works[at].authors?.[0]);
        b.querySelector("b")!.textContent=at===undefined?"絵を押して選ぶ":(at+1)+"番"+(author?" "+author.name:"");
      });
      pieces.forEach((el,i)=>{
        el.querySelector(".vote-marks")?.remove();
        const mine=labels.filter((_,k)=>picks[k]===i);
        el.classList.toggle("chosen",!!mine.length);
        if(!mine.length)return;
        const marks=document.createElement("div");
        marks.className="vote-marks";
        for(const text of mine){
          const mark=document.createElement("b");
          mark.textContent="✓ "+text;
          marks.append(mark);
        }
        el.querySelector(".easel")!.append(marks);
      });
      cast.disabled=picks.includes(undefined);
    };
    const choose=(i:number)=>{
      if(i===own)return note("自分の作品は選べません");
      note(ph.studio!.prompt);
      picks[slot]=i;
      // まだ選んでいない欄があれば、続けて押せるようにそこへ移る
      const rest=picks.indexOf(undefined);
      if(rest>=0)slot=rest;
      sfx.click();
      refresh();
    };
    slotButtons.forEach((b,i)=>b.onclick=()=>{slot=i;refresh()});
    pieces.forEach((el,i)=>{
      el.classList.add(i===own?"own":"votable");
      let from:[number,number]|undefined;
      el.addEventListener("pointerdown",e=>{from=[e.clientX,e.clientY]},true);
      el.addEventListener("click",e=>{
        // 拡大ボタンと、拡大した絵の移動(スペースキーを押しながらのドラッグも)では選ばない
        const dragged=from && Math.hypot(e.clientX-from[0],e.clientY-from[1])>8;
        if(dragged || (e.target as Element).closest("button") || el.querySelector(".sheet.moving"))return;
        choose(i);
      });
      const canvas=el.querySelector("canvas")!;
      canvas.setAttribute("aria-label",(i+1)+"番の作品"+(i===own?"（自分）":"を選ぶ"));
      canvas.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();choose(i)}});
    });
    refresh();
  }
  if(cast)cast.onclick=()=>{
    if(room.settings.mode===MODE.telepathy){
      const matches=Array.from(root.querySelectorAll<HTMLInputElement>(".same-answer:checked"),b=>Number(b.value));
      send({t:"festival",turn,matches});
      return;
    }
    if(word && !word.reportValidity())return;
    if(slotButtons.length){
      send({t:"festival",turn,choice:picks[0],funny:picks[1]});
      return;
    }
    const val=(s:string)=>root.querySelector<HTMLSelectElement>(s)?.value;
    send({t:"festival",turn,text:word?.value,choice:Number(val(".pick")),funny:val(".funny")?Number(val(".funny")):undefined});
  };
  root.querySelectorAll<HTMLElement>(".piece").forEach((el,i)=>{
    const api=sketch(el,works[i]);
    const play=el.querySelector<HTMLButtonElement>(".movie"),save=el.querySelector<HTMLButtonElement>(".png");
    if(play)play.onclick=api.replay;
    if(save)save.onclick=api.download;
  });
  const pages=root.querySelector(".pages");
  if(pages){
    const [back,next]=pages.querySelectorAll("button");
    const pieces=root.querySelectorAll(".piece");
    const total=Math.ceil(works.length/4);
    function page(n:number){
      pieces.forEach((piece,i)=>piece.classList.toggle("off-page",Math.floor(i/4)!==n));
      pages!.querySelector("b")!.textContent=(n+1)+" / "+total;
      back.disabled=n===0;
      next.disabled=n===total-1;
      back.onclick=()=>page(n-1);
      next.onclick=()=>page(n+1);
    }
    page(0);
  }
  showtime(root,room);
}
