// 記録の引き継ぎ: リンクを作り、別の端末で見比べて受け取り、元に戻す。貼り付け、切れたリンク、各画面の大きさも確かめる。
import { openBrowser, newPlayer, check, shooter, URL } from "./lib.mjs";

const SIZES = [[320, 568], [568, 320], [390, 844], [844, 390], [768, 1024], [1280, 720]];

async function fits(p, shot, name) {
  for (const [width, height] of SIZES) {
    await p.setViewportSize({ width, height });
    const over = await p.locator("dialog.transfer").evaluate(async (el) => {
      await Promise.all(el.getAnimations().map((a) => a.finished));
      const r = el.getBoundingClientRect();
      return Math.round(Math.max(el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight, r.right - innerWidth, r.bottom - innerHeight, -r.top, -r.left));
    });
    await shot(p, `${name}-${width}`);
    check(over <= 2, `${width}×${height}: ${name}の画面が収まる (${over})`);
  }
  await p.setViewportSize({ width: 1280, height: 800 });
}
const openPanel = async (p) => { await p.click(".open-records"); await p.click(".to-transfer"); await p.waitForSelector(".transfer .send"); };
const games = async (p) => { const n = await p.textContent(".records .games"); await p.keyboard.press("Escape"); await p.waitForSelector(".records", { state: "detached" }); return n; };

export async function run() {
  const browser = await openBrowser();
  const errors = [];
  const shot = shooter("transfer");
  try {
    const record = (n) => JSON.stringify({ games: n, wins: 2, best: 90, hits: 8, awards: ["名探偵"], bonus: 10, positiveScore: 300, recent: [{ at: Date.now(), score: 90, rank: 1, players: 2, hits: 3 }] });
    const player = async (label, items) => {
      const p = await newPlayer(browser, errors, label);
      await p.addInitScript(() => {
        Object.defineProperty(navigator, "share", { value: undefined });
        Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text) => { window.copied = text; } } });
      });
      await p.goto(URL);
      await p.evaluate((list) => { for (const [k, v] of Object.entries(list)) localStorage.setItem(k, v); }, items);
      await p.reload();
      return p;
    };
    const a = await player("古い端末", { "oi.name": "<b>のん</b>", "oi.records.solo": record(12), "oi.atelier": JSON.stringify({ avatar: { body: "panda" }, purchases: ["cap"] }) });
    await openPanel(a);
    await a.waitForSelector(".transfer .send:enabled");
    await a.click(".transfer .send");
    await a.waitForFunction(() => window.copied);
    const text = await a.evaluate(() => window.copied);
    const link = new globalThis.URL(text.split("\n")[1]);
    check(link.hash.startsWith("#save=") && !link.search, "記録はリンクの # より後ろだけに入る(サーバーに送られない)");

    const b = await player("新しい端末", { "oi.name": "まえ", "oi.records.solo": record(3) });
    await openPanel(b);
    await b.fill(".transfer input", "こんにちは");
    await b.click(".transfer form button");
    check((await b.textContent(".transfer .note")).includes("貼り付けて"), "リンクでない文字は受け取らない");
    await fits(b, shot, "panel");
    await b.fill(".transfer input", text);
    await b.click(".transfer form button");
    await b.waitForSelector(".transfer .accept");
    const row = (i) => b.locator(".transfer tbody tr").nth(i).locator("td").allTextContents();
    check(String(await row(0)) === "まえ,<b>のん</b>" && String(await row(1)) === "3試合,12試合", "今の記録と見比べられる");
    await fits(b, shot, "receive");
    await b.click(".transfer .cancel");
    check((await b.inputValue(".name")) === "まえ", "やめると変わらない");

    await b.goto(new globalThis.URL(link.hash, URL).href);
    await b.waitForSelector(".transfer .accept");
    check(b.url().endsWith(link.hash), "見比べている間は、別のブラウザで開き直せるようアドレスに残す");
    await b.click(".transfer .accept");
    check(await games(b) === "12", "リンクを開いて受け取ると、戦績が入れ替わる");
    check(await b.inputValue(".name") === "<b>のん</b>" && await b.locator('.open-atelier [data-body="panda"]').count() === 1, "名前と自キャラも変わる");
    check(!b.url().includes("save="), "記録の入ったアドレスを残さない");
    await b.reload();
    check(await b.locator("dialog[open]").count() === 0, "読み直しても、もう一度は聞かれない");

    b.on("dialog", (d) => d.accept());
    await openPanel(b);
    await fits(b, shot, "undo");
    await b.click(".transfer .undo");
    check(await games(b) === "3" && await b.inputValue(".name") === "まえ", "入れ替える前の記録に戻せる");

    await b.goto(new globalThis.URL(link.hash.slice(0, -20), URL).href);
    await b.waitForSelector(".transfer:has-text('途中で切れていないか')");
    await b.keyboard.press("Escape");

    const c = await player("初めての端末", {});
    await openPanel(c);
    check(await c.isDisabled(".transfer .send") && (await c.textContent(".transfer .note")).includes("まだ送る記録がありません"), "記録がなければ送れない");
    check(!errors.length, `画面のエラーなし ${errors.join(" / ")}`);
  } finally { await browser.close(); }
}
