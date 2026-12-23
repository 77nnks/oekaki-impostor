import {openBrowser,newPlayer,shooter,check,URL} from "./lib.mjs";

async function draw(p) {
  const canvas=p.locator(".sheet canvas").first();
  await canvas.waitFor();
  await p.waitForFunction(()=>document.querySelector(".sheet canvas")?.getContext("2d").getImageData(0,0,1,1).data[3]);
  await canvas.evaluate(el=>Promise.all(
    el.closest(".free-draw, .workshop").getAnimations().map(animation=>animation.finished)
  ));
  const {x,y,width,height}=await canvas.boundingBox();
  await p.mouse.move(x+.2*width,y+.4*height);
  await p.mouse.down();
  await p.mouse.move(x+.7*width,y+.6*height,{steps:10});
  await p.mouse.up();
  await p.waitForSelector(".back-line:enabled");
}

export async function run(){
  const browser=await openBrowser(), errors=[], shot=shooter("workshop");
  try {
    const a=await newPlayer(browser,errors,"A"), b=await newPlayer(browser,errors,"B");
    const players=[a,b];
    for(const p of players) {
      p.setDefaultTimeout(12000);
      await p.route(/\/art\/[a-f0-9]+\.webp$/, route=>route.fulfill({
        path:"art/images/"+route.request().url().split("/").pop(),
        headers:{"Access-Control-Allow-Origin":"*"}
      }));
      await p.goto(URL);
    }
    await b.setViewportSize({width:390,height:844});
    await a.click(".choose-game");
    await shot(a,"modes");
    await a.click('[data-game="-1"]');
    const pixels=()=>a.locator(".sheet canvas").evaluate(canvas=>canvas.toDataURL());
    await a.waitForFunction(()=>document.querySelector(".sheet canvas")?.getContext("2d").getImageData(0,0,1,1).data[3]);
    const blank=await pixels();
    await draw(a);
    const drawing=await pixels();
    check(drawing!==blank,"白紙に線を描ける");
    await a.click(".wipe");
    await a.click(".back-line");
    await a.click(".forward-line");
    await a.click(".back-line");
    check(await pixels()===drawing,"全消去・戻す・やり直し後に元の絵が戻る");
    await a.selectOption(".sketch-tool","rect");
    await draw(a);
    await a.selectOption(".sketch-tool","fill");
    await a.click(".swatches button:nth-child(2)");
    await a.click(".sheet canvas");
    await a.selectOption(".sketch-tool","sample");
    await a.click(".sheet canvas");
    check(await a.inputValue(".kit input[type=color]")==="#ee515b","四角の内側を塗りスポイトで取得");
    await a.click(".back-line");
    await a.click(".back-line");
    check(await pixels()===drawing,"塗りと四角を別々に戻せる");
    await a.selectOption(".sketch-tool","ellipse");
    await draw(a);
    await a.selectOption(".sketch-tool","line");
    await draw(a);
    const shaped=await pixels();
    await a.click(".save");
    await a.waitForSelector(".free-draw [role=status]:has-text('保存済み')");
    await a.click(".wipe");
    check(await pixels()===blank,"全消去で白紙に戻る");
    a.once("dialog",dialog=>dialog.accept());
    await a.click(".load");
    await a.waitForFunction(expected=>document.querySelector(".sheet canvas").toDataURL()===expected,shaped);
    check(true,"読み込んだ絵が保存前の全画素と一致");
    await a.click(".movie");
    const [download]=await Promise.all([a.waitForEvent("download"),a.click(".png")]);
    check(download.suggestedFilename().endsWith(".png"),"アトリエで保存、読込、PNG出力");
    for(const [width,height] of [[1280,800],[375,667],[667,320]]){
      await a.setViewportSize({width,height});
      await a.waitForTimeout(250);
      await shot(a,"desk-"+width);
      check(await a.evaluate(()=>[...document.querySelectorAll(".free-draw button:not([hidden]),.sheet canvas")].every(el=>{
        const r=el.getBoundingClientRect();
        return r.bottom<=innerHeight+1 && r.right<=innerWidth+1 && r.width>0 && r.height>0;
      })),width+"pxの画面に収まる");
    }
    await a.setViewportSize({width:1280,height:800});
    await a.click(".free-draw .dismiss");
    await a.click(".choose-game");
    await a.click('[data-game="3"]');
    await a.click(".create");
    await a.waitForSelector(".extras-open:has-text('大喜利')");
    await b.click(".to-online");
    await b.fill(".code",await a.textContent(".big-code"));
    await b.click(".join");
    await b.waitForSelector(".lobby");
    for(const relay of [false,true]){
      if(relay) {
        await a.click(".extras-open");
        await a.selectOption(".match-mode","4");
        await a.click(".apply-extras");
        await a.waitForSelector(".extras-open:has-text('リレー')");
      }
      await a.click(".start");
      await a.waitForSelector(".submit-art");
      const secrets=relay?[]:await Promise.all(players.map(async p=>(await p.textContent(".prompt")).match(/秘密の絵「(.+?)」/)[1]));
      await a.waitForFunction(track=>performance.getEntriesByType("resource").some(r=>r.name.includes(track)),relay?"baton":"punchline");
      for(let i=0;i<(relay?2:1);i++){
        await Promise.all(players.map(draw));
        await shot(a,"draw-"+relay+i);
        await a.click(".submit-art");
        await a.waitForSelector(".workshop:has-text('提出済み')");
        await b.click(".submit-art");
        await a.waitForSelector(".workshop:not(:has-text('提出済み'))");
      }
      await a.waitForSelector(".piece");
      await a.click("[data-cheer='1']");
      if(!relay){
        await a.waitForSelector("[data-vote]:enabled",{timeout:30000});
        await Promise.all(players.map(async(p,i)=>{
          await p.selectOption(".guess-choice",{label:secrets[1-i]});
          await p.selectOption(".duo-medal","4");
          await p.click("[data-vote]:enabled");
        }));
      }
      await a.waitForSelector(".rematch",{timeout:30000});
      await a.locator(".piece canvas").last().click();
      await a.click(".pin-picker button:first-child");
      await b.waitForSelector(".piece:last-child .art-cheer");
      check(await b.locator(".piece:first-child .art-cheer").count()===0,"タップした作品だけに拍手が届く");
      await b.click(".open-night");
      const rows=b.locator(".night-board tbody tr");
      check(await rows.count()===2 && await rows.first().locator("td").nth(1).textContent()===(relay?"2":"1"),"今夜の戦績が再戦後も続く");
      await b.click(".make-night");
      await b.waitForSelector(".save-night:enabled");
      check(!await b.isChecked(".souvenir input"),"記念画像の名前は初期状態で非表示");
      await b.check(".souvenir input");
      await b.waitForSelector(".save-night:enabled");
      await shot(b,"souvenir");
      const [download]=await Promise.all([b.waitForEvent("download"),b.click(".save-night")]);
      check(download.suggestedFilename().endsWith(".png") && !await download.failure(),"記念画像をPNGで保存");
      await b.click(".souvenir .dismiss");
      await b.click(".night-board .dismiss");
      await shot(a,"result-"+relay);
      await shot(b,"mobile-"+relay);
      check(await b.evaluate(()=>[...document.querySelectorAll(".piece canvas,.piece .movie")].every(el=>{
        const r=el.getBoundingClientRect();
        return r.height>0 && r.bottom<=innerHeight && r.right<=innerWidth;
      })), "スマホでも作品と再生が画面内にある");
      check(await a.locator(relay?".piece .movie":".piece.gold").count()===2,relay?"合作を再生できる":"両者が正解した絵を強調");
      if(!relay)check(await a.textContent(".prompt")==="ふたりとも正解！","正解者を見出しに表示");
      if(!relay)check(await a.locator(".piece.gold:has-text('天才賞')").count()===2,"相手が贈った賞を表示");
      await a.click(".rematch");
      await a.waitForSelector(".lobby");
    }
    check(!errors.length,"画面エラーなし "+errors.join("/"));
  }finally{await browser.close();}
}
