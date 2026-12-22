// 今日のお題: 描くと自動で保存され、絵日記のカレンダーで見返せる。日付が変わった後と、各画面の大きさも確かめる。
import { openBrowser, newPlayer, check, shooter, URL, until } from "./lib.mjs";

const SIZES = [[320, 568], [568, 320], [390, 844], [844, 390], [768, 1024], [1280, 720]];

async function fits(p, shot, name, root = "dialog.diary") {
  for (const [width, height] of SIZES) {
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(100);
    const over = await p.locator(root).evaluate(async (el) => {
      await Promise.all(el.getAnimations().map((a) => a.finished));
      return Math.max(...[el, ...el.querySelectorAll("button, .sheet, .prompt, .diary-day, input")].filter((e) => e.offsetParent || e === el).map((e) => {
        const r = e.getBoundingClientRect();
        return Math.round(Math.max(r.right - innerWidth, r.bottom - innerHeight, -r.top, -r.left));
      }), el.scrollHeight - el.clientHeight, el.scrollWidth - el.clientWidth);
    });
    await shot(p, `${name}-${width}`);
    check(over <= 2, `${width}×${height}: ${name}の画面が収まる (${over})`);
    if (height < 531) {
      const columns = await p.locator(`${root} .kit`).evaluateAll((kits) => kits.map((k) => getComputedStyle(k).gridTemplateColumns.split(" ").length));
      check(columns.every((n) => n === 2), `${width}×${height}: 道具箱は2列のまま (${columns})`);
    }
  }
  await p.setViewportSize({ width: 1280, height: 800 });
}
async function open(p) {
  await p.click(".choose-game");
  await p.click('[data-game="-4"]');
  await p.waitForSelector(".diary .sheet canvas");
  await p.waitForFunction(() => document.querySelector(".sheet canvas").getContext("2d").getImageData(0, 0, 1, 1).data[3]);
  await p.locator(".diary").evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
}
async function line(p, from, to) {
  const b = await p.locator(".diary .sheet canvas").boundingBox();
  await p.mouse.move(b.x + b.width * from[0], b.y + b.height * from[1]);
  await p.mouse.down();
  await p.mouse.move(b.x + b.width * to[0], b.y + b.height * to[1], { steps: 12 });
  await p.mouse.up();
}
const pixels = (p) => p.locator(".diary .sheet canvas").evaluate((c) => c.toDataURL());

export async function run() {
  const browser = await openBrowser();
  const errors = [];
  const shot = shooter("diary");
  try {
    const p = await newPlayer(browser, errors, "絵日記");
    // 日本時間の2026年12月22日 正午。0時をまたいだ後も同じ端末で開く
    await p.clock.install({ time: new Date("2026-12-22T03:00:00Z") });
    await p.goto(URL);
    const button = await p.textContent(".to-diary small");
    await p.click(".choose-game");
    const hint = await p.textContent('[data-game="-4"] small');
    await fits(p, shot, "choose", "dialog.game-choices");
    await p.keyboard.press("Escape");
    await open(p);
    const topic = await p.textContent(".diary .prompt");
    check(hint.startsWith(topic) && button === topic, `タイトルと選ぶ画面と同じお題が出る ${topic}`);
    check(await p.isDisabled(".send-picture"), "描く前は送れない");
    await line(p, [.2, .3], [.6, .7]);
    await p.waitForSelector(".diary [role=status]:has-text('保存しました')");
    await line(p, [.7, .2], [.3, .8]);
    const drawn = await pixels(p);
    await p.keyboard.press("Escape"); // 自動保存を待たずに閉じる
    await p.waitForSelector(".diary", { state: "detached" });
    await p.waitForSelector(".to-diary.done:has-text('描いた！')");
    // 「描いた！」は1本目の保存で出ている。2本目が端末に書き終わってから読み込み直す
    await until(p, () => new Promise((ok) => {
      indexedDB.open("oi-diary").onsuccess = (e) => {
        const db = e.target.result;
        db.transaction("pages").objectStore("pages").get("2026-12-22").onsuccess = (r) => { db.close(); ok(r.target.result?.lines.length === 2); };
      };
    }), "2本目の線の保存");
    await p.reload();
    await p.waitForSelector(".to-diary.done:has-text('描いた！')");
    await p.click(".to-diary");
    await p.waitForSelector(".diary .movie:enabled");
    await p.waitForFunction((was) => document.querySelector(".sheet canvas").toDataURL() === was, drawn);
    check(await pixels(p) === drawn, "すぐ閉じても、最後の線まで残っている");
    await fits(p, shot, "draw");
    const [download] = await Promise.all([p.waitForEvent("download"), p.click(".send-picture")]);
    check(download.suggestedFilename() === "oekaki-2026-12-22.png", "お題の入った画像を保存できる");
    await download.saveAs(`${process.env.SHOTDIR || "e2e/out"}/diary-picture.png`);
    await p.click(".to-calendar");
    await p.waitForSelector(".diary-month [data-day='2026-12-22'] img");
    check((await p.textContent(".diary nav [role=status]")).includes("今月 1枚"), "カレンダーに今日の絵が並ぶ");
    await p.keyboard.press("Escape");

    await p.clock.setSystemTime(new Date("2027-01-02T03:00:00Z"));
    await p.reload();
    await open(p);
    check(await p.textContent(".diary .prompt") !== topic, "日が変わるとお題も変わる");
    await p.click(".to-calendar");
    await p.waitForSelector(".diary-month");
    check(await p.isDisabled(".month-next") && await p.locator(".diary-day.today").count() === 1, "先の月には進めない");
    await p.click(".month-back");
    await p.waitForSelector("strong:has-text('2026年12月')");
    check(await p.isDisabled(".month-back"), "最初に描いた月より前には戻れない");
    await fits(p, shot, "calendar");
    await p.click("[data-day='2026-12-22']");
    await p.waitForSelector(".diary h2:has-text('12/22 のお題')");
    await p.waitForFunction((was) => document.querySelector(".sheet canvas").toDataURL() === was, drawn);
    check(await p.textContent(".diary .prompt") === topic && await p.locator(".diary .kit").count() === 0, "前の日の絵とお題を見返せて、描き直しはできない");
    await fits(p, shot, "past");
    await p.click(".diary .movie");
    await p.click(".to-calendar");
    await p.click(".to-today");
    await p.waitForSelector(".diary .kit");
    await line(p, [.2, .3], [.6, .7]);
    await p.waitForSelector(".diary [role=status]:has-text('保存しました')");
    await p.click(".wipe");
    await p.click(".to-calendar");
    await p.waitForSelector(".diary-month");
    check((await p.textContent(".diary nav [role=status]")).includes("今月 0枚 ・ 全部で 1枚"), "全部消した日は絵日記に残らない");

    await p.click(".to-today");
    await p.waitForSelector(".diary .kit");
    await line(p, [.2, .3], [.6, .7]);
    const old = await p.textContent(".diary .prompt");
    await p.clock.setSystemTime(new Date("2027-01-03T03:00:00Z"));
    await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await p.waitForFunction((was) => document.querySelector(".diary .prompt")?.textContent !== was, old);
    check(await p.isDisabled(".send-picture"), "開いたまま次の日に戻ると、新しいお題の白紙になる");
    await p.click(".to-calendar");
    await p.waitForSelector("[data-day='2027-01-02']");
    check(await p.locator(".to-diary.done").count() === 0, "日が変わると、タイトルの「描いた！」が消える");
    check(await p.locator("[data-day='2027-01-03']").count() === 0, "描きかけは、描いた日の絵として残る");
    // 控え: 書き出して、別の端末で読み込む。今ある絵は置き換えない
    await p.click(".to-backup");
    const [backup] = await Promise.all([p.waitForEvent("download"), p.click(".save-pages")]);
    const file = `${process.env.SHOTDIR || "e2e/out"}/diary-backup.txt`;
    await backup.saveAs(file);
    await fits(p, shot, "backup", "dialog.diary-backup");
    const q = await newPlayer(browser, errors, "別の端末");
    await q.clock.install({ time: new Date("2027-01-03T03:00:00Z") });
    await q.goto(URL);
    await open(q);
    await q.click(".to-calendar");
    await q.click(".to-backup");
    check(await q.isDisabled(".save-pages"), "絵がないときは書き出せない");
    await q.setInputFiles(".diary-backup input", { name: "x.txt", mimeType: "text/plain", buffer: Buffer.from("こんにちは") });
    await q.waitForSelector(".diary-backup .note:has-text('控えではないようです')");
    await q.setInputFiles(".diary-backup input", file);
    await q.waitForSelector(".diary-backup .note:has-text('2枚を足しました')");
    await q.setInputFiles(".diary-backup input", file);
    await q.waitForSelector(".diary-backup .note:has-text('0枚を足しました。2枚は、同じ日の絵がある')");
    check(true, "控えを読み込むと絵が増え、もう一度読み込んでも変わらない");
    await q.keyboard.press("Escape");
    await q.click(".month-back");
    await q.click("[data-day='2026-12-22']");
    await q.waitForFunction((was) => document.querySelector(".sheet canvas")?.toDataURL() === was, drawn);
    check(await q.textContent(".diary .prompt") === topic, "別の端末でも、同じ絵とお題を見返せる");
    check(!errors.length, `画面のエラーなし ${errors.join(" / ")}`);
  } finally { await browser.close(); }
}
