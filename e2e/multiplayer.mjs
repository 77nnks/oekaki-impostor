// 3人で部屋を作り、描く・見つけるを順に結果まで進めて待合室に戻す。
// 中継サーバーは速い進行(npm run dev:server)で起動しておく。
import { openBrowser, newPlayer, shooter, check, drawLine, tapAt, URL } from "./lib.mjs";

export async function run() {
  const browser = await openBrowser();
  const errs = [];
  const shot = shooter("multi");
  try {
    const A = await newPlayer(browser, errs, "A");
    const B = await newPlayer(browser, errs, "B");
    const C = await newPlayer(browser, errs, "C");
    const D = await newPlayer(browser, errs, "D");
    for (const p of [A, B, C]) await p.goto(URL);
    await A.fill(".name", "えかきA");
    await A.click(".to-online");
    await A.click(".create");
    await A.waitForSelector(".big-code");
    const code = (await A.textContent(".big-code")).trim();
    check(/^[A-Z]{4}$/.test(code), `部屋コードが4文字 (${code})`);
    for (const [p, name] of [[B, "えかきB"], [C, "えかきC"]]) {
      await p.fill(".name", name);
      await p.click(".to-online");
      await p.fill(".code", p === B ? URL + "?room=" + code.toLowerCase() : code);
      await p.click(".join");
      await p.waitForSelector(".lobby");
    }
    await A.waitForFunction(() => document.querySelectorAll(".player").length === 3);
    check((await B.$(".start")) === null, "部屋主以外には「はじめる」が出ない");
    check((await A.$$("select.setting")).length === 6 && (await B.$$("select.setting")).length === 0, "時間と回数は部屋主だけが変えられる(CPUの強さは出ない)");
    check((await B.$$(".setting-value")).length === 6, "ほかの人にも時間と回数が見える");
    check((await B.$$(".mini-guide img")).length === 4, "待合室に遊び方の流れが絵つきで出る");
    check((await B.$$("[data-preset]")).length === 0, "部屋主以外はプリセットを変更できない");
    check(await A.inputValue('[data-k="quick"]') === "1", "初期設定は完了したら進む");
    await A.selectOption('[data-k="quick"]', "0");
    await B.waitForFunction(() => document.querySelector(".settings").textContent.includes("時間まで待つ"));
    await A.selectOption('[data-k="quick"]', "1");
    await B.waitForFunction(() => document.querySelector(".settings").textContent.includes("完了したら進む"));
    await A.click(".stage-pick");
    await A.selectOption(".stage-picker .world", "5");
    await A.selectOption(".stage-picker .difficulty", "2");
    await A.click(".apply-stage");
    await B.waitForFunction(() => document.querySelector(".stage-pick")?.textContent.includes("暮らしと工房・ふつう"));
    check(await B.isDisabled(".stage-pick"), "部屋主だけがステージを変更でき、参加者にも条件が見える");
    await B.click(".open-atelier");
    await B.click('[data-item="bunny"]');
    await B.click(".apply-look");
    await A.waitForSelector('.player [data-body="bunny"]');
    check(true, "待合室で相手の着替えが見える");
    await shot(A, "01-lobby");
    await A.click(".start");
    // 1ラウンド目: A が描き、B と C が見つける
    // 3秒の加筆中に得点と公開ボタンまで確認するので、直線の途中の移動を少なくする。
    await Promise.all([
      A.waitForSelector(".playing.drawer.step-draw"),
      B.waitForSelector(".playing.finder.step-draw .curtain"),
    ]);
    await drawLine(A, [0.2, 0.3], [0.5, 0.3], 3);
    await A.waitForFunction(() => Number(document.querySelector(".drawn-points")?.textContent) > 0);
    await A.click(".finish-draw");
    await B.waitForSelector(".playing.finder.step-reveal");
    // 公開は速い進行で2秒だけなので、判定の表示は出た瞬間に読み取っておく(遅い CI で次の回の判定を読まないため)
    const judgeText = (p) =>
      p.evaluate(()=>new Promise(resolve=>{
        const observer=new MutationObserver(()=>{
          const title=document.querySelector(".step-judge .judge-title")?.textContent?.trim();
          if(title){observer.disconnect();clearTimeout(timer);resolve(title)}
        });
        const timer=setTimeout(()=>{observer.disconnect();resolve("判定表示なし")},15000);
        observer.observe(document.body,{subtree:true,childList:true,characterData:true});
      }));
    const titleB = judgeText(B);
    const titleA = judgeText(A);
    await B.click(".zoom .plus");
    await tapAt(B, [0.35, 0.3]); // A が描いた線の上
    await C.waitForSelector(".playing.finder.step-reveal .acted-list");
    await C.waitForFunction(() => document.querySelector(".acted-list .done") !== null);
    check(true, "ほかの見つける人が指摘したことが伝わる");
    await C.click(".stamp[data-i='11']");
    await A.waitForSelector(".stamp-pop");
    await A.waitForSelector(".master-show");
    check((await A.textContent(".stamp-pop")).includes("えかきC"), "スタンプが送った人の名前つきでみんなに出る");
    await shot(C, "02-reveal");
    await C.click(".tap-pass");
    const title = await titleB;
    check(title === "見破った!", `拡大した絵で描いた所を指摘すると当たり (${title})`);
    const drawerTitle=await titleA;
    check(drawerTitle === "見破られた!", `描いた人には見破られたと出る (${drawerTitle})`);
    // 短い公開を撮影の待ち時間で見逃さないよう、先に表示を監視する。
    await Promise.all([
      C.waitForSelector(".step-reveal .found-marks"),
      shot(A, "03-judge"),
    ]);
    check(true, "次の公開でも他の人が見つけた場所にチェックが残る");
    // 答え合わせ
    // 答え合わせも速い進行では2秒だけなので、出た瞬間に中身を読み取る
    const answer = await C.waitForFunction(
      () => {
        if (!document.querySelector(".step-roundEnd .answer-table")) return null;
        return {
          found: document.querySelector(".cyc-chip.found")?.textContent ?? "",
          replay: document.querySelector('[data-view="replay"]') !== null,
        };
      },
      null,
      { timeout: 20000 },
    ).then((h) => h.jsonValue());
    await shot(C, "04-answer");
    check(answer.found.includes("見破られ"), "答え合わせで見破られた回が分かる");
    check(answer.replay, "答え合わせに描いた順の再生ボタンが出る");
    // 2ラウンド目: B が描く
    await B.waitForSelector(".playing.drawer", { timeout: 20000 });
    await A.waitForSelector(".playing.finder");
    check(true, "次のラウンドで描く人が入れ替わる");
    // 1回目の答え合わせが終わってから D が観戦として入る
    await D.goto(URL);
    await D.fill(".name", "みるだけD");
    await D.click(".to-online");
    await D.fill(".code", code);
    await D.click(".join");
    await D.waitForSelector(".playing .role.watch");
    check((await D.$(".tap-confirm")) === null, "始まった部屋には観戦として入り、指摘はできない");
    await A.waitForSelector(".chip.watch");
    check(true, "ほかの人に観戦中の人数が見える");
    await shot(D, "04b-watch");
    await C.click(".leave-game");
    await C.click(".exit-game .confirm");
    await C.click(".rejoin");
    await C.waitForSelector(".playing .role:not(.watch)");
    check(true, "対戦途中で退出しても自分の席へ戻れる");
    for (const p of [A, B, C, D]) await p.waitForSelector(".finale", { timeout: 60000 });
    check((await A.$$(".score-row")).length === 3, "結果に3人が並ぶ(観戦の人は入らない)");
    check((await D.textContent(".scores")).includes("名探偵"), "観戦者にも成功回数に応じた称号が見える");
    await A.waitForSelector('.podium [data-body="bunny"]');
    check(await D.locator(".reward").count() === 0, "観戦者には完走報酬が出ない");
    await shot(A, "05-finale");
    await A.click(".open-night");
    await A.click(".night-board button:has-text('今夜のベスト3')");
    await A.waitForSelector(".moment-book p:has-text('ピンポイント賞')");
    await shot(A,"05-best");
    await A.click(".scene-tabs button:last-child");
    check(await A.locator(".scene-tabs button:last-child").getAttribute("aria-pressed")==="true","ベスト3から珍プレー名鑑に切り替え");
    await A.click(".moment-book .dismiss");
    await A.click(".night-board .dismiss");
    check((await D.locator(".open-records").count()) === 0 && !await D.evaluate(() => localStorage.getItem("oi.records.online")), "観戦した試合は戦績に残らない");
    await B.click(".open-records");
    check((await B.textContent(".records .games")) === "1" && (await B.locator(".records .earned").allTextContents()).join("").includes("名探偵"), "オンラインで獲得した称号を確認できる");
    await B.keyboard.press("Escape");
    await B.click('[data-gift="beret"]');
    await A.waitForSelector('.podium [data-body="bunny"][data-hat="beret"]');
    check(true, "結果画面の装備変更も他の人に反映する");
    await C.reload();
    await C.click(".rejoin");
    await C.waitForSelector(".finale .score-row");
    await C.click(".open-records");
    check((await C.textContent(".records .games")) === "1", "結果画面で再接続しても二重に記録しない");
    await D.click(".open-gallery");
    await D.waitForSelector(".gallery .save-png:enabled");
    check((await D.locator(".gallery option").count()) === 2, "途中観戦は参加後の答え合わせだけを見返せる");
    await A.click(".rematch");
    for (const p of [A, B, C, D]) await p.waitForSelector(".lobby");
    check(true, "部屋主が待合室に戻せる");
    await C.waitForSelector(".records", { state: "detached" });
    await D.waitForSelector(".gallery", { state: "detached" });
    check(true, "待合室に戻ると観戦者のアルバムも閉じる");
    await A.waitForFunction(() => document.querySelectorAll(".player").length === 4);
    check((await D.$(".player.me")) !== null, "観戦していた人は待合室で参加者になる");
    check(errs.length === 0, `画面のエラーなし ${errs.join(" / ")}`);
  } finally {
    await browser.close();
  }
}
