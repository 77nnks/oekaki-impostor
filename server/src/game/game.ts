import { recommendedTimes } from "../../../shared/src/modes";
import { Festival, FestivalDecks } from "./festival";
import { Telephone,Hunt } from "./party";
import { Workshop } from "./studio";
import { cleanAvatar, type Avatar } from "../../../shared/src/avatar";
// 1部屋分の進行。通信には触らず GameIO 経由で送るので、テストでは時間と乱数を差し替えて動かせる。
//
// 流れ: 待合室 → ラウンドを人数分(全員が1回ずつ描く人になる) → 結果
// 1ラウンド: 覚える → [加筆 → 公開 → 判定] × cycles → 答え合わせ
// 加筆の場所(升目)と線は、公開まで見つける人に送らない。
import type { ArtworkPin, NightStats, ClientMsg, FinaleResult, JudgeResult, Phase, PlayerInfo, RoundAnswer, RoundInfo, ServerMsg, Stroke } from "../../../shared/src/protocol";
import { ballotModes, MEDALS, REVIEW_MS, type Tap, cycleBrushes, DEFAULT_SETTINGS, SETTING_CHOICES, STAMPS, STAMP_INTERVAL_MS, type GameSettings } from "../../../shared/src/protocol";
import { HIT_CELLS, ART_WIDTH, ART_HEIGHT, findArt, pickArt, stagePool, type ArtEntry } from "../../../shared/src/art";
import { awardsFor, emptyStats } from "./awards";
import { cpuFind, cpuStrokes, type Temper } from "./cpu";
import { background, Ink, regions, type Region } from "./scoring";
import { countByCycle, hitCycle, newGrid, validStroke, type Grid } from "./paint";
import type { Rng } from "./rng";
import { MODE } from "../../../shared/src/modes";
import { isFestivalMode, isWorkshopMode, modeSeconds, needsArtPerPlayer, needsThree, TOUR_MODES, tourDrawMs } from "./modes";

export interface GameIO {
  send(playerId: string, msg: ServerMsg): void;
  now(): number;
  setTimer(ms: number, fn: () => void): () => void; // 戻り値で取り消し
  rng: Rng;
  newId(): string;
  /** 待合室の部屋主と設定が変わったとき(部屋が片付いても戻せるように保存する) */
  saveLobby?(memo: LobbyMemo): void;
}

/** 時間と得点の数字(試作で調整する仮の値) */
export interface Rules {
  memorizeMs: number; // 元の絵を覚える時間
  drawMs: number; // 1回の加筆の時間
  tapLimit: number;
  reviewMs: number;
  revealMs: number; // 最終確認込みの公開時間
  judgeMs: number; // 判定を見せる時間
  roundEndMs: number; // 答え合わせを見せる時間
  cycles: number; // 1ラウンドの加筆の回数
  cellsPerPoint: number; // 何升塗ると1点か
  findPoints: number; // 見破ったときの点
  missPenalty: number; // 外したときに引く点
  hitRadiusCells: number; // 指摘がこの升数以内なら当たり
  maxStrokesPerCycle: number;
  quick: number;
  cpuLevel: number; // CPUの強さ(0〜2)
}

export const DEFAULT_RULES: Rules = {
  memorizeMs: DEFAULT_SETTINGS.memorizeSec * 1000,
  drawMs: DEFAULT_SETTINGS.drawSec * 1000,
  tapLimit: DEFAULT_SETTINGS.tapLimit,
  reviewMs: REVIEW_MS,
  revealMs: DEFAULT_SETTINGS.revealSec * 1000 + REVIEW_MS,
  judgeMs: 4_000,
  roundEndMs: 10_000,
  cycles: DEFAULT_SETTINGS.cycles,
  cellsPerPoint: 40,
  findPoints: 30,
  missPenalty: 15,
  hitRadiusCells: HIT_CELLS,
  maxStrokesPerCycle: 200,
  quick: DEFAULT_SETTINGS.quick,
  cpuLevel: DEFAULT_SETTINGS.cpuLevel,
};

/** 開発・自動テスト用の速い進行(得点の数え方は同じ) */
export const FAST_RULES: Rules = {
  ...DEFAULT_RULES,
  memorizeMs: 1_500,
  drawMs: 3_000,
  reviewMs: 0,
  revealMs: 2_000,
  judgeMs: 1_000,
  roundEndMs: 2_000,
  cycles: 2,
};

/** 一緒に探すCPUが増えたときに、1人あたりの見破る割合を下げる強さ(0なら下げない、1なら合計が1人分) */
const SHARE = 0.75;

export const MAX_PLAYERS = 4;
/** 観戦できる人数 */
export const MAX_WATCHERS = 4;
export const MIN_PLAYERS = 2;
/** 待合室で通信が切れた人の席を残しておく時間。招待リンクを送りに別のアプリへ移った人が戻れるように */
export const AWAY_MS = 180_000;

/** 対戦中に通信が切れた人を、待たずに進めるまでの時間 */
export const GONE_MS = 10_000;

/** 部屋が一度片付いても待合室を元に戻せるように、覚えておく内容 */
export interface LobbyMemo {
  hostId: string;
  settings: GameSettings;
}

interface Player extends ReturnType<typeof emptyStats> {
  id: string;
  name: string;
  connected: boolean;
  /** 自分で部屋を出た人(通信が切れただけの人と分ける) */
  left?: boolean;
  /** 対戦中に切れたまま GONE_MS たった人。この人の番や回答は待たない */
  gone?: boolean;
  cpu: boolean;
  temper?: Temper;
  avatar: Avatar;
}

/** 進行中のラウンドの、サーバーだけが持つ情報 */
interface RoundState {
  info: RoundInfo;
  grid: Grid;
  /** この回の加筆を始める前の升目(取り消しで描き直すため) */
  gridAtCycleStart: Grid;
  cleared?: Stroke[];
  strokes: Stroke[];
  strokeCycles: number[]; // strokes と同じ並びで、何回目の加筆か
  cycleStrokeStart: number;
  cyclePoints: number[];
  mission?: string;
  ink: Ink;
  estimate: ReturnType<typeof regions>;
  ids: Int32Array;
  parts: Map<number, Region>;
  found: Set<number>; // 発見済みのまとまり
  lost: number[];
  taps: Map<string, Tap[]>; // 今回の公開での指摘
  judges: JudgeResult[];
  scoresAtStart: Map<string, number>; // ラウンド開始時の点(答え合わせの増減に使う)
}

export class Game {
  private players: Player[] = [];
  private phase: Phase = { kind: "lobby" };
  private cancelTimer: (() => void) | null = null;
  private finale: FinaleResult | null = null;
  private round: RoundState | null = null;
  private lastJudge: JudgeResult | null = null;
  /** スタンプを最後に送った時刻(連打よけ) */
  private lastStamp = new Map<string, number>();
  private lastAnswer: RoundAnswer | null = null;
  private festivalDecks=new FestivalDecks();
  private lastChainStarter = "";
  private order: string[] = []; // 描く人の順番
  /** 観戦中の人(始まった部屋に入った人。待合室に戻ると空きがあれば参加者になる) */
  private watchers: { id: string; name: string; connected: boolean; avatar: Avatar }[] = [];
  private extras = { chainLength:4, lastBoost: 0, rotateTools: 0, secret: 0 };
  private workshop?: Workshop | Telephone | Hunt | Festival;
  private mode = 0;
  private boards = new Map<string, RoundState>();
  private course:number[]=[];
  private leg=0;
  private totals=new Map<string,number>();
  private saved?:{mode:number;rules:Rules};
  private spots=new Map<string,number>();
  private moved=new Map<string,number>();
  private customPrompt="";
  private pack=new Map<string,string>();
  private votesForNext=new Map<string,number>();
  private finalists?:number[];
  private resetBallot(){
    this.votesForNext.clear();
    this.finalists=undefined;
  }
  private lobbyReady = new Set<string>();
  /** 片付く前の部屋主。同じIDで戻ってきたら部屋主に戻す */
  private formerHost = "";
  private savedMemo = "";
  private away = new Map<string, () => void>();
  private skips = new Set<string>();
  private ready = new Set<string>();
  private guesses = new Map<string, string>();
  private deductions = new Map<string, number>();
  private voters = new Set<string>();
  private night = new Map<string,NightStats>();
  private medals = new Map<string,number[]>();
  private likes = new Map<string, number>();
  private world = 0;
  private difficulty = 0;
  private matchArt = new Set<string>();

  constructor(
    readonly code: string,
    private io: GameIO,
    private rules: Rules = DEFAULT_RULES,
    private minPlayers = MIN_PLAYERS,
    private usedArt = new Set<string>(),
    /** 出題する絵をさらに絞る(1人モードで通信がないとき、端末にある絵だけにする) */
    private narrow: (pool: readonly ArtEntry[]) => readonly ArtEntry[] = (pool) => pool,
  ) {
    // 通常対戦とその派生は部屋作成時の時間から始める（短縮進行にも対応）。
    const {drawSec,memorizeSec,revealSec}=this.settings();
    for(const mode of [MODE.classic,MODE.guessDrawer,MODE.together])this.times.set(mode,{drawSec,memorizeSec,revealSec});
  }

  get inLobby() {
    return this.phase.kind === "lobby";
  }

  // --- 参加と退出 ---

  /** 参加する。戻り値はプレイヤーID、または断る理由 */
  join(name: string, playerId?: string, cpu = false, outfit?: Avatar, temper?: Temper): string | { error: string } {
    const avatar = cleanAvatar(outfit);
    const known = playerId ? this.players.find((p) => p.id === playerId) : undefined;
    if (known) {
      if (!known.connected && this.phase.kind === "lobby") this.resetBallot(); // 人数が変わるので投票はやり直す
      known.connected = true;
      known.left = false;
      known.gone = false;
      this.away.get(known.id)?.();
      this.away.delete(known.id);
      if (outfit && this.phase.kind !== "playing") known.avatar = avatar;
      this.broadcastRoom();
      return known.id;
    }
    const watcher = playerId ? this.watchers.find((w) => w.id === playerId) : undefined;
    if (watcher) {
      watcher.connected = true;
      if (outfit && this.phase.kind !== "playing") watcher.avatar = avatar;
      if (this.phase.kind === "lobby") this.promoteWatchers();
      this.broadcastRoom();
      return watcher.id;
    }
    const clean = this.freeName(name.trim().slice(0, 12) || "えかき");
    if (this.phase.kind !== "lobby" && !cpu) {
      // 始まった部屋には観戦として入り、次の試合から参加する
      if (this.watchers.length >= MAX_WATCHERS) this.watchers = this.watchers.filter((w) => w.connected); // 切れたままの席を空ける
      if (this.watchers.length >= MAX_WATCHERS) return { error: "この部屋は観戦の人数もいっぱいです" };
      const w = { id: this.io.newId(), name: clean, avatar, connected: true };
      this.watchers.push(w);
      this.broadcastRoom();
      return w.id;
    }
    if (this.phase.kind !== "lobby") return { error: "この部屋はもう始まっています" };
    if (this.players.length >= MAX_PLAYERS) this.giveUpSeat();
    if (this.players.length >= MAX_PLAYERS) return { error: `この部屋は満員です(${MAX_PLAYERS}人まで)` };
    const wasHost = !cpu && !!playerId && playerId === this.formerHost;
    const p: Player = { id: wasHost ? playerId : this.io.newId(), name: clean, avatar, connected: true, cpu, temper, ...emptyStats() };
    this.resetBallot();
    if (wasHost) {
      this.formerHost = "";
      this.players.unshift(p);
    } else this.players.push(p);
    this.broadcastRoom();
    return p.id;
  }

  /** 同じ名前の人がいると投票や得点で見分けられないので、後から来た人に番号を付ける */
  private freeName(name: string): string {
    const used = new Set([...this.players, ...this.watchers].map((p) => p.name));
    let free = name;
    for (let n = 2; used.has(free); n++) free = Array.from(name).slice(0, 12 - String(n).length).join("") + n;
    return free;
  }

  /** 部屋から離れる。left は自分で出たとき。通信が切れただけなら、待合室でもしばらく席を残す */
  leave(playerId: string, left = false) {
    const w = this.watchers.find((x) => x.id === playerId);
    if (w) {
      // 回線が一時的に切れただけかもしれないので、観戦の席(待つ順番)は残しておく
      w.connected = false;
      this.broadcastRoom();
      return;
    }
    const p = this.players.find((x) => x.id === playerId);
    if (!p) return;
    p.connected = false;
    p.left = left;
    if (this.phase.kind === "lobby") {
      this.resetBallot();
      this.lobbyReady.delete(p.id);
      if (left) this.removeSeat(p.id);
      else this.keepSeat(p.id);
      this.promoteWatchers();
    } else {
      this.away.get(p.id)?.();
      this.away.set(p.id, this.io.setTimer(left ? 0 : GONE_MS, () => {
        this.away.delete(p.id);
        if (p.connected || this.phase.kind !== "playing") return;
        p.gone = true;
        this.passAbsent();
      }));
      if(this.round?.info.step==="roundEnd" && this.phase.kind==="playing" && this.allSkipped()){
        this.afterAnswer();
        return;
      }
    }
    this.broadcastRoom();
  }

  private isGone(id: string) {
    return !!this.players.find((p) => p.id === id)?.gone;
  }

  /** いなくなった人だけを待っている状態なら、次へ進める */
  private passAbsent() {
    if (this.phase.kind !== "playing" || !this.players.some((p) => p.gone) || !this.players.some((p) => p.connected && !p.cpu)) return;
    if (this.workshop) {
      if (this.workshopDone()) this.workshopStep(true);
      return;
    }
    const r = this.round;
    if (!r) return;
    const { step, drawerId } = r.info;
    if (r.info.simultaneous) {
      if (this.boardsDone()) this.present(0);
    } else if (step === "reveal") {
      if (this.rules.quick && this.findersDone(r)) this.judge();
    } else if (this.isGone(drawerId)) {
      if (step === "draw" && r.strokes.length > r.cycleStrokeStart) this.startReveal();
      else if (step === "draw" && r.strokes.length) this.roundEnd();
      else if ((step === "draw" || step === "memorize") && !r.strokes.length) this.afterAnswer(); // 何も描いていない番は飛ばす
    }
  }

  private workshopDone() {
    const w = this.workshop;
    if (!w || w instanceof Hunt || w.stage === "show" || w.stage === "results") return false;
    if (w instanceof Workshop && w.stage === "paint" && w.waitingForOrder) return false;
    const ids = w instanceof Festival ? w.waiting : this.players.map((p) => p.id);
    const done = w instanceof Workshop && w.stage === "vote" ? w.votes : w.ready;
    return ids.every((id) => done.has(id) || this.isGone(id));
  }

  private boardsDone() {
    return !!this.rules.quick && [...this.boards.keys()].every((id) => this.ready.has(id) || this.isGone(id));
  }

  private findersDone(r: RoundState) {
    return this.players.every((p) => p.id === r.info.drawerId || r.info.acted.includes(p.id) || p.gone);
  }

  /** 待合室で通信が切れた人の席を、しばらく残す */
  private keepSeat(id: string) {
    this.away.get(id)?.();
    this.away.set(id, this.io.setTimer(AWAY_MS, () => {
      this.away.delete(id);
      if (this.phase.kind !== "lobby" || this.players.find((p) => p.id === id)?.connected !== false) return;
      this.removeSeat(id);
      this.broadcastRoom();
    }));
  }

  private removeSeat(id: string) {
    this.away.get(id)?.();
    this.away.delete(id);
    this.pack.delete(id);
    this.spots.delete(id);
    this.moved.delete(id);
    this.lobbyReady.delete(id);
    this.players = this.players.filter((p) => p.id !== id);
  }

  /** 満員のときは、つながっていない人の席を先に空ける */
  private giveUpSeat() {
    const p = this.players.find((x) => !x.connected);
    if (p) this.removeSeat(p.id);
  }

  /** 覚えておいた待合室の設定と部屋主を元に戻す(部屋を作り直した直後に使う) */
  restore(memo: LobbyMemo) {
    this.formerHost = memo.hostId;
    this.applySettings(memo.settings);
  }

  /** 待合室で空きがあれば、観戦中の人を参加者にする(来た順) */
  private promoteWatchers() {
    // つながっている人だけを来た順に。切れている人は戻ってきたときに続きから待てるよう残す
    for (let w = this.watchers.find((x) => x.connected); w && this.hereCount() < MAX_PLAYERS; w = this.watchers.find((x) => x.connected)) {
      if (this.players.length >= MAX_PLAYERS) this.giveUpSeat();
      this.watchers = this.watchers.filter((x) => x !== w);
      this.players.push({ id: w.id, name: w.name, avatar: w.avatar, connected: true, cpu: false, ...emptyStats() });
    }
  }

  /** いまつながっている参加者の人数(CPUを含む) */
  private hereCount() {
    return this.players.filter((p) => p.connected).length;
  }

  /** 画面を持つ人(CPUを除く参加者と、観戦中の人)の ID */
  private audience(): string[] {
    return [...this.players.filter((p) => !p.cpu).map((p) => p.id), ...this.watchers.filter((w) => w.connected).map((w) => w.id)];
  }

  /** 再接続した人に、今の状態を送り直す */
  resendState(playerId: string) {
    const p = this.players.find((x) => x.id === playerId) ?? this.watchers.find((w) => w.id === playerId);
    if (!p) return;
    this.io.send(p.id, { t: "welcome", playerId: p.id, roomCode: this.code });
    this.io.send(p.id, this.roomMsg(p.id));
    const r = this.boardFor(p.id);
    if (r && this.phase.kind === "playing") {
      const isDrawer = r.info.drawerId === p.id;
      // 見つける人には、公開・判定の間だけ線を送る
      if (isDrawer || r.info.step === "reveal" || r.info.step === "judge") {
        this.io.send(p.id, this.strokesMsg(r));
      }
      if (r.info.step === "reveal" && !isDrawer && this.players.some(player => player.id === p.id)) {
        this.io.send(p.id, { t: "myTap", taps: r.taps.get(p.id) ?? [], acted: r.info.acted.includes(p.id) });
      }
      if (isDrawer && r.info.step === "draw") this.sendDrawn(r);
      if (r.info.step === "judge" && this.lastJudge) this.io.send(p.id, { t: "judge", result: this.lastJudge });
      if (r.info.step === "roundEnd" && this.lastAnswer) this.io.send(p.id, { t: "answer", answer: this.lastAnswer });
    }
    if (this.finale) this.io.send(p.id, { t: "finale", result: this.finale });
  }

  private boardFor(id: string) {
    return this.round?.info.simultaneous ? this.boards.get(id) : this.round;
  }

  handle(playerId: string, msg: ClientMsg) {
    const r = this.boardFor(playerId);
    if (r?.info.simultaneous && this.ready.has(playerId) && msg.t !== "stamp") return;
    if(msg.t==="chainPage" && this.workshop instanceof Telephone){
      if(this.audience().includes(playerId) && this.workshop.page(playerId,msg.page))
        this.io.send(playerId,this.roomMsg(playerId));
      return;
    }
    if (msg.t === "avatar") {
      if (this.phase.kind === "playing") return;
      const member = this.players.find((p) => p.id === playerId) ?? this.watchers.find((w) => w.id === playerId);
      if (!member) return;
      const avatar = cleanAvatar(msg.avatar);
      if (JSON.stringify(member.avatar) === JSON.stringify(avatar)) return;
      member.avatar = avatar;
      this.broadcastRoom();
      return;
    }
    if (msg.t === "stamp" && this.watchers.some((w) => w.id === playerId)) {
      this.stamp(playerId, msg.stamp,msg.pin); // 観戦中の人もスタンプは送れる
      return;
    }
    const p = this.players.find((x) => x.id === playerId);
    if (!p) return;
    const w=this.workshop;
    if (w) {
      if (!p.connected) return;
      if (msg.t==="rematch" && w.stage==="results" && this.host()?.id===p.id) return this.backToLobby(msg.again===true,msg.ballot===true);
      if (msg.t==="stamp") return this.stamp(p.id,msg.stamp,msg.pin);
      if(w instanceof Festival){
        const changed=msg.t==="sketch"?w.update(p.id,msg.turn,msg.lines,msg.done):msg.t==="festival" && w.act(p.id,msg);
        if(changed && this.workshopDone())return this.workshopStep(true);
        if(changed && ((msg.t==="festival" && !msg.pending) || (msg.t==="sketch" && msg.done)))this.io.send(p.id,this.roomMsg(p.id));
        return;
      }
      if(w instanceof Hunt){
        if(msg.t==="hunt" && w.tap(p.id,msg.turn,msg.x,msg.y,this.io.now())){
          if(w.complete || !w.lives) return this.workshopStep(true);
          this.broadcastRoom();
        }
        return;
      }
      if(w instanceof Telephone && msg.t==="caption" && w.caption(p.id,msg.turn,msg.text)){
        if(this.workshopDone())return this.workshopStep(true);
        this.io.send(p.id,this.roomMsg(p.id));
      }
      if(msg.t==="sketch" && this.mode===MODE.oneStroke && (!msg.done || !Array.isArray(msg.lines) || msg.lines.length!==1 || msg.lines[0]?.erase || msg.lines[0]?.fill)) return;
      if (msg.t==="sketch" && w.update(p.id,msg.turn,msg.lines,msg.done) && msg.done) {
        if (this.workshopDone()) return this.workshopStep(true);
        this.io.send(p.id,this.roomMsg(p.id));
      }
      if (msg.t==="vote" && w instanceof Workshop && w.vote(p.id,msg.index,msg.guess,msg.medal)) {
        if (this.workshopDone()) return this.workshopStep(true);
        this.io.send(p.id,this.roomMsg(p.id));
      }
      return;
    }
    switch (msg.t) {
      case "ballot": {
        const n=this.hereCount();
        if(this.phase.kind!=="lobby" || this.course.length || !p.connected || n<2 ||
          this.players.some(x=>x.cpu) || this.finalists || !ballotModes(n).includes(msg.mode))return;
        if(this.votesForNext.get(p.id)===msg.mode)return;
        this.votesForNext.set(p.id,msg.mode);
        if(this.votesForNext.size===n){
          const counts=new Map<number,number>();
          for(const mode of this.votesForNext.values())counts.set(mode,(counts.get(mode)??0)+1);
          const best=Math.max(...counts.values());
          this.finalists=[...counts.keys()].filter(mode=>counts.get(mode)===best);
          const winner=this.finalists.length===1?this.finalists[0]:this.finalists[Math.floor(this.io.rng()*this.finalists.length)];
          this.applySettings(this.forMode(winner));
          this.lobbyReady.clear();
        }
        this.broadcastRoom();
        return;
      }
      case "tour":
        if(this.phase.kind==="lobby" && p===this.host() && !this.players.some(x=>x.cpu) &&
            Array.isArray(msg.modes) && msg.modes.length<=8 && msg.modes.length!==1 &&
            msg.modes.every(m=>TOUR_MODES.includes(m))) {
          this.course=[...msg.modes];
          this.resetBallot();
          this.lobbyReady.clear();
          this.broadcastRoom();
        }
        return;
      case "move":
        if(this.phase.kind==="lobby" && p.connected && Number.isFinite(msg.x) &&
          this.io.now()-(this.moved.get(p.id)??-Infinity)>=300) {
          this.moved.set(p.id,this.io.now());
          this.spots.set(p.id,Math.min(89,Math.max(11,Math.round(msg.x))));
          this.broadcastRoom();
        }
        return;
      case "pack":
        if(this.phase.kind==="lobby" && p.connected && typeof msg.text==="string" && msg.text.length<=32){
          const text=msg.text.trim();
          if(text)this.pack.set(p.id,text);
          else this.pack.delete(p.id);
          this.broadcastRoom();
        }
        return;
      case "prompt":
        if(this.phase.kind==="lobby" && this.host()?.id===p.id && typeof msg.text==="string" && msg.text.length<=60) {
          this.customPrompt=msg.text.trim();
          this.lobbyReady.clear();
          this.broadcastRoom();
        }
        return;
      case "ready":
        if(this.phase.kind==="lobby" && p.connected && typeof msg.value==="boolean" && this.lobbyReady.has(p.id)!==msg.value) {
          if(msg.value) this.lobbyReady.add(p.id);
          else this.lobbyReady.delete(p.id);
          this.broadcastRoom();
        }
        return;
      case "start":
        if (this.phase.kind === "lobby" && this.host()?.id === p.id && this.hereCount() >= ((this.course.length?this.course:[this.mode]).some(needsThree) ? 3 : this.minPlayers)) this.start();
        return;
      case "settings":
        if (this.phase.kind !== "lobby" || this.host()?.id !== p.id || !msg.settings || typeof msg.settings !== "object") return;
        {
          const s = this.forMode(msg.settings.mode??this.mode);
          // 送られた項目だけを、選べる値の中にあるか確かめて使う
          for (const k of Object.keys(SETTING_CHOICES) as (keyof GameSettings)[]) {
            const v = (msg.settings as Record<string, unknown>)[k];
            if (v === undefined) continue;
            if (!SETTING_CHOICES[k].includes(v as number)) return;
            s[k] = v as number;
          }
          if (!stagePool(s.world, s.difficulty).length && (s.world || s.difficulty)) return;
          if (s.mode && this.players.some(x => x.cpu)) return;
          this.resetBallot();
          this.lobbyReady.clear();
          this.course=[];
          this.applySettings(s);
          this.broadcastRoom();
        }
        return;
      case "rematch":
        if (this.phase.kind === "finale" && this.host()?.id === p.id) this.backToLobby(msg.again===true,msg.ballot===true);
        return;
      case "stroke":
        if (r && r.info.step === "draw" && r.info.drawerId === p.id) this.addStroke(r, msg.stroke);
        return;
      case "finishDraw":
        if (this.rules.quick && r && r.info.step === "draw" && p.id === r.info.drawerId &&
            msg.round === r.info.round && msg.cycle === r.info.cycle) {
          if (!r.info.simultaneous) return this.startReveal();
          this.ready.add(p.id);
          if (this.boardsDone()) this.present(0);
          else this.io.send(p.id, this.roomMsg(p.id));
        }
        return;
      case "guess":
        if (this.mode === MODE.guessDrawer && r?.info.step === "reveal" && r.info.round === msg.round &&
            p.connected && p.id !== r.info.drawerId && msg.suspect !== p.id &&
            this.players.some(x => x.id === msg.suspect)) {
          this.guesses.set(p.id, msg.suspect);
          this.io.send(p.id, this.roomMsg(p.id));
        }
        return;
      case "like":
        if (r?.info.step === "roundEnd" && r.info.round === msg.round && p.connected &&
            !this.players.some(x => x.cpu) && p.id !== r.info.drawerId && !this.voters.has(p.id)) {
          const medal=msg.medal??0;
          if(!Number.isInteger(medal) || !MEDALS[medal]) return;
          const counts=this.medals.get(r.info.drawerId)??MEDALS.map(()=>0);
          counts[medal]++;
          this.medals.set(r.info.drawerId,counts);
          this.voters.add(p.id);
          this.likes.set(r.info.drawerId, this.voters.size);
          this.io.send(p.id, this.roomMsg(p.id));
        }
        return;
      case "skipAnswer":
        if (r && r.info.step === "roundEnd" && msg.round === r.info.round && p.connected && !this.skips.has(p.id)) {
          this.skips.add(p.id);
          if(this.allSkipped()) this.afterAnswer();
          else this.broadcastRoom();
        }
        return;
      case "clear":
        if (r && r.info.step === "draw" && r.info.drawerId === p.id && r.strokes.length > r.cycleStrokeStart) {
          r.cleared = r.strokes.splice(r.cycleStrokeStart);
          r.strokeCycles.length = r.cycleStrokeStart;
          r.grid = r.gridAtCycleStart.slice();
          this.recount(r);
          this.sendDrawn(r);
        }
        return;
      case "undo":
        if (r && r.info.step === "draw" && r.info.drawerId === p.id) this.undo(r);
        return;
      case "marks":
      case "tap":
      case "pass":
        if (!r || r.info.step !== "reveal" || r.info.drawerId === p.id || r.info.acted.includes(p.id)) return;
        if (msg.t === "marks" && (msg.round !== r.info.round || msg.cycle !== r.info.cycle || typeof msg.done !== "boolean")) return;
        const taps = msg.t === "marks" ? msg.taps : msg.t === "pass" ? [] : [msg];
        if (!Array.isArray(taps) || taps.length > this.rules.tapLimit || taps.some(t => !t ||
          !Number.isFinite(t.x) || !Number.isFinite(t.y) || t.x < 0 || t.y < 0 || t.x > ART_WIDTH || t.y > ART_HEIGHT)) return;
        r.taps.set(p.id, taps.map(({ x, y }) => ({ x: Math.round(x), y: Math.round(y) })));
        if (msg.t === "marks" && !msg.done) return;
        this.markActed(r, p.id);
        if (this.rules.quick && this.findersDone(r)) this.judge();
        return;
      case "stamp":
        this.stamp(p.id, msg.stamp,msg.pin);
        return;
    }
  }

  /** スタンプ: 公開・判定・答え合わせの間だけ。連打は間隔をあけさせる */
  private stamp(from: string, stamp: number, target?:ArtworkPin) {
    const r = this.round;
    if (!r && !this.workshop && this.phase.kind!=="lobby") return;
    if (!Number.isInteger(stamp) || stamp < 0 || stamp >= STAMPS.length) return;
    const now = this.io.now();
    if (now - (this.lastStamp.get(from) ?? -Infinity) < STAMP_INTERVAL_MS) return;
    let pin:ArtworkPin|undefined;
    if(target!==undefined){
      const phase=this.phase,w=this.workshop;
      if(!target || ![0,1,8].includes(stamp) || phase.kind!=="playing" || phase.step!=="roundEnd" ||
        phase.round!==target.round || (w && (w.stage!=="results" || w instanceof Hunt)))return;
      const {piece,x,y,round}=target;
      const view=w?.view(from);
      if(!Number.isInteger(piece) || piece<0 || piece>=(view?.works.length??1) || target.page!==view?.page ||
        !Number.isFinite(x) || !Number.isFinite(y) || x<0 || x>1 || y<0 || y>1)return;
      pin={piece,x,y,round,page:view?.page};
    }
    this.lastStamp.set(from, now);
    for (const id of this.audience()){
      if(pin && this.workshop instanceof Telephone && this.workshop.view(id).page!==pin.page)continue;
      this.io.send(id, { t: "stamp", from, stamp,...(pin?{pin}:{}) });
    }
  }

  // --- 進行 ---

  private host(): Player | undefined {
    return this.players.find((p) => p.connected && !p.cpu) ?? this.players[0];
  }

  private tally() {
    const w=this.workshop;
    const scores=this.players.map((p,i)=>w instanceof Festival?w.scores[i]:w instanceof Workshop?w.score(w.ids.indexOf(p.id)):p.score);
    const contest=!w || (w instanceof Festival && w.mode!==MODE.chain) || (w instanceof Workshop && !w.relay && !w.combined);
    const best=Math.max(...scores);
    // 種目終了時のみ集計。再接続や結果の再送、ページ送りでは増やさない。
    for(const [i,p] of this.players.entries()){
      const stats=this.night.get(p.id)??{games:0,wins:0,hits:0,escapes:0,prizes:0};
      stats.games++;
      if(contest && scores[i]===best && (!w || best>0))stats.wins++;
      if(!w){
        stats.hits+=p.hits;
        if(p.cells>0 && !p.caught)stats.escapes++;
        stats.prizes+=this.likes.get(p.id)??0;
      }else if(w instanceof Workshop && !w.relay){
        stats.prizes+=[...w.votes.values()].filter(v=>w.ids[v]===p.id).length;
      }
      this.night.set(p.id,stats);
    }
    if(!this.course.length)return;
    for(const [i,p] of this.players.entries()){
      let points:number;
      if(w instanceof Festival) points=w.scores[i];
      else if(w instanceof Hunt) points=w.cleared;
      else if(w instanceof Telephone || w?.relay || w?.combined) points=w.completed?3:0;
      else if(w?.duo) points=scores[i]*3;
      else {
        // 同点は同順位。誰も票を得なかった作品には加点しない。
        const lower=scores.filter(s=>s<scores[i]).length;
        points=w && !scores[i]?0:1+Math.round(2*lower/(scores.length-1));
      }
      this.totals.set(p.id,(this.totals.get(p.id)??0)+points);
    }
  }

  private start() {
    if (this.phase.kind === "lobby") {
      // 通信が切れたままの人は外して始める(戻ってきたら観戦になる)
      for (const p of this.players.filter((x) => !x.connected)) this.removeSeat(p.id);
      this.formerHost = "";
    }
    if(this.course.length){
      if(this.course.some(needsArtPerPlayer) && stagePool(this.world,this.difficulty).length<this.players.length)return;
      this.saved??={mode:this.mode,rules:this.rules};
      this.mode=this.course[this.leg];
      this.rules={...this.rules,cycles:1,quick:1,memorizeMs:10000,drawMs:tourDrawMs(this.mode),revealMs:25000+this.rules.reviewMs};
    }
    this.resetBallot();
    this.lobbyReady.clear();
    for(const id of this.night.keys())if(!this.players.some(p=>p.id===id))this.night.delete(id);
    if (needsArtPerPlayer(this.mode) && stagePool(this.world, this.difficulty).length < this.players.length) return;
    this.finale = null;
    this.lastJudge = null;
    this.matchArt.clear();
    for (const p of this.players) Object.assign(p, emptyStats());
    this.order = this.players.map((p) => p.id);
    if(this.mode===MODE.chain){
      // 入室順・部屋主は維持し、しりとりの先頭だけを交代する。
      const offset=(this.order.indexOf(this.lastChainStarter)+1)%this.order.length;
      this.order.push(...this.order.splice(0,offset));
      this.lastChainStarter=this.order[0];
    }
    this.likes.clear();
    this.medals.clear();
    this.deductions.clear();
    this.voters.clear();
    this.ready.clear();
    if (isWorkshopMode(this.mode)) {
      const pack=[...new Set(this.pack.values())];
      const prompt=(this.mode===MODE.oogiri || this.mode===MODE.oneStroke) && pack.length?pack[Math.floor(this.io.rng()*pack.length)]:this.customPrompt;
      if(isFestivalMode(this.mode))this.workshop=new Festival(this.mode,[...this.order],this.io.rng,this.mode===MODE.battle?this.pickStage().id:"",this.chainLength(),this.festivalDecks.draw(this.mode,this.io.rng));
      else if(this.mode===MODE.telephone) this.workshop=new Telephone([...this.order],this.io.rng,pack);
      else if(this.mode===MODE.hunt) this.workshop=new Hunt(()=>{
        const art=this.pickStage();
        this.matchArt.add(art.id);
        return art.id;
      },this.io.rng);
      else this.workshop=new Workshop(this.mode===MODE.relay,[...this.order],()=>{
        const art=this.pickStage();
        this.matchArt.add(art.id);
        return art.id;
      },this.io.rng,prompt,this.mode);
      return this.workshopStep(false);
    }
    if (this.mode === MODE.classic) return this.startRound(0);
    if (this.mode === MODE.guessDrawer) {
      for (let i = this.order.length - 1; i > 0; i--) {
        const j = Math.floor(this.io.rng() * (i + 1));
        [this.order[i], this.order[j]] = [this.order[j], this.order[i]];
      }
    }
    const endsAt = this.io.now() + this.rules.drawMs;
    this.order.forEach((id, i) => {
      const board = this.makeRound(i);
      this.assignMission(board);
      Object.assign(board.info, { step: "draw", simultaneous: true, endsAt });
      this.boards.set(id, board);
    });
    this.round = this.boards.get(this.order[0])!;
    this.setStep("draw", this.rules.drawMs, () => this.present(0));
    for (const board of this.boards.values()) this.sendDrawn(board);
  }

  private workshopStep(advance:boolean) {
    const w=this.workshop!;
    if(advance) w.advance();
    const ms=w instanceof Festival?w.duration(this.rules.drawMs,this.rules.revealMs):w.stage==="study"?this.rules.memorizeMs:w.stage==="search"?this.rules.revealMs:w.stage==="guess"?20000:w.stage==="paint"?this.rules.drawMs:w.stage==="show"?7000:w.stage==="vote"?20000:0;
    const orders=w instanceof Workshop && w.mode===MODE.orders && w.stage==="paint";
    const end=orders && w.orderCount>1 && this.phase.kind==="playing"?this.phase.endsAt:this.io.now()+ms;
    if(w.stage==="results") this.tally();
    this.phase={kind:"playing",round:w.turn,rounds:this.mode===MODE.chain?this.chainLength():this.order.length,step:w.stage==="paint"?"draw":"roundEnd",
      artId:"",palette:[],cycle:0,cycles:1,
      drawerId:this.mode===MODE.chain && w.stage==="paint"?this.order[w.turn%this.order.length]:"",acted:[],endsAt:end};
    this.broadcastRoom();
    // 発注時も同じ締切を維持し、遅延が累積しないよう絶対時刻で次の通知を予約する。
    const due=orders?end-ms*(4-w.orderCount)/4:end;
    if(ms) this.schedule(Math.max(0,due-this.io.now()),()=>this.workshopStep(true));
    else this.cancelTimer?.();
    this.io.setTimer(0, () => this.passAbsent());
  }

  private present(index: number) {
    this.round = this.boards.get(this.order[index])!;
    delete this.round.info.simultaneous;
    this.round.scoresAtStart = new Map(this.players.map(p => [p.id, p.score]));
    this.guesses.clear();
    this.voters.clear();
    this.lastJudge = null;
    this.lastAnswer = null;
    this.setStep("memorize", this.rules.memorizeMs, () => this.startReveal());
  }

  private pickStage() {
    return pickArt(this.io.rng, this.usedArt, this.matchArt, this.narrow(stagePool(this.world, this.difficulty)));
  }

  private makeRound(index: number, art = this.pickStage()): RoundState {
    const cycles = this.mode !== MODE.classic ? 1 : this.rules.cycles;
    this.matchArt.add(art.id);
    const grid = newGrid();
    return {
      info: {
        round: index,
        rounds: this.order.length,
        drawerId: this.order[index],
        artId: art.id,
        palette: art.palette,
        step: "memorize",
        cycle: 0,
        cycles,
        endsAt: this.io.now() + this.rules.memorizeMs,
        acted: [],
      },
      grid,
      gridAtCycleStart: grid.slice(),
      strokes: [],
      strokeCycles: [],
      cycleStrokeStart: 0,
      cyclePoints: new Array<number>(cycles).fill(0),
      ink: new Ink(background(art.colorMap)),
      estimate: regions(grid),
      ids: new Int32Array(grid.length).fill(-1),
      parts: new Map(),
      found: new Set(),
      lost: new Array<number>(cycles).fill(0),
      taps: new Map(),
      judges: [],
      scoresAtStart: new Map(this.players.map((p) => [p.id, p.score])),
    };
  }

  private startRound(index: number, art = this.pickStage()) {
    this.voters.clear();
    this.round = this.makeRound(index, art);
    this.lastJudge = null;
    this.lastAnswer = null;
    this.setStep("memorize", this.rules.memorizeMs, () => this.startDraw());
  }

  private startDraw() {
    const r = this.round!;
    r.gridAtCycleStart = r.grid.slice();
    r.estimate = regions(r.grid, r.info.cycle);
    r.cleared = undefined;
    r.cycleStrokeStart = r.strokes.length;
    const drawer = this.players.find((p) => p.id === r.info.drawerId);
    this.assignMission(r, drawer?.cpu);
    this.drawWithTimer(r, drawer);
  }

  private assignMission(r: RoundState, cpu = false) {
    if (this.extras.secret && !cpu && r.info.cycle + 1 === r.info.cycles) {
      const prompts = ["星", "ハート", "バナナ", "きのこ", "おばけ", "王冠", "メガネ", "音符", "UFO", "ちょうちょ"];
      r.mission = prompts[Math.floor(this.io.rng() * prompts.length)];
    }
  }

  private drawWithTimer(r: RoundState, drawer?: Player) {
    const ms = this.drawTime(!!drawer?.cpu);
    this.setStep("draw", ms, () => this.startReveal());
    if (drawer?.cpu) {
      const brushes = cycleBrushes(this.extras.rotateTools, r.info.cycle);
      for (const s of cpuStrokes(this.io.rng, r.info.palette, this.rules.cpuLevel + (drawer.temper?.draw ?? 0), r.ink)) {
        this.addStroke(r, brushes.includes(s.brush) ? s : { ...s, brush: brushes[0] });
      }
    } else this.sendDrawn(r);
  }

  private startReveal() {
    const r = this.round!;
    for (const [id, part] of r.estimate.parts) r.parts.set(id, part);
    r.estimate.ids.forEach((id, i) => { if (id >= 0) r.ids[i] = id; });
    r.taps = new Map();
    r.info.acted = [];
    // CPUだけが探すときも、描いた絵を確認する時間は残す。
    const cpuOnly = this.players.every((p) => p.id === r.info.drawerId || p.cpu || p.gone);
    const ms = this.revealTime(cpuOnly);
    this.setStep("reveal", ms, () => this.judge());
    const strokes = this.strokesMsg(r);
    for (const id of this.audience()) this.io.send(id, strokes);
    const finders = this.players.filter((p) => p.cpu && p.id !== r.info.drawerId).length;
    for (const p of this.players) {
      if (p.cpu && p.id !== r.info.drawerId) {
        const visible = r.grid.map((cycle, i) => r.found.has(r.ids[i]) ? -1 : cycle);
        // CPUが何人もで探すときは1人あたりを下げ、描く番が苦しくなりすぎないようにする
        const keen = (p.temper?.find ?? 1) / finders ** SHARE;
        const taps: Tap[] = [];
        for (let n = 0; n < this.rules.tapLimit; n++) {
          const tap = cpuFind(this.io.rng, visible, r.info.cycle, new Set(), this.rules.cpuLevel, r.ink, keen);
          if (!tap) break;
          taps.push(tap);
          const part = hitCycle(r.ids, tap.x, tap.y, this.rules.hitRadiusCells, r.found);
          if (part === null) break;
          visible.forEach((_, i) => { if (r.ids[i] === part) visible[i] = -1; });
        }
        r.taps.set(p.id, taps);
        this.markActed(r, p.id);
      }
    }
  }

  private judge() {
    const r = this.round!;
    const drawer = this.players.find((p) => p.id === r.info.drawerId)!;
    const cycle = r.info.cycle;
    const newlyFound: number[] = [];
    const finds: JudgeResult["finds"] = [];
    for (const p of this.players) {
      if (p.id === drawer.id) continue;
      const taps = r.taps.get(p.id) ?? [];
      const seen = new Set<number>();
      for (const tap of taps.length ? taps : [null]) {
        let hit = false, alreadyFound = false;
        let delta = 0;
        if (tap) {
          // 同じ公開で複数人が当てても全員正解。描き手の減点はまとまりごとに一度だけ。
          const id = hitCycle(r.ids, tap.x, tap.y, this.rules.hitRadiusCells, r.found);
          hit = id !== null && !seen.has(id);
          if (id !== null) seen.add(id);
          if (id !== null && !newlyFound.includes(id)) newlyFound.push(id);
          alreadyFound = !hit && hitCycle(r.ids, tap.x, tap.y, this.rules.hitRadiusCells, new Set()) !== null;
          if (!alreadyFound) {
            p.attempts++;
            delta = hit ? this.boost(r, this.rules.findPoints) : -this.rules.missPenalty;
          }
        }
        p.score += delta;
        p.findPoints += delta;
        if (hit) p.hits++;
        finds.push({ playerId: p.id, tap, hit, delta, ...(alreadyFound ? { alreadyFound } : {}) });
      }
    }
    let gain = r.cyclePoints[cycle];
    const affected = new Set<number>();
    for (const id of newlyFound) {
      const part = r.parts.get(id)!;
      affected.add(part.cycle);
      r.found.add(id);
    }
    // 各回の未発見点に、点数ベースの未発見率を掛ける。過去の減額は二重に引かない。
    for (const c of affected) {
      const total = r.cyclePoints[c];
      let remaining = total;
      for (const id of r.found) {
        const part = r.parts.get(id)!;
        if (part.cycle === c) remaining -= part.points;
      }
      const lost = total ? total - Math.floor(remaining * remaining / total) : 0;
      gain -= lost - r.lost[c];
      r.lost[c] = lost;
    }
    drawer.score += gain;
    drawer.drawPoints += gain;
    const correctGuesses = [...this.guesses].filter(([, suspect]) => suspect === drawer.id).map(([id]) => id);
    for (const id of correctGuesses) this.deductions.set(id, (this.deductions.get(id) ?? 0) + 1);
    this.lastJudge = {
      ...(this.mode === MODE.guessDrawer ? { correctGuesses } : {}),
      round: r.info.round,
      cycle,
      finds,
      drawerGain: gain,
      cyclePoints: r.cyclePoints[cycle],
      forfeitedCycles: [...affected].sort((a, b) => a - b),
    };
    r.judges.push(this.lastJudge);
    this.setStep("judge", this.rules.judgeMs, () => this.afterJudge());
    for (const id of this.audience()) this.io.send(id, { t: "judge", result: this.lastJudge });
  }

  private afterJudge() {
    const r = this.round!;
    if (r.info.cycle + 1 < r.info.cycles) {
      // 次の加筆から共有し、途中復帰でも同じ目印を出す。
      r.info.foundMarks = r.judges.flatMap(j =>
        j.finds.flatMap(f => f.hit && f.tap ? [f.tap] : []));
      r.info.cycle++;
      this.startDraw();
    } else this.roundEnd();
  }

  /** 答え合わせ: 加筆をすべて、何回目かと一緒に見せる(もう隠す必要がない) */
  private roundEnd() {
    this.skips.clear();
    const r = this.round!;
    const drawer = this.players.find((p) => p.id === r.info.drawerId)!;
    drawer.cells = countByCycle(r.grid, r.info.cycles).reduce((sum, n) => sum + n, 0);
    drawer.caught = r.found.size > 0;
    const affected = new Set([...r.found].map(id => r.parts.get(id)!.cycle));
    drawer.bestCycle = Math.max(0, ...r.cyclePoints.filter((_, i) => !affected.has(i)));
    this.lastAnswer = {
      mission: r.mission,
      round: r.info.round,
      drawerId: r.info.drawerId,
      strokes: r.strokes.map((stroke, i) => ({ stroke, cycle: r.strokeCycles[i] })),
      judges: r.judges,
      cycles: r.cyclePoints.map((points, c) => ({ points, found: affected.has(c), kept: points - r.lost[c] })),
      foundRegions: [...r.found],
      deltas: this.players.map((p) => ({ playerId: p.id, delta: p.score - (r.scoresAtStart.get(p.id) ?? 0) })),
    };
    const next = this.mode === MODE.classic && r.info.round + 1 < r.info.rounds ? this.pickStage() : undefined;
    r.info.nextArtId = next?.id;
    this.setStep("roundEnd", this.rules.roundEndMs, () => this.afterAnswer());
    for (const id of this.audience()) this.io.send(id, { t: "answer", answer: this.lastAnswer });
  }

  private allSkipped(){
    const voters=this.players.filter(p=>p.connected && !p.cpu);
    return voters.length>0 && voters.every(p=>this.skips.has(p.id));
  }

  private afterAnswer() {
    this.cancelTimer?.();
    this.cancelTimer = null;
    const { round, rounds } = this.round!.info;
    if (this.mode !== MODE.classic && round + 1 < rounds) return this.present(round + 1);
    if (round + 1 < rounds) {
      const next = this.round!.info.nextArtId;
      this.startRound(round + 1, next ? findArt(next) : undefined);
    }
    else this.finish();
  }

  private markActed(r: RoundState, playerId: string) {
    if (r.info.acted.includes(playerId)) return;
    r.info.acted = [...r.info.acted, playerId];
    this.phase = { kind: "playing", ...r.info };
    this.broadcastRoom();
  }

  private strokesMsg(r: RoundState): ServerMsg {
    const cycleStarts: number[] = [];
    for (let c = 0; c <= r.info.cycle; c++) {
      const i = r.strokeCycles.findIndex((x) => x >= c);
      cycleStarts.push(i < 0 ? r.strokes.length : i);
    }
    return { t: "strokes", round: r.info.round, strokes: r.strokes, cycleStarts };
  }

  private setStep(step: RoundInfo["step"], ms: number, next: () => void) {
    const r = this.round!;
    r.info.step = step;
    r.info.endsAt = this.io.now() + ms;
    this.phase = { kind: "playing", ...r.info };
    this.broadcastRoom();
    this.schedule(ms, next);
    if (step === "memorize" || step === "draw") this.io.setTimer(0, () => this.passAbsent());
  }

  private addStroke(r: RoundState, stroke: unknown) {
    if (r.strokes.length - r.cycleStrokeStart >= this.rules.maxStrokesPerCycle) return;
    if (!validStroke(stroke, r.info.palette)) return;
    if (!cycleBrushes(this.extras.rotateTools, r.info.cycle).includes(stroke.brush)) return;
    const s: Stroke = { color: stroke.color, opacity: stroke.opacity, brush: stroke.brush, size: stroke.size, points: [...stroke.points] };
    r.strokes.push(s);
    r.strokeCycles.push(r.info.cycle);
    r.ink.draw(r.grid, s, r.info.cycle);
    this.recount(r);
    this.sendDrawn(r);
  }

  private undo(r: RoundState) {
    if (r.strokes.length > r.cycleStrokeStart) {
      r.strokes.pop();
      r.strokeCycles.pop();
    } else if (r.cleared) {
      r.strokes.push(...r.cleared);
      r.strokeCycles.push(...r.cleared.map(() => r.info.cycle));
      r.cleared = undefined;
      this.io.send(r.info.drawerId, this.strokesMsg(r));
    } else return;
    r.grid = r.gridAtCycleStart.slice();
    for (const s of r.strokes.slice(r.cycleStrokeStart)) r.ink.draw(r.grid, s, r.info.cycle);
    this.recount(r);
    this.sendDrawn(r);
  }

  private boost(r: RoundState, points: number) {
    return this.extras.lastBoost && r.info.cycle + 1 === r.info.cycles ? Math.floor(points * 1.5) : points;
  }

  private recount(r: RoundState) {
    r.estimate = regions(r.grid, r.info.cycle, r.ink, this.rules.cellsPerPoint);
    // 各まとまりの没収額が表示合計と一致するよう、端数を次へ繰り越す。
    const scale = 100 / Math.max(100, r.estimate.points);
    const capped = (value: number) => this.boost(r, Math.min(100, Math.round(value * scale)));
    let total = 0;
    for (const part of r.estimate.parts.values()) {
      const next = total + part.points;
      part.points = capped(next) - capped(total);
      total = next;
    }
    r.cyclePoints[r.info.cycle] = capped(total);
    r.estimate.bonus = Math.max(0, Math.min(100, total) - (total - r.estimate.bonus));
  }

  private sendDrawn(r: RoundState) {
    this.io.send(r.info.drawerId, { t: "drawn", mission: r.mission, bonus: this.boost(r, r.estimate.bonus), cyclePoints: r.cyclePoints[r.info.cycle], totalStrokes: r.strokes.length - r.cycleStrokeStart });
  }

  private finish() {
    this.boards.clear();
    this.round = null;
    this.phase = { kind: "finale" };
    const scores = [...this.players]
      .sort((a, b) => b.score - a.score)
      .map((p) => ({
        likes: this.likes.get(p.id) ?? 0,
        ...(this.mode === MODE.guessDrawer ? { deductions: this.deductions.get(p.id) ?? 0 } : {}),
        playerId: p.id, name: p.name, score: p.score, drawPoints: p.drawPoints, findPoints: p.findPoints, hits: p.hits, awards: awardsFor(p, this.players) }));
    this.tally();
    this.finale = { scores };
    this.broadcastRoom();
    for (const id of this.audience()) this.io.send(id, { t: "finale", result: this.finale });
  }

  private backToLobby(again=false,ballot=false) {
    const repeat=again && !this.course.length && this.players.every(p=>p.connected) &&
      !this.watchers.some(w=>w.connected);
    this.workshop=undefined;
    this.cancelTimer?.();
    this.round = null;
    if(this.saved && this.leg+1<this.course.length && this.players.filter(p=>p.connected).length>=(this.course[this.leg+1]===11?3:2)) {
      this.leg++;
      this.start();
      return;
    }
    if(this.saved){
      this.mode=this.saved.mode;
      this.rules=this.saved.rules;
      this.saved=undefined;
    }
    this.course=[];
    this.leg=0;
    this.totals.clear();
    this.phase = { kind: "lobby" };
    for (const p of this.players) p.gone = false;
    this.finale = null;
    for (const p of this.players.filter((x) => !x.connected)) {
      if (p.left) this.removeSeat(p.id);
      else this.keepSeat(p.id);
    }
    this.watchers = this.watchers.filter((w) => w.connected); // 試合のあいだ戻らなかった観戦は外す
    this.promoteWatchers();
    for(const id of this.pack.keys())if(!this.players.some(p=>p.id===id))this.pack.delete(id);
    this.broadcastRoom();
    if(repeat)this.start();
    else if(ballot && this.hereCount()>=2 && !this.players.some(p=>p.cpu)){
      for(const p of this.players)if(p.connected)this.io.send(p.id,{t:"openBallot"});
    }
  }

  private schedule(ms: number, fn: () => void) {
    this.cancelTimer?.();
    this.cancelTimer = this.io.setTimer(ms, () => {
      this.cancelTimer = null;
      fn();
    });
  }

  // --- 送信 ---

  private drawTime(cpu: boolean) {
    return this.rules.quick && cpu ? Math.min(3000, this.rules.drawMs) : this.rules.drawMs;
  }

  private revealTime(cpuOnly: boolean) {
    return this.rules.quick && cpuOnly ? Math.min(2000, this.rules.revealMs) : this.rules.revealMs;
  }

  /** 誰も早送りしないときの試合全体の秒数。観戦者は含めない。 */
  private chainLength(){return this.course.length?4:this.extras.chainLength}

  private matchSeconds() {
    const r = this.rules;
    if (this.mode !== MODE.classic) return modeSeconds(this.mode, r, this.players.length, this.chainLength());
    let ms = 0;
    for (const drawer of this.players) {
      const cpuOnly = this.players.every((p) => p === drawer || p.cpu);
      ms += r.memorizeMs + r.cycles * (this.drawTime(drawer.cpu) + this.revealTime(cpuOnly) + r.judgeMs) + r.roundEndMs;
    }
    return Math.ceil(ms / 1000);
  }

  private times=new Map<number,ReturnType<typeof recommendedTimes>>();
  private forMode(mode:number):GameSettings{
    const current=this.settings();
    if(mode===current.mode)return current;
    return {...current,mode,...(this.times.get(mode)??recommendedTimes(mode))};
  }

  private applySettings(s: GameSettings) {
    if(s.mode!==this.mode){
      const {drawSec,memorizeSec,revealSec}=this.settings();
      this.times.set(this.mode,{drawSec,memorizeSec,revealSec});
    }
    this.extras = { chainLength:s.chainLength, lastBoost: s.lastBoost, rotateTools: s.rotateTools, secret: s.secret };
    this.mode = s.mode;
    this.world = s.world;
    this.difficulty = s.difficulty;
    this.rules = { ...this.rules, memorizeMs: s.memorizeSec * 1000, drawMs: s.drawSec * 1000, tapLimit: s.tapLimit, revealMs: s.revealSec * 1000 + this.rules.reviewMs, cycles: s.cycles, quick: s.quick, cpuLevel: s.cpuLevel };
  }

  private settings(): GameSettings {
    const r = this.rules;
    return { ...this.extras, mode: this.mode, world: this.world, difficulty: this.difficulty, memorizeSec: r.memorizeMs / 1000, drawSec: r.drawMs / 1000, tapLimit: r.tapLimit, revealSec: (r.revealMs - r.reviewMs) / 1000, cycles: r.cycles, quick: r.quick, cpuLevel: r.cpuLevel };
  }

  private roomMsg(id: string): ServerMsg {
    let phase = this.phase;
    if (phase.kind === "playing") {
      if(this.workshop) {
        phase={...phase,studio:this.workshop instanceof Hunt?this.workshop.view():this.workshop.view(id),ready:this.workshop.ready.has(id)};
      } else if (phase.simultaneous) {
        const board = this.boards.get(id);
        phase = board ? { kind: "playing", ...board.info, ready: this.ready.has(id) }
          : { ...phase, drawerId: "", artId: "sample-room", palette: [] };
      } else if (this.mode === MODE.guessDrawer && (phase.step === "memorize" || phase.step === "reveal")) {
        phase = { ...phase, drawerId: phase.drawerId === id ? id : "", acted: [], myGuess: this.guesses.get(id) };
      } else if (phase.step === "roundEnd") {
        phase = { ...phase, liked: this.voters.has(id) };
      }
    }
    const host = this.host();
    const players: PlayerInfo[] = this.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      connected: p.connected,
      isHost: p === host,
      score: p.score,
    }));
    const tour=this.course.length?{modes:[...this.course],index:this.leg,totals:Object.fromEntries(this.totals)}:undefined;
    const night=phase.kind!=="playing" || phase.studio?.stage==="results"
      ?Object.fromEntries(players.flatMap(p=>this.night.has(p.id)?[[p.id,{...this.night.get(p.id)!}]]:[])):undefined;
    return { t: "room", tour, party:{ballot:{count:this.votesForNext.size,mine:this.votesForNext.get(id),finalists:this.finalists},night,packCount:this.pack.size,ownPrompt:this.pack.get(id),spots:Object.fromEntries(this.spots),prompt:this.customPrompt,ready:[...this.lobbyReady],skips:[...this.skips],medals:phase.kind==="finale"?Object.fromEntries(this.medals):{}}, players, watchers: this.watchers.filter((w) => w.connected).map((w) => ({ id: w.id, name: w.name, avatar: w.avatar })), phase, serverTime: this.io.now(), settings: this.settings(), matchSeconds: this.matchSeconds() };
  }

  private broadcastRoom() {
    if (this.phase.kind === "lobby" && this.io.saveLobby && this.players.length) {
      const memo: LobbyMemo = { hostId: this.formerHost || this.players[0].id, settings: this.settings() };
      const text = JSON.stringify(memo);
      if (text !== this.savedMemo) {
        this.savedMemo = text;
        this.io.saveLobby(memo);
      }
    }
    for (const id of this.audience()) this.io.send(id, this.roomMsg(id));
  }

  /** テスト用 */
  get phaseKind(): Phase["kind"] {
    return this.phase.kind;
  }
  /** テスト用: 進行中のラウンドの段階 */
  get step(): RoundInfo["step"] | null {
    return this.round?.info.step ?? null;
  }
  /** テスト用 */
  get drawerId(): string | null {
    return this.round?.info.drawerId ?? null;
  }
  /** テスト用 */
  scoreOf(playerId: string): number {
    return this.players.find((p) => p.id === playerId)?.score ?? 0;
  }
}
