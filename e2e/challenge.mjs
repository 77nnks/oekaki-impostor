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
      if (i) continue;
      check(/「.+」発見！ ＋100点　図鑑に追加/.test(await p.textContent(".challenge .mission")), "見つけた落書きの名前が出て、図鑑に載る");
      const picture = () => p.locator(".challenge .art").evaluate((c) => c.toDataURL());
      const drawn = await picture();
      const swap = p.locator(".challenge .swap");
      await swap.click();
      check(await picture() !== drawn, "答え合わせで元の絵に切り替わる");
      await swap.click();
      check(await picture() === drawn, "もう一度押すと、増えたあとの絵に戻る");
      for (const [width, height] of [[320, 568], [568, 320], [390, 844], [844, 390], [1280, 720]]) {
        await p.setViewportSize({ width, height });
        check(await p.locator(".challenge").evaluate((el) => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1), width + "の答え合わせが収まる");
        await shooter("challenge")(p, `answer-${width}`);
      }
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
    check(await p.locator(".challenge .to-book").isHidden(), "出題中は図鑑のボタンを出さない");
    await p.keyboard.press("Escape");
    await p.waitForSelector(".challenge",{state:"detached"});
    // 図鑑: 残り1種類を見つけたら称号がもらえる
    await p.evaluate(async () => {
      const names = (await import("/src/spot.ts")).DOODLE_NAMES;
      const last = Object.keys(JSON.parse(localStorage.getItem("oi.doodles")))[0];
      localStorage.setItem("oi.doodles", JSON.stringify(Object.fromEntries(names.filter((n) => n !== last).map((n) => [n, 1]))));
    });
    await p.click(".to-challenge");
    check((await p.textContent(".challenge .to-book")) === "図鑑 21/22", "図鑑のボタンに集めた数が出る");
    await p.click(".challenge .to-book");
    check(await p.locator(".doodle-book li").count() === 22 && await p.locator(".doodle-book li:not(.found) b").textContent() === "？？？", "まだの落書きは名前を伏せる");
    for (const [width, height] of [[320, 568], [568, 320], [1280, 720]]) {
      await p.setViewportSize({ width, height });
      check(await p.locator(".doodle-book").evaluate((el) => el.scrollWidth <= el.clientWidth + 1), width + "の図鑑が横にはみ出さない");
      await shooter("challenge")(p, `book-${width}`);
    }
    await p.keyboard.press("Escape");
    await start();
    await canvas.click();
    check((await p.textContent(".challenge .mission")).includes("落書き博士"), "全種類そろうと称号が届く");
    await p.keyboard.press("Escape");
    await p.waitForSelector(".challenge",{state:"detached"});
    await p.click(".open-atelier");
    await p.click("[data-slot=title]");
    check(await p.locator("[data-item=doodler].owned").count() === 1, "称号をマイアトリエで使える");
    await p.click("[data-slot=coat]");
    check(await p.isVisible('[data-item=stargazer].owned'),"星探しのマントを獲得する");
    check(!errors.length, errors.join(" / ") || "画面エラーなし");
  } finally { await browser.close(); }
}
