import { openBrowser, newPlayer, check, shooter, URL } from "./lib.mjs";

export async function run() {
  const browser = await openBrowser();
  const errors = [];
  try {
    const p = await newPlayer(browser,errors,"見破り挑戦");
    // 印を中央付近に置き、制限時間だけ仮想時計で進める。
    await p.addInitScript(() => { Math.random = () => .5; });
    await p.goto(URL);
    await p.click(".to-challenge");
    await p.waitForSelector(".challenge");
    for(const [width,height] of [[320,568],[568,320],[390,844],[1280,720]]) {
      await p.setViewportSize({width,height});
      check(await p.locator(".challenge").evaluate(el => el.scrollHeight<=el.clientHeight+1 && el.scrollWidth<=el.clientWidth+1), width+"の挑戦画面が収まる");
    }
    await shooter("challenge")(p,"intro");
    await p.clock.install();
    const next = p.locator(".challenge .advance");
    const canvas = p.locator(".challenge .ink");
    async function start() {
      await next.click();
      await p.waitForSelector(".mission:text('元の絵')");
      await p.clock.fastForward(7100);
      await p.waitForSelector(".challenge .tappable");
    }
    for(let i=0;i<5;i++) {
      await start();
      await canvas.click();
      await next.waitFor();
    }
    check(await p.evaluate(()=>localStorage.getItem("oi.challenge")==="700" && localStorage.getItem("oi.bond.cat")==="50"),"連続正解の加点・最高記録・仲良し度を保存する");
    await start();
    await p.clock.fastForward(15000);
    await next.waitFor();
    for(let i=0;i<2;i++){
      await start();
      await canvas.click({position:{x:25,y:80}});
    }
    check(await next.textContent()==="もう一度","時間切れと2回のミスで終了する");
    await next.click();
    check((await p.textContent(".run-stats")).includes("♥♥♥"), "再挑戦でライフが戻る");
    await p.keyboard.press("Escape");
    await p.waitForSelector(".challenge",{state:"detached"});
    await p.click(".open-atelier");
    await p.click("[data-slot=coat]");
    check(await p.isVisible('[data-item=stargazer].owned'),"星探しのマントを獲得する");
    check(!errors.length, errors.join(" / ") || "画面エラーなし");
  } finally { await browser.close(); }
}
