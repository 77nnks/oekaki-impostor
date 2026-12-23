import {pickGame} from "./lib.mjs";
import {openBrowser,newPlayer,shooter,check,URL} from "./lib.mjs";
export async function run(){
  const browser=await openBrowser(),errors=[],shot=shooter("festival");
  try{
    const players=await Promise.all(["青","白","赤"].map(n=>newPlayer(browser,errors,n)));
    const [a,b,c]=players;
    for(const [i,p] of players.entries()){
      await p.route(/\/art\/[a-f0-9]+\.webp$/,r=>r.fulfill({path:"art/images/"+r.request().url().split("/").pop(),headers:{"Access-Control-Allow-Origin":"*"}}));
      await p.goto(URL);
      await p.fill(".name",["青","白","赤"][i]);
      await p.click(".to-online");
    }
    await b.setViewportSize({width:375,height:667});
    await a.click(".create");
    await b.fill(".code",await a.textContent(".big-code"));await b.click(".join");
    await b.waitForSelector(".party-open");
    await b.click(".party-open");await b.click("[data-tab=prompt]");
    await b.fill(".pack-word","ひみつのお題");await b.click(".pack-save");
    await a.click(".party-open");await a.click("[data-tab=prompt]");
    await a.waitForSelector(".pack-count:has-text('1')");
    check(!((await a.content()).includes("ひみつのお題")),"他人のお題は発表前に届かない");
    await a.click(".party-panel .dismiss");
    const draw=async p=>{
      await p.waitForSelector(".submit-art");
      await p.waitForFunction(()=>document.querySelector(".festival-sheet canvas")?.getContext("2d").getImageData(0,0,1,1).data[3]);
      await p.click(".festival-sheet canvas");
      await p.waitForSelector(".back-line:enabled");
      await p.click(".submit-art");
    };
    for(const mode of [12,13,14,15,16,11]){
      await a.click(".party-open");await a.click("[data-tab=games]");
      if(mode===12)await shot(a,"menu");
      await pickGame(a,mode);
      await a.waitForSelector(".extras-open:has-text('"+({12:"しりとり",13:"うろ覚え",14:"バトル",15:"以心伝心",16:"無茶振り",11:"ウルフ"})[mode]+"')");
      if(mode===11){
        check(await a.isDisabled(".start"),"ウルフは3人から");
        await c.fill(".code",await a.textContent(".big-code"));await c.click(".join");
      }
      const group=players.slice(0,mode===11?3:2);
      if(mode===12){
        await a.selectOption("[data-k=chainLength]","6");
        await b.waitForSelector(".setting-value:has-text('6枚')",{state:"attached"});
      }
      await a.click(".start");
      if(mode===12){
        for(const [i,word] of ["りんご","ごりら","らっぱ","ぱんだ","だるま","まくら"].entries()){
          const p=group[i%2];
          const waiting=group[1-i%2];
          await waiting.waitForSelector(".rest-art:has-text('"+(i===5?"答え合わせ":"次はあなた")+"')");
          check((await waiting.textContent(".prompt")).includes(i%2?"白":"青"),"待機中は描き手を表示");
          if(i===1){
            await p.click(".previous");
            check(await p.locator(".previous.large canvas").evaluate(el=>el.getBoundingClientRect().width>innerWidth/2),"スマホで前の絵を拡大");
            await p.click(".previous.large");
            await p.fill(".predict input","リンゴ");
            await p.click(".predict button");
          }
          await p.fill(".reading",word);
          await draw(p);
        }
      }else if(mode===15){
        await a.fill(".reading","いぬ");
        await draw(a);
        check(!(await b.textContent(".festival")).includes("いぬ"),"相手の回答は提出まで秘密");
        await b.fill(".reading","しばいぬ");
        await draw(b);
        for(const p of group){
          await p.check(".same-answer");
          await p.click(".cast");
        }

      }else{
        if(mode===13){
          await b.waitForSelector(".memory-card");await shot(b,"study");
        }
        if(mode===16){
          await b.waitForSelector(".dare-menu");
          await shot(b,"dares");
          await a.click("[data-dare='0']");
          await b.click("[data-dare='1']");
          await a.waitForSelector(".festival-sheet");
          check(await a.isDisabled(".kit [type=range]"),"相手が選んだ極太ペンに固定");
          check(await b.isDisabled(".kit [type=color]"),"相手が選んだピンクに固定");
        }
        await Promise.all(group.map(draw));
        if(mode===14){
          for(const p of group){
            await p.waitForSelector(".battle-done");
            await p.click(".festival-sheet canvas");
            await p.waitForSelector(".battle-marks i");
            await p.click(".battle-done");
          }
        }else{
          if(mode===13){
            await b.waitForSelector(".funny");
            await b.click(".memory-card");
            await b.click(".memory-card.large");
            await shot(b,"vote");
          }
          for(const [i,p] of group.entries()){
            if(mode===11)await p.locator(".piece").nth((i+1)%group.length).locator("canvas").click();
            await p.click(".cast");
          }
        }
      }
      if([12,13,15,16].includes(mode)){
        await b.waitForSelector(".showing .featured canvas");
        check(await b.locator(".piece:visible").count()===1,"発表中は作品を1枚だけ表示");
        check(!await a.isVisible(".instant-rematch"),"発表中の誤再戦を防止");
        await b.click("[data-cheer='8']");
        await b.waitForSelector(".show-banner .revealed");
        if(mode===12)await b.waitForSelector(".guess-list:has-text('りんご」◎')");
        await shot(b,"show-"+mode);
        await b.click(".skip-show");
        await a.waitForSelector(".showing");
        await b.click(".show-replay");
        await b.click(".skip-show");
        if(mode!==12)await a.click(".skip-show");
        if(mode===15)await b.waitForSelector(".prompt:has-text('全員一致')");
      }
      await a.waitForSelector(".rematch",{timeout:35000});
      if(mode===12)await a.waitForSelector(".prompt:has-text('5 / 5')");
      await b.waitForSelector(".phase-results");
      await b.locator(".piece").last().evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
      if(mode===12){
        await b.click(".pages button:last-child");
        check(await b.locator(".piece:visible").count()===2,"末尾の2作品を表示");
        await b.click(".pages button:first-child");
      }
      await shot(b,"result-"+mode);
      check(await b.locator(".piece:visible canvas").evaluateAll(list=>list.every(el=>el.clientHeight>0 && el.getBoundingClientRect().bottom<=innerHeight+1)),"種目"+mode+" スマホの作品表示");
      await a.waitForSelector(".instant-rematch");
      if(mode===12){
        await a.click(".next-ballot");
        for(const p of group){
          await p.waitForSelector(".ballot-choice select");
          await p.click(".party-panel .dismiss");
        }
      }else await a.click(".rematch");
      await a.waitForSelector(".lobby");
    }
    check(!errors.length,"新種目の画面エラーなし "+errors.join());
  }finally{await browser.close()}
}
