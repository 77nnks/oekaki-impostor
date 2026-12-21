import wolf from "./assets/music/wolf.mp3";
import parade from "./assets/music/parade.mp3";
import memory from "./assets/music/memory.mp3";
import rivals from "./assets/music/rivals.mp3";
import punchline from "./assets/music/punchline.mp3";
import baton from "./assets/music/baton.mp3";
import palette from "./assets/music/palette.mp3";
import clue from "./assets/music/clue.mp3";
import cloud from "./assets/music/cloud.mp3";

export const tracks = {
  wolf:{title:"ひつじのふり",src:wolf},
  parade:{title:"ことばのパレード",src:parade},
  memory:{title:"ゆめの記憶帳",src:memory},
  rivals:{title:"ライバル大集合",src:rivals},
  palette: { title: "パレット日和", src: palette },
  clue: { title: "こっそり行進曲", src: clue },
  cloud: { title: "雲のスケッチ", src: cloud },
  punchline: { title: "ひらめきジャンプ", src: punchline },
  baton: { title: "バトンの散歩道", src: baton },
};
type Track = keyof typeof tracks;
const defaults = { music: 35, effects: 70, voice: 65, track: "auto" as Track | "auto", speech: false, stamps: true, tension: true };
export const sound = { ...defaults };
try {
  const stored = JSON.parse(localStorage.getItem("oi.sound") || "{}");
  for (const key of ["music", "effects", "voice"] as const) {
    if (Number.isFinite(stored[key])) sound[key] = Math.min(100, Math.max(0, stored[key]));
  }
  if (typeof stored.track === "string" && Object.hasOwn(tracks, stored.track)) sound.track = stored.track;
  sound.speech = stored.speech === true;
  sound.stamps = stored.stamps !== false;
  sound.tension = stored.tension !== false;
} catch { /* 保存内容が壊れていれば初期値で遊ぶ */ }

let muted = localStorage.getItem("oi.muted") === "1";
let ctx: AudioContext | undefined;
let scene: Track = "palette";
const player = new Audio();
const masterVoice = new Audio("/master/pan.wav");
masterVoice.preload = "auto";
player.loop = true;
let music: GainNode, effects: GainNode, voice: GainNode, muffle: BiquadFilterNode;
/** 公開の10秒(見つける時間)は BGM を絞ってこもらせ、緊張感を出す */
let tense = false;
const tensing = () => tense && sound.tension;
export const isMuted = () => muted;
export const currentTrack = () => sound.track === "auto" ? scene : sound.track;

function sync() {
  if (muted || !sound.voice || document.hidden) window.speechSynthesis?.cancel();
  if (!ctx) return;
  const silent = muted || document.hidden;
  for (const [node, volume] of [[music, sound.music * .66 * (tensing() ? .4 : 1)], [effects, sound.effects], [voice, sound.voice]] as const) {
    node.gain.setTargetAtTime(silent ? 0 : volume / 100, ctx.currentTime, node === music ? .25 : .018);
  }
  muffle.frequency.setTargetAtTime(tensing() ? 650 : 20000, ctx.currentTime, .25);
  if (silent || !sound.music) return player.pause();
  const src = tracks[currentTrack()].src;
  if (player.getAttribute("src") !== src) player.src = src;
  if (player.paused) void player.play().catch(() => {}); // 次の操作で再開
}

export function setMuted(value: boolean) {
  muted = value;
  localStorage.setItem("oi.muted", value ? "1" : "0");
  if (!value) unlock();
  sync();
}
export function saveSound() {
  localStorage.setItem("oi.sound", JSON.stringify(sound));
  sync();
}
export function setTension(on: boolean) {
  if (tense === on) return;
  tense = on;
  sync();
}
export function setScene(next: Track) {
  if (scene === next) return;
  scene = next;
  sync();
}
function unlock() {
  if (muted) return;
  try {
    if (!ctx) {
      const audio = new AudioContext();
      music = audio.createGain();
      effects = audio.createGain();
      voice = audio.createGain();
      muffle = audio.createBiquadFilter();
      muffle.type = "lowpass";
      muffle.frequency.value = 20000;
      music.gain.value = effects.gain.value = voice.gain.value = 0;
      for (const bus of [music, effects, voice]) bus.connect(audio.destination);
      audio.createMediaElementSource(player).connect(muffle).connect(music);
      audio.createMediaElementSource(masterVoice).connect(voice);
      ctx = audio;
    }
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    if (!player.src || player.paused) sync();
  } catch { /* 音が出せない環境でも続行する */ }
}
export function setupAudio() {
  for (const event of ["pointerdown", "keydown", "click"]) document.addEventListener(event, unlock, true);
  document.addEventListener("visibilitychange", sync);
}

function tone(from: number, to: number, sec: number, at = 0, type: OscillatorType = "sine", vol = 0.12, vocal = false) {
  if (!ctx || muted || document.hidden) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + sec);
  g.gain.setValueAtTime(.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + .018);
  g.gain.exponentialRampToValueAtTime(.0001, t + sec);
  o.connect(g).connect(vocal ? voice : effects);
  o.start(t);
  o.stop(t + sec + .02);
}

/** 筆のこすれ・ドラムの皮のようなザッという音(白色雑音を帯域で絞る) */
let noiseBuf: AudioBuffer | undefined;
function noise(sec: number, at = 0, freq = 2000, q = 1, vol = 0.1, sweep = freq) {
  if (!ctx || muted || document.hidden) return;
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const t = ctx.currentTime + at;
  const src = ctx.createBufferSource();
  const band = ctx.createBiquadFilter();
  const g = ctx.createGain();
  src.buffer = noiseBuf;
  band.type = "bandpass";
  band.Q.value = q;
  band.frequency.setValueAtTime(freq, t);
  band.frequency.exponentialRampToValueAtTime(sweep, t + sec);
  g.gain.setValueAtTime(.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + Math.min(.03, sec / 3));
  g.gain.exponentialRampToValueAtTime(.0001, t + sec);
  src.connect(band).connect(g).connect(effects);
  src.start(t, Math.random() * .5);
  src.stop(t + sec + .02);
}

// スタンプごとの声の抑揚。日本語音声は端末内で使える場合だけ利用する。
const chants = [[520,830], [392,523,659], [350,330,293,370], [440,494,440,330], [590,520,390,255], [392,523,659,784],[360,890],[440,660,554,880],[680,680,920],[330,280,196],[523,784,1046]];
export function cheer(index: number, text: string, body = 'cat') {
  if (!ctx || muted || !sound.voice || document.hidden) return;
  if (index === 11) {
    // 映像は2.38秒、声は2.595秒から。読み上げ設定でもこのセリフは原音を使う。
    setTimeout(() => {
      if (muted || !sound.voice || !sound.stamps || document.hidden) return;
      masterVoice.currentTime = 0;
      void masterVoice.play().catch(() => {});
    }, 215);
    return;
  }
  const pitch = ["bear","dragon","dog"].includes(body) ? .8 : ["bunny","ghost","frog"].includes(body) ? 1.22 : 1;
  const speech = window.speechSynthesis;
  const ja = sound.speech && speech?.getVoices().find(v => v.localService && /^ja\b/i.test(v.lang));
  if (ja) {
    speech.cancel();
    const line = new SpeechSynthesisUtterance(text);
    line.voice = ja;
    line.lang = "ja-JP";
    line.pitch = 1.32*pitch;
    line.rate = 1.2;
    line.volume = sound.voice / 100;
    line.onerror = e => { if (!["interrupted","canceled"].includes(e.error)) chirp(index,pitch); };
    speech.speak(line);
  } else chirp(index,pitch);
}
function chirp(index: number, pitch: number) {
  chants[index]?.forEach((f, i) => {
    f *= pitch;
    const end = f * (i%2 ? 1.13 : .86);
    tone(f, end, .22, i*.105, "triangle", .15, true);
    tone(f*2, end*2, .16, i*.105, "sine", .075, true);
  });
}

function later(sec: number, fn: () => void) {
  if (sec > 0) setTimeout(fn, sec * 1000);
  else fn();
}

/** スマホでは判定のときに短く震わせる(音を消しているとき・対応していない端末では何もしない) */
function buzz(pattern: number[]) {
  if (isMuted()) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* 対応していない */
  }
}

export const sfx = {
  open() {
    tone(523, 554, 0.15, 0, "sine", 0.08);
    tone(784, 830, 0.18, 0.065, "sine", 0.07);
  },
  /** 段階が変わった */
  step() {
    tone(660, 660, 0.12, 0, "triangle");
    tone(880, 880, 0.18, 0.1, "triangle");
  },
  /** 残り数秒の秒読み */
  drum() {
    for (let i=0;i<6;i++) tone(175,62,.085,i*.065,"triangle",.12);
  },
  tick() {
    tone(1000, 1000, 0.06, 0, "square", 0.05);
  },
  /** 自分が描く番になった: 筆をサッと走らせてから、明るい合図 */
  drawTurn() {
    noise(.22, 0, 1800, 1.4, .09, 5200);
    noise(.18, .2, 2600, 1.4, .07, 6400);
    tone(587, 587, .14, .3, "triangle", .1);
    tone(880, 1175, .28, .42, "triangle", .1);
  },
  /** 人が描く番(見つける人は待つ): 控えめに2音 */
  watchTurn() {
    tone(494, 494, .18, 0, "sine", .07);
    tone(370, 370, .3, .16, "sine", .06);
  },
  /** 公開が始まった: 幕が開くようなきらめき */
  curtain() {
    noise(.5, 0, 600, .8, .05, 4000);
    [659, 784, 988, 1319].forEach((f, i) => tone(f, f, .3, .05 + i * .055, "sine", .06));
  },
  /** 公開中の鼓動(1秒ごと)。ドクン、ドクン */
  heart() {
    tone(90, 52, .16, 0, "sine", .2);
    tone(80, 48, .14, .17, "sine", .13);
  },
  /** 判定の前の短いドラムロール */
  roll() {
    for (let i = 0; i < 9; i++) noise(.06, i * .045, 1500, .9, .035 + i * .006);
    tone(130, 98, .25, .42, "triangle", .16);
  },
  /** 見破った・ばれなかった(at 秒後に鳴らす) */
  good(at = 0) {
    later(at, () => buzz([30, 50, 30]));
    tone(523, 523, 0.12, at, "triangle");
    tone(659, 659, 0.12, at + 0.1, "triangle");
    tone(784, 1046, 0.3, at + 0.2, "triangle");
  },
  /** はずれ・見破られた(at 秒後に鳴らす) */
  bad(at = 0) {
    later(at, () => buzz([140]));
    tone(392, 196, 0.45, at, "sawtooth", 0.07);
  },
  /** 描く人が逃げ切った: 口笛のように抜けていく音 */
  escape(at = 0) {
    later(at, () => buzz([30, 50, 30]));
    tone(784, 1568, .22, at, "sine", .1);
    tone(1175, 1175, .12, at + .24, "triangle", .09);
    tone(1568, 1568, .3, at + .34, "triangle", .09);
  },
  /** 指摘した・ボタンを押した */
  click() {
    tone(1200, 900, 0.05, 0, "sine", 0.08);
  },
  /** 結果発表 */
  fanfare() {
    [523, 659, 784, 1046].forEach((f, i) => tone(f, f, 0.18, i * 0.12, "triangle"));
    tone(1046, 1046, 0.5, 0.5, "triangle");
  },
};
