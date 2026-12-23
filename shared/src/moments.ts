import type {JudgeResult} from "./protocol";
import {ART_WIDTH, GRID_COLUMNS, HIT_CELLS} from "./art";

// 「同じ場所」は指摘の中心がもう一方の円内にある場合。見送りや発見済みの再指摘は除く。
export function award(j:JudgeResult, players:readonly {id:string; name:string}[], drawer:string){
  const seekers=players.filter(p=>p.id!==drawer);
  if(!seekers.length)return undefined;
  const attempts=j.finds.filter(f=>f.tap && !f.alreadyFound);
  const hits=attempts.filter(f=>f.hit);
  const winners=new Set(hits.map(f=>f.playerId));
  const everyone=seekers.every(p=>attempts.some(f=>f.playerId===p.id));
  if(seekers.length>1 && everyone){
    const radius=ART_WIDTH*HIT_CELLS/GRID_COLUMNS;
    const together=attempts.some(a=>!a.hit && seekers.every(p=>attempts.some(b=>
      !b.hit && b.playerId===p.id && Math.hypot(a.tap!.x-b.tap!.x,a.tap!.y-b.tap!.y)<=radius)));
    if(together)return {title:"息ぴったり賞",rank:7,caption:"そこ、みんなで間違えた！"};
    if(winners.size===1 && seekers.some(p=>winners.has(p.id)))return {title:"ひとり名探偵賞",rank:6,caption:seekers.find(p=>winners.has(p.id))!.name+" だけが発見！"};
    if(winners.size===seekers.length)return {title:"全員名探偵賞",rank:4,caption:"全員が見破った！"};
  }
  if(hits.length>=2 && hits.length===attempts.length)return {title:"百発百中賞",rank:5,caption:"指摘が全部当たり！"};
  if(everyone && !hits.length && j.cyclePoints>0)return {title:"かくれんぼ名人賞",rank:3,caption:seekers.length===1?"うまく隠しきった！":"全員の目をすり抜けた！"};
  if(j.forfeitedCycles.some(c=>c<j.cycle))return {title:"時をかける探偵賞",rank:2,caption:"前の加筆まで見つかった！"};
  if(hits.length===1)return {title:"ピンポイント賞",rank:1,caption:(seekers.find(p=>p.id===hits[0].playerId)?.name??"探偵")+" が発見！"};
  return undefined;
}

export function moment(...args:Parameters<typeof award>){
  return award(...args)?.caption??"";
}

/** 同じ賞なら新しい場面を優先。直近の名鑑から消えても上位3件は残す。 */
export function podium<T extends {rank:number}>(best:T[],scene:T){
  best.unshift(scene);
  best.sort((a,b)=>b.rank-a.rank);
  best.length=Math.min(best.length,3);
}
