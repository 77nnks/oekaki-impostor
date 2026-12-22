// 今日の挑戦の決まり。日付だけから問題が決まるので、サーバーを使わずに全員が同じ問題になる。
import { ART, type ArtEntry } from "../../shared/src/art";
import { seededRng } from "../../server/src/game/rng";
import { planSpot, type Spot } from "./spot";

/** 日付ごとの結果。1問につき 2=1回目で正解 / 1=2回目で正解 / 0=見つからず。5問そろったら完走 */
export type Days = Record<string, number[]>;
export const DAILY_KEY = "oi.daily";
export const QUESTIONS = 5;
export const FULL_MARKS = QUESTIONS * 2;
const LEVELS = [0, 2, 4, 5, 7];
const DAY = 86400000;

/** 日本時間の日付。どこで遊んでも同じ日に同じ問題になる */
export const dayOf = (now: number) => new Date(now + 9 * 3600000).toISOString().slice(0, 10);
const before = (day: string) => new Date(Date.parse(day) - DAY).toISOString().slice(0, 10);
/** today までの n 日間(古い順) */
export function lastDays(today: string, n: number) {
  const days = [today];
  while (days.length < n) days.unshift(before(days[0]));
  return days;
}

function hash(s: string) {
  let a = 2166136261;
  for (let i = 0; i < s.length; i++) a = Math.imul(a ^ s.charCodeAt(i), 16777619);
  return seededRng(a)();
}

/** その日の5問。絵を足しても、並び順ではなくIDで選ぶので、ほかの問題は入れ替わりにくい */
export function questions(day: string): { art: ArtEntry; spot: Spot }[] {
  return ART.map((art) => ({ art, rank: hash(`${day} ${art.id}`) }))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, QUESTIONS)
    .map(({ art }, i) => ({ art, spot: planSpot(seededRng(hash(`${day} ${art.id} spot`) * 2 ** 32), LEVELS[i]) }));
}

export const finished = (marks?: number[]) => marks?.length === QUESTIONS;
export const total = (marks: number[]) => marks.reduce((sum, n) => sum + n, 0);

/** 続いている日数。今日がまだでも、昨日まで続いていれば途切れていない */
export function streak(days: Days, today: string) {
  let n = 0;
  for (let day = finished(days[today]) ? today : before(today); finished(days[day]); day = before(day)) n++;
  return n;
}
export function longest(days: Days) {
  let best = 0, run = 0, last = "";
  for (const day of Object.keys(days).filter((d) => finished(days[d])).sort()) {
    run = before(day) === last ? run + 1 : 1;
    best = Math.max(best, run);
    last = day;
  }
  return best;
}

/** 保存した値を読む。壊れた日は捨てて、ほかの日は残す */
export function parseDays(raw: string | null): Days {
  try {
    const data: unknown = JSON.parse(raw ?? "{}");
    if (!data || typeof data !== "object") return {};
    return Object.fromEntries(Object.entries(data).filter(([day, marks]) =>
      /^\d{4}-\d\d-\d\d$/.test(day) && Number.isFinite(Date.parse(day)) && Array.isArray(marks)
      && marks.length <= QUESTIONS && marks.every((n) => n === 0 || n === 1 || n === 2)));
  } catch {
    return {};
  }
}

export const face = (n: number | undefined) => n === 2 ? "🟢" : n === 1 ? "🟡" : n === 0 ? "🔴" : "⚪";
export const shortDay = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8))}`;
/** 答えの場所は書かないので、まだ遊んでいない人に送ってもよい */
export function shareText(day: string, days: Days, url: string) {
  const marks = days[day];
  const run = streak(days, day);
  return `お絵描きインポスター 今日の挑戦 ${shortDay(day)}\n${marks.map(face).join("")} ${total(marks)}/${FULL_MARKS}点${run > 1 ? `\n🔥${run}日連続` : ""}\n${url}`;
}
