import { MEDALS } from "../../../shared/src/protocol";
import type { Sketch, SketchLine, Studio } from "../../../shared/src/protocol";
import { ART_WIDTH, ART_HEIGHT } from "../../../shared/src/art";
import { MODE } from "../../../shared/src/modes";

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

const hotPot=[
  ["動物園の大脱走","逃げ出す動物","あせる飼育員","逃走用の乗り物","びっくりしたお客さん"],
  ["宇宙人の遠足","宇宙人","宇宙船","宇宙のおやつ","案内する地球人"],
  ["おばけのお祭り","踊るおばけ","屋台","逃げる人","不思議な花火"],
  ["勇者の休日","勇者","魔王","魔法の道具","勇者のペット"],
  ["空飛ぶレストラン","料理人","看板メニュー","空飛ぶお客さん","巨大な食器"],
];
const characters=["最強の勇者","未来の校長先生","海底のアイドル","魔界の王様","宇宙の警備員","夢のペット","森の守り神"];
const parts=[["顔と上半身","下半身と足"],["頭と顔","胴体と腕","足と靴"],["頭と顔","胸と腕","腰と装備","足と靴"]];
const requests=[
  ["かわいい猫","寝坊したパンダ","勇敢なペンギン","おしゃれな魚","真面目な宇宙人","気の弱い恐竜"],
  ["筋肉ムキムキに","立派なヒゲを","目をもう一つ","耳を巨大に","しっぽを3本"],
  ["スーツ姿に","魔法使いに","王様に","忍者に","ロックスターに"],
  ["空を飛ばせて","世界を救って","月で踊って","大好物を食べて","おばけから逃げて"],
];

export class Workshop {
  stage: Studio["stage"]="paint";
  turn=0;
  ready=new Set<string>();
  votes=new Map<string,number>();
  works: Sketch[];
  private prompt:string;
  private secrets:string[]=[];
  private quizzes:{choices:string[]; answer:number; guess?:number; medal?:number}[]=[];
  private orders:string[]=[];
  orderCount=0;
  get combined(){return this.mode===MODE.yaminabe || this.mode===MODE.montage}
  get waitingForOrder(){return this.orderCount<this.orders.length}
  get duo(){return !this.combined && !this.relay && this.ids.length===2}
  score(i:number){
    if(!this.duo)return [...this.votes.values()].filter(v=>v===i).length;
    const q=this.quizzes[1-i];
    return Number(q.guess===q.answer);
  }
  get completed(){
    return this.works.every(w=>w.layers.length===(this.combined?1:this.ids.length) &&
      w.layers.every(lines=>lines.some(line=>!line.erase)));
  }
  constructor(readonly relay:boolean, readonly ids:string[], pick:()=>string, rng:()=>number, custom="",readonly mode:number=MODE.oogiri) {
    const index=(n:number)=>Math.floor(rng()*n);
    this.prompt=custom || scenes[index(scenes.length)]+events[index(events.length)];
    const first=this.mode===MODE.montage?"":pick();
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
    if(this.mode===MODE.yaminabe){
      const [title,...roles]=hotPot[index(hotPot.length)];
      this.prompt=title;
      this.secrets=roles.slice(0,ids.length);
    }else if(this.mode===MODE.montage){
      this.prompt=characters[index(characters.length)];
      this.secrets=parts[ids.length-2];
    }else if(this.mode===MODE.orders){
      this.orders=requests.map(group=>group[index(group.length)]);
      this.orderCount=1;
    }
    if(this.duo){
      // 選択肢はプレイヤーごとに独立させ、自分のお題から正解を絞れないようにする。
      this.quizzes=ids.map(()=>{
        const pool=["王冠","ハート","傘","メガネ","おばけ","星","リボン","魚","月","花","帽子","りんご"];
        const choices=Array.from({length:3},()=>pool.splice(index(pool.length),1)[0]);
        return {choices,answer:index(3)};
      });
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
    if(this.combined && lines.some(l=>l.fill))return false;
    if(this.waitingForOrder)done=false;
    this.current(i).layers[turn]=lines.map(({color,width,erase,points,fill})=>({color,width,erase,points,fill}));
    if(done===true) this.ready.add(id);
    return true;
  }

  vote(id:string,index:number,guess?:number,medal?:number) {
    if(this.stage!=="vote" || !this.ids.includes(id) || !Number.isInteger(index)
      || !this.works[index] || this.ids[index]===id || this.votes.has(id)) return false;
    if(this.duo){
      if(guess===undefined || medal===undefined || !Number.isInteger(guess) || guess<0 || guess>=3 ||
        !Number.isInteger(medal) || medal<0 || medal>=MEDALS.length)return false;
      Object.assign(this.quizzes[index],{guess,medal});
    }
    this.votes.set(id,index);
    return true;
  }

  advance() {
    if(this.stage==="paint") {
      if(this.waitingForOrder){this.orderCount++;return}
      if(this.relay && ++this.turn<this.ids.length) return this.assign();
      this.turn=0;
      this.stage="show";
    } else if(this.stage==="show") {
      if(this.combined){this.stage="results";return}
      if(++this.turn<this.ids.length) return;
      this.turn=0;
      this.stage=this.relay?"results":"vote";
    } else this.stage="results";
  }

  private combine():Sketch{
    const n=this.ids.length;
    // 各自の用紙を縦横同倍率で縮小し、中央に上から順に接続する。
    const layers=this.works.map((w,i)=>this.mode===MODE.yaminabe?w.layers[0]:w.layers[0].map(line=>({
      ...line,width:Math.max(1,Math.round(line.width/n)),
      points:line.points.map((v,j)=>Math.round(j%2?(i*ART_HEIGHT+v)/n:ART_WIDTH/2+(v-ART_WIDTH/2)/n))
    })));
    return {art:this.works[0].art,layers,authors:this.ids};
  }

  // 作者と得票は結果発表まで送らない。観戦者には制作中の絵を送らない。
  view(id:string):Studio {
    const i=this.ids.indexOf(id);
    const stage=this.stage;
    let prompt=this.relay ? (stage==="paint" && i>=0 ? "秘密のお題 ・ "+this.secrets[i] : "リレーお絵描き") : this.prompt;
    if(this.combined){
      if(stage!=="paint")return {stage,prompt,tasks:this.secrets,works:[this.combine()]};
      if(i<0)return {stage,prompt,works:[]};
      return {stage,prompt:prompt+" ・ 担当「"+this.secrets[i]+"」",segment:this.mode===MODE.montage?i:undefined,
        works:[{art:this.works[i].art,layers:this.works[i].layers}]};
    }
    if(this.mode===MODE.orders)prompt=this.orders.slice(0,this.orderCount).join(" → ");
    if(this.duo){
      if(stage==="paint" && i>=0){
        const q=this.quizzes[i];
        prompt+=" ・ 秘密の絵「"+q.choices[q.answer]+"」も描こう";
      }
      if(stage==="vote" && i>=0)return {stage,prompt:"相手が描いた秘密の絵は？",own:i,voted:this.votes.get(id),
        choices:this.quizzes[1-i].choices,works:this.works.map(({art,layers})=>({art,layers}))};
      if(stage==="results")return {stage,prompt:"秘密の絵 ・ 当てた人が正解",works:this.works,
        reviews:this.quizzes.map(q=>({task:q.choices[q.answer],guess:q.guess===undefined?undefined:q.choices[q.guess],medal:q.medal}))};
    }
    if(stage==="results") return {stage,prompt,tasks:this.relay?this.secrets:undefined,
      works:this.works.map((w,j)=>({...w,votes:[...this.votes.values()].filter(v=>v===j).length}))};
    const selected=stage==="paint" ? (i<0?[]:[this.current(i)]) : stage==="show"?[this.works[this.turn]]:this.works;
    return {stage,prompt,orderCount:this.mode===MODE.orders?this.orderCount:undefined,works:selected.map(({art,layers})=>({art,layers})),
      ...(stage==="vote"?{own:i,voted:this.votes.get(id)}:{})};
  }
}
