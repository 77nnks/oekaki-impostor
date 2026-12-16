// 2人で部屋を作り、描く・見つけるを交互に結果まで進めて待合室に戻す。
// 中継サーバーは速い進行(npm run dev:server)で起動しておく。
import { openBrowser, newPlayer, shooter, check, drawLine, tapAt, URL } from "./lib.mjs";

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
    // 1ラウンド目: A が描き、B が見つける
    await A.waitForSelector(".playing.drawer.step-draw");
    await B.waitForSelector(".playing.finder.step-draw .curtain");
    await drawLine(A, [0.2, 0.3], [0.5, 0.3]);
    await A.waitForFunction(() => Number(document.querySelector(".drawn-points")?.textContent) > 0);
    await B.waitForSelector(".playing.finder.step-reveal");
    await shot(B, "02-reveal");
    await tapAt(B, [0.35, 0.3]); // A が描いた線の上
    await B.waitForSelector(".step-judge .judge-title");
    const title = (await B.textContent(".judge-title")).trim();
    check(title === "見破った!", `描いた所を指摘すると当たり (${title})`);
    await A.waitForSelector(".step-judge .judge-title");
    check((await A.textContent(".judge-title")).trim() === "見破られた!", "描いた人には見破られたと出る");
    await shot(A, "03-judge");
    // 2ラウンド目: 役が入れ替わる
    await B.waitForSelector(".playing.drawer", { timeout: 20000 });
    await A.waitForSelector(".playing.finder");
    check(true, "次のラウンドで描く人と見つける人が入れ替わる");
    await A.waitForSelector(".finale", { timeout: 30000 });
    await B.waitForSelector(".finale", { timeout: 30000 });
    check((await A.$$(".score-row")).length === 2, "結果に2人が並ぶ");
    await shot(A, "04-finale");
    await A.click(".rematch");
    await A.waitForSelector(".lobby");
    await B.waitForSelector(".lobby");
    check(true, "部屋主が待合室に戻せる");
    check(errs.length === 0, `画面のエラーなし ${errs.join(" / ")}`);
  } finally {
    await browser.close();
  }
}
