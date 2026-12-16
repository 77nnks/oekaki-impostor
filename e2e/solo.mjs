// 1人モード: CPUと部屋を作り、結果まで進める。中継サーバーは使わない。
import { openBrowser, newPlayer, shooter, check, URL } from "./lib.mjs";

export async function run() {
  const browser = await openBrowser();
  const errs = [];
  const shot = shooter("solo");
  try {
    const p = await newPlayer(browser, errs, "solo");
    await p.goto(URL);
    await p.fill(".name", "ひとり");
    await p.click(".to-solo");
    await p.waitForSelector(".lobby .solo-lobby");
    check((await p.$$(".player")).length === 2, "自分とCPUが待合室にいる");
    await p.click(".start");
    await p.waitForSelector(".playing");
    await shot(p, "01-playing");
    await p.waitForSelector(".finale", { timeout: 15000 });
    check((await p.$$(".score-row")).length === 2, "結果に2人が並ぶ");
    await shot(p, "02-finale");
    await p.click(".leave");
    await p.waitForSelector(".title");
    check(errs.length === 0, `画面のエラーなし ${errs.join(" / ")}`);
  } finally {
    await browser.close();
  }
}
