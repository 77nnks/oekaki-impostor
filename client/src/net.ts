import { myAvatar } from "./wardrobe";
// 中継サーバーとの通信
import { PROTOCOL_VERSION, type ClientMsg, type ServerMsg } from "../../shared/src/protocol";

/** 配布版のビルド番号(Releases の build-N と同じ)。手元で動かしているときは「開発版」 */
export const APP_BUILD = (import.meta.env.VITE_APP_BUILD as string | undefined) || "開発版";

const SERVER_KEY = "oi.serverUrl";
// 開発中は手元の wrangler dev、配布版は公開済みの中継サーバーにつなぐ
const PUBLIC_SERVER = "https://oekaki-impostor.wanco-online.workers.dev";
/** Windows版(Tauri)で動いているか。そうでなければブラウザ版 */
export const IS_APP = "__TAURI_INTERNALS__" in window;
/** ブラウザ版は中継サーバーから配られるので、開いたページと同じ場所につなぐ */
const WEB_SERVER = !IS_APP && /^https?:$/.test(location.protocol) ? location.origin : PUBLIC_SERVER;
const DEFAULT_SERVER =
  (import.meta.env.VITE_SERVER_URL as string | undefined) || (import.meta.env.DEV ? "http://localhost:8787" : WEB_SERVER);

export function getServerUrl(): string {
  return localStorage.getItem(SERVER_KEY) || DEFAULT_SERVER;
}

export function setServerUrl(url: string) {
  localStorage.setItem(SERVER_KEY, url.trim().replace(/\/+$/, ""));
}

export async function createRoom(): Promise<string> {
  const res = await fetch(`${getServerUrl()}/rooms`, { method: "POST" });
  const body = (await res.json()) as { code?: string; error?: string };
  if (!res.ok || !body.code) throw new Error(body.error ?? `部屋を作れませんでした(${res.status})`);
  return body.code;
}

const LAST_ROOM_KEY = "oi.lastRoom";

/** 最後に入っていた部屋(3時間以内)。タイトルの「ゲームに戻る」に使う */
export function lastRoom(): { code: string; playerId: string } | null {
  try {
    const r = JSON.parse(localStorage.getItem(LAST_ROOM_KEY) ?? "null");
    if (r && Date.now() - r.at < 3 * 3600_000) return { code: r.code, playerId: r.playerId };
  } catch {
    /* 壊れていたら無視 */
  }
  return null;
}

export function forgetLastRoom() {
  localStorage.removeItem(LAST_ROOM_KEY);
}

/** 「ゲームに戻る」用に、次の接続で使うプレイヤーIDを入れておく */
export function prepareRejoin(code: string, playerId: string) {
  sessionStorage.setItem(`oi.player.${code}`, playerId);
}

/** 退出ではなく、つなぎ直すために閉じるときの番号 */
const DROPPED = 4003;

export class Connection {
  private ws: WebSocket | null = null;
  private closedByUser = false;
  private retry = 0;
  private retryTimer = 0;
  private handshake = 0;
  private offline = () => {
    if (!this.welcomed || this.closedByUser) return;
    clearTimeout(this.retryTimer);
    clearTimeout(this.handshake);
    const old = this.ws;
    this.ws = null;
    old?.close(DROPPED);
    this.onStatus("closed");
  };
  /** 別のアプリへ移っていた間に切れた回線を、画面に戻ったらすぐつなぎ直す */
  private hiddenAt = 0;
  private visible = () => {
    if (document.hidden) {
      this.hiddenAt = Date.now();
      return;
    }
    if (!this.welcomed || this.closedByUser) return;
    this.retry = 0;
    // スマホは裏に回ると、切れた知らせがないまま通信が止まることがある
    if (this.ws && matchMedia("(pointer: coarse)").matches && Date.now() - this.hiddenAt > 10_000) {
      const old = this.ws;
      this.ws = null;
      clearTimeout(this.handshake);
      old.close(DROPPED);
    }
    this.connect();
  };
  private online = () => {
    if (this.welcomed && !this.ws) this.connect();
  };

  constructor(
    private code: string,
    private name: string,
    private onMessage: (msg: ServerMsg) => void,
    private onStatus: (status: "connecting" | "open" | "closed" | "lost") => void,
  ) {}

  connect() {
    if (this.closedByUser || this.ws) return;
    clearTimeout(this.retryTimer);
    if (this.welcomed && !navigator.onLine) return;
    const base = getServerUrl().replace(/^http/, "ws");
    this.onStatus("connecting");
    const ws = new WebSocket(`${base}/rooms/${this.code}/ws`);
    this.ws = ws;
    window.addEventListener("online", this.online);
    window.addEventListener("offline", this.offline);
    document.addEventListener("visibilitychange", this.visible);
    this.handshake = window.setTimeout(() => {
      if (this.ws === ws) ws.close();
    }, 10000);
    ws.onopen = () => {
      if (this.closedByUser || this.ws !== ws) return;

      const playerId = sessionStorage.getItem(`oi.player.${this.code}`) ?? undefined;
      this.send({ t: "hello", name: this.name, avatar: myAvatar(), playerId, protocol: PROTOCOL_VERSION });
    };
    ws.onmessage = (ev) => {
      if (this.closedByUser || this.ws !== ws) return;
      const msg = JSON.parse(ev.data as string) as ServerMsg;
      if (msg.t === "welcome") {
        clearTimeout(this.handshake);
        this.retry = 0;
        this.onStatus("open");
        this.welcomed = true;
        sessionStorage.setItem(`oi.player.${this.code}`, msg.playerId);
        // アプリを閉じてしまっても、タイトルの「ゲームに戻る」から同じ席に戻れるように覚えておく
        localStorage.setItem(LAST_ROOM_KEY, JSON.stringify({ code: this.code, playerId: msg.playerId, at: Date.now() }));
      }
      if (msg.t === "error") this.closedByUser = true; // 参加を断られた(版違いを含む)ら再接続しない
      this.onMessage(msg);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      clearTimeout(this.handshake);
      this.ws = null;
      if (this.closedByUser) return this.onStatus("closed");
      // 一度も入れないまま切れた(部屋がない・サーバーにつながらない)ときは、待たせずにタイトルへ戻す
      if (!this.welcomed && ++this.failedBeforeWelcome >= 2) {
        this.closedByUser = true;
        this.onStatus("closed");
        this.onMessage({ t: "error", message: `部屋 ${this.code} に入れませんでした。部屋コードが正しいか、部屋がまだあるかを確かめてください(サーバー設定も確認してください)。` });
        return;
      }
      if (this.retry < 10) {
        // 回線が一瞬切れても同じプレイヤーとして戻れるよう、少し待って再接続する(最大でおよそ40秒)
        this.onStatus("closed");
        if (!document.hidden || this.retry < 5) this.retry++; // 裏に回っている間は、あきらめる回数に数えない
        this.retryTimer = window.setTimeout(() => this.connect(), Math.min(5000, 500 * 2 ** (this.retry - 1)));
      } else this.onStatus("lost");
    };
  }

  send(msg: ClientMsg) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  private welcomed = false;
  private failedBeforeWelcome = 0;

  close() {
    this.closedByUser = true;
    clearTimeout(this.retryTimer);
    clearTimeout(this.handshake);
    window.removeEventListener("online", this.online);
    window.removeEventListener("offline", this.offline);
    document.removeEventListener("visibilitychange", this.visible);
    this.ws?.close(1000);
  }
}

/** 友達に送る招待リンク。ブラウザ版のページ(中継サーバーが配っている)を部屋コードつきで開く */
export function inviteUrl(code: string): string {
  // 部屋がある中継サーバーがそのままブラウザ版のページも配っているので、そこを開いてもらう
  // (サーバー設定で別の中継サーバーを選んでいても、招待された人が同じ部屋に入れるように)
  const base = getServerUrl();
  return `${base}/?room=${encodeURIComponent(code)}`;
}
