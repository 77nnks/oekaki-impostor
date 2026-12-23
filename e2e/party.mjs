import {pickGame} from "./lib.mjs";
import {openBrowser,newPlayer,shooter,check,URL} from "./lib.mjs";
export async function run(){
  const browser=await openBrowser(),errors=[],shot=shooter("party");
  try {
    const a=await newPlayer(browser,errors,"主"),b=await newPlayer(browser,errors,"友");
    for(const p of [a,b]){
      p.setDefaultTimeout(22000);
      await p.route(/\/art\/[a-f0-9]+\.webp$/,r=>r.fulfill({path:"art/images/"+r.request().url().split("/").pop(),headers:{"Access-Control-Allow-Origin":"*"}}));
      await p.goto(URL);
      await p.click(".to-online");
    }
    await b.setViewportSize({width:375,height:667});
    await a.click(".create");
    await b.fill(".code",await a.textContent(".big-code"));
    await b.click(".join");
    await b.click(".party-ready");
    await a.waitForSelector(".players:has-text('✅')");
    await a.click(".party-open");
    await b.click(".party-open");
    await shot(a,"tour");
    await shot(b,"phone");
    for(const [width,height] of [[1280,720],[667,375],[375,667]]){
      await b.setViewportSize({width,height});
      for(const tab of ["tour","ballot","games","tempo","prompt","faves","park"]){
      await b.click('[data-tab="'+tab+'"]');
      check(await b.locator(".party-panel").evaluate(el=>el.scrollHeight<=el.clientHeight+1 && el.scrollWidth<=el.clientWidth+1),tab+" が "+width+"×"+height+" 内に収まる");
      }
    }
    await b.click('[data-tab="games"]');
    const favorite=b.locator(".game-grid [data-mode]").first();
    const id=await favorite.getAttribute("data-mode");
    await b.locator(".star-mode").first().click();
    await b.click('[data-tab="park"]');
    await b.click('[data-tab="games"]');
    await b.selectOption(".shelf-bar select","お気に入り");
    check(await favorite.getAttribute("data-mode")===id && await favorite.isDisabled(),"参加者のお気に入りを保持し、種目決定は部屋主に限定");
    await b.click(".star-mode");
    check(await b.locator(".star-mode").count()===0,"お気に入りを解除できる");
    for(const [i,p] of [a,b].entries()){
      await p.click('[data-tab="ballot"]');
      await p.selectOption(".ballot-choice select",String(12+i));
      await p.click(".ballot-choice button");
    }
    for(const p of [a,b])await p.waitForSelector(".roulette");
    const winner=p=>p.textContent(".roulette strong:last-child");
    check(await winner(a)===await winner(b),"同票時は全員同じ種目に決定");
    await b.click('[data-tab="park"]');
    await a.click('[data-tab="park"]');
    await b.click(".park");
    await a.waitForFunction(()=>[...document.querySelectorAll(".park div")].some(el=>el.style.left==="50%"));
    await b.click('[data-park="8"]');
    await a.waitForSelector(".stamp-pop");
    await shot(a,"park");
    await a.click('[data-tab="tour"]');
    await a.selectOption(".add-leg","6");
    await a.selectOption(".add-leg","5");
    await a.click(".set-tour");
    await a.waitForSelector(".start:has-text('ツアー')");
    await a.click(".start");
    for(let pass=0;pass<2;pass++){
      for(const p of [a,b]){
        await p.waitForSelector(".submit-art");
        await p.click(".sheet canvas");
        await p.click(".submit-art");
      }
      for(const p of [a,b]){
        await p.fill(".caption input","<猫>と犬");
        await p.click(".caption button");
      }
    }
    await a.waitForSelector(".prompt:has-text('<猫>と犬')");
    await shot(a,"chain");
    await a.click('[data-chain="1"]');
    await a.waitForSelector('[data-chain="1"][aria-pressed=true]');
    check(await b.locator('[data-chain="0"][aria-pressed=true]').count()===1,"伝言の見返しは個別");
    await a.click(".rematch");
    await Promise.all([a,b].map(async p=>{
      await p.waitForSelector(".one-stroke");
      await p.waitForFunction(()=>document.querySelector(".sheet canvas")?.getContext("2d").getImageData(0,0,1,1).data[3]);
      await p.click(".sheet canvas");
    }));
    await a.waitForSelector(".piece");
    await Promise.all([a,b].map(p=>p.click("[data-vote]:enabled")));
    await a.waitForSelector(".tour-board:has-text('総合結果')");
    await shot(b,"ranks");
    await a.click(".tour-board");
    check(await a.locator(".tour-ranking p").evaluateAll(ps=>ps.length===2 && ps.every(p=>/[36]点/.test(p.textContent))),"伝言完走と一筆の正解点を集計");
    await a.click(".tour-ranking .dismiss");
    await a.click(".rematch");
    await a.waitForSelector(".lobby");
    await a.click(".party-open");
    await a.click('[data-tab="games"]');
    await pickGame(a,7);
    await a.waitForSelector(".extras-open:has-text('協力探索')");
    await a.click(".start");
    await b.waitForSelector(".prompt:has-text('増えた星')");
    await b.waitForFunction(()=>document.querySelector(".sheet canvas")?.getContext("2d").getImageData(0,0,1,1).data[3]);
    await shot(b,"search");
    await b.locator(".sheet canvas").click({position:{x:3,y:3}});
    await a.waitForSelector("strong:has-text('♥4')");
    check(true,"スマホの探索がPC側のライフにも反映される");
    check(!errors.length,"パーティー画面エラーなし "+errors.join());
  } finally {await browser.close()}
}
