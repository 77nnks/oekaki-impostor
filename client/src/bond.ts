import type { Avatar } from "../../shared/src/avatar";

const key = (body: string) => "oi.bond."+body;
export function xp(body: string) {
  const n = Number(localStorage.getItem(key(body)));
  return Number.isSafeInteger(n) && n>0 ? n : 0;
}
export const level = (body: string) => 1 + Math.floor(xp(body)/100);
export function bond(avatar: Avatar, amount: number) {
  localStorage.setItem(key(avatar.body), String(xp(avatar.body)+amount));
}
export const best = () => Math.max(0, Number(localStorage.getItem("oi.challenge")) || 0);
