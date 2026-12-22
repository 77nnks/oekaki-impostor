// 今日の挑戦: 5問を通して遊び、記録・連続日数・続きから・共有・画面を離れたときの止め方を確かめる。
import { openBrowser, newPlayer, check, shooter, URL } from "./lib.mjs";

export async function run() {
  const browser = await openBrowser();
  const errors = [];
  const shot = shooter("daily");
  try {
    const p = await newPlayer(browser, errors, "今日の挑戦");
    await p.addInitScript(() => {
      Object.defineProperty(navigator, "share", { value: undefined });
      Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text) => { window.copied = text; } } });
    });
    // 手元の中継サーバーには絵が入っていないので、リポジトリの絵を返す。最初の1回だけ失敗させる
    let broken = true;
    await p.route("**/art/*.webp", (route) => {
      if (broken) { broken = false; return route.abort(); }
      return route.fulfill({ path: "art/images/" + route.request().url().split("/").pop(), headers: { "access-control-allow-origin": "*" } });
    });
    await p.clock.install({ time: new Date("2026-12-22T03:00:00Z") });
    await p.goto(URL);
    await p.evaluate(() => localStorage.setItem("oi.daily", JSON.stringify({ "2026-12-20": [2, 2, 2, 2, 2], "2026-12-21": [2, 1, 0, 2, 2] })));
    await p.reload();
    check((await p.textContent(".to-daily")).includes("2日連続中"), "タイトルに連続日数が出る");
    await shot(p, "title");
    const spots = await p.evaluate(async () => (await import("/src/today.ts")).questions("2026-12-22").map((q) => q.spot));
    const next = p.locator(".daily .advance");
    const mission = p.locator(".daily .mission");
    const open = async () => { await p.click(".to-daily"); await p.waitForSelector(".daily-card"); };
    async function start() {
      await next.click();
      await p.waitForSelector(".daily .mission:text('元の絵')");
      await p.clock.fastForward(7100);
      await p.waitForSelector(".daily .tappable");
    }
    async function tap(i, off = false) {
      const box = await p.locator(".daily .ink").boundingBox();
      const { x, y } = spots[i];
      await p.mouse.click(box.x + box.width * (off ? (x > 768 ? .05 : .95) : x / 1536), box.y + box.height * y / 1024);
    }
    await open();
    await shot(p, "intro");
    await next.click();
    await p.waitForSelector(".daily .mission:text('読み込めません')");
    check(await p.evaluate(() => !JSON.parse(localStorage.getItem("oi.daily"))["2026-12-22"]), "絵を読み込めないときは記録せず、読み込み直せる");
    await start();
    await shot(p, "find");
    await tap(0);
    check((await mission.textContent()).includes("＋2点"), "1回目で当てると2点");
    await start();
    await tap(1, true);
    check((await mission.textContent()).includes("あと1回"), "外しても、もう1回タップできる");
    await tap(1);
    check((await mission.textContent()).includes("＋1点"), "2回目で当てると1点");
    await p.keyboard.press("Escape");
    await p.waitForSelector(".daily", { state: "detached" });
    check((await p.textContent(".to-daily")).includes("あと3問"), "途中でやめても、終えた問題は残る");
    await open();
    // 絵の読み込み中に画面を離れた場合
    await p.evaluate(() => Object.defineProperty(document, "hidden", { value: true, configurable: true }));
    await p.click(".daily .advance");
    await p.waitForSelector(".daily .mission:text('止めました')");
    await p.evaluate(() => Object.defineProperty(document, "hidden", { value: false, configurable: true }));
    check(true, "読み込み中に画面を離れていたら、始めずに止まる");
    await start();
    await tap(2, true);
    await p.evaluate(() => {
      Object.defineProperty(document, "hidden", { value: true, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      Object.defineProperty(document, "hidden", { value: false, configurable: true });
    });
    await p.clock.fastForward(30000);
    check((await next.textContent()) === "この問題をやり直す", "画面を離れると止まり、時間切れにならない");
    await start();
    check((await mission.textContent()).includes("あと1回"), "やり直しても、外した1回は戻らない");
    await p.clock.fastForward(15000);
    await p.waitForSelector(".daily .mission:text('正解は')");
    check(true, "時間切れは0点");
    for (const i of [3, 4]) { await start(); await tap(i); }
    check((await mission.textContent()).includes("三日坊主やぶり"), "3日続けると称号が届く");
    await shot(p, "answer");
    await next.click();
    await shot(p, "result");
    for (const [width, height] of [[320, 568], [568, 320], [390, 844], [844, 390], [1280, 720]]) {
      await p.setViewportSize({ width, height });
      const over = await p.evaluate(() => [".daily", ".daily-card > div"].map((s) => document.querySelector(s)).filter((el) =>
        el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1).map((el) => el.className));
      await shot(p, `result-${width}`);
      check(!over.length, `${width}×${height}の結果が収まる ${over}`);
    }
    await p.click(".daily .share");
    const text = await p.evaluate(() => window.copied);
    check(text.includes("12/22\n🟢🟡🔴🟢🟢 7/10点\n🔥3日連続\nhttp"), "結果を文章で送れる");
    await p.click(".daily .dismiss");
    check((await p.textContent(".to-daily.done")).includes("7/10点"), "終わった日は点が出る");
    await open();
    check(await p.isVisible(".daily .share") && (await next.textContent()) === "今日のお題を描く", "同じ日は遊び直せず、結果を見返せる");
    await next.click();
    await p.waitForSelector(".diary .sheet canvas");
    check(await p.locator("dialog.daily").count() === 0, "終わったら、そのまま今日のお題へ進める");
    await p.click(".diary .dismiss");
    await open();
    await p.keyboard.press("Escape");
    await p.click(".open-atelier");
    await p.click("[data-slot=title]");
    check(await p.locator("[data-item=daily3].owned").count() === 1, "称号をマイアトリエで使える");
    await p.keyboard.press("Escape");
    await p.clock.setFixedTime(new Date("2026-12-22T15:00:01Z"));
    await p.reload();
    check((await p.textContent(".to-daily")).includes("3日連続中"), "日本時間の0時に次の日の問題になる");
    check(!errors.length, errors.join(" / ") || "画面エラーなし");
  } finally { await browser.close(); }
}
