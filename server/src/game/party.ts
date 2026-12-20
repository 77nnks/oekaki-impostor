import type { Sketch, SketchLine, Studio } from "../../../shared/src/protocol";
import {ART_WIDTH as W, ART_HEIGHT as H,findArt} from "../../../shared/src/art";
import {background} from "./scoring";
import {GRID_W,GRID_H} from "./paint";
import {validLines} from "./studio";

// 伝言の各列には絵と言葉を交互に格納。制作中は直前の情報だけを渡す。
const actions=["空を飛ぶ","昼寝する","ラーメンを食べる","お風呂に入る","風船を持つ","ダンスする","ギターを弾く","花束を渡す","雨にぬれる","釣りをする","雪だるまを作る","サーフィンする","ケーキを運ぶ","スキーをする","逆立ちする","歯をみがく","王冠をかぶる","絵を描く","サッカーをする","おばけに驚く"];
const actors=["ゴリラ","猫","犬","カエル","うさぎ","パンダ","宇宙人","ロボット","忍者","おにぎり","タコ","ペンギン","ライオン","サンタさん","恐竜","雪だるま","魔女","赤ちゃん","クマ","カニ"];
export const telephonePrompts=actions.flatMap(a=>actors.map(b=>a+b));
export class Telephone {
  private pages=new Map<string,number>();
  page(id:string,page:number){
    if(this.stage!=="results" || !Number.isInteger(page) || !this.chains[page] || this.pages.get(id)===page)return false;
    this.pages.set(id,page);
    return true;
  }
  get completed(){
    return this.chains.every(c=>c.texts.every(t=>t!=="（時間切れ）") &&
      c.pictures.every(p=>p.layers[0].some(l=>!l.erase)));
  }
  stage:Studio["stage"]="paint";
  turn=0;
  ready=new Set<string>();
  readonly steps:number;
  private chains:{texts:string[]; pictures:Sketch[]}[];
  constructor(private ids:string[],rng:()=>number, pack:string[]=[]) {
    this.steps=4;
    const pool=[...telephonePrompts];
    const custom=[...pack];
    this.chains=ids.map(()=>({texts:custom.length?custom.splice(Math.floor(rng()*custom.length),1):pool.splice(Math.floor(rng()*pool.length),1),pictures:[]}));
    this.prepare();
  }
  private current(i:number){return this.chains[(i+this.turn)%this.ids.length]}
  private prepare(){
    this.ready.clear();
    this.stage=this.turn%2?"guess":"paint";
    for(const c of this.chains) {
      if(this.stage==="paint") c.pictures.push({art:"",layers:[[]]});
      else c.texts.push("（時間切れ）");
    }
  }
  update(id:string,turn:number,lines:SketchLine[],done:boolean){
    const i=this.ids.indexOf(id);
    if(i<0 || this.stage!=="paint" || this.turn!==turn || this.ready.has(id) || !validLines(lines)) return false;
    this.current(i).pictures.at(-1)!.layers[0]=lines.map(({color,width,points,erase,fill})=>({color,width,points,erase,fill}));
    if(done===true)this.ready.add(id);
    return true;
  }
  caption(id:string,turn:number,text:string){
    const i=this.ids.indexOf(id);
    if(i<0 || this.stage!=="guess" || turn!==this.turn || this.ready.has(id) || typeof text!=="string" || !text.trim() || text.length>32) return false;
    const c=this.current(i);
    c.texts[c.texts.length-1]=text.trim();
    this.ready.add(id);
    return true;
  }
  advance(){
    if(this.stage==="show"){
      if(++this.turn===this.ids.length){this.turn=0;this.stage="results"}
    } else if(++this.turn<this.steps) this.prepare();
    else {this.stage="show";this.turn=0;this.ready.clear()}
  }
  view(id:string):Studio {
    const i=this.ids.indexOf(id),stage=this.stage;
    if(stage==="show" || stage==="results"){
      const page=stage==="results"?this.pages.get(id)??0:this.turn;
      const c=this.chains[page];
      return {stage,page,prompt:"伝言の変化",chain:c.texts,works:c.pictures};
    }
    if(i<0)return {stage,prompt:"伝言中です",works:[]};
    const c=this.current(i);
    return {stage,prompt:stage==="paint"?c.texts.at(-1)!:"何の絵？ 次の人へ言葉で伝えよう",works:[c.pictures.at(-1)!]};
  }
}

// 制限時間・ライフは全員共有。発見済みの星は何人が押しても一度だけ数える。
export class Hunt {
  stage:Studio["stage"]="study";
  ready=new Set<string>();
  turn=0;
  lives=5;
  cleared=0;
  private art="";
  private stars:{x:number;y:number;found:boolean;color:string}[]=[];
  private taps=new Map<string,number>();
  constructor(private pick:()=>string,private rng:()=>number){this.prepare()}
  private prepare(){
    this.art=this.pick();
    this.stage="study";
    const cells=Array.from({length:12},(_,i)=>i);
    const art=findArt(this.art);
    const rgb=background(art?.colorMap);
    const light=(r:number,g:number,b:number)=>.299*r+.587*g+.114*b;
    this.stars=Array.from({length:3+this.turn},()=>{
      const n=cells.splice(Math.floor(this.rng()*cells.length),1)[0];
      const x=Math.round((n%4+.2+this.rng()*.6)*W/4);
      const y=Math.round((Math.floor(n/4)+.2+this.rng()*.6)*H/3);
      const k=3*(Math.floor(y*GRID_H/H)*GRID_W+Math.floor(x*GRID_W/W));
      const base=light(rgb[k],rgb[k+1],rgb[k+2]);
      // 背景に溶け込む星を避け、後半は明暗差を少し小さくする。
      const target=100-this.turn*15;
      let color=base>128?"#38291f":"#fff4ce",best=Infinity;
      for(const hex of art?.palette??[]){
        const v=parseInt(hex.slice(1),16);
        const contrast=Math.abs(light(v>>16,(v>>8)&255,v&255)-base);
        const error=Math.abs(contrast-target);
        if(contrast>=50 && error<best){best=error;color=hex}
      }
      return {x,y,color,found:false};
    });
  }
  tap(id:string,turn:number,x:number,y:number,now:number){
    if(this.stage!=="search" || this.turn!==turn || !Number.isFinite(x) || !Number.isFinite(y) || x<0 || y<0 || x>W || y>H || now-(this.taps.get(id)??-Infinity)<250)return false;
    this.taps.set(id,now);
    const star=this.stars.find(s=>Math.hypot(x-s.x,y-s.y)<=58);
    if(star?.found)return false;
    if(star) star.found=true;
    else this.lives--;
    return true;
  }
  get complete(){return this.stars.every(s=>s.found)}
  advance(){
    if(this.stage==="study")this.stage="search";
    else if(this.stage==="search"){
      if(this.complete)this.cleared++;
      this.stage="show";
    } else if(!this.complete || this.turn===2)this.stage="results";
    else {this.turn++;this.prepare()}
  }
  view():Studio {
    const stage=this.stage;
    const lines:SketchLine[]=[];
    if(stage!=="study") this.stars.forEach(({x,y,found,color})=>{
      const points:number[]=[];
      for(let j=0;j<=10;j++){
        const r=(j%2?11:25)-this.turn*2, a=j*Math.PI/5;
        points.push(x+Math.round(r*Math.sin(a)),y-Math.round(r*Math.cos(a)));
      }
      const reveal=stage!=="search";
      lines.push({width:6,points,color:found?"#05a468":reveal?"#f14034":color,erase:false});
      if(found || reveal){
        const ring=Array.from({length:33},(_,k)=>[x+Math.round(44*Math.cos(k*Math.PI/16)),y+Math.round(44*Math.sin(k*Math.PI/16))]).flat();
        lines.push({points:ring,width:7,color:found?"#05a468":"#f14034",erase:false});
      }
    });
    return {stage,works:[{art:this.art,layers:[lines]}],prompt:stage==="study"?"元絵を覚えよう":stage==="search"?"増えた星をタップ！ 全員でライフを共有":this.complete?"全発見！":"赤い丸が残った星",hunt:{lives:this.lives,found:this.stars.filter(s=>s.found).length,total:this.stars.length,cleared:this.cleared}};
  }
}
