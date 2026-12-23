import {expect,it} from "vitest";
import {nearMiss} from "../../client/src/nearMiss";
import type {RoundAnswer} from "../../shared/src/protocol";
function sample():RoundAnswer{
  const find={playerId:"a",tap:{x:145,y:100},hit:false,delta:-15};
  return {round:0,drawerId:"c",cycles:[],foundRegions:[],deltas:[],
    strokes:[{cycle:0,stroke:{brush:"pen",size:0,color:"#000000",points:[100,100,101,100]}}],
    judges:[{round:0,cycle:0,drawerGain:0,cyclePoints:0,forfeitedCycles:[],finds:[find,
      {...find,playerId:"b",tap:{x:140,y:100}}]}]};
}
it("もっとも近い外れを選び、重複や発見済みの加筆を除外する",()=>{
  const a=sample();
  expect(nearMiss(a)?.playerId).toBe("b");
  a.judges[0].finds[1].alreadyFound=true;
  expect(nearMiss(a)?.playerId).toBe("a");
  a.judges.unshift({...a.judges[0],finds:[{playerId:"b",tap:{x:100,y:100},hit:true,delta:30}]});
  a.judges[1].cycle=1;
  expect(nearMiss(a)).toBeUndefined();
});
it("未来の加筆を惜しい指摘として扱わない",()=>{
  const a=sample();
  a.strokes[0].cycle=1;
  expect(nearMiss(a)).toBeUndefined();
});
