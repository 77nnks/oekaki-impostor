// 1人モード: CPUと交互に描く・見つけるを、結果まで進める。中継サーバーは使わない(?fast=1 で速い進行)。
import { openBrowser, newPlayer, shooter, check, drawLine, tapAt, URL } from "./lib.mjs";

export async function run() {
  const browser = await openBrowser();
  const errs = [];
  const shot = shooter("solo");
  try {
    const p = await newPlayer(browser, errs, "solo");
    await p.goto(`${URL}?fast=1`);
    await p.fill(".name", "ひとり");
    await p.click(".to-solo");
    await p.waitForSelector(".lobby .solo-lobby");
    check((await p.$$(".player")).length === 2, "自分とCPUが待合室にいる");
    check((await p.$$("select.setting[data-k=cpuLevel] option")).length === 3, "1人モードではCPUの強さを選べる");
    await p.click(".start");
    // 1ラウンド目: 自分が描く番
    await p.waitForSelector(".playing.drawer.step-memorize");
    await shot(p, "01-memorize");
    await p.waitForSelector(".playing.drawer.step-draw");
    await p.click(".brush[data-b=marker]");
    await p.click(".size[data-s='2']");
    await drawLine(p);
    await p.waitForFunction(() => Number(document.querySelector(".drawn-points")?.textContent) > 0);
    check(true, "描くと塗った分の点が出る");
    const before = Number(await p.textContent(".drawn-points"));
    await p.keyboard.press("e");
    check(await p.$eval(".brush[data-b=eraser]", (el) => el.classList.contains("on")), "E キーで消しゴムに切り替わる");
    await drawLine(p, [0.3, 0.4], [0.45, 0.45]);
    await p.waitForFunction((n) => Number(document.querySelector(".drawn-points")?.textContent) < n, before);
    check(true, "消しゴムで消すと点が減る");
    await shot(p, "02-draw");
    await p.waitForSelector(".playing.drawer.step-judge .judge-title");
    await shot(p, "03-judge-drawer");
    // 答え合わせは速い進行では2秒だけなので、出た瞬間に中身を読み取る
    const answer = await p.waitForFunction(
      () => {
        if (!document.querySelector(".playing.step-roundEnd .answer-table")) return null;
        return {
          chips: document.querySelectorAll(".cyc-chip").length,
          stampBar: document.querySelector(".stamp-bar") !== null,
        };
      },
      null,
      { timeout: 20000 },
    ).then((h) => h.jsonValue());
    await shot(p, "03b-answer");
    check(answer.chips === 2, "答え合わせに回ごとの結果が出る");
    check(!answer.stampBar, "1人モードではスタンプを出さない");
    // 2ラウンド目: 自分が見つける番
    await p.waitForSelector(".playing.finder.step-memorize", { timeout: 20000 });
    {
      const box = await p.locator("canvas.ink").boundingBox();
      await p.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5);
      check((await p.textContent(".memo-count")).trim() === "1", "覚える時間に自分用のメモの印を付けられる");
    }
    await p.waitForSelector(".playing.finder.step-draw .curtain");
    check(true, "見つける番では加筆中は絵が隠れる");
    await p.waitForSelector(".playing.finder.step-reveal");
    await tapAt(p);
    await p.waitForSelector(".playing.finder.step-reveal .acted");
    await shot(p, "04-reveal");
    await p.waitForSelector(".playing.finder.step-judge .judge-title");
    await shot(p, "05-judge-finder");
    await p.waitForSelector(".finale", { timeout: 30000 });
    check((await p.$$(".score-row")).length === 2, "結果に2人が並ぶ");
    check((await p.$$(".score-row .breakdown")).length === 2, "結果に点の内訳が出る");
    await shot(p, "06-finale");
    await p.click(".leave");
    await p.waitForSelector(".title");
    check(errs.length === 0, `画面のエラーなし ${errs.join(" / ")}`);
  } finally {
    await browser.close();
  }
}
