import type {ServerMsg} from "../../shared/src/protocol";
import {portrait} from "./portrait";
import {panel} from "./panel";

type Room=Extract<ServerMsg,{t:"room"}>;
const colors=["#ffcf64","#86d9c3","#ffb7ad","#b7ceff"];

async function avatarImage(player:Room["players"][number]){
  const svg=portrait(player.avatar,"happy").replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" ');
  const img=new Image();
  img.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg);
  await img.decode();
  return img;
}

export function souvenir(room:Room,board:HTMLDialogElement){
  const players=room.players;
  const stats=players.map(p=>room.party?.night?.[p.id]);
  const photos=Array.from(document.querySelectorAll<HTMLCanvasElement>(".phase-results .piece canvas, .workshop .piece canvas")).slice(0,3);
  const date=new Date().toLocaleDateString("ja-JP");
  const popup=panel("souvenir","今夜の思い出",`<canvas width="1440" height="${photos.length?1060:790}" aria-label="記念画像のプレビュー"></canvas>
    <label><input type="checkbox">名前を入れる</label> <button class="primary save-night" disabled>準備中…</button>`);
  const dismiss=()=>popup.close();
  board.addEventListener("close",dismiss,{once:true});
  popup.onclose=()=>board.removeEventListener("close",dismiss);
  const canvas=popup.querySelector("canvas")!,ctx=canvas.getContext("2d")!;
  const names=popup.querySelector("input")!,save=popup.querySelector<HTMLButtonElement>(".save-night")!;
  let revision=0;
  function card(x:number,y:number,w:number,h:number,r:number,color:string){
    ctx.fillStyle=color;
    ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();
  }
  function text(label:string,x:number,y:number,size:number,width:number,color="#452744"){
    ctx.textAlign="center";
    ctx.fillStyle=color;
    ctx.font="900 "+size+"px sans-serif";
    ctx.fillText(label,x,y,width);
  }
  function draw(avatars:HTMLImageElement[]){
    const token=++revision;
    save.disabled=true;
    card(0,0,1440,canvas.height,0,"#392643");
    card(20,20,1400,canvas.height-40,36,"#fff3d4");
    for(let i=0;i<38;i++){
      const x=(i*97)%1340+50;
      if(x<370||x>1070)card(x,60+(i*43)%135,18,28,7,colors[i%4]);
    }
    text("お絵描きインポスター",720,77,29,1000,"#9f5031");
    text("今夜の思い出",720,159,78,950);
    text(date+"   /   "+players.length+"人のパーティー",720,214,32,1000);
    const slot=Math.min(430,1340/players.length);
    players.forEach((p,i)=>{
      const x=720+(i-(players.length-1)/2)*slot,s=stats[i];
      card(x-slot/2+10,256,slot-20,454,32,"#54344b");
      card(x-slot/2+10,247,slot-20,454,32,colors[i%4]);
      card(x-slot/2+24,476,slot-48,210,23,"#fffdf6");
      ctx.drawImage(avatars[i],x-115,246,230,230);
      text(names.checked?p.name:"プレイヤー "+(i+1),x,530,37,slot-68);
      text((s?.games??0)+"戦　首位 "+(s?.wins??0)+"回",x,587,32,slot-68,"#13665b");
      text("発見 "+(s?.hits??0)+"　完封 "+(s?.escapes??0),x,642,29,slot-68);
    });
    photos.forEach((photo,i)=>{
      const x=720+(i-(photos.length-1)/2)*436;
      card(x-193,733,386,258,14,"#fff");
      ctx.drawImage(photo,x-180,742,360,240);
    });
    try{
      canvas.toBlob(blob=>{
        if(token!==revision || !popup.open)return;
        if(!blob){save.textContent="作成できませんでした";return}
        save.disabled=false;save.textContent="PNGで保存";
        save.onclick=()=>{
          const link=document.createElement("a");
          link.download="oekaki-party-"+date.replaceAll("/","-")+".png";
          link.href=URL.createObjectURL(blob);link.click();
          setTimeout(()=>URL.revokeObjectURL(link.href),30000);
        };
      },"image/png");
    }catch{
      if(photos.length){photos.length=0;canvas.height=790;draw(avatars)}
      else save.textContent="作成できませんでした";
    }
  }
  Promise.all(players.map(avatarImage)).then(avatars=>{
    names.onchange=()=>draw(avatars);
    draw(avatars);
  }).catch(()=>{save.textContent="画像の作成に失敗しました"});
}
