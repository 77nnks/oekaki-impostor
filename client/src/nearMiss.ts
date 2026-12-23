import {HIT_CELLS} from "../../shared/src/art";
import type {RoundAnswer} from "../../shared/src/protocol";
import {CELL,GRID_W,GRID_H,hitCycle,newGrid,paintStroke} from "../../server/src/game/paint";
import {regions} from "../../server/src/game/scoring";

export const radius=HIT_CELLS*CELL;
type Miss={cycle:number;playerId:string;tap:{x:number;y:number};x:number;y:number;gap:number};

// 公開ごとにその時点の線だけで判定面を復元。判定円からさらに半径1個分以内を対象にする。
export function nearMiss(answer:RoundAnswer){
  const grid=newGrid(),ids=new Int32Array(grid.length).fill(-1),found=new Set<number>();
  let best:Miss|undefined;
  for(const {cycle,finds} of answer.judges){
    for(const line of answer.strokes)if(line.cycle===cycle)paintStroke(grid,line.stroke,cycle);
    regions(grid,cycle).ids.forEach((v,i)=>{if(v>=0)ids[i]=v});
    const hits:number[]=[];
    for(const {playerId,tap,hit,alreadyFound} of finds){
      if(!tap || alreadyFound)continue;
      if(hit){
        const id=hitCycle(ids,tap.x,tap.y,HIT_CELLS,found);
        if(id!==null)hits.push(id);
        continue;
      }
      const col=Math.floor(tap.x/CELL),row=Math.floor(tap.y/CELL),range=2*HIT_CELLS+1;
      for(let r=Math.max(0,row-range);r<=Math.min(GRID_H-1,row+range);r++){
        for(let c=Math.max(0,col-range);c<=Math.min(GRID_W-1,col+range);c++){
          const id=ids[r*GRID_W+c];
          if(id<0 || found.has(id))continue;
          const x=Math.max(c*CELL,Math.min(tap.x,(c+1)*CELL));
          const y=Math.max(r*CELL,Math.min(tap.y,(r+1)*CELL));
          const gap=Math.hypot(x-tap.x,y-tap.y)-radius;
          if(gap>0 && gap<(best?.gap??radius))best={cycle,playerId,tap,x,y,gap};
        }
      }
    }
    hits.forEach(id=>found.add(id));
  }
  return best;
}
