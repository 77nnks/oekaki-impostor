// 通信がないときの遊び方(ブラウザ版)。ページと絵の控えは client/sw.js が持つ。
import { ART, type ArtEntry } from "../../shared/src/art";
import { getServerUrl, IS_APP } from "./net";
import { DAILY_KEY, dayOf, finished, parseDays, questions } from "./today";

const SHELF = "oi-art"; // client/sw.js と同じ名前
let stock = new Set<string>();

/** 端末に控えてある絵を数え直す */
async function count() {
  const keys = await (await caches.open(SHELF)).keys();
  stock = new Set(keys.map((k) => /\/art\/(.+)\.webp$/.exec(k.url)?.[1] ?? ""));
}

/** 通信がないときは、端末に控えてある絵だけに絞る。pool に1枚もなければ、控え全体から選ぶ */
export function onHand(pool: readonly ArtEntry[]): readonly ArtEntry[] {
  if (navigator.onLine || !stock.size) return pool;
  const kept = pool.filter((a) => stock.has(a.id));
  if (kept.length) return kept;
  const any = ART.filter((a) => stock.has(a.id));
  return any.length ? any : pool;
}

/** 今日の5問の絵を控えておく。電車などで通信が切れても続けられるように */
async function keepToday() {
  const day = dayOf(Date.now());
  if (!navigator.onLine || finished(parseDays(localStorage.getItem(DAILY_KEY))[day])) return;
  const shelf = await caches.open(SHELF);
  for (const { art } of questions(day)) {
    const path = `/art/${art.id}.webp`;
    if (!await shelf.match(path, { ignoreVary: true })) await shelf.add(path);
  }
}

export function setupOffline() {
  const mark = () => document.documentElement.classList.toggle("offline", !navigator.onLine);
  mark();
  addEventListener("online", mark);
  addEventListener("offline", mark);
  // アプリ版は本体が端末にある。通信量を抑える設定の人には、先に読み込ませない
  const saver = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
  if (IS_APP || !import.meta.env.PROD || !("serviceWorker" in navigator) || saver) return;
  addEventListener("offline", () => void count().catch(() => {}));
  void (async () => {
    await count();
    await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    if (getServerUrl() === location.origin) await keepToday();
  })().catch(() => {}); // 控えられなくても、通信があれば今までどおり遊べる
}
