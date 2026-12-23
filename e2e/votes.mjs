import {pickGame} from "./lib.mjs";
// 絵を直接押して選ぶ投票: ワードウルフ・うろ覚え選手権・無茶振り対決を3人で遊び、
// 選ぶ・選び直す・自分の作品は選べない・拡大しても誤って選ばない、を確かめる。
import { openBrowser, newPlayer, shooter, check, URL } from "./lib.mjs";

const SIZES = [[320, 568], [375, 667], [412, 839], [568, 320], [863, 360], [1280, 720]];

export async function run() {
  const browser = await openBrowser(), errors = [], shot = shooter("votes");
  try {
    const names = ["あお", "しろ", "あか"];
    const players = await Promise.all(names.map((n) => newPlayer(browser, errors, n)));
    const [a, b, c] = players;
    for (const [i, p] of players.entries()) {
      p.setDefaultTimeout(22000);
      await p.goto(URL);
      await p.fill(".name", names[i]);
      await p.click(".to-online");
    }
    await a.click(".create");
    const code = (await a.textContent(".big-code")).trim();
    for (const p of [b, c]) {
      await p.fill(".code", code);
      await p.click(".join");
      await p.waitForSelector(".lobby");
    }
    const art = (p, i) => p.locator(".piece").nth(i).locator("canvas");
    const marks = (p, i) => p.locator(".piece").nth(i).locator(".vote-marks b").allTextContents();

    for (const mode of [13, 16, 11]) {
      await a.click(".party-open");
      await a.click("[data-tab=games]");
      await pickGame(a,mode);
      await a.waitForFunction((word) => document.querySelector(".extras-open")?.textContent.includes(word), { 13: "うろ覚え", 16: "無茶振り", 11: "ウルフ" }[mode]);
      await a.click(".start");
      if (mode === 16) for (const p of players) await p.click("[data-dare='0']");
      await Promise.all(players.map(async (p) => {
        await p.waitForSelector(".submit-art");
        await p.waitForFunction(() => document.querySelector(".festival-sheet canvas")?.getContext("2d").getImageData(0, 0, 1, 1).data[3]);
        await p.click(".festival-sheet canvas");
        await p.waitForSelector(".back-line:enabled");
        await p.click(".submit-art");
      }));
      await Promise.all(players.map((p) => p.waitForSelector(".vote-slots")));
      check(await b.isDisabled(".cast"), `種目${mode}: 選ぶまで投票できない`);

      const own = await b.locator(".piece.own").evaluate((el) => [...el.parentElement.children].indexOf(el));
      const [first, second] = [0, 1, 2].filter((i) => i !== own);
      await art(b, own).click();
      check((await b.textContent(".prompt")).includes("自分の作品") && !(await marks(b, own)).length, "自分の作品は選べない");

      // 拡大ボタンでは選ばない
      await b.locator(".piece").nth(first).locator(".plus").click();
      await art(b, first).focus();
      await b.keyboard.down("Space");
      const box = await b.locator(".piece").nth(first).locator(".easel").boundingBox();
      await b.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
      await b.mouse.down();
      await b.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.4, { steps: 5 });
      await b.mouse.up();
      await b.keyboard.up("Space");
      check(!(await marks(b, first)).length, "スペースキーを押しながら動かしても選ばれない");
      await b.locator(".piece").nth(first).locator(".pan").click();
      await art(b, first).click();
      check(!(await marks(b, first)).length, "拡大と移動では選ばれない");
      await b.locator(".piece").nth(first).locator(".reset").click();

      await art(b, first).click();
      if (mode !== 11) {
        check(await b.isDisabled(".cast"), "1つ目だけでは投票できない");
        await art(b, second).click();
        check((await marks(b, first)).length === 1 && (await marks(b, second)).join() === "✓ 爆笑", "続けて押すと2つ目の票が入る");
        // 上の欄を押すと選び直せる。同じ絵に2票入れてもよい
        await b.click("[data-slot='0']");
        await art(b, second).click();
        check((await marks(b, second)).length === 2 && !(await marks(b, first)).length, "上の欄から選び直せる");
      } else {
        await art(b, second).click();
        check((await marks(b, second)).join() === "✓ ウルフ" && !(await marks(b, first)).length, "別の絵を押すと選び直せる");
      }
      for (const [width, height] of SIZES) {
        await b.setViewportSize({ width, height });
        const bad = await b.evaluate(() => [...document.querySelectorAll(".cast,[data-slot],.piece canvas,.leave-game")].filter((el) => {
          const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
          return r.top < -1 || r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || !el.contains(document.elementFromPoint(x, y));
        }).map((el) => el.className || el.tagName));
        check(!bad.length, `${width}×${height} で絵と投票が押せる ${bad.join()}`);
        if (width === 412 || width === 863 || width === 1280) await shot(b, `${mode}-${width}`);
      }
      await b.click(".cast");
      await b.waitForFunction(() => document.querySelector(".festival-actions")?.textContent.includes("投票済み"));
      for (const p of [a, c]) {
        for (const slot of await p.locator("[data-slot]").all()) {
          await slot.click();
          await p.locator(".piece.votable canvas").first().click();
        }
        await p.click(".cast");
      }
      if (mode === 11) {
        // 少数派が見破られたときだけ回答の時間が入る
        await a.waitForSelector(".phase-results, .phase-guess");
      }
      await a.waitForSelector(".phase-results", { timeout: 30000 });
      if (mode !== 11) await a.click(".skip-show");
      check(/票|点/.test(await a.locator(".piece footer").allTextContents().then((t) => t.join())), "票が結果に出る");
      if (mode !== 11) {
        await a.click(".rematch");
        await Promise.all(players.map((p) => p.waitForSelector(".lobby")));
      }
    }
    check(!errors.length, "投票の画面エラーなし " + errors.join());
  } finally {
    await browser.close();
  }
}
