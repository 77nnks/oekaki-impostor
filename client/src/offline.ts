// 通信がないときの遊び方(ブラウザ版)。ページと絵の控えは client/sw.js が持つ。
import { ART, type ArtEntry } from "../../shared/src/art";
import { getServerUrl, IS_APP } from "./net";
import { DAILY_KEY, dayOf, finished, parseDays, questions } from "./today";

const SHELF = "oi-art"; // client/sw.js と同じ名前
let stock = new Set<string>();
/** サーバーに届かないか。電波があっても届かないことがある。控えのページには sw.js が印を付ける */
let cut = document.documentElement.hasAttribute("data-saved");
let retry = 0;

export const connected = () => navigator.onLine && !cut;
const mark = () => document.documentElement.classList.toggle("offline", !connected());

/** 端末に控えてある絵を数え直す */
async function count() {
  const keys = await (await caches.open(SHELF)).keys();
  stock = new Set(keys.map((k) => /\/art\/(.+)\.webp$/.exec(k.url)?.[1] ?? ""));
}

/** サーバーに届くか確かめる。届かない間は、届くまで時々試す */
export async function checkServer() {
  if (IS_APP || !import.meta.env.PROD) return;
  clearTimeout(retry);
  cut = !await fetch(`${getServerUrl()}/health`, { cache: "no-store", signal: AbortSignal.timeout(4000) }).then((r) => r.ok, () => false);
  clearTimeout(retry);
  if (cut) {
    await count().catch(() => {});
    retry = window.setTimeout(checkServer, 15000);
  }
  mark();
}

/** 通信がないときは、端末に控えてある絵だけに絞る。pool に1枚もなければ、控え全体から選ぶ */
export function onHand(pool: readonly ArtEntry[]): readonly ArtEntry[] {
  if (connected() || !stock.size) return pool;
  const kept = pool.filter((a) => stock.has(a.id));
  if (kept.length) return kept;
  const any = ART.filter((a) => stock.has(a.id));
  return any.length ? any : pool;
}

/** 今日の5問の絵を控えておく。電車などで通信が切れても続けられるように */
async function keepToday() {
  const day = dayOf(Date.now());
  if (!connected() || finished(parseDays(localStorage.getItem(DAILY_KEY))[day])) return;
  const shelf = await caches.open(SHELF);
  for (const { art } of questions(day)) {
    const path = `/art/${art.id}.webp`;
    if (!await shelf.match(path, { ignoreVary: true })) await shelf.add(path);
  }
}

/** 端末の空きが減ったときなどに、ブラウザが記録や絵日記を勝手に消さないよう頼む。残したい記録ができてから呼ぶ(確認を出すブラウザがあるため) */
let asked = false;
export function askToKeep() {
  if (asked || IS_APP || !navigator.storage?.persist) return;
  asked = true;
  void navigator.storage.persisted().then((kept) => kept || navigator.storage.persist()).catch(() => {});
}

export function setupOffline() {
  mark();
  addEventListener("online", mark);
  addEventListener("offline", mark);
  // アプリ版は本体が端末にある。通信量を抑える設定の人には、先に読み込ませない
  const saver = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
  if (cut) void checkServer();
  if (IS_APP || !import.meta.env.PROD || !("serviceWorker" in navigator) || saver) return;
  addEventListener("offline", () => void count().catch(() => {}));
  void (async () => {
    await count();
    await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    if (getServerUrl() === location.origin) await keepToday();
  })().catch(() => {}); // 控えられなくても、通信があれば今までどおり遊べる
}
