import {moment} from "../../shared/src/moments";
import { favorites } from "./party";
import { flyMaster } from "./master";
import { level } from "./bond";
import { myAvatar } from "./wardrobe";
import { bindZoom, zoomButtons } from "./zoom";
import { menuButton } from "./settings";
import { icon } from "./artwork";
import type { Avatar } from "../../shared/src/avatar";
import { portrait, type Mood } from "./portrait";
// 対戦中の画面(PC・スマホ共通。スマホでは style.css の .mobile で並びだけ変える): 覚える・描く・公開(指摘)・判定・答え合わせ。
// 段階が変わったときだけ画面を作り直し、それ以外(点数・残り秒・塗った量)は部分だけ書き換える
// (描いている途中の線や、選んだ色を消さないため)。
import type { Brush, BrushSize, ClientMsg, JudgeResult, PlayerInfo, RoundAnswer, ServerMsg, Stroke } from "../../shared/src/protocol";
import { MEDALS, REVIEW_MS, type Tap, cycleBrushes, STAMPS, STAMP_INTERVAL_MS } from "../../shared/src/protocol";
import { HIT_CELLS, GRID_COLUMNS, ART_HEIGHT, ART_WIDTH } from "../../shared/src/art";
import { drawEraserTrail, drawStroke, drawStrokes, loadArt } from "./paint";
import { bindReplay, replayControls } from "./replay";
import { STEP_IMAGES } from "./guide";
import { isMuted, sound, cheer, sfx, setTension } from "./sound";
import { BRUSH_RADII } from "../../shared/src/protocol";
import { MODE } from "../../shared/src/modes";

type Room = Extract<ServerMsg, { t: "room" }>;
type Playing = Extract<Room["phase"], { kind: "playing" }>;

const BRUSH_NAMES: Record<Brush, string> = { pen: "ペン", marker: "マーカー", watercolor: "水彩(にじむ)", pencil: "鉛筆(かすれ)", spray: "スプレー", eraser: "消しゴム" };
const SIZE_NAMES = ["細", "中", "太"];

export const play = {
  round: -1,
  /** 線(描く人は自分の線、見つける人は公開で受け取った線) */
  strokes: [] as Stroke[],
  /** この回の加筆を始めたときの線の数(取り消しはここまで) */
  cycleStart: 0,
  /** 前の回までの、各回の始まりの位置(消しゴムを回ごとに効かせるため) */
  starts: [] as number[],
  mission: "",
  bonus: 0,
  cyclePoints: 0,
  /** 線をまとめて受け取った直後(再接続など)。次の drawn で「この回の線」の境目を合わせる */
  syncCycleStart: false,
  judge: null as JudgeResult | null,
  answer: null as RoundAnswer | null,
  taps: [] as Tap[],
  acted: false,
  color: 0,
  brush: "pen" as Brush,
  size: 1 as BrushSize,
  /** 自分のID(判定の音を決めるため) */
  me: null as string | null,
  /** 最後に表示した残り秒(秒読みの音を1秒に1回だけ鳴らすため) */
  lastSecs: -1,
  /** 見つける人のメモ: 覚える時間に付けた印(自分にだけ見える。ラウンドごとに消す) */
  memos: [] as { x: number; y: number }[],
  memoRound: -1,
  /** 1人モード(スタンプは折りたたみ表示) */
  solo: false,
  /** 最後にスタンプを送った時刻(連打よけ。サーバーでも同じ間隔で止める) */
  lastStampAt: 0,
};

export function setSoloMode(solo: boolean) {
  play.solo = solo;
}

// ボタンの記号とアバターの飾りは STAMPS と同じ順番。
const stampIcons = ["!?","★","？","♪","泣","✦","↑","♫","👏","Z","✋","☄"];
const sparks = ["！","★","？","✧","💧","✦","✧","♪","✦","Z","★","✦"];

const recent=new Map<number,Map<string,number>>();
export function showStamp(name: string, stamp: number, avatar?: Avatar, sender=name) {
  const text = STAMPS[stamp];
  if (!text || !sound.stamps) return;
  let layer = document.querySelector<HTMLElement>(".stamp-layer");
  if (!layer) {
    layer = document.createElement("div");
    layer.className = "stamp-layer";
    layer.setAttribute("role", "status");
    (document.querySelector(".party-panel[open]")??document.body).append(layer);
  }
  const el = document.createElement("div");
  el.className = "stamp-pop";
  el.dataset.stamp = String(stamp);
  const moods: Mood[] = ["shock", "happy", "focus", "proud", "sad", "happy", "happy","proud","happy","sad","happy","shock"];
  el.innerHTML = `${avatar ? portrait(avatar, moods[stamp]) : ""}<b>${esc(text)}</b><span>${esc(name)}</span>`;
  const spark = sparks[stamp];
  el.insertAdjacentHTML("beforeend", `<div class="stamp-sparks" aria-hidden="true"><i>${spark}</i><i>${spark}</i><i>${spark}</i></div>`);
  if (layer.childElementCount >= 3) layer.firstElementChild?.remove();
  layer.append(el);
  const times=recent.get(stamp)??new Map<string,number>();
  recent.set(stamp,times);
  const now=performance.now();
  for(const [id,time] of times) if(now-time>2200) times.delete(id);
  times.set(sender,now);
  if(times.size>=2) {
    const combo=document.createElement("strong");
    combo.className="stamp-combo";
    combo.textContent=`${stamp===10?"ハイタッチ成立！":stamp===8?"拍手喝采！":stamp===7?"みんなでダンス！":"息ぴったり！"} ×${times.size}`;
    el.append(combo);
  }
  if (stamp === 11) flyMaster();
  cheer(stamp, text, avatar?.body);
  setTimeout(() => el.remove(), 2600);
}

let forecast: { round:number; cycle:number; hidden:boolean } | undefined;
function stampBar(ph: Playing): string {
  const full = ph.step==="draw" || ph.step==="memorize" || play.solo;
  const picks=favorites();
  const visible=full?picks:picks.filter(i=>i!==11).slice(0,6);
  const buttons = [...visible,...STAMPS.map((_,i)=>i).filter(i=>!visible.includes(i))].map((i,position) => {
    const s=STAMPS[i];
    if (i !== 11 && (position>=6 && !full || i === 10 && level(myAvatar().body)<2)) return "";
    return `<button class="stamp" data-i="${i}"><span aria-hidden="true">${stampIcons[i]}</span>${esc(s)}</button>`;
  }).join("");
  if (full) return `<details class="reactions"><summary>スタンプ</summary><div class="choices">${buttons}</div></details>`;
  return `<div class="stamp-bar"><span class="cyc-label">${ph.step==="roundEnd" && sound.stamps?"絵をタップで応援":"スタンプ"}</span>${buttons}</div>`;
}

/** メモの印は1ラウンドに3つまで */
export const MAX_MEMOS = 3;
/** この距離より近くを押したら、その印を消す */
const MEMO_HIT = 50;

function memosFor(ph: Playing) {
  if (play.memoRound !== ph.round) {
    play.memoRound = ph.round;
    play.memos = [];
  }
  return play.memos;
}

/** 画面を作り直すたびに、前の画面のキー操作を外す */
let keys: AbortController | null = null;

/** 対戦が終わったら手元の状態を捨てる(次の対戦に持ち越さない) */
export function resetPlay() {
  forecast=undefined;
  recent.clear();
  keys?.abort();
  play.round = -1;
  play.strokes = [];
  play.starts = [];
  play.judge = null;
  play.answer = null;
  play.cyclePoints = 0;
  play.memos = []; // メモの印を次の対戦に持ち越さない
  play.memoRound = -1;
  setTension(false);
}

/** 段階が変わったら画面を作り直す目印 */
export function playKey(ph: Playing): string {
  return `${ph.round}-${ph.cycle}-${ph.step}-${ph.ready ? "ready" : ""}`;
}

/** 段階が変わったときに呼ぶ(ラウンドや回の始まりで手元の状態を整える) */
export function enterStep(ph: Playing) {
  if (ph.round !== play.round) {
    play.round = ph.round;
    play.strokes = [];
    play.starts = [];
    play.judge = null;
    play.answer = null;
  }
  if (ph.step === "draw" && !ph.ready) {
    play.cycleStart = play.strokes.length;
    play.mission = "";
    play.bonus = 0;
    play.cyclePoints = 0;
    play.syncCycleStart = false;
  }
  if (ph.step === "reveal") {
    play.taps = [];
    play.acted = false;
  }
  if (play.color >= ph.palette.length) play.color = 0;
  play.lastSecs = -1;
  // 場面ごとの音: 描く番は自分が描くかどうかで変え、公開中は BGM を絞る(判定の音は判定を受け取ったときに鳴らす)
  setTension(ph.step === "reveal");
  if (ph.step === "draw" && !ph.ready) (ph.simultaneous || ph.drawerId === play.me ? sfx.drawTurn : sfx.watchTurn)();
  else if (ph.step === "reveal") sfx.curtain();
  else if (ph.step !== "judge") sfx.step();
}

/** 対戦中のメッセージ。画面の作り直しが要るなら true */
export function onPlayMsg(msg: ServerMsg): boolean {
  switch (msg.t) {
    case "myTap":
      play.taps = msg.taps;
      play.acted = msg.acted;
      return true;
    case "strokes":
      if (msg.round !== play.round) {
        play.round = msg.round;
        play.judge = null;
      }
      play.strokes = [...msg.strokes]; // 手元で足し引きするので、受け取った配列とは別にする
      play.starts = [...msg.cycleStarts];
      play.cycleStart = Math.min(play.cycleStart, play.strokes.length);
      play.syncCycleStart = true;
      return true;
    case "drawn":
      play.mission = msg.mission ?? "";
      play.bonus = msg.bonus;
      play.cyclePoints = msg.cyclePoints;
      if (play.syncCycleStart) {
        // 再接続で線を受け取り直したときは、サーバーが数えた「この回の線の数」から境目を戻す
        play.cycleStart = Math.max(0, play.strokes.length - msg.totalStrokes);
        play.syncCycleStart = false;
      }
      return false;
    case "judge": {
      play.judge = msg.result;
      // 自分に関係する結果を音で知らせる(見つける人: 当たり/はずれ、描く人: ばれた/ばれなかった)
      const mine = msg.result.finds.find(f=>f.playerId===play.me && f.hit)
        ?? msg.result.finds.find(f=>f.playerId===play.me && !f.alreadyFound)
        ?? msg.result.finds.find(f=>f.playerId===play.me);
      // 短いドラムロールのあとに結果の音を鳴らす
      const at = .55;
      if (msg.result.finds.length) sfx.roll();
      if (mine && (mine.alreadyFound || !mine.tap)) setTimeout(sfx.step, at * 1000);
      else if (mine?.tap) mine.hit ? sfx.good(at) : sfx.bad(at);
      else if (!mine && msg.result.finds.length) msg.result.forfeitedCycles.length ? sfx.bad(at) : sfx.escape(at);
      return true;
    }
    case "answer":
      play.answer = msg.answer;
      return true;
  }
  return false;
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function chips(room: Room, myId: string | null): string {
  const ph = room.phase;
  function reaction(id: string, avatar: Avatar) {
    let mood: Mood = "idle";
    let prop = "";
    if (ph.kind === "playing") {
      if (ph.step === "memorize") {
        mood = "focus";
        prop = "lens";
      } else if (ph.step === "draw" && ph.drawerId === id) {
        prop = "brush";
        mood = "focus";
      } else if(ph.step==="reveal"){
        if(id===ph.drawerId)mood="shock";
        else if(ph.acted.includes(id))mood="happy";
        else {mood="focus";prop="lens"}
      } else if(ph.step==="roundEnd" && play.answer){
        const a=play.answer;
        if(id===a.drawerId)mood=a.foundRegions.length?"shock":a.cycles.some(c=>c.points)?"proud":"idle";
        else if(a.judges.some(j=>j.finds.some(f=>f.playerId===id && f.hit)))mood="proud";
      } else if (ph.step === "judge" && play.judge) {
        const mine = play.judge.finds.find(f=>f.playerId===id && f.hit) ?? play.judge.finds.find(f=>f.playerId===id);
        if (id === ph.drawerId) mood = play.judge.forfeitedCycles.length ? "shock" : "proud";
        else if (mine?.tap && !mine.alreadyFound) mood = mine.hit ? "happy" : "sad";
      }
    }
    return portrait(avatar, mood, prop);
  }
  const players = room.players
    .map((p) => `<span class="chip${p.id === myId ? " me" : ""}${p.connected ? "" : " off"}">${reaction(p.id, p.avatar)}<span class="chip-name">${esc(p.name)}${p.id === myId ? '<span class="chip-you">(あなた)</span>' : ""}</span> <span class="chip-score"><b class="pts" data-id="${esc(p.id)}">${p.score}</b>点</span></span>`)
    .join("");
  return players + `<span class="watch-slot">${watchChip(room)}</span>`;
}

function watchChip(room: Room): string {
  return room.watchers.length
    ? `<span class="chip watch" title="${esc(room.watchers.map((w) => w.name).join("、"))}">👀 観戦 ${room.watchers.length}人</span>`
    : "";
}

/** 自分が観戦中か(始まった部屋に入った人) */
function watching(room: Room, myId: string | null): boolean {
  return !room.players.some((p) => p.id === myId);
}

function cyclesBar(ph: Playing): string {
  return Array.from({ length: ph.cycles }, (_, i) => {
    const cls = i < ph.cycle || (i === ph.cycle && (ph.step === "judge" || ph.step === "roundEnd")) ? "done" : i === ph.cycle && ph.step !== "memorize" ? "now" : "";
    const label = i < ph.cycle ? `公開${i + 1} 済み` : i === ph.cycle && ph.step === "draw" ? `加筆中 → 公開${i + 1}` : `公開${i + 1}`;
    return `<div class="cyc ${cls}" title="${label}">${ph.cycles > 5 ? i + 1 : label}</div>`;
  }).join("");
}

export function playHtml(room: Room, myId: string | null, secs: number): string {
  const ph = room.phase as Playing;
  const drawer = room.players.find((p) => p.id === ph.drawerId);
  const amDrawer = ph.drawerId === myId;
  const watcher = watching(room, myId);
  const boost = room.settings.lastBoost && ph.cycle + 1 === ph.cycles && ph.step !== "memorize" && ph.step !== "roundEnd";
  const role = amDrawer
    ? `<span class="role draw">${ph.step === "draw" && play.mission ? "秘密：" + esc(play.mission) : "あなたは描く番"}</span>`
    : watcher
      ? `<span class="role watch">観戦中</span>`
      : `<span class="role find">あなたは見つける番</span>`;
  const dark = !amDrawer && ph.step !== "memorize" && ph.step !== "roundEnd";
  const head = `<header class="play-head">
      <span class="logo">お絵描きインポスター</span>
      <span class="badge">${ph.simultaneous ? "全員で同時加筆" : boost ? `最終回 ×1.5 ・ ${ph.cycle + 1}/${ph.cycles}` : `ラウンド ${ph.round + 1} / ${ph.rounds}${ph.step === "memorize" || ph.step === "roundEnd" ? "" : ` ・ 公開 ${ph.cycle + 1} / ${ph.cycles}`}`}</span>
      ${ph.step === "roundEnd" ? `<span class="role end">${play.answer?.mission ? "お題：" + esc(play.answer.mission) : "答え合わせ"}</span>` : role}
      <span class="grow"></span>
      <div class="members">${chips(room, myId)}</div>
      ${menuButton}<button class="mute help" aria-label="すべての音" aria-pressed="${!isMuted()}" title="すべての音のオン/オフ">${icon(isMuted() ? "silent" : "sound")}</button>
      <button class="open-howto help" aria-label="遊び方">?</button>
      <button class="leave-game">退出</button>
    </header>`;
  const timer = `<div class="timer-box"><b class="secs">${secs}</b><span>${timerLabel(ph, amDrawer)}</span></div>`;
  const avatar = room.players.find(p=>p.id===myId)?.avatar;
  const compact = ph.step === "draw" || ph.step === "memorize" || play.solo;
  const showFound = ph.step === "reveal" || ph.step === "judge" || (amDrawer && ph.step === "draw");
  const marks = showFound && ph.foundMarks?.length ? `
    <svg class="found-marks" viewBox="0 0 ${ART_WIDTH} ${ART_HEIGHT}" role="img" aria-label="緑のチェックは発見済みの場所">
      ${ph.foundMarks.map(({x,y}) => `
        <g transform="translate(${x} ${y})">
          <circle r="36" fill="none" stroke="white" stroke-width="10"/>
          <circle r="36" fill="none" stroke="#08765d" stroke-width="6"/>
          <g transform="translate(${x > ART_WIDTH-60 ? -28 : 28} ${y < 60 ? 28 : -28})">
            <circle r="23" fill="#08765d" stroke="white" stroke-width="4"/>
            <path d="M-11 0l8 8 15-17" fill="none" stroke="white" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
          </g>
        </g>`).join("")}
    </svg>` : "";
  const stage = `<div class="stage">
      ${amDrawer || ph.step !== "draw" ? `<div class="loading-pet art-loading" role="status">${portrait(myAvatar(),"focus")}絵を準備中…</div>` : ""}
      <div class="viewport">
      <canvas class="art" width="${ART_WIDTH}" height="${ART_HEIGHT}"></canvas>
      ${marks}
      <canvas class="ink" width="${ART_WIDTH}" height="${ART_HEIGHT}"></canvas>
      </div>
      ${amDrawer || ph.step !== "draw" ? zoomButtons : ""}
      ${compact ? stampBar(ph) : ""}
      ${!amDrawer && ph.step === "draw" ? `<div class="curtain">${avatar?portrait(avatar,"focus"):""}<button class="catch-star" title="星をタップして集めよう">★ 星あつめ 0</button><p>${ph.simultaneous ? "全員が加筆中です" : esc(drawer?.name ?? "") + "さんが描き足しています…"}</p>${!ph.simultaneous && !play.solo && !watching(room,myId)?'<div class="forecast">今回の予想 <button>逃げ切る</button> <button>見破られる</button></div>':""}</div>` : ""}
      ${timer}
      ${ph.ready ? "" : stepBanner(ph, amDrawer, drawer, room.settings.mode)}
      ${ph.step === "judge" ? judgeOverlay(room, myId, amDrawer) : ""}
      ${ph.step === "roundEnd" ? `<div class="answer-label">${esc(drawer?.name ?? "")}さんの加筆をすべて表示</div>` : ""}
    </div>`;
  return `<div class="room playing step-${ph.step} ${amDrawer ? "drawer" : "finder"}${dark ? " dark" : ""}">
    ${head}
    <div class="play-body">${stage}<aside class="side">${side(room, ph, amDrawer, drawer, myId)}</aside></div>
    <footer class="cycles"><span class="cyc-label">このラウンド</span>${cyclesBar(ph)}</footer>
    ${compact ? "" : stampBar(ph)}
  </div>`;
}

/** 段階が変わったときに大きく出す案内(数秒で消える) */
function stepBanner(ph: Playing, amDrawer: boolean, drawer: PlayerInfo | undefined, mode: number): string {
  const who = drawer ? esc(drawer.name) + "さん" : "誰か";
  let b: { img: string; title: string; sub: string } | null = null;
  switch (ph.step) {
    case "memorize":
      b = amDrawer
        ? { img: STEP_IMAGES.draw, title: mode !== MODE.classic ? "あなたの作品！" : "あなたが描く番!", sub: "いまみんながこの絵を覚えています" }
        : { img: STEP_IMAGES.memorize, title: "この絵を覚えて!", sub: mode !== MODE.classic ? `${who}の加筆を見つけよう` : `${who}がこのあと描き足します` };
      break;
    case "draw":
      if (!amDrawer) return ""; // 幕に同じ案内がある。重ねると「今回の予想」のボタンを隠してしまう
      b = { img: STEP_IMAGES.draw, title: "こっそり描き足そう!", sub: "広く目立つ色ほど高得点！" };
      break;
    case "reveal":
      b = amDrawer
        ? { img: STEP_IMAGES.find, title: "公開中…", sub: "ばれないことを祈ろう" }
        : { img: STEP_IMAGES.find, title: "変わった所を探せ!", sub: "タップで指摘・同じ丸を押すと解除" };
      break;
    case "roundEnd":
      return ""; // 再生中の絵を案内で隠さない
  }
  if (!b) return "";
  return `<div class="step-banner"><img src="${b.img}" alt="" draggable="false"><div><b>${b.title}</b><span>${b.sub}</span></div></div>`;
}

/** 絵つきの説明カード */
function guideCard(img: string, title: string, body: string): string {
  return `<div class="card guide-card"><img src="${img}" alt="" draggable="false"><div><h3>${title}</h3><p>${body}</p></div></div>`;
}

function timerLabel(ph: Playing, amDrawer: boolean): string {
  switch (ph.step) {
    case "memorize":
      return amDrawer ? "秒で描き始め" : "秒で絵が隠れます";
    case "draw":
      return "秒で公開";
    case "reveal":
      return amDrawer ? "秒 公開中" : "秒で自動確定";
    case "judge":
      return "秒で次へ";
    case "roundEnd":
      return ph.round + 1 < ph.rounds ? "秒で次のラウンド" : "秒で結果発表";
  }
}

function side(room: Room, ph: Playing, amDrawer: boolean, drawer: PlayerInfo | undefined, myId: string | null): string {
  if (ph.ready) return '<p class="acted">提出しました！<br>みんなが描き終わるまで待とう</p>';
  if (ph.step === "roundEnd") return answerSide(room, ph, myId);
  if (watching(room, myId)) {
    return `<div class="card watch-card"><h3>👀 観戦中</h3><p>この試合は見るだけです。結果のあと部屋主が待合室に戻すと、次の試合から参加できます。</p><p>公開・判定・答え合わせの間はスタンプを送れます。</p></div>
      ${ph.step === "reveal" ? actedCard(room, ph) : ""}`;
  }
  if (ph.step === "memorize") {
    if (room.settings.mode !== MODE.classic && amDrawer) return guideCard(STEP_IMAGES.draw, "あなたの作品です", "みんなが元の絵を覚えています。どこに描いたかはまだ秘密！");
    return amDrawer
      ? guideCard(STEP_IMAGES.draw, "これから描き足す絵です", "ほかの人がこの絵を覚えています。加筆が始まったら、パレットの色でこっそり描き足しましょう。広く、背景と違う色で描くほど高得点ですが、見つかりやすくなります。")
      : `${guideCard(STEP_IMAGES.memorize, "この絵を覚えてください", room.settings.mode !== MODE.classic ? "次は加筆後の絵です。変わった場所を探そう！" : `${esc(drawer?.name ?? "")}さんがこの絵にこっそり描き足します。あとで少しだけ見せるので、変わった所を見つけてください。`)}
        <div class="card memo-card"><h3>メモ <span class="memo-num"><span class="memo-count">${memosFor(ph).length}</span> / ${MAX_MEMOS}</span></h3><p>描き足されそうな所を押すと、自分にだけ見える<b>印</b>を付けられます。公開のときに印が出るので、見比べに使えます(もう一度押すと消えます)。</p></div>`;
  }
  if (amDrawer && ph.step === "reveal") return `<p class="acted">みんなが探しています…</p>${actedCard(room, ph)}`;
  if (amDrawer) return drawerSide(room, ph);
  if (ph.step === "reveal") {
    const guess = room.settings.mode === MODE.guessDrawer ? `<select class="guess" aria-label="描いた人を予想">
      <option disabled ${ph.myGuess ? "" : "selected"}>誰が描いた？（指摘前に選択）</option>
      ${room.players.filter(p => p.id !== myId).map(p => `<option value="${esc(p.id)}" ${ph.myGuess === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select>` : "";
    return `${guess}${guideCard(STEP_IMAGES.find, "タップで指摘", `○はドラッグで移動、再タップで解除。時間切れで一括判定。<br>当たり: +${room.settings.lastBoost && ph.cycle + 1 === ph.cycles ? 45 : 30}点 / はずれ: -15点<br>見送り・発見済み・重複: ±0${memosFor(ph).length ? "<br>黄色の点線 = 自分のメモ" : ""}`)}
      ${
        play.acted
          ? `<p class="acted">${play.taps.length ? play.taps.length+"か所を確定しました" : "今回は見送りました"}。結果を待っています</p>`
          : `<div class="tap-tools">
               <strong aria-live="polite" class="tap-count"></strong>
               <button class="tap-undo">↶ 1つ戻す</button>
             </div>
             <button class="tap-confirm primary big">探索を終了</button>
             <button class="tap-pass big">今回は見送る</button>`
      }
      ${actedCard(room, ph)}`;
  }
  if (ph.step === "draw") return `<div class="card"><h3>待っています</h3><p>まもなく描き足した絵が公開されます。覚えた絵を思い出しておこう。</p></div>`;
  return "";
}

function drawerSide(room: Room, ph: Playing): string {
  const colors = ph.palette
    .map((c, i) => `<button class="color${i === play.color ? " on" : ""}" data-i="${i}" style="background:${c}" aria-label="色${i + 1}" aria-pressed="${i === play.color}"></button>`)
    .join("");
  const allowed = cycleBrushes(room.settings.rotateTools, ph.cycle);
  if (!allowed.includes(play.brush)) play.brush = allowed[0];
  const brushes = allowed.map((b) => `<button class="brush${b === play.brush ? " on" : ""}" data-b="${b}" aria-pressed="${b === play.brush}">${icon(b)}${BRUSH_NAMES[b]}</button>`).join("");
  const sizes = [0, 1, 2].map((s) => `<button class="size${s === play.size ? " on" : ""}" data-s="${s}" aria-label="${SIZE_NAMES[s]}" aria-pressed="${s === play.size}"><span style="width:${[6, 12, 22][s]}px;height:${[6, 12, 22][s]}px"></span></button>`).join("");
  const canDraw = ph.step === "draw";
  return `<div class="tools${canDraw ? "" : " idle"}">
      <h4>${icon("palette")} パレット　${ph.palette.length}色</h4><div class="colors">${colors}</div>
      <h4>筆のタイプ</h4><div class="brushes">${brushes}</div>
      <h4>太さ</h4><div class="sizes">${sizes}</div>
      ${canDraw ? `<div class="extras">
        <select class="shape" aria-label="線の形"><option value="free">自由線</option><option value="line">直線</option><option value="circle">円</option></select>
        <select class="opacity" aria-label="濃さ"><option value="100">100%</option><option value="85">85%</option><option value="70">70%</option></select>
        <button class="sample" aria-pressed="false" title="絵を押して近いパレット色を選択">スポイト</button>
        <button class="redo" disabled>やり直す</button></div>` : ""}
      <div class="row"><button class="undo"${canDraw ? "" : " disabled"}>ひとつ戻す</button><button class="clear"${canDraw ? "" : " disabled"}>この回を全部消す</button></div>
    </div>
    <div class="card gain"><div class="sub">成功時の点 <span class="bonus">${bonusText()}</span></div><div class="big-pts">+<b class="drawn-points">${play.cyclePoints}</b>点</div>
      <div class="sub">広く目立つ加筆にボーナス。見つかった部分だけ没収</div></div>
    ${canDraw && room.settings.quick ? `<button class="finish-draw primary">${ph.simultaneous ? "描き終わった ・ 提出" : "描き終わった ・ 公開する"}</button>` : ""}`;
}

/** 公開中に、見つける人それぞれが指摘を済ませたか(どこを指したかは出さない) */
function actedCard(room: Room, ph: Playing): string {
  if (room.settings.mode === MODE.guessDrawer) return "";
  return `<div class="card acted-card"><div class="sub">見つける人</div><ul class="acted-list">${actedRows(room, ph)}</ul>
    <div class="sub">どこを指したかは公開が終わるまで見えません</div></div>`;
}

function actedRows(room: Room, ph: Playing): string {
  return room.players
    .filter((p) => p.id !== ph.drawerId)
    .map((p) => `<li><span>${esc(p.name)}</span><span class="${ph.acted.includes(p.id) ? "done" : "wait"}">${ph.acted.includes(p.id) ? "済み" : p.connected ? "考え中…" : "切断中"}</span></li>`)
    .join("");
}

/** 答え合わせ: 回ごとの結果と、このラウンドの点 */
function answerSide(room: Room, ph: Playing, myId: string | null): string {
  const a = play.answer;
  if (!a) return "";
  const chips = a.cycles
    .map((c, i) => {
      const label = `公開${i + 1} ${c.found ? (c.kept ? `一部見破られ +${c.kept}` : "見破られ ±0") : c.points ? `ばれず +${c.points}` : "±0"}`;
      return `<button class="cyc-chip ${c.found ? "found" : c.points ? "safe" : "none"}" title="${label}" aria-label="${label}">${a.cycles.length > 5 ? i + 1 : label}</button>`;
    })
    .join("");
  const rows = [...room.players]
    .sort((x, y) => y.score - x.score)
    .map((p) => {
      const d = a.deltas.find((x) => x.playerId === p.id)?.delta ?? 0;
      return `<tr class="${p.id === a.drawerId ? "drawer-row" : ""}"><td>${esc(p.name)}${p.id === a.drawerId ? " ✎" : ""}</td><td>${d >= 0 ? "+" : ""}${d}</td><td><b>${p.score}</b></td></tr>`;
    })
    .join("");
  const next = ph.round + 1 < ph.rounds ? room.players[(ph.round + 1) % room.players.length] : null;
  return `${replayControls()}<div class="cyc-chips${a.cycles.length > 5 ? " many" : ""}">${chips}</div>
    <table class="answer-table"><thead><tr><th>名前</th><th>今回</th><th>合計</th></tr></thead><tbody>${rows}</tbody></table>
    ${!play.solo && !watching(room,myId)
      ? `<div class="medal-row">${myId === a.drawerId?"":`<select aria-label="贈る賞" class="medal">${MEDALS.map((m,i)=>`<option value="${i}">${m}賞</option>`).join("")}</select><button class="like" ${ph.liked ? "disabled" : ""}>${ph.liked ? "♥ 投票しました" : "♡ 面白い！"}</button>`}<button class="skip-answer skip-all" title="全員で次へ">次へ</button></div>`
      : `<div class="card next-card">${next ? "次のラウンドに進みます。全員が1回ずつ描いたら試合終了です。" : "これで全員が描きました。まもなく結果発表です。"}</div>`}
    ${play.solo ? `<button class="skip-answer primary">${next ? "次のラウンドへ" : "結果を見る"}</button>` : ""}`;
}

function judgeOverlay(room: Room, myId: string | null, amDrawer: boolean): string {
  const j = play.judge;
  if (!j) return "";
  let title: string;
  let detail: string;
  if (amDrawer) {
    const lost = j.forfeitedCycles.length > 0;
    title = lost ? "見破られた!" : "ばれなかった!";
    detail = lost
      ? `${j.forfeitedCycles.map((c) => `公開${c + 1}`).join("・")}の発見分 −${j.cyclePoints-j.drawerGain}点 (差引 ${j.drawerGain >= 0 ? "+" : ""}${j.drawerGain}点)`
      : `この回の加筆で +${j.drawerGain}点`;
  } else if (watching(room, myId)) {
    const lost = j.forfeitedCycles.length > 0;
    title = lost ? "見破った人がいた!" : "だれも見破れず";
    detail = lost ? "描いた人の加筆が見つかりました" : "描いた人の加筆はばれませんでした";
  } else {
    const mine = j.finds.filter(f => f.playerId === myId && f.tap);
    const delta = mine.reduce((sum,f) => sum + f.delta, 0);
    const hits = mine.filter(f=>f.hit).length;
    title = !mine.length ? "見送り" : hits ? "見破った!" : mine.every(f=>f.alreadyFound) ? "発見済み" : "はずれ…";
    detail = !mine.length ? "今回は指摘しませんでした" : `${hits}か所発見 ・ ${delta >= 0 ? "+" : ""}${delta}点`;
  }
  const phase=room.phase;
  if(forecast && phase.kind==="playing" && forecast.round===phase.round && forecast.cycle===phase.cycle)
    detail+=forecast.hidden===!j.finds.some(f=>f.hit)?" ・ 予想的中！":" ・ 予想はずれ";
  const others = room.players
    .map(p => {
      const list = j.finds.filter(f=>f.playerId===p.id);
      if (!list.length) return "";
      const results = list.map(f=>!f.tap ? "見送り" : f.alreadyFound ? "–" : f.hit ? "○" : "×");
      return `<li>${esc(p.name)}: ${results.join("")}</li>`;
    })
    .join("");
  const headline=moment(j,room.players,phase.kind==="playing"?phase.drawerId:"");
  const perfect = headline && j.cyclePoints>0 && j.finds.every(f=>!f.hit);
  const success = amDrawer && j.drawerGain > 0 && !j.forfeitedCycles.length;
  const confetti = success ? `<div class="burst" aria-hidden="true">${Array.from({length:24}, (_,i) =>
    `<i style="--angle:${i*15}deg;--delay:${i%4*45}ms;--color:${["#ef685e","#39bfab","#ffcf37","#a880ef","#fff"][i%5]}"></i>`).join("")}</div>` : "";
  const author = room.phase.kind === "playing" ? room.phase.drawerId : "";
  const reveal = j.correctGuesses ? `<p>描いたのは ${esc(room.players.find(p => p.id === author)?.name ?? "")} さん！${myId && j.correctGuesses.includes(myId) ? " 推理正解！" : ""}</p>` : "";
  return `${confetti}<div class="judge-card${perfect?" perfect":""}">${headline?`<strong class="commentary">${esc(headline)}</strong>`:""}<h2 class="judge-title">${title}</h2>${reveal}<p>${esc(detail)}</p><ul>${others}</ul></div>`;
}

/** 部分だけの書き換え(段階が同じ間) */
export function updatePlay(root: HTMLElement, room: Room, secs: number) {
  // 観戦の人数は段階の途中でも変わるので、ここで書き換える(絵は作り直さない)
  const slot = root.querySelector(".watch-slot");
  if (slot) {
    const html = watchChip(room);
    if (slot.innerHTML !== html) slot.innerHTML = html;
  }
  for (const p of room.players) {
    const el = root.querySelector(`.pts[data-id="${CSS.escape(p.id)}"]`);
    if (el) el.textContent = String(p.score);
  }
  const s = root.querySelector(".secs");
  if (s) s.textContent = String(secs);
  // 残り3秒からは目立たせて、1秒ごとに音を鳴らす(判定・答え合わせの間は鳴らさない)
  const ph0 = room.phase;
  const counting = ph0.kind === "playing" && (ph0.step === "memorize" || ph0.step === "draw" || ph0.step === "reveal");
  const review = ph0.kind==="playing" && ph0.step==="reveal" && secs<=REVIEW_MS/1000;
  root.querySelector(".step-reveal")?.classList.toggle("review",review);
  const limit = review ? REVIEW_MS/1000 : 3;
  root.querySelector(".timer-box")?.classList.toggle("hurry", counting && secs <= 3);
  if (counting && secs !== play.lastSecs && secs > 0 && secs <= limit && play.lastSecs !== -1) sfx.tick();
  if (ph0.kind==="playing" && ph0.step==="reveal" && secs===1 && play.lastSecs!==1) sfx.drum();
  // 公開の前半(秒読みの前)は1秒ごとに鼓動を鳴らす
  else if (ph0.kind==="playing" && ph0.step==="reveal" && sound.tension && secs>limit && secs!==play.lastSecs) sfx.heart();
  play.lastSecs = secs;
  const role = root.querySelector(".step-draw .role.draw");
  if (role && play.mission) role.textContent = "秘密：" + play.mission;
  const bonus = root.querySelector(".bonus");
  if (bonus) bonus.textContent = bonusText();
  const d = root.querySelector(".drawn-points");
  if (d && d.textContent !== String(play.cyclePoints)) {
    d.textContent = String(play.cyclePoints);
    if (!document.documentElement.classList.contains("still") && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      d.animate([{ transform: "scale(1.4)" }, { transform: "scale(1)" }], { duration: 260 });
    }
  }
  const ph = room.phase;
  const skip=root.querySelector<HTMLButtonElement>(".skip-all");
  if(skip) {
    skip.disabled=room.party?.skips.includes(play.me??"")??false;
    const voters=room.players.filter(p=>p.connected);
    skip.textContent=`次へ ${voters.filter(p=>room.party?.skips.includes(p.id)).length}/${voters.length}`;
  }
  const like = root.querySelector<HTMLButtonElement>(".like");
  if (like && ph.kind === "playing" && ph.liked) {
    const medal=root.querySelector<HTMLSelectElement>(".medal");
    if(medal)medal.disabled=true;
    like.disabled = true;
    like.textContent = "♥ 投票しました";
  }
  const list = root.querySelector(".acted-list");
  if (list && ph.kind === "playing") list.innerHTML = actedRows(room, ph);
}

/** 画面を作った後に、絵を描き、操作をつなぐ */
export function bindPlay(root: HTMLElement, room: Room, myId: string | null, send: (m: ClientMsg) => void, rerender: () => void) {
  const ph = room.phase as Playing;
  const amDrawer = ph.drawerId === myId;
  const guess = root.querySelector<HTMLSelectElement>(".guess");
  if (guess) guess.onchange = () => send({ t: "guess", round: ph.round, suspect: guess.value });
  root.querySelector(".like")?.addEventListener("click", () => send({ t: "like", round: ph.round, medal:Number(root.querySelector<HTMLSelectElement>(".medal")?.value??0) }));
  const artCanvas = root.querySelector<HTMLCanvasElement>("canvas.art")!;
  const ink = root.querySelector<HTMLCanvasElement>("canvas.ink")!;
  const focus = bindZoom(ink);
  const star = root.querySelector<HTMLButtonElement>(".catch-star");
  root.querySelectorAll<HTMLButtonElement>(".forecast button").forEach((b,i)=>b.onclick=()=>{
    forecast={round:ph.round,cycle:ph.cycle,hidden:i===0};
    b.parentElement!.textContent="予想："+b.textContent+"（判定で発表）";
  });
  let caught = 0;
  if (star) star.onclick = () => {
    star.textContent = "★ "+(++caught);
    const pet = root.querySelector<HTMLElement>(".curtain .portrait");
    if (pet) pet.style.left = star.style.left || "36%";
    star.style.left = (8+Math.random()*70)+"%";
    star.style.top = (25+Math.random()*33)+"%";
    sfx.click();
  };
  const ag = artCanvas.getContext("2d")!;
  const ig = ink.getContext("2d")!;
  play.me = myId;
  root.querySelector(".finish-draw")?.addEventListener("click", () =>
    send({ t: "finishDraw", round: ph.round, cycle: ph.cycle }));
  root.querySelector(".skip-answer")?.addEventListener("click", () =>
    send({ t: "skipAnswer", round: ph.round }));
  keys?.abort();
  keys = new AbortController();
  const signal = keys.signal;
  const onKey = (fn: (ev: KeyboardEvent) => void) => document.addEventListener("keydown", (ev) => {
    if (document.querySelector("dialog[open], .howto-overlay")) return;
    if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLSelectElement) return;
    fn(ev);
  }, { signal: keys!.signal });
  const stamps=root.querySelectorAll<HTMLButtonElement>(".stamp");
  let cooldown=0;
  const updateCooldown=()=>{
    clearTimeout(cooldown);
    const remaining=play.lastStampAt+STAMP_INTERVAL_MS-Date.now();
    stamps.forEach(b=>b.disabled=remaining>0);
    if(remaining>0) cooldown=window.setTimeout(updateCooldown,remaining);
  };
  signal.addEventListener("abort",()=>clearTimeout(cooldown));
  updateCooldown();
  onKey(e=>{
    const i=favorites()[Number(e.key)-1];
    if(!/^[1-8]$/.test(e.key) || i===undefined || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if(Date.now()-play.lastStampAt<STAMP_INTERVAL_MS) return;
    play.lastStampAt=Date.now();
    updateCooldown();
    send({t:"stamp",stamp:i});
  });
  root.querySelectorAll<HTMLButtonElement>(".stamp").forEach((b) =>
    b.addEventListener("click", () => {
      const now = Date.now();
      if (now - play.lastStampAt < STAMP_INTERVAL_MS) return;
      play.lastStampAt = now;
      b.closest("details")?.removeAttribute("open");
      send({ t: "stamp", stamp: Number(b.dataset.i) });
      updateCooldown();
    }),
  );
  // 見つける人は、加筆中は絵を見られない(覚えた絵で勝負する)
  const showArt = amDrawer || ph.step !== "draw";
  const showStrokes = (amDrawer && !(room.settings.mode !== MODE.classic && ph.step === "memorize")) || ph.step === "reveal" || ph.step === "judge" || ph.step === "roundEnd";
  const paintAll = () => {
    ag.clearRect(0, 0, ART_WIDTH, ART_HEIGHT);
    if (!showArt) return;
    void loadArt(ph.artId, ph.palette).then((img) => {
      if (signal.aborted || !artCanvas.isConnected) return;
      root.querySelector(".art-loading")?.remove();
      ag.drawImage(img, 0, 0, ART_WIDTH, ART_HEIGHT);
      if (ph.step === "roundEnd" && play.answer) {
        return bindReplay(root, ag, img, play.answer, room.players, myId, drawMarks, signal, focus);
      } else if (showStrokes) drawStrokes(ag, play.strokes, [...play.starts, play.cycleStart]);
      drawMarks();
    });
  };
  const drawMarks = (judge = ph.step === "judge" ? play.judge : null, number?:number) => {
    ig.clearRect(0, 0, ART_WIDTH, ART_HEIGHT);
    const mark = (x: number, y: number, color: string, label?: string) => {
      ig.save();
      ig.strokeStyle = "#fff";
      ig.lineWidth = 10;
      ig.beginPath();
      ig.arc(x, y, HIT_CELLS*ART_WIDTH/GRID_COLUMNS, 0, Math.PI * 2);
      ig.stroke();
      ig.strokeStyle = color;
      ig.lineWidth = 6;
      ig.stroke();
      if (label) {
        const dx=x>ART_WIDTH-280?-1:1;
        const dy=y<140?1:-1;
        ig.fillStyle=color;
        ig.beginPath();
        ig.moveTo(x,y+dy*32);
        ig.lineTo(x,y+dy*126);
        ig.lineTo(x+dx*62,y+dy*100);
        ig.lineTo(x,y+dy*76);
        ig.closePath();
        ig.strokeStyle="white"; ig.lineWidth=5;
        ig.stroke(); ig.fill();
        ig.textAlign=dx===1?"left":"right";
        ig.font = "bold 34px sans-serif";
        ig.fillStyle = color;
        ig.strokeStyle = "#fff";
        ig.lineWidth = 8;
        ig.strokeText(label, x + dx*40, y + dy*32, 236);
        ig.fillText(label, x + dx*40, y + dy*32, 236);
      }
      ig.restore();
    };
    // 自分のメモの印(覚える時間に付けたもの)。公開中は覚えた所と見比べられる
    if (!amDrawer && (ph.step === "memorize" || ph.step === "reveal" || ph.step === "judge")) {
      memosFor(ph).forEach((m, i) => {
        ig.save();
        ig.setLineDash([10, 8]);
        ig.lineWidth = 5;
        ig.strokeStyle = "#fff";
        ig.beginPath();
        ig.arc(m.x, m.y, 26, 0, Math.PI * 2);
        ig.stroke();
        ig.strokeStyle = "#f0b429";
        ig.lineWidth = 3;
        ig.stroke();
        ig.setLineDash([]);
        ig.font = "bold 24px sans-serif";
        ig.fillStyle = "#f0b429";
        ig.strokeStyle = "#fff";
        ig.lineWidth = 6;
        ig.strokeText(String(i + 1), m.x + 22, m.y - 20);
        ig.fillText(String(i + 1), m.x + 22, m.y - 20);
        ig.restore();
      });
    }
    if (ph.step === "reveal") play.taps.forEach(({x,y},i)=>{
      mark(x,y,"#1765b0");
      ig.save();
      ig.font = "bold 38px sans-serif";
      ig.textAlign = "center";
      ig.textBaseline = "middle";
      ig.lineWidth = 7;
      ig.strokeStyle = "white";
      ig.fillStyle = "#14548e";
      const dx = x + (x>ART_WIDTH-70?-43:43);
      const dy = y + (y<70?34:-34);
      ig.strokeText(String(i+1),dx,dy);
      ig.fillText(String(i+1),dx,dy);
      ig.restore();
    });
    if (judge) {
      const numbers = new Map<string, number>();
      for (const f of judge.finds) {
        if (!f.tap) continue;
        const name = room.players.find((p) => p.id === f.playerId)?.name;
        const n = number ?? (numbers.get(f.playerId) ?? 0) + 1;
        numbers.set(f.playerId,n);
        mark(f.tap.x, f.tap.y, f.alreadyFound ? "#64748b" : f.hit ? "#2a7f74" : "#c0392b", `${f.playerId===myId?"自分":name} ${n} ${f.alreadyFound?"重複":f.hit?"○":"×"}`);
      }
    }
  };
  paintAll();

  const toArt = (ev: PointerEvent) => {
    const rect = ink.getBoundingClientRect();
    return {
      x: Math.round(Math.min(ART_WIDTH, Math.max(0, ((ev.clientX - rect.left) / rect.width) * ART_WIDTH))),
      y: Math.round(Math.min(ART_HEIGHT, Math.max(0, ((ev.clientY - rect.top) / rect.height) * ART_HEIGHT))),
    };
  };

  if (amDrawer && ph.step === "draw" && !ph.ready) {
    const redo: Stroke[] = [];
    const restore = root.querySelector<HTMLButtonElement>(".redo")!;
    const shape = root.querySelector<HTMLSelectElement>(".shape")!;
    const opacity = root.querySelector<HTMLSelectElement>(".opacity")!;
    const sample = root.querySelector<HTMLButtonElement>(".sample")!;
    sample.onclick = () => {
      sample.setAttribute("aria-pressed", String(sample.getAttribute("aria-pressed")!=="true"));
    };
    let cur: Stroke | null = null;
    ink.classList.add("drawable");
    ink.addEventListener("pointerdown", (ev) => {
      const p = toArt(ev);
      if (!ev.isPrimary || ev.button !== 0) return;
      if (sample.getAttribute("aria-pressed")==="true") {
        const rgb = ag.getImageData(Math.min(p.x,ART_WIDTH-1),Math.min(p.y,ART_HEIGHT-1),1,1).data;
        const distances = ph.palette.map(hex => [0,1,2].reduce((sum,i) =>
          sum+(parseInt(hex.slice(i*2+1,i*2+3),16)-rgb[i])**2,0));
        root.querySelector<HTMLButtonElement>(`.color[data-i="${distances.indexOf(Math.min(...distances))}"]`)?.click();
        sample.setAttribute("aria-pressed","false");
        return;
      }
      ink.setPointerCapture(ev.pointerId);
      cur = { opacity: Number(opacity.value) as Stroke["opacity"], color: ph.palette[play.color], brush: play.brush, size: play.size, points: [p.x, p.y] };
    });
    // 筆の大きさと色が分かる丸を、ポインタの位置に出す
    const cursor = (x: number, y: number) => {
      const r = BRUSH_RADII[play.size];
      ig.save();
      ig.beginPath();
      ig.arc(x, y, r, 0, Math.PI * 2);
      if (play.brush !== "eraser") {
        ig.globalAlpha = Number(opacity.value)/100;
        ig.fillStyle = ph.palette[play.color];
        ig.fill();
        ig.globalAlpha = 1;
      }
      ig.lineWidth = 2;
      ig.strokeStyle = "rgba(255,255,255,0.95)";
      ig.stroke();
      ig.setLineDash([5, 4]);
      ig.strokeStyle = "rgba(40,40,40,0.8)";
      ig.stroke();
      ig.restore();
    };
    const extend = (ev: PointerEvent) => {
      const p = toArt(ev);
      if (!cur) {
        ig.clearRect(0, 0, ART_WIDTH, ART_HEIGHT);
        cursor(p.x, p.y);
        return;
      }
      const n = cur.points.length;
      if (shape.value === "free" && Math.hypot(p.x - cur.points[n - 2], p.y - cur.points[n - 1]) < 3 || n >= 8000) return;
      if (shape.value === "line") cur.points.splice(2, n, p.x, p.y);
      else if (shape.value === "circle") {
        const [x,y] = cur.points;
        const radius = Math.min(Math.hypot(p.x-x,p.y-y), x,y,ART_WIDTH-x,ART_HEIGHT-y);
        cur.points = [x,y];
        // 描き始めは円の中心。次の移動のため中心を保持し、送る線には含めない。
        for (let i=0;i<=80;i++) {
          const angle = i*Math.PI/40;
          cur.points.push(Math.round(x+radius*Math.cos(angle)),Math.round(y+radius*Math.sin(angle)));
        }
      } else cur.points.push(p.x, p.y);
      ig.clearRect(0, 0, ART_WIDTH, ART_HEIGHT);
      const preview = shape.value === "circle" ? {...cur, points:cur.points.slice(2)} : cur;
      if (cur.brush === "eraser") drawEraserTrail(ig, preview);
      else drawStroke(ig, preview);
      cursor(p.x, p.y);
    };
    ink.addEventListener("pointermove", extend);
    ink.addEventListener("pointerleave", () => {
      if (!cur) ig.clearRect(0, 0, ART_WIDTH, ART_HEIGHT);
    });
    const end = (ev:PointerEvent) => {
      if (!cur || !ink.hasPointerCapture(ev.pointerId)) return;
      extend(ev);
      const s = cur;
      if (shape.value==="circle" && s.points.length>2) s.points.splice(0,2);
      redo.length=0;
      restore.disabled=true;
      cur = null;
      ig.clearRect(0, 0, ART_WIDTH, ART_HEIGHT);
      play.strokes.push(s);
      if (s.brush === "eraser") paintAll();
      else drawStroke(ag, s);
      send({ t: "stroke", stroke: s });
    };
    ink.addEventListener("pointerup", end);
    ink.addEventListener("lostpointercapture", () => {
      cur = null;
      ig.clearRect(0,0,ART_WIDTH,ART_HEIGHT);
    });
    onKey((ev) => {
      if ((ev.ctrlKey || ev.metaKey) && (ev.key.toLowerCase()==="y" || (ev.shiftKey && ev.key.toLowerCase()==="z"))) {
        ev.preventDefault();
        restore.click();
        return;
      }
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "z") {
        ev.preventDefault();
        root.querySelector<HTMLButtonElement>(".undo")?.click();
        return;
      }
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const k = ev.key.toLowerCase();
      if (k === "1" || k === "2" || k === "3") root.querySelector<HTMLElement>(`.size[data-s="${Number(k) - 1}"]`)?.click();
      else if (k === "e") root.querySelector<HTMLElement>(`.brush[data-b="eraser"]`)?.click();
      else if (k === "p") root.querySelector<HTMLElement>(`.brush[data-b="pen"]`)?.click();
    });
    restore.onclick = () => {
      if (cur) return;
      const stroke=redo.pop();
      if (!stroke) return;
      play.strokes.push(stroke);
      restore.disabled=!redo.length;
      send({t:"stroke",stroke});
      paintAll();
    };
    root.querySelector(".undo")?.addEventListener("click", () => {
      if (cur) return;
      if (play.strokes.length > play.cycleStart) {
        redo.push(play.strokes.pop()!);
        restore.disabled=false;
      }
      send({ t: "undo" });
      paintAll();
    });
    root.querySelector(".clear")?.addEventListener("click", () => {
      if (cur || play.strokes.length <= play.cycleStart) return;
      redo.length=0;
      restore.disabled=true;
      play.strokes.splice(play.cycleStart);
      send({ t: "clear" });
      paintAll();
    });
  }
  if (amDrawer) {
    for (const selector of [".color", ".brush", ".size"]) {
      const buttons = root.querySelectorAll<HTMLButtonElement>(selector);
      buttons.forEach((b) => b.addEventListener("click", () => {
        if (selector === ".brush") play.brush = b.dataset.b as Brush;
        if (selector === ".color") play.color = Number(b.dataset.i);
        if (selector === ".size") play.size = Number(b.dataset.s) as BrushSize;
        buttons.forEach((x) => {
          x.classList.toggle("on", x === b);
          x.setAttribute("aria-pressed", String(x === b));
        });
      }));
    }
  }

  if (!amDrawer && ph.step === "memorize" && !watching(room, myId)) {
    // 気になる所に印を付ける(もう一度押すと消える)
    ink.classList.add("tappable");
    ink.addEventListener("pointerdown", ev => {
      if(ev.isPrimary && ev.button===0) ink.setPointerCapture(ev.pointerId);
    });
    ink.addEventListener("pointerup", (ev) => {
      if(!ink.hasPointerCapture(ev.pointerId)) return;
      const p = toArt(ev);
      const memos = memosFor(ph);
      const near = memos.findIndex((m) => Math.hypot(m.x - p.x, m.y - p.y) < MEMO_HIT);
      if (near >= 0) memos.splice(near, 1);
      else if (memos.length < MAX_MEMOS) memos.push(p);
      else return;
      sfx.click();
      drawMarks();
      const n = root.querySelector(".memo-count");
      if (n) n.textContent = String(memos.length);
    });
  }

  if (!amDrawer && ph.step === "reveal" && !play.acted && !watching(room, myId)) {
    ink.classList.add("tappable");
    const confirm = root.querySelector<HTMLButtonElement>(".tap-confirm")!;
    const pass = root.querySelector<HTMLButtonElement>(".tap-pass")!;
    const undo = root.querySelector<HTMLButtonElement>(".tap-undo")!;
    const count = root.querySelector<HTMLElement>(".tap-count")!;
    const limit = room.settings.tapLimit;
    function refresh() {
      count.textContent = `指摘 ${play.taps.length} / ${limit}${play.taps.length===limit?"（上限）":""}`;
      undo.disabled = confirm.hidden = !play.taps.length;
      pass.hidden = !!play.taps.length;
      drawMarks();
    }
    function submit(done=false) {
      send({t:"marks", round:ph.round, cycle:ph.cycle, taps:[...play.taps], done});
      if (!done) return refresh();
      play.acted = true;
      rerender();
    }
    refresh();
    let drag: {id:number; index:number; x:number; y:number; moved:boolean} | undefined;
    ink.addEventListener("pointerdown", ev => {
      if (!ev.isPrimary || ev.button !== 0) return;
      const p = toArt(ev);
      let index=-1, nearest=39;
      play.taps.forEach((t,i)=>{
        const d=Math.hypot(t.x-p.x,t.y-p.y);
        if(d<=nearest){ index=i; nearest=d; }
      });
      if(index<0 && play.taps.length>=limit){count.textContent="上限です。○を移動・解除";return}
      ink.setPointerCapture(ev.pointerId);
      drag={id:ev.pointerId,index,x:ev.clientX,y:ev.clientY,moved:false};
    });
    const moveMark=(ev:PointerEvent)=>{
      if(!drag || drag.id!==ev.pointerId)return;
      if(!drag.moved && Math.hypot(ev.clientX-drag.x,ev.clientY-drag.y)<5)return;
      drag.moved=true;
      const point=toArt(ev);
      drawMarks();
      const radius=HIT_CELLS*ART_WIDTH/GRID_COLUMNS;
      ig.save();
      ig.beginPath();
      ig.arc(point.x,point.y,radius,0,2*Math.PI);
      ig.strokeStyle="white";ig.lineWidth=10;ig.stroke();
      ig.strokeStyle="#1765b0";ig.lineWidth=6;ig.stroke();
      ig.restore();
    };
    ink.addEventListener("pointermove",moveMark);
    ink.addEventListener("pointerup",ev=>{
      if(!drag || drag.id!==ev.pointerId || play.acted)return;
      moveMark(ev);
      const {index,moved}=drag;
      drag=undefined;
      if(index>=play.taps.length){refresh();return}
      if(index<0) play.taps.push(toArt(ev));
      else if(moved) play.taps[index]=toArt(ev);
      else play.taps.splice(index,1);
      submit();
    });
    ink.addEventListener("lostpointercapture",ev=>{
      if(drag?.id===ev.pointerId){drag=undefined;refresh()}
    });
    undo.onclick=()=>{play.taps.pop();submit();};
    confirm.onclick=pass.onclick=()=>{sfx.click();submit(true);};
    onKey(ev=>{
      if (ev.target instanceof Element && ev.target.closest("button,a,select,input")) return;
      if (ev.key==="Enter" && play.taps.length) confirm.click();
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase()==="z") {
        ev.preventDefault();
        undo.click();
      }
    });
  }
}

function bonusText() {
  return play.bonus ? `(うち大胆 +${play.bonus})` : "";
}
