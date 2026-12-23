import { initial, type Avatar } from "../../../shared/src/avatar";
// 1人モード: 人間1人と CPU で1部屋を作る。中継サーバーを使わず、クライアントの手元で Game を動かす。
// 通信の代わりに、Game が送るメッセージを人間(onHuman)に渡す。CPU の動きは Game の中(cpu.ts)で決まる。
import type { ClientMsg, ServerMsg } from "../../../shared/src/protocol";
import type { ArtEntry } from "../../../shared/src/art";
import { Game, DEFAULT_RULES, type GameIO, type Rules } from "./game";
import type { Temper } from "./cpu";
import type { Rng } from "./rng";

export interface SoloOptions {
  humanName: string;
  usedArt?: Set<string>;
  narrow?: (pool: readonly ArtEntry[]) => readonly ArtEntry[];
  avatar?: Avatar;
  onHuman: (msg: ServerMsg) => void;
  now: () => number;
  setTimer: (ms: number, fn: () => void) => () => void;
  rng: Rng;
  newId: () => string;
  rules?: Rules;
  /** 相手にするCPUの数(1〜3) */
  rivals?: number;
}

/** 相手になるCPU。人数を増やすと、上から順に加わる */
export const RIVALS: { name: string; about: string; temper: Temper; avatar: Partial<Avatar> }[] = [
  { name: "CPU", about: "描くのも探すのもほどほど", temper: { draw: 0, find: 1 }, avatar: { body: "dog", hat: "detective", coat: "sherlock" } },
  { name: "ガハク", about: "大胆に描くけれど、見落としがち", temper: { draw: 1, find: 0.7 }, avatar: { body: "bear", hat: "beret", coat: "apron", hand: "brush" } },
  { name: "ハカセ", about: "こっそり描いて、よく見破る", temper: { draw: -1, find: 1.2 }, avatar: { body: "bunny", face: "round", hand: "lens" } },
];

export interface SoloGame {
  humanId: string;
  send(msg: ClientMsg): void;
  /** CPUの人数を変える。待合室にいるときだけ効く */
  setRivals(count: number): void;
  stop(): void;
}

export function startSolo(o: SoloOptions): SoloGame {
  const timers: (() => void)[] = [];
  let humanId = "";
  let stopped = false;
  const later = (ms: number, fn: () => void) => {
    timers.push(o.setTimer(ms, () => !stopped && fn()));
  };
  const io: GameIO = {
    // 受け手の処理の中でさらに送ることがあるので、配るのは次の番にする(順序は保つ)
    // 通信を通したときと同じく、受け手には写しを渡す(受け手が書き換えても Game の状態に響かないように)
    send: (pid, msg) => {
      const copy = structuredClone(msg);
      later(0, () => pid === humanId && o.onHuman(copy));
    },
    now: o.now,
    setTimer: (ms, fn) => {
      const cancel = o.setTimer(ms, () => !stopped && fn());
      timers.push(cancel);
      return cancel;
    },
    rng: o.rng,
    newId: o.newId,
  };
  const game = new Game("SOLO", io, { ...(o.rules ?? DEFAULT_RULES), quick: 1 }, undefined, o.usedArt, o.narrow);
  humanId = game.join(o.humanName, undefined, false, o.avatar) as string;
  const rivals: string[] = [];
  const setRivals = (count: number) => {
    if (!game.inLobby) return;
    const want = Math.max(1, Math.min(RIVALS.length, count));
    while (rivals.length > want) game.leave(rivals.pop()!, true);
    while (rivals.length < want) {
      const { name, avatar, temper } = RIVALS[rivals.length];
      // 自分と同じキャラにならないようにする
      const body = avatar.body === o.avatar?.body ? "cat" : avatar.body!;
      rivals.push(game.join(name, undefined, true, { ...initial, ...avatar, body }, temper) as string);
    }
  };
  setRivals(o.rivals ?? 1);
  game.resendState(humanId);
  return {
    humanId,
    send: (msg) => game.handle(humanId, msg),
    setRivals,
    stop: () => {
      stopped = true;
      timers.forEach((c) => c());
    },
  };
}
