// 今日の挑戦: 毎日0時(日本時間)に変わる5問。全員が同じ問題で、記録できるのは1日1回。
import { ART_WIDTH as W, ART_HEIGHT as H } from "../../shared/src/art";
import { icon } from "./artwork";
import { bookButton, collect, swapButton } from "./doodle-book";
import { drawnToday, openDiary } from "./diary";
import { bond } from "./bond";
import { getServerUrl } from "./net";
import { drawStroke, forgetArt, loadArt } from "./paint";
import { askToKeep } from "./offline";
import { panel } from "./panel";
import { portrait } from "./portrait";
import { sendText } from "./share";
import { setScene, sfx } from "./sound";
import { findSeconds, memorizeSeconds, doodleOf, reach, spotStrokes } from "./spot";
import { DAILY_KEY, dayOf, face, finished, FULL_MARKS, lastDays, longest, parseDays, QUESTIONS, questions, shareText, shortDay, streak, total } from "./today";
import { myAvatar } from "./wardrobe";
import { zoomButtons, bindZoom } from "./zoom";

const load = () => parseDays(localStorage.getItem(DAILY_KEY));
const gifts = [[3, "三日坊主やぶり"], [7, "目利きの常連"], [30, "毎日名探偵"]] as const;

/** タイトルのボタン。まだの日は目立たせ、終わった日は点を見せる */
export function dailyButton() {
  const day = dayOf(Date.now());
  const days = load();
  const run = streak(days, day);
  const done = finished(days[day]);
  const note = done ? `${total(days[day])}/${FULL_MARKS}点${run > 1 ? ` ・ ${run}日連続` : ""}`
    : days[day]?.length ? `あと${QUESTIONS - days[day].length}問`
    : run ? `${run}日連続中！` : "みんなと同じ5問";
  return `<button class="to-daily${done ? " done" : ""}">${icon("star")}<span>今日の挑戦</span><small>${note}</small></button>`;
}

export function daily() {
  const day = dayOf(Date.now());
  const list = questions(day);
  const avatar = myAvatar();
  const dialog = panel("daily", `今日の挑戦 ${shortDay(day)}`, `
    <div class="run-stats"></div>
    <div class="stage"><div class="viewport"><canvas class="art" width="${W}" height="${H}"></canvas>
    <canvas class="ink" width="${W}" height="${H}"></canvas></div>${zoomButtons}<div class="daily-card"></div></div>
    <div class="mission" role="status"></div>
    <div class="challenge-controls"><button class="share">結果を送る</button><button class="advance primary"></button></div>`);
  dialog.classList.add("challenge");
  const get = <T extends HTMLElement>(sel: string) => dialog.querySelector<T>(sel)!;
  const ink = get<HTMLCanvasElement>(".ink");
  const art = get<HTMLCanvasElement>(".art").getContext("2d")!;
  const marks = ink.getContext("2d")!;
  const message = get(".mission");
  const next = get<HTMLButtonElement>(".advance");
  const share = get<HTMLButtonElement>(".share");
  const card = get(".daily-card");
  const focus = bindZoom(ink)!;
  const book = bookButton(next);
  const swap = swapButton(next, art, marks);
  let days = load();
  let timer = 0;
  let step: "rest" | "memorize" | "find" = "rest";
  let misses = 0;

  const update = () => {
    const mine = days[day] ?? [];
    get(".run-stats").innerHTML = `<span class="daily-marks" aria-label="${mine.length}問終わり、${total(mine)}点">${list.map((_, i) => face(mine[i])).join("")}</span><span>${total(mine)} / ${FULL_MARKS}点</span>`;
  };

  /** はじめと終わりに絵へ重ねる、この1週間の記録 */
  function showCard() {
    const run = streak(days, day);
    const best = longest(days);
    const gift = gifts.find(([n]) => n > best);
    card.innerHTML = `<div>${portrait(avatar, "proud")}
      <strong>${run ? `🔥 ${run}日連続` : "毎日5問、みんな同じ問題"}</strong>
      <ol aria-label="この1週間">${lastDays(day, 7).map((d) => `<li class="${finished(days[d]) ? "done" : ""}${d === day ? " today" : ""}"><small>${shortDay(d)}</small><b>${finished(days[d]) ? total(days[d]) : "・"}</b></li>`).join("")}</ol>
      <p>最長 ${best}日${gift ? ` ・ ${gift[0]}日連続で称号「${gift[1]}」` : ""}</p></div>`;
    card.hidden = false;
  }

  function finish() {
    askToKeep();
    step = "rest";
    showCard();
    swap.hide();
    book(true);
    message.textContent = `今日は${total(days[day])}点！ 次の問題は日本時間の0時に届くよ。`;
    share.hidden = false;
    next.hidden = false;
    // 次に遊べるものへつなぐ。閉じるボタンは右上にある
    const draw = !drawnToday();
    next.textContent = draw ? "今日のお題を描く" : "閉じる";
    next.onclick = () => {
      dialog.close();
      if (draw) openDiary();
    };
  }

  function countdown(seconds: number, title: string, done: () => void) {
    const until = performance.now() + 1000 * seconds;
    const tick = () => {
      const left = Math.ceil((until - performance.now()) / 1000);
      if (left <= 0) { clearInterval(timer); done(); }
      else message.textContent = `${title}　${left}秒`;
    };
    timer = window.setInterval(tick, 100);
    tick();
  }

  async function play() {
    const index = days[day]?.length ?? 0;
    const { art: entry, spot } = list[index];
    next.hidden = true;
    card.hidden = true;
    swap.hide();
    book(false);
    message.textContent = "絵を準備しています…";
    const img = await loadArt(entry.id, entry.palette);
    if (!dialog.open) return;
    // 代わりの絵で遊ぶと、ほかの人と違う問題になってしまう
    if (!(img instanceof HTMLImageElement)) {
      // ほかの遊び方で失敗したときの代わりの絵が残っていることもあるので、捨ててから読み込み直してもらう
      forgetArt(entry.id);
      message.textContent = "絵を読み込めませんでした。通信を確かめてね。";
      next.textContent = "もう一度読み込む";
      next.hidden = false;
      return;
    }
    focus(1);
    marks.clearRect(0, 0, W, H);
    art.drawImage(img, 0, 0, W, H);
    const strokes = spotStrokes(spot, art.getImageData(spot.x, spot.y, 1, 1).data, entry.palette);

    const name = doodleOf(spot);

    function result(mark: number) {
      step = "rest";
      clearInterval(timer);
      ink.classList.remove("tappable");
      misses = 0;
      let extra = "";
      const old = longest(days);
      // 別のタブで先に進めていたら、そちらの記録を残す
      const saved = load();
      if ((saved[day]?.length ?? 0) === index) {
        saved[day] = [...(saved[day] ?? []), mark];
        localStorage.setItem(DAILY_KEY, JSON.stringify(saved));
        if (mark) {
          bond(avatar, 10);
          extra = collect(name);
        }
      }
      days = saved;
      if (mark) sfx.good(); else sfx.bad();
      focus(1);
      swap.show(img, strokes, spot, mark ? "#15876e" : "#d54032");
      update();
      const gift = gifts.find(([n]) => old < n && longest(days) >= n);
      message.textContent = (mark === 2 ? `お見事！「${name}」発見 ＋2点` : mark ? `「${name}」を見つけた！ ＋1点` : `正解は赤い丸の「${name}」！`) + extra + (gift ? `　称号「${gift[1]}」解放！` : "");
      const done = finished(days[day]);
      next.textContent = done ? "結果を見る" : `次の絵へ（${days[day].length + 1}/${QUESTIONS}）`;
      next.onclick = done ? finish : play;
      next.hidden = false;
    }

    ink.onpointerdown = (e) => {
      if (step !== "find" || !e.isPrimary) return;
      const b = ink.getBoundingClientRect();
      const x = (e.clientX - b.x) * W / b.width;
      const y = (e.clientY - b.y) * H / b.height;
      if (Math.hypot(x - spot.x, y - spot.y) <= reach(spot)) return result(misses ? 1 : 2);
      if (++misses > 1) return result(0);
      sfx.bad();
      marks.lineWidth = 12;
      marks.strokeStyle = "#d54032";
      marks.beginPath();
      marks.moveTo(x - 26, y - 26); marks.lineTo(x + 26, y + 26);
      marks.moveTo(x + 26, y - 26); marks.lineTo(x - 26, y + 26);
      marks.stroke();
      clearInterval(timer);
      countdown(Math.max(1, (deadline - performance.now()) / 1000), "おしい！ あと1回", () => result(0));
    };
    let deadline = 0;
    step = "memorize";
    countdown(memorizeSeconds(spot.difficulty), "元の絵を覚えよう", () => {
      focus(1);
      for (const s of strokes) drawStroke(art, s);
      step = "find";
      ink.classList.add("tappable");
      sfx.step();
      deadline = performance.now() + 1000 * findSeconds(spot.difficulty);
      countdown(findSeconds(spot.difficulty), misses ? "増えた落書きをタップ！ あと1回" : "増えた落書きをタップ！", () => result(0));
    });
    pause(); // 読み込みを待つ間に画面を離れていたら、始めずに止めておく
  }

  // 1日1回なので、電話などで画面を離れた問題は時間切れにせず、同じ問題をやり直せるようにする
  const pause = () => {
    if (!document.hidden || step === "rest") return;
    clearInterval(timer);
    step = "rest";
    ink.classList.remove("tappable");
    art.fillStyle = "#fff4d3";
    art.fillRect(0, 0, W, H);
    marks.clearRect(0, 0, W, H);
    // 外した1回は戻さない(場所の手がかりを得てから2回タップできてしまうため)
    message.textContent = `画面を離れたので止めました。${misses ? "タップはあと1回のままです。" : ""}`;
    next.textContent = "この問題をやり直す";
    next.hidden = false;
  };
  document.addEventListener("visibilitychange", pause);
  dialog.addEventListener("close", () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", pause);
    setScene("palette");
  });

  share.onclick = () => void sendText(shareText(day, days, `${getServerUrl()}/`), message, "結果をコピーしました。友達に貼り付けて送ろう！");

  setScene("clue");
  marks.fillStyle = "#fff4d3";
  marks.fillRect(0, 0, W, H);
  share.hidden = true;
  update();
  if (finished(days[day])) finish();
  else {
    showCard();
    book(true);
    message.textContent = "増えた落書きを探そう。1問につきタップは2回まで！";
    next.textContent = days[day]?.length ? `つづきから（${days[day].length + 1}/${QUESTIONS}）` : "挑戦する";
    next.onclick = play;
  }
  return dialog;
}
