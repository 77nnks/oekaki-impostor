import {it,expect} from "vitest";
import {Festival,FestivalDecks} from "../src/game/festival";
import {seededRng} from "../src/game/rng";
const ids=["a","b","c"];
const ink=(x:number)=>({points:[x,100,x,200],width:10,color:"#133369",erase:false});
const make=(mode:number,n=3)=>new Festival(mode,["a","b","c","d"].slice(0,n),seededRng(29),"art");
it("少数派の秘密と逆転回答。誤投票と観戦者を除外",()=>{
  const w=make(11);
  const prompts=ids.map(id=>w.view(id).prompt);
  const wolf=prompts.findIndex(p=>prompts.indexOf(p)===prompts.lastIndexOf(p));
  const majority=prompts[(wolf+1)%3].split("「")[1].split("」")[0];
  expect(w.view("z").works).toEqual([]);
  expect(w.view("z").prompt).not.toContain(majority);
  w.advance();
  expect(w.act("z",{t:"festival",turn:0,choice:1})).toBe(false);
  ids.forEach((id,i)=>{
    expect(w.act(id,{t:"festival",turn:0,choice:i})).toBe(false);
    expect(w.act(id,{t:"festival",turn:0,choice:i===wolf?(wolf+1)%3:wolf})).toBe(true);
    expect(w.act(id,{t:"festival",turn:0,choice:wolf})).toBe(false);
  });
  w.advance();
  expect(w.stage).toBe("guess");
  expect(w.act(ids[(wolf+1)%3],{t:"festival",turn:0,text:majority})).toBe(false);
  expect(w.act(ids[wolf],{t:"festival",turn:0,text:majority})).toBe(true);
  w.advance();
  expect(w.scores[wolf]).toBe(3);
  expect(w.view("z").prompt).toContain("逆転");
});
it("しりとりは直前の絵だけ。かなの正規化・長音・ん・重複",()=>{
  const w=make(12,2);
  ["りんご","ゴリラ","らっこ","こーん"].forEach((text,turn)=>{
    const id=w.ids[turn%2];
    expect(w.act(w.ids[1-turn%2],{t:"festival",turn,text,lines:[ink(6)]})).toBe(false);
    expect(w.act(id,{t:"festival",turn,text,lines:[ink(6)]})).toBe(true);
    expect(JSON.stringify(w.view("z"))).not.toContain(text);
    w.advance();
  });
  expect(w.scores).toEqual([2,2]);
  const second=make(12,4);
  ["さけ","けーき","きっさ","さけ"].forEach((text,turn)=>{
    second.act(second.ids[turn],{t:"festival",turn,text,lines:[ink(80)]});second.advance();
  });
  expect(second.scores).toEqual([2,2,2,2]);
});
it("お手本は制作中に伏せ、似てる票と爆笑票を別集計",()=>{
  const w=make(13);
  expect(w.view("a").festival?.sample).toBeDefined();
  w.advance();
  expect(w.view("a").festival?.sample).toBeUndefined();
  expect(w.view("z").works).toEqual([]);
  w.advance();
  for(const [i,id] of ids.entries())w.act(id,{t:"festival",turn:0,choice:i===0?2:0,funny:i===1?2:1});
  w.advance();
  expect(w.scores[0]).toBe(3);
  expect(w.view("a").festival?.labels?.[1]).toContain("爆笑 2票");
});
it("バトルの重複・自己指摘を除き、上の絵と消しゴムを正しく反映",()=>{
  const w=make(14);
  w.update("a",0,[ink(100),ink(200)],true);
  w.update("b",0,[ink(100),ink(300)],true);
  w.update("c",0,[ink(300),{...ink(300),erase:true},ink(500)],true);
  w.advance();
  const tap=(x:number)=>({x,y:120});
  expect(w.act("c",{t:"festival",turn:0,taps:[tap(NaN)]})).toBe(false);
  expect(w.act("c",{t:"festival",turn:0,taps:[tap(100),tap(300),tap(500)]})).toBe(false);
  w.act("a",{t:"festival",turn:0,taps:[tap(200),tap(100)]});
  w.act("c",{t:"festival",turn:0,taps:[tap(100),tap(300)],pending:true});
  expect(w.view("b").festival?.taps).toBeUndefined();
  expect(w.view("c").festival?.taps).toHaveLength(2);
  w.advance();
  expect(w.scores).toEqual([2,0,2]);
});

it("しりとりは「ん」から加点せず、次の組から再開できる",()=>{
  const w=make(12,2);
  ["ぱん","んご","ごりら","らっぱ"].forEach((text,turn)=>{
    w.act(w.ids[turn%2],{t:"festival",turn,text,lines:[ink(6)]});
    w.advance();
  });
  expect(w.scores).toEqual([2,2]);
  expect(w.view("a").festival?.labels?.[1]).toContain("前が「ん」");
});

it("しりとりの時間切れ・頭文字違い・重複を区別する",()=>{
  const w=make(12,2);
  w.advance();
  ["あなご","らっぱ","アナゴ"].forEach((text,i)=>{
    w.act(w.ids[(i+1)%2],{t:"festival",turn:i+1,text,lines:[ink(6)]});
    w.advance();
  });
  expect(w.scores).toEqual([0,0]);
  expect(w.view("a").festival?.labels).toEqual([
    "× 時間切れ","× あなご（前が時間切れ）","× らっぱ（「ご」から）","× あなご（重複）"
  ]);
});

it("6枚しりとりは前の絵の予想を結果まで本人だけに返し、得点を変えない",()=>{
  const w=new Festival(12,ids,seededRng(20),"",6);
  ["りんご","ごりら","らっぱ","ぱんだ","だるま","まくら"].forEach((text,turn)=>{
    if(turn===1){
      const guess={t:"festival" as const,turn,prediction:"リンゴ"};
      expect(w.act("a",guess)).toBe(false);
      expect(w.act("z",guess)).toBe(false);
      expect(w.act("c",{...guess,turn:0})).toBe(false);
      expect(w.act("c",guess)).toBe(true);
      expect(w.view("c").festival?.prediction).toBe("りんご");
      expect(JSON.stringify(w.view("b"))).not.toContain("りんご");
      expect(w.view("a").festival?.predictions).toBeUndefined();
      expect(w.complete).toBe(false);
    }
    expect(w.act(ids[turn%3],{t:"festival",turn,text,lines:[ink(10)]})).toBe(true);
    w.advance();
  });
  expect(w.scores).toEqual([5,5,5]);
  expect(w.view("a").festival?.predictions?.[0]).toEqual([{id:"c",word:"りんご",hit:true}]);
});

it("以心伝心は観戦者にも回答を伏せ、かなの違いは自動一致",()=>{
  const w=make(15,2);
  const answer={t:"festival" as const,turn:0,text:"いぬ",lines:[ink(8)]};
  expect(w.act("a",{...answer,lines:[]})).toBe(false);
  expect(w.act("a",answer)).toBe(true);
  expect(w.act("a",{...answer,text:"ねこ"})).toBe(false);
  for(const id of ["b","z"]){
    expect(w.view(id).works.every(work=>work.layers[0].length===0)).toBe(true);
    expect(w.view(id).festival?.labels).toBeUndefined();
  }
  expect(w.act("b",{...answer,text:"イヌ"})).toBe(true);
  w.advance();
  expect(w.stage).toBe("results");
  expect(w.scores).toEqual([3,3]);
});
it("以心伝心は相互確認だけ加点し、片側の申告と未提出は除く",()=>{
  const w=make(15,4);
  ["いぬ","しばいぬ","ねこ"].forEach((text,i)=>w.act(w.ids[i],{t:"festival",turn:0,text,lines:[ink(6)]}));
  w.advance();
  const agree=(id:string,matches:number[])=>w.act(id,{t:"festival",turn:0,matches});
  expect(agree("a",[0])).toBe(false);
  expect(agree("a",[3])).toBe(false);
  expect(agree("a",[1,2])).toBe(true);
  expect(agree("b",[0])).toBe(true);
  w.advance();
  expect(w.scores).toEqual([1,1,0,0]);
});
it("以心伝心で全員時間切れは一致にならない",()=>{
  const w=make(15,3);
  w.advance();
  expect(w.scores).toEqual([0,0,0]);
  expect(w.view("a").prompt).not.toContain("全員一致");
});

it("種目を交互に遊んでも以心伝心48題とウルフ40組は各一巡まで重複しない",()=>{
  const rng=seededRng(43),deck=new FestivalDecks();
  const prompts=(mode:number)=>{
    const w=new Festival(mode,ids,rng,"",4,deck.draw(mode,rng));
    return [...new Set(ids.map(id=>w.view(id).prompt))].sort().join("/");
  };
  const topics:string[]=[],pairs:string[]=[];
  for(let i=0;i<96;i++){
    topics.push(prompts(15));
    pairs.push(prompts(11));
  }
  for(const [values,n] of [[topics,48],[pairs,40]] as const){
    expect(new Set(values.slice(0,n)).size).toBe(n);
    expect(new Set(values.slice(n,n*2))).toEqual(new Set(values.slice(0,n)));
    expect(values[n-1]).not.toBe(values[n]);
  }
});

it("以心伝心で未提出の人を待たずに確認を終える",()=>{
  const w=make(15,3);
  ["いぬ","しばいぬ"].forEach((text,i)=>w.act(ids[i],{t:"festival",turn:0,text,lines:[ink(6)]}));
  w.advance();
  expect(w.ready.has("c")).toBe(true);
  expect(w.act("c",{t:"festival",turn:0,matches:[0]})).toBe(false);
  expect(w.act("a",{t:"festival",turn:0,matches:[1]})).toBe(true);
  expect(w.complete).toBe(false);
  expect(w.act("b",{t:"festival",turn:0,matches:[0]})).toBe(true);
  expect(w.complete).toBe(true);
  w.advance();
  expect(w.scores).toEqual([2,2,0]);
});

it("無茶振りは次の人にだけ届き、3種類ともサーバーで制限する",()=>{
  const w=make(16);
  expect(w.act("a",{t:"festival",turn:0,choice:3})).toBe(false);
  ids.forEach((id,choice)=>expect(w.act(id,{t:"festival",turn:0,choice})).toBe(true));
  expect(w.complete).toBe(true);
  w.advance();
  expect(ids.map(id=>w.view(id).festival?.dare)).toEqual([2,0,1]);
  expect(w.view("z").festival?.dare).toBeUndefined();
  expect(w.update("a",1,[ink(1),ink(2)],true)).toBe(false);
  expect(w.update("b",1,[ink(1)],true)).toBe(false);
  expect(w.update("c",1,[ink(1)],true)).toBe(false);
  expect(w.update("a",1,[ink(1)],true)).toBe(true);
  expect(w.update("b",1,[{...ink(1),color:"#ed398b"}],true)).toBe(true);
  expect(w.update("c",1,[{...ink(1),width:55}],true)).toBe(true);
  w.advance();
  expect(w.view("a").works[1].authors).toBeUndefined();
  expect(w.act("a",{t:"festival",turn:0,choice:1,funny:1})).toBe(false);
  ids.forEach((id,i)=>expect(w.act(id,{t:"festival",turn:1,choice:i?0:1,funny:(i+1)%3})).toBe(true));
  w.advance();
  expect(w.scores).toEqual([3,2,0]);
  expect(w.view("a").festival?.labels?.[0]).toContain("一筆描き");
});

it("無茶振りの時間切れは自動選択。白紙への星は無得点",()=>{
  const w=make(16,2);
  w.advance();
  for(const id of w.ids)expect([0,1,2]).toContain(w.view(id).festival?.dare);
  expect(w.update("a",1,[],true)).toBe(false);
  w.advance();
  expect(w.act("a",{t:"festival",turn:1,choice:1,funny:3})).toBe(true);
  w.advance();
  expect(w.scores).toEqual([0,0]);
});
