import { openBrowser, newPlayer, shooter, check, URL } from "./lib.mjs";

export async function run() {
  const browser = await openBrowser();
  const errors = [];
  const shot = shooter("settings");
  try {
    const p = await newPlayer(browser, errors, "設定");
    // 音源のロードだけでなく再生位置が進むことも調べる。
    await p.addInitScript(() => {
      const Audio = window.Audio;
      window.audioPlayers = [];
      Object.defineProperty(window, "music", { get: () => window.audioPlayers.find(player => player.loop) });
      window.Audio = class extends Audio {
        constructor(...args) { super(...args); window.audioPlayers.push(this); }
      };
    });
    await p.goto(URL);
    await p.keyboard.press("Escape");
    await p.waitForSelector(".preferences");
    await p.click(".listen"); // Escだけではブラウザが音声再生を許可しない場合がある
    await p.waitForFunction(() => window.music?.currentTime > 0);
    check(await p.evaluate(() => window.music.loop && window.music.src.includes("palette")), "最初の操作でタイトル曲をループ再生する");
    for (const track of ["cloud", "clue", "palette"]) {
      await p.selectOption(".music-choice", track);
      await p.waitForFunction(t => window.music.currentSrc.includes(t) && window.music.currentTime > 0, track);
      check(true, `曲を切り替えて再生できる（${track}）`);
    }
    await p.fill('[name="music"]', "0");
    check(await p.evaluate(() => window.music.paused), "BGMをゼロにすると停止する");
    await p.fill('[name="music"]', "42");
    await p.fill('[name="effects"]', "28");
    await p.fill('[name="voice"]', "52");
    await p.click(".listen");
    await shot(p, "01-music");
    await p.click('[data-tab="screen"]');
    await p.selectOption(".window-size", "1024");
    await p.check('[name="motion"]');
    await p.uncheck('[name="stamps"]');
    await p.uncheck('[name="tension"]');
    await p.keyboard.press("Escape");
    await p.waitForSelector(".preferences", {state:"detached"});
    await p.reload();
    await p.click(".open-menu");
    check(await p.inputValue('[name="music"]') === "42" && await p.inputValue('[name="effects"]') === "28" &&
      await p.inputValue('[name="voice"]') === "52", "音量を個別に保存する");
    check(!await p.isChecked('[name="tension"]'), "公開中の演出のオン/オフを保存する");
    await p.click('[data-tab="screen"]');
    check((await p.locator("#app").boundingBox()).width === 1024 && !await p.isChecked('[name="stamps"]') &&
      await p.isChecked('[name="motion"]'), "表示幅と演出の設定を保存する");
    await shot(p, "02-display");
    if (await p.evaluate(() => document.fullscreenEnabled)) {
      await p.check('[name="full"]');
      await p.waitForFunction(() => !!document.fullscreenElement);
      await p.uncheck('[name="full"]');
      await p.waitForFunction(() => !document.fullscreenElement);
      check(true, "全画面に切り替えて元の表示に戻せる");
    }
    await p.click(".guide");
    await p.keyboard.press("Escape");
    check(!await p.$(".howto-overlay,dialog[open]"), "遊び方のEscでは設定を重ねずに閉じる");
    for (const [w,h] of [[320,568],[375,667],[390,844],[568,320],[667,375],[844,390],[1024,620],[1024,700],[1280,720]]) {
      await p.setViewportSize({width:w,height:h});
      for (const button of [".open-menu",".open-atelier",".open-records",".open-howto",".open-practice"]) {
        await p.click(button);
        await p.waitForSelector("dialog[open], .howto");
        check(await p.evaluate(() => {
          const panel = document.querySelector("dialog[open], .howto");
          const root = document.documentElement;
          return root.scrollHeight <= innerHeight+1 && root.scrollWidth <= innerWidth+1 &&
            panel.scrollHeight <= panel.clientHeight+1 && panel.scrollWidth <= panel.clientWidth+1;
        }), `${w}×${h} で ${button} が画面内に収まる`);
        await p.keyboard.press("Escape");
        await p.waitForSelector("dialog[open], .howto", {state:"detached"});
      }
    }
    check(!errors.length, `設定画面のエラーなし ${errors.join(" / ")}`);
  } finally { await browser.close(); }
}
