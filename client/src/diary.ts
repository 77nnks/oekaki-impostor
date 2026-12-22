// 今日のお題: 毎日0時(日本時間)に変わるお題で1枚描き、絵日記のカレンダーに残す。
// 絵は線のまま、この端末の IndexedDB に入れる(localStorage だと、絵で容量を使い切って戦績を保存できなくなるため)。
import { icon } from "./artwork";
import { readPages, writePages, type Page } from "./diary-file";
import { askToKeep } from "./offline";
import { panel } from "./panel";
import { easel, sketch, toolbox } from "./sketch";
import { setScene } from "./sound";
import { dayOf, shortDay } from "./today";
import { monthDays, moveMonth, topicOf } from "./topics";
import "./diary.css";

const wait = <T>(req: IDBRequest<T>) => new Promise<T>((ok, no) => {
  req.onsuccess = () => ok(req.result);
  req.onerror = () => no(req.error);
});
let opening: Promise<IDBDatabase> | undefined;
function book(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((ok, no) => {
    const req = indexedDB.open("oi-diary", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("pages", { keyPath: "day" });
    req.onsuccess = () => {
      // ブラウザに切られたら、次に使うときに開き直す
      req.result.onclose = () => { opening = undefined; };
      ok(req.result);
    };
    req.onerror = () => no(req.error);
  }).catch((e) => { opening = undefined; throw e; });
  return opening;
}
const pages = async (mode: IDBTransactionMode) => (await book()).transaction("pages", mode).objectStore("pages");
const load = async (day: string): Promise<Page | undefined> => wait((await pages("readonly")).get(day));
const all = async (): Promise<Page[]> => wait((await pages("readonly")).getAll());
/** 書き込みが端末に残るまで待つ */
async function save(page: Page) {
  const store = await pages("readwrite");
  const done = new Promise<void>((ok, no) => {
    store.transaction.oncomplete = () => ok();
    store.transaction.onabort = () => no(store.transaction.error);
  });
  if (page.lines.length) store.put(page);
  else store.delete(page.day);
  await done;
}

/** 控えのページを足す。同じ日の絵がこの端末にあれば、そちらを残す。足した日を返す */
async function add(list: readonly Page[]): Promise<string[]> {
  const store = await pages("readwrite");
  const done = new Promise<void>((ok, no) => {
    store.transaction.oncomplete = () => ok();
    store.transaction.onabort = () => no(store.transaction.error);
  });
  const have = new Set(await wait(store.getAllKeys()));
  const fresh = list.filter((p) => !have.has(p.day) && have.add(p.day));
  for (const p of fresh) store.put(p);
  await done;
  return fresh.map((p) => p.day);
}

/** 絵日記をファイルに控える・控えを読み込む画面。changed は絵が増えたときに呼ぶ */
function openBackup(list: Page[], changed: () => void) {
  const dialog = panel("diary-backup", "絵日記の控え", `
    <section><h3>ファイルに書き出す</h3>
      <p>全部の絵を1つのファイルにします。機種変更の前や、念のための控えに。</p>
      <button class="save-pages primary">書き出す</button></section>
    <section><h3>控えを読み込む</h3>
      <p>この端末にない日の絵だけを足します。今ある絵は変わりません。</p>
      <button class="load-pages">ファイルを選ぶ</button><input type="file" accept=".txt,text/plain" hidden></section>
    <div class="note" role="status"></div>`);
  dialog.classList.add("transfer");
  const note = dialog.querySelector<HTMLElement>(".note")!;
  const write = dialog.querySelector<HTMLButtonElement>(".save-pages")!;
  const input = dialog.querySelector("input")!;
  const show = () => {
    write.textContent = `書き出す（${list.length}枚）`;
    write.disabled = !list.length;
  };
  show();
  write.onclick = async () => {
    // 共有できる種類が限られているので、文字のファイルにする
    const file = new File([writePages(list)], `oekaki-diary-${dayOf(Date.now())}.txt`, { type: "text/plain" });
    try {
      if (await sendFile(file)) note.textContent = "書き出しました。別の端末ではこの画面で読み込めます。";
    } catch {
      note.textContent = "書き出せませんでした。";
    }
  };
  dialog.querySelector<HTMLButtonElement>(".load-pages")!.onclick = () => input.click();
  input.onchange = async () => {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    note.textContent = "読み込んでいます…";
    try {
      const got = readPages(await file.text(), dayOf(Date.now()));
      if (!got || got === "newer") {
        note.textContent = got ? "新しい版で作られた控えです。ゲームを最新版にしてから読み込んでください。" : "絵日記の控えではないようです。";
        return;
      }
      const days = await add(got.pages);
      const kept = got.pages.length - days.length;
      note.textContent = `${days.length}枚を足しました。${kept ? `${kept}枚は、同じ日の絵があるのでそのままです。` : ""}${got.broken ? `${got.broken}枚は壊れていて読めませんでした。` : ""}`;
      if (!days.length) return;
      list = await all();
      show();
      const today = dayOf(Date.now());
      if (days.includes(today)) mark(today, true);
      askToKeep();
      changed();
    } catch {
      note.textContent = "読み込めませんでした。今ある絵はそのままです。";
    }
  };
}

/** ファイルを渡す。共有の画面があれば出し、なければ保存する。保存したときだけ true */
async function sendFile(file: File): Promise<boolean> {
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file] }).catch((e: Error) => { if (e.name !== "AbortError") throw e; });
    return false;
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  return true;
}

function thumbnail(canvas: HTMLCanvasElement) {
  const small = document.createElement("canvas");
  small.width = 240;
  small.height = 160;
  small.getContext("2d")!.drawImage(canvas, 0, 0, 240, 160);
  return small.toDataURL("image/jpeg", .75);
}

/** 絵の下に、お題と日付を入れた画像 */
async function picture(canvas: HTMLCanvasElement, page: Pick<Page, "day" | "topic">) {
  const out = document.createElement("canvas");
  out.width = canvas.width;
  out.height = canvas.height + 120;
  const g = out.getContext("2d")!;
  g.fillStyle = "#fff4d3";
  g.fillRect(0, 0, out.width, out.height);
  g.drawImage(canvas, 0, 0);
  g.fillStyle = "#523828";
  g.textBaseline = "middle";
  g.font = `bold 52px ${getComputedStyle(document.body).fontFamily}`;
  g.fillText(`今日のお題「${page.topic}」`, 40, canvas.height + 62);
  g.textAlign = "right";
  g.fillText(shortDay(page.day), out.width - 40, canvas.height + 62);
  const blob = await new Promise<Blob | null>((ok) => out.toBlob(ok, "image/png"));
  if (!blob) throw new Error("PNGを作成できません");
  return new File([blob], `oekaki-${page.day}.png`, { type: blob.type });
}

/** 最後に描いた日。タイトルのボタンをすぐ出せるよう、日付だけを手前に控える */
const DRAWN_KEY = "oi.diary";
export const drawnToday = () => localStorage.getItem(DRAWN_KEY) === dayOf(Date.now());
const buttonNote = () => drawnToday() ? "描いた！" : `「${topicOf(dayOf(Date.now()))}」`;
export const diaryButton = () =>
  `<button class="to-diary${drawnToday() ? " done" : ""}">${icon("palette")}<span>今日のお題</span><small>${buttonNote()}</small></button>`;
function mark(day: string, drawn: boolean) {
  if (drawn) localStorage.setItem(DRAWN_KEY, day);
  else if (localStorage.getItem(DRAWN_KEY) === day) localStorage.removeItem(DRAWN_KEY);
  // 閉じた後に保存が終わることもあるので、出ているボタンをその場で直す
  const b = document.querySelector(".to-diary");
  b?.classList.toggle("done", drawnToday());
  if (b) b.querySelector("small")!.textContent = buttonNote();
}

export function openDiary() {
  // 開いたまま日付が変わることがあるので、画面を切り替えるたびに読み直す
  let today = "";
  const readDay = () => { today = dayOf(Date.now()); };
  const dialog = panel("diary", "今日のお題", `<div class="desk"><nav></nav><div class="diary-page"></div></div>`);
  dialog.classList.add("free-draw");
  const title = dialog.querySelector("h2")!;
  const nav = dialog.querySelector("nav")!;
  const body = dialog.querySelector<HTMLElement>(".diary-page")!;
  setScene("cloud");
  /** 画面を切り替える前に、まだ書き込んでいない線を保存する */
  let flush = async () => {};
  /** 後から始めた切り替えだけを画面に出す */
  let view = 0;
  let editing = false;
  let drew = false;

  function button(text: string, onclick: () => void, className = "") {
    const b = document.createElement("button");
    b.textContent = text;
    b.className = className;
    b.onclick = onclick;
    nav.append(b);
    return b;
  }
  function status() {
    const s = document.createElement("small");
    s.setAttribute("role", "status");
    nav.append(s);
    return s;
  }
  const clear = () => {
    dialog.onkeydown = null;
    nav.replaceChildren();
    body.replaceChildren();
  };
  async function send(api: ReturnType<typeof sketch>, page: Pick<Page, "day" | "topic">, note: HTMLElement) {
    try {
      if (await sendFile(await picture(api.still(), page))) note.textContent = "画像を保存しました";
    } catch {
      note.textContent = "画像を作れませんでした";
    }
  }

  /** 1日分の絵。今日なら描けて、描くたびに自動で保存する */
  async function show(day = dayOf(Date.now())) {
    const id = ++view;
    readDay();
    await flush();
    let page: Page | undefined, broken = false;
    try { page = await load(day); } catch { broken = true; }
    if (id !== view || !dialog.open) return;
    const editable = editing = day === today;
    const topic = page?.topic ?? topicOf(day);
    clear();
    title.textContent = editable ? "今日のお題" : `${shortDay(day)} のお題`;
    body.innerHTML = `<p class="prompt"></p><div class="paper-area">${easel}${editable ? toolbox : ""}</div>`;
    // 控えから読んだお題は誰でも書けるので、HTMLにせず文字として入れる
    body.querySelector(".prompt")!.textContent = `「${topic}」`;
    button("絵日記", () => void calendar(day.slice(0, 7)), "to-calendar");
    const replay = button("再生", () => void flush().then(api.replay), "movie");
    const share = button("画像を送る", () => void send(api, { day, topic }, note), "send-picture primary");
    const note = status();
    note.textContent = broken ? "この端末では絵日記を保存できません。画像で残してね" : editable && !page ? "描くと自動で保存されます" : "";
    let lines = page?.lines ?? [];
    let timer = 0, dirty = false;
    const refresh = () => { replay.disabled = share.disabled = !lines.length; };
    const write = async () => {
      clearTimeout(timer);
      // 読み込めなかった日に書くと、前の絵を消してしまうかもしれない
      if (!dirty || broken) return;
      dirty = false;
      try {
        await save({ day, topic, lines, thumb: thumbnail(dialog.querySelector(".sheet canvas")!) });
        mark(day, lines.length > 0);
        if (!dirty) note.textContent = lines.length ? "保存しました" : "";
      } catch {
        dirty = true;
        note.textContent = "保存できませんでした。画像で残してね";
      }
    };
    const api = sketch(dialog, { art: "", layers: [lines] }, editable ? (next) => {
      lines = next;
      dirty = drew = true;
      refresh();
      clearTimeout(timer);
      timer = window.setTimeout(write, 400);
    } : undefined);
    flush = write;
    refresh();
  }

  /** 1か月の絵を並べる */
  async function calendar(month: string) {
    const id = ++view;
    readDay();
    await flush();
    flush = async () => {};
    let list: Page[] = [], broken = false;
    try { list = await all(); } catch { broken = true; }
    if (id !== view || !dialog.open) return;
    clear();
    editing = false;
    title.textContent = "絵日記";
    const drawn = new Map(list.map((p) => [p.day, p]));
    const first = [today, ...drawn.keys()].sort()[0].slice(0, 7);
    button("← 前の月", () => void calendar(moveMonth(month, -1)), "month-back").disabled = month <= first;
    const label = document.createElement("strong");
    label.textContent = `${Number(month.slice(0, 4))}年${Number(month.slice(5))}月`;
    nav.append(label);
    button("次の月 →", () => void calendar(moveMonth(month, 1)), "month-next").disabled = month >= today.slice(0, 7);
    status().textContent = broken ? "絵日記を読み込めませんでした" : `今月 ${list.filter((p) => p.day.startsWith(month)).length}枚 ・ 全部で ${list.length}枚`;
    button("今日のお題を描く", () => void show(), "to-today primary");
    // 読み込めないときに控えを作ると、空のファイルになってしまう
    button("控え", () => openBackup(list, () => void calendar(month)), "to-backup").disabled = broken;
    const grid = document.createElement("div");
    grid.className = "diary-month";
    for (const name of "日月火水木金土") {
      const head = document.createElement("span");
      head.textContent = name;
      grid.append(head);
    }
    for (const day of monthDays(month)) {
      const page = day ? drawn.get(day) : undefined;
      const cell = document.createElement(page || day === today ? "button" : "div");
      if (!day) cell.style.visibility = "hidden";
      cell.className = `diary-day${day === today ? " today" : ""}`;
      if (day) cell.innerHTML = `<b>${Number(day.slice(8))}</b>`;
      if (page) {
        const img = document.createElement("img");
        img.src = page.thumb;
        img.alt = "";
        cell.append(img);
        cell.title = page.topic;
        cell.dataset.day = page.day;
      }
      if (cell instanceof HTMLButtonElement) {
        cell.setAttribute("aria-label", `${shortDay(day!)} ${page ? `「${page.topic}」` : "まだ描いていません"}`);
        cell.onclick = () => void show(day!);
      }
      grid.append(cell);
    }
    grid.style.setProperty("--weeks", String(Math.ceil(monthDays(month).length / 7)));
    body.append(grid);
  }

  // スマホでは、別のアプリへ移ったまま閉じられることがある
  const leave = () => {
    if (document.hidden) return void flush();
    // 次の日に戻ってきたら、新しいお題を出す(描きかけは、描いた日の絵として保存される)
    if (editing && dayOf(Date.now()) !== today) void show();
  };
  document.addEventListener("visibilitychange", leave);
  // 閉じると用紙が消えるので、その前に縮小画像を作る
  dialog.addEventListener("close", () => {
    document.removeEventListener("visibilitychange", leave);
    setScene("palette");
    if (drew) askToKeep();
  });
  dialog.addEventListener("close", () => void flush(), { capture: true });
  void show();
  return dialog;
}
