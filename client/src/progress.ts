import { byId, catalog, cleanAvatar, initial, keys, type Avatar, type Item, type Totals } from "../../shared/src/avatar";

export interface Wardrobe { avatar: Avatar; purchases: string[] }
export interface Progress extends Wardrobe { totals: Totals; balance: number; owned: Set<string> }

export function progress(totals: Totals, saved?: Partial<Wardrobe>): Progress {
  const purchases = Array.isArray(saved?.purchases)
    ? [...new Set(saved.purchases.filter((id) => byId.get(id)?.price))] : [];
  const balance = totals.earned - purchases.reduce((sum, id) => sum + byId.get(id)!.price!, 0);
  const owned = new Set(purchases);
  for (const item of catalog) {
    if ((item.games !== undefined && totals.games >= item.games) || item.goal?.(totals)) owned.add(item.id);
  }
  const avatar = cleanAvatar(saved?.avatar);
  for (const slot of keys) if (!owned.has(avatar[slot])) avatar[slot] = initial[slot];
  return { avatar, totals, balance, owned, purchases };
}

export function exchange(p: Progress, item: Item): Wardrobe | null {
  if (!item.price || p.owned.has(item.id) || item.price > p.balance) return null;
  return { avatar: p.avatar, purchases: [...p.purchases, item.id] };
}

export function nextGift(p: Progress) {
  return catalog.filter((i) => i.games && !p.owned.has(i.id)).sort((a,b) => a.games! - b.games!)[0];
}

export function unlocked(before: Progress, after: Progress) {
  return catalog.filter((i) => !before.owned.has(i.id) && after.owned.has(i.id));
}
