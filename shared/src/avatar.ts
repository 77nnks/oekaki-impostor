// 通信と保存には固定のIDだけを使う。追加時も既存のIDを再利用しない。
export const slots = {
  body: "キャラ", hat: "帽子", face: "顔", coat: "衣装",
  hand: "持ち物", bg: "背景", fx: "効果", title: "称号",
};
export type Slot = keyof typeof slots;
export type Avatar = Record<Slot, string>;
export const keys = Object.keys(slots) as Slot[];
export const initial: Avatar = { body: "cat", hat: "", face: "", coat: "", hand: "", bg: "", fx: "", title: "" };

export interface Totals {
  challenge?: number;
  /** 今日の挑戦を続けて完走した最長の日数 */
  daily?: number;
  /** 落書き図鑑で見つけた種類の数 */
  doodles?: number;
  friendship?: number;
  games: number;
  online: number;
  wins: number;
  hits: number;
  score: number;
  awards: string[];
  earned: number;
}
export interface Item {
  slot: Slot;
  id: string;
  name: string;
  games?: number;
  price?: number;
  goal?: (t: Totals) => boolean;
  hint?: string;
}
function group(slot: Slot, rows: [string, string, number | { price: number } | { goal: (t: Totals) => boolean; hint: string }][]): Item[] {
  return rows.map(([id, name, rule]) => ({ slot, id, name, ...(typeof rule === "number" ? { games: rule } : rule) }));
}
const win = { goal: (t: Totals) => t.wins > 0, hint: "初優勝する" };
const sleuth = { goal: (t: Totals) => t.hits >= 30, hint: "指摘を累計30回当てる" };
const gold = { goal: (t: Totals) => t.score >= 1000, hint: "プラスの試合得点を累計1,000点集める" };
const friends = { goal: (t: Totals) => t.online >= 10, hint: "オンラインで10試合遊ぶ" };
export const medals = ["完全犯罪", "名探偵", "大胆な画家", "百発百中", "ステルスマスター", "一攫千金"];
const allMedals = { goal: (t: Totals) => medals.every((m) => t.awards.includes(m)), hint: "試合の称号を全6種類集める" };
export const catalog: Item[] = [
  ...group("body", [
    ["cat", "えかきネコ", 0], ["dog", "たんていイヌ", 0], ["bunny", "うさぎ", 0],
    ["bear", "くま", 3], ["fox", "キツネ", 5], ["penguin", "ペンギン", 6],
    ["raccoon", "アライグマ", 8], ["panda", "パンダ", 10], ["frog", "カエル", 12],
    ["ghost", "おばけ", 20], ["dragon", "ドラゴン", 30], ["goldcat", "黄金ネコ", 50],
  ]),
  ...group("hat", [
    ["beret", "ベレー帽", 1], ["detective", "探偵帽", 7], ["crown", "王冠", win],
    ["witch", "魔法使いの帽子", 15], ["legend", "伝説のベレー帽", 100],
    ["bow", "いちごリボン", { price: 100 }], ["cap", "青空キャップ", { price: 200 }],
    ["flower", "お花飾り", { price: 150 }], ["top", "シルクハット", { price: 300 }],
    ["chef", "コック帽", { price: 250 }], ["headset", "ヘッドホン", { price: 350 }], ["sprout", "ふたば", 9],
  ]),
  ...group("face", [
    ["round", "丸メガネ", 2], ["mask", "怪盗マスク", { goal: (t) => t.awards.includes("完全犯罪"), hint: "完全犯罪の称号を獲得" }],
    ["shades", "サングラス", { price: 200 }], ["heart", "ハートメガネ", { price: 250 }],
    ["mono", "片眼鏡", { price: 150 }], ["blush", "そばかす", { price: 100 }],
    ["star", "星のシール", { price: 100 }], ["paint", "絵の具ペイント", { price: 100 }],
  ]),
  ...group("coat", [
    ["stargazer", "星探しのマント", { goal: t => (t.challenge ?? 0)>=600, hint: "見破り挑戦で600点" }],
    ["apron", "アトリエのエプロン", 0], ["cape", "怪盗マント", { price: 300 }],
    ["sherlock", "探偵服", sleuth], ["robe", "星のローブ", 15], ["royal", "黄金のマント", 50],
    ["hood", "ミントパーカー", { price: 200 }], ["sailor", "マリンシャツ", { price: 250 }], ["master", "伝説の画家服", 100],
  ]),
  ...group("hand", [
    ["brush", "絵筆", 0], ["lens", "虫眼鏡", 0], ["wand", "魔法の杖", 15],
    ["goldbrush", "金色の絵筆", gold], ["pencil", "色えんぴつ", { price: 150 }],
    ["flag", "応援フラッグ", { price: 200 }], ["balloon", "風船", { price: 250 }], ["quill", "羽根ペン", 100],
  ]),
  ...group("bg", [
    ["sky", "青空", 0], ["dot", "水玉", 4], ["together", "なかよし", friends],
    ["night", "星空", { price: 200 }], ["mint", "ミント", 0], ["sunset", "夕焼け", { price: 150 }],
    ["rose", "さくら色", { price: 100 }], ["gold", "金箔", 50], ["stripe", "しましま", { price: 150 }],
    ["rainbow", "虹の丘", { price: 400 }],
  ]),
  ...group("fx", [
    ["shine", "きらめき", { price: 200 }], ["petals", "花びら", { price: 300 }],
    ["music", "音符", { price: 250 }], ["bubbles", "シャボン玉", { price: 200 }], ["aura", "虹色のオーラ", allMedals],
  ]),
  ...medals.map((name, i): Item => ({ slot: "title", id: `medal${i}`, name, goal: (t) => t.awards.includes(name), hint: `試合で「${name}」を獲得` })),
  ...group("title", [
    ["eagle", "星の目", { goal: t => (t.challenge ?? 0)>=300, hint: "見破り挑戦で300点" }],
    ...([["daily3", "三日坊主やぶり", 3], ["daily7", "目利きの常連", 7], ["daily30", "毎日名探偵", 30]] as const).map(([id, name, n]): [string, string, { goal: (t: Totals) => boolean; hint: string }] =>
      [id, name, { goal: t => (t.daily ?? 0) >= n, hint: `今日の挑戦を${n}日続ける` }]),
    ["doodler", "落書き博士", { goal: t => (t.doodles ?? 0)>=22, hint: "落書き図鑑を22種類そろえる" }],
    ["soulmate", "名コンビ", { goal: t => (t.friendship ?? 0)>=200, hint: "仲良し度をLv.3にする" }],
    ["rookie", "はじめの一筆", 1], ["champ", "アトリエの王者", win], ["partner", "みんなの相棒", friends],
    ["hawk", "千里眼", sleuth], ["pro", "色彩の達人", gold], ["artist", "伝説の画家", 100],
  ]),
];
export const byId = new Map(catalog.map((i) => [i.id, i]));
export function cleanAvatar(value: unknown): Avatar {
  const out = { ...initial };
  if (value && typeof value === "object") {
    for (const slot of keys) {
      const id = (value as Avatar)[slot];
      if (byId.get(id)?.slot === slot) out[slot] = id;
    }
  }
  return out;
}
