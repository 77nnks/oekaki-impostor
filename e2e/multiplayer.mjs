// 2人で部屋を作り、結果まで進めて待合室に戻す。
import { openBrowser, newPlayer, shooter, check, URL } from "./lib.mjs";

export async function run() {
  const browser = await openBrowser();
  const errs = [];
  const shot = shooter("multi");
  try {
    const A = await newPlayer(browser, errs, "A");
    const B = await newPlayer(browser, errs, "B");
    await A.goto(URL);
    await B.goto(URL);
    await A.fill(".name", "えかきA");
    await A.click(".to-online");
    await A.click(".create");
    await A.waitForSelector(".big-code");
    const code = (await A.textContent(".big-code")).trim();
    check(/^[A-Z]{4}$/.test(code), `部屋コードが4文字 (${code})`);
    await B.fill(".name", "えかきB");
    await B.click(".to-online");
    await B.fill(".code", code);
    await B.click(".join");
    await B.waitForSelector(".lobby");
    await A.waitForFunction(() => document.querySelectorAll(".player").length === 2);
    check((await B.$(".start")) === null, "部屋主以外には「はじめる」が出ない");
    await shot(A, "01-lobby");
    await A.click(".start");
    await A.waitForSelector(".playing");
    await B.waitForSelector(".playing");
    await A.waitForSelector(".finale", { timeout: 15000 });
    await B.waitForSelector(".finale", { timeout: 15000 });
    check((await A.$$(".score-row")).length === 2, "結果に2人が並ぶ");
    await shot(A, "02-finale");
    await A.click(".rematch");
    await A.waitForSelector(".lobby");
    await B.waitForSelector(".lobby");
    check(true, "部屋主が待合室に戻せる");
    check(errs.length === 0, `画面のエラーなし ${errs.join(" / ")}`);
  } finally {
    await browser.close();
  }
}
