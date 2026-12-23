import {expect,it} from "vitest";
import {moment,podium,award} from "../../shared/src/moments";
import type {JudgeResult} from "../../shared/src/protocol";

const players=["a","b","c"].map(id=>({id,name:id}));
const tap=(playerId:string,x:number,hit=false)=>({playerId,hit,tap:{x,y:50},delta:0});
function describeMoment(...finds:JudgeResult["finds"]){
  return moment({round:0,cycle:0,cyclePoints:5,drawerGain:5,forfeitedCycles:[],finds},players,"a");
}
it("全員の誤指摘が重なった場合だけ場所に言及する",()=>{
  expect(describeMoment(tap("b",1),tap("c",25))).toContain("みんなで間違えた");
  expect(describeMoment(tap("b",1),tap("c",28))).toContain("すり抜けた");
});
it("見送りや重複を失敗として実況しない",()=>{
  expect(describeMoment(tap("b",2),{...tap("c",2),tap:null})).toBe("");
  expect(describeMoment(tap("b",2),{...tap("c",2),alreadyFound:true})).toBe("");
});
it("複数箇所を見つけても発見者は1人",()=>{
  expect(describeMoment(tap("b",2,true),tap("b",100,true),tap("c",200))).toBe("b だけが発見！");
  expect(describeMoment(tap("b",2,true),tap("c",100,true))).toContain("全員が見破った");
});
it("同じ場所への誤指摘を表彰し、1人の発見は見送りと区別する",()=>{
  const judge={round:0,cycle:0,cyclePoints:5,drawerGain:5,forfeitedCycles:[],finds:[tap("b",1),tap("c",2)]};
  expect(award(judge,players,"a")?.title).toBe("息ぴったり賞");
  expect(award({...judge,finds:[tap("b",1,true)]},players,"a")?.title).toBe("ピンポイント賞");
});
it("名鑑12件を超えても上位を残し、同じ賞は新しい順にする",()=>{
  const best:{rank:number;id:number}[]=[];
  for(let id=0;id<20;id++)podium(best,{rank:id===0?7:1,id});
  expect(best.map(s=>s.id)).toEqual([0,19,18]);
});
