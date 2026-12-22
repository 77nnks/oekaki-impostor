// Cloudflare Worker: 部屋コードの発行と、部屋(Durable Object)へのWebSocket中継
import { DurableObject } from "cloudflare:workers";
import { PROTOCOL_VERSION, type ClientMsg, type ServerMsg } from "../../shared/src/protocol";
import { DEFAULT_RULES, FAST_RULES, Game, type LobbyMemo } from "./game/game";
import { checkProtocol } from "./game/version";
import { artKey, attachColorMaps, parseArtPath } from "../../shared/src/art";
import artColors from "../../shared/src/art-colors.json";

attachColorMaps(artColors);

export interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  ART: R2Bucket;
  CF_VERSION_METADATA: WorkerVersionMetadata;
  /** "1" なら速い進行(開発・自動テスト用。npm run dev:server で付く) */
  FAST_RULES?: string;
}

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // 見間違えやすい I と O は使わない

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...CORS } });
}

function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return [...bytes].map((b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { headers: CORS });

    if (url.pathname === "/") return json({ ok: true, name: "oekaki-impostor" });
    if (url.pathname === "/health") {
      const response = json({ ok: true, name: "oekaki-impostor", version: env.CF_VERSION_METADATA.id, protocol: PROTOCOL_VERSION });
      response.headers.set("Cache-Control", "no-store");
      return response;
    }

    // お題のイラストを配る。同じ id の絵は差し替えないので長くキャッシュしてよい
    if (request.method === "GET" && url.pathname.startsWith("/art/")) {
      return serveArt(request, env, url.pathname);
    }

    // 部屋を作る
    if (url.pathname === "/rooms" && request.method === "POST") {
      for (let i = 0; i < 10; i++) {
        const code = randomCode();
        const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
        if (await stub.claim(code)) return json({ code });
      }
      return json({ error: "部屋コードを作れませんでした。もう一度試してください" }, 503);
    }

    // 部屋に入る(WebSocket)
    const m = url.pathname.match(/^\/rooms\/([A-Za-z]{4})\/ws$/);
    if (m) {
      if (request.headers.get("Upgrade") !== "websocket") return json({ error: "WebSocketで接続してください" }, 426);
      const code = m[1].toUpperCase();
      const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
      return stub.fetch(request);
    }

    return json({ error: "not found" }, 404);
  },
} satisfies ExportedHandler<Env>;

async function serveArt(request: Request, env: Env, pathname: string): Promise<Response> {
  const id = parseArtPath(pathname);
  if (!id) return json({ error: "not found" }, 404);
  // まず Cloudflare のキャッシュを見る(R2 の読み出し回数を減らす)
  const cache = caches.default;
  const cacheKey = new Request(new URL(pathname, request.url).toString(), { method: "GET" });
  const cached = await cache.match(cacheKey);
  if (cached) return cached;
  const obj = await env.ART.get(artKey(id));
  if (!obj) return json({ error: "その絵は見つかりません" }, 404);
  const response = new Response(obj.body, {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "public, max-age=31536000, immutable",
      ETag: obj.httpEtag,
      ...CORS,
    },
  });
  await cache.put(cacheKey, response.clone());
  return response;
}

const ROOM_TTL_MS = 6 * 60 * 60 * 1000; // 使われなくなった部屋コードは6時間で再利用できる

export class Room extends DurableObject<Env> {
  private game: Game | null = null;
  private sockets = new Map<WebSocket, string | null>(); // socket → playerId

  /** 部屋コードを確保する。すでに使用中なら false */
  async claim(code: string): Promise<boolean> {
    const existing = await this.ctx.storage.get<{ code: string; createdAt: number }>("room");
    if (existing && (this.sockets.size > 0 || Date.now() - existing.createdAt < ROOM_TTL_MS)) return false;
    await this.ctx.storage.delete("lobby");
    await this.ctx.storage.put("room", { code, createdAt: Date.now() });
    this.game = null;
    return true;
  }

  async fetch(request: Request): Promise<Response> {
    const info = await this.ctx.storage.get<{ code: string }>("room");
    if (!info) return json({ error: "その部屋コードは見つかりません" }, 404);
    if (!this.game) {
      // 全員の通信が切れて部屋が片付いた後でも、待合室の設定と部屋主を引き継ぐ
      const memo = await this.ctx.storage.get<LobbyMemo>("lobby");
      if (!this.game) {
        this.game = this.createGame(info.code);
        if (memo) this.game.restore(memo);
      }
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();
    this.sockets.set(server, null);

    server.addEventListener("message", (ev) => {
      let msg: ClientMsg;
      try {
        msg = JSON.parse(typeof ev.data === "string" ? ev.data : new TextDecoder().decode(ev.data));
      } catch {
        return;
      }
      const game = this.game!;
      const playerId = this.sockets.get(server);
      if (msg.t === "hello") {
        if (playerId) return;
        // アプリと中継サーバーの版が合わなければ、部屋に入れずに理由を返す
        const mismatch = checkProtocol(msg.protocol);
        if (mismatch) {
          server.send(JSON.stringify({ t: "error", message: mismatch.message, update: mismatch.update } satisfies ServerMsg));
          server.close(4002, "version");
          this.sockets.delete(server);
          return;
        }
        // 同じプレイヤーIDの古い接続があれば閉じる(再接続)
        if (msg.playerId) {
          for (const [ws, id] of this.sockets) {
            if (id === msg.playerId && ws !== server) {
              this.sockets.delete(ws);
              try {
                ws.close(4000, "replaced");
              } catch {}
            }
          }
        }
        const res = game.join(String(msg.name ?? ""), msg.playerId, false, msg.avatar);
        if (typeof res !== "string") {
          server.send(JSON.stringify({ t: "error", message: res.error } satisfies ServerMsg));
          server.close(4001, "rejected");
          this.sockets.delete(server);
          return;
        }
        this.sockets.set(server, res);
        game.resendState(res);
        return;
      }
      if (playerId) game.handle(playerId, msg);
    });

    const onClose = (left: boolean) => {
      const playerId = this.sockets.get(server);
      if (!this.sockets.has(server)) return;
      this.sockets.delete(server);
      if (playerId && ![...this.sockets.values()].includes(playerId)) this.game?.leave(playerId, left);
    };
    // 「退出」はコード1000で閉じる(古いアプリは番号なし=1005)。それ以外は通信が切れたとみなす
    server.addEventListener("close", (ev) => onClose(ev.code === 1000 || ev.code === 1005));
    server.addEventListener("error", () => onClose(false));

    return new Response(null, { status: 101, webSocket: client });
  }

  private createGame(code: string): Game {
    return new Game(code, {
      send: (playerId, msg) => {
        const data = JSON.stringify(msg);
        for (const [ws, id] of this.sockets) {
          if (id === playerId) {
            try {
              ws.send(data);
            } catch {}
          }
        }
      },
      now: () => Date.now(),
      setTimer: (ms, fn) => {
        const h = setTimeout(fn, ms);
        return () => clearTimeout(h);
      },
      rng: Math.random,
      newId: () => crypto.randomUUID(),
      saveLobby: (memo) => void this.ctx.storage.put("lobby", memo),
    }, this.env.FAST_RULES === "1" ? FAST_RULES : DEFAULT_RULES);
  }
}
