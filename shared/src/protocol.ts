// クライアントとサーバー(Durable Object)で共有する型。
// 見つける側に知られてはいけない情報(加筆の位置)はサーバーだけが持つ。
//
// いまは土台だけ: 待合室 → 対戦中(中身は今後作る) → 結果 の流れと、部屋・再接続・版の照合だけがある。

/**
 * 通信の版。古いアプリが新しい中継サーバーにつながると、知らない項目を受けて止まるため、
 * 接続時(hello)にこの番号を照合し、違えば部屋に入れずに更新を促す。
 * このファイルのメッセージの形を変えたら1つ上げる
 * (CI が、このファイルを変えたのに番号が同じままだと止める)。
 */
export const PROTOCOL_VERSION = 1;

/** 最新版のアプリを置いている場所(版が古いときに案内する) */
export const RELEASES_URL = "https://github.com/77nnks/oekaki-impostor/releases/latest";

export interface PlayerInfo {
  id: string;
  name: string;
  connected: boolean;
  isHost: boolean;
  score: number;
}

export type Phase =
  | { kind: "lobby" }
  /** 対戦中。ゲームの中身(加筆・公開・指摘)はこれから作る */
  | { kind: "playing"; endsAt: number }
  | { kind: "finale" };

export interface FinalScore {
  playerId: string;
  name: string;
  score: number;
}

export interface FinaleResult {
  scores: FinalScore[]; // 順位順
}

export type ServerMsg =
  | { t: "welcome"; playerId: string; roomCode: string }
  | {
      t: "room";
      players: PlayerInfo[];
      phase: Phase;
      serverTime: number;
    }
  | { t: "finale"; result: FinaleResult }
  | { t: "error"; message: string; update?: "app" | "server" }; // update: 版が合わない(app=アプリが古い、server=中継サーバーが古い)

export type ClientMsg =
  | { t: "hello"; name: string; playerId?: string; protocol?: number }
  | { t: "start" } // 部屋主が始める(待合室のみ)
  | { t: "rematch" }; // 結果から待合室に戻る(部屋主のみ)
