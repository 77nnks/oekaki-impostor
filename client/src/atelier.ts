import { level, xp } from "./bond";
import { paginate } from "./pages";
import { icon as artIcon } from "./artwork";
import { byId, catalog, keys, slots, type Avatar, type Item, type Slot } from "../../shared/src/avatar";
import { panel } from "./panel";
import { portrait, titleOf } from "./portrait";
import { exchange, nextGift, unlocked, type Progress } from "./progress";
import { myAvatar, saveWardrobe, wardrobe } from "./wardrobe";
import { sfx } from "./sound";
import "./atelier.css";

export function studioLabel(avatar: Avatar) {
  return `${portrait(avatar)}<span>マイアトリエ<small>${titleOf(avatar) || "キャラを着せ替え"}</small></span>`;
}

export function studioButton() {
  return `<button class="open-atelier">${studioLabel(myAvatar())}</button>`;
}

function goal(p: Progress) {
  const item = nextGift(p);
  return item ? `あと <b>${item.games! - p.totals.games}試合</b> で「${item.name}」<progress value="${p.totals.games}" max="${item.games}" aria-label="次の解放まで"></progress>`
    : "試合数のごほうびをすべて獲得！";
}

export function readProgress(): Progress | null {
  try { return wardrobe(); } catch { return null; }
}

export function rewardHtml(before: Progress | null) {
  if (!before) return "";
  const now = readProgress();
  if (!now || now.totals.games !== before.totals.games + 1) return "";
  const gifts = unlocked(before, now);
  const received = now.totals.earned - before.totals.earned;
  return `<section class="reward">
    <strong>${artIcon("palette")} 絵の具ポイント ＋${received} pt</strong><small class="total-balance">残高 ${now.balance} pt</small>
    ${gifts.length ? `<h3>${artIcon("gift")} 新しく解放！</h3><div class="gift-list">${gifts.map((item) => {
      const equipped = now.avatar[item.slot] === item.id;
      return `<button data-gift="${item.id}" ${equipped ? "disabled" : ""}>
        ${item.slot === "title" ? artIcon("trophy") : portrait({ ...now.avatar, [item.slot]: item.id }, "happy")}
        <span>${item.name}<small>${equipped ? "装備中" : "今すぐ装備"}</small></span></button>`;
    }).join("")}</div>` : ""}
    <div class="next-gift">${goal(now)}</div>
  </section>`;
}

function choices(p: Progress, slot: Slot, look: Avatar) {
  const list = catalog.filter((i) => i.slot === slot);
  const empty: Item = { id: "", slot, name: "はずす" };
  const items = slot === "body" ? list : [empty, ...list];
  return `<div class="collection-count">${slots[slot]}　${list.filter((i) => p.owned.has(i.id)).length} / ${list.length}</div>
    <div class="item-grid">${items.map((i) => {
      const owned = !i.id || p.owned.has(i.id);
      const icon = !i.id ? "ー" : slot === "title" ? artIcon("trophy") : portrait({ ...look, [slot]: i.id });
      return `<button data-item="${i.id}" class="${owned ? "owned" : "locked"}" aria-pressed="${i.id === look[slot]}">
        <span class="item-icon">${icon}</span><span>${i.name}</span>
        <small>${owned ? "" : artIcon("lock")}${owned ? (i.id ? "所持" : "なし") : i.price ? `${i.price} pt` : i.games ? `${i.games}試合` : "実績"}</small>
        </button>`;
    }).join("")}</div>`;
}

const storageError = "この端末に着せ替えを保存できません。保存設定や空き容量をご確認ください。";

function openAtelier(start: Progress, apply: (a: Avatar) => void) {
  const dialog = panel("atelier", "マイアトリエ", `
    <div class="mirror"></div>
    <div class="wardrobe">
      <nav aria-label="着せ替えの種類">${keys.map((slot) => `<button data-slot="${slot}">${slots[slot]}</button>`).join("")}</nav>
      <div class="collection"></div>
    </div>
    <div class="item-help" role="status"></div>
    <div class="actions"><button class="revert">元に戻す</button><button class="apply-look primary"></button></div>
    <button class="about-points">ポイントの集め方と保存先</button><template>
    1試合完走で仲良し度＋25 XP、100 XPごとにレベルアップします。Lv.2でハイタッチ、Lv.3で称号「名コンビ」を解放。1試合完走で100 pt、優勝でさらに30 pt、試合で獲得した称号1つにつき10 pt。1人とオンラインは共通です。練習・観戦は対象外です。試着は無料で、交換に実際のお金はかかりません。記録と装備はこの端末のブラウザ・アプリ内に保存されます。</template>`);
  dialog.querySelector(".about-points")!.addEventListener("click", () => {
    panel("point-info", "絵の具ポイント", dialog.querySelector("template")!.innerHTML);
  });
  const mirror = dialog.querySelector<HTMLElement>(".mirror")!;
  const collection = dialog.querySelector<HTMLElement>(".collection")!;
  const help = dialog.querySelector<HTMLElement>(".item-help")!;
  const action = dialog.querySelector<HTMLButtonElement>(".apply-look")!;
  const balance = document.createElement("strong");
  balance.className = "balance";
  dialog.querySelector("h2")!.after(balance);
  let p = start;
  let slot: Slot = "body";
  let draft = { ...p.avatar };
  let trial: Item | undefined;
  let confirm = false;
  let disconnect: (() => void) | undefined;

  function render(rebuild = false) {
    const look = trial ? { ...draft, [slot]: trial.id } : draft;
    balance.innerHTML = `${artIcon("palette")} ${p.balance} pt`;
    mirror.innerHTML = `<div class="canvas-scene">${portrait(look)}</div>
      <div class="look-caption">${byId.get(look.body)!.name} <small title="仲良し度">Lv.${level(look.body)} ・ ${xp(look.body)%100}/100 XP</small> <b>${titleOf(look)}</b></div>
      <div class="next-gift">${goal(p)}</div>`;
    dialog.querySelectorAll<HTMLButtonElement>("[data-slot]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.slot === slot)));
    if (rebuild) {
      disconnect?.();
      collection.innerHTML = choices(p, slot, look);
      disconnect = paginate(collection.querySelector(".item-grid")!, collection.querySelector(".collection-count")!,
        () => innerWidth <= 620 ? (innerHeight < 700 ? 3 : 6) : innerHeight <= 665 ? 6 : 12);
    }
    collection.querySelectorAll<HTMLButtonElement>("[data-item]").forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.item === look[slot])));
    const item = byId.get(look[slot]);
    const price = trial?.price;
    const missing = price ? price - p.balance : 0;
    help.textContent = trial
      ? `試着中 • ${trial.name}　${price ? (confirm ? `交換後の残高 ${p.balance - price} pt` : missing > 0 ? `あと ${missing} pt` : `${price} pt で交換できます`) :
        trial.hint || `あと ${trial.games! - p.totals.games} 試合で解放`}`
      : `${item?.name ?? "装備なし"}　${item?.hint ?? "未所持のアイテムも試着できます"}`;
    action.disabled = !!trial && (!price || missing > 0);
    action.textContent = price ? (confirm ? "交換を確定" : `${price} pt で交換`) : trial ? "未解放" : "この姿に決定";
    dialog.querySelector(".revert")!.textContent = trial ? "試着をやめる" : "元に戻す";
  }

  dialog.querySelector("nav")!.onclick = (ev) => {
    const button = (ev.target as Element).closest<HTMLButtonElement>("[data-slot]");
    if (!button) return;
    slot = button.dataset.slot as Slot;
    trial = undefined;
    confirm = false;
    render(true);
  };
  collection.onclick = (ev) => {
    const button = (ev.target as Element).closest<HTMLButtonElement>("[data-item]");
    if (!button) return;
    const id = button.dataset.item!;
    confirm = false;
    trial = id && !p.owned.has(id) ? byId.get(id) : undefined;
    if (!trial) draft[slot] = id;
    render();
  };
  dialog.querySelector<HTMLButtonElement>(".revert")!.onclick = () => {
    if (!trial) draft = { ...p.avatar };
    confirm = false;
    trial = undefined;
    render(true);
  };
  action.onclick = () => {
    try {
      const fresh = wardrobe();
      if (trial) {
        if (!confirm) {
          confirm = true;
          return render();
        }
        const order = exchange(fresh, trial);
        if (order) saveWardrobe(order);
        p = wardrobe();
        if (p.owned.has(trial.id)) {
          draft[slot] = trial.id;
          trial = undefined;
          sfx.good();
        }
        confirm = false;
        render(true);
        if (order) help.textContent = "交換しました。「この姿に決定」で装備できます。";
        return;
      }
      if (Object.values(draft).some((id) => id && !fresh.owned.has(id))) {
        help.textContent = "所持アイテムが変わりました。アトリエを開き直してください。";
        return;
      }
      saveWardrobe({ ...fresh, avatar: draft });
      dialog.close();
      apply(draft);
    } catch {
      help.textContent = storageError;
    }
  };
  dialog.addEventListener("close", () => {
    const wallet = document.querySelector(".wallet b");
    if (wallet) wallet.textContent = p.balance.toLocaleString("ja-JP");
  }, { once: true });
  render(true);
}

export function bindAtelier(root: HTMLElement, apply: (a: Avatar) => void) {
  root.querySelector(".open-atelier")?.addEventListener("click", () => {
    const current = readProgress();
    if (current) openAtelier(current, apply);
    else panel("storage-error", "マイアトリエ", storageError);
  });
  root.querySelectorAll<HTMLButtonElement>("[data-gift]").forEach((b) => {
    b.onclick = () => {
      try {
        const p = wardrobe();
        const item = byId.get(b.dataset.gift!)!;
        if (!p.owned.has(item.id)) return;
        const avatar = { ...p.avatar, [item.slot]: item.id };
        saveWardrobe({ ...p, avatar });
        apply(avatar);
        sfx.good();
      } catch {
        panel("storage-error", "マイアトリエ", storageError);
      }
    };
  });
}
