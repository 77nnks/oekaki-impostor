// 一覧を区切る。項目はDOMに残し、サイズ変更後も今見ていた項目のページを開く。
export function paginate(list: Element, container: Element, count: () => number) {
  const items = Array.from(list.children) as HTMLElement[];
  const controls = document.createElement("div");
  controls.className = "pager";
  controls.innerHTML = '<button aria-label="前のページ">‹</button><span aria-live="polite"></span><button aria-label="次のページ">›</button>';
  container.append(controls);
  const [prev, next] = controls.querySelectorAll("button");
  let index = Math.max(0, items.findIndex(item => item.getAttribute("aria-pressed") === "true"));
  function show() {
    const n = count();
    const pages = Math.ceil(items.length/n);
    const page = Math.floor(index/n);
    items.forEach((item, i) => item.hidden = Math.floor(i/n) !== page);
    controls.hidden = pages <= 1;
    controls.querySelector("span")!.textContent = `${page+1} / ${pages}`;
    prev.disabled = !page;
    next.disabled = page + 1 >= pages;
  }
  prev.onclick = () => { index = (Math.floor(index/count())-1)*count(); show(); };
  next.onclick = () => { index = (Math.floor(index/count())+1)*count(); show(); };
  show();
  const controller = new AbortController();
  const disconnect = () => controller.abort();
  window.addEventListener("resize", show, { signal:controller.signal });
  list.closest("dialog")?.addEventListener("close", disconnect, { once:true, signal:controller.signal });
  return disconnect;
}

/** game は選ばれている種目の名前。「ルール設定」のページを開かなくても、何で遊ぶかが分かるようにボタンに出す */
export function bookTabs(root: HTMLElement, second: boolean, game = "") {
  const lobby = root.classList.contains("lobby");
  const nav = document.createElement("nav");
  nav.className = "book-tabs";
  nav.innerHTML = `<button>${lobby ? "メンバー" : "試合結果"}</button><button>${lobby ? "ルール設定" : "報酬・アルバム"}</button>`;
  const [first, last] = nav.querySelectorAll("button");
  const turn = (right: boolean) => {
    root.classList.toggle("second-page", right);
    first.setAttribute("aria-pressed", String(!right));
    last.setAttribute("aria-pressed", String(right));
  };
  first.onclick = () => turn(false);
  last.onclick = () => turn(true);
  root.prepend(nav);
  const advance = document.createElement("button");
  advance.className = "turn-page primary";
  advance.textContent = lobby ? (game ? game + " ・ ルール  ›" : "ルールを確認する  ›") : "報酬・アルバムへ  ›";
  advance.onclick = () => { turn(true); last.focus(); };
  // 待合室では、設定のページを開かなくてもそのまま始められるようにする
  const start = lobby ? root.querySelector<HTMLButtonElement>(".start") : null;
  if (start) {
    const quick = document.createElement("button");
    quick.className = "quick-start primary";
    quick.textContent = start.textContent === "はじめる" && start.disabled ? "2人から開始" : start.textContent;
    quick.disabled = start.disabled;
    quick.onclick = () => start.click();
    advance.classList.remove("primary");
    advance.textContent = game ? game + " ・ 設定 ›" : "設定を変える ›";
    const row = document.createElement("div");
    row.className = "lobby-go";
    row.append(advance, quick);
    root.querySelector(".paper")!.append(row);
  } else root.querySelector(".paper")!.append(advance);
  turn(second);

  const scores = root.querySelector(".scores");
  const gifts = root.querySelector(".gift-list");
  function split(list: Element, count: () => number) {
    const box = document.createElement("div");
    box.className = "page-group";
    list.replaceWith(box);
    box.append(list);
    return paginate(list, box, count);
  }
  const short = () => innerHeight < 720 && (innerWidth <= 840 || innerHeight <= 590);
  const endScores = scores && split(scores, () => short() ? 2 : 4);
  const endGifts = gifts && split(gifts, () => innerHeight < 620 ? 2 : short() ? 4 : innerWidth <= 620 ? 8 : 9);
  return () => { endScores?.(); endGifts?.(); };
}
