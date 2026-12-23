import { initial } from "../../shared/src/avatar";
import { describe, expect, it } from "vitest";
import { ART } from "../../shared/src/art";
import { awardsFor, emptyStats } from "../src/game/awards";
import type { ServerMsg, Stroke } from "../../shared/src/protocol";
import { DEFAULT_RULES, FAST_RULES, Game, AWAY_MS, GONE_MS, type LobbyMemo, MAX_PLAYERS, MAX_WATCHERS, type GameIO } from "../src/game/game";
import { startSolo } from "../src/game/solo";
import { seededRng } from "../src/game/rng";
import { MODE } from "../../shared/src/modes";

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
    const end = now + ms;
    // 期限の早い順に、その時刻まで時計を進めて動かす(動かした処理が新しく仕掛けたものも続けて動かす)
    const next = () => timers.filter((x) => !x.dead && x.at <= end).sort((x, y) => x.at - y.at)[0];
    for (let t = next(); t; t = next()) {
      now = Math.max(now, t.at);
      t.dead = true;
      t.fn();
    }
    now = end;
  };
  const last = (pid: string, t: ServerMsg["t"]) => [...(inbox.get(pid) ?? [])].reverse().find((m) => m.t === t);
  return { io, advance, last, setTimer: io.setTimer, now: io.now };
}

const ROUND_MS = (r: typeof DEFAULT_RULES) => r.memorizeMs + r.cycles * (r.drawMs + r.revealMs + r.judgeMs) + r.roundEndMs;

describe("部屋の進行", () => {
  it("装備は待合室で共有し、試合中の変更は無視し、再接続や観戦からの昇格でも保つ", () => {
    const f = fakeIO();
    const game = new Game("TEST", f.io, FAST_RULES);
    const a = game.join("主") as string;
    const b = game.join("友") as string;
    const fox = { ...initial, body: "fox", hat: "beret" };
    const room = () => {
      const m = f.last(a, "room");
      if (m?.t !== "room") throw new Error("部屋がない");
      return m;
    };
    game.handle(b, { t: "avatar", avatar: { ...fox, face: "unknown" } });
    expect(room().players[1].avatar).toEqual(fox);
    game.handle(a, { t: "start" });
    game.handle(b, { t: "avatar", avatar: initial });
    game.leave(b);
    game.join("友", b, false, initial);
    expect(room().players[1].avatar).toEqual(fox);
    game.join("観戦", undefined, false, fox);
    expect(room().watchers[0].avatar).toEqual(fox);
    f.advance(ROUND_MS(FAST_RULES) * 2);
    game.handle(a, { t: "rematch" });
    expect(room().players[2].avatar).toEqual(fox);
  });

  it("同じ名前の人には番号を付け、入り直した人の名前は変えない", () => {
    const f = fakeIO();
    const g = new Game("ABCD", f.io, FAST_RULES);
    const a = g.join("えかき") as string;
    const names = () => {
      const m = f.last(a, "room");
      return m?.t === "room" ? m.players.map((p) => p.name) : [];
    };
    const b = g.join("えかき") as string;
    g.join("あいうえおかきくけこさし");
    g.join("あいうえおかきくけこさし");
    expect(names()).toEqual(["えかき", "えかき2", "あいうえおかきくけこさし", "あいうえおかきくけこさ2"]);
    g.leave(b);
    g.join("えかき", b);
    expect(names()).toContain("えかき2");
    expect(new Set(names()).size).toBe(names().length);
  });

  it("待合室で通信が切れても、しばらくは席と部屋主を残す", () => {
    const f = fakeIO();
    const g = new Game("ABCD", f.io, FAST_RULES);
    const a = g.join("あ") as string, b = g.join("い") as string, c = g.join("う") as string;
    const room = () => {
      const m = f.last(b, "room");
      if (m?.t !== "room") throw new Error("部屋がない");
      return m;
    };
    const host = () => room().players.find((p) => p.isHost)?.id;
    g.leave(a);
    expect(host()).toBe(b); // 切れている間は次の人が代わる
    expect(room().players.map((p) => p.connected)).toEqual([false, true, true]);
    f.advance(AWAY_MS - 1);
    expect(g.join("あ", a)).toBe(a);
    expect(host()).toBe(a);
    f.advance(AWAY_MS); // 戻った後は、前の期限で外されない
    expect(room().players.length).toBe(3);
    g.leave(c, true); // 自分で出た人の席は残さない
    expect(room().players.map((p) => p.id)).toEqual([a, b]);
    g.leave(a);
    g.handle(b, { t: "start" }); // つながっている人が1人だけでは始まらない
    expect(g.phaseKind).toBe("lobby");
    f.advance(AWAY_MS);
    expect(room().players.map((p) => p.id)).toEqual([b]);
  });

  it("待合室に戻った人も投票できるように、種目の投票をやり直す", () => {
    const f = fakeIO();
    const g = new Game("ABCD", f.io, FAST_RULES);
    const [a, b, c] = ["あ", "い", "う"].map((n) => g.join(n) as string);
    const ballot = () => {
      const m = f.last(c, "room");
      return m?.t === "room" ? m.party?.ballot : undefined;
    };
    g.leave(c);
    for (const id of [a, b]) g.handle(id, { t: "ballot", mode: MODE.oogiri });
    g.join("う", c);
    expect(ballot()).toMatchObject({ count: 0, finalists: undefined });
    g.handle(c, { t: "ballot", mode: MODE.oogiri });
    expect(ballot()).toMatchObject({ count: 1, mine: MODE.oogiri });
  });

  it("切れたままの人は外して始め、満員なら新しい人に席をゆずる", () => {
    const f = fakeIO();
    const g = new Game("ABCD", f.io, FAST_RULES);
    const ids = Array.from({ length: MAX_PLAYERS }, (_, i) => g.join(`p${i}`) as string);
    g.leave(ids[1]);
    const e = g.join("新しい人") as string;
    g.leave(ids[2]);
    g.handle(ids[0], { t: "start" });
    const m = f.last(ids[0], "room");
    expect(m?.t === "room" && m.players.map((p) => p.id)).toEqual([ids[0], ids[3], e]);
    expect(m?.t === "room" && m.phase.kind === "playing" && m.phase.rounds).toBe(3);
  });

  it("部屋が片付いて作り直されても、設定と部屋主が戻る", () => {
    const f = fakeIO();
    const memos: LobbyMemo[] = [];
    const io = { ...f.io, saveLobby: (m: LobbyMemo) => void memos.push(m) };
    const before = new Game("ABCD", io, DEFAULT_RULES);
    const a = before.join("あ") as string;
    before.handle(a, { t: "settings", settings: { cycles: 3, drawSec: 30 } });
    expect(memos.length).toBe(2); // 変わったときだけ保存する
    const after = new Game("ABCD", io, DEFAULT_RULES);
    after.restore(memos.at(-1)!);
    const b = after.join("先に来た友だち") as string;
    expect(after.join("あ", a)).toBe(a);
    const m = f.last(b, "room");
    if (m?.t !== "room") throw new Error("部屋がない");
    expect(m.players.map((p) => [p.id, p.isHost])).toEqual([[a, true], [b, false]]);
    expect([m.settings.cycles, m.settings.drawSec]).toEqual([3, 30]);
  });

  it("待合室で参加し、部屋主が始めると対戦中になり、時間で結果に進む", () => {
    const f = fakeIO();
    const g = new Game("ABCD", f.io, FAST_RULES);
    const a = g.join("あ") as string;
    const b = g.join("い") as string;
    g.handle(b, { t: "start" });
    expect(g.phaseKind).toBe("lobby"); // 部屋主以外は始められない
    g.handle(a, { t: "start" });
    expect(g.phaseKind).toBe("playing");
    f.advance(ROUND_MS(FAST_RULES) * 2);
    expect(g.phaseKind).toBe("finale");
    const fin = f.last(b, "finale");
    expect(fin?.t === "finale" && fin.result.scores.length).toBe(2);
    g.handle(a, { t: "rematch" });
    expect(g.phaseKind).toBe("lobby");
  });

  it("部屋主は待合室で時間と回数を変えられ、そのとおりに進む(ほかの人と、選べない値は受け付けない)", () => {
    const f = fakeIO();
    const g = new Game("ABCD", f.io);
    const a = g.join("あ") as string;
    const b = g.join("い") as string;
    const settings = (pid: string) => {
      const m = f.last(pid, "room");
      return m?.t === "room" ? m.settings : null;
    };
    expect(settings(b)).toEqual({ chainLength: 4, tapLimit: 5, mode: 0, world: 0, difficulty: 0, lastBoost: 0, rotateTools: 0, secret: 0, memorizeSec: 15, drawSec: 20, revealSec: 30, cycles: 3, quick: 1, cpuLevel: 1 });
    const want = { chainLength: 4, tapLimit: 5, mode: 0, lastBoost: 0, rotateTools: 0, secret: 0, world: 0, difficulty: 0, memorizeSec: 30, drawSec: 45, revealSec: 20, cycles: 3, quick: 0, cpuLevel: 1 };
    g.handle(b, { t: "settings", settings: want });
    expect(settings(b)?.drawSec).toBe(20);
    g.handle(a, { t: "settings", settings: { ...want, drawSec: 7 } });
    expect(settings(b)?.drawSec).toBe(20);
    g.handle(a, { t: "settings", settings: { drawSec: 300, revealSec: 175 } });
    expect(settings(b)).toMatchObject({ drawSec: 300, revealSec: 175 });
    g.handle(a, { t: "settings", settings: { quick: 0 } });
    g.handle(a, { t: "settings", settings: { drawSec: 305, revealSec: 301 } });
    expect(settings(b)).toMatchObject({ drawSec: 300, revealSec: 175 });
    // 変えた項目だけを送っても、続けて送った分がすべて残る
    g.handle(a, { t: "settings", settings: { memorizeSec: 30 } });
    g.handle(a, { t: "settings", settings: { drawSec: 45, revealSec: 20 } });
    g.handle(a, { t: "settings", settings: { cycles: 3 } });
    expect(settings(b)).toEqual(want);
    g.handle(a, { t: "start" });
    const ph = () => {
      const m = f.last(b, "room");
      return m?.t === "room" && m.phase.kind === "playing" ? m.phase : null;
    };
    expect(ph()?.cycles).toBe(3);
    f.advance(29_999);
    expect(ph()?.step).toBe("memorize");
    f.advance(1);
    expect(ph()?.step).toBe("draw");
    f.advance(45_000);
    expect(ph()?.step).toBe("reveal");
    // 始まった後は変えられない
    g.handle(a, { t: "settings", settings: { memorizeSec: 10, drawSec: 15, revealSec: 10, cycles: 4 } });
    expect(settings(b)).toEqual(want);
  });

  it("1人では始められない", () => {
    const g = new Game("ABCD", fakeIO().io);
    const a = g.join("あ") as string;
    g.handle(a, { t: "start" });
    expect(g.phaseKind).toBe("lobby");
  });

  it(`${MAX_PLAYERS}人を超えると断る。始まった部屋には観戦として入る`, () => {
    const g = new Game("ABCD", fakeIO().io);
    const ids = Array.from({ length: MAX_PLAYERS }, (_, i) => g.join(`p${i}`) as string);
    expect(g.join("あふれ")).toHaveProperty("error");
    g.handle(ids[0], { t: "start" });
    for (let i = 0; i < MAX_WATCHERS; i++) expect(typeof g.join(`見${i}`)).toBe("string");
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
    f.advance(ROUND_MS(DEFAULT_RULES) * 2);
    expect(got.some((m) => m.t === "finale")).toBe(true);
    solo.stop();
  });
});

describe("1人モードのCPUの人数", () => {
  function solo3() {
    const f = fakeIO();
    const got: ServerMsg[] = [];
    const solo = startSolo({ humanName: "ひとり", rivals: 3, avatar: { ...initial, body: "bear" }, onHuman: (m) => got.push(m), now: f.now, setTimer: f.setTimer, rng: seededRng(5), newId: f.io.newId });
    const room = () => {
      f.advance(0);
      const m = [...got].reverse().find((m) => m.t === "room");
      if (m?.t !== "room") throw new Error("部屋がありません");
      return m;
    };
    return { f, got, solo, room };
  }

  it("待合室で1〜3人に変えられ、自分と同じキャラは出ない", () => {
    const { solo, room } = solo3();
    expect(room().players.map((p) => p.name)).toEqual(["ひとり", "CPU", "ガハク", "ハカセ"]);
    expect(new Set(room().players.map((p) => p.avatar.body)).size).toBe(4);
    const long = room().matchSeconds;
    solo.setRivals(1);
    expect(room().players.map((p) => p.name)).toEqual(["ひとり", "CPU"]);
    expect(room().matchSeconds).toBeLessThan(long);
    solo.setRivals(99);
    expect(room().players).toHaveLength(4);
    expect(room().players[0].isHost).toBe(true);
    solo.stop();
  });

  it("3人相手でも全員が1回ずつ描いて結果まで進み、試合中は人数が変わらない", () => {
    const { f, got, solo, room } = solo3();
    room();
    solo.send({ t: "start" });
    f.advance(1000);
    solo.setRivals(1);
    expect(room().players).toHaveLength(4);
    f.advance(ROUND_MS(DEFAULT_RULES) * 4);
    const drawers = new Set(got.flatMap((m) => m.t === "answer" ? [m.answer.drawerId] : []));
    expect(drawers.size).toBe(4);
    const finale = got.find((m) => m.t === "finale");
    expect(finale?.t === "finale" && finale.result.scores).toHaveLength(4);
    solo.send({ t: "rematch" });
    solo.setRivals(2);
    expect(room().players).toHaveLength(3);
    solo.stop();
  });
});

/** 2人の部屋を始めて、最初の加筆まで進める */
function twoPlayers(rules = DEFAULT_RULES) {
  const f = fakeIO();
  const g = new Game("ABCD", f.io, rules);
  const a = g.join("描く人") as string;
  const b = g.join("見る人") as string;
  g.handle(a, { t: "start" });
  return { f, g, a, b };
}

const line = (x0: number, y0: number, x1: number, y1: number, color = "#000000"): Stroke => ({ color, brush: "pen", size: 1, points: [x0, y0, x1, y1] });

describe("ラウンドの流れ", () => {
  it("離れた加筆を個別に没収し、同時正解では重複して引かず、既発見の再指摘は±0", () => {
    const f = fakeIO();
    const g = new Game("ABCD", f.io, { ...DEFAULT_RULES, quick: 0, cycles: 3 });
    const a = g.join("描く") as string, b = g.join("い") as string, c = g.join("う") as string;
    g.handle(a, { t: "start" });
    f.advance(DEFAULT_RULES.memorizeMs);
    for (const y of [200, 700]) {
      g.handle(a, { t: "stroke", stroke: { ...line(100, y, 1400, y, paletteOf(f, a)[0]), size: 2 } });
    }
    const estimate = f.last(a, "drawn");
    if (estimate?.t !== "drawn") throw new Error("予定点がありません");
    f.advance(DEFAULT_RULES.drawMs);
    for (const p of [b, c]) g.handle(p, { t: "tap", x: 500, y: 200 });
    f.advance(DEFAULT_RULES.revealMs);
    const kept = g.scoreOf(a);
    expect(kept).toBeGreaterThan(0);
    expect(kept).toBeLessThan(estimate.cyclePoints);
    expect(g.scoreOf(b)).toBe(30);
    expect(g.scoreOf(c)).toBe(30);
    f.advance(DEFAULT_RULES.judgeMs + DEFAULT_RULES.drawMs);
    g.handle(b, { t: "tap", x: 500, y: 200 });
    f.advance(DEFAULT_RULES.revealMs);
    expect(g.scoreOf(b)).toBe(30);
    expect(g.scoreOf(a)).toBe(kept);
    f.advance(DEFAULT_RULES.judgeMs + DEFAULT_RULES.drawMs);
    g.handle(c, { t: "tap", x: 500, y: 700 });
    f.advance(DEFAULT_RULES.revealMs + DEFAULT_RULES.judgeMs);
    expect(g.scoreOf(c)).toBe(60);
    expect(g.scoreOf(a)).toBe(0);
    const answer = f.last(a, "answer");
    if (answer?.t !== "answer") throw new Error("答え合わせがありません");
    expect(answer.answer.foundRegions).toHaveLength(2);
    expect(answer.answer.cycles[0].kept).toBe(0);
  });

  it("覚える → 加筆 → 公開 → 判定 をくり返し、全員が1回ずつ描く", () => {
    const { f, g, a, b } = twoPlayers();
    expect(g.step).toBe("memorize");
    expect(g.drawerId).toBe(a);
    f.advance(DEFAULT_RULES.memorizeMs);
    expect(g.step).toBe("draw");
    f.advance(DEFAULT_RULES.drawMs);
    expect(g.step).toBe("reveal");
    f.advance(DEFAULT_RULES.revealMs);
    expect(g.step).toBe("judge");
    f.advance(DEFAULT_RULES.judgeMs);
    expect(g.step).toBe("draw");
    f.advance(ROUND_MS(DEFAULT_RULES) - DEFAULT_RULES.memorizeMs - (DEFAULT_RULES.drawMs + DEFAULT_RULES.revealMs + DEFAULT_RULES.judgeMs));
    expect(g.drawerId).toBe(b);
    expect(g.step).toBe("memorize");
  });

  it("見つける人には加筆中の線を送らず、公開のときにまとめて送る", () => {
    const { f, g, a, b } = twoPlayers();
    f.advance(DEFAULT_RULES.memorizeMs);
    const palette = paletteOf(f, a);
    g.handle(a, { t: "stroke", stroke: line(100, 100, 300, 100, palette[0]) });
    expect(f.last(b, "strokes")).toBeUndefined();
    expect(f.last(b, "drawn")).toBeUndefined();
    const drawn = f.last(a, "drawn");
    expect(drawn?.t === "drawn" && drawn.cyclePoints).toBeGreaterThan(0);
    f.advance(DEFAULT_RULES.drawMs);
    const st = f.last(b, "strokes");
    expect(st?.t === "strokes" && st.strokes.length).toBe(1);
  });

  it("パレットにない色や形の違う線は受け付けない", () => {
    const { f, g, a } = twoPlayers();
    f.advance(DEFAULT_RULES.memorizeMs);
    const palette = paletteOf(f, a);
    g.handle(a, { t: "stroke", stroke: line(10, 10, 50, 50, "#123456") });
    g.handle(a, { t: "stroke", stroke: { ...line(10, 10, 50, 50, palette[0]), points: [10, 10, 99999, 5] } });
    g.handle(a, { t: "stroke", stroke: { ...line(10, 10, 50, 50, palette[0]), brush: "laser" as never } });
    expect(f.last(a, "drawn")?.t === "drawn" && (f.last(a, "drawn") as { totalStrokes: number }).totalStrokes).toBe(0);
  });

  it("指摘の編集を本人だけに復元し、時間切れで採点する", () => {
    const f = fakeIO();
    const g = new Game("ABCD", f.io, { ...DEFAULT_RULES, quick: 1 });
    const a = g.join("描く") as string;
    const b = g.join("探す") as string;
    const c = g.join("探す2") as string;
    g.handle(a, { t: "start" });
    f.advance(DEFAULT_RULES.memorizeMs);
    g.handle(a, { t: "stroke", stroke: line(200, 200, 600, 200, paletteOf(f, a)[0]) });
    f.advance(DEFAULT_RULES.drawMs);
    const aim = { t: "marks" as const, round: 0, cycle: 0, taps: [{x:400,y:200}], done:false };
    g.handle(b, { ...aim, taps: [{x:400,y:800}] });
    g.handle(b, aim);
    g.handle(b, { ...aim, cycle: 1, taps: [{x:400,y:900}] });
    g.handle(c, aim);
    g.handle(c, { t: "pass" });
    g.handle(c, aim);
    expect(g.step).toBe("reveal");
    g.resendState(b);
    expect(f.last(b, "myTap")).toMatchObject({ taps: [{ x: 400, y: 200 }], acted: false });
    expect(f.last(a, "myTap")).toBeUndefined();
    expect(JSON.stringify(f.last(c, "room"))).not.toContain('"x":400');
    f.advance(DEFAULT_RULES.revealMs);
    expect(g.scoreOf(b)).toBe(DEFAULT_RULES.findPoints);
    expect(g.scoreOf(c)).toBe(0);
    f.advance(DEFAULT_RULES.judgeMs + DEFAULT_RULES.drawMs + DEFAULT_RULES.revealMs);
    const j = f.last(b, "judge");
    expect(j?.t === "judge" && j.result.finds.every(x => x.tap === null)).toBe(true);
  });

  it("見破られなければ描いた面積の点が入り、見破られたらその回の分は入らず、見つけた人に点が入る", () => {
    const { f, g, a, b } = twoPlayers({ ...DEFAULT_RULES, quick: 0 });
    f.advance(DEFAULT_RULES.memorizeMs);
    const palette = paletteOf(f, a);
    // 1回目: 描いて、見つける人は指摘しない
    g.handle(a, { t: "stroke", stroke: line(200, 200, 600, 200, palette[0]) });
    f.advance(DEFAULT_RULES.drawMs);
    g.handle(b, { t: "pass" });
    f.advance(DEFAULT_RULES.revealMs);
    const j1 = f.last(a, "judge");
    expect(j1?.t === "judge" && j1.result.drawerGain).toBeGreaterThan(0);
    const after1 = g.scoreOf(a);
    expect(after1).toBe(j1?.t === "judge" ? j1.result.cyclePoints : -1);
    f.advance(DEFAULT_RULES.judgeMs);
    // 2回目: 別の場所に描いて、そこを当てられる
    g.handle(a, { t: "stroke", stroke: line(900, 700, 1200, 700, palette[1]) });
    f.advance(DEFAULT_RULES.drawMs);
    g.handle(b, { t: "tap", x: 1000, y: 705 });
    g.handle(b, { t: "tap", x: 200, y: 200 }); // 2回目の指摘は無視
    f.advance(DEFAULT_RULES.revealMs);
    const j2 = f.last(b, "judge");
    expect(j2?.t === "judge" && j2.result.forfeitedCycles).toEqual([1]);
    expect(j2?.t === "judge" && j2.result.drawerGain).toBe(0);
    expect(g.scoreOf(a)).toBe(after1); // 1回目の分は残る
    expect(g.scoreOf(b)).toBe(DEFAULT_RULES.findPoints);
  });

  it("前の回の加筆を見破ったら、その回の分を引く", () => {
    const { f, g, a, b } = twoPlayers();
    f.advance(DEFAULT_RULES.memorizeMs);
    const palette = paletteOf(f, a);
    g.handle(a, { t: "stroke", stroke: line(200, 200, 600, 200, palette[0]) });
    f.advance(DEFAULT_RULES.drawMs + DEFAULT_RULES.revealMs + DEFAULT_RULES.judgeMs);
    const first = g.scoreOf(a);
    expect(first).toBeGreaterThan(0);
    // 2回目は描かない。見つける人が1回目の線を当てる
    f.advance(DEFAULT_RULES.drawMs);
    g.handle(b, { t: "tap", x: 400, y: 200 });
    f.advance(DEFAULT_RULES.revealMs);
    expect(g.scoreOf(a)).toBe(0);
    const j = f.last(a, "judge");
    expect(j?.t === "judge" && j.result.forfeitedCycles).toEqual([0]);
  });

  it("全消去後の加筆を戻してから、全消去前の絵と点を復元できる", () => {
    const { f, g, a, b } = twoPlayers();
    f.advance(DEFAULT_RULES.memorizeMs);
    const add = (y: number) => g.handle(a, { t: "stroke", stroke: line(100,y,800,y,paletteOf(f,a)[0]) });
    add(100); add(200);
    const before = f.last(a, "drawn");
    g.handle(a, { t: "clear" });
    expect(f.last(a, "drawn")).toMatchObject({ cyclePoints: 0, totalStrokes: 0 });
    add(300);
    g.handle(a, { t: "undo" });
    g.handle(a, { t: "undo" });
    expect(f.last(a, "drawn")).toEqual(before);
    expect(f.last(b, "strokes")).toBeFalsy();
    g.handle(a, { t: "undo" });
    expect(f.last(a, "drawn")).toMatchObject({ totalStrokes: 1 });
  });

  it("外したら減点。描く人の取り消しで点が戻る", () => {
    const { f, g, a, b } = twoPlayers();
    f.advance(DEFAULT_RULES.memorizeMs);
    const palette = paletteOf(f, a);
    g.handle(a, { t: "stroke", stroke: line(200, 200, 600, 200, palette[0]) });
    g.handle(a, { t: "undo" });
    const d = f.last(a, "drawn");
    expect(d?.t === "drawn" && d.cyclePoints).toBe(0);
    f.advance(DEFAULT_RULES.drawMs);
    g.handle(b, { t: "tap", x: 1400, y: 900 });
    f.advance(DEFAULT_RULES.revealMs);
    expect(g.scoreOf(b)).toBe(-DEFAULT_RULES.missPenalty);
    expect(g.scoreOf(a)).toBe(0);
  });
});

function paletteOf(f: ReturnType<typeof fakeIO>, pid: string): string[] {
  const room = f.last(pid, "room");
  if (room?.t !== "room" || room.phase.kind !== "playing") throw new Error("対戦中ではありません");
  return room.phase.palette;
}

describe("1人モードのCPU", () => {
  it("1人モードは、渡された絞り込みで残った絵だけを出す(通信がないとき用)", () => {
    const f = fakeIO();
    const got: ServerMsg[] = [];
    const kept = ART.slice(5, 7);
    const solo = startSolo({ humanName: "ひとり", onHuman: (m) => got.push(m), now: f.now, setTimer: f.setTimer, rng: seededRng(3), newId: f.io.newId, narrow: (pool) => pool.filter((a) => kept.includes(a)) });
    solo.send({ t: "start" });
    f.advance(60_000);
    const ids = got.flatMap((m) => m.t === "room" && m.phase.kind === "playing" && m.phase.artId ? [m.phase.artId] : []);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.every((id) => kept.some((a) => a.id === id))).toBe(true);
  });

  it("CPUが描く番では線を描き、人が見つける番として公開で線が届く", () => {
    const f = fakeIO();
    const got: ServerMsg[] = [];
    const solo = startSolo({ humanName: "ひとり", onHuman: (m) => got.push(m), now: f.now, setTimer: f.setTimer, rng: seededRng(3), newId: f.io.newId });
    f.advance(0);
    solo.send({ t: "start" });
    // 1ラウンド目は人が描く。2ラウンド目の最初の公開まで進める
    f.advance(ROUND_MS({ ...DEFAULT_RULES, revealMs: 2000 }) + DEFAULT_RULES.memorizeMs + 3000);
    const st = [...got].reverse().find((m) => m.t === "strokes");
    expect(st?.t === "strokes" && st.round === 1 && st.strokes.length).toBeGreaterThan(0);
    solo.stop();
  });

  it("消しゴムで消した分は点から減り、公開の線には回の始まりの位置が付く", () => {
    const f = fakeIO();
    const got: ServerMsg[] = [];
    const solo = startSolo({ humanName: "ひとり", onHuman: (m) => got.push(m), now: f.now, setTimer: f.setTimer, rng: seededRng(4), newId: f.io.newId });
    f.advance(0);
    solo.send({ t: "start" });
    f.advance(DEFAULT_RULES.memorizeMs);
    const room = [...got].reverse().find((m) => m.t === "room");
    const palette = room?.t === "room" && room.phase.kind === "playing" ? room.phase.palette : [];
    const drawn = () => {
      f.advance(0);
      const m = [...got].reverse().find((x) => x.t === "drawn");
      return m?.t === "drawn" ? m.cyclePoints : -1;
    };
    solo.send({ t: "stroke", stroke: { ...line(100, 100, 900, 100, palette[0]), size: 2 } });
    const firstPoints = drawn();
    expect(firstPoints).toBeGreaterThan(0);
    f.advance(DEFAULT_RULES.drawMs + 2000 + DEFAULT_RULES.judgeMs);
    // 2回目: 描いてから半分消す。前の回の線の上を消しても前の回は減らない
    solo.send({ t: "stroke", stroke: { ...line(100, 400, 900, 400, palette[0]), size: 2 } });
    const full = drawn();
    solo.send({ t: "stroke", stroke: { ...line(100, 100, 900, 100, palette[0]), size: 2, brush: "eraser" } });
    expect(drawn()).toBe(full);
    solo.send({ t: "stroke", stroke: { ...line(100, 400, 500, 400, palette[0]), size: 2, brush: "eraser" } });
    expect(drawn()).toBeLessThan(full);
    f.advance(DEFAULT_RULES.drawMs);
    const st = [...got].reverse().find((m) => m.t === "strokes");
    expect(st?.t === "strokes" && st.cycleStarts).toEqual([0, 1]);
    expect(st?.t === "strokes" && st.strokes.length).toBe(4);
    solo.stop();
  });

  it("受け取った線を手元で書き換えても、ゲームの線は変わらない", () => {
    const f = fakeIO();
    const got: ServerMsg[] = [];
    const solo = startSolo({ humanName: "ひとり", onHuman: (m) => got.push(m), now: f.now, setTimer: f.setTimer, rng: seededRng(4), newId: f.io.newId });
    f.advance(0);
    solo.send({ t: "start" });
    f.advance(DEFAULT_RULES.memorizeMs);
    const room = [...got].reverse().find((m) => m.t === "room");
    const palette = room?.t === "room" && room.phase.kind === "playing" ? room.phase.palette : [];
    solo.send({ t: "stroke", stroke: line(100, 100, 300, 100, palette[0]) });
    f.advance(DEFAULT_RULES.drawMs);
    const first = [...got].reverse().find((m) => m.t === "strokes");
    if (first?.t !== "strokes") throw new Error("線が届いていません");
    first.strokes.push(line(1, 1, 2, 2, palette[0])); // 手元で書き換える
    f.advance(2000 + DEFAULT_RULES.judgeMs + DEFAULT_RULES.drawMs);
    const second = [...got].reverse().find((m) => m.t === "strokes");
    expect(second?.t === "strokes" && second.strokes.length).toBe(1);
    solo.stop();
  });

});

describe("答え合わせと結果の内訳", () => {
  it("公開中は指摘を済ませた人だけが伝わり、ラウンドの最後に加筆と回ごとの結果がまとめて届く", () => {
    const f = fakeIO();
    const g = new Game("ABCD", f.io);
    const a = g.join("描く人") as string;
    const b = g.join("見る人1") as string;
    const c = g.join("見る人2") as string;
    g.handle(a, { t: "start" });
    f.advance(DEFAULT_RULES.memorizeMs);
    const palette = paletteOf(f, a);
    g.handle(a, { t: "stroke", stroke: line(200, 200, 600, 200, palette[0]) });
    f.advance(DEFAULT_RULES.drawMs);
    g.handle(b, { t: "tap", x: 400, y: 200 });
    const room = f.last(c, "room");
    expect(room?.t === "room" && room.phase.kind === "playing" && room.phase.acted).toEqual([b]);
    // 見る人2 にも、見る人1 がどこを指したかは届かない
    expect(JSON.stringify(f.last(c, "room"))).not.toContain('"x":400');
    f.advance(DEFAULT_RULES.revealMs);
    f.advance(DEFAULT_RULES.judgeMs);
    const marks = () => {
      const msg = f.last(c, "room");
      if (msg?.t !== "room" || msg.phase.kind !== "playing") throw new Error("対戦中ではありません");
      return msg.phase.foundMarks;
    };
    g.resendState(c);
    expect(marks()).toEqual([{ x: 400, y: 200 }]);
    // 残りの回は描かずに進める
    f.advance((DEFAULT_RULES.cycles - 1) * (DEFAULT_RULES.drawMs + DEFAULT_RULES.revealMs + DEFAULT_RULES.judgeMs));
    expect(g.step).toBe("roundEnd");
    const ans = f.last(c, "answer");
    if (ans?.t !== "answer") throw new Error("答え合わせが届いていません");
    expect(ans.answer.strokes.map((s) => s.cycle)).toEqual([0]);
    expect(ans.answer.cycles[0].found).toBe(true);
    expect(ans.answer.judges).toHaveLength(DEFAULT_RULES.cycles);
    expect(ans.answer.judges[0].finds[0].tap).toEqual({ x: 400, y: 200 });
    const watcher = g.join("途中観戦") as string;
    g.resendState(watcher);
    expect(f.last(watcher, "answer")).toEqual(ans);
    expect(ans.answer.deltas.find((d) => d.playerId === b)?.delta).toBe(DEFAULT_RULES.findPoints);
    f.advance(DEFAULT_RULES.roundEndMs);
    expect(g.drawerId).toBe(b);
    expect(marks()).toBeUndefined();
  });

  it("最終結果に、描いて得た点・見つけて得た点・見破った回数が入る", () => {
    const { f, g, a, b } = twoPlayers(FAST_RULES);
    f.advance(FAST_RULES.memorizeMs);
    const palette = paletteOf(f, a);
    g.handle(a, { t: "stroke", stroke: line(200, 200, 600, 200, palette[0]) });
    f.advance(FAST_RULES.drawMs);
    g.handle(b, { t: "tap", x: 1400, y: 900 }); // はずれ
    f.advance(ROUND_MS(FAST_RULES) * 2);
    const fin = f.last(a, "finale");
    if (fin?.t !== "finale") throw new Error("結果が届いていません");
    const sa = fin.result.scores.find((x) => x.playerId === a)!;
    const sb = fin.result.scores.find((x) => x.playerId === b)!;
    expect(sa.drawPoints).toBeGreaterThan(0);
    expect(sb.findPoints).toBe(-FAST_RULES.missPenalty);
    expect(sb.hits).toBe(0);
    expect(sa.score).toBe(sa.drawPoints + sa.findPoints);
    expect(sa.awards).toEqual(["完全犯罪", "大胆な画家", "ステルスマスター", "一攫千金"]);
    expect(sb.awards).toEqual([]);
    g.handle(a, { t: "rematch" });
    g.handle(a, { t: "start" });
    f.advance(ROUND_MS(FAST_RULES) * 2);
    const again = f.last(a, "finale");
    expect(again?.t === "finale" && again.result.scores.every((s) => !s.awards.length)).toBe(true);
  });
});

describe("スタンプ", () => {
  it("覚える時間・加筆中も全員に届き、連打と範囲外の番号は受け付けない", () => {
    const { f, g, a, b } = twoPlayers();
    const stamps = (pid: string) => (f.last(pid, "stamp") ? 1 : 0);
    g.handle(b, { t: "stamp", stamp: 1 });
    expect(stamps(a)).toBe(1);
    f.advance(DEFAULT_RULES.memorizeMs);
    g.handle(b, { t: "stamp", stamp: 3 });
    expect(f.last(a, "stamp")).toMatchObject({ stamp: 3 });
    f.advance(DEFAULT_RULES.drawMs);
    g.handle(b, { t: "stamp", stamp: 1 });
    const m = f.last(a, "stamp");
    expect(m?.t === "stamp" && m.from === b && m.stamp === 1).toBe(true);
    expect(f.last(b, "stamp")).toBeTruthy(); // 送った本人にも届く
    g.handle(b, { t: "stamp", stamp: 2 }); // すぐの連打は捨てる
    expect((f.last(a, "stamp") as { stamp: number }).stamp).toBe(1);
    f.advance(1_500);
    g.handle(b, { t: "stamp", stamp: 99 });
    g.handle(b, { t: "stamp", stamp: 1.5 });
    expect((f.last(a, "stamp") as { stamp: number }).stamp).toBe(1);
    g.handle(b, { t: "stamp", stamp: 2 });
    expect((f.last(a, "stamp") as { stamp: number }).stamp).toBe(2);
  });
});

describe("観戦", () => {
  it("始まった部屋に入ると観戦になり、公開の線・判定・結果は届くが指摘はできない。待合室に戻ると参加者になる", () => {
    const { f, g, a, b } = twoPlayers(FAST_RULES);
    const w = g.join("見物") as string;
    const room = () => {
      const m = f.last(w, "room");
      return m?.t === "room" ? m : null;
    };
    expect(room()?.watchers.map((x) => x.name)).toEqual(["見物"]);
    expect(room()?.players.map((x) => x.id)).toEqual([a, b]);
    f.advance(FAST_RULES.memorizeMs);
    g.handle(a, { t: "stroke", stroke: line(10, 10, 300, 10) });
    expect(f.last(w, "strokes")).toBeUndefined(); // 加筆中は見せない
    f.advance(FAST_RULES.drawMs);
    expect(f.last(w, "strokes")).toBeTruthy();
    g.handle(w, { t: "tap", x: 100, y: 10 });
    g.handle(w, { t: "stamp", stamp: 0 });
    expect(f.last(b, "stamp")).toBeTruthy(); // スタンプは送れる
    f.advance(FAST_RULES.revealMs);
    const j = f.last(w, "judge");
    expect(j?.t === "judge" && j.result.finds.some((x) => x.playerId === w)).toBe(false);
    f.advance(60_000);
    expect(g.phaseKind).toBe("finale");
    expect(f.last(w, "finale")).toBeTruthy();
    g.handle(a, { t: "rematch" });
    expect(room()?.players.map((x) => x.name)).toEqual(["描く人", "見る人", "見物"]);
    expect(room()?.watchers).toEqual([]);
  });

  it("観戦中に回線が切れると一覧から消え、同じIDで戻ると観戦の席に戻れる", () => {
    const { f, g, a } = twoPlayers(FAST_RULES);
    const w = g.join("見物") as string;
    g.leave(w);
    const watchers = () => {
      const m = f.last(a, "room");
      return m?.t === "room" ? m.watchers.map((x) => x.id) : null;
    };
    expect(watchers()).toEqual([]);
    expect(g.join("見物", w)).toBe(w);
    expect(watchers()).toEqual([w]);
  });

  it("満員の待合室で待っている観戦の人は、回線が切れても戻れて、空いたら参加者になる", () => {
    const f = fakeIO();
    const g = new Game("ABCD", f.io, FAST_RULES);
    const ids = Array.from({ length: MAX_PLAYERS }, (_, i) => g.join(`p${i}`) as string);
    g.handle(ids[0], { t: "start" });
    const w = g.join("待つ人") as string;
    f.advance(600_000);
    expect(g.phaseKind).toBe("finale");
    g.handle(ids[0], { t: "rematch" });
    const room = () => {
      const m = f.last(ids[0], "room");
      return m?.t === "room" ? m : null;
    };
    expect(room()?.watchers.map((x) => x.id)).toEqual([w]); // 満員なので観戦のまま待つ
    g.leave(w); // 一時的に切れる
    expect(g.join("待つ人", w)).toBe(w); // 断られずに戻れる
    expect(room()?.watchers.map((x) => x.id)).toEqual([w]);
    g.leave(ids[3]); // 1人抜けると
    expect(room()?.players.map((x) => x.id)).toContain(w);
  });
});

describe("進行設定と再戦", () => {
  it("10回まで設定でき、最終回だけお題を描き手に送り、筆制限と倍率を適用する", () => {
    const f = fakeIO();
    const g = new Game("ABCD", f.io);
    const a = g.join("描く") as string, b = g.join("探す") as string;
    g.handle(a, { t: "settings", settings: { cycles: 10, rotateTools: 1, lastBoost: 1, secret: 1 } });
    g.handle(a, { t: "settings", settings: { cycles: 11 } });
    g.handle(a, { t: "start" });
    f.advance(DEFAULT_RULES.memorizeMs);
    const stroke = line(100, 200, 1100, 200, paletteOf(f,a)[0]);
    const first = f.last(a,"drawn");
    expect(first?.t === "drawn" && first.mission).toBeUndefined();
    g.handle(a, { t: "stroke", stroke });
    const base = f.last(a,"drawn");
    if (base?.t !== "drawn") throw new Error("予定点なし");
    expect(base.cyclePoints).toBeGreaterThan(0);
    g.handle(a, { t: "undo" });
    const turn = DEFAULT_RULES.drawMs + DEFAULT_RULES.revealMs + DEFAULT_RULES.judgeMs;
    f.advance(turn);
    g.handle(a, { t: "stroke", stroke });
    expect(f.last(a,"drawn")).toMatchObject({ totalStrokes: 0 });
    f.advance(8 * turn);
    const last = f.last(a,"drawn");
    if (last?.t !== "drawn") throw new Error("お題なし");
    expect(last.mission).toBeTruthy();
    g.resendState(a);
    expect(f.last(a,"drawn")).toEqual(last);
    g.resendState(b);
    expect(f.last(b,"drawn")).toBeUndefined();
    expect(JSON.stringify(f.last(b,"room"))).not.toContain(last.mission!);
    g.handle(a, { t: "stroke", stroke });
    expect(f.last(a,"drawn")).toMatchObject({ cyclePoints: Math.floor(1.5 * base.cyclePoints) });
    f.advance(DEFAULT_RULES.drawMs);
    g.handle(b, { t: "tap", x: 500, y: 200 });
    expect(g.scoreOf(b)).toBe(45);
    expect(g.scoreOf(a)).toBe(0);
    f.advance(DEFAULT_RULES.judgeMs);
    expect(f.last(b,"answer")).toMatchObject({ answer: { mission: last.mission } });
  });

  it("時間制では描き終わりや全員の回答で早送りしない", () => {
    const { f, g, a, b } = twoPlayers({ ...DEFAULT_RULES, quick: 0 });
    const room = f.last(a, "room");
    expect(room?.t === "room" && room.matchSeconds).toBe(404);
    f.advance(DEFAULT_RULES.memorizeMs);
    g.handle(a, { t: "finishDraw", round: 0, cycle: 0 });
    expect(g.step).toBe("draw");
    f.advance(DEFAULT_RULES.drawMs);
    g.handle(b, { t: "pass" });
    expect(g.step).toBe("reveal");
  });

  it("描き手だけが公開でき、観戦者を除く全員の回答で一度だけ判定する", () => {
    const f = fakeIO();
    const g = new Game("ABCD", f.io);
    const a = g.join("あ") as string;
    const b = g.join("い") as string;
    const c = g.join("う") as string;
    g.handle(a, { t: "start" });
    const d = g.join("観戦") as string;
    f.advance(DEFAULT_RULES.memorizeMs);
    const done = { t: "finishDraw", round: 0, cycle: 0 } as const;
    g.handle(b, done);
    g.handle(d, done);
    expect(g.step).toBe("draw");
    g.handle(a, done);
    expect(g.step).toBe("reveal");
    g.handle(b, { t: "tap", x: 5, y: 5 });
    g.handle(b, { t: "pass" });
    g.handle(d, { t: "pass" });
    expect(g.step).toBe("reveal");
    g.handle(c, { t: "pass" });
    expect(g.step).toBe("judge");
    expect(g.scoreOf(b)).toBe(-15);
    f.advance(DEFAULT_RULES.judgeMs);
    g.handle(a, done); // 前の回の遅延メッセージ
    f.advance(DEFAULT_RULES.drawMs - 1);
    expect(g.step).toBe("draw");
    expect(g.scoreOf(b)).toBe(-15);
  });

  it("1人モードで答え合わせを飛ばしても、前のタイマーが次のラウンドに干渉しない", () => {
    const f = fakeIO();
    const g = new Game("SOLO", f.io, { ...DEFAULT_RULES, cycles: 1, quick: 1 });
    const a = g.join("ひとり") as string;
    g.join("CPU", undefined, true);
    g.handle(a, { t: "start" });
    const room = f.last(a, "room");
    expect(room?.t === "room" && room.matchSeconds).toBe(118);
    f.advance(15000 + 20000 + 2000 + 4000);
    expect(g.step).toBe("roundEnd");
    g.handle(a, { t: "skipAnswer", round: 0 });
    f.advance(15000 + 2999);
    expect(g.step).toBe("draw");
    f.advance(1);
    expect(g.step).toBe("reveal");
    g.handle(a, { t: "pass" });
    f.advance(4000);
    g.handle(a, { t: "skipAnswer", round: 0 });
    expect(g.step).toBe("roundEnd");
    g.handle(a, { t: "skipAnswer", round: 1 });
    expect(g.phaseKind).toBe("finale");
    f.advance(10000);
    expect(g.phaseKind).toBe("finale");
  });

  it("答え合わせ中にだけ次の絵を予告し、最終回では先読みしない", () => {
    const f = fakeIO();
    const g = new Game("ABCD", f.io, FAST_RULES);
    const a = g.join("あ") as string;
    g.join("い");
    g.join("う");
    g.handle(a, { t: "start" });
    const phase = () => {
      const msg = f.last(a, "room");
      if (msg?.t !== "room" || msg.phase.kind !== "playing") throw new Error("対戦中ではありません");
      return msg.phase;
    };
    for (let i = 0; i < 3; i++) {
      expect(phase().nextArtId).toBeUndefined();
      f.advance(ROUND_MS(FAST_RULES) - FAST_RULES.roundEndMs);
      const next = phase().nextArtId;
      if (i === 2) expect(next).toBeUndefined();
      else {
        expect(next).toBeTruthy();
        f.advance(FAST_RULES.roundEndMs);
        expect(phase().artId).toBe(next);
      }
    }
  });

  it("部屋主の指定したワールドと難易度を先読みと再戦にも適用する", () => {
    const f = fakeIO();
    const g = new Game("ABCD", f.io, FAST_RULES);
    const host = g.join("あ") as string;
    const guest = g.join("い") as string;
    g.join("う"); g.join("え");
    g.handle(host, { t: "settings", settings: { world: 4, difficulty: 1 } });
    g.handle(guest, { t: "settings", settings: { world: 1 } });
    g.handle(host, { t: "settings", settings: { difficulty: 99 } });
    for (let game = 0; game < 3; game++) {
      g.handle(host, { t: "start" });
      const ids = new Set<string>();
      for (let i = 0; i < 4; i++) {
        const m = f.last(guest, "room");
        if (m?.t !== "room" || m.phase.kind !== "playing") throw new Error("未開始");
        const id = m.phase.artId;
        expect(ART.find(a => a.id === id)).toMatchObject({ world: 4, difficulty: 1 });
        ids.add(id);
        f.advance(ROUND_MS(FAST_RULES));
      }
      expect(ids.size).toBe(4);
      g.handle(host, { t: "rematch" });
    }
  });

  it("再戦しても全種類を使い切るまで同じ絵は出ず、周回の境目も試合内では重複しない", () => {
    const f = fakeIO();
    const g = new Game("ABCD", { ...f.io, rng: () => 0 }, FAST_RULES);
    const a = g.join("あ") as string;
    for (const name of ["い", "う", "え"]) g.join(name);
    const ids: string[] = [];
    while (ids.length < ART.length * 2) {
      g.handle(a, { t: "start" });
      for (let i = 0; i < 4; i++) {
        const msg = f.last(a, "room");
        if (msg?.t !== "room" || msg.phase.kind !== "playing") throw new Error("ラウンドが開始していません");
        ids.push(msg.phase.artId);
        f.advance(ROUND_MS(FAST_RULES));
      }
      expect(new Set(ids.slice(-4)).size).toBe(4);
      g.handle(a, { t: "rematch" });
    }
    expect(new Set(ids.slice(0, ART.length)).size).toBe(ART.length);
    expect(new Set(ids.slice(ART.length, ART.length * 2)).size).toBe(ART.length);
  });

  it("名探偵は同数全員、百発百中は3回以上指摘して全問正解した人だけ", () => {
    const a = { ...emptyStats(), hits: 3, attempts: 3 };
    const b = { ...a, attempts: 4 };
    const c = { ...a, hits: 2, attempts: 2 };
    const all = [a, b, c];
    expect(awardsFor(a, all)).toEqual(["名探偵", "百発百中"]);
    expect(awardsFor(b, all)).toEqual(["名探偵"]);
    expect(awardsFor(c, all)).toEqual([]);
  });
});

describe("対戦中にいなくなった人", () => {
  const setup = (mode = 0, n = 3) => {
    const f = fakeIO();
    const g = new Game("ABCD", f.io, { ...DEFAULT_RULES, cycles: 2 });
    const ids = Array.from({ length: n }, (_, i) => g.join(`p${i}`) as string);
    if (mode) g.handle(ids[0], { t: "settings", settings: { mode } });
    g.handle(ids[0], { t: "start" });
    const phase = () => {
      const m = f.last(ids[n - 1], "room");
      if (m?.t !== "room" || m.phase.kind !== "playing") throw new Error("試合中ではない");
      return m.phase;
    };
    return { f, g, ids, phase };
  };

  it("描く人が戻らなければ、10秒後にその番を飛ばす", () => {
    const { f, g, ids, phase } = setup();
    g.leave(ids[0]);
    f.advance(GONE_MS - 1);
    expect(phase()).toMatchObject({ round: 0, step: "memorize" });
    f.advance(1);
    expect(phase()).toMatchObject({ round: 1, step: "memorize", drawerId: ids[1] });
  });

  it("すぐ戻れば番はそのまま", () => {
    const { f, g, ids, phase } = setup();
    g.leave(ids[0]);
    f.advance(GONE_MS - 1);
    g.join("p0", ids[0]);
    f.advance(2_000);
    expect(phase()).toMatchObject({ round: 0, step: "memorize" });
  });

  it("描きかけでいなくなったら、そこまでの加筆を公開してから答え合わせに進む", () => {
    const { f, g, ids, phase } = setup();
    f.advance(DEFAULT_RULES.memorizeMs);
    g.handle(ids[0], { t: "stroke", stroke: line(10, 10, 300, 300, phase().palette[0]) });
    g.leave(ids[0], true); // 自分で退出したら待たない
    f.advance(0);
    expect(phase().step).toBe("reveal");
    g.handle(ids[1], { t: "pass" });
    g.handle(ids[2], { t: "pass" });
    expect(phase().step).toBe("judge");
    f.advance(DEFAULT_RULES.judgeMs);
    expect(phase()).toMatchObject({ round: 0, step: "roundEnd" });
  });

  it("探す人がいなくなったら、残りの人の指摘がそろったところで進む", () => {
    const { f, g, ids, phase } = setup();
    f.advance(DEFAULT_RULES.memorizeMs);
    g.handle(ids[0], { t: "finishDraw", round: 0, cycle: 0 });
    g.handle(ids[2], { t: "pass" });
    g.leave(ids[1]);
    expect(phase().step).toBe("reveal");
    f.advance(GONE_MS);
    expect(phase().step).toBe("judge");
  });

  it("答え合わせで最後の1人が抜けて次へ進んだときも、その人の番を待たない", () => {
    const { f, g, ids, phase } = setup();
    f.advance(DEFAULT_RULES.memorizeMs);
    g.handle(ids[0], { t: "stroke", stroke: line(10, 10, 300, 300, phase().palette[0]) });
    while (phase().step !== "roundEnd") f.advance(1_000);
    for (const id of [ids[0], ids[2]]) g.handle(id, { t: "skipAnswer", round: 0 });
    g.leave(ids[1], true);
    f.advance(0);
    expect(phase()).toMatchObject({ round: 2, drawerId: ids[2] });
  });

  it("全員が切れているあいだは早送りしない", () => {
    const { f, g, ids, phase } = setup();
    for (const id of ids) g.leave(id);
    f.advance(GONE_MS);
    expect(phase()).toMatchObject({ round: 0, step: "memorize" });
  });

  it.each([MODE.together, MODE.oogiri, MODE.chain, MODE.memory, MODE.wolf])("種目%dでも、いない人を待たずに最後まで進む", (mode) => {
    const { f, g, ids } = setup(mode);
    g.leave(ids[1], true);
    f.advance(0);
    const before = g.phaseKind;
    expect(before).toBe("playing");
    f.advance(600_000);
    g.join("p1", ids[1]);
    const m = f.last(ids[1], "room");
    expect(m?.t === "room" && (m.phase.kind === "finale" || (m.phase.kind === "playing" && m.phase.studio?.stage === "results"))).toBe(true);
  });

  it("しりとりは、いない人の番をすぐ次へ回す", () => {
    const { f, g, ids, phase } = setup(MODE.chain);
    const absent = phase().drawerId;
    g.leave(absent, true);
    f.advance(0);
    if (absent !== ids[2]) expect(phase()).toMatchObject({ round: 1 });
    expect(phase().drawerId).not.toBe(absent);
  });
});

describe("同時加筆と推理", () => {
  it.each([1, 2])("モード%dは絵を分離し、提出を固定して順番に公開する", mode => {
    const f = fakeIO();
    const game = new Game("TEST", f.io, FAST_RULES);
    const a = game.join("A") as string;
    const b = game.join("B") as string;
    game.handle(a, { t: "settings", settings: { mode } });
    if (mode === 1) {
      game.handle(a, { t: "start" });
      expect(game.phaseKind).toBe("lobby");
    }
    const ids = [a, b, game.join("C") as string];
    game.handle(a, { t: "start" });
    const phase = (id: string) => {
      const msg = f.last(id, "room");
      if (msg?.t !== "room" || msg.phase.kind !== "playing") throw Error("試合中ではありません");
      return msg.phase;
    };
    expect(new Set(ids.map(id => phase(id).artId)).size).toBe(3);
    const watcher = game.join("観戦") as string;
    expect(phase(watcher)).toMatchObject({ drawerId: "", palette: [] });
    game.handle(a, { t: "stroke", stroke: line(10, 10, 50, 50, phase(a).palette[0]) });
    game.handle(a, { t: "finishDraw", round: phase(a).round, cycle: 0 });
    game.handle(a, { t: "clear" });
    for (const id of [a,b,watcher]) game.resendState(id);
    expect(phase(a).ready).toBe(true);
    expect(f.last(a, "strokes")).toMatchObject({ strokes: [expect.anything()] });
    expect(f.last(b, "strokes")).toMatchObject({ strokes: [] });
    expect(f.last(watcher, "strokes")).toBeUndefined();
    f.advance(FAST_RULES.drawMs);
    const author = game.drawerId!;
    const [x,y] = ids.filter(id => id !== author);
    expect(phase(x)).toMatchObject({ step: "memorize", cycles: 1, drawerId: mode === 1 ? "" : author });
    f.advance(FAST_RULES.memorizeMs);
    game.handle(x, { t: "guess", round: 0, suspect: author });
    game.handle(x, { t: "pass" });
    game.resendState(x);
    if (mode === 1) {
      expect(phase(x).myGuess).toBe(author);
      expect(phase(y).myGuess).toBeUndefined();
      expect(phase(watcher)).toMatchObject({ drawerId: "", acted: [] });
    }
    game.handle(y, { t: "pass" });
    expect(phase(x)).toMatchObject({ step: "judge", drawerId: author });
    f.advance(FAST_RULES.judgeMs);
    for (const id of [author, watcher, x, x]) game.handle(id, { t: "like", round: 0 });
    game.resendState(x);
    expect(phase(x).liked).toBe(true);
    expect(phase(y).liked).toBe(false);
    f.advance(60000);
    const result = f.last(a, "finale");
    if (result?.t !== "finale") throw Error("未終了");
    expect(result.result.scores.find(s => s.playerId === author)?.likes).toBe(1);
    expect(result.result.scores.find(s => s.playerId === x)?.deductions).toBe(mode === 1 ? 1 : undefined);
  });
});

describe("お絵描き対戦の時間切れと再接続", () => {
  it.each([3,4])("モード%dは未提出の描画を保ち、無操作でも作品発表へ進む", mode => {
    const f = fakeIO();
    const game = new Game("TEST", f.io, FAST_RULES);
    const a = game.join("青") as string;
    const b = game.join("緑") as string;
    game.handle(a, {t:"settings",settings:{mode}});
    game.handle(a, {t:"start"});
    const spectator = game.join("観戦") as string;
    const studio = (id: string) => {
      const msg = f.last(id,"room");
      if (msg?.t !== "room" || msg.phase.kind !== "playing" || !msg.phase.studio) throw Error("制作室がありません");
      return msg.phase.studio;
    };
    const lines = [{color:"#123456",width:3,erase:false,points:[10,20]}];
    game.handle(a,{t:"sketch",lines,turn:0,done:false});
    game.leave(a);
    game.join("青",a);
    game.resendState(a);
    expect(studio(a).works[0].layers).toEqual([lines]);
    expect(studio(b).works[0].layers).toEqual([[]]);
    expect(studio(spectator).works).toEqual([]);
    f.advance(mode===3?90000:60000);
    if(mode===4) {
      expect(studio(b).works[0].layers).toEqual([lines,[]]);
      f.advance(60000);
    }
    expect(studio(spectator).stage).toBe("show");
    f.advance(14000);
    if(mode===3) {
      expect(studio(b).stage).toBe("vote");
      f.advance(20000);
    }
    expect(studio(a).stage).toBe("results");
    game.handle(spectator,{t:"rematch"});
    expect(game.phaseKind).toBe("playing");
    game.handle(a,{t:"rematch"});
    expect(game.phaseKind).toBe("lobby");
  });
});

describe("複数指摘の一括判定", () => {
  it("5か所を最終確認の最後まで編集でき、時間切れで全件判定する", () => {
    const { f,g,a,b } = twoPlayers({...DEFAULT_RULES,cellsPerPoint:1});
    f.advance(DEFAULT_RULES.memorizeMs);
    const taps = [100,300,500,700,900].map(y=>({x:400,y}));
    for(const {y} of taps) {
      g.handle(a,{t:"stroke",stroke:{...line(100,y,1200,y,paletteOf(f,a)[0]),size:2}});
    }
    expect(f.last(a,"drawn")).toMatchObject({cyclePoints:100});
    f.advance(DEFAULT_RULES.drawMs);
    const marks = {t:"marks" as const,round:0,cycle:0,taps,done:false};
    g.handle(b,marks);
    f.advance(30000);
    expect(g.step).toBe("reveal");
    g.handle(b,{...marks,taps:taps.slice(0,3)});
    f.advance(4999);
    expect(f.last(b,"judge")).toBeUndefined();
    g.handle(b,marks);
    g.handle(b,{...marks,taps:[...taps,taps[0]],done:true});
    g.handle(b,{...marks,taps:[{x:NaN,y:20}],done:true});
    g.resendState(b);
    expect(f.last(b,"myTap")).toMatchObject({taps,acted:false});
    expect(g.scoreOf(b)).toBe(0);
    f.advance(1);
    expect(g.step).toBe("judge");
    expect(g.scoreOf(a)).toBe(0);
    expect(g.scoreOf(b)).toBe(150);
  });

  it("同じ加筆は1回分だけ加点し、誤答は個別に減点する", () => {
    const { f,g,a,b } = twoPlayers();
    f.advance(DEFAULT_RULES.memorizeMs);
    g.handle(a,{t:"stroke",stroke:line(100,200,1000,200,paletteOf(f,a)[0])});
    f.advance(DEFAULT_RULES.drawMs);
    g.handle(b,{t:"marks",round:0,cycle:0,done:true,taps:[{x:200,y:200},{x:700,y:200},{x:500,y:800}]});
    expect(g.step).toBe("judge");
    expect(g.scoreOf(b)).toBe(15);
    expect(f.last(b,"judge")).toMatchObject({result:{finds:[
      {hit:true,delta:30},{alreadyFound:true,delta:0},{hit:false,delta:-15}
    ]}});
  });

  it("上限と探索時間は独立し、無効な更新は最後の有効な編集を壊さない", () => {
    const f=fakeIO(), g=new Game("TEST",f.io);
    const a=g.join("描く") as string,b=g.join("探す") as string;
    g.handle(a,{t:"settings",settings:{tapLimit:1,revealSec:5}});
    g.handle(a,{t:"settings",settings:{tapLimit:11}});
    g.handle(b,{t:"settings",settings:{tapLimit:10}});
    expect(f.last(a,"room")).toMatchObject({settings:{tapLimit:1,revealSec:5}});
    g.handle(a,{t:"start"});
    f.advance(DEFAULT_RULES.memorizeMs+DEFAULT_RULES.drawMs);
    const mark={t:"marks" as const,round:0,cycle:0,done:false,taps:[{x:100,y:100}]};
    g.handle(b,mark);
    g.handle(b,{...mark,taps:[]});
    g.handle(b,{...mark,taps:[...mark.taps,...mark.taps],done:true});
    f.advance(9999);
    expect(g.step).toBe("reveal");
    f.advance(1);
    expect(f.last(b,"judge")).toMatchObject({result:{finds:[{tap:null,delta:0}]}});
  });
});

describe("身内パーティー",()=>{
  function group(n:number) {
    const f=fakeIO(), g=new Game("TEST",f.io,FAST_RULES);
    const ids=Array.from({length:n},(_,i)=>g.join("仲間"+i) as string);
    function room(id=ids[0]){ return f.last(id,"room") as Extract<ServerMsg,{t:"room"}>; }
    function studio(id=ids[0]){
      const ph=room(id).phase;
      if(ph.kind!=="playing" || !ph.studio)throw Error("制作中ではない");
      return ph.studio;
    }
    return {g,f,ids,room,studio};
  }
  for(const n of [2,3,4])for(const mode of [8,9]){
    it(`${n}人の合作 ${mode} は発表まで自分の担当だけを表示し全員分を一枚にする`,()=>{
      const {g,f,ids,studio,room}=group(n);
      const a=ids[0];
      g.handle(a,{t:"tour",modes:[mode,10]});
      g.handle(a,{t:"start"});
      const watcher=g.join("観客") as string;
      expect(studio(watcher).works).toEqual([]);
      expect(new Set(ids.map(id=>studio(id).prompt)).size).toBe(n);
      const line={points:[768,0,768,1024],width:12,color:"#234567",erase:false};
      g.handle(a,{t:"sketch",turn:0,lines:[{...line,points:[0,0],fill:true}],done:true});
      g.resendState(a);
      expect(studio(a).works[0].layers[0]).toEqual([]);
      for(const id of ids){
        g.resendState(id);
        expect(studio(id).works[0].layers).toEqual([[]]);
        expect(studio(id).tasks).toBeUndefined();
        g.handle(id,{t:"sketch",turn:0,lines:[line],done:true});
      }
      expect(studio(watcher).stage).toBe("show");
      expect(studio().works).toHaveLength(1);
      const work=studio().works[0];
      expect(new Set(work.authors)).toEqual(new Set(ids));
      expect(work.layers).toHaveLength(n);
      for(const [i,lines] of work.layers.entries()){
        expect(lines[0].points).toEqual(mode===8?line.points:[768,Math.round(i*1024/n),768,Math.round((i+1)*1024/n)]);
      }
      f.advance(7000);
      expect(studio().stage).toBe("results");
      expect(room().party?.night?.[a].wins).toBe(0);
      expect(room().tour?.totals[a]).toBe(3);
      g.handle(a,{t:"rematch"});
      expect(studio().orderCount).toBe(1);
    });
  }
  it("追加注文は同じ制限時間内に3回。早期確定できず、再接続で注文と線が戻る",()=>{
    const {g,f,ids,room,studio}=group(3);
    const a=ids[0];
    g.handle(a,{t:"settings",settings:{mode:10,drawSec:20}});
    g.handle(a,{t:"start"});
    const line={points:[300,400],width:6,color:"#abcdef",erase:false};
    for(const id of ids)g.handle(id,{t:"sketch",turn:0,lines:[line],done:true});
    const deadline=()=>{const ph=room().phase;return ph.kind==="playing" && ph.endsAt};
    const end=deadline();
    for(let i=1;i<=4;i++){
      g.resendState(a);
      expect(studio().orderCount).toBe(i);
      expect(studio().prompt.split(" → ")).toHaveLength(i);
      expect(studio().works[0].layers[0]).toEqual([{...line}]);
      expect(deadline()).toBe(end);
      f.advance(5000);
    }
    expect(studio().stage).toBe("show");
    f.advance(21000);
    expect(studio().stage).toBe("vote");
  });
  it("位置つきスタンプは答え合わせ中の正規座標のみ。戦績は再送で増えない",()=>{
    const {g,f,ids:[a,b],room}=group(2);
    const pin={round:0,piece:0,x:.2,y:.6};
    g.handle(a,{t:"start"});
    g.handle(b,{t:"stamp",stamp:8,pin});
    expect(f.last(a,"stamp")).toBeUndefined();
    const ms=ROUND_MS(FAST_RULES);
    f.advance(ms-FAST_RULES.roundEndMs);
    for(const invalid of [{x:NaN},{y:-1},{x:1.01},{piece:1},{round:1},{page:0}]){
      g.handle(b,{t:"stamp",stamp:8,pin:{...pin,...invalid}});
    }
    expect(f.last(a,"stamp")).toBeUndefined();
    g.handle(b,{t:"stamp",stamp:8,pin});
    expect(f.last(a,"stamp")).toMatchObject({stamp:8,pin});
    f.advance(ms+FAST_RULES.roundEndMs);
    g.resendState(a);
    g.resendState(a);
    expect(room().party?.night?.[a]).toMatchObject({games:1,escapes:0});
    g.handle(a,{t:"rematch",again:true});
    f.advance(ms*2);
    expect(room().party?.night?.[b].games).toBe(2);
  });
  it("2人は秘密の絵を当てた人に3点。賞の不正値や再回答は無効",()=>{
    const {g,f,ids:[a,b],studio,room}=group(2);
    g.handle(a,{t:"tour",modes:[3,4]});
    g.handle(a,{t:"start"});
    const secret=studio(b).prompt.match(/秘密の絵「(.+?)」/)![1];
    const watcher=g.join("観客") as string;
    expect(studio(watcher).prompt).not.toContain("秘密の絵");
    f.advance(40000+14000);
    expect(studio(watcher).choices).toBeUndefined();
    const index=1-studio(a).own!,guess=studio(a).choices!.indexOf(secret);
    expect(guess).toBeGreaterThanOrEqual(0);
    g.handle(a,{t:"vote",index,guess,medal:8});
    g.resendState(a);
    expect(studio(a).voted).toBeUndefined();
    g.handle(a,{t:"vote",index,guess,medal:0});
    g.handle(a,{t:"vote",index,guess:(guess+1)%3,medal:1});
    g.resendState(b);
    expect(studio(b).reviews).toBeUndefined();
    f.advance(20000);
    expect(room().tour?.totals).toEqual({[a]:3,[b]:0});
    expect(room().party?.night?.[a]).toMatchObject({games:1,wins:1,prizes:0});
    expect(room().party?.night?.[b]).toMatchObject({wins:0,prizes:1});
    expect(studio(a).reviews![index]).toEqual({task:secret,guess:secret,medal:0});
  });
  it("リレー完走と伝言完走は全員に3点ずつ。見返しと再戦も同じ部屋で行う",()=>{
    const {g,f,ids,studio,room}=group(2);
    const [a,b]=ids;
    const lines=[{color:"#223344",points:[20,20],width:5,erase:false}];
    g.handle(a,{t:"tour",modes:[4,6]});
    g.handle(a,{t:"start"});
    for(let turn=0;turn<2;turn++)for(const id of ids)g.handle(id,{t:"sketch",turn,lines,done:true});
    f.advance(14000);
    expect(room().tour?.totals[a]).toBe(3);
    g.handle(a,{t:"rematch"});
    for(const turn of [0,2]){
      for(const id of ids)g.handle(id,{t:"sketch",turn,lines,done:true});
      for(const id of ids)g.handle(id,{t:"caption",turn:turn+1,text:id});
    }
    f.advance(14000);
    expect(room().tour?.totals).toEqual({[a]:6,[b]:6});
    g.handle(a,{t:"chainPage",page:1});
    expect(studio(a).page).toBe(1);
    expect(studio(b).page).toBe(0);
    const pin={round:0,x:.2,y:.5,page:1,piece:0};
    g.handle(a,{t:"stamp",stamp:1,pin});
    expect(f.last(b,"stamp")).toBeUndefined();
    expect(f.last(a,"stamp")).toMatchObject({pin});
    expect(room().party?.night?.[a]).toMatchObject({games:2,wins:0});
    g.handle(a,{t:"rematch"});
    g.handle(a,{t:"settings",settings:{mode:3}});
    g.handle(a,{t:"start"});
    f.advance(150000);
    expect(studio(a).stage).toBe("results");
    g.handle(b,{t:"rematch",again:true});
    expect(g.phaseKind).toBe("playing");
    expect(studio(a).stage).toBe("results");
    g.handle(a,{t:"rematch",again:true});
    expect(studio(a).stage).toBe("paint");
  });
  it("単発は投票でも直接選択でも種目別の時間を使う",()=>{
    const {g,room,ids}=group(2);
    const select=(mode:number)=>g.handle(ids[0],{t:"settings",settings:{mode}});
    select(MODE.oneStroke);
    expect(room().settings.drawSec).toBe(15);
    for(const id of ids)g.handle(id,{t:"ballot",mode:MODE.orders});
    expect(room().settings.drawSec).toBe(60);
    g.handle(ids[0],{t:"settings",settings:{drawSec:75}});
    select(MODE.telepathy);
    expect(room().settings.drawSec).toBe(45);
    select(MODE.orders);
    expect(room().settings.drawSec).toBe(75);
  });
  it("部屋主だけが結果から全員の投票を開ける",()=>{
    const {g,room,f,ids:[a,b]}=group(2);
    g.handle(a,{t:"settings",settings:{mode:MODE.telepathy}});
    g.handle(a,{t:"start"});
    f.advance(60000);
    g.handle(b,{t:"rematch",ballot:true});
    expect(f.last(a,"openBallot")).toBeUndefined();
    g.handle(a,{t:"rematch",ballot:true});
    expect(room().phase.kind).toBe("lobby");
    for(const id of [a,b])expect(f.last(id,"openBallot")).toBeDefined();
  });
  it("次の種目は一人一票で変更可能。全員が投票したら最多票に決め、開始は部屋主に任せる",()=>{
    const {g,room,ids:[a,b,c]}=group(3);
    const vote=(id:string,mode:number)=>g.handle(id,{t:"ballot",mode});
    vote(a,13);vote(a,12);
    expect(room(b).party?.ballot).toEqual({count:1});
    vote(b,11);vote(c,12);
    expect(room().party?.ballot?.finalists).toEqual([12]);
    expect(room().settings.mode).toBe(12);
    expect(room().phase.kind).toBe("lobby");
    vote(b,0);
    expect(room(b).party?.ballot?.mine).toBe(11);
    g.handle(a,{t:"start"});
    expect(room().party?.ballot?.count).toBe(0);
  });
  it("2人で遊べない種目は除外し、同票は共通の抽選結果を返す",()=>{
    const {g,room,ids:[a,b]}=group(2);
    for(const mode of [11,1,-1,99])g.handle(a,{t:"ballot",mode});
    expect(room().party?.ballot?.count).toBe(0);
    g.handle(a,{t:"ballot",mode:0});
    g.handle(b,{t:"ballot",mode:6});
    expect(room().party?.ballot?.finalists).toEqual([0,6]);
    expect([0,6]).toContain(room().settings.mode);
    expect(room(b).settings.mode).toBe(room().settings.mode);
    g.handle(a,{t:"tour",modes:[3,4]});
    g.handle(b,{t:"ballot",mode:6});
    expect(room().party?.ballot?.count).toBe(0);
  });
  it("うろ覚えのお手本は18枚ずつ一巡し、境目でも連続しない",()=>{
    const {g,f,ids:[a],studio}=group(2);
    g.handle(a,{t:"settings",settings:{mode:13}});
    g.handle(a,{t:"start"});
    const samples:number[]=[];
    for(let i=0;i<36;i++){
      samples.push(studio().festival!.sample!);
      f.advance(500000);
      g.handle(a,{t:"rematch",again:true});
    }
    for(const start of [0,18]){
      expect(samples.slice(start,start+18).sort((a,b)=>a-b)).toEqual(Array.from({length:18},(_,i)=>i));
    }
    expect(samples[17]).not.toBe(samples[18]);
  });
  it("しりとり再戦で先頭を交代し、全員の表示と作者が一致する",()=>{
    const {g,f,ids,room,studio}=group(3);
    g.handle(ids[0],{t:"settings",settings:{mode:12}});
    g.handle(ids[0],{t:"start"});
    for(const first of [...ids,ids[0]]){
      expect(room().phase).toMatchObject({drawerId:first,round:0});
      expect(ids.filter(id=>studio(id).festival?.active)).toEqual([first]);
      f.advance(500000);
      expect(studio(first).works[0].authors).toEqual([first]);
      g.handle(ids[0],{t:"rematch",again:true});
    }
  });
  it("未同意の最後の人が切断したら残った人の同意で次へ進む",()=>{
    const {g,f,ids:[a,b,c]}=group(3);
    g.handle(a,{t:"start"});
    f.advance(ROUND_MS(FAST_RULES)-FAST_RULES.roundEndMs);
    for(const id of [a,b])g.handle(id,{t:"skipAnswer",round:0});
    g.leave(c);
    expect(g.step).toBe("memorize");
  });
  it("準備のリセットと同意スキップ、作者・観戦・重複投票を除く",()=>{
    const {g,f,ids:[a,b,c],room}=group(3);
    g.handle(b,{t:"ready",value:true});
    expect(room().party?.ready).toEqual([b]);
    g.handle(a,{t:"start"});
    const w=g.join("観戦") as string;
    f.advance(ROUND_MS(FAST_RULES)-FAST_RULES.roundEndMs);
    for(const id of [w,a,b,b])g.handle(id,{t:"like",round:0,medal:2});
    for(const id of [w,a,b,b])g.handle(id,{t:"skipAnswer",round:0});
    expect(g.step).toBe("roundEnd");
    expect(room().party?.skips).toEqual([a,b]);
    g.handle(c,{t:"skipAnswer",round:0});
    expect(g.step).toBe("memorize");
    f.advance(ROUND_MS(FAST_RULES)*2);
    expect(room().party?.medals[a]).toEqual([0,0,1,0,0]);
  });
  it("一筆は一本だけ、伝言は直前の内容だけ。最終結果から同じ部屋に戻る",()=>{
    const {g,f,ids,studio,room}=group(4);
    const [a,b]=ids;
    g.handle(b,{t:"tour",modes:[5,6]});
    expect(room().tour).toBeUndefined();
    g.handle(a,{t:"tour",modes:[5,6]});
    g.handle(a,{t:"start"});
    const stroke={color:"#223344",points:[20,20,30,40],width:5,erase:false};
    g.handle(a,{t:"sketch",turn:0,lines:[stroke,stroke],done:true});
    g.resendState(a);
    expect(studio().works[0].layers[0]).toEqual([]);
    for(const id of ids)g.handle(id,{t:"sketch",turn:0,lines:[stroke],done:true});
    expect(studio().stage).toBe("show");
    f.advance(28000);
    for(const id of ids)g.handle(id,{t:"vote",index:(studio(id).own!+1)%4});
    expect(room().tour?.totals[a]).toBe(1);
    g.handle(a,{t:"rematch"});
    expect(room().tour?.index).toBe(1);
    const watcher=g.join("観戦") as string;
    expect(studio(watcher).works).toEqual([]);
    for(const id of ids)g.handle(id,{t:"sketch",turn:0,lines:[stroke],done:true});
    expect(studio().stage).toBe("guess");
    for(const id of ids)g.handle(id,{t:"caption",turn:1,text:"伝言"+id});
    expect(studio(a).prompt).toBe("伝言"+b);
    expect(studio().works[0].layers).toEqual([[]]);
    f.advance(40000+20000+28000);
    expect(studio().stage).toBe("results");
    g.handle(a,{t:"rematch"});
    expect(g.phaseKind).toBe("lobby");
    expect(room().tour).toBeUndefined();
    expect(room().settings.mode).toBe(0);
  });
  it("協力の答えは記憶中に見えず、同じ星の重複は無効。全3面を交互に発見",()=>{
    const {g,f,ids:[a,b],studio}=group(2);
    g.handle(a,{t:"settings",settings:{mode:7,memorizeSec:10,revealSec:15}});
    g.handle(a,{t:"start"});
    for(let turn=0;turn<3;turn++){
      expect(studio().works[0].layers[0]).toEqual([]);
      f.advance(10000);
      const stars=studio().works[0].layers[0];
      expect(stars).toHaveLength(3+turn);
      for(const star of stars){
        const [x,y]=star.points;
        for(const id of [a,b])g.handle(id,{t:"hunt",turn,x,y});
        f.advance(300);
      }
      expect(studio(b).hunt).toMatchObject({lives:5,cleared:turn+1});
      f.advance(7000);
    }
    expect(studio().stage).toBe("results");
  });
});
