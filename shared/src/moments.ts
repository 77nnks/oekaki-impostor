import type {JudgeResult} from "./protocol";
import {ART_WIDTH, GRID_COLUMNS, HIT_CELLS} from "./art";

// 「同じ場所」は指摘の中心がもう一方の円内にある場合。見送りや発見済みの再指摘は除く。
export function moment(j:JudgeResult, players:readonly {id:string; name:string}[], drawer:string){
  const seekers=players.filter(p=>p.id!==drawer);
  if(!seekers.length)return "";
  const attempts=j.finds.filter(f=>f.tap && !f.alreadyFound);
  const hits=attempts.filter(f=>f.hit);
  const winners=new Set(hits.map(f=>f.playerId));
  const everyone=seekers.every(p=>attempts.some(f=>f.playerId===p.id));
  if(seekers.length>1 && everyone){
    const radius=ART_WIDTH*HIT_CELLS/GRID_COLUMNS;
    const together=attempts.some(a=>!a.hit && seekers.every(p=>attempts.some(b=>
      !b.hit && b.playerId===p.id && Math.hypot(a.tap!.x-b.tap!.x,a.tap!.y-b.tap!.y)<=radius)));
    if(together)return "そこ、みんなで間違えた！";
    if(winners.size===1)return seekers.find(p=>winners.has(p.id))!.name+" だけが発見！";
    if(winners.size===seekers.length)return "全員が見破った！";
  }
  if(hits.length>=2 && hits.length===attempts.length)return "指摘が全部当たり！";
  if(everyone && !hits.length && j.cyclePoints>0)return seekers.length===1?"うまく隠しきった！":"全員の目をすり抜けた！";
  if(j.forfeitedCycles.some(c=>c<j.cycle))return "前の加筆まで見つかった！";
  return "";
}
