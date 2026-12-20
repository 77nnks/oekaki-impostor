// オリジナルのループ曲を生成。node scripts/render-music.mjs（ffmpeg が必要）。
// 16小節、1文字は8分音符。小文字は1オクターブ上、- は伸ばし、. は休み。
import { once } from "node:events";
import { mkdirSync } from "node:fs";
import { spawn } from "node:child_process";
const dir = new URL("../client/src/assets/music/", import.meta.url);
mkdirSync(dir, { recursive: true });
const notes = { C:0, D:2, E:4, F:5, G:7, A:9, B:11 };
const chords = { C:[0,4,7,11], D:[2,5,9,12], E:[4,7,11,14], F:[5,9,12,16], G:[7,11,14,17], A:[9,12,16,19] };
const rate = 44100;
const tau = Math.PI * 2;
const sin = Math.sin;

async function song(id, bpm, key, prog, lines, swing, style) {
  if (process.argv.length > 2 && !process.argv.slice(2).includes(id)) return;
  const beat = 60 / bpm;
  const len = Math.round(rate * beat * 64);
  const mix = new Float32Array(len * 2);
  let seed = 19;
  function play(time, seconds, volume, pan, sample) {
    const start = Math.round(time * beat * rate);
    for (let i = 0; i < seconds*rate; i++) {
      const t = i/rate;
      const v = volume * sample(t) * Math.min(1, t*275, (seconds-t)*65);
      const j = ((start + i) % len)*2;
      mix[j] += v*(1-pan);
      mix[j+1] += v*(1+pan);
    }
  }
  function note(at, n, dur, level, part, pan=0) {
    const w = tau * 261.625565 * 2**((n+key)/12);
    play(at, dur*beat, level, pan, t => {
      const a = w*t;
      if (part === "bass") return (sin(a)+.3*sin(2*a))*Math.exp(-4*t);
      if (part === "chord") return (sin(a)+.23*sin(2*a))*Math.exp(-7*t);
      if (part === "bell") return (sin(a)+.27*sin(3.997*a)*Math.exp(-9*t))*Math.exp(-5*t);
      // 木琴のアタック、鼻歌のようなリード、柔らかな笛
      const x = a + .18*sin(32*t)*Math.min(1,t*5);
      const timbre = style===0 ? .43*sin(2*x)+.23*sin(4.01*x) : style===1 ? .55*sin(2*x)+.29*sin(3*x) : .18*sin(3*x);
      return (sin(x)+timbre*Math.exp(-8*t))*Math.exp(-(style===2 ? 2.7 : 4.2)*t);
    });
  }
  for (let bar=0; bar<16; bar++) {
    const at = bar*4;
    const chord = chords[prog[bar]];
    const root = chord[0];
    const base = root >= 7 ? root-24 : root-12;
    const line = lines[bar];
    if (!chord || line.length!==8) throw Error(id+" "+bar);
    for (let i=0; i<8; i++) {
      const pos = at + i*.5 + (i%2)*swing;
      const c = line[i];
      if (c!=="." && c!=="-") {
        const n = notes[c.toUpperCase()] + (c===c.toLowerCase() ? 12 : 0);
        let d=1;
        while (line[i+d]==="-") d++;
        note(pos,n,d*.47,.24,"lead");
        note(pos+.75,n,d*.35,.034,"lead",.46);
        if ((bar%4===3 && i<5) || bar===12) note(pos,n+12,.87,.062,"bell",-.32);
      }
      if (i===0 || i===4 || (i===7 && bar%2 && style!==2))
        note(pos, base+(i===4 ? (bar%2 ? 7 : 12) : 0), .93,.245,"bass");
      if (style===2) note(pos,chord[[0,2,1,3,0,1,2,3][i]],1,.066,"bell",i%2 ? .45 : -.45);
      else if ((style===1 ? [0,3,6] : [1,5]).includes(i))
        chord.slice(1).forEach((n,k)=>note(pos+k*.018,n-12,.45,.09,"chord",.28*(k-1)));
      if (bar%4===3 && i>=5) note(pos,chord[i-5]+12,.52,.10,"bell",.3);
      if (i===0 || i===4) play(pos,.24,.22,0,t=>sin(tau*(52*t+1.8*(1-Math.exp(-50*t))))*Math.exp(-17*t));
      let last=0;
      play(pos,.13,(i%4===2 ? .082 : .034)*(style===2 ? .52 : 1),.25,t=>{
        seed = (Math.imul(seed,1664525)+1013904223)>>>0;
        const noise=seed/2147483648-1;
        const v = noise-last;
        last = noise;
        return (v+(i%4===2 ? sin(1160*t)+sin(1860*t)*.48 : 0))*Math.exp(-(i%4===2 ? 35 : 70)*t);
      });
    }
  }
  const file = new URL(id+".mp3",dir).pathname;
  const r=spawn("ffmpeg",["-loglevel","error","-y","-f","f32le","-ar",String(rate),"-ac","2","-i","-","-b:a","112k",file],{stdio:["pipe","inherit","inherit"]});
  r.stdin.end(Buffer.from(mix.buffer));
  const [code] = await once(r,"close");
  if (code!==0) throw Error(id);
}

await song("palette",112,2,"CFDGCEFGFAEDFGCC",[
  "E.GA.GE.","F.A.c-A.","D.FA.GFD","B-G.D.E.","E.GA.GEc","B-G.E-D.","F.A.cA.G","D-B.G-..",
  "A.c.d-cA","E-A.c-E.","G.B.d-BG","A-F.D-..","A.GF.A.c","d-B.G-D.","E.GA.GED","C---.CD."
],.065,0);
await song("clue",128,0,"ADGCEFDAADGCFGEA",[
  "A..E.A.c","d-c.A.F.","G..D.G.B","c-B.G.E.","E.G.B.GE","F.A.c-A.","d.c.AF.D","E-A...GA",
  "c.E.A.GE","F.A.d-cA","B.D.G.AG","E-C...EG","A.A.c.d.","B.G.D.G.","E.G.B.GE","A---..E."
],0,1);
await song("cloud",88,-3,"CFECFGEACFEDFGCC",[
  "G--E.D.E","A--G.F..","E--G.B-G","E---.CDE","F--A.c-A","G-D.B-G.","B--G.E.D","C---..E.",
  "G--E.D.G","A--c.d-c","B--G.E-G","A---.GAF","A--G.F-A","B-G.D-..","E--G.D-E","C---...."
],.03,2);
await song("punchline",122,3,"CGACFDCGCGACFDGC",[
  "E.E.G.c.","B-G.D.G.","A.c.A.E.","G.E..DE.","F.F.A.c.","d-A.F.D.","E.G.E.C.","D...G.AB",
  "c.c.G.E.","G-B.d-B.","c.A.E.G.","E..G.CDE","A.F.A.c.","d.c.A-F.","G.D.B.D.","C---..G."
],.09,0);
await song("baton",106,-2,"FGEADGCCFGEADGCC",[
  "F-A.G.F.","G-B.A.G.","E-G.F.E.","A-c.G.E.","D.F.A-c.","B.A.G-D.","E.G.c-G.","E--D.C..",
  "A-c.A.F.","B-d.B.G.","G-B.G.E.","c-A.G.E.","F.A.d-c.","B.A.G-B.","c.G.E.D.","C---.DE."
],.025,1);
await song("wolf",109,1,"AEFDAEGAFADEFAEA",[
  "A.C.E-A.","B-G.E..B","A.c.F-A.","D.F.A..G","A.c.E.A.","B.G.E..D","G.D.B-d.","c-A...E.",
  "F.A.c-.A","E.A.c.E.","D.F.d.A.","B-G.E-D.","F.c.A-F.","E.A.c-B.","B.G.E..G","A---.C.E"
],.08,1);
await song("parade",124,0,"CFAGCFDGCFEAFGCC",[
  "G.E.C.DE","F.A.c..A","E.A.E.A.","B-D.G...","G.E.C.DG","A.c.A..F","D.F.A.d.","B-G.D...",
  "c-G.E.C.","A.F.A..G","B.E.G.B.","c-A.E.C.","F.A.c.A.","G.d.B..G","c.E.G..D","C---..DE"
],.05,0);
await song("memory",93,2,"FCGEAFDGFCEADGCC",[
  "A---G.F.","E-G.c-G.","B-D.G..A","B--G.E..","A-c.E.G.","A-F.c..A","F-A.d-c.","B---G..E",
  "F-A.c-G.","E--G.c..","B-G.E..G","A--E.C..","F-A.d-A.","G--B.d..","c-G.E.D.","C----..."
],.02,2);
await song("rivals",134,-2,"ADGEAFGEADGEFGAC",[
  "A.A.c-AG","F.D.F.A.","G.B.d.B.","E.G.B..G","c.A.G.E.","F.F.A.c.","d.B.G..D","E---.G.B",
  "A.c.A.c.","d.A.F..A","B.G.d.B.","E.B.G.E.","A.F.A.c.","B.d.G.B.","c-A.E.A.","C--.E.G."
],.02,1);
