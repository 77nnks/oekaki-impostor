// ブラウザ版の控え(Service Worker)。通信がなくても開けて、2回目からは控えからすぐ開けるようにする。
// VERSION と FILES は、ビルドのとき vite.config.ts が実際のファイルの一覧から入れる。
// 開くページは必ず先に通信で取りに行く。控えを先に出すと、公開後も古い版で部屋に入れなくなるため。
const VERSION = "__VERSION__";
const FILES = __FILES__;
const SHELL = `oi-shell-${VERSION}`;
const ART = "oi-art"; // client/src/offline.ts と同じ名前
const ART_LIMIT = 60; // 1枚およそ300KB
const PAGE_WAIT_MS = 4000;
const ART_WAIT_MS = 8000;

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const shell = await caches.open(SHELL);
    await Promise.all(FILES.map(async (path) => {
      // /assets/ は中身が変わると名前も変わるので、前の版の控えを使い回せる
      const old = path.startsWith("/assets/") && await caches.match(path);
      const res = old || await fetch(path, { cache: "no-cache" });
      if (!res.ok) throw new Error(`${path}: ${res.status}`);
      await shell.put(path, res);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith("oi-shell-") && name !== SHELL) await caches.delete(name);
    await self.clients.claim();
  })());
});

const saved = async (path) => (await caches.open(SHELL)).match(path, { ignoreVary: true });

async function page(request) {
  const live = fetch(request);
  live.catch(() => {});
  const wait = new Promise((ok) => setTimeout(ok, PAGE_WAIT_MS));
  const res = await Promise.race([live, wait]).catch(() => undefined);
  if (res && res.status < 500) return res;
  const copy = await saved("/");
  if (!copy) return live;
  // 控えを開いたことをページに伝える。電波はあるのにサーバーへ届かないときは、ページからは分からないため
  return new Response((await copy.text()).replace("<html", "<html data-saved"), { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

async function art(e, path) {
  const shelf = await caches.open(ART);
  const hit = await shelf.match(path, { ignoreVary: true });
  if (hit) return hit;
  // 返事が来ないまま待ち続けると、絵を待つ画面から進めなくなる
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), ART_WAIT_MS);
  const res = await fetch(e.request, { signal: stop.signal }).finally(() => clearTimeout(timer));
  if (res.status === 200) {
    const copy = res.clone();
    e.waitUntil((async () => {
      await shelf.put(path, copy);
      const keys = await shelf.keys();
      await Promise.all(keys.slice(0, Math.max(0, keys.length - ART_LIMIT)).map((k) => shelf.delete(k)));
    })().catch(() => {})); // 空きがなくて控えられなくても、絵は出せる
  }
  return res;
}

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (e.request.mode === "navigate") {
    if (url.pathname === "/") e.respondWith(page(e.request));
  } else if (url.pathname.startsWith("/art/")) {
    e.respondWith(art(e, url.pathname));
  } else if (FILES.includes(url.pathname)) {
    e.respondWith(saved(url.pathname).then((res) => res ?? fetch(e.request)));
  }
});
