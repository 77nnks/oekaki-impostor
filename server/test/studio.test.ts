import { describe, expect, it } from "vitest";
import { Workshop, validLines } from "../src/game/studio";
import { seededRng } from "../src/game/rng";

const line={width:7,color:"#ffaa77",points:[2,3,5,6],erase:false};
function setup(relay=false) {
  let n=0;
  return new Workshop(relay,["a","b","c","d"],()=>String(++n),seededRng(42));
}

describe("お絵描き対戦",()=>{
  it("大喜利は同じ背景とお題で描き、投票終了まで作者と集計を伏せる",()=>{
    const w=setup();
    const [a,b]=w.ids;
    expect(w.view(a).prompt).toBe(w.view(b).prompt);
    expect(w.view(a).works[0].art).toBe(w.view(b).works[0].art);
    expect(w.update(a,0,[line],true)).toBe(true);
    expect(w.update(a,0,[],false)).toBe(false);
    expect(w.view("viewer").works).toEqual([]);
    expect(w.view(b).works[0].layers).toEqual([[]]);
    expect(w.vote(a,1)).toBe(false);
    w.advance();
    for(const _ of w.ids) {
      expect(w.view(b).works).toHaveLength(1);
      expect(w.view(b).works[0].authors).toBeUndefined();
      w.advance();
    }
    expect(w.vote("viewer",0)).toBe(false);
    expect(w.vote(a,0)).toBe(false);
    expect(w.vote(a,1)).toBe(true);
    expect(w.vote(a,2)).toBe(false);
    expect(w.view(a).voted).toBe(1);
    expect(w.view(b).voted).toBeUndefined();
    expect(w.view(b).works[1].votes).toBeUndefined();
    w.advance();
    expect(w.view("viewer").works[1]).toMatchObject({authors:[b],votes:1});
  });
  it("リレーでは全員が全作品に1度ずつ加筆し、前の走者の線を消せない",()=>{
    const w=setup(true);
    expect(new Set(w.ids.map(id=>w.view(id).prompt)).size).toBe(4);
    for(let i=0;i<4;i++) {
      expect(new Set(w.ids.map(id=>w.view(id).works[0].art)).size).toBe(4);
      for(const id of w.ids) {
        expect(w.update(id,i-1,[],true)).toBe(false);
        expect(w.update(id,i,[{...line,erase:i>0}],true)).toBe(true);
      }
      w.advance();
    }
    for(const _ of w.ids) w.advance();
    const result=w.view("a");
    expect(result.stage).toBe("results");
    for(const work of result.works) {
      expect(new Set(work.authors)).toEqual(new Set(w.ids));
      expect(work.layers).toHaveLength(4);
      expect(work.layers[0][0]).toEqual(line);
    }
  });
  it("塗りつぶしは始点1個で指定し、1手番8回まで受け付ける",()=>{
    const fill={...line,fill:true,points:[100,130]};
    expect(validLines(Array(8).fill(fill))).toBe(true);
    expect(validLines(Array(9).fill(fill))).toBe(false);
    expect(validLines([{...line,fill:true}])).toBe(false);
    expect(validLines([{...fill,erase:true}])).toBe(false);
    const w=setup(true);
    expect(w.update("a",0,[fill],true)).toBe(true);
    w.advance();
    expect(w.view("d").works[0].layers[0]).toEqual([fill]);
  });
  it("不正な線や大きすぎる入力を弾く",()=>{
    for(const bad of [{width:0},{color:"blue"},{points:[1]},{points:[-1,5]},{points:[2,1025]},{points:Array(24002).fill(0)}]) {
      expect(validLines([{...line,...bad}])).toBe(false);
    }
    expect(validLines(Array(301).fill(line))).toBe(false);
  });
});
