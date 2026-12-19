import { openBrowser, newPlayer, shooter, check, URL } from "./lib.mjs";

export async function run() {
  const browser = await openBrowser();
  const errs = [];
  const shot = shooter("atelier");
  try {
    const p = await newPlayer(browser, errs, "atelier");
    await p.goto(URL);
    await p.fill(".name", "みけ");
    await p.click(".open-atelier");
    check(await p.locator(".item-grid .owned").count() === 3, "最初は3体から選べる");
    await p.click('[data-item="dragon"]');
    check(await p.isDisabled(".apply-look") && (await p.textContent(".item-help")).includes("30"), "未解放のキャラは試着のみ");
    await p.click('[data-item="bunny"]');
    await p.click('[data-slot="hat"]');
    await p.click('[data-item="bow"]');
    check(await p.isDisabled(".apply-look"), "ポイントが足りないと交換できない");
    await p.click(".revert");
    await p.click(".apply-look");
    check(await p.inputValue(".name") === "みけ", "着替えても入力中の名前を残す");
    await p.evaluate(() => {
      const old = { games: 1, wins: 0, best: 10, hits: 0, awards: [], recent: [] };
      localStorage.setItem("oi.records.solo", JSON.stringify(old));
      localStorage.setItem("oi.records.online", JSON.stringify({ ...old, games: 4 }));
    });
    await p.reload();
    await p.waitForSelector('.open-atelier [data-body="bunny"]');
    await p.click(".open-atelier");
    check(await p.isVisible('[data-item="fox"].owned'), "旧版の戦績を合算してキツネが解放される");
    await shot(p,"01-collection");
    await p.click('[data-item="fox"]');
    await p.click('[data-slot="hat"]');
    await p.click('[data-item="bow"]');
    await p.click(".apply-look");
    check((await p.textContent(".balance")).includes("500"), "交換確認中は未消費");
    await p.click(".apply-look");
    check((await p.textContent(".balance")).includes("400"), "確定時にだけ交換分を消費");
    await p.click('[data-slot="face"]');
    await p.click('[data-item="round"]');
    await p.click('[data-slot="coat"]');
    await p.click('[data-item="apron"]');
    await p.click('[data-slot="hand"]');
    await p.click('[data-item="brush"]');
    await shot(p,"02-equipped");
    await p.click(".apply-look");
    await p.reload();
    await p.waitForSelector('.open-atelier [data-body="fox"][data-hat="bow"]');
    await p.setViewportSize({ width: 375, height: 760 });
    await p.click(".open-atelier");
    check((await p.textContent(".balance")).includes("400"), "ポイントと装備を再読み込み後も保持");
    await p.click('[data-slot="hat"]');
    await p.click('.atelier .pager button:first-child');
    check(await p.isVisible('[data-item="beret"]'), "一覧を前のページに戻せる");
    await p.click('.atelier .pager button:last-child');
    check(await p.isVisible('[data-item="bow"].owned'), "交換した装備を保持");
    await shot(p,"03-mobile");
    for (const width of [320, 375, 768, 1024]) {
      await p.setViewportSize({ width, height: 720 });
      check(await p.locator(".atelier").evaluate((el) => el.scrollWidth <= el.clientWidth + 1), `幅${width}でアトリエが収まる`);
    }
    await p.keyboard.press("Escape");
    await p.click(".to-solo");
    if (await p.isVisible(".practice .dismiss")) await p.click(".practice .dismiss");
    await p.waitForSelector('.player.me [data-body="fox"][data-hat="bow"]');
    check(errs.length === 0, `画面のエラーなし ${errs.join(" / ")}`);
  } finally {
    await browser.close();
  }
}
