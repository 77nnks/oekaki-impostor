import { readFileSync } from "node:fs";
import { openBrowser, newPlayer, check, URL as gameUrl, shooter } from "./lib.mjs";

export async function run() {
  const browser = await openBrowser();
  const errors = [];
  try {
    const p = await newPlayer(browser, errors, "拡大");
    const art = JSON.parse(readFileSync("shared/src/art-manifest.json","utf8"));
    const next = art.at(-1);
    await p.addInitScript(ids => localStorage.setItem("oi.soloArt",ids), art.slice(0,-1).map(a => a.id).join(","));
    let loaded;
    await p.route(/\/art\/[a-f0-9]+\.webp$/, async route => {
      loaded = new URL(route.request().url()).pathname;
      await route.fulfill({path:"art/images/"+loaded.split("/").pop(), headers:{"Access-Control-Allow-Origin":"*"}});
    });
    await p.addInitScript(() => {
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function (...args) {
        if (this.src.endsWith("/master/pan.wav")) {
          this.addEventListener("playing", () => window.masterPlayed = true, {once:true});
        }
        return play.apply(this, args);
      };
    });
    await p.goto(gameUrl+"?fast=1");
    await p.click(".to-solo");
    await p.selectOption('[data-k="drawSec"]', "15");
    await p.selectOption('[data-k="cycles"]', "1");
    await p.click(".extras-open");
    for (const input of await p.locator(".extra-rules input").all()) await input.check();
    await p.click(".apply-extras");
    await p.waitForFunction(() => document.querySelector(".extras-open")?.textContent.includes("3"));
    await p.click(".start");
    await p.waitForSelector(".step-draw");
    check(loaded === "/art/"+next.id+".webp", "保存した履歴の残り1枚を出題する");
    await p.waitForFunction(() => document.querySelector(".role.draw")?.textContent.startsWith("秘密："));
    const mission = (await p.textContent(".role.draw")).slice(3);
    check((await p.textContent(".badge")).includes("×1.5") && await p.locator(".brush").count()===3, "最終回の倍率と筆2種類・消しゴムを表示");
    await p.click(".reactions summary");
    await p.click(".stamp[data-i='0']");
    await p.waitForSelector(".stamp-pop");
    check(true, "加筆中にスタンプを送れる");
    const pop = p.locator(".stamp-pop");
    check(await pop.evaluate(el => el.getAnimations({subtree:true}).some(a=>a.animationName==="stamp-startle") && el.querySelectorAll(".stamp-sparks i").length===3), "驚いたアバターが跳ねて記号が飛ぶ");
    await p.emulateMedia({reducedMotion:"reduce"});
    check(!await pop.locator(".stamp-sparks").isVisible() && await pop.isVisible(), "動きを減らす設定では静止表示");
    await p.emulateMedia({reducedMotion:"no-preference"});
    await p.click(".reactions summary");
    await p.click(".stamp[data-i='11']");
    await p.waitForSelector(".master-intro");
    check(await p.textContent(".master-intro strong")==="パンパンやな" && await p.locator(".master-flight svg").count()===3,"師匠のアップと飛行3ポーズが出る");
    check(await p.locator(".master-show").evaluate(el => getComputedStyle(el).pointerEvents==="none"), "全画面演出中も入力を遮らない");
    await p.waitForFunction(() => window.masterPlayed, undefined, {timeout:3000});
    check(true, "元動画のパンパンやなの音声を再生できる");
    const box = await p.locator(".viewport").boundingBox();
    const ink = p.locator("canvas.ink");
    await p.click(".zoom .plus");
    const before = await ink.boundingBox();
    check(Math.abs(before.width-2*box.width)<2, "絵と入力面を2倍にできる");
    async function drag() {
      await p.mouse.move(box.x+box.width*.3, box.y+box.height*.5);
      await p.mouse.down();
      await p.mouse.move(box.x+box.width*.65, box.y+box.height*.5, {steps: 8});
      await p.mouse.up();
    }
    await p.click(".pan");
    await drag();
    check((await ink.boundingBox()).x>before.x && await p.textContent(".drawn-points")==="0","移動中は描かない");
    await p.click(".pan");
    await p.click(".sample");
    await p.mouse.click(box.x+box.width*.5,box.y+box.height*.5);
    check(await p.getAttribute(".sample","aria-pressed")==="false" && await p.textContent(".drawn-points")==="0","スポイトで絵を描かずに色を選べる");
    await p.selectOption(".shape","line");
    await p.selectOption(".opacity","70");
    await p.click(".size[data-s='2']");
    await drag();
    const points = () => Number(document.querySelector(".drawn-points")?.textContent);
    await p.waitForFunction(points);
    const earned = await p.evaluate(points);
    await p.click(".undo");
    await p.waitForFunction(() => document.querySelector(".drawn-points")?.textContent==="0");
    await p.click(".redo");
    await p.waitForFunction(n => Number(document.querySelector(".drawn-points")?.textContent)===n, earned);
    check(true,"濃さ70%の直線をやり直せる");
    await p.selectOption(".shape","circle");
    await drag();
    await p.waitForFunction(n => Number(document.querySelector(".drawn-points")?.textContent)>n, earned);
    await p.keyboard.press("Control+z");
    await p.waitForFunction(n => Number(document.querySelector(".drawn-points")?.textContent)===n, earned);
    check(true,"円も1回で取り消せる");
    await shooter("zoom")(p,"draw");
    await p.click(".clear");
    await p.waitForFunction(() => document.querySelector(".drawn-points")?.textContent==="0");
    await p.click(".undo");
    await p.waitForFunction(n => Number(document.querySelector(".drawn-points")?.textContent)===n, earned);
    check(true, "全消去を取り消して得点が戻る");
    await p.click(".finish-draw");
    await p.waitForSelector(".role.end");
    await p.waitForFunction(name => document.querySelector(".role.end")?.textContent==="お題："+name, mission);
    check(true, "秘密のお題を答え合わせで公開");
    check(!errors.length, errors.join(" / ") || "画面エラーなし");
  } finally { await browser.close(); }
}
