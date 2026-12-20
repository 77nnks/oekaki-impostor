// スマホ用の画面: スマホの大きさで開き、招待リンクから部屋に入る・1人モードで描く・見つけるまでを確かめる。
import { devices } from "playwright";
import { openBrowser, newPlayer, shooter, check, drawLine, URL } from "./lib.mjs";

const PHONE = devices["Pixel 7"];

async function newPhone(browser, errs, label) {
  const ctx = await browser.newContext({ ...PHONE });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errs.push(`[${label}] ${e.message}`));
  p.on("console", (m) => {
    if (m.type() === "error" && !/WebSocket|Failed to load resource/.test(m.text())) errs.push(`[${label}] ${m.text()}`);
  });
  return p;
}

/** ページ全体がスクロールなしで収まるか */
const noOverflow = (p) => p.evaluate(() =>
  document.documentElement.scrollWidth <= innerWidth + 1 && document.documentElement.scrollHeight <= innerHeight + 1);

export async function run() {
  const browser = await openBrowser();
  const errs = [];
  const shot = shooter("mobile");
  try {
    // --- 招待リンク: PC で部屋を作り、スマホでリンクを開いて入る ---
    const host = await newPlayer(browser, errs, "host");
    await host.goto(URL);
    await host.fill(".name", "へや主");
    await host.click(".to-online");
    await host.click(".create");
    await host.waitForSelector(".lobby .big-code");
    const code = (await host.textContent(".big-code")).trim();
    check((await host.$(".share-link")) !== null, "待合室に招待リンクのボタンが出る");

    const phone = await newPhone(browser, errs, "phone");
    await phone.goto(`${URL}?room=${code}`);
    check(await phone.evaluate(() => document.documentElement.classList.contains("mobile")), "スマホの大きさではスマホ用の並びになる");
    check(await noOverflow(phone), "タイトルが画面内に収まる");
    await phone.waitForSelector(".join-invite");
    check((await phone.textContent(".join-invite")).includes(code), "招待リンクで開くと部屋コードつきの参加ボタンが出る");
    await phone.waitForFunction(() => document.querySelector(".masthead").getAnimations().length === 0);
    await shot(phone, "01-invite");
    await phone.fill(".name", "スマホ");
    await phone.click(".join-invite");
    await phone.waitForSelector(".lobby");
    await host.waitForFunction(() => document.querySelectorAll(".lobby .player").length === 2);
    check(true, "招待リンクから部屋に入れる");
    check(!(await phone.evaluate(() => location.search.includes("room="))), "入ったあとはアドレスから部屋コードが消える");
    check(await noOverflow(phone), "待合室が画面内に収まる");
    await shot(phone, "02-lobby");
    await phone.context().close();
    await host.context().close();

    // --- 1人モード: スマホで描く・見つける ---
    const p = await newPhone(browser, errs, "solo");
    await p.goto(`${URL}?fast=1`);
    await p.tap(".open-practice");
    await p.tap(".practice canvas");
    check(await p.isEnabled(".practice .next"), "練習の絵にタッチで加筆できる");
    check(await p.locator(".practice").evaluate((el) => el.scrollWidth <= el.clientWidth), "練習が画面内に収まる");
    await shot(p, "practice");
    await p.tap(".practice .dismiss");
    await p.fill(".name", "スマホ");
    await p.click(".to-solo");
    if (await p.isVisible(".practice .dismiss")) await p.click(".practice .dismiss");
    // 端末の描画速度によっては2秒ではタッチ操作が間に合わないため、公開は通常の最短設定で確認する。
    await p.tap(".turn-page");
    await p.selectOption('[data-k="revealSec"]', "10");
    await p.waitForSelector('[data-k="revealSec"] option[value="10"][selected]', { state: "attached" });
    await p.click(".start");
    await p.waitForSelector(".playing.drawer.step-draw");
    const width = await p.evaluate(() => window.innerWidth);
    const canvas = await p.locator("canvas.ink").boundingBox();
    check(canvas.x >= 0 && canvas.x + canvas.width <= width + 1 && canvas.width > width * 0.85, "絵が画面の幅いっぱいに収まる");
    const leave = await p.locator(".leave-game").boundingBox();
    const members = await p.locator(".members").boundingBox();
    check(leave.y + leave.height <= members.y, "操作ボタンと得点が別の段に並ぶ");
    const tools = await p.locator(".tools").boundingBox();
    check(tools.y >= canvas.y + canvas.height - 1, "描く道具は絵の下に並ぶ");
    check(await noOverflow(p), "対戦中の操作が画面内に収まる");
    await drawLine(p);
    await p.waitForFunction(() => Number(document.querySelector(".drawn-points")?.textContent) > 0);
    check(true, "スマホの画面でも描ける");
    await shot(p, "03-draw");
    await p.waitForSelector(".skip-answer", { timeout: 20000 });
    check(await noOverflow(p), "答え合わせと比較ボタンが画面内に収まる");
    await p.tap('[data-view="original"]');
    await p.waitForSelector('[data-view="original"][aria-pressed="true"]');
    await shot(p, "03b-answer");
    await p.tap(".skip-answer");
    // 2ラウンド目: 見つける番
    await p.waitForSelector(".playing.finder.step-reveal", { timeout: 30000 });
    // 最初はタッチ操作で指摘し、画面の保存は次の公開で行う。
    const ink = p.locator("canvas.ink.tappable");
    const box = await ink.boundingBox();
    const point = x => ink.tap({position:{x:box.width*x, y:box.height*.55}});
    const session=await p.context().newCDPSession(p);
    const touch=(type,...xs)=>session.send("Input.dispatchTouchEvent",{
      type,touchPoints:xs.map((x,id)=>({id,x:box.x+x*box.width,y:box.y+box.height*.55}))
    });
    await touch("touchStart",.4,.6);
    await touch("touchMove",.3,.7);
    await touch("touchEnd");
    check(await p.textContent(".zoom .reset")!=="1×","2本指で拡大");
    await p.tap(".zoom .reset");
    check((await p.textContent(".tap-count")).includes("0 / 5"),"ピンチで誤指摘しない");
    await point(.25);
    await point(.5);
    await point(.75);
    check((await p.textContent(".tap-count")).includes("3 / 5"),"3か所をタップして即登録");
    await touch("touchStart",.5);
    await touch("touchMove",.62);
    await touch("touchEnd");
    check((await p.textContent(".tap-count")).includes("3 / 5"),"指摘を移動しても数は維持");
    await point(.62);
    check((await p.textContent(".tap-count")).includes("2 / 5"),"丸を再タップで解除");
    await p.tap(".tap-undo");
    check((await p.textContent(".tap-count")).includes("1 / 5"),"最後の指摘だけ戻す");
    await point(.75);
    check(await noOverflow(p),"複数指摘の操作が画面に収まる");
    await p.tap(".tap-confirm:enabled");
    await p.waitForSelector(".playing.finder.step-judge .judge-title");
    check(true, "スマホの画面でも指摘できる");
    await p.waitForSelector(".playing.finder.step-reveal");
    await p.waitForSelector(".step-reveal.review");
    await p.tap("canvas.ink.tappable");
    check((await p.textContent(".tap-count")).includes("1 / 5"),"最終確認でも指摘を追加できる");
    await shot(p, "04-reveal");
    await p.waitForSelector(".finale", { timeout: 40000 });
    check(await noOverflow(p), "結果が画面内に収まる");
    await shot(p, "05-finale");
    await p.tap(".turn-page");
    await p.tap(".open-gallery");
    await p.waitForSelector(".save-png:enabled");
    check(await noOverflow(p), "スマホでアルバムが画面内に収まる");
    await shot(p, "06-gallery");
    await p.tap(".close-gallery");
    await p.tap(".open-records");
    check(await p.locator(".records").evaluate((el) => el.scrollWidth <= el.clientWidth), "スマホでも称号と履歴を確認できる");
    await shot(p, "07-records");

    if (errs.length) throw new Error(`画面のエラー:\n${errs.join("\n")}`);
    check(true, "画面のエラーなし");
  } finally {
    await browser.close();
  }
}
