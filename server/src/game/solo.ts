import { initial, type Avatar } from "../../../shared/src/avatar";
// 1人モード: 人間1人と CPU で1部屋を作る。中継サーバーを使わず、クライアントの手元で Game を動かす。
// 通信の代わりに、Game が送るメッセージを人間(onHuman)に渡す。CPU の動きは Game の中(cpu.ts)で決まる。
import type { ClientMsg, ServerMsg } from "../../../shared/src/protocol";
import type { ArtEntry } from "../../../shared/src/art";
import { Game, DEFAULT_RULES, type GameIO, type Rules } from "./game";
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
}

export const CPU_NAME = "CPU";

export interface SoloGame {
  humanId: string;
  send(msg: ClientMsg): void;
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
  game.join(CPU_NAME, undefined, true, { ...initial, body: o.avatar?.body === "dog" ? "cat" : "dog", hat: "detective", coat: "sherlock" });
  game.resendState(humanId);
  return {
    humanId,
    send: (msg) => game.handle(humanId, msg),
    stop: () => {
      stopped = true;
      timers.forEach((c) => c());
    },
  };
}
