import { describe, expect, it } from "vitest";
import { byId, catalog, cleanAvatar, initial, keys, medals, type Totals } from "../../shared/src/avatar";
import { exchange, nextGift, progress, unlocked } from "../../client/src/progress";

const empty: Totals = { games: 0, online: 0, wins: 0, hits: 0, score: 0, awards: [], earned: 0 };

describe("マイアトリエ", () => {
  it("パーツのIDが重複せず、全部に解放方法がある", () => {
    expect(byId.size).toBe(catalog.length);
    expect(keys.map((key) => catalog.filter((i) => i.slot === key).length)).toEqual([12,12,8,9,8,10,5,18]);
    const veteran = progress({ challenge: 600, daily: 30, doodles: 22, friendship: 200, games: 100, online: 10, wins: 1, hits: 30, score: 1000, awards: medals, earned: 10000 });
    expect(catalog.every((i) => i.price || veteran.owned.has(i.id))).toBe(true);
    expect(nextGift(veteran)).toBeUndefined();
  });

  it("初期3体から、勝敗に関係なく最初の10試合は毎回解放する", () => {
    let p = progress(empty);
    expect(catalog.filter((i) => i.slot === "body" && p.owned.has(i.id))).toHaveLength(3);
    expect(nextGift(p)?.id).toBe("beret");
    for (let games = 1; games <= 10; games++) {
      const now = progress({ ...empty, games });
      expect(unlocked(p, now).length).toBeGreaterThan(0);
      expect(unlocked(now, now)).toHaveLength(0);
      p = now;
    }
    expect(p.owned.has("crown")).toBe(false);
    expect(p.owned.has("panda")).toBe(true);
  });

  it("実績アイテムを条件を満たしたときだけ受け取れる", () => {
    const before = progress({ ...empty, hits: 29, score: 999, online: 9, awards: medals.slice(1) });
    const after = progress({ ...empty, wins: 1, hits: 30, score: 1000, online: 10, awards: medals });
    expect(unlocked(before, after).map(i => i.id)).toEqual(expect.arrayContaining(["crown","sherlock","mask","goldbrush","together","aura"]));
  });

  it("交換残高が十分なときだけ購入でき、同じものを二度買えない", () => {
    const item = byId.get("bow")!;
    expect(exchange(progress(empty),item)).toBeNull();
    const totals = { ...empty, earned: 100 };
    const order = exchange(progress(totals),item)!;
    const p = progress(totals, order);
    expect(p.balance).toBe(0);
    expect(exchange(progress({ ...empty, earned: 500 },order),item)).toBeNull();
    expect(exchange(p,byId.get("beret")!)).toBeNull();
    expect(progress(totals, { purchases: ["bow","bow","missing"] }).balance).toBe(0);
  });

  it("未所持の保存値を外し、通信では種類の違うIDと任意の文字列を除外", () => {
    expect(progress(empty, { avatar: { ...initial, hat: "crown", body: "fox" } }).avatar).toEqual(initial);
    expect(cleanAvatar({ hat: "dog", face: "<script>", title: "__proto__", bg: ["mint"], other: 1 })).toEqual(initial);
    expect(cleanAvatar(null)).toEqual(initial);
  });
});

it("見破り挑戦と仲良し度の報酬を別々に判定する", () => {
  const unlocked = (challenge:number,friendship:number) => progress({...empty, challenge, friendship}).owned;
  expect(unlocked(299,199).has("eagle")).toBe(false);
  expect(unlocked(300,199).has("eagle")).toBe(true);
  expect(unlocked(599,200).has("stargazer")).toBe(false);
  expect(unlocked(599,200).has("soulmate")).toBe(true);
  expect(unlocked(600,0).has("stargazer")).toBe(true);
});
