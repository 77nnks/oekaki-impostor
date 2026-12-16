// 1部屋分の進行(待合室 → 対戦中 → 結果)。
// 通信には触らず GameIO 経由で送るので、テストでは時間と乱数を差し替えて動かせる。
// いまは土台だけ: 「対戦中」は決まった時間が過ぎると結果に進む。加筆・公開・指摘はこれから作る。
import type { ClientMsg, FinaleResult, Phase, PlayerInfo, ServerMsg } from "../../../shared/src/protocol";
import type { Rng } from "./rng";

export interface GameIO {
  send(playerId: string, msg: ServerMsg): void;
  now(): number;
  setTimer(ms: number, fn: () => void): () => void; // 戻り値で取り消し
  rng: Rng;
  newId(): string;
}

/** 時間などの数字(試作で調整する仮の値) */
export interface Rules {
  playMs: number;
}

export const DEFAULT_RULES: Rules = {
  playMs: 5_000,
};

export const MAX_PLAYERS = 4;
export const MIN_PLAYERS = 2;

interface Player {
  id: string;
  name: string;
  connected: boolean;
  score: number;
}

export class Game {
  private players: Player[] = [];
  private phase: Phase = { kind: "lobby" };
  private cancelTimer: (() => void) | null = null;
  private finale: FinaleResult | null = null;

  constructor(
    readonly code: string,
    private io: GameIO,
    private rules: Rules = DEFAULT_RULES,
    private minPlayers = MIN_PLAYERS,
  ) {}

  // --- 参加と退出 ---

  /** 参加する。戻り値はプレイヤーID、または断る理由 */
  join(name: string, playerId?: string): string | { error: string } {
    const known = playerId ? this.players.find((p) => p.id === playerId) : undefined;
    if (known) {
      known.connected = true;
      this.broadcastRoom();
      return known.id;
    }
    if (this.phase.kind !== "lobby") return { error: "この部屋はもう始まっています" };
    if (this.players.length >= MAX_PLAYERS) return { error: `この部屋は満員です(${MAX_PLAYERS}人まで)` };
    const clean = name.trim().slice(0, 12) || "えかき";
    const p: Player = { id: this.io.newId(), name: clean, connected: true, score: 0 };
    this.players.push(p);
    this.broadcastRoom();
    return p.id;
  }

  leave(playerId: string) {
    const p = this.players.find((x) => x.id === playerId);
    if (!p) return;
    if (this.phase.kind === "lobby") this.players = this.players.filter((x) => x !== p);
    else p.connected = false;
    this.broadcastRoom();
  }

  /** 再接続した人に、今の状態を送り直す */
  resendState(playerId: string) {
    const p = this.players.find((x) => x.id === playerId);
    if (!p) return;
    this.io.send(p.id, { t: "welcome", playerId: p.id, roomCode: this.code });
    this.io.send(p.id, this.roomMsg());
    if (this.finale) this.io.send(p.id, { t: "finale", result: this.finale });
  }

  handle(playerId: string, msg: ClientMsg) {
    const p = this.players.find((x) => x.id === playerId);
    if (!p) return;
    switch (msg.t) {
      case "start":
        if (this.phase.kind === "lobby" && this.host()?.id === p.id && this.players.length >= this.minPlayers) this.start();
        return;
      case "rematch":
        if (this.phase.kind === "finale" && this.host()?.id === p.id) this.backToLobby();
        return;
    }
  }

  // --- 進行 ---

  private host(): Player | undefined {
    return this.players.find((p) => p.connected) ?? this.players[0];
  }

  private start() {
    this.finale = null;
    for (const p of this.players) p.score = 0;
    this.phase = { kind: "playing", endsAt: this.io.now() + this.rules.playMs };
    this.broadcastRoom();
    this.schedule(this.rules.playMs, () => this.finish());
  }

  private finish() {
    this.phase = { kind: "finale" };
    const scores = [...this.players]
      .sort((a, b) => b.score - a.score)
      .map((p) => ({ playerId: p.id, name: p.name, score: p.score }));
    this.finale = { scores };
    this.broadcastRoom();
    for (const p of this.players) this.io.send(p.id, { t: "finale", result: this.finale });
  }

  private backToLobby() {
    this.cancelTimer?.();
    this.phase = { kind: "lobby" };
    this.finale = null;
    this.players = this.players.filter((p) => p.connected);
    this.broadcastRoom();
  }

  private schedule(ms: number, fn: () => void) {
    this.cancelTimer?.();
    this.cancelTimer = this.io.setTimer(ms, () => {
      this.cancelTimer = null;
      fn();
    });
  }

  // --- 送信 ---

  private roomMsg(): ServerMsg {
    const host = this.host();
    const players: PlayerInfo[] = this.players.map((p) => ({
      id: p.id,
      name: p.name,
      connected: p.connected,
      isHost: p === host,
      score: p.score,
    }));
    return { t: "room", players, phase: this.phase, serverTime: this.io.now() };
  }

  private broadcastRoom() {
    const msg = this.roomMsg();
    for (const p of this.players) this.io.send(p.id, msg);
  }

  /** テスト用 */
  get phaseKind(): Phase["kind"] {
    return this.phase.kind;
  }
}
