// 1人モードの相手を3人に増やし、スマホの大きさで最後まで遊ぶ。
import { openBrowser, newPlayer, shooter, check, drawLine, URL } from "./lib.mjs";

const SIZES = [[320, 568], [568, 320], [390, 844], [844, 390], [1280, 720]];

export async function run() {
  const browser = await openBrowser();
  const errors = [];
  const shot = shooter("rivals");
  try {
    const p = await newPlayer(browser, errors, "rivals");
    await p.addInitScript(() => localStorage.setItem("oi.tutorial", "skip"));
    await p.goto(`${URL}?fast=1`);
    await p.click(".to-solo");
    await p.waitForSelector(".solo-lobby");
    const players = () => p.locator(".player").count();
    check(await players() === 2 && await p.getAttribute('[data-rivals="1"]', "aria-pressed") === "true", "はじめは今までどおりCPU1人");
    for (const n of [3, 2, 3]) {
      await p.click(`[data-rivals="${n}"]`);
      await p.waitForSelector(`[data-rivals="${n}"][aria-pressed=true]`);
      check(await players() === n + 1, `相手を${n}人にできる`);
    }
    for (const [width, height] of SIZES) {
      await p.setViewportSize({ width, height });
      await shot(p, `lobby-${width}`);
      const out = await p.evaluate(() => [...document.querySelectorAll(".rivals button, .solo-lobby p, .player, .quick-start, .start")].filter((el) => el.checkVisibility()).filter((el) => {
        const r = el.getBoundingClientRect();
        return r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1;
      }).map((el) => el.className || el.textContent));
      check(!out.length, `${width}×${height}の待合室が収まる ${out}`);
    }
    await p.click(".leave");
    await p.click(".to-solo");
    await p.waitForSelector('[data-rivals="3"][aria-pressed=true]');
    check(await players() === 4, "選んだ人数を次も使う");
    await p.setViewportSize({ width: 390, height: 844 });
    await p.locator(".quick-start:visible, .start:visible").first().click();
    await p.waitForSelector(".playing.drawer.step-draw");
    await drawLine(p);
    await p.waitForSelector(".playing.drawer.step-judge .judge-title");
    await shot(p, "judge-drawer");
    for (let round = 0; round < 4; round++) {
      await p.waitForSelector(".step-roundEnd .skip-answer", { timeout: 30000 });
      await shot(p, `answer-${round}`);
      await p.click(".skip-answer");
      if (round === 3) break;
      await p.waitForSelector(".playing.finder.step-judge .judge-title", { timeout: 30000 });
      await shot(p, `judge-${round}`);
    }
    await p.waitForSelector(".finale");
    check(await p.locator(".score-row").count() === 4 && await p.locator(".podium .portrait").count() === 4, "4人の結果が並ぶ");
    await shot(p, "finale");
    check(!errors.length, errors.join(" / ") || "画面エラーなし");
  } finally { await browser.close(); }
}
