// 画面を離れる・通信が切れる: 待合室の席と部屋主が残る、1人モードが止まる、自由お絵描きの描きかけが残る、を確かめる。
import { devices } from "playwright";
import { openBrowser, shooter, check, URL } from "./lib.mjs";

/** 別のアプリへ移った・戻った、を画面に伝える */
const setHidden = (p, hidden) => p.evaluate((h) => {
  Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
  document.dispatchEvent(new Event("visibilitychange"));
}, hidden);

export async function run() {
  const browser = await openBrowser(), errs = [], shot = shooter("away");
  const open = async (label, url = URL) => {
    const p = await (await browser.newContext(devices["Pixel 7"])).newPage();
    p.setDefaultTimeout(15000);
    p.on("pageerror", (e) => errs.push(`[${label}] ${e.message}`));
    await p.goto(url);
    await p.waitForSelector(".title");
    await p.evaluate(() => localStorage.setItem("oi.tutorial", "done"));
    return p;
  };
  try {
    // --- 待合室 ---
    const host = await open("host");
    await host.fill(".name", "ぬし");
    await host.click(".to-online");
    await host.click(".create");
    const code = (await host.textContent(".big-code")).trim();
    const guest = await open("guest", `${URL}?room=${code}`);
    await guest.fill(".name", "とも");
    await guest.click(".join-invite");
    await guest.waitForSelector(".lobby .player");
    await host.waitForSelector(".quick-start:enabled");

    await host.context().setOffline(true);
    await guest.waitForSelector(".player.off");
    await shot(guest, "lobby-off");
    check((await guest.textContent(".player.off")).includes("つなぎ直し待ち"), "通信が切れた人は席に残り、待っていることが分かる");
    check(await guest.isDisabled(".quick-start"), "つながっている人が1人だけでは始められない");
    await host.context().setOffline(false);
    await host.waitForSelector(".quick-start:enabled");
    await guest.waitForSelector(".wait-host", { state: "attached" });
    check((await guest.locator(".player").first().textContent()).includes("ぬし"), "戻った人がまた部屋主になる");

    await host.reload();
    await host.click(".rejoin");
    await host.waitForSelector(".quick-start:enabled");
    check(await host.locator(".player").count() === 2, "ページを開き直しても、部屋主のまま戻れる");

    await guest.click(".turn-page");
    await guest.click(".leave");
    await host.waitForFunction(() => document.querySelectorAll(".player").length === 1);
    check(true, "自分で退出した人の席はすぐ空く");

    // --- 対戦中に描く人がいなくなったら、その番を飛ばす ---
    const more = [];
    for (const name of ["とも", "なかま"]) {
      const p = await open(name, `${URL}?room=${code}`);
      await p.fill(".name", name);
      await p.click(".join-invite");
      await p.waitForSelector(".lobby .player");
      more.push(p);
    }
    await host.waitForFunction(() => document.querySelectorAll(".player").length === 3);
    await host.click(".turn-page");
    await host.selectOption('[data-k="memorizeSec"]', "30");
    await host.waitForSelector('[data-k="memorizeSec"] option[value="30"][selected]', { state: "attached" });
    await host.click(".start");
    await more[1].waitForSelector(".step-memorize.finder");
    await host.click(".leave-game");
    await host.click(".exit-game .confirm");
    await more[0].waitForSelector(".step-memorize.drawer", { timeout: 6000 });
    await shot(more[1], "skipped");
    check(true, "描く人が退出したら、待たずに次の人の番になる");

    // --- 1人モードの一時停止 ---
    const solo = await open("solo");
    await solo.click(".to-solo");
    await solo.click(".quick-start");
    await solo.waitForSelector(".playing");
    await solo.waitForTimeout(1200);
    const clock = () => solo.evaluate(() => document.querySelector(".secs")?.textContent);
    await setHidden(solo, true);
    await solo.waitForSelector(".solo-pause[open]");
    const before = await clock();
    await setHidden(solo, false);
    await solo.waitForTimeout(2500);
    await shot(solo, "pause");
    check(before && (await clock()) === before, `画面を離れると時間が止まる ${before}`);
    await solo.click(".resume");
    await solo.waitForFunction((t) => document.querySelector(".secs")?.textContent !== t, before);
    const after = await clock();
    check(parseInt(before.match(/\d+/)) - parseInt(after.match(/\d+/)) <= 2, `押すと残り時間の続きから始まる ${after}`);

    // --- 自由お絵描きの描きかけ ---
    const free = await open("free");
    const openFree = async () => {
      await free.click(".choose-game");
      await free.click('[data-game="-1"]');
      await free.waitForSelector(".free-draw canvas");
    };
    await openFree();
    const box = await free.locator(".free-draw canvas").last().boundingBox();
    await free.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.4);
    await free.mouse.down();
    await free.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5, { steps: 8 });
    await free.mouse.up();
    await free.waitForFunction(() => document.querySelector(".free-draw small").textContent === "未保存");
    await free.reload();
    await openFree();
    check((await free.textContent(".free-draw small")).includes("前回の続き"), "保存前に画面が閉じても、描きかけから続けられる");
    await shot(free, "draft");
    free.once("dialog", (d) => d.accept());
    await free.click(".free-draw .dismiss");
    await openFree();
    check(!(await free.textContent(".free-draw small")), "破棄したら白紙から始まる");
    check(!errs.length, `画面のエラーがない ${errs.join(" / ")}`);
  } finally {
    await browser.close();
  }
}
