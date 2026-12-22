import { openBrowser, newPlayer, check, URL } from "./lib.mjs";

export async function run() {
  const browser = await openBrowser();
  const errors = [];
  try {
    const p = await newPlayer(browser, errors, "初回");
    await p.goto(URL);
    async function sizes(selector) {
      for (const [width,height] of [[320,568],[568,320],[390,844],[844,390],[768,1024],[1024,600],[1280,720],[360,640],[390,760],[844,340],[1920,1080]]) {
        await p.setViewportSize({width,height});
        const overflow = await p.locator(selector).evaluate(async el => {
          await document.fonts.ready;
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          const r = el.getBoundingClientRect();
          return Math.round(Math.max(el.scrollWidth-el.clientWidth,el.scrollHeight-el.clientHeight,r.right-innerWidth,r.bottom-innerHeight,-r.top,-r.left));
        });
        if (overflow>2) errors.push(selector+" "+width+"×"+height+" 超過 "+overflow+"px");
      }
    }
    await sizes(".title");
    for (const [button,dialog] of [[".open-atelier",".atelier"],[".open-records",".records"],[".to-challenge",".challenge"],[".to-daily",".daily"]]) {
      await p.click(button);
      await p.waitForTimeout(250);
      await sizes("dialog"+dialog);
      await p.click(dialog+" .dismiss");
    }
    await p.click(".open-howto");
    await sizes(".howto");
    await p.keyboard.press("Escape");
    await p.click(".to-solo");
    await sizes(".practice");
    await p.click(".practice canvas");
    await p.click(".practice .next");
    await p.click(".practice .next");
    const box = await p.locator(".practice canvas").boundingBox();
    await p.mouse.click(box.x+box.width*700/1536,box.y+box.height*350/1024);
    await p.click(".practice .next");
    check(await p.evaluate(()=>localStorage.getItem("oi.tutorial")==="done"),"初回練習を完了");
    await p.click(".practice .next");
    await sizes(".lobby");
    check(await p.inputValue('[data-k="cycles"]') === "3", "標準は3回");
    await p.selectOption('[data-k="cycles"]', "10");
    await p.click(".extras-open");
    await sizes(".extra-rules");
    await p.click(".extra-rules .dismiss");
    await p.click(".stage-pick");
    await p.selectOption(".stage-picker .world","5");
    await p.selectOption(".stage-picker .difficulty","3");
    await sizes(".stage-picker");
    await p.click(".apply-stage");
    await p.waitForFunction(() => document.querySelector(".stage-pick")?.textContent.includes("暮らしと工房・むずかしい"));
    await sizes(".lobby");
    await p.goto(URL);
    await p.click(".to-solo");
    await p.waitForSelector(".lobby");
    check(true,"次回から直接参加");
    await p.goto(URL);
    await p.click(".to-online");
    await p.click(".create");
    await p.waitForSelector(".big-code");
    const seat = () => p.evaluate(()=>JSON.parse(localStorage.getItem("oi.lastRoom")).playerId);
    const code = (await p.textContent(".big-code")).trim();
    await p.context().setOffline(true);
    await p.waitForSelector(".conn-bar:visible");
    await p.context().setOffline(false);
    await p.waitForSelector(".conn-bar",{state:"hidden"});
    check((await p.textContent(".big-code")).trim()===code && await p.isVisible(".player.me"),"待合室に自動復帰");
    for (const name of ["あお","あか"]) {
      const guest = await newPlayer(browser,errors,name);
      await guest.goto(URL);
      await guest.fill(".name",name);
      await guest.click(".to-online");
      await guest.fill(".code",code);
      await guest.click(".join");
      await guest.waitForSelector(".lobby");
    }
    await p.click(".start");
    await p.waitForSelector(".playing");
    const id = await seat();
    await p.context().setOffline(true);
    await p.waitForSelector(".conn-bar:visible");
    await p.context().setOffline(false);
    await p.waitForSelector(".conn-bar",{state:"hidden"});
    check(await seat()===id && await p.isVisible(".playing"),"回線復旧後に同じ席に復帰");
    check(!errors.length,"解像度別チェック "+errors.join(", "));
  } finally {
    await browser.close();
  }
}
