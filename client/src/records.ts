import type { Totals } from "../../shared/src/avatar";
import type { FinalScore } from "../../shared/src/protocol";
import { panel } from "./panel";

export const awardHints: Record<string, string> = {
  完全犯罪: "描いて得点し、一度も見破られなかった",
  名探偵: "指摘の成功回数が最多",
  大胆な画家: "塗った面積が最大",
  百発百中: "3回以上指摘して全問正解",
  ステルスマスター: "描いて残った点が最多",
  一攫千金: "見破られなかった1回の加筆で最高得点",
};

type Mode = "solo" | "online";
interface Match { at: number; score: number; rank: number; players: number; hits: number }
interface Records {
  bonus: number;
  positiveScore: number;
  games: number;
  wins: number;
  best: number | null;
  hits: number;
  awards: string[];
  recent: Match[];
}

function read(mode: Mode): Records {
  const empty: Records = { positiveScore: 0, bonus: 0, games: 0, wins: 0, best: null, hits: 0, awards: [], recent: [] };
  const raw = localStorage.getItem(`oi.records.${mode}`);
  if (!raw) return empty;
  const data = JSON.parse(raw) as Records;
  if (![data.games, data.wins, data.hits, data.best].every(Number.isSafeInteger)
    || !Array.isArray(data.awards) || !Array.isArray(data.recent)
    || !data.recent.every((m) => [m.at, m.score, m.rank, m.players, m.hits].every(Number.isSafeInteger))) {
    throw new Error("戦績の形式が不正です");
  }
  // 旧版では累計得点・称号の回数を保存していない。残っている履歴と獲得済みの称号から引き継ぐ。
  data.positiveScore ??= data.recent.reduce((sum, m) => sum + Math.max(0, m.score), 0);
  data.bonus ??= data.awards.length * 10;
  if (![data.positiveScore, data.bonus].every(Number.isSafeInteger)) throw new Error("戦績の形式が不正です");
  return data;
}

/** 獲得ポイントは戦績と一緒に保存し、結果の保存に失敗したときは加算しない。 */
export function totals(): Totals {
  const solo = read("solo"), online = read("online");
  const games = solo.games + online.games;
  const wins = solo.wins + online.wins;
  return {
    games, wins, online: online.games, hits: solo.hits + online.hits,
    score: solo.positiveScore + online.positiveScore,
    awards: [...new Set([...solo.awards, ...online.awards])],
    earned: games * 100 + wins * 30 + solo.bonus + online.bonus,
  };
}

/** 名前・相手・部屋コードは保存しない。観戦では記録しない。 */
export function recordMatch(mode: Mode, scores: FinalScore[], id: string | null): string {
  const me = scores.find((s) => s.playerId === id);
  if (!me) return "";
  try {
    const data = read(mode);
    const rank = 1 + scores.filter((s) => s.score > me.score).length;
    const isBest = data.best !== null && me.score > data.best;
    data.games++;
    data.positiveScore += Math.max(0, me.score);
    data.bonus += me.awards.length * 10;
    if (rank === 1) data.wins++;
    data.best = Math.max(data.best ?? me.score, me.score);
    data.hits += me.hits;
    data.awards = [...new Set([...data.awards, ...me.awards])];
    data.recent.unshift({ at: Date.now(), score: me.score, rank, players: scores.length, hits: me.hits });
    data.recent = data.recent.slice(0, 10);
    localStorage.setItem(`oi.records.${mode}`, JSON.stringify(data));
    return isBest ? "自己ベスト更新！" : "";
  } catch {
    return "この端末に戦績を保存できませんでした。";
  }
}

export function openRecords(mode: Mode = "solo") {
  const dialog = panel("records", "わたしの戦績", `
    <div class="actions"><button data-mode="solo">1人モード</button><button data-mode="online">オンライン</button></div>
    <section aria-live="polite"></section>
    <small>この端末に保存した戦績です。練習・観戦は含みません。</small>`);
  const section = dialog.querySelector("section")!;
  const buttons = dialog.querySelectorAll<HTMLButtonElement>("[data-mode]");
  function show(tab: Mode) {
    buttons.forEach((btn) => btn.setAttribute("aria-pressed", String(btn.dataset.mode === tab)));
    let data: Records;
    try {
      data = read(tab);
    } catch {
      section.textContent = "戦績を読み込めませんでした。端末の保存設定をご確認ください。";
      return;
    }
    const awards = Object.entries(awardHints);
    const earned = awards.filter(([name]) => data.awards.includes(name)).length;
    section.innerHTML = `<dl>
      <div><dt>試合数</dt><dd class="games">${data.games}</dd></div>
      <div><dt>優勝</dt><dd>${data.wins}</dd></div>
      <div><dt>最高点</dt><dd>${data.best ?? "―"}</dd></div>
      <div><dt>見破り</dt><dd>${data.hits}</dd></div>
    </dl>
    ${!data.games ? "<p>最初の試合を最後まで遊ぶと、ここに戦績が残ります。</p>" : ""}
    <h3>集めた称号　${earned} / ${awards.length}</h3>
    <ul>${awards.map(([name, hint]) => `<li><b class="${data.awards.includes(name) ? "earned" : ""}">${data.awards.includes(name) ? "✓" : "○"} ${name}</b><span>${hint}</span></li>`).join("")}</ul>
    ${data.games ? `<table><caption>最近の試合（最新10件）</caption>
      <thead><tr><th>日付</th><th>順位</th><th>得点</th><th>見破り</th></tr></thead>
      <tbody>${data.recent.map((m) => `<tr><td>${new Date(m.at).toLocaleDateString("ja-JP")}</td><td>${m.rank}位 / ${m.players}人</td><td>${m.score}点</td><td>${m.hits}回</td></tr>`).join("")}</tbody>
    </table>` : ""}`;
  }
  buttons.forEach((btn) => btn.onclick = () => show(btn.dataset.mode as Mode));
  show(mode);
}
