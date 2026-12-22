// 1人モード: CPUと交互に描く・見つけるを、結果まで進める。中継サーバーは使わない(?fast=1 で速い進行)。
import { readFile } from "node:fs/promises";
import { openBrowser, newPlayer, shooter, check, drawLine, tapAt, URL } from "./lib.mjs";

export async function run() {
  const browser = await openBrowser();
  const errs = [];
  const shot = shooter("solo");
  try {
    const p = await newPlayer(browser, errs, "solo");
    await p.goto(`${URL}?fast=1`);
    await p.fill(".name", "ひとり");
    await p.click(".to-solo");
    if (await p.isVisible(".practice .dismiss")) await p.click(".practice .dismiss");
    await p.waitForSelector(".lobby .solo-lobby");
    check((await p.$$(".player")).length === 2, "自分とCPUが待合室にいる");
    check((await p.$$("select.setting[data-k=cpuLevel] option")).length === 3, "1人モードではCPUの強さを選べる");
    for (const k of ["drawSec", "revealSec"]) {
      const options = await p.locator(`select[data-k="${k}"] option`).evaluateAll(all => all.map(o => Number(o.value)));
      check(Array.from({length:60},(_,i)=>(i+1)*5).every(v=>options.includes(v)), k+" は5秒刻みで5分まで選べる");
    }
    await p.click(".start");
    // 1ラウンド目: 自分が描く番
    await p.waitForSelector(".playing.drawer.step-memorize");
    await shot(p, "01-memorize");
    await p.waitForSelector(".playing.drawer.step-draw");
    await p.click(".brush[data-b=marker]");
    await p.click(".size[data-s='2']");
    for (const selected of [".brush[data-b=marker]", ".size[data-s='2']", ".color.on"]) {
      check(await p.getAttribute(selected, "aria-pressed") === "true", `選んだ道具の状態が伝わる (${selected})`);
    }
    await drawLine(p);
    await p.waitForFunction(() => Number(document.querySelector(".drawn-points")?.textContent) > 0);
    check(true, "描くと塗った分の点が出る");
    const before = Number(await p.textContent(".drawn-points"));
    await p.keyboard.press("e");
    check(await p.$eval(".brush[data-b=eraser]", (el) => el.classList.contains("on") && el.getAttribute("aria-pressed") === "true"), "E キーで消しゴムに切り替わる");
    await drawLine(p, [0.3, 0.4], [0.45, 0.45]);
    await p.waitForFunction((n) => Number(document.querySelector(".drawn-points")?.textContent) < n, before);
    check(true, "消しゴムで消すと点が減る");
    await shot(p, "02-draw");
    await p.waitForSelector(".playing.drawer.step-judge .judge-title");
    await shot(p, "03-judge-drawer");
    await p.waitForSelector(".playing.step-roundEnd .answer-table", { timeout: 20000 });
    check((await p.$$(".cyc-chip")).length === 2, "答え合わせに回ごとの結果が出る");
    check(await p.isVisible(".reactions summary"), "1人モードでもスタンプを開ける");
    await p.waitForSelector('[data-view="replay"][aria-pressed="true"]');
    await p.waitForFunction(() => document.querySelector(".answer-label")?.textContent.includes("公開1"));
    check(true, "答え合わせが自動再生され、判定が出る");
    await p.click('[data-view="original"]');
    const original = await p.locator("canvas.art").evaluate((c) => c.toDataURL());
    await p.click('[data-view="finished"]');
    check(await p.locator("canvas.art").evaluate((c, prev) => c.toDataURL() !== prev, original), "元の絵と加筆後を切り替えられる");
    await p.click('[data-view="compare"]');
    const split=p.locator(".compare-sheet input");
    await split.press("ArrowRight");
    check(await split.inputValue()==="51","境界を動かして比較できる");
    const box=await split.boundingBox();
    await split.click({position:{x:box.width*0.75,y:box.height/2}});
    check(Number(await split.inputValue())>70,"比較の境界をタップで移動できる");
    await p.click('[data-view="replay"]');
    await p.waitForSelector('.cyc-chip[aria-pressed="true"]');
    await p.click(".cyc-chip:first-child");
    check((await p.textContent(".answer-label")).includes("公開1"), "回を指定して再生を止められる");
    await p.waitForSelector(".find-review:not([hidden]) select", {timeout:2000});
    await p.selectOption(".find-review select","");
    check(await p.isVisible(".find-review output"),"指摘の見返しで全員を選べる");
    await p.click('[data-view="answer"]');
    await shot(p, "03b-answer");
    await p.click(".skip-answer");
    // 2ラウンド目: 自分が見つける番
    await p.waitForSelector(".playing.finder.step-memorize", { timeout: 20000 });
    {
      const box = await p.locator("canvas.ink").boundingBox();
      await p.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5);
      check((await p.textContent(".memo-count")).trim() === "1", "覚える時間に自分用のメモの印を付けられる");
    }
    await p.waitForSelector(".playing.finder.step-draw .curtain");
    check(true, "見つける番では加筆中は絵が隠れる");
    await p.waitForSelector(".playing.finder.step-reveal");
    await tapAt(p);
    // 完了時に進む設定では、指摘するとすぐ判定に移る。
    await p.waitForSelector(".playing.finder.step-judge .judge-title");
    await shot(p, "05-judge-finder");
    await p.waitForSelector(".playing.finder.step-reveal");
    await p.click("canvas.ink");
    await p.waitForSelector(".playing.finder.step-judge .judge-title");
    // CPUの加筆の場所は毎回変わる。1回目に見破った加筆がここまで伸びていれば「発見済み」になる
    const result = await p.textContent(".judge-title");
    check(["見破った!", "はずれ…", "発見済み"].includes(result), `ボタンを押さなくても丸を時間切れで採点する (${result})`);
    await p.waitForSelector('.step-roundEnd [data-view="answer"][aria-pressed="true"]', { timeout: 30000 });
    check(true, "再生が終わると縁取りを表示する");
    // 1ラウンド目はスキップを確認したので、最後は時間切れで結果に進むことを確認。
    await p.waitForSelector(".finale");
    check((await p.$$(".score-row")).length === 2, "結果に2人が並ぶ");
    check((await p.$$(".score-row .breakdown")).length === 2, "結果に点の内訳が出る");
    const awards = await p.locator(".score-row.me .award").count();
    const expected = 100 + ((await p.textContent(".score-row.me .rank")) === "1位" ? 30 : 0) + 10 * awards;
    check((await p.textContent(".reward strong")).includes(`＋${expected} pt`), "完走・同点を含む優勝・称号の合計を受け取る");
    check(await p.locator(".podium .portrait").count() === 2, "結果に自分とCPUのキャラが並ぶ");
    await shot(p, "06-finale");
    await p.click('[data-gift="beret"]');
    await p.waitForSelector('[data-gift="beret"]:disabled');
    await p.click(".open-gallery");
    check(await p.locator(".gallery option").count() === 2, "各ラウンドの絵を見返せる");
    await p.click(".compare-gallery");
    await p.waitForSelector(".gallery .compare-sheet input");
    check(await p.isVisible(".compare-sheet canvas:first-child"),"アルバムでも比較できる");
    for (const mode of ["finished", "original", "answer", "pair"]) {
      await p.click(`.gallery [data-mode="${mode}"]`);
      await p.waitForSelector(".save-png:enabled");
      const [download] = await Promise.all([p.waitForEvent("download"), p.click(".save-png")]);
      const bytes = await readFile(await download.path());
      check(bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" &&
        bytes.readUInt32BE(16) === (mode === "pair" ? 3072 : 1536) && bytes.readUInt32BE(20) === 1024 &&
        download.suggestedFilename().endsWith(`-${mode}.png`), `${mode} のPNGを正しい大きさで保存できる`);
    }
    await shot(p, "07-gallery");
    // 録画の途中でほかの表示に切り替えても、後から動画に置き換わらない
    await p.click(".gallery .make-movie");
    await p.waitForSelector(".gallery p:text('録画しています')");
    await p.click('.gallery [data-mode="finished"]');
    await p.waitForSelector(".save-png:enabled");
    check(await p.locator(".gallery-preview :is(canvas, video)").count() === 0, "動画づくりを途中でやめられる");
    await p.click(".gallery .make-movie");
    await p.waitForSelector(".gallery video", { timeout: 40000 });
    const [clip] = await Promise.all([p.waitForEvent("download"), p.click(".save-png")]);
    const head = (await readFile(await clip.path())).subarray(0, 12);
    check(/\.(mp4|webm)$/.test(clip.suggestedFilename()) && (head.toString("latin1").includes("ftyp") || head.toString("hex").startsWith("1a45dfa3")), "描いた順の動画を保存できる");
    await p.waitForFunction(() => document.querySelector(".gallery video").videoWidth === 1152);
    await clip.saveAs(`e2e/out/${clip.suggestedFilename().replace(/^.*\./, "movie.")}`);
    await shot(p, "08-movie");
    await p.selectOption(".gallery select", "1");
    await p.waitForSelector('.gallery img[alt*="ラウンド 2"]');
    await p.keyboard.press("Escape");
    await p.click(".rematch");
    await p.waitForSelector('.player.me [data-hat="beret"]');
    check(true, "初回報酬を装備し次の試合でも使える");
    await p.click('[data-preset="0"]');
    await p.waitForFunction(() => document.querySelector('[data-k="cycles"]').value === "3");
    check(await p.inputValue('[data-k="quick"]') === "1", "プリセットは進行設定を保持する");
    await p.selectOption('[data-k="drawSec"]', "45");
    await p.waitForFunction(() => document.querySelector(".settings h4").textContent.includes("カスタム"));
    await p.click(".leave");
    await p.waitForSelector(".title");
    await p.reload();
    await p.click(".open-records");
    check((await p.textContent(".records .games")) === "1", "再読み込み後も1試合の記録が残る");
    check(await p.locator(".records li").count() === 6, "称号と入手条件が並ぶ");
    await shot(p, "08-records");
    await p.click('.records [data-mode="online"]');
    check((await p.textContent(".records .games")) === "0", "1人とみんなの戦績を分けて表示する");
    check(errs.length === 0, `画面のエラーなし ${errs.join(" / ")}`);
  } finally {
    await browser.close();
  }
}
