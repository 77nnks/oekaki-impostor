import {pickGame} from "./lib.mjs";
import {openBrowser,newPlayer,shooter,check,URL} from "./lib.mjs";

export async function run(){
  const browser=await openBrowser(),errors=[],shot=shooter("creations");
  try{
    const a=await newPlayer(browser,errors,"主"),b=await newPlayer(browser,errors,"友");
    for(const p of [a,b]){
      await p.route(/\/art\/[a-f0-9]+\.webp$/,r=>r.fulfill({path:"art/images/"+r.request().url().split("/").pop(),headers:{"Access-Control-Allow-Origin":"*"}}));
      await p.goto(URL);
      await p.click(".to-online");
    }
    await b.setViewportSize({width:375,height:667});
    await a.click(".create");
    await b.fill(".code",await a.textContent(".big-code"));
    await b.click(".join");
    await b.waitForSelector(".lobby");
    for(const [mode,title] of [[8,"闇鍋"],[9,"モンタージュ"],[10,"注文の多い"]]){
      await a.click(".party-open");
      await a.click('[data-tab="games"]');
      await pickGame(a,mode);
      await a.waitForSelector(".extras-open:has-text('"+title+"')");
      if(mode===10){
        await a.selectOption('[data-k="drawSec"]',"15");
        await a.waitForSelector('[data-k="drawSec"] option[value="15"][selected]',{state:"attached"});
      }
      await a.click(".start");
      for(const p of [a,b]){
        await p.waitForSelector(".submit-art");
        await p.waitForFunction(()=>document.querySelector(".sheet canvas")?.getContext("2d").getImageData(0,0,1,1).data[3]);
        const sheet=p.locator(".sheet canvas");
        const box=await sheet.boundingBox();
        await p.mouse.move(box.x+box.width*.4,box.y+3);
        await p.mouse.down();
        await p.mouse.move(box.x+box.width*.6,box.y+box.height-3,{steps:6});
        await p.mouse.up();
        await p.waitForSelector(".back-line:enabled");
      }
      if(mode===9)check(await a.locator(".join-guide i").count()+await b.locator(".join-guide i").count()===1,"上半身と下半身の接続位置を表示");
      if(mode===10){
        check(await a.isDisabled(".submit-art"),"注文がそろうまで制作を続ける");
        await a.click(".zoom .plus");
        await a.waitForSelector('.order-ticket[data-count="4"]');
        check(await a.textContent(".zoom .reset")==="2×" && await a.isEnabled(".back-line"),"注文後もズームと履歴を維持");
      }else check(await a.textContent(".prompt")!==await b.textContent(".prompt"),"別々の担当を表示");
      await shot(b,"draw-"+mode);
      await Promise.all([a,b].map(p=>p.click(".submit-art")));
      if(mode===10){
        await Promise.all([a,b].map(p=>p.click("[data-vote]:enabled")));
      }
      await a.waitForSelector(".rematch");
      check(await b.locator(".piece .png").count()===(mode===10?2:1),title+"の完成作品を保存可能");
      await shot(b,"result-"+mode);
      await a.click(".rematch");
      await a.waitForSelector(".lobby");
    }
    check(!errors.length,"画面エラーなし "+errors.join());
  }finally{await browser.close()}
}
