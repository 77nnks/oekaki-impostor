import { describe, expect, it } from "vitest";
import type { ServerMsg } from "../../shared/src/protocol";
import { Game, MAX_PLAYERS, type GameIO } from "../src/game/game";
import { startSolo } from "../src/game/solo";
import { seededRng } from "../src/game/rng";

/** 時間を手で進められる GameIO */
function fakeIO() {
  let now = 1_000;
  let seq = 0;
  const timers: { at: number; fn: () => void; dead: boolean }[] = [];
  const inbox = new Map<string, ServerMsg[]>();
  const io: GameIO = {
    send: (pid, msg) => inbox.set(pid, [...(inbox.get(pid) ?? []), msg]),
    now: () => now,
    setTimer: (ms, fn) => {
      const t = { at: now + ms, fn, dead: false };
      timers.push(t);
      return () => (t.dead = true);
    },
    rng: seededRng(1),
    newId: () => `p${++seq}`,
  };
  const advance = (ms: number) => {
    now += ms;
    // 呼ばれた処理の中で新しく仕掛けられたものも、期限が来ていれば続けて動かす
    for (let t = timers.find((x) => !x.dead && x.at <= now); t; t = timers.find((x) => !x.dead && x.at <= now)) {
      t.dead = true;
      t.fn();
    }
  };
  const last = (pid: string, t: ServerMsg["t"]) => [...(inbox.get(pid) ?? [])].reverse().find((m) => m.t === t);
  return { io, advance, last, setTimer: io.setTimer, now: io.now };
}

describe("部屋の進行", () => {
  it("待合室で参加し、部屋主が始めると対戦中になり、時間で結果に進む", () => {
    const f = fakeIO();
    const g = new Game("ABCD", f.io);
    const a = g.join("あ") as string;
    const b = g.join("い") as string;
    g.handle(b, { t: "start" });
    expect(g.phaseKind).toBe("lobby"); // 部屋主以外は始められない
    g.handle(a, { t: "start" });
    expect(g.phaseKind).toBe("playing");
    f.advance(5_000);
    expect(g.phaseKind).toBe("finale");
    const fin = f.last(b, "finale");
    expect(fin?.t === "finale" && fin.result.scores.length).toBe(2);
    g.handle(a, { t: "rematch" });
    expect(g.phaseKind).toBe("lobby");
  });

  it("1人では始められない", () => {
    const g = new Game("ABCD", fakeIO().io);
    const a = g.join("あ") as string;
    g.handle(a, { t: "start" });
    expect(g.phaseKind).toBe("lobby");
  });

  it(`${MAX_PLAYERS}人を超えると断る。始まった部屋には新しく入れない`, () => {
    const g = new Game("ABCD", fakeIO().io);
    const ids = Array.from({ length: MAX_PLAYERS }, (_, i) => g.join(`p${i}`) as string);
    expect(g.join("あふれ")).toHaveProperty("error");
    g.handle(ids[0], { t: "start" });
    expect(g.join("おそい")).toHaveProperty("error");
  });

  it("同じプレイヤーIDなら始まった後でも同じ席に戻れる", () => {
    const g = new Game("ABCD", fakeIO().io);
    const a = g.join("あ") as string;
    g.join("い");
    g.handle(a, { t: "start" });
    g.leave(a);
    expect(g.join("あ", a)).toBe(a);
  });
});

describe("1人モード", () => {
  it("CPUと2人の部屋ができ、始めると結果まで進む", () => {
    const f = fakeIO();
    const got: ServerMsg[] = [];
    const solo = startSolo({ humanName: "ひとり", onHuman: (m) => got.push(m), now: f.now, setTimer: f.setTimer, rng: seededRng(2), newId: f.io.newId });
    f.advance(0);
    const room = [...got].reverse().find((m) => m.t === "room");
    expect(room?.t === "room" && room.players.length).toBe(2);
    solo.send({ t: "start" });
    f.advance(10_000);
    expect(got.some((m) => m.t === "finale")).toBe(true);
    solo.stop();
  });
});
