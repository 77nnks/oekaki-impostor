// 通信がないとき(ブラウザ版): ビルド済みのページを小さなサーバーで配り、止めても開けて遊べるか、戻したら新しい版になるかを確かめる。
// 前提: npm run build -w client(client/dist を配る)。絵は art/images/ を返す。
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { openBrowser, newPlayer, check, shooter, until } from "./lib.mjs";

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };

export async function run() {
  let title = "";      // 新しい版に差し替えたことにするときの題
  let stuck = false;   // つながるのに返事が来ない状態
  const server = createServer(async (req, res) => {
    const path = normalize(decodeURI(new URL(req.url, "http://x").pathname));
    if (stuck) return;
    if (path === "/health") return res.end("{}");
    try {
      let body = await readFile(path.startsWith("/art/") ? join("art/images", path.slice(5)) : join("client/dist", path === "/" ? "index.html" : path));
      if (path === "/" && title) body = body.toString().replace(/<title>.*<\/title>/, `<title>${title}</title>`);
      res.writeHead(200, { "Content-Type": TYPES[path === "/" ? ".html" : extname(path)] ?? "application/octet-stream" }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const url = `http://localhost:${server.address().port}/`;
  const browser = await openBrowser();
  const errors = [];
  const shot = shooter("offline");
  const kept = (p) => p.evaluate(async () => (await (await caches.open("oi-art")).keys()).map((k) => k.url.match(/art\/(.+)\.webp/)[1]));
  try {
    const p = await newPlayer(browser, errors, "通信なし");
    await p.goto(url);
    await p.waitForFunction(() => navigator.serviceWorker.controller);
    await until(p, async () => (await (await caches.open("oi-art")).keys()).length === 5, "今日の挑戦の絵を控える");
    check(await p.isVisible(".to-online .when-online") && !await p.isVisible(".to-online .when-offline"), "通信があるときは、ふだんの表示");

    await p.context().setOffline(true);
    await p.reload();
    await p.waitForSelector(".to-online .when-offline");
    check(!await p.isVisible(".to-online .when-online"), "通信がなくてもタイトルが開き、通信がないと分かる");
    const pictures = await p.evaluate(async () => {
      await document.fonts.ready;
      return [...document.images].filter((i) => i.complete && !i.naturalWidth).map((i) => i.src);
    });
    check(!pictures.length, `画面の絵が欠けない ${pictures}`);
    await shot(p, "title");

    await p.click(".to-daily");
    await p.click(".daily .advance");
    await p.waitForSelector(".daily .mission:has-text('元の絵を覚えよう')");
    check(true, "今日の挑戦を始められる");
    await shot(p, "daily");
    await p.keyboard.press("Escape");
    await p.waitForSelector(".daily", { state: "detached" });

    await p.click(".to-online");
    await p.click(".create");
    await p.waitForSelector(".error:has-text('通信がないので部屋を作れません')");
    check(true, "部屋を作ろうとすると、遊べるものを案内する");
    await p.click(".to-menu");

    await p.evaluate(() => localStorage.setItem("oi.tutorial", "1"));
    await p.click(".to-solo");
    await p.click(".start");
    await p.waitForFunction(() => localStorage.getItem("oi.soloArt"));
    const used = (await p.evaluate(() => localStorage.getItem("oi.soloArt"))).split(",");
    const stock = await kept(p);
    check(used.every((id) => stock.includes(id)), `1人モードは端末にある絵だけを出す ${used}`);
    await p.waitForSelector("canvas.art");
    await shot(p, "solo");

    await p.context().setOffline(false);
    title = "新しい版";
    await p.goto(url);
    check(await p.title() === "新しい版", "通信が戻れば、控えではなく新しいページが開く");

    stuck = true;
    const t = Date.now();
    await p.goto(url, { waitUntil: "commit" });
    await p.waitForSelector(".to-solo");
    const waited = Date.now() - t;
    check(await p.isVisible(".to-online .when-offline"), "電波があってもサーバーに届かなければ、通信がないと出る");
    await p.evaluate(() => localStorage.removeItem("oi.soloArt"));
    await p.click(".to-solo");
    await p.click(".start");
    await p.waitForFunction(() => localStorage.getItem("oi.soloArt"));
    const picked = (await p.evaluate(() => localStorage.getItem("oi.soloArt"))).split(",");
    check(picked.every((id) => stock.includes(id)), `そのときも、端末にある絵だけを出す ${picked}`);
    stuck = false;
    await p.waitForFunction(() => !document.documentElement.classList.contains("offline"), null, { timeout: 25000 });
    check(true, "サーバーが戻ると、ふだんの表示に戻る");
    check(waited < 10000 && await p.title() === "お絵描きインポスター", "返事が来ないときは、少し待って控えを開く");
    check(!errors.length, `画面のエラーなし ${errors.join(" / ")}`);
  } finally {
    await browser.close();
    server.closeAllConnections();
    server.close();
  }
}
