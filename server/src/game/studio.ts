import type { Sketch, SketchLine, Studio } from "../../../shared/src/protocol";
import { ART_WIDTH, ART_HEIGHT } from "../../../shared/src/art";

const scenes = ["ここで突然","明日の朝","100年後、ここで","夜中の3時に","夏休みの最終日に","誰も見ていない間に","お祭りの日に","遠い未来から"];
const events = ["伝説のヒーローが登場！どんな姿？","大事件発生！その原因は？","魔法が暴発！何が変わった？","とんでもない新商品が発売！","おかしな生き物が乱入！","空から意外なものが降ってきた！","宇宙人が残した忘れ物とは？","秘密の入り口が出現！","夢の乗り物がお目見え！","あの食べ物が巨大化！","世界一変な看板が立った！","こっそり見ているのは誰？"];
const tasks = ["小さな王様","空飛ぶおやつ","こっそり隠れた猫","踊る野菜","ふしぎな足あと","黄金の卵","眠そうな太陽","しゃべる道具","逆さまの家","笑う雲","魔法の帽子","おしゃれな幽霊"];

export function validLines(lines: SketchLine[]) {
  if (!Array.isArray(lines) || lines.length>300) return false;
  let size = 0, fills = 0;
  return lines.every(s=>s && typeof s.color==="string" && /^#[0-9a-f]{6}$/i.test(s.color)
    && Number.isInteger(s.width) && s.width>=1 && s.width<=80 && typeof s.erase==="boolean"
    && Array.isArray(s.points) && s.points.length>=2 && !(s.points.length%2)
    && (s.fill === undefined || (s.fill === true && !s.erase && s.points.length===2 && ++fills<=8))
    && (size+=s.points.length)<=24000
    && s.points.every((v,i)=>Number.isInteger(v) && v>=0 && v<=(i%2?ART_HEIGHT:ART_WIDTH)));
}

export class Workshop {
  stage: Studio["stage"]="paint";
  turn=0;
  ready=new Set<string>();
  votes=new Map<string,number>();
  works: Sketch[];
  private prompt:string;
  private secrets:string[]=[];
  constructor(readonly relay:boolean, readonly ids:string[], pick:()=>string, rng:()=>number, custom="") {
    const index=(n:number)=>Math.floor(rng()*n);
    this.prompt=custom || scenes[index(scenes.length)]+events[index(events.length)];
    const first=pick();
    const pool=[...tasks];
    this.works=ids.map((_,i)=>{
      this.secrets.push(pool.splice(index(pool.length),1)[0]);
      return {art:relay && i ? pick():first, layers:[],authors:[]};
    });
    if(!relay) {
      for(let i=ids.length-1;i>0;i--) {
        const j=index(i+1);
        [ids[i],ids[j]]=[ids[j],ids[i]];
      }
    }
    this.assign();
  }

  private current(i:number) {
    return this.works[(i+this.turn)%this.ids.length];
  }

  private assign() {
    this.ready.clear();
    this.ids.forEach((id,i)=>{
      const work=this.current(i);
      work.layers.push([]);
      work.authors!.push(id);
    });
  }

  update(id:string,turn:number,lines:SketchLine[],done:boolean) {
    const i=this.ids.indexOf(id);
    if (i<0 || this.stage!=="paint" || this.turn!==turn || this.ready.has(id) || !validLines(lines)) return false;
    this.current(i).layers[turn]=lines.map(({color,width,erase,points,fill})=>({color,width,erase,points,fill}));
    if(done===true) this.ready.add(id);
    return true;
  }

  vote(id:string,index:number) {
    if(this.stage!=="vote" || !this.ids.includes(id) || !Number.isInteger(index)
      || !this.works[index] || this.ids[index]===id || this.votes.has(id)) return false;
    this.votes.set(id,index);
    return true;
  }

  advance() {
    if(this.stage==="paint") {
      if(this.relay && ++this.turn<this.ids.length) return this.assign();
      this.turn=0;
      this.stage="show";
    } else if(this.stage==="show") {
      if(++this.turn<this.ids.length) return;
      this.turn=0;
      this.stage=this.relay?"results":"vote";
    } else this.stage="results";
  }

  // 作者と得票は結果発表まで送らない。観戦者には制作中の絵を送らない。
  view(id:string):Studio {
    const i=this.ids.indexOf(id);
    const stage=this.stage;
    const prompt=this.relay ? (stage==="paint" && i>=0 ? "秘密のお題 ・ "+this.secrets[i] : "リレーお絵描き") : this.prompt;
    if(stage==="results") return {stage,prompt,tasks:this.relay?this.secrets:undefined,
      works:this.works.map((w,j)=>({...w,votes:[...this.votes.values()].filter(v=>v===j).length}))};
    const selected=stage==="paint" ? (i<0?[]:[this.current(i)]) : stage==="show"?[this.works[this.turn]]:this.works;
    return {stage,prompt,works:selected.map(({art,layers})=>({art,layers})),
      ...(stage==="vote"?{own:i,voted:this.votes.get(id)}:{})};
  }
}
