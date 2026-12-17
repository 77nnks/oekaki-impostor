// タイトル画面: 表示、名前が残ること、存在しない部屋に入ろうとするとタイトルに戻って理由が出ること。
import { openBrowser, newPlayer, shooter, check, URL } from "./lib.mjs";

export async function run() {
  const browser = await openBrowser();
  const errs = [];
  const shot = shooter("nav");
  try {
    const p = await newPlayer(browser, errs, "nav");
    await p.goto(URL);
    await p.waitForSelector(".title h1");
    check((await p.textContent(".title h1")).includes("お絵描きインポスター"), "タイトルが出る");
    await shot(p, "01-title");
    check((await p.$$(".howto-btn.new")).length === 1, "はじめては遊び方のボタンが目立つ");
    await p.click(".open-howto");
    await p.waitForSelector(".howto-overlay .howto-step");
    check((await p.$$(".howto-step img")).length === 4, "遊び方に4つの場面が絵つきで出る");
    await shot(p, "01b-howto");
    await p.click(".howto .close-howto.primary");
    check((await p.$$(".howto-overlay")).length === 0, "遊び方を閉じられる");
    check((await p.$$(".howto-btn.new")).length === 0, "一度見たら遊び方のボタンは普通に戻る");
    await p.fill(".name", "のこる名前");
    await p.click(".to-online");
    await p.reload();
    await p.waitForSelector(".name");
    check((await p.inputValue(".name")) === "のこる名前", "名前が再読み込み後も残る");
    await p.click(".to-online");
    await p.waitForSelector(".code");
    await p.fill(".code", "ZZZZ");
    await p.click(".join");
    await p.waitForSelector(".title .error", { timeout: 20000 });
    check(true, "存在しない部屋ではタイトルに戻って理由が出る");
    check((await p.$$(".title .code")).length === 1, "戻った画面でそのままコードを入れ直せる");
    await shot(p, "02-no-room");
    check(errs.length === 0, `画面のエラーなし ${errs.join(" / ")}`);
  } finally {
    await browser.close();
  }
}
