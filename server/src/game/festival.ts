import {ART_WIDTH as W, ART_HEIGHT as H,HIT_CELLS} from "../../../shared/src/art";
import {DARES,DARE_COLOR,DARE_WIDTH,withinBattleLimit} from "../../../shared/src/protocol";
import type {ClientMsg,Sketch,SketchLine,Studio,Tap} from "../../../shared/src/protocol";
import {hitCycle,newGrid,paintStroke} from "./paint";
import {validLines} from "./studio";
import { MODE } from "../../../shared/src/modes";

export const MEMORY_COUNT=18;
const dareTopics=["寝坊した忍者","空飛ぶ寿司","泣き虫の怪獣","月でおもちつき","おしゃれなカッパ","踊るエビ","筋肉ムキムキの雪だるま","お風呂に入るサメ","魔法使いの休日","サーフィンする猫","走る冷蔵庫","宇宙人の入学式","逆立ちするパンダ","遊園地の幽霊","王様になった犬","火を吹く赤ちゃんドラゴン"];
const topics=["コンビニ","遠足のおやつ","夏祭り","冬の食べ物","動物園の人気者","赤い果物","朝ごはん","お弁当のおかず","海の生き物","遊園地","お寿司のネタ","学校の給食","雨の日","お正月","空を飛ぶもの","お化け屋敷","お誕生日","キャンプ","北海道","丸いもの","クリスマス","速い動物","お風呂","宇宙",
  "パン屋の人気者","おにぎりの具","ラーメンの具","ケーキの上にあるもの","緑の野菜","黄色い果物",
  "水族館の人気者","長い動物","耳の大きな動物","白い動物","昆虫","昔話の主人公",
  "運動会の種目","公園の遊具","文房具","音楽室の楽器","台所の道具","掃除道具",
  "魔法使いの持ち物","海賊の宝物","探偵の持ち物","忍者の道具","無人島に持っていくもの","旅のおみやげ"
];
const pairs=[
  ["ペンギン","ニワトリ"],["ライオン","トラ"],["イカ","タコ"],["ケーキ","プリン"],
  ["カレー","シチュー"],["ウサギ","ネズミ"],["サッカー","ラグビー"],["エビ","カニ"],
  ["バス","デンシャ"],["サメ","イルカ"],["オバケ","ゾンビ"],["リンゴ","トマト"],
  ["タイヤキ","サカナ"],["ピアノ","オルガン"],["ユキダルマ","ダルマ"],["キツネ","タヌキ"],
  ["ドーナツ","ベーグル"],["パフェ","ソフトクリーム"],["タコヤキ","ダンゴ"],["オニギリ","スシ"],
  ["ラーメン","ウドン"],["メロン","スイカ"],["モモ","ナシ"],["キュウリ","ナス"],
  ["パンダ","シロクマ"],["ワニ","トカゲ"],["チョウ","ガ"],["カエル","カメ"],
  ["ゾウ","マンモス"],["フクロウ","ワシ"],["クラゲ","キノコ"],["ヒツジ","ヤギ"],
  ["ホウキ","モップ"],["エンピツ","クレヨン"],["ギター","バイオリン"],["タイコ","タンバリン"],
  ["ヘリコプター","ヒコウキ"],["ヨット","ボート"],["ジテンシャ","バイク"],["テント","イグルー"]
];
// 各部屋で種目ごとに独立して一巡させる。山を作り直すときも前回と同じ絵を避ける。
export class FestivalDecks {
  private decks=new Map<number,{remaining:number[];last:number}>();
  draw(mode:number,rng:()=>number){
    const size=mode===MODE.wolf?pairs.length:mode===MODE.memory?MEMORY_COUNT:mode===MODE.telepathy?topics.length:mode===MODE.dare?dareTopics.length:0;
    if(!size)return undefined;
    const deck=this.decks.get(mode)??{remaining:[],last:-1};
    if(!deck.remaining.length)deck.remaining=Array.from({length:size},(_,i)=>i);
    const choices=deck.remaining.filter(i=>i!==deck.last);
    deck.last=choices[Math.floor(rng()*choices.length)];
    deck.remaining.splice(deck.remaining.indexOf(deck.last),1);
    this.decks.set(mode,deck);
    return deck.last;
  }
}

const kana=(s:string)=>s.normalize("NFKC").trim().replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96));
function ending(s:string){
  const c=s.replace(/ー+$/,"").at(-1)??"";
  if(!c)return "";
  return "あいうえおやゆよつ"["ぁぃぅぇぉゃゅょっ".indexOf(c)]??c;
}
const clean=(lines:SketchLine[])=>lines.map(({points,width,color,fill,erase})=>({points,width,color,fill,erase}));
const blank=(art=""):Sketch=>({art,layers:[[]]});
type Action=Extract<ClientMsg,{t:"festival"}>;

export class Festival {
  stage:Studio["stage"];
  turn=0;
  ready=new Set<string>();
  private works:Sketch[];
  private predictions=new Map<number,Map<string,string>>();
  private words:string[]=[];
  private wolf:number;
  private pair:string[];
  private sample:number;
  private topic="";
  private dares:number[]=[];
  private agreements=new Map<number,number[]>();
  private guesses=new Map<number,number>();
  private laughs=new Map<number,number>();
  private taps=new Map<number,Tap[]>();
  private answer="";
  private linkCount=0;
  private labels:string[]=[];
  private message="";
  scores:number[];
  constructor(readonly mode:number,readonly ids:string[],rng:()=>number,art:string,length=4,card?:number){
    const pick=(n:number)=>Math.floor(rng()*n);
    this.stage=mode===MODE.memory || mode===MODE.dare?"study":"paint";
    this.wolf=pick(ids.length);
    this.pair=[...pairs[mode===MODE.wolf && card!==undefined?card:pick(pairs.length)]];
    if(pick(2))this.pair.reverse();
    if(mode===MODE.dare){
      this.topic=dareTopics[card??pick(dareTopics.length)];
      this.dares=ids.map(()=>pick(DARES.length));
    }
    if(mode===MODE.telepathy)this.topic=topics[card??pick(topics.length)]+"といえば？";
    this.sample=mode===MODE.memory?(card??pick(MEMORY_COUNT)):0;
    this.scores=ids.map(()=>0);
    this.works=Array.from({length:mode===MODE.chain?length:ids.length},()=>blank(mode===MODE.battle?art:""));
  }
  get complete(){
    return this.waiting.every(id=>this.ready.has(id));
  }
  /** この段階を進めるのに提出が要る人 */
  get waiting(){
    if(this.stage==="guess")return [this.ids[this.wolf]];
    if(this.mode===MODE.chain)return [this.ids[this.turn%this.ids.length]];
    return this.ids;
  }
  duration(draw:number,reveal:number){
    switch(this.stage){
      case "study":return this.mode===MODE.dare?15000:10000;
      case "paint":return draw;
      case "search":return reveal;
      case "vote":return this.mode===MODE.wolf?45000:25000;
      case "guess":return 18000;
      default:return 0;
    }
  }
  update(id:string,turn:number,lines:SketchLine[],done:boolean){
    const i=this.ids.indexOf(id);
    if(i<0 || this.stage!=="paint" || this.ready.has(id) || turn!==this.turn || !validLines(lines))return false;
    if(this.mode===MODE.chain && i!==turn%this.ids.length)return false;
    if(this.mode===MODE.dare){
      const dare=this.dares[i];
      if(dare===0 && lines.some(l=>l.color!==DARE_COLOR))return false;
      if(dare===1 && lines.some(l=>l.width!==DARE_WIDTH || l.fill))return false;
      if(dare===2 && (lines.length>1 || lines.some(l=>l.fill || l.erase)))return false;
      if(done && !lines.some(l=>!l.erase))return false;
    }
    if(this.mode===MODE.battle && !withinBattleLimit(lines))return false;
    this.works[this.mode===MODE.chain?turn:i].layers[0]=clean(lines);
    if(done===true && this.mode!==MODE.chain && this.mode!==MODE.telepathy)this.ready.add(id);
    return true;
  }
  act(id:string,m:Action){
    const i=this.ids.indexOf(id);
    if(i<0 || this.ready.has(id) || m.turn!==this.turn)return false;
    if(m.prediction!==undefined){
      const previous=this.turn-1;
      if(this.mode!==MODE.chain || this.stage!=="paint" || previous<0 || this.ids[previous%this.ids.length]===id ||
        typeof m.prediction!=="string" || m.prediction.length>40)return false;
      const guess=kana(m.prediction);
      if(!/^[ぁ-ゖ][ぁ-ゖー]{0,15}$/.test(guess))return false;
      const entries=this.predictions.get(previous)??new Map<string,string>();
      entries.set(id,guess);
      this.predictions.set(previous,entries);
      return true;
    }
    const word=typeof m.text==="string" && m.text.length<=40?kana(m.text):"";
    if(this.mode===MODE.dare && this.stage==="study"){
      if(!Number.isInteger(m.choice) || m.choice!<0 || m.choice!>=DARES.length)return false;
      this.dares[(i+1)%this.ids.length]=m.choice!;
    }else if((this.mode===MODE.chain || this.mode===MODE.telepathy) && this.stage==="paint"){
      if(!/^[ぁ-ゖ][ぁ-ゖー]{0,15}$/.test(word) || !Array.isArray(m.lines) || !this.update(id,m.turn,m.lines,false) || !m.lines.some(l=>!l.erase))return false;
      this.words[this.mode===MODE.chain?this.turn:i]=word;
    }else if(this.mode===MODE.telepathy && this.stage==="vote"){
      if(!Array.isArray(m.matches) || m.matches.length>=this.ids.length ||
        !m.matches.every(j=>Number.isInteger(j) && j!==i && j>=0 && j<this.ids.length && this.words[i] && this.words[j]))return false;
      this.agreements.set(i,[...m.matches]);
    }else if(this.stage==="vote"){
      const valid=(x:number|undefined)=>x!==undefined && Number.isInteger(x) && x>=0 && x<this.ids.length && x!==i;
      if(!valid(m.choice))return false;
      if(this.mode===MODE.memory || this.mode===MODE.dare){
        if(this.ids.length===2){
          if(![1,2,3].includes(m.funny!))return false;
        }else if(!valid(m.funny))return false;
        this.laughs.set(i,m.funny!);
      }
      this.guesses.set(i,m.choice!);
    }else if(this.stage==="guess" && i===this.wolf && word){
      this.answer=word;
    }else if(this.stage==="search"){
      if(!Array.isArray(m.taps) || m.taps.length>this.ids.length-1 ||
        !m.taps.every(p=>p && Number.isFinite(p.x) && Number.isFinite(p.y) && p.x>=0 && p.x<=W && p.y>=0 && p.y<=H))return false;
      this.taps.set(i,m.taps.map(({x,y})=>({x,y})));
      if(m.pending===true)return true;
    }else return false;
    this.ready.add(id);
    return true;
  }
  private count(index:number,map=this.guesses){return [...map.values()].filter(x=>x===index).length}
  private caught(){
    const votes=this.count(this.wolf);
    return votes>0 && this.ids.every((_,i)=>i===this.wolf || this.count(i)<votes);
  }
  private finish(){
    this.stage="results";
    if(this.mode===MODE.telepathy){
      const n=this.ids.length;
      this.labels=this.ids.map((_,i)=>{
        const word=this.words[i];
        if(!word)return "未提出";
        const partners=this.ids.flatMap((_,j)=>i!==j && (word===this.words[j] ||
          (this.agreements.get(i)?.includes(j) && this.agreements.get(j)?.includes(i)))?[j+1]:[]);
        this.scores[i]=Math.round(3*partners.length/(n-1));
        return word+(partners.length?" ・ "+partners.join("、")+"番と一致":" ・ 一致なし");
      });
      this.message=this.topic+(this.scores.every(x=>x===3)?" 全員一致！":"");
    }else if(this.mode===MODE.wolf){
      const caught=this.caught(),counter=caught && this.answer===kana(this.pair[0]);
      const wolfWins=!caught || counter;
      this.message=(counter?"逆転！ ":caught?"多数派の勝ち！ ":"ウルフ逃げ切り！ ")+"多数派「"+this.pair[0]+"」／少数派「"+this.pair[1]+"」"+(caught?"　逆転回答「"+(this.answer||"時間切れ")+"」":"");
      this.scores=this.ids.map((_,i)=>Number((i===this.wolf)===wolfWins)*3);
      this.labels=this.ids.map((_,i)=>(i===this.wolf?"ウルフ":"多数派")+" ・ "+this.count(i)+"票");
    }else if(this.mode===MODE.chain){
      const used=new Set<string>();
      this.labels=this.works.map((_,i)=>{
        const s=this.words[i];
        if(!s)return "× 時間切れ";
        const previous=i?ending(this.words[i-1]??""):"";
        const reason=ending(s)==="ん"?"「ん」終わり":
          used.has(s)?"重複":
          i && !previous?"前が時間切れ":
          previous==="ん"?"前が「ん」":
          i && previous!==s[0]?`「${previous}」から`:"";
        used.add(s);
        if(reason)return `× ${s}（${reason}）`;
        if(i)this.linkCount++;
        return "○ "+s;
      });
      this.message="つながった言葉 "+this.linkCount+" / "+(this.works.length-1);
      this.scores.fill(this.linkCount);
    }else if(this.mode===MODE.memory || this.mode===MODE.dare){
      const duo=this.ids.length===2;
      const raw=this.ids.map((_,i)=>duo?this.laughs.get(1-i)??0:this.count(i));
      this.scores=raw.map(x=>duo?x:x?1+Math.round(2*raw.filter(v=>v<x).length/(raw.length-1)):0);
      this.labels=raw.map((v,i)=>duo?"そっくり度 "+v+"/3":"似てる "+v+"票 ・ 爆笑 "+this.count(i,this.laughs)+"票");
      this.message="お手本と見比べよう！";
      if(this.mode===MODE.dare){
        this.message="お題「"+this.topic+"」";
        this.labels=raw.map((v,i)=>{
          const rule=DARES[this.dares[i]];
          if(!this.works[i].layers[0].some(l=>!l.erase)){
            this.scores[i]=0;
            return rule+" ・ 白紙";
          }
          return rule+(duo?" ★"+v+"/3":" お見事"+v+"票 ・ 爆笑"+this.count(i,this.laughs)+"票");
        });
      }
    }else this.judgeBattle();
  }
  private judgeBattle(){
    // 各レイヤーを独立に消去し、上から見える升目だけを作者に帰属させる。
    const grid=newGrid();
    for(const [i,w] of this.works.entries()){
      const layer=newGrid();
      for(const l of w.layers[0])paintStroke(layer,{brush:l.erase?"eraser":"pen",color:l.color,size:0,points:l.points},i,undefined,l.width/2);
      layer.forEach((v,k)=>{if(v>=0)grid[k]=i});
    }
    const caught=new Set<number>();
    for(const [i,taps] of this.taps){
      const found=new Set([i]);
      for(const p of taps){
        const other=hitCycle(grid,p.x,p.y,HIT_CELLS,found);
        if(other!==null){found.add(other);caught.add(other);this.scores[i]++}
      }
    }
    this.labels=this.scores.map((hits,i)=>{
      const hidden=grid.includes(i) && !caught.has(i);
      this.scores[i]=Math.round(3*(hits+Number(hidden))/this.ids.length);
      return hits+"人発見 ・ "+(!grid.includes(i)?"加筆なし":hidden?"逃げ切り！":"発見された");
    });
    this.message="見つけた人数＋逃げ切りボーナスを3点満点に換算";
  }
  advance(){
    this.ready.clear();
    if(this.stage==="study"){if(this.mode===MODE.dare)this.turn++;this.stage="paint";return}
    if(this.stage==="paint"){
      if(this.mode===MODE.chain){if(this.turn<this.works.length-1){this.turn++;return}}
      else if(this.mode===MODE.telepathy){
        if(new Set(this.words.filter(Boolean)).size<=1){this.finish();return}
        this.ids.forEach((id,i)=>{if(!this.words[i])this.ready.add(id)});
        this.stage="vote";
        return;
      }
      else {this.stage=this.mode===MODE.battle?"search":"vote";return}
    }
    if(this.stage==="vote" && this.mode===MODE.wolf && this.caught()){this.stage="guess";return}
    this.finish();
  }
  view(id:string):Studio{
    const i=this.ids.indexOf(id),stage=this.stage;
    const everyone=this.works.map((w,j)=>({...w,authors:[this.ids[j%this.ids.length]]}));
    if(stage==="results")return {stage,prompt:this.message,works:everyone,
      festival:{predictions:this.mode===MODE.chain?everyone.map((_,j)=>
        Array.from(this.predictions.get(j)??[],([id,word])=>({id,word,hit:word===this.words[j]}))):undefined,
        labels:this.labels,points:this.scores,sample:this.mode===MODE.memory?this.sample:undefined}};
    if(stage==="study" && this.mode===MODE.dare)return {stage,works:[],own:i,prompt:"お題「"+this.topic+"」",festival:{active:i>=0}};
    if(stage==="study")return {stage,prompt:"10秒でポーズと小物を覚えよう",works:[],festival:{sample:this.sample}};
    if(stage==="search")return {stage,prompt:"自分以外の加筆をタップ！ 1人につき1か所",
      works:[{art:this.works[0].art,layers:this.works.map(w=>w.layers[0])}],festival:{taps:this.taps.get(i)}};
    if(stage==="guess")return {stage,prompt:i===this.wolf?"逆転チャンス！ 多数派のお題は？（かな）":"ウルフが多数派のお題を推理中…",
      works:everyone,festival:{active:i===this.wolf}};
    if(stage==="vote" && this.mode===MODE.dare)return {stage,works:this.works,own:i,
      prompt:"「"+this.topic+"」制約を乗り越えた作品を評価しよう",festival:{labels:this.dares.map(d=>DARES[d])}};
    if(stage==="vote" && this.mode===MODE.telepathy)return {stage,works:everyone,own:i,
      prompt:this.topic+(this.words[i]?" 同じ意味の絵を選択。なければそのまま確認完了！":" みんなの確認を待っています"),
      festival:{labels:this.ids.map((_,j)=>this.words[j]??"")}};
    if(stage==="vote")return {stage,works:this.mode===MODE.wolf?everyone:this.works,own:i,voted:this.guesses.get(i),
      prompt:this.mode===MODE.wolf?"相談して、違うお題の人に投票！":"お手本に似ている絵を選ぼう",festival:{sample:this.mode===MODE.memory?this.sample:undefined}};
    const active=i>=0 && (this.mode!==MODE.chain || this.turn%this.ids.length===i);
    const prompt=!active?"制作中です…":this.mode===MODE.wolf?"お題「"+this.pair[Number(i===this.wolf)]+"」 ・ 言葉は秘密！":
      this.mode===MODE.dare?"「"+this.topic+"」 ・ "+DARES[this.dares[i]]+(this.dares[i]===2?"（戻すと描き直せます）":""):
      this.mode===MODE.telepathy?this.topic+" 相談せずに描いて、答えをかなで入力！":
      this.mode===MODE.chain?(this.turn?"前の絵の最後の文字から描こう":"好きな言葉を描こう")+" ・ 読みはひらがなで":
      this.mode===MODE.memory?"覚えた絵を再現しよう":"背景にまぎれる加筆を1か所描こう";
    return {stage,prompt,works:active?[this.works[this.mode===MODE.chain?this.turn:i]]:[],
      festival:{active,dare:this.dares[i],prediction:this.predictions.get(this.turn-1)?.get(id),previous:this.mode===MODE.chain && this.turn?this.works[this.turn-1]:undefined}};
  }
}
