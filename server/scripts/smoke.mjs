// 動いている中継サーバーに人数分のボットで接続し、部屋作成から結果まで自動で進める確認用スクリプト
// 使い方: node server/scripts/smoke.mjs [http://localhost:8787] [人数(2〜4、既定3)]
// 中継サーバーは速い進行(npm run dev:server)で起動しておく。
import assert from "node:assert/strict";

const base = process.argv[2] ?? "http://localhost:8787";
const count = Number(process.argv[3] ?? 3);
// 通信の版はサーバーの /health から受け取る(版が合わないと部屋に入れない)
const { protocol } = await (await fetch(`${base}/health`)).json();
assert.equal(typeof protocol, "number", "/health が通信の版を返していません");

function bot(name, code) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${base.replace(/^http/, "ws")}/rooms/${code}/ws`);
    const p = { name, ws, id: null, phases: [] };
    p.done = new Promise((res) => (p.finish = res));
    ws.onopen = () => ws.send(JSON.stringify({ t: "hello", name, protocol }));
    ws.onerror = reject;
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.t === "error") reject(new Error(`[${name}] ${m.message}`));
      if (m.t === "welcome") {
        p.id = m.playerId;
        resolve(p);
      }
      if (m.t === "room" && p.phases.at(-1) !== m.phase.kind) p.phases.push(m.phase.kind);
      // 描く番では線を1本描き、見つける番では見送る
      if (m.t === "room" && m.phase.kind === "playing") {
        const ph = m.phase;
        const key = `${ph.round}-${ph.cycle}-${ph.step}`;
        if (key !== p.lastKey) {
          p.lastKey = key;
          if (ph.step === "draw" && ph.drawerId === p.id) {
            ws.send(JSON.stringify({ t: "stroke", stroke: { color: ph.palette[0], brush: "pen", size: 2, points: [300, 300, 1000, 320] } }));
          }
          if (ph.step === "reveal" && ph.drawerId !== p.id) ws.send(JSON.stringify({ t: "pass" }));
        }
      }
      if (m.t === "strokes" && m.strokes.length) p.sawStrokes = true;
      if (m.t === "judge") p.judges = (p.judges ?? 0) + 1;
      if (m.t === "finale") p.finish(m.result);
    };
  });
}

setTimeout(() => {
  console.error("通信テストがタイムアウトしました");
  process.exit(1);
}, 180_000).unref();

const res = await fetch(`${base}/rooms`, { method: "POST" });
assert.ok(res.ok, `部屋の作成に失敗しました (HTTP ${res.status})`);
const { code } = await res.json();
console.log("部屋コード", code, "/ 人数", count);
const bots = [];
for (let i = 0; i < count; i++) bots.push(await bot(`ボット${i + 1}`, code));
bots[0].ws.send(JSON.stringify({ t: "start" }));
const results = await Promise.all(bots.map((b) => b.done));
for (const b of bots) assert.ok(b.phases.includes("playing"), `${b.name} に対戦中の画面が届く`);
for (const r of results) assert.equal(r.scores.length, count, "結果に全員が並ぶ");
for (const b of bots) assert.ok(b.sawStrokes, `${b.name} に公開で線が届く`);
for (const b of bots) assert.ok(b.judges > 0, `${b.name} に判定が届く`);
assert.ok(results[0].scores.every((s) => s.score > 0), "見送られた描く人はみな点が入る");
for (const r of results.slice(1)) assert.deepEqual(r, results[0], "全員に同じ結果が届く");
console.log("結果:", results[0].scores.map((s) => `${s.name} ${s.score}点`).join(", "));
for (const b of bots) b.ws.close();
process.exit(0);
