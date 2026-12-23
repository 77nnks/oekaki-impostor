import {pickGame} from "./lib.mjs";
// 3〜4人の部屋が、スマホの縦持ち・横持ちでも画面内に収まるか。
// 人数が増えると得点欄や参加者の一覧が折り返すので、2人の確認だけでは見つからない崩れをここで止める。
import { openBrowser, newPlayer, shooter, check, drawLine, URL } from "./lib.mjs";

const SIZES = [[320, 568], [375, 667], [412, 839], [568, 320], [667, 375], [863, 360], [1280, 720]];

/** 画面からはみ出した分と、ほかの部品に隠れて押せないボタンを集める */
function inspect(buttons) {
  const bad = [];
  const over = Math.max(document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight);
  if (over > 2) bad.push(`超過${over}px`);
  for (const el of document.querySelectorAll(buttons)) {
    if (el.closest("details:not([open])") && el.tagName !== "SUMMARY") continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    if (!top || !el.contains(top)) bad.push(`「${el.textContent.trim().slice(0, 12)}」が押せない`);
  }
  return bad;
}

export async function run() {
  const browser = await openBrowser(), errors = [], shot = shooter("crowd");
  const problems = [];
  async function fits(p, label, buttons = "button:not(:disabled)") {
    for (const [width, height] of SIZES) {
      await p.setViewportSize({ width, height });
      await p.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      // 画面が切り替わる動き(下から6pxずれて入る)の途中を、はみ出しと数えない
      await p.evaluate(() => Promise.allSettled((document.querySelector(".arriving")?.getAnimations() ?? []).map((m) => m.finished)));
      const bad = await p.evaluate(inspect, buttons);
      if (bad.length) problems.push(`${label} ${width}×${height}: ${bad.join("、")}`);
      if (width === 863 || width === 412) await shot(p, `${label}-${width}`);
    }
  }
  try {
    const names = ["あおいそら", "しろくま", "みどりいろ", "きいろ"];
    const players = await Promise.all(names.map((n) => newPlayer(browser, errors, n)));
    const [a, b, c, d] = players;
    for (const [i, p] of players.entries()) {
      p.setDefaultTimeout(22000);
      await p.route(/\/art\/[a-f0-9]+\.webp$/, (r) => r.fulfill({ path: "art/images/" + r.request().url().split("/").pop(), headers: { "Access-Control-Allow-Origin": "*" } }));
      await p.goto(URL);
      await p.fill(".name", names[i]);
      await p.click(".to-online");
    }
    await a.click(".create");
    const code = (await a.textContent(".big-code")).trim();
    for (const p of [b, c, d]) {
      await p.fill(".code", code);
      await p.click(".join");
      await p.waitForSelector(".lobby");
    }
    await b.waitForFunction(() => document.querySelectorAll(".lobby .player").length === 4);

    // 待合室(通常)。縦に長い画面は一度に収まらなくてもよいが、ボタンは押せること
    await fits(b, "lobby");
    // 部屋主が種目を変えたら、ルールのページを開かなくても名前が分かる
    await a.click(".party-open");
    await a.click("[data-tab=games]");
    await pickGame(a,14);
    await b.waitForSelector(".turn-page:has-text('間違い探しバトルロイヤル')", { state: "attached" });
    await fits(b, "lobby-party");
    await a.click(".extras-open");
    await a.selectOption(".match-mode", "0");
    await a.click(".apply-extras");
    await b.waitForSelector(".turn-page:has-text('ルールを確認する')", { state: "attached" });
    await a.click("[data-preset='2']");
    await a.waitForFunction(() => document.querySelector("[data-k=drawSec]")?.value === "30");
    await a.click(".start");
    await b.waitForSelector(".step-memorize");
    // 絵の読み込み中は「絵を準備中…」が全体を覆うので、消えてから測る
    await b.waitForFunction(() => !document.querySelector(".art-loading"));
    await fits(b, "memorize");
    await b.waitForSelector(".step-draw", { timeout: 40000 });
    // 予想のボタンは、案内が出ている間も隠れない
    await Promise.all([fits(b, "wait"), fits(a, "draw")]);
    await a.setViewportSize({ width: 1280, height: 800 });
    await drawLine(a);
    await a.click(".finish-draw");
    await b.waitForSelector(".step-reveal");
    await b.waitForFunction(() => !document.querySelector(".art-loading"));
    await fits(b, "reveal");

    // 作品の一覧: 3枚を大きく並べ、結果で待つ人に案内を出す
    await Promise.all([b, c, d].map((p) => p.click(".leave-game")));
    await Promise.all([b, c, d].map((p) => p.click(".exit-game .confirm")));
    await a.setViewportSize({ width: 1280, height: 800 });
    await a.click(".leave-game");
    await a.click(".exit-game .confirm");
    await a.click(".to-online");
    await a.click(".create");
    const next = (await a.textContent(".big-code")).trim();
    for (const p of [b, c]) {
      await p.click(".to-online");
      await p.fill(".code", next);
      await p.click(".join");
      await p.waitForSelector(".lobby");
    }
    await a.click(".party-open");
    await a.click("[data-tab=games]");
    await pickGame(a,5);
    await a.waitForSelector(".extras-open:has-text('一筆入魂')");
    await a.click(".start");
    await Promise.all([a, b, c].map(async (p) => {
      await p.waitForSelector(".one-stroke");
      await p.waitForFunction(() => document.querySelector(".sheet canvas")?.getContext("2d").getImageData(0, 0, 1, 1).data[3]);
      await p.click(".sheet canvas");
    }));
    await b.waitForSelector("[data-vote]:enabled", { timeout: 40000 });
    await fits(b, "vote");
    for (const [width, height, least] of [[412, 839, 230], [863, 360, 230]]) {
      await b.setViewportSize({ width, height });
      const art = await b.locator(".piece canvas").first().evaluate((el) => el.getBoundingClientRect().width);
      check(art >= least, `3人の作品を ${width}×${height} でも大きく表示(幅${Math.round(art)}px)`);
    }
    await Promise.all([a, b, c].map((p) => p.locator("[data-vote]:enabled").first().click()));
    await b.waitForSelector(".phase-results, .workshop:has-text('表彰式')");
    check((await b.textContent(".workshop nav")).includes("一筆入魂 表彰式"), "表彰式に遊んだ種目の名前が出る");
    check((await b.textContent(".wait-next")).includes("あおいそら"), "部屋主以外には、だれが次へ進めるかが出る");
    check(!(await a.$(".wait-next")) && !!(await a.$(".rematch")), "部屋主には次へ進むボタンが出る");
    await fits(b, "result");
  } finally {
    await browser.close();
  }
  console.log(problems.join("\n"));
  check(!problems.length, "3〜4人でも画面内に収まり、ボタンが押せる");
  check(!errors.length, "画面エラーなし " + errors.join());
}
