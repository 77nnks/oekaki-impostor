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
    await p.click(".open-practice");
    const canvas = p.locator(".practice canvas");
    const box = await canvas.boundingBox();
    await p.mouse.move(box.x + 50, box.y + 50);
    await p.mouse.down();
    await p.mouse.move(box.x + 175, box.y + 70, { steps: 8 });
    await p.mouse.up();
    check(/[1-9]/.test(await p.textContent(".practice .feedback")), "練習でも描いた面積が点になる");
    await p.click(".practice .undo");
    check(await p.isDisabled(".practice .next"), "練習の線を戻せる");
    await p.click(".practice .example");
    await shot(p, "practice-draw");
    await p.click(".practice .next");
    await p.click(".practice .next");
    await canvas.click();
    await p.click(".practice .next");
    check((await p.textContent(".practice .feedback")).includes("もう一度"), "外したときは練習を続けられる");
    await p.click(".practice .hint");
    await shot(p, "practice-find");
    const find = await canvas.boundingBox();
    await canvas.click({ position: { x: find.width * 700 / 1536, y: find.height * 350 / 1024 } });
    await p.click(".practice .next");
    check((await p.textContent(".practice .task")).includes("正解"), "加筆を指摘して練習を完了できる");
    await p.click(".practice .next");
    await p.click(".start");
    await p.click(".leave-game");
    await p.keyboard.press("Escape");
    await p.waitForSelector(".exit-game", { state: "detached" });
    await p.click(".leave-game");
    await p.click(".exit-game .confirm");
    await p.click(".open-records");
    check((await p.textContent(".records .games")) === "0", "練習・途中退出を戦績に含めない");
    await p.keyboard.press("Escape");
    await p.fill(".name", "のこる名前");
    await p.click(".to-online");
    await p.reload();
    await p.waitForSelector(".name");
    check((await p.inputValue(".name")) === "のこる名前", "名前が再読み込み後も残る");
    await p.click(".to-online");
    await p.waitForSelector(".code");
    await p.fill(".code", "ab1");
    await p.press(".code", "Enter");
    check((await p.inputValue(".code")) === "ab1" && await p.isVisible("#join-error .error"), "短いコードは入力を残してその場で案内");
    await p.fill(".code", "https://example.invalid/?room=ｚｚ%20ｚｚ");
    await p.press(".code", "Enter");
    await p.waitForSelector(".title .error", { timeout: 20000 });
    check(true, "存在しない部屋ではタイトルに戻って理由が出る");
    check((await p.$$(".title .code")).length === 1, "戻った画面でそのままコードを入れ直せる");
    check((await p.inputValue(".code")) === "ZZZZ", "リンクの全角・小文字・空白を直し、失敗時はコードを残す");
    await shot(p, "02-no-room");
    check(errs.length === 0, `画面のエラーなし ${errs.join(" / ")}`);
  } finally {
    await browser.close();
  }
}
