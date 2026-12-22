import { describe, expect, it } from "vitest";
import { applySave, decodeSave, encodeSave, hasRecord, readSave, savedBefore, saveCode, saveUrl, totalsOf, undoSave } from "../../client/src/save";
import { DOODLE_NAMES } from "../../client/src/spot";
import { lastDays } from "../../client/src/today";

class Memory {
  data = new Map<string, string>();
  /** 残り何回書けるか(容量不足のまね) */
  left = Infinity;
  constructor(init: Record<string, string> = {}) { this.data = new Map(Object.entries(init)); }
  getItem(key: string) { return this.data.get(key) ?? null; }
  setItem(key: string, value: string) {
    if (this.left-- <= 0) throw new Error("QuotaExceededError");
    this.data.set(key, value);
  }
  removeItem(key: string) { this.data.delete(key); }
}
const match = (i: number) => ({ at: 1766000000000 + i * 1e6, score: i * 7 - 20, rank: 1, players: 4, hits: i });
const records = (games: number) => JSON.stringify({
  games, wins: 3, best: 120, hits: 31, awards: ["名探偵"], bonus: 40, positiveScore: 900,
  recent: Array.from({ length: Math.min(10, games) }, (_, i) => match(i)),
});
const days = Object.fromEntries(lastDays("2026-12-22", 400).map((d, i) => [d, [i % 3, 2, 1, 0, i % 2]]));
const phone = () => new Memory({
  "oi.name": "のん🎨", "oi.records.solo": records(12), "oi.records.online": records(5), "oi.daily": JSON.stringify(days),
  "oi.challenge": "640", "oi.doodles": JSON.stringify(Object.fromEntries(DOODLE_NAMES.map((name, i) => [name, i + 1]))), "oi.atelier": JSON.stringify({ avatar: { body: "panda", hat: "bow" }, purchases: ["bow"] }),
  "oi.faves": "[3,1]", "oi.bond.panda": "250", "oi.muted": "1",
});

describe("記録の引き継ぎ", () => {
  it("リンクで渡すと、別の端末で同じ記録になる", async () => {
    const save = readSave(phone());
    const code = await encodeSave(save);
    expect(code.length).toBeLessThan(1600); // 1年分の「今日の挑戦」を入れても、メッセージアプリで送れる長さ
    expect(saveCode(`記録（自分用）\n${saveUrl(code, "https://example.com")}\nより`)).toBe(code);
    expect(saveCode(code)).toBe(code);
    const pc = new Memory({ "oi.muted": "0", "oi.bond.cat": "50" });
    applySave(pc, (await decodeSave(code)) as typeof save, 1);
    expect(readSave(pc)).toEqual(save);
    expect(totalsOf(readSave(pc))).toMatchObject({ games: 17, wins: 6, earned: 17 * 100 + 6 * 30 + 80, daily: 400, doodles: 22, friendship: 250 });
    expect(pc.getItem("oi.muted")).toBe("0"); // 音量など端末ごとの設定は変えない
    expect(pc.getItem("oi.tutorial")).toBe("skip");
  });

  it("2回受け取っても増えず、元の記録に戻せる", async () => {
    const pc = new Memory({ "oi.records.solo": records(2), "oi.bond.cat": "50" });
    const original = readSave(pc), save = readSave(phone());
    applySave(pc, save, 5);
    expect(savedBefore(pc)?.at).toBe(5);
    undoSave(pc, 6);
    expect(readSave(pc)).toEqual(original);
    expect(pc.getItem("oi.tutorial")).toBeNull();
    undoSave(pc, 7);
    expect(readSave(pc)).toEqual(save);
    applySave(pc, save, 8);
    expect(readSave(pc)).toEqual(save);
  });

  it("保存の途中で容量が足りなくなったら、元の記録のまま", () => {
    for (let left = 0; left < 6; left++) {
      const pc = new Memory({ "oi.records.solo": records(2), "oi.bond.cat": "50" });
      const original = new Map(pc.data);
      const set = pc.setItem.bind(pc);
      pc.left = left;
      pc.setItem = (key, value) => { try { set(key, value); } catch (e) { pc.left = Infinity; throw e; } };
      expect(() => applySave(pc, readSave(phone()), 5)).toThrow();
      expect(pc.data).toEqual(original);
    }
  });

  it("途中で切れたリンクや、書き換えた値は受け取らない", async () => {
    const save = readSave(phone());
    const code = await encodeSave(save);
    for (let n = 0; n < code.length; n += 13) expect(await decodeSave(code.slice(0, n))).toBeNull();
    const bad = async (change: object) => decodeSave(await encodeSave({ ...save, ...change }));
    expect(await bad({ v: 2 })).toBe("newer");
    expect(await bad({ solo: { ...save.solo, games: -1 } })).toBeNull();
    expect(await bad({ solo: { ...save.solo, wins: 99 } })).toBeNull();
    expect(await bad({ solo: { ...save.solo, recent: [{ at: "<img>" }] } })).toBeNull();
    expect(await bad({ solo: null })).toBeNull();
    expect(await bad({ avatar: { body: "<b>" }, purchases: ["none", 3], faves: [999, "x"], bond: { panda: -4, evil: 9 }, doodles: { 星: -1, evil: 3, 花: 2 }, challenge: 1e99, name: "あ".repeat(50) }))
      .toMatchObject({ avatar: { body: "cat" }, purchases: [], faves: [], bond: {}, doodles: { 花: 2 }, challenge: 0, name: "あ".repeat(12) });
  });

  it("遊んでいない端末と、離れた日付の記録を扱える", async () => {
    const empty = readSave(new Memory());
    expect(hasRecord(empty)).toBe(false);
    expect(await decodeSave(await encodeSave(empty))).toEqual(empty);
    const far = { ...empty, daily: { "1970-01-01": [2, 2, 2, 2, 2], "2026-12-22": [1] } };
    expect(await decodeSave(await encodeSave(far))).toEqual(far);
  });
});
