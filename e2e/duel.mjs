// 挑戦状: 描いてリンクを作り、別の人が開いて見破る。切れたリンク、画面を離れたとき、各画面の大きさも確かめる。
import { openBrowser, newPlayer, check, shooter, URL } from "./lib.mjs";

const SIZES = [[320, 568], [568, 320], [390, 844], [844, 390], [768, 1024], [1280, 720]];

async function open(browser, errors, label) {
  const p = await newPlayer(browser, errors, label);
  await p.addInitScript(() => {
    Object.defineProperty(navigator, "share", { value: undefined });
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text) => { window.copied = text; } } });
  });
  // 手元の中継サーバーには絵が入っていないので、リポジトリの絵を返す
  await p.route("**/art/*.webp", (route) =>
    route.fulfill({ path: "art/images/" + route.request().url().split("/").pop(), headers: { "access-control-allow-origin": "*" } }));
  return p;
}

async function fits(p, shot, name) {
  for (const [width, height] of SIZES) {
    await p.setViewportSize({ width, height });
    const over = await p.locator("dialog.duel").evaluate((el) => {
      const r = el.getBoundingClientRect();
      return Math.round(Math.max(el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight, r.right - innerWidth, r.bottom - innerHeight, -r.top, -r.left));
    });
    await shot(p, `${name}-${width}`);
    check(over <= 2, `${width}×${height}: ${name}の画面が収まる (${over})`);
  }
  await p.setViewportSize({ width: 1280, height: 800 });
}

const at = async (p, x, y) => {
  const b = await p.locator(".duel .ink").boundingBox();
  return [b.x + b.width * x, b.y + b.height * y];
};
const tap = async (p, x, y) => p.mouse.click(...await at(p, x, y));

export async function run() {
  const browser = await openBrowser();
  const errors = [];
  const shot = shooter("duel");
  try {
    const a = await open(browser, errors, "送る人");
    await a.goto(URL);
    await a.fill(".name", "<b>のん</b>");
    await a.click(".choose-game");
    await a.click('[data-game="-3"]');
    await a.waitForSelector(".duel .mission:text('ばれないように')");
    check(await a.isDisabled(".duel .advance") && (await a.textContent(".duel .gauge")).includes("100%"), "描く前は送れず、インクは満タン");
    const line = async (x0, y0, x1, y1) => {
      await a.mouse.move(...await at(a, x0, y0));
      await a.mouse.down();
      await a.mouse.move(...await at(a, x1, y1), { steps: 10 });
      await a.mouse.up();
    };
    await line(.2, .3, .3, .35);
    await line(.7, .6, .75, .7);
    await line(.5, .8, .55, .8);
    check((await a.textContent(".duel .count")).includes("3 / 5"), "離れた加筆を3か所と数える");
    await a.click(".duel .undo");
    check((await a.textContent(".duel .count")).includes("2 / 5"), "ひとつ戻せる");
    await fits(a, shot, "write");
    await a.click(".duel .advance");
    const link = (await a.evaluate(() => window.copied)).split("\n")[1];
    check(link.includes("/#duel=") && link.length < 400, `短いリンクになる (${link.length}文字)`);
    await a.keyboard.press("Escape");
    await a.click(".choose-game");
    await a.click('[data-game="-3"]');
    await a.waitForSelector(".duel .mission:text('ばれないように')");
    check((await a.textContent(".duel .count")).includes("2 / 5"), "閉じても描きかけが残る");

    const hash = link.slice(link.indexOf("#"));
    const b = await open(browser, errors, "受け取る人");
    await b.clock.install();
    await b.goto(URL + hash);
    await b.waitForSelector(".duel .daily-card");
    check((await b.textContent(".duel strong")) === "<b>のん</b>さんからの挑戦状", "名前はそのままの文字で出る");
    await fits(b, shot, "read");
    const start = async () => {
      await b.click(".duel .advance");
      await b.waitForSelector(".duel .mission:text('元の絵を覚えよう')");
      await b.clock.fastForward(15100);
      await b.waitForSelector(".duel .tappable");
    };
    const mission = () => b.textContent(".duel .mission");
    await start();
    await shot(b, "find");
    await tap(b, .25, .325);
    check((await b.textContent(".duel .count")).includes("1 / 2"), "当てると見破りが増える");
    await tap(b, .25, .325);
    check((await b.textContent(".duel .run-stats b")) === "♥♥♥", "見つけた場所をもう一度押しても減らない");
    await tap(b, .05, .9);
    check((await b.textContent(".duel .run-stats b")) === "♥♥♡", "はずれで1回減る");
    await b.evaluate(() => {
      Object.defineProperty(document, "hidden", { value: true, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      Object.defineProperty(document, "hidden", { value: false, configurable: true });
    });
    await b.clock.fastForward(60000);
    check((await mission()).includes("止めました"), "画面を離れると止まる");
    await b.click(".duel .advance");
    await b.waitForSelector(".duel .tappable");
    await tap(b, .725, .65);
    check((await mission()).includes("全部見破った"), "全部見つけると終わる");
    await fits(b, shot, "result");
    await b.click(".duel .share");
    check((await b.evaluate(() => window.copied)).includes("2か所中2か所を見破った"), "結果を返せる");
    await b.click(".duel .reply");
    await b.waitForSelector(".duel .duel-tools");
    check(!b.url().includes("duel"), "お返しを描け、アドレスから挑戦状が外れる");
    await b.keyboard.press("Escape");

    // 開いたままのページで、もう一度リンクを開く
    await b.evaluate((h) => { location.hash = h; }, hash);
    await b.waitForSelector(".duel .daily-card");
    // 絵の読み込み中に画面を離れた場合
    await b.evaluate(() => Object.defineProperty(document, "hidden", { value: true, configurable: true }));
    await b.click(".duel .advance");
    await b.waitForSelector(".duel .mission:text('止めました')");
    await b.evaluate(() => Object.defineProperty(document, "hidden", { value: false, configurable: true }));
    check(true, "読み込み中に画面を離れていたら、始めずに止まる");
    await start();
    for (const x of [.03, .95, .5]) await tap(b, x, .97);
    check((await mission()).includes("2か所中0か所"), "3回はずすと答えが出る");
    await b.keyboard.press("Escape");
    await b.evaluate((h) => { location.hash = h.slice(0, -5); }, hash);
    await b.waitForSelector(".duel-broken");
    check(true, "途中で切れたリンクは、理由を出す");
    check(!errors.length, errors.join(" / ") || "画面エラーなし");
  } finally { await browser.close(); }
}
