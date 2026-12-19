import { openBrowser, newPlayer, check, drawLine, URL } from "./lib.mjs";

export async function run() {
  const browser = await openBrowser();
  const errs = [];
  try {
    const A = await newPlayer(browser, errs, "A");
    const B = await newPlayer(browser, errs, "B");
    const C = await newPlayer(browser, errs, "C");
    for (const p of [A, B, C]) await p.goto(URL);
    await A.fill(".name", "えかきA");
    await A.click(".to-online");
    await A.click(".create");
    await A.waitForSelector(".big-code");
    const code = (await A.textContent(".big-code")).trim();
    check(/^[A-Z]{4}$/.test(code), `部屋コードが4文字 (${code})`);
    for (const [p, name] of [[B, "えかきB"], [C, "えかきC"]]) {
      await p.fill(".name", name);
      await p.click(".to-online");
      await p.fill(".code", p === B ? URL + "?room=" + code.toLowerCase() : code);
      await p.click(".join");
      await p.waitForSelector(".lobby");
    }
    await A.waitForFunction(() => document.querySelectorAll(".player").length === 3);
    await A.selectOption('[data-k="drawSec"]', "15");
    await A.waitForFunction(() => document.querySelector('[data-k="drawSec"]').value === "15");
    await A.selectOption('[data-k="revealSec"]', "10");
    await A.waitForFunction(() => document.querySelector('[data-k="revealSec"]').value === "10");
    await A.click(".extras-open");
    await A.selectOption(".match-mode", "1");
    await A.click(".apply-extras");
    await A.waitForSelector(".extras-open:has-text('描き手推理')");
    await A.click(".start");
    const pages = [A,B,C];
    await Promise.all(pages.map(p => p.waitForSelector(".drawer.step-draw")));
    await drawLine(A, [0.2, 0.3], [0.5, 0.3], 3);
    await A.click(".finish-draw");
    await A.waitForSelector(".acted:has-text('提出しました')");
    await Promise.all([B,C].map(p => p.click(".finish-draw")));
    for (let i = 0; i < 3; i++) {
      await A.waitForSelector(".step-reveal");
      const finders = [];
      for (const p of pages) {
        await p.waitForSelector(".step-reveal");
        if (await p.$(".guess")) finders.push(p);
      }
      check(finders.length === 2, "探す2人だけが描き手を予想できる");
      await Promise.all(finders.map(async p => {
        await p.selectOption(".guess", { index: 1 });
        await p.click(".tap-pass");
        await p.click(".like");
        await p.waitForSelector(".like:disabled");
      }));
    }
    await A.waitForSelector(".finale");
    check((await A.locator(".breakdown").allTextContents()).filter(t=>t.includes("♥2") && t.includes("推理")).length === 3, "全員の投票数・推理成績");
    check(!errs.length, `画面のエラーなし ${errs.join(" / ")}`);
  } finally {
    await browser.close();
  }
}
