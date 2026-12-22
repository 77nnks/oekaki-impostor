// 初めて遊ぶ人の流れ: 招待で来た人の画面、待合室の1ページ目からの開始、ほかの種目の入口、同じ名前の見分けを確かめる。
import { devices } from "playwright";
import { openBrowser, shooter, check, URL } from "./lib.mjs";

const FORMS = {
  small: { viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true },
  phone: { ...devices["Pixel 7"] },
  landscape: { ...devices["Pixel 7 landscape"] },
  pc: { viewport: { width: 1280, height: 800 } },
};

/** 押す物がすべて画面の中にあるか */
const inside = (p, sel) => p.locator(sel).evaluateAll((els) => els.length > 0 && els.every((el) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
}));

async function open(browser, errs, label, form, url) {
  const p = await (await browser.newContext(form)).newPage();
  p.on("pageerror", (e) => errs.push(`[${label}] ${e.message}`));
  await p.goto(url);
  await p.waitForSelector(".title");
  await p.evaluate(() => localStorage.setItem("oi.tutorial", "done"));
  return p;
}

export async function run() {
  const browser = await openBrowser();
  const errs = [];
  const shot = shooter("first");
  try {
    for (const [k, form] of Object.entries(FORMS)) {
      // --- 部屋を作った人: 1人では始められず、2人目が来たら1ページ目から始められる ---
      const host = await open(browser, errs, `${k}-host`, form, `${URL}?fast=1`);
      await host.click(".to-online");
      await host.click(".create");
      await host.waitForSelector(".lobby .big-code");
      const code = (await host.textContent(".big-code")).trim();
      const go = k === "pc" ? ".start" : ".quick-start";
      check(await host.isVisible(go) && await host.isDisabled(go), `${k}: 1人のうちは始められない`);

      // --- 招待で来た人: 名前と参加だけが見える ---
      const guest = await open(browser, errs, `${k}-guest`, form, `${URL}?room=${code}`);
      await guest.waitForTimeout(700); // 開く動きが終わるのを待つ
      await shot(guest, `${k}-invite`);
      check(!(await guest.isVisible(".to-solo")) && !(await guest.isVisible(".to-online")), `${k}: 招待の画面にほかの遊び方を並べない`);
      check(await inside(guest, ".title-menu button, .title-menu .name"), `${k}: 招待の画面の押す物がすべて画面内に収まる`);
      check(await guest.locator(".join-invite").evaluate((el) => parseFloat(getComputedStyle(el).fontSize) >= 12), `${k}: 参加ボタンの文字が読める大きさ`);
      await guest.click(".join-invite");
      await guest.waitForSelector(".lobby");
      await host.waitForFunction(() => document.querySelectorAll(".lobby .player").length === 2);
      check((await host.textContent(".lobby")).includes("えかき2"), `${k}: 同じ名前の人に番号が付く`);
      await host.waitForFunction((s) => !document.querySelector(s).disabled, go);
      await shot(host, `${k}-lobby`);
      check(await inside(host, go), `${k}: はじめるボタンが画面内にある`);
      if (k !== "pc") check(await inside(host, ".turn-page"), `${k}: 設定へのボタンも並んで見える`);
      await host.click(go);
      await host.waitForSelector(".playing");
      check(true, `${k}: 設定を開かずに始められる`);
      await guest.context().close();
      await host.context().close();

      // --- 招待を断って、いつものメニューへ戻れる ---
      const other = await open(browser, errs, `${k}-other`, form, `${URL}?room=ABCD`);
      await other.click(".skip-invite");
      check(await other.isVisible(".to-solo") && !other.url().includes("room="), `${k}: 参加せずにメニューへ戻れる`);

      // --- タイトルから、しりとりなどの種目へ ---
      await other.click(".choose-game");
      await shot(other, `${k}-choose`);
      check(await inside(other, "[data-game]"), `${k}: 種目の入口がすべて画面内に収まる`);
      await other.click('[data-game="-2"]');
      await other.click(".create");
      await other.waitForSelector(".party-panel [data-mode]", { state: "visible" });
      await shot(other, `${k}-games`);
      check(true, `${k}: 部屋を作ると種目の一覧が開く`);
      await other.context().close();
    }
    check(errs.length === 0, `画面のエラーがない ${errs.join(" / ")}`);
  } finally {
    await browser.close();
  }
}
