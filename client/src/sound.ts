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
const defaults = { music: 35, effects: 70, voice: 65, track: "auto" as Track | "auto", speech: false, stamps: true };
export const sound = { ...defaults };
try {
  const stored = JSON.parse(localStorage.getItem("oi.sound") || "{}");
  for (const key of ["music", "effects", "voice"] as const) {
    if (Number.isFinite(stored[key])) sound[key] = Math.min(100, Math.max(0, stored[key]));
  }
  if (typeof stored.track === "string" && Object.hasOwn(tracks, stored.track)) sound.track = stored.track;
  sound.speech = stored.speech === true;
  sound.stamps = stored.stamps !== false;
} catch { /* 保存内容が壊れていれば初期値で遊ぶ */ }

let muted = localStorage.getItem("oi.muted") === "1";
let ctx: AudioContext | undefined;
let scene: Track = "palette";
const player = new Audio();
const masterVoice = new Audio("/master/pan.wav");
masterVoice.preload = "auto";
player.loop = true;
let music: GainNode, effects: GainNode, voice: GainNode;
export const isMuted = () => muted;
export const currentTrack = () => sound.track === "auto" ? scene : sound.track;

function sync() {
  if (muted || !sound.voice || document.hidden) window.speechSynthesis?.cancel();
  if (!ctx) return;
  const silent = muted || document.hidden;
  for (const [node, volume] of [[music, sound.music * .66], [effects, sound.effects], [voice, sound.voice]] as const) {
    node.gain.setTargetAtTime(silent ? 0 : volume / 100, ctx.currentTime, .018);
  }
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
      music.gain.value = effects.gain.value = voice.gain.value = 0;
      for (const bus of [music, effects, voice]) bus.connect(audio.destination);
      audio.createMediaElementSource(player).connect(music);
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
  /** 見破った・ばれなかった */
  good() {
    buzz([30, 50, 30]);
    tone(523, 523, 0.12, 0, "triangle");
    tone(659, 659, 0.12, 0.1, "triangle");
    tone(784, 1046, 0.3, 0.2, "triangle");
  },
  /** はずれ・見破られた */
  bad() {
    buzz([140]);
    tone(392, 196, 0.45, 0, "sawtooth", 0.07);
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
