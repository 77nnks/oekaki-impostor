import type { Avatar } from "./avatar";
// クライアントとサーバー(Durable Object)で共有する型。
// 見つける側に知られてはいけない情報(加筆の位置)はサーバーだけが持つ。
//
//
// 1ラウンドの流れ(描く人は1人、ほかの人は見つける人):
//   覚える(元の絵を見せる) → [加筆 → 公開(複数指摘・最終確認) → 判定] × 回数 → 答え合わせ → 次のラウンド
// 線は座標の列で送る。見つける人には「公開」のときだけ、それまでの線をまとめて送る(どの回の線かは送らない)。

/**
 * 通信の版。古いアプリが新しい中継サーバーにつながると、知らない項目を受けて止まるため、
 * 接続時(hello)にこの番号を照合し、違えば部屋に入れずに更新を促す。
 * このファイルのメッセージの形を変えたら1つ上げる
 * (CI が、このファイルを変えたのに番号が同じままだと止める)。
 */
export const PROTOCOL_VERSION = 33;
export const REVIEW_MS = 5000;
export type Tap = { x: number; y: number };

/** 最新版のアプリを置いている場所(版が古いときに案内する) */
export const RELEASES_URL = "https://github.com/77nnks/oekaki-impostor/releases/latest";

export interface WatcherInfo {
  avatar: Avatar;
  id: string;
  name: string;
}

export interface PlayerInfo {
  avatar: Avatar;
  id: string;
  name: string;
  connected: boolean;
  isHost: boolean;
  score: number;
}

/**
 * 筆のタイプ。描く筆は見た目だけが違い、得点(塗った面積)の数え方は同じ。
 * 消しゴムは、この回に自分が描いた線だけを消す(元の絵と前の回の線は消せない)。消した分は面積からも減る
 */
export type Brush = "pen" | "marker" | "watercolor" | "pencil" | "spray" | "eraser";
export const BRUSHES: readonly Brush[] = ["pen", "marker", "watercolor", "pencil", "spray", "eraser"];
/** 色を塗る筆(消しゴム以外) */
export const PAINT_BRUSHES: readonly Brush[] = BRUSHES.filter((b) => b !== "eraser");
/** 太さ3段階の半径(絵の画素。絵は横1536×縦1024) */
export const BRUSH_RADII = [6, 14, 28] as const;
export type BrushSize = 0 | 1 | 2;

/** 1本の線。points は [x0, y0, x1, y1, ...] の絵の画素座標(整数) */
export interface Stroke {
  opacity?: 70 | 85 | 100;
  color: string; // パレットの色(#rrggbb)
  brush: Brush;
  size: BrushSize;
  points: number[];
}

/** 部屋主が待合室で選ぶ時間と回数(秒) */
export const WORLDS = ["全世界", "森と動物", "海と水辺", "和の風景", "空想と宇宙", "暮らしと工房", "街と旅"] as const;
export const DIFFICULTIES = ["おまかせ", "やさしい", "ふつう", "むずかしい"] as const;

export interface GameSettings {
  lastBoost: number;
  rotateTools: number;
  secret: number;
  mode: number; // 0 通常、1 描き手推理、2 同時加筆、3 大喜利、4 リレー、5 一筆、6 伝言、7 協力、8 闇鍋、9 モンタージュ、10 追加注文、11 ウルフ、12 しりとり、13 うろ覚え、14 バトル
  // 15 以心伝心お絵描き、16 お絵描き無茶振り対決。全種目の定義は modes.ts の MODE を参照。
  world: number;
  difficulty: number;
  memorizeSec: number; // 元の絵を覚える時間
  drawSec: number; // 1回の加筆の時間
  tapLimit: number;
  revealSec: number; // 探索時間（最終確認を除く）
  chainLength: number;
  cycles: number; // 1ラウンドの加筆の回数
  quick: number; // 0 制限時間まで待つ / 1 描き終わり・全員回答で進む
  cpuLevel: number; // CPUの強さ(0 かんたん / 1 ふつう / 2 むずかしい。1人モードだけで使う)
}
const turnSeconds = Array.from({ length: 60 }, (_, i) => (i + 1) * 5);
export const SETTING_CHOICES: { readonly [K in keyof GameSettings]: readonly number[] } = {
  mode: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
  world: WORLDS.map((_, i) => i),
  difficulty: DIFFICULTIES.map((_, i) => i),
  memorizeSec: [10, 12, 15, 20, 30],
  drawSec: turnSeconds,
  tapLimit: Array.from({ length: 10 }, (_, i) => i + 1),
  revealSec: turnSeconds,
  chainLength: [4,6,8,12],
  cycles: Array.from({ length: 10 }, (_, i) => i + 1),
  lastBoost: [0, 1],
  rotateTools: [0, 1],
  secret: [0, 1],
  quick: [0, 1],
  cpuLevel: [0, 1, 2],
};
export const DEFAULT_SETTINGS: GameSettings = { mode: 0, world: 0, difficulty: 0, memorizeSec: 15, drawSec: 20, revealSec: 30, tapLimit: 5, chainLength: 4, cycles: 3, lastBoost: 0, rotateTools: 0, secret: 0, quick: 1, cpuLevel: 1 };

/** 1ラウンドの中の段階 */
export type Step = "memorize" | "draw" | "reveal" | "judge" | "roundEnd";

export function cycleBrushes(rotate: number, cycle: number): readonly Brush[] {
  if (!rotate) return BRUSHES;
  const n = PAINT_BRUSHES.length;
  return [PAINT_BRUSHES[cycle % n], PAINT_BRUSHES[(cycle + 1) % n], "eraser"];
}

export type SketchLine = { fill?: boolean; color: string; width: number; erase: boolean; points: number[] };
export function withinBattleLimit(lines:SketchLine[]){
  let length=0;
  for(const line of lines){
    if(line.fill)return false;
    const p=line.points;
    for(let k=2;k<p.length;k+=2)length+=Math.hypot(p[k]-p[k-2],p[k+1]-p[k-1]);
  }
  return length<=32000;
}
export type Sketch = { art: string; layers: SketchLine[][]; authors?: string[]; votes?: number };
export interface Studio {
  stage: "paint" | "show" | "vote" | "results" | "guess" | "search" | "study";
  festival?:{
    dare?:number;
    predictions?:{id:string;word:string;hit:boolean}[][]; prediction?:string;
    active?:boolean; previous?:Sketch; sample?:number; word?:string;
    labels?:string[]; points?:number[]; taps?:Tap[]; target?:number;
  };
  chain?:string[];
  segment?:number;
  orderCount?:number;
  page?:number;
  choices?:string[];
  reviews?:{task:string; guess?:string; medal?:number}[];
  hunt?:{lives:number; found:number; total:number; cleared:number};
  prompt: string;
  works: Sketch[];
  own?: number;
  voted?: number;
  tasks?: string[];
}
export interface RoundInfo {
  studio?: Studio;
  simultaneous?: boolean;
  ready?: boolean;
  myGuess?: string;
  liked?: boolean;
  round: number; // 0 から
  rounds: number;
  drawerId: string;
  artId: string;
  nextArtId?: string; // 答え合わせ中の先読み用
  palette: string[];
  step: Step;
  cycle: number; // 何回目の加筆か(0 から)
  cycles: number;
  endsAt: number;
  /** 公開中に指摘(または見送り)を済ませた見つける人(どこを指したかは判定まで送らない) */
  acted: string[];
  /** この絵で前の回までに正解と判定された指摘位置 */
  foundMarks?: { x: number; y: number }[];
}

export type Phase =
  | { kind: "lobby" }
  | ({ kind: "playing" } & RoundInfo)
  | { kind: "finale" };

/** 同じ部屋で終了した種目の累計 */
export type NightStats={games:number; wins:number; hits:number; escapes:number; prizes:number};
export type ArtworkPin={round:number; piece:number; x:number; y:number; page?:number};
/** 公開1回分の判定 */
export interface JudgeResult {
  correctGuesses?: string[];
  round: number;
  cycle: number;
  /** 見つける人それぞれの指摘(tap が null なら指摘しなかった) */
  finds: { playerId: string; tap: { x: number; y: number } | null; hit: boolean; alreadyFound?: boolean; delta: number }[];
  /** 描く人の点の増減(この回の加筆分。前の回の加筆が見破られたらその分を引く) */
  drawerGain: number;
  /** この回の加筆で塗った分の点(見破られて没収した分も含む) */
  cyclePoints: number;
  /** 見破られて没収した回(没収がなければ空) */
  forfeitedCycles: number[];
}

export interface FinalScore {
  likes?: number;
  deductions?: number;
  playerId: string;
  name: string;
  score: number;
  /** 描いて得た点(見破られて引かれた分を除く) */
  drawPoints: number;
  /** 見つける番で得た点(はずれの減点を含む) */
  findPoints: number;
  /** 見破った回数 */
  hits: number;
  awards: string[]; // 総合順位とは別の称号
}

/** ラウンドの答え合わせ(ラウンドが終わってから全員に送る) */
export interface RoundAnswer {
  mission?: string;
  round: number;
  drawerId: string;
  /** 加筆の線と、何回目の加筆か */
  strokes: { stroke: Stroke; cycle: number }[];
  /** 再接続・途中観戦でも指摘位置を再生できるよう、答え合わせでまとめて送る */
  judges: JudgeResult[];
  /** 回ごとの結果 */
  cycles: { points: number; found: boolean; kept: number }[];
  /** 発見されたまとまりの先頭升 */
  foundRegions: number[];
  /** このラウンドでの点の増減 */
  deltas: { playerId: string; delta: number }[];
}

export interface FinaleResult {
  scores: FinalScore[]; // 順位順
}

/** 公開・判定・答え合わせの間に送れる定型スタンプ(自由入力のチャットは無し) */
export const STAMPS = ["えっ!", "うまい!", "あやしい…", "なるほど", "くやしい!", "おみごと!", "ぴょん！", "ダンス♪", "パチパチ", "すやすや", "ハイタッチ！", "パンパンやな"] as const;
/** 同じ人が続けてスタンプを送れる間隔 */
export const STAMP_INTERVAL_MS = 1500;

export type ServerMsg =
  | { t:"openBallot" }
  | { t: "welcome"; playerId: string; roomCode: string }
  | {
      t: "room";
      tour?: { modes:number[]; index:number; totals:Record<string,number> };
      party?: { ballot?:{count:number;mine?:number;finalists?:number[]}; packCount?:number; ownPrompt?:string; night?:Record<string,NightStats>; spots:Record<string,number>; prompt:string; ready:string[]; skips:string[]; medals:Record<string,number[]> };
      players: PlayerInfo[];
      /** 観戦中の人(始まった部屋に入った人。次の試合から参加する) */
      watchers: WatcherInfo[];
      phase: Phase;
      serverTime: number;
      settings: GameSettings;
      matchSeconds: number; // 早送りしない場合の試合全体の時間
    }
  | { t: "finale"; result: FinaleResult }
  /** これまでの加筆の線(描く人には描くたび、見つける人には公開のときに送る) */
  /** cycleStarts[c] は c 回目の加筆が strokes の何本目から始まるか(消しゴムを回ごとに効かせるため) */
  | { t: "strokes"; round: number; strokes: Stroke[]; cycleStarts: number[] }
  /** 描く人だけに: この回の加筆でいま何点分塗ったか */
  | { t: "drawn"; mission?: string; cyclePoints: number; bonus: number; totalStrokes: number }
  | { t: "myTap"; taps: Tap[]; acted: boolean } // 再接続時に本人だけへ
  | { t: "judge"; result: JudgeResult }
  | { t: "answer"; answer: RoundAnswer }
  /** だれかがスタンプを送った(stamp は STAMPS の番号) */
  | { t: "stamp"; from: string; stamp: number; pin?:ArtworkPin }
  | { t: "error"; message: string; update?: "app" | "server" }; // update: 版が合わない(app=アプリが古い、server=中継サーバーが古い)

export function ballotModes(players:number){
  return SETTING_CHOICES.mode.filter(m=>m!==1 && (m!==11 || players>=3));
}
export const DARES=["ピンク一色","極太ペン","一筆描き"] as const;
export const DARE_COLOR="#ed398b";
export const DARE_WIDTH=55;
export const PARTY_MODES=["通常","描き手推理","同時加筆","お絵描き大喜利","リレーお絵描き","一筆入魂","お絵描き伝言","協力探索","闇鍋お絵描き","お絵描きモンタージュ","注文の多いお絵描き","お絵描きワードウルフ","お絵描きしりとり","うろ覚え選手権","間違い探しバトルロイヤル","以心伝心お絵描き","お絵描き無茶振り対決"] as const;
export const MEDALS = ["爆笑","画伯","擬態","大胆","天才"] as const;
export type ClientMsg =
  | {t:"tour"; modes:number[]}
  | {t:"move"; x:number}
  | {t:"caption"; turn:number; text:string}
  | {t:"hunt"; turn:number; x:number; y:number}
  | { t:"prompt"; text:string }
  | { t:"pack"; text:string }
  | { t:"festival"; turn:number; matches?:number[]; prediction?:string; pending?:boolean; text?:string; choice?:number; funny?:number; taps?:Tap[]; lines?:SketchLine[] }
  | { t:"ready"; value:boolean }
  | { t: "hello"; name: string; playerId?: string; protocol?: number; avatar?: Avatar }
  | { t: "avatar"; avatar: Avatar }
  | { t: "start" } // 部屋主が始める(待合室のみ)
  | { t: "rematch"; again?:boolean; ballot?:boolean } // 結果から待合室に戻る(部屋主のみ)
  /** 時間と回数を変える(部屋主・待合室のみ)。変えた項目だけを送り、ほかは今の値のまま */
  | { t:"ballot"; mode:number }
  | { t: "settings"; settings: Partial<GameSettings> }
  | { t: "stroke"; stroke: Stroke } // 描く人が加筆中に1本描いた
  | { t: "sketch"; turn: number; lines: SketchLine[]; done: boolean }
  | { t: "vote"; index: number; guess?:number; medal?:number }
  | { t: "chainPage"; page:number }
  | { t: "like"; round: number; medal?:number }
  | { t: "guess"; round: number; suspect: string }
  | { t: "finishDraw"; round: number; cycle: number }
  | { t: "skipAnswer"; round: number } // オンラインは全員同意で次へ
  | { t: "clear" } // この回の線をまとめて取り消す
  | { t: "undo" } // 最後の線または全消去を取り消す
  | { t: "marks"; round: number; cycle: number; taps: Tap[]; done: boolean } // 編集のたびに本人の指摘一覧を更新
  | { t: "tap"; x: number; y: number } // 1点だけで即確定する場合
  | { t: "pass" } // 見つける人が今回は指摘しない
  | { t: "stamp"; stamp: number; pin?:ArtworkPin }; // 試合中の定型スタンプ
