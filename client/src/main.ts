// 画面の切り替えと各画面。操作はすべて DOM に置く(ブラウザ自動プレイで押せるように)。
// タイトル → 部屋(待合室・対戦中・結果)。対戦中の画面は play.ts。
// PC とスマホで共通。スマホ用の並びは layout.ts が <html> に付ける .mobile で切り替える(ゲームの中身と通信は共通)。
import "./style.css";
import { bindWorkshop, chooseGame, LETTER, MORE_GAMES, waitNext, workshopHtml } from "./workshop";
import { challenge } from "./challenge";
import { daily, dailyButton } from "./daily";
import { diaryButton, openDiary } from "./diary";
import { dayOf } from "./today";
import { openLetter, writeLetter } from "./duel";
import { letterCode } from "./letter";
import { openTransfer, receiveSave } from "./transfer";
import { saveCode } from "./save";
import { bond, level } from "./bond";
import { loadArt } from "./paint";
import { ART, attachColorMaps, findArt, stagePool } from "../../shared/src/art";
import type { ClientMsg, FinaleResult, GameSettings, ServerMsg } from "../../shared/src/protocol";
import { PARTY_MODES, MEDALS, DEFAULT_SETTINGS, SETTING_CHOICES, WORLDS, DIFFICULTIES } from "../../shared/src/protocol";
import { APP_BUILD, IS_APP, Connection, createRoom, forgetLastRoom, getServerUrl, inviteUrl, lastRoom, prepareRejoin, setServerUrl } from "./net";
import { clearMoments, highlights, clearGallery, galleryButton, openGallery, rememberAnswer } from "./gallery";
import { pausableClock } from "./clock";
import { setupLayout } from "./layout";
import { RIVALS, startSolo } from "../../server/src/game/solo";
import { DEFAULT_RULES, FAST_RULES } from "../../server/src/game/game";
import { bindPlay, enterStep, onPlayMsg, playHtml, playKey, resetPlay, setSoloMode, showStamp, updatePlay } from "./play";
import { checkForUpdate } from "./updater";
import { isMuted, setScene, setupAudio, sfx } from "./sound";
import { bindHowto, howtoHtml, miniGuideHtml } from "./guide";
import { panel } from "./panel";
import { openPractice } from "./practice";
import { awardHints, openRecords, recordMatch } from "./records";
import { bindAtelier, readProgress, rewardHtml, studioButton, studioLabel } from "./atelier";
import { myAvatar } from "./wardrobe";
import { portrait, titleOf } from "./portrait";
import { icon, logo, sparkles } from "./artwork";
import "./storybook.css";
import { bookTabs } from "./pages";
import "./fit.css";
import "./stamps.css";
import "./crowd.css";
import {bindPins,nightBoard,showPin} from "./reactions";
import { openParty, updatePark } from "./party";
import { connected, onHand, setupOffline } from "./offline";
import { menuButton, setupMenu } from "./settings";
import { MODE } from "../../shared/src/modes";
import { needsArtPerPlayer, needsThree as modeNeedsThree } from "../../server/src/game/modes";

/** 中継サーバーへの接続と、1人モード(手元で動かす)の共通の形 */
interface Conn {
  send(msg: ClientMsg): void;
  close(): void;
}

type Room = Extract<ServerMsg, { t: "room" }>;

const state = {
  screen: "title" as "title" | "room",
  titleView: "menu" as "menu" | "online",
  conn: null as Conn | null,
  playerId: null as string | null,
  code: "",
  room: null as Room | null,
  finale: null as FinaleResult | null,
  clockOffset: 0,
  /** 1人モードを一時停止した時刻(止めていなければ0) */
  pausedAt: 0,
  error: "",
  /** 遊び方の説明を重ねて出しているか */
  howto: false,
  /** 招待リンク(?room=コード)で開いたときの部屋コード */
  invite: roomCode(location.href),
  joinInput: "",
  played: false,
  recordNotice: "",
  beforeMatch: null as ReturnType<typeof readProgress>,
};

/** 招待リンクからはコードだけを取り出し、接続先は変えない。 */
function roomCode(input: string): string {
  let value = input.trim();
  if (/^https?:\/\//i.test(value)) {
    try {
      value = new URL(value).searchParams.get("room") ?? "";
    } catch {
      return "";
    }
  }
  const code = value.normalize("NFKC").replace(/\s/g, "").toUpperCase();
  return /^[A-Z]{4}$/.test(code) ? code : "";
}

/** 遊び方を開く・閉じる(一度閉じるまで、タイトルのボタンを目立たせる) */
const HOWTO_SEEN_KEY = "oi.howtoSeen";
function setHowto(open: boolean) {
  state.howto = open;
  if (!open) {
    localStorage.setItem(HOWTO_SEEN_KEY, "1");
    ui.querySelector(".howto-btn")?.classList.remove("new");
  }
  const cur = ui.querySelector(".howto-overlay");
  if (open && !cur) {
    ui.insertAdjacentHTML("beforeend", howtoHtml());
    bindHowto(ui, setHowto);
  } else if (!open) cur?.remove();
}

let newRoomMode=0;
/** 部屋に入ったら、すぐに種目の一覧を開く(タイトルの「ほかの種目」から来たとき) */
let pickInRoom=false;
const NAME_KEY = "oi.name";
const ui = document.getElementById("app")!;

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function secondsLeft(endsAt: number): number {
  return Math.max(0, Math.ceil((endsAt - ((state.pausedAt || Date.now()) + state.clockOffset)) / 1000));
}

function myName(): string {
  return (ui.querySelector<HTMLInputElement>(".name")?.value ?? localStorage.getItem(NAME_KEY) ?? "").trim() || "えかき";
}

// --- タイトル ---

function titleHtml(): string {
  const saved = esc(localStorage.getItem(NAME_KEY) ?? "");
  const err = state.error ? `<p class="error">${esc(state.error)}</p>` : "";
  const lr = lastRoom();
  const online = state.titleView === "online";
  const progress = readProgress();
  const join = `<h2>みんなで遊ぶ</h2>
    <p class="lead">2〜4人で同じ部屋に集まろう！</p>
    <button class="create mode">${icon("group")}<span>${newRoomMode===MODE.oogiri?"大喜利の":newRoomMode===MODE.relay?"リレーの":""}部屋を作る</span></button>
    <form class="join-form">
      <label for="code">部屋コード（英字4文字）か招待リンク</label>
      <div class="join-row"><input id="code" class="code" value="${esc(state.joinInput)}" placeholder="例　ABCD" autocomplete="off" spellcheck="false" autocapitalize="characters" aria-describedby="join-error"><button class="join primary">参加する</button></div>
      <div role="alert" id="join-error">${err}</div>
    </form>
    <details class="server-box"><summary>サーバー設定</summary><div class="row"><input class="server-url" aria-label="サーバーURL" value="${esc(getServerUrl())}"><button class="server-save">保存</button></div></details>
    <button class="to-menu back">← もどる</button>`;
  const profile = `<div class="profile-row">
      <button class="open-atelier">${studioLabel(myAvatar())}</button>
      <div class="player-info">
        <label class="name-row"><span>プレイヤー名</span>
          <input class="name" maxlength="12" value="${saved}" placeholder="えかき">${icon("pencil")}</label>
        ${progress ? `<div class="wallet">${icon("palette")}<b>${progress.balance.toLocaleString("ja-JP")}</b> pt ・ Lv.${level(progress.avatar.body)}</div>` : ""}
      </div>
    </div>`;
  // 招待で来た人には、名前を決めて参加することだけを見せる
  const invited = `<h2>部屋 ${esc(state.invite)} への招待</h2>
    ${profile}
    ${err}
    <button class="join-invite mode">${icon("group")}<span>${esc(state.invite)} に参加する<small>名前を決めて押してね</small></span></button>
    <button class="open-howto howto-btn">${icon("book")}どんなゲーム？</button>
    <button class="skip-invite back">参加せずにメニューへ</button>`;
  const menu = `${profile}
    ${err}
    ${lr ? `<button class="rejoin">ゲームに戻る（部屋 ${esc(lr.code)}）</button>` : ""}
    <button class="to-solo mode">${icon("solo")}<span>1人で遊ぶ<small>CPUと対戦</small></span></button>
    <button class="to-online mode">${icon("group")}<span>みんなで遊ぶ<small class="when-online">オンライン ・ 2〜4人</small><small class="when-offline">今は通信がありません</small></span></button>
    <div class="menu-tools"><div class="today-row">${dailyButton()}${diaryButton()}</div><button class="choose-game">${icon("palette")}お絵描き</button>
      <button class="to-challenge">${icon("trophy")}見破り<wbr>挑戦</button>
      <button class="open-practice">${icon("paint")}おためし<wbr>練習</button>
      <button class="open-howto howto-btn">${icon("book")}遊び方</button>
      <button class="open-records">${icon("trophy")}戦績・称号</button>
    </div>`;
  return `<div class="title${online ? " online" : ""}">
    <div class="studio-scene">${logo()}${sparkles()}</div>
    ${menuButton}<button class="title-sound" aria-label="すべての音" aria-pressed="${!isMuted()}">${icon(isMuted() ? "silent" : "sound")}</button>
    <div class="title-menu paper">${online ? join : state.invite ? invited : menu}</div>
    <div class="title-foot">${esc(APP_BUILD)}</div>
  </div>`;
}

function bindTitle() {
  ui.querySelector(".choose-game")?.addEventListener("click",()=>chooseGame(mode=>{
    localStorage.setItem(NAME_KEY,myName());
    if(mode===LETTER) return void writeLetter(myName());
    pickInRoom=mode===MORE_GAMES;
    newRoomMode=pickInRoom?0:mode;
    state.titleView="online";
    render();
  }));
  ui.querySelector(".to-daily")?.addEventListener("click", () => daily().addEventListener("close", () => render(), { once: true }));
  ui.querySelector(".to-diary")?.addEventListener("click", () => openDiary());
  ui.querySelector(".to-challenge")?.addEventListener("click", () => challenge().addEventListener("close", () => render(), { once:true }));
  ui.querySelector(".name")?.addEventListener("change", () => localStorage.setItem(NAME_KEY, myName()));
  const playSolo = () => {
    localStorage.setItem(NAME_KEY, myName());
    enterSolo(myName());
  };
  ui.querySelector(".to-solo")?.addEventListener("click", () => {
    if (localStorage.getItem("oi.tutorial") || localStorage.getItem("oi.soloArt")) return playSolo();
    openPractice(playSolo, true);
  });
  ui.querySelector(".open-practice")?.addEventListener("click", () => openPractice(playSolo));
  ui.querySelector(".open-records")?.addEventListener("click", () => openRecords("solo", () => openTransfer(recordsReplaced)));
  ui.querySelector(".skip-invite")?.addEventListener("click", () => {
    localStorage.setItem(NAME_KEY, myName());
    state.invite = "";
    history.replaceState(null, "", location.pathname);
    render();
  });
  ui.querySelector(".join-invite")?.addEventListener("click", () => {
    localStorage.setItem(NAME_KEY, myName());
    const code = state.invite;
    state.joinInput = code;
    state.invite = "";
    // 戻ったときにまた招待の画面にならないよう、アドレスからコードを外す
    history.replaceState(null, "", location.pathname);
    enterRoom(code, myName());
  });
  ui.querySelector(".to-online")?.addEventListener("click", () => {
    localStorage.setItem(NAME_KEY, myName());
    state.titleView = "online";
    state.error = "";
    render();
  });
  ui.querySelector(".to-menu")?.addEventListener("click", () => {
    newRoomMode=0;
    pickInRoom=false;
    state.titleView = "menu";
    state.error = "";
    render();
  });
  ui.querySelector(".rejoin")?.addEventListener("click", () => {
    const lr = lastRoom();
    if (!lr) return render();
    prepareRejoin(lr.code, lr.playerId);
    enterRoom(lr.code, localStorage.getItem(NAME_KEY) || "えかき");
  });
  ui.querySelector(".create")?.addEventListener("click", async (ev) => {
    const create = ev.currentTarget as HTMLButtonElement;
    create.disabled = true;
    create.textContent = "部屋を作っています…";
    try {
      const code = await createRoom();
      if (create.isConnected) enterRoom(code, myName(),newRoomMode);
    } catch {
      if (!create.isConnected) return;
      state.error = connected() ? "部屋を作れませんでした。通信状況とサーバー設定を確認してください。"
        : "通信がないので部屋を作れません。1人で遊ぶ・今日の挑戦・お絵描きは、このまま遊べます。";
      render();
    }
  });
  const input = ui.querySelector<HTMLInputElement>(".code");
  if (input) {
    const error = ui.querySelector<HTMLElement>("#join-error")!;
    input.oninput = () => {
      state.joinInput = input.value;
      input.removeAttribute("aria-invalid");
      error.textContent = state.error = "";
    };
    ui.querySelector<HTMLFormElement>(".join-form")!.onsubmit = (ev) => {
      ev.preventDefault();
      const code = roomCode(input.value);
      if (!code) {
        error.innerHTML = '<p class="error">英字4文字か、招待リンクを入力してください。</p>';
        input.setAttribute("aria-invalid", "true");
        input.focus();
        return;
      }
      state.joinInput = code;
      enterRoom(code, myName());
    };
  }
  ui.querySelector(".server-save")?.addEventListener("click", () => {
    setServerUrl(ui.querySelector<HTMLInputElement>(".server-url")?.value ?? "");
    render();
  });
}

// --- 部屋に入る・出る ---

let pendingMode=0;
function enterRoom(code: string, name: string, mode=0) {
  pendingMode=mode;
  newRoomMode=0;
  state.code = code;
  state.error = "";
  state.screen = "room";
  const conn: Connection = new Connection(code, name, onMessage, (st) => {
    if (state.conn !== conn) return; // 自分で部屋を出た後の知らせは無視
    showConnStatus(st);
    if (st === "lost") {
      state.error = "中継サーバーとの接続が切れました。タイトルの「ゲームに戻る」から入り直せます。";
      leaveRoom({ keepRejoin: true });
    }
  });
  state.conn = conn;
  try {
    conn.connect();
  } catch {
    state.error = "サーバーのアドレスを確認してください。";
    return leaveRoom();
  }
  render();
}

let artColors: Promise<void> | null = null;
/** 採点用の縮小色データを読み込んで目録につなぐ。失敗したら次に呼んだときに読み直す */
function loadArtColors(): Promise<void> {
  return artColors ??= import("../../shared/src/art-colors.json").then(m => attachColorMaps(m.default), e => {
    artColors = null;
    throw e;
  });
}

const RIVALS_KEY = "oi.rivals";
const rivalCount = () => Math.max(1, Math.min(RIVALS.length, Math.trunc(Number(localStorage.getItem(RIVALS_KEY))) || 1));
let setRivals = (_count: number) => {};

/** 1人モードの待合室で、相手にするCPUの人数を選ぶ */
function rivalsHtml(count: number) {
  const last = RIVALS[count - 1];
  return `<div class="solo-lobby"><div class="rivals" role="group" aria-label="CPUの人数"><span>あいて</span>${RIVALS.map((_, i) =>
    `<button data-rivals="${i + 1}" aria-pressed="${i + 1 === count}">${i + 1}人</button>`).join("")}</div>
    <p>${count === 1 ? "CPUと交代で描いて、変化を探そう！" : `${last.name}: ${last.about}`}</p></div>`;
}

/** 1人モード: 中継サーバーを使わず、手元で Game と CPU を動かす */
function enterSolo(name: string) {
  state.code = "1人";
  state.error = "";
  state.screen = "room";
  let n = 0;
  const historyKey = "oi.soloArt";
  const history = new Set((localStorage.getItem(historyKey) ?? "").split(","));
  const usedArt = new Set(ART.filter(a => history.has(a.id)).map(a => a.id));
  const clock = pausableClock();
  const solo = startSolo({
    usedArt,
    rivals: rivalCount(),
    narrow: onHand,
    humanName: name,
    avatar: myAvatar(),
    onHuman: msg => {
      if (msg.t === "room" && msg.phase.kind === "playing" && msg.phase.step === "memorize") {
        localStorage.setItem(historyKey, [...usedArt].join(","));
      }
      onMessage(msg);
    },
    now: clock.now,
    setTimer: clock.setTimer,
    rng: Math.random,
    newId: () => `local-${++n}`,
    // ?fast=1 でも、再生と比較を確認する答え合わせだけは通常の時間を使う
    rules: new URLSearchParams(location.search).has("fast") ? { ...FAST_RULES, roundEndMs: DEFAULT_RULES.roundEndMs } : DEFAULT_RULES,
  });
  setRivals = (count) => {
    localStorage.setItem(RIVALS_KEY, String(count));
    solo.setRivals(count);
  };
  // 色データがないと採点の背景が灰色になるので、読み込み終わるまで試合を始めない
  const send: typeof solo.send = msg => {
    if (msg.t !== "start") return solo.send(msg);
    loadArtColors().then(() => solo.send(msg), () => {
      state.error = "絵のデータを読み込めませんでした。通信を確かめて、もう一度「1人で遊ぶ」から始めてください。";
      leaveRoom();
    });
  };
  // 電話や別のアプリで画面を離れたら止めておき、戻ってきた人が押したら続ける
  const pause = () => {
    if (!document.hidden || state.pausedAt || state.room?.phase.kind !== "playing") return;
    state.pausedAt = clock.pause();
    const dialog = panel("solo-pause", "一時停止中", `<p>画面を離れたので、時間を止めています。</p><button class="resume primary big">つづける</button>`);
    dialog.querySelector<HTMLButtonElement>(".resume")!.onclick = () => dialog.close();
    dialog.addEventListener("close", () => {
      state.pausedAt = 0;
      if (state.conn !== conn) return;
      state.clockOffset = clock.resume();
      renderSoft();
    });
  };
  document.addEventListener("visibilitychange", pause);
  const conn = {
    send,
    close: () => {
      document.removeEventListener("visibilitychange", pause);
      solo.stop();
    },
  };
  state.conn = conn;
  render();
}

/** 回線が切れて再接続しているあいだ、画面の上に知らせる */
function showConnStatus(st: "connecting" | "open" | "closed" | "lost") {
  let bar = document.querySelector<HTMLElement>(".conn-bar");
  if (!bar) {
    bar = document.createElement("div");
    bar.className = "conn-bar";
    document.body.appendChild(bar);
  }
  bar.textContent = "回線が切れました。つなぎ直しています…";
  bar.hidden = st !== "closed" && !(st === "connecting" && state.playerId);
}

function leaveRoom(opts: { keepRejoin?: boolean } = {}) {
  document.querySelector<HTMLDialogElement>(".night-board")?.close();
  document.querySelector<HTMLDialogElement>(".party-panel")?.close();
  document.querySelector<HTMLDialogElement>(".panel[open]")?.close();
  resetPlay();
  document.querySelectorAll(".stamp-layer, .master-show").forEach(el => el.remove());
  state.howto = false;
  state.played = false;
  state.recordNotice = "";
  state.beforeMatch = null;
  state.playerId = null;
  clearGallery();
  clearMoments();
  showConnStatus("open");
  state.conn?.close();
  state.conn = null;
  state.room = null;
  state.finale = null;
  state.screen = "title";
  // 入れなかった・切れたときは、理由と一緒にコードを入れ直せる画面へ戻す
  // 接続切れのときは部屋を覚えたまま、「ゲームに戻る」があるメニューへ戻す
  if (opts.keepRejoin) {
    state.titleView = "menu";
  } else {
    state.titleView = state.error && state.code !== "1人" ? "online" : "menu";
    if (state.code !== "1人" && state.code === lastRoom()?.code) forgetLastRoom();
  }
  render();
}

function onMessage(msg: ServerMsg) {
  switch (msg.t) {
    case "openBallot":
      if(state.room?.phase.kind==="lobby" && !document.querySelector(".party-panel[open]")){
        openParty(state.room,state.playerId,m=>state.conn?.send(m));
        document.querySelector<HTMLButtonElement>(".party-panel [data-tab=ballot]")?.click();
      }
      return;
    case "welcome":
      // 同じ工程に再接続しても次の room で入力欄や提出状態を作り直す。
      if(state.room?.phase.kind==="playing" && state.room.phase.studio) shownKey="";
      state.playerId = msg.playerId;
      return;
    case "room":
      if(msg.phase.kind==="playing" && msg.phase.studio?.stage!=="results")document.querySelector<HTMLDialogElement>(".moment-book")?.close();
      if(state.room?.phase.kind!==msg.phase.kind || (msg.phase.kind==="playing" && msg.phase.studio?.stage!=="results"))
        document.querySelector<HTMLDialogElement>(".night-board[open]")?.close();
      if (state.room?.phase.kind !== msg.phase.kind) {
        document.querySelector<HTMLDialogElement>(".party-panel[open]")?.close();
        document.querySelector<HTMLDialogElement>(".extra-rules[open]")?.close();
        document.querySelector<HTMLDialogElement>(".stage-picker[open]")?.close();
        document.querySelector<HTMLDialogElement>(".preferences[open]")?.close();
        document.querySelectorAll(".stamp-layer, .master-show").forEach(el => el.remove());
      }
      if (msg.phase.kind === "lobby") {
        updatePark(msg);
        document.querySelector<HTMLDialogElement>(".records[open]")?.close();
        clearGallery();
        if(pendingMode && msg.players.some(p=>p.id===state.playerId && p.isHost)){
          state.conn?.send({t:"settings",settings:{mode:pendingMode}});
          pendingMode=0;
        }
        state.played = false;
        state.recordNotice = "";
        state.beforeMatch = null;
      }
      if (msg.phase.kind !== "lobby") document.querySelector<HTMLDialogElement>(".copy-invite[open]")?.close();
      if (msg.phase.kind === "playing") {
        document.querySelector<HTMLDialogElement>(".atelier[open]")?.close();
        const next = msg.phase.nextArtId && findArt(msg.phase.nextArtId);
        if (next) void loadArt(next.id, next.palette, true);
        state.played = msg.players.some((p) => p.id === state.playerId);
      } else {
        document.querySelector<HTMLDialogElement>(".exit-game[open]")?.close();
      }
      if(msg.tour?.index!==state.room?.tour?.index || msg.phase.kind==="lobby") {
        document.querySelector<HTMLDialogElement>(".tour-ranking")?.close();
      }
      if(msg.tour && msg.tour.index!==state.room?.tour?.index) {
        clearGallery();
        resetPlay();
        document.querySelector<HTMLDialogElement>(".records[open]")?.close();
      }
      state.room = msg;
      state.clockOffset = msg.serverTime - Date.now();
      if (msg.phase.kind !== "finale") state.finale = null;
      break;
    case "finale":
      // 再接続時にも結果が届く。対戦中だった人だけ、一度記録する。
      if (state.played) {
        state.played = false;
        state.beforeMatch = readProgress();
        bond(myAvatar(), 25);
        state.recordNotice = recordMatch(state.code === "1人" ? "solo" : "online", msg.result.scores, state.playerId);
      }
      state.finale = msg.result;
      sfx.fanfare();
      break;
    case "strokes":
    case "myTap":
    case "drawn":
    case "judge":
    case "answer":
      if (msg.t === "answer") rememberAnswer(state.room?.phase, msg.answer,state.room?.players??[]);
      if (onPlayMsg(msg)) return render(true);
      return renderSoft();
    case "stamp": {
      const who = state.room?.players.find((p) => p.id === msg.from) ?? state.room?.watchers.find((w) => w.id === msg.from);
      if(msg.pin && state.room)return showPin(state.room,msg.pin,msg.stamp,who?.name??"");
      const park=document.querySelector<HTMLElement>(".party-panel [data-page=park]:not([hidden]) .park");
      if(park && who) {
        const person=Array.from(park.children).find(c=>(c as HTMLElement).dataset.id===who.id);
        if(person && !document.documentElement.classList.contains("still") && !matchMedia("(prefers-reduced-motion: reduce)").matches)
          person.querySelector("svg")?.animate([{rotate:"-18deg"},{rotate:"18deg",translate:"0 -28%"}],{duration:230,direction:"alternate",iterations:6});
      }
      showStamp(who ? (who.id === state.playerId ? `${who.name}(あなた)` : who.name) : "", msg.stamp, who?.avatar,msg.from);
      return;
    }
    case "error":
      // ブラウザ版は古いページを開いたままのときだけ版が合わない。読み込み直せば最新になる
      state.error = msg.update === "app" && !IS_APP ? "ページが古くなっています。ページを再読み込みしてから、もう一度入ってください。" : msg.message;
      leaveRoom();
      return;
  }
  render();
}

// --- 部屋の中 ---

function playersHtml(room: Room): string {
  return `<ul class="players">${room.players
    .map(
      (p) =>
        `<li class="player${p.id === state.playerId ? " me" : ""}${p.connected ? "" : " off"}">${portrait(p.avatar)}<span>${room.party?.ready.includes(p.id)?"✅":""}${p.isHost ? icon("crown") : ""}${esc(p.name)}${p.id === state.playerId ? "(あなた)" : ""}<small>${p.connected ? titleOf(p.avatar) : "つなぎ直し待ち"}</small></span></li>`,
    )
    .join("")}</ul>${
    room.watchers.length
      ? `<p class="watchers">👀 観戦中(満員のため): ${room.watchers.map((w) => `${esc(w.name)}${w.id === state.playerId ? "(あなた)" : ""}`).join("、")}</p>`
      : ""
  }`;
}

type RuleKey = Exclude<keyof GameSettings, "mode" | "world" | "difficulty" | "lastBoost" | "rotateTools" | "secret">;
const SETTING_LABELS: { [K in RuleKey]: [string, string] } = {
  memorizeSec: ["覚える時間", "秒"],
  drawSec: ["加筆の時間", "秒"],
  revealSec: ["探索（＋確認5秒）", "秒"],
  tapLimit: ["指摘の上限", "か所"],
  chainLength: ["しりとりの枚数","枚"],
  cycles: ["加筆の回数", "回"],
  quick: ["進行", ""],
  cpuLevel: ["CPUの強さ", ""],
};
const CPU_LEVEL_NAMES = ["かんたん", "ふつう", "むずかしい"];

/** 選択肢の見せ方(CPUの強さだけは名前で出す) */
function settingText(k: RuleKey, v: number): string {
  if ((k === "drawSec" || k === "revealSec") && v >= 60) {
    return Math.floor(v / 60) + "分" + (v % 60 ? (v % 60) + "秒" : "");
  }
  if (k === "quick") return v ? "完了したら進む" : "時間まで待つ";
  return k === "cpuLevel" ? (CPU_LEVEL_NAMES[v] ?? String(v)) : `${v}${SETTING_LABELS[k][1]}`;
}

// プリセットは時間と回数だけを変更し、進行方法とCPUの強さを保つ。
const { memorizeSec, drawSec, revealSec, cycles } = DEFAULT_SETTINGS;
const presets = [
  { label: "サクッと", values: { memorizeSec: 10, drawSec: 15, revealSec: 10, cycles: 3 } },
  { label: "スタンダード", values: { memorizeSec, drawSec, revealSec, cycles } },
  { label: "初心者向け", values: { memorizeSec: 30, drawSec: 30, revealSec: 30, cycles: 3 } },
  { label: "じっくり", values: { memorizeSec: 30, drawSec: 45, revealSec: 30, cycles: 5 } },
];

/** 待合室の時間と回数。部屋主だけが変えられ、ほかの人には今の値が見える */
function settingsHtml(room: Room, isHost: boolean): string {
  const s = room.settings;
  if(room.tour) {
    return `<div class="settings tour-plan">
      <strong>🏆 パーティーツアー ・ ${room.tour.modes.length}種目</strong>
      <ol>${room.tour.modes.map((m,i)=>`<li><b>${i+1}</b> ${PARTY_MODES[m]}</li>`).join("")}</ol>
      <small>各種目の結果画面で部屋主が次へ進めます</small>
      <button class="tour-edit">コースを見る・変更</button>
      ${isHost?'<button class="tour-cancel">単発に戻す</button>':""}</div>`;
  }
  // CPUの強さは、CPUがいる部屋(1人モード)だけに出す
  const keys: RuleKey[] = s.mode===MODE.chain?["drawSec","chainLength"]:s.mode===MODE.hunt?["memorizeSec","revealSec"]:s.mode===MODE.battle?["drawSec","revealSec"]:s.mode>=MODE.oogiri ? ["drawSec"] : (Object.keys(SETTING_LABELS) as RuleKey[]).filter((k) => k!=="chainLength" && (k !== "cpuLevel" || state.code === "1人"));
  const rows = keys
    .map((k) => {
      const [label] = SETTING_LABELS[k];
      const choices = SETTING_CHOICES[k].includes(s[k]) ? SETTING_CHOICES[k] : [s[k], ...SETTING_CHOICES[k]];
      const value = k === "cycles" && s.mode ? `<b class="setting-value">1回固定</b>` : isHost
        ? `<select class="setting" data-k="${k}">${choices.map((v) => `<option value="${v}"${v === s[k] ? " selected" : ""}>${settingText(k, v)}</option>`).join("")}</select>`
        : `<b class="setting-value">${settingText(k, s[k])}</b>`;
      return `<label class="setting-row"><span>${label}</span>${value}</label>`;
    })
    .join("");
  const active = presets.findIndex(({ values }) => (Object.keys(values) as (keyof typeof values)[]).every((k) => values[k] === s[k]));
  const buttons = presets.map(({ label }, i) =>
    `<button data-preset="${i}" aria-pressed="${i === active}">${label}</button>`).join("");
  const here = room.players.filter((p) => p.connected).length;
  const duration = here < 2 ? "2人以上で開始できます" :
    `${here}人で1試合 ・ ${s.quick ? "最長" : "約"}${Math.floor(room.matchSeconds / 60)}分${room.matchSeconds % 60}秒`;
  return `<div class="settings">
    <h4 class="stage-heading"><button class="extras-open" title="特殊ルール">${s.mode>=MODE.oneStroke?PARTY_MODES[s.mode]:s.mode===MODE.oogiri?"お絵描き大喜利":s.mode===MODE.relay?"リレーお絵描き":s.mode === MODE.guessDrawer ? "描き手推理" : s.mode === MODE.together ? "同時加筆" : "特殊ルール"}${s.mode>=MODE.oogiri?"":s.lastBoost + s.rotateTools + s.secret || ""}<span class="preset-caption"> ・ ${s.mode>=MODE.oogiri?"変更":presets[active]?.label ?? "カスタム"}</span></button>
      <button class="stage-pick" title="ステージ設定" ${isHost ? "" : "disabled"}>${WORLDS[s.world]}・${DIFFICULTIES[s.difficulty]}${isHost ? " ▾" : ""}</button></h4>
    ${isHost && s.mode<MODE.oogiri ? `<div class="presets">${buttons}</div>` : ""}
    ${rows}
    ${s.mode>=MODE.oneStroke?`<p>${["一筆で提出！ 2人は秘密の絵を当て合い、3人以上は投票。","絵と言葉を交互に伝えよう","全員で星を探そう。ライフ5で全3面！","同じ背景に秘密の担当を描こう。最後に全員分を重ねて公開！","体のパーツを分担。上下の目印をつなげて合体！","注文が3回追加されるよ。最後まで描き続けよう！","3〜4人で絵を見比べ、少数派を探そう！","文字は秘密。前の絵を見てつなごう！","10秒だけ見て、記憶を頼りに再現！","全員で加筆。ほかの人の加筆を探そう！","相談せずに絵と答えを提出。同じ答えで最大3点！","隣の人の制約を選び、同じお題で描こう！"][s.mode-MODE.oneStroke]}</p>`:s.mode===MODE.oogiri?'<p>2人は秘密の絵を当て合おう。3人以上は匿名発表のあとに1票！</p>':s.mode===MODE.relay?'<p>秘密のお題を描いて次の人へ。全員が描き終えたら、合作を再生しよう！</p>':s.mode ? '<p class="sub">全員で1枚ずつ加筆 → 順番に記憶・探索</p>' : s.quick ? '<p class="sub">描き終わったら公開でき、全員の指摘・見送りで判定に進みます。</p>' : ""}
    <p class="duration">${duration}</p></div>`;
}


/** いちばん点が高かった人(同点なら並べる) */
function winnerHtml(): string {
  const s = state.finale?.scores ?? [];
  if (!s.length) return "";
  const top = s.filter((x) => x.score === s[0].score).map((x) => esc(x.name));
  return `<p class="winner">${top.join("・")}さんの優勝!</p>`;
}

function roomHtml(): string {
  const room = state.room;
  if (!room) return `<div class="room waiting"><div class="loading-pet">${portrait(myAvatar(),"focus")}</div><p>部屋につないでいます…</p><button class="leave">タイトルへ</button></div>`;
  const me = room.players.find((p) => p.id === state.playerId);
  const ph = room.phase;
  const solo = state.code === "1人";
  if (ph.kind === "lobby") {
    const { mode, world, difficulty } = room.settings;
    const here = room.players.filter((p) => p.connected).length;
    const tooFewStages = (room.tour?.modes??[mode]).some(needsArtPerPlayer) && stagePool(world, difficulty).length < here;
    const needsThree=(room.tour?.modes??[mode]).some(modeNeedsThree);
    const canStart = me?.isHost && !tooFewStages && here >= (needsThree?3:2);
    return `<div class="room lobby">
      <section class="paper gathering">
        <h2>${solo ? icon("solo")+"1人で遊ぶ" : `<button class="party-open">🎉 パーティー</button><button class="party-ready" aria-pressed="${room.party?.ready.includes(me?.id??"")}" ${me?"":"disabled"}>${room.party?.ready.includes(me?.id??"")?"準備OK ✓":"準備完了"}</button>`}</h2>
        ${solo ? rivalsHtml(Math.max(1, room.players.length - 1)) : `<div class="invite-slip"><span>部屋コード</span><b class="big-code">${esc(state.code)}</b><button class="copy-code">コピー</button></div>
        <button class="share-link">招待リンクを送る</button>`}
        ${playersHtml(room)}
        ${studioButton()}
        ${mode>=MODE.oogiri?'<div class="workshop-art"></div>':miniGuideHtml()}
      </section>
      <section class="paper setup">
        ${settingsHtml(room, !!me?.isHost)}
        ${me?.isHost ? `<button class="start primary big"${canStart ? "" : " disabled"}>${tooFewStages ? "ステージを増やしてください" : needsThree && !canStart ? "3人から開始" : room.tour?`ツアー開始（${room.tour.modes.length}種目）`:"はじめる"}</button>` : `<p class="wait-host">部屋主が始めるのを待っています</p>`}
        <button class="leave back">← タイトルへ</button>
      </section>
    </div>`;
  }
  if (ph.kind === "playing") {
    if(ph.studio) return workshopHtml(room,state.playerId);
    setSoloMode(state.code === "1人");
    return playHtml(room, state.playerId, secondsLeft(ph.endsAt));
  }
  const scores = state.finale?.scores ?? [];
  const podium = scores.map((s) => {
    const player = room.players.find((p) => p.id === s.playerId);
    const rank = scores.findIndex((other) => other.score === s.score) + 1;
    return player ? `<div class="stand rank-${rank}">${portrait(player.avatar, rank === 1 ? "happy" : "idle")}
      <strong>${rank === 1 ? icon("crown") : ""}${rank}位</strong><span>${esc(s.name)}</span><small>${room.party?.medals[player.id]?.map((n,i)=>n?MEDALS[i]+"賞×"+n:"").filter(Boolean).join(" ")||titleOf(player.avatar)}</small></div>` : "";
  }).join("");
  const rows = scores
    .map(
      (s) =>
        `<li class="score-row${s.playerId === state.playerId ? " me" : ""}"><span class="rank">${scores.findIndex((other) => other.score === s.score) + 1}位</span> <span class="who">${esc(s.name)}</span> <b>${s.score}点</b>
          <span class="breakdown">描いて ${s.drawPoints >= 0 ? "+" : ""}${s.drawPoints} ・ 見つけて ${s.findPoints >= 0 ? "+" : ""}${s.findPoints}(見破り${s.hits}回)${state.code === "1人" ? "" : `　♥${s.likes ?? 0}${s.deductions == null ? "" : ` ・ 推理${s.deductions}回正解`}`}</span>
          ${s.awards.map((title) => `<span class="award" title="${esc(awardHints[title] ?? title)}">${esc(title)}</span>`).join("")}</li>`,
    )
    .join("");
  return `<div class="room finale">
    <section class="paper results">
      <div class="theater"><h2>結果発表</h2>
        <div class="podium">${podium}</div>
        <div class="confetti" aria-hidden="true">${Array.from({ length: 26 }, (_, i) =>
          `<i style="left:${(i * 17) % 96 + 2}%;animation-delay:${(i % 9) * 0.12}s"></i>`).join("")}</div>
      </div>
      ${winnerHtml()}
      <ol class="scores">${rows}</ol>
      ${state.recordNotice ? `<strong role="status">${state.recordNotice}</strong>` : ""}
    </section>
    <section class="paper encore">
      ${rewardHtml(state.beforeMatch)}
      ${me ? "" : `<p class="watch-note">観戦ありがとうございました。待合室に戻ると、空きがあれば次の試合に参加できます。</p>`}
      ${studioButton()}
      <div class="film-actions">${galleryButton()}${scores.length?'<button class="highlights">▶ 名場面</button>':""}</div>
      ${me ? '<button class="open-records">戦績・称号を見る</button>' : ""}
      ${me?.isHost ? `<button class="rematch primary">もう一度遊ぶ<small>待合室へ</small></button>` : state.code === "1人" ? "" : waitNext(room)}
      <button class="leave back">← タイトルへ</button>
    </section>
  </div>`;
}

function confirmExit() {
  const solo = state.code === "1人";
  const dialog = panel("exit-game", solo ? "試合を終了しますか？" : "部屋を離れますか？", `
    <p>${solo ? "今回の試合は戦績に残らず、途中から再開できません。" : "離れている間も試合は進みます。部屋が残っていれば「ゲームに戻る」から復帰できます。"} </p>
    <div class="actions"><button class="cancel primary">続ける</button><button class="confirm">タイトルへ</button></div>`);
  dialog.querySelector<HTMLButtonElement>(".cancel")!.focus();
  dialog.querySelector(".cancel")!.addEventListener("click", () => dialog.close());
  dialog.querySelector(".confirm")!.addEventListener("click", () => leaveRoom({ keepRejoin: !solo }));
}

async function copyInvite(btn: HTMLButtonElement, value: string, done: string) {
  try {
    await navigator.clipboard.writeText(value);
    btn.textContent = done;
  } catch {
    if (!btn.isConnected) return;
    const dialog = panel("copy-invite", "選択してコピー", '<input readonly aria-label="招待情報">');
    const field = dialog.querySelector("input")!;
    field.value = value;
    field.focus();
    field.select();
  }
}

function chooseStage(s: GameSettings) {
  const options = (names: readonly string[], value: number) => names.map((name, i) =>
    `<option value="${i}" ${i === value ? "selected" : ""}>${name}</option>`).join("");
  const dialog = panel("stage-picker", "ステージ設定", `
    <label>ワールド<select class="world">${options(WORLDS, s.world)}</select></label>
    <label>絵の難易度<select class="difficulty">${options(DIFFICULTIES, s.difficulty)}</select></label>
    <p role="status"></p><button class="primary apply-stage">決定</button>`);
  const world = dialog.querySelector<HTMLSelectElement>(".world")!;
  const difficulty = dialog.querySelector<HTMLSelectElement>(".difficulty")!;
  const apply = dialog.querySelector<HTMLButtonElement>(".apply-stage")!;
  function update() {
    const pool = stagePool(Number(world.value), Number(difficulty.value));
    const hint = ["すべての難易度", "余白が多く覚えやすい絵", "ほどよい描き込みの絵", "細かい模様や小物が多い絵"][Number(difficulty.value)];
    dialog.querySelector("p")!.textContent = `${hint} ・ ${pool.length}枚`;
    apply.disabled = !pool.length;
  }
  dialog.onchange = update;
  update();
  apply.onclick = () => {
    state.conn?.send({ t: "settings", settings: { world: Number(world.value), difficulty: Number(difficulty.value) } });
    dialog.close();
  };
}

function chooseExtras(s: GameSettings, host: boolean) {
  const items = [
    ["lastBoost", "最終回は得点1.5倍", "最後の加筆点と正解点が対象。減点はそのまま。"],
    ["rotateTools", "毎回ちがう筆", "毎回2種類の筆を用意。消しゴムはいつでも使えます。"],
    ["secret", "秘密のミッション", "最終回に描く人だけにお題。達成は自由で、答え合わせで公開。CPUは対象外。"],
  ] as const;
  const modes = state.code === "1人" ? "" : `<label>遊び方
    <select class="match-mode" ${host ? "" : "disabled"}>
      ${["通常", "描き手推理（3人〜）", "同時加筆",...PARTY_MODES.slice(3)].map((name,i) => `<option value="${i}" ${s.mode === i ? "selected" : ""}>${name}</option>`).join("")}
    </select></label><small>推理・同時加筆は1回固定。大喜利・リレーでは下の追加ルールはお休みです。</small>`;
  const dialog = panel("extra-rules", "特殊ルール", modes + items.map(([key, title, hint]) =>
    `<label><input type="checkbox" name="${key}" ${s[key] ? "checked" : ""} ${host ? "" : "disabled"}>
      <span>${title}<small>${hint}</small></span></label>`).join("") +
    (host ? '<button class="primary apply-extras">決定</button>' : '<small>部屋主が変更できます</small>'));
  dialog.querySelector(".apply-extras")?.addEventListener("click", () => {
    const settings = Object.fromEntries(items.map(([key]) =>
      [key, Number(dialog.querySelector<HTMLInputElement>(`[name="${key}"]`)!.checked)]));
    settings.mode = Number(dialog.querySelector<HTMLSelectElement>(".match-mode")?.value ?? 0);
    state.conn?.send({ t: "settings", settings });
    dialog.close();
  });
}

function bindRoom() {
  const room = state.room;
  if(room) {
    ui.querySelector(".tour-edit")?.addEventListener("click",()=>openParty(room,state.playerId,m=>state.conn?.send(m)));
    ui.querySelector(".tour-cancel")?.addEventListener("click",()=>state.conn?.send({t:"tour",modes:[]}));
    ui.querySelector(".party-ready")?.addEventListener("click",()=>state.conn?.send({t:"ready",value:!room.party?.ready.includes(state.playerId??"")}));
    ui.querySelector(".party-open")?.addEventListener("click",()=>openParty(room,state.playerId,m=>state.conn?.send(m)));
  }
  ui.querySelector(".extras-open")?.addEventListener("click", () => {
    const room = state.room;
    if (room) chooseExtras(room.settings, room.players.some(p => p.id === state.playerId && p.isHost));
  });
  ui.querySelector(".stage-pick:not(:disabled)")?.addEventListener("click", () => {
    if (state.room) chooseStage(state.room.settings);
  });
  ui.querySelector(".leave-game")?.addEventListener("click", confirmExit);
  ui.querySelector(".open-records")?.addEventListener("click", () => openRecords(state.code === "1人" ? "solo" : "online"));
  ui.querySelectorAll<HTMLButtonElement>("[data-rivals]").forEach((button) =>
    button.addEventListener("click", () => setRivals(Number(button.dataset.rivals))));
  ui.querySelector(".start")?.addEventListener("click", () => state.conn?.send({ t: "start" }));
  ui.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((button) =>
    button.addEventListener("click", () =>
      state.conn?.send({ t: "settings", settings: presets[Number(button.dataset.preset)].values })),
  );
  ui.querySelectorAll<HTMLSelectElement>(".setting").forEach((sel) =>
    sel.addEventListener("change", () => {
      // 変えた項目だけを送る(返事の前に続けて変えても、先の変更を古い値で上書きしないように)
      state.conn?.send({ t: "settings", settings: { [sel.dataset.k as keyof GameSettings]: Number(sel.value) } });
    }),
  );
  ui.querySelector(".highlights")?.addEventListener("click",()=>room && highlights(room.players));
  ui.querySelector(".open-gallery")?.addEventListener("click", openGallery);
  ui.querySelector(".rematch")?.addEventListener("click", () => state.conn?.send({ t: "rematch" }));
  ui.querySelector(".share-link")?.addEventListener("click", (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement;
    const url = inviteUrl(state.code);
    // スマホは共有の画面(LINE など)を出す。出せないときはリンクをコピー
    if (navigator.share) {
      void navigator.share({ title: "お絵描きインポスター", text: `部屋 ${state.code} で遊ぼう`, url }).catch((e) => {
        if (e.name !== "AbortError" && btn.isConnected) void copyInvite(btn, url, "リンクをコピーしました");
      });
      return;
    }
    void copyInvite(btn, url, "リンクをコピーしました");
  });
  ui.querySelector(".copy-code")?.addEventListener("click", (ev) => {
    void copyInvite(ev.currentTarget as HTMLButtonElement, state.code, "コピーしました");
  });
  ui.querySelector(".leave")?.addEventListener("click", () => {
    state.error = "";
    leaveRoom();
  });
}

let shownKey = "";
let clearBook: (() => void) | undefined;

/** 画面を描く。対戦中で段階が変わっていなければ、部分だけ書き換える(描きかけの線を消さないため) */
function render(force = false) {
  if (state.screen === "title") {
    clearBook?.();
    clearBook = undefined;
    const returning = !!shownKey;
    shownKey = "";
    ui.innerHTML = titleHtml();
    if (returning) ui.firstElementChild?.classList.add("arriving");
    bindTitle();
    afterRender();
    return;
  }
  const ph = state.room?.phase;
  const key = ph?.kind === "playing" ? ph.studio ? `studio-${state.room?.tour?.index}-${ph.studio.hunt?.found}-${ph.studio.hunt?.lives}-${ph.studio.page}-${ph.studio.stage}-${ph.round}-${ph.ready}-${ph.studio.voted}-${state.room?.players.find(p=>p.isHost)?.id}` : playKey(ph) : `${ph?.kind ?? "none"}`;
  if (!force && key === shownKey && ph?.kind === "playing") return renderSoft();
  if (ph?.kind === "playing" && !ph.studio && key !== shownKey) enterStep(ph);
  if (ph?.kind !== "playing") resetPlay();
  const changed = key !== shownKey;
  const keepPage = shownKey === key && !!ui.querySelector(".second-page");
  shownKey = key;
  ui.innerHTML = roomHtml();
  const room=state.room;
  const back=ui.querySelector<HTMLButtonElement>(".rematch");
  if(back && room && state.code!=="1人" && room.players.filter(p=>p.connected).length>=2 &&
      (!room.tour || room.tour.index===room.tour.modes.length-1)){
    const vote=document.createElement("button");
    vote.className="next-ballot";
    vote.textContent="次を投票";
    vote.onclick=()=>state.conn?.send({t:"rematch",ballot:true});
    back.before(vote);
  }
  if(back && room && !room.tour && state.code!=="1人" && !room.watchers.length && room.players.every(p=>p.connected)){
    const again=document.createElement("button");
    again.className="instant-rematch";
    again.textContent="すぐ再戦";
    again.title="同じメンバー・設定で再戦";
    again.onclick=()=>state.conn?.send({t:"rematch",again:true});
    back.textContent="待合室へ";
    back.before(again);
  }
  if(room?.tour){
    const {modes,index,totals}=room.tour;
    const next=modes[index+1];
    const button=ui.querySelector<HTMLButtonElement>(".rematch");
    if(button && next!==undefined)button.textContent="次へ ・ "+PARTY_MODES[next];
    const title=ui.querySelector(".finale .theater h2, .workshop nav strong, .play-head .logo");
    if(title){
      const tag=document.createElement("small");
      tag.className="tour-tag";
      tag.textContent=`🏆 ${index+1}/${modes.length} ${PARTY_MODES[modes[index]]}`;
      if(title.matches(".logo")) title.textContent=tag.textContent;
      else title.prepend(tag);
    }
    if(ph?.kind==="finale" || (ph?.kind==="playing" && ph.studio?.stage==="results")){
      const board=document.createElement("button");
      board.className="tour-board";
      const ranking=[...room.players].sort((a,b)=>totals[b.id]-totals[a.id]);
      board.textContent=(next===undefined?"総合結果":"途中順位")+" 🏆 "+ranking.filter(p=>totals[p.id]===totals[ranking[0].id]).map(p=>p.name).join("・");
      board.onclick=()=>panel("tour-ranking","ツアー総合順位",ranking.map(p=>`<p>${ranking.findIndex(x=>totals[x.id]===totals[p.id])+1}位　${esc(p.name)}　${totals[p.id]}点</p>`).join(""));
      ui.querySelector(".encore, .workshop nav")?.prepend(board);
    }
  }
  if (changed) ui.firstElementChild?.classList.add("arriving");
  const book = ui.querySelector<HTMLElement>(".room.lobby, .room.finale");
  clearBook?.();
  clearBook = book ? bookTabs(book, keepPage, room?.tour ? "パーティーツアー" : room?.settings.mode ? PARTY_MODES[room.settings.mode] : "") : undefined;
  if(room && state.code!=="1人" && (ph?.kind==="finale" || (ph?.kind==="playing" && ph.studio?.stage==="results"))){
    const stats=document.createElement("button");
    stats.textContent="今夜の戦績";
    stats.className="open-night";
    stats.onclick=()=>nightBoard(room);
    ui.querySelector(".film-actions, .workshop > nav:last-child, .workshop > nav:only-of-type")?.append(stats);
  }
  bindRoom();
  if (room) openPickedGames(room);
  if (ph?.kind === "playing" && state.room) {
    if(ph.studio) {
      bindWorkshop(ui.querySelector<HTMLElement>(".workshop")!,state.room,m=>state.conn?.send(m));
      renderSoft();
    } else bindPlay(ui, state.room, state.playerId, (m) => state.conn?.send(m), () => render(true));
    if(state.code!=="1人")bindPins(ui,state.room,m=>state.conn?.send(m));
  }
  afterRender();
}

/** 種目の一覧を一度だけ開く */
function openPickedGames(room: Room) {
  if (!pickInRoom || room.phase.kind !== "lobby" || !state.playerId) return;
  pickInRoom = false;
  if (!room.players.some((p) => p.id === state.playerId && p.isHost)) return;
  openParty(room, state.playerId, (m) => state.conn?.send(m));
  document.querySelector<HTMLButtonElement>(".party-panel [data-tab=games]")?.click();
}

/** 画面を作り直した後: 遊び方のボタンをつなぎ、開いていれば重ね直す */
function afterRender() {
  const phase = state.room?.phase.kind;
  setScene(phase === "playing" ? ([ "wolf","parade","memory","rivals"] as const)[(state.room?.settings.mode??0)-11] ?? ([3,10].includes(state.room?.settings.mode??0)?"punchline":[4,8,9].includes(state.room?.settings.mode??0)?"baton":"clue") : phase === "lobby" ? "cloud" : "palette");
  if (state.screen === "room" && phase !== "playing") {
    ui.querySelector(".room")?.insertAdjacentHTML("beforeend", menuButton);
  }
  bindAtelier(ui, (avatar) => {
    if (state.screen === "title") {
      // 名前欄や招待ボタンを作り直さない。
      const button = ui.querySelector(".open-atelier")!;
      button.innerHTML = studioLabel(avatar);
    } else {
      state.conn?.send({ t: "avatar", avatar });
    }
  });
  ui.querySelectorAll(".open-howto").forEach((b) => b.addEventListener("click", () => setHowto(true)));
  if (!localStorage.getItem(HOWTO_SEEN_KEY)) ui.querySelector(".howto-btn")?.classList.add("new");
  if (state.howto && !ui.querySelector(".howto-overlay")) {
    ui.insertAdjacentHTML("beforeend", howtoHtml());
    bindHowto(ui, setHowto);
  }
}

function renderSoft() {
  const ph = state.room?.phase;
  if(ph?.kind==="playing" && ph.studio) {
    const clock=ui.querySelector(".clock");
    if(clock) clock.textContent=secondsLeft(ph.endsAt)+"秒";
    const count=ph.studio.orderCount;
    const ticket=ui.querySelector<HTMLElement>(".order-ticket");
    if(count && ticket && ticket.dataset.count!==String(count)){
      if(ticket.dataset.count)sfx.step();
      ticket.dataset.count=String(count);
      ticket.textContent=`注文 ${count}/4　${ph.studio.prompt}`;
      const submit=ui.querySelector<HTMLButtonElement>(".submit-art");
      if(submit){
        submit.disabled=count<4;
        submit.textContent=count<4?`あと${4-count}注文`:"完成！";
      }
      if(!document.documentElement.classList.contains("still") && !matchMedia("(prefers-reduced-motion: reduce)").matches)
        ticket.animate([{translate:"0 -6px",scale:".97"},{translate:"0 0",scale:"1"}],{duration:280});
    }
    return;
  }
  if (state.screen === "room" && state.room && ph?.kind === "playing") updatePlay(ui, state.room, secondsLeft(ph.endsAt));
}

// 残り秒数だけを書き換える(入力中の欄を消さないよう、画面全体は描き直さない)
setInterval(renderSoft, 250);

/** 挑戦状のリンク(#duel=…)で開いたら、タイトルの上に出す。部屋にいる間は、遊びを中断しないよう開かない */
function receiveLetter() {
  const code = letterCode(location.hash);
  if (code === null || state.screen !== "title") return;
  document.querySelector<HTMLDialogElement>("dialog.duel[open]")?.close();
  openLetter(code, () => writeLetter(myName())).addEventListener("close", () => {
    // 同じ挑戦状がまた開かないよう、アドレスから外す(別の挑戦状に替わっていたら残す)
    if (letterCode(location.hash) === code) history.replaceState(null, "", location.pathname + location.search);
  });
}
window.addEventListener("hashchange", receiveLetter);

/** 記録を入れ替えたら、名前・姿・ポイントを読み直して、入れ替わった戦績を見せる */
function recordsReplaced() {
  // 名前の欄に残っている古い名前で上書きしないよう、先に作り直す
  render();
  openRecords("solo", () => openTransfer(recordsReplaced));
}
/** 引き継ぎのリンク(#save=…)で開いたら、見比べる画面を出す */
function receiveLink() {
  if (!location.hash.startsWith("#save=") || state.screen !== "title") return;
  const hash = location.hash;
  // 開いたままの「今日の挑戦」などが、受け取った記録に古い値を上書きしないよう閉じる
  document.querySelectorAll<HTMLDialogElement>("dialog[open]").forEach((d) => d.close());
  void receiveSave(saveCode(hash)!, recordsReplaced).then((dialog) => dialog.addEventListener("close", () => {
    // 記録の入ったアドレスを残さない。見比べる間は、別のブラウザで開き直せるように残しておく
    if (location.hash === hash) history.replaceState(null, "", location.pathname + location.search);
  }));
}
window.addEventListener("hashchange", receiveLink);

// 開いたまま日付が変わったら、タイトルの「今日の挑戦」と「今日のお題」を新しい日のものにする
let shownDay = dayOf(Date.now());
document.addEventListener("visibilitychange", () => {
  const day = dayOf(Date.now());
  if (document.hidden || day === shownDay || state.screen !== "title" || state.titleView !== "menu") return;
  // 入力中や、ほかの画面を重ねているときは、次に戻ってきたときに直す
  if (document.querySelector("dialog[open]") || document.activeElement instanceof HTMLInputElement) return;
  shownDay = day;
  render();
});

// メニューの決定音はミュート設定に従う。対戦中の操作音はplay側で鳴らす。
document.addEventListener("click", (ev) => {
  if (!(ev.target instanceof Element)) return;
  const button = ev.target.closest("button");
  if (button?.matches(".title button:not(.title-sound), .lobby button, .atelier [data-slot], .atelier [data-item]")) {
    if (button.matches(".mode, .start, .open-atelier")) sfx.open();
    else sfx.click();
  }
}, true);
setupLayout();
setupOffline();
setupAudio();
setupMenu(() => setHowto(true), () => setHowto(false));
render();
receiveLetter();
receiveLink();
void checkForUpdate();
// 採点用の縮小色データ(約1.5MB)は1人モードの採点にだけ使うので、最初の画面を出してから別に読み込む
void loadArtColors().catch(() => {});
