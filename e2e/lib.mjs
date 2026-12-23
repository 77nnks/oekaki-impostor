// ブラウザ自動プレイの共通部分。
// 前提: 中継サーバー(npm run dev:server, 8787)とクライアント(npm run dev:client, 1420)が起動していること。
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

export const URL = process.env.E2E_URL || "http://localhost:1420/";
export const SHOTDIR = process.env.SHOTDIR || "e2e/out";
mkdirSync(SHOTDIR, { recursive: true });

/** ブラウザを開く。CHROME_PATH があればそれを使う */
export async function openBrowser() {
  // 2D canvas の描画は Chromium の標準設定を使う。SwiftShader の強制は低速な環境で描画入力を遅らせる。
  const opts = {};
  if (process.env.CHROME_PATH) opts.executablePath = process.env.CHROME_PATH;
  return chromium.launch(opts);
}

/** 別々の人として新しいページを作る。画面上のエラーは errs に集める */
export async function newPlayer(browser, errs, label) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errs.push(`[${label}] ${e.message}`));
  p.on("console", (m) => {
    if (m.type() !== "error") return;
    const t = m.text();
    // 存在しない部屋に入ろうとした確認などで出る通信エラーは想定内
    if (/WebSocket|Failed to load resource/.test(t)) return;
    errs.push(`[${label}] ${t}`);
  });
  return p;
}

export function shooter(prefix) {
  return async (p, name) => {
    if (name.endsWith("-finale")) {
      await p.locator(".theater .rank-1").first().evaluate(async (el) => {
        await Promise.all(el.getAnimations().map((animation) => animation.finished));
      });
    }
    return p.screenshot({ path: join(SHOTDIR, `${prefix}-${name}.png`) });
  };
}

export function check(cond, msg) {
  if (!cond) throw new Error(`確認に失敗: ${msg}`);
  console.log(`  ✓ ${msg}`);
}

/** 描く番: 絵の上をなぞって線を1本描く(位置は絵の幅・高さに対する割合) */
export async function drawLine(p, from = [0.3, 0.4], to = [0.6, 0.5], steps = 12) {
  const box = await p.locator("canvas.ink").boundingBox();
  await p.mouse.move(box.x + box.width * from[0], box.y + box.height * from[1]);
  await p.mouse.down();
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    await p.mouse.move(box.x + box.width * (from[0] + (to[0] - from[0]) * t), box.y + box.height * (from[1] + (to[1] - from[1]) * t));
  }
  await p.mouse.up();
}

/** 見つける番: 絵の上の1点をタップして指摘する */
export async function tapAt(p, at = [0.45, 0.45]) {
  const box = await p.locator("canvas.ink").boundingBox();
  await p.mouse.click(box.x + box.width * at[0], box.y + box.height * at[1]);
  await p.click(".tap-confirm");
}

/** ページの中の非同期の条件が成り立つまで待つ(waitForFunction は Promise を返す条件を待たずに通してしまう) */
export async function until(p, condition, label, ms = 20000) {
  for (const end = Date.now() + ms; Date.now() < end; await p.waitForTimeout(50)) if (await p.evaluate(condition)) return;
  throw new Error(`待っても成り立たない: ${label}`);
}

export async function pickGame(page,mode){
  const choice=page.locator(".game-grid [data-mode='"+mode+"']");
  for(const category of ["おすすめ","協力","対戦","お絵描き"]){
    await page.selectOption(".shelf-bar select",category);
    if(await choice.count())return choice.click();
  }
  throw Error("種目が見つかりません "+mode);
}
