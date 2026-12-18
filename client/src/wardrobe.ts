import { initial, type Avatar } from "../../shared/src/avatar";
import { totals } from "./records";
import { progress, type Wardrobe } from "./progress";

const KEY = "oi.atelier";
export function wardrobe() {
  const raw = localStorage.getItem(KEY);
  return progress(totals(), raw ? JSON.parse(raw) : undefined);
}
export function saveWardrobe({ avatar, purchases }: Wardrobe) {
  localStorage.setItem(KEY, JSON.stringify({ avatar, purchases }));
}
export function myAvatar(): Avatar {
  try { return wardrobe().avatar; } catch { return initial; }
}
