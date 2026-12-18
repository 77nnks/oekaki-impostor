// 効果音。音のファイルは同梱せず、Web Audio でその場で鳴らす(短い電子音)。
// 消音の設定は端末に覚えておく。
const MUTE_KEY = "oi.muted";
let ctx: AudioContext | null = null;

export function isMuted(): boolean {
  return localStorage.getItem(MUTE_KEY) === "1";
}

export function setMuted(m: boolean) {
  localStorage.setItem(MUTE_KEY, m ? "1" : "0");
}

function audio(): AudioContext | null {
  if (isMuted()) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null; // 音が出せない環境では何もしない
  }
}

/** 音を1つ鳴らす(周波数は始まりと終わり、秒は長さ) */
function tone(from: number, to: number, sec: number, at = 0, type: OscillatorType = "sine", vol = 0.12) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + at;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + sec);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + sec + 0.02);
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
  tick() {
    tone(1000, 1000, 0.06, 0, "square", 0.05);
  },
  /** 見破った・ばれなかった */
  good() {
    tone(523, 523, 0.12, 0, "triangle");
    tone(659, 659, 0.12, 0.1, "triangle");
    tone(784, 1046, 0.3, 0.2, "triangle");
  },
  /** はずれ・見破られた */
  bad() {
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
