// 挑戦状: 絵にこっそり描き足してリンクで送り、受け取った人が好きな時に見破る。部屋も同時の接続もいらない。
import { ART, ART_HEIGHT as H, ART_WIDTH as W, findArt, HIT_CELLS } from "../../shared/src/art";
import { PAINT_BRUSHES, type BrushSize, type Stroke } from "../../shared/src/protocol";
import { hitCycle, MAX_POINTS } from "../../server/src/game/paint";
import { decodeLetter, letterBytes, letterUrl, MAX_BYTES, MAX_SPOTS, spotsOf, tidy, type Letter } from "./letter";
import { getServerUrl } from "./net";
import { onHand } from "./offline";
import { drawStroke, forgetArt, loadArt } from "./paint";
import { panel } from "./panel";
import { portrait } from "./portrait";
import { sendText } from "./share";
import { setScene, sfx } from "./sound";
import { myAvatar } from "./wardrobe";
import { bindZoom, zoomButtons } from "./zoom";

const MEMORIZE = 15;
const FIND = 45;
const LIVES = 3;
const BRUSH_NAMES: Record<string, string> = { pen: "ペン", marker: "マーカー", watercolor: "水彩", pencil: "鉛筆", spray: "スプレー" };
const SIZE_NAMES = ["細", "中", "太"];

const stage = (cover: string) => `<div class="stage"><div class="viewport"><canvas class="art" width="${W}" height="${H}"></canvas>
  <canvas class="ink" width="${W}" height="${H}"></canvas></div>${zoomButtons}${cover}</div>`;

function layers(dialog: HTMLElement) {
  const ink = dialog.querySelector<HTMLCanvasElement>(".ink")!;
  const at = (e: PointerEvent): [number, number] => {
    const b = ink.getBoundingClientRect();
    return [Math.min(W, Math.max(0, (e.clientX - b.x) * W / b.width)), Math.min(H, Math.max(0, (e.clientY - b.y) * H / b.height))];
  };
  return { ink, at, art: dialog.querySelector<HTMLCanvasElement>(".art")!.getContext("2d")!, marks: ink.getContext("2d")!, focus: bindZoom(ink)! };
}

/** 本物の絵だけを返す。代わりの絵では描いた場所の意味が変わるので、失敗として扱う */
async function realArt(id: string) {
  const img = await loadArt(id, findArt(id)!.palette);
  if (img instanceof HTMLImageElement) return img;
  forgetArt(id);
  return null;
}

/** 閉じても、アプリを開いている間は描きかけを残す */
let draft: { art: string; strokes: Stroke[] } | null = null;

export function writeLetter(name: string) {
  const dialog = panel("duel", "挑戦状を送る", `
    <div class="run-stats"><span class="count"></span><span class="gauge"></span></div>
    ${stage("")}
    <div class="duel-tools"><div class="colors" role="group" aria-label="色"></div>
      <div class="row">${SIZE_NAMES.map((n, i) => `<button data-size="${i}" aria-label="太さ ${n}">${n}</button>`).join("")}
      <select aria-label="筆">${PAINT_BRUSHES.map((b) => `<option value="${b}">${BRUSH_NAMES[b]}</option>`).join("")}</select>
      <button class="undo">↶ 戻す</button></div></div>
    <div class="mission" role="status"></div>
    <div class="challenge-controls"><button class="other">別の絵</button><button class="advance primary">送る</button></div>`);
  dialog.classList.add("challenge");
  const get = <T extends HTMLElement>(sel: string) => dialog.querySelector<T>(sel)!;
  const { ink, at, art, marks, focus } = layers(dialog);
  const message = get(".mission");
  const send = get<HTMLButtonElement>(".advance");
  const undo = get<HTMLButtonElement>(".undo");
  const other = get<HTMLButtonElement>(".other");
  const done = document.createElement("canvas");
  done.width = W;
  done.height = H;
  const kept = done.getContext("2d")!;
  let color = "", size: BrushSize = 1;
  let active: Stroke | null = null;
  let ready = false;
  const letter = (strokes = draft!.strokes): Letter => ({ art: draft!.art, name, strokes });
  const problem = (strokes: Stroke[]) =>
    strokes.length > 200 || letterBytes(letter(strokes)) > MAX_BYTES ? "インクを使い切りました。戻すか、このまま送ろう。"
      : spotsOf(strokes).count > MAX_SPOTS ? `描き足せるのは${MAX_SPOTS}か所まで。` : "";

  function show() {
    marks.clearRect(0, 0, W, H);
    marks.drawImage(done, 0, 0);
    if (active) drawStroke(marks, active);
  }
  /** 絵と名前の分を除いて数え、描く前を100%にする */
  function inkLeft() {
    const base = letterBytes(letter([]));
    return Math.max(0, Math.floor(100 * (MAX_BYTES - letterBytes(letter())) / (MAX_BYTES - base)));
  }
  function update() {
    kept.clearRect(0, 0, W, H);
    for (const s of draft!.strokes) drawStroke(kept, s);
    show();
    const { count } = spotsOf(draft!.strokes);
    get(".count").textContent = `加筆 ${count} / ${MAX_SPOTS}か所`;
    get(".gauge").textContent = `インク 残り${inkLeft()}%`;
    send.disabled = !ready || !count;
    undo.disabled = !draft!.strokes.length;
  }
  const press = (sel: string, on: (b: HTMLButtonElement) => boolean) =>
    dialog.querySelectorAll<HTMLButtonElement>(sel).forEach((b) => b.setAttribute("aria-pressed", String(on(b))));
  const pickSize = (n: BrushSize) => { size = n; press("[data-size]", (b) => b.dataset.size === String(n)); };
  const pickColor = (c: string) => { color = c; press("[data-color]", (b) => b.dataset.color === c); };

  async function open(id: string, strokes: Stroke[]) {
    draft = { art: id, strokes };
    ready = false;
    other.disabled = true;
    update();
    message.textContent = "絵を準備しています…";
    const { palette } = findArt(id)!;
    get(".colors").innerHTML = palette.map((c, i) => `<button data-color="${c}" style="background:${c}" aria-label="色 ${i + 1}"></button>`).join("");
    dialog.querySelectorAll<HTMLButtonElement>("[data-color]").forEach((b) => b.onclick = () => pickColor(b.dataset.color!));
    pickColor(palette[0]);
    const img = await realArt(id);
    if (!dialog.open) return;
    other.disabled = false;
    focus(1);
    if (!img) {
      art.fillStyle = "#fff4d3";
      art.fillRect(0, 0, W, H);
      message.textContent = "絵を読み込めませんでした。通信を確かめて「別の絵」を押してね。";
      return;
    }
    art.drawImage(img, 0, 0, W, H);
    ready = true;
    message.textContent = "ばれないように描き足して、友達にリンクを送ろう！";
    update();
  }

  ink.classList.add("tappable");
  ink.onpointerdown = (e) => {
    if (!ready || !e.isPrimary || e.button !== 0) return;
    ink.setPointerCapture(e.pointerId);
    active = { color, brush: get<HTMLSelectElement>("select").value as Stroke["brush"], size, points: at(e).map(Math.round) };
    show();
  };
  ink.onpointermove = (e) => {
    if (!active || !ink.hasPointerCapture(e.pointerId) || active.points.length >= MAX_POINTS * 2) return;
    const [x, y] = at(e);
    if (Math.hypot(x - active.points.at(-2)!, y - active.points.at(-1)!) < 3) return;
    active.points.push(Math.round(x), Math.round(y));
    show();
  };
  ink.onpointerup = (e) => {
    if (!active || !ink.hasPointerCapture(e.pointerId)) return;
    const strokes = [...draft!.strokes, { ...active, points: tidy(active.points) }];
    active = null;
    const trouble = problem(strokes);
    if (trouble) sfx.bad();
    else draft!.strokes = strokes;
    message.textContent = trouble || "描けたら「送る」。受け取った人は元の絵を15秒見てから探すよ。";
    update();
  };
  // 2本指の拡大に切り替わったときなどは、描きかけの線を捨てる
  ink.onlostpointercapture = () => { if (active) { active = null; show(); } };
  undo.onclick = () => { draft!.strokes = draft!.strokes.slice(0, -1); update(); };
  dialog.onkeydown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); undo.click(); }
  };
  dialog.querySelectorAll<HTMLButtonElement>("[data-size]").forEach((b) => b.onclick = () => pickSize(Number(b.dataset.size) as BrushSize));
  const random = () => {
    const pool = onHand(ART.filter((a) => a.id !== draft?.art));
    return pool[Math.floor(Math.random() * pool.length)].id;
  };
  other.onclick = () => {
    if (draft!.strokes.length && !window.confirm("描き足した線を消して、別の絵にしますか？")) return;
    void open(random(), []);
  };
  send.onclick = () => {
    const { count } = spotsOf(draft!.strokes);
    void sendText(`${name}さんからの挑戦状！ 絵に描き足した${count}か所を見破れる？\n${letterUrl(letter(), getServerUrl())}`,
      message, "リンクをコピーしました。友達に貼り付けて送ろう！");
  };
  setScene("clue");
  dialog.addEventListener("close", () => setScene("palette"));
  pickSize(1);
  void (draft ? open(draft.art, draft.strokes) : open(random(), []));
  return dialog;
}

/** 届いた挑戦状を開く。reply は「お返しを描く」を押したとき */
export function openLetter(code: string, reply: () => void) {
  const letter = decodeLetter(code);
  if (!letter) {
    const dialog = panel("duel-broken", "挑戦状を開けませんでした", `<p>リンクが途中で切れているか、ページが古いようです。リンクの全体をコピーするか、ページを再読み込みしてください。</p>`);
    return dialog;
  }
  const { ids, boxes, count } = spotsOf(letter.strokes);
  const dialog = panel("duel", "挑戦状", `
    <div class="run-stats"><b></b><span class="count"></span></div>
    ${stage(`<div class="daily-card"><div>${portrait(myAvatar(), "focus")}<strong></strong><p>元の絵を${MEMORIZE}秒で覚えて、描き足された${count}か所を探そう。</p><p>はずれは${LIVES}回まで。</p></div></div>`)}
    <div class="mission" role="status"></div>
    <div class="challenge-controls"><button class="share" hidden>結果を返す</button><button class="reply" hidden>お返しを描く</button><button class="advance primary">受けて立つ</button></div>`);
  dialog.classList.add("challenge");
  const get = <T extends HTMLElement>(sel: string) => dialog.querySelector<T>(sel)!;
  const { ink, at, art, marks, focus } = layers(dialog);
  const message = get(".mission");
  const next = get<HTMLButtonElement>(".advance");
  const card = get(".daily-card");
  // 名前は送った人が自由に決められるので、必ず文字として入れる
  const from = letter.name || "友達";
  get("strong").textContent = `${from}さんからの挑戦状`;
  const found = new Set<number>();
  let lives = LIVES, timer = 0;
  let step: "rest" | "memorize" | "find" | "done" = "rest";
  let left = FIND;

  const update = () => {
    get(".run-stats b").textContent = "♥".repeat(lives) + "♡".repeat(LIVES - lives);
    get(".count").textContent = `見破り ${found.size} / ${count}か所`;
  };
  function countdown(seconds: number, title: string, done: () => void) {
    const until = performance.now() + 1000 * seconds;
    clearInterval(timer);
    const tick = () => {
      left = (until - performance.now()) / 1000;
      if (left <= 0) { clearInterval(timer); done(); }
      else message.textContent = `${title}　${Math.ceil(left)}秒`;
    };
    timer = window.setInterval(tick, 100);
    tick();
  }
  function circle(id: number, color: string) {
    const { left: l, right: r, top, bottom } = boxes.get(id)!;
    marks.beginPath();
    marks.ellipse((l + r) / 2, (top + bottom) / 2, (r - l) / 2 * 1.2 + 24, (bottom - top) / 2 * 1.2 + 24, 0, 0, Math.PI * 2);
    marks.lineWidth = 14; marks.strokeStyle = "white"; marks.stroke();
    marks.lineWidth = 8; marks.strokeStyle = color; marks.stroke();
  }
  function finish() {
    clearInterval(timer);
    step = "done";
    ink.classList.remove("tappable");
    focus(1);
    for (const id of boxes.keys()) circle(id, found.has(id) ? "#15876e" : "#d54032");
    const all = found.size === count;
    if (all) sfx.fanfare(); else sfx.bad();
    message.textContent = all ? `全部見破った！ ${from}さんに結果を返そう。` : `${count}か所中${found.size}か所。赤い丸が見逃した加筆だよ。`;
    get(".share").hidden = get(".reply").hidden = false;
  }
  const seek = (seconds: number) => {
    step = "find";
    ink.classList.add("tappable");
    countdown(seconds, "描き足された所をタップ！", finish);
  };

  async function play() {
    next.hidden = true;
    message.textContent = "絵を準備しています…";
    const img = await realArt(letter!.art);
    if (!dialog.open) return;
    if (!img) {
      message.textContent = "絵を読み込めませんでした。通信を確かめてね。";
      next.textContent = "もう一度読み込む";
      next.hidden = false;
      return;
    }
    card.hidden = true;
    art.drawImage(img, 0, 0, W, H);
    step = "memorize";
    countdown(MEMORIZE, "元の絵を覚えよう", () => {
      focus(1);
      for (const s of letter!.strokes) drawStroke(art, s);
      sfx.step();
      seek(FIND);
    });
    pause(); // 読み込みを待つ間に画面を離れていたら、始めずに止めておく
  }
  ink.onpointerdown = (e) => {
    if (step !== "find" || !e.isPrimary) return;
    const [x, y] = at(e);
    const hit = hitCycle(ids, x, y, HIT_CELLS, found);
    if (hit !== null) {
      found.add(hit);
      circle(hit, "#15876e");
      sfx.good();
    } else if (hitCycle(ids, x, y, HIT_CELLS, new Set()) !== null) return; // 見つけ済みの場所
    else {
      lives--;
      sfx.bad();
      marks.lineWidth = 12;
      marks.strokeStyle = "#d54032";
      marks.beginPath();
      marks.moveTo(x - 26, y - 26); marks.lineTo(x + 26, y + 26);
      marks.moveTo(x + 26, y - 26); marks.lineTo(x - 26, y + 26);
      marks.stroke();
    }
    update();
    if (!lives || found.size === count) finish();
  };

  // 画面を離れたら止める。覚える途中ならやり直し、探す途中なら残り時間から続ける
  const pause = () => {
    if (!document.hidden || (step !== "memorize" && step !== "find")) return;
    clearInterval(timer);
    const finding = step === "find";
    const rest = left;
    step = "rest";
    ink.classList.remove("tappable");
    card.hidden = false;
    message.textContent = "画面を離れたので止めました。";
    next.textContent = "つづける";
    next.hidden = false;
    next.onclick = () => {
      next.hidden = true;
      card.hidden = true;
      next.onclick = play;
      if (finding) seek(rest); else void play();
    };
  };
  document.addEventListener("visibilitychange", pause);
  dialog.addEventListener("close", () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", pause);
    setScene("palette");
  });
  next.onclick = play;
  get<HTMLButtonElement>(".share").onclick = () => void sendText(
    `${from}さんの挑戦状、${count}か所中${found.size}か所を見破った！${found.size === count ? "🎉" : ""}\n${getServerUrl()}/`,
    message, `結果をコピーしました。${from}さんに送ろう！`);
  get<HTMLButtonElement>(".reply").onclick = () => { dialog.close(); reply(); };
  setScene("clue");
  marks.lineCap = "round";
  update();
  return dialog;
}
