import { byId, cleanAvatar, type Avatar } from "../../shared/src/avatar";

// 全パーツ共通の120角の座標。目の中心は (45,57) と (75,57)、持ち手は (82,90)。
const ink = "#49302b", pink = "#fa9d91", gold = "#ffcf58", paper = "#fff9e6";
const path = (d: string, fill = "none", stroke = "currentColor") => `<path d="${d}" fill="${fill}" stroke="${stroke}"/>`;
const oval = (x: number, y: number, rx: number, ry: number, fill: string, line = false) =>
  `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="${line ? "currentColor" : "none"}"/>`;
const both = (s: string) => s + `<g transform="translate(120 0) scale(-1 1)">${s}</g>`;
const star = (x: number, y: number, r: number, color = gold) =>
  `<g transform="translate(${x} ${y}) scale(${r / 10})">${path("M0 -10 L3 -4 10 -3 5 2 6 9 0 6 -6 9 -5 2 -10 -3 -3 -4Z", color)}</g>`;

const fur: Record<string, string> = {
  cat: "#fff3d8", dog: "#ffc77c", bunny: "#fff8f2", bear: "#d5935c", fox: "#ff994f", penguin: "#597699",
  raccoon: "#b8a69b", panda: "#fffdf8", frog: "#96d785", ghost: "#f7f2ff", dragon: "#7dd4bf", goldcat: "#ffd253",
};
function head(id: string) {
  const color = fur[id];
  let ears = "", marks = "", front = "";
  if (["cat", "goldcat", "fox"].includes(id)) {
    const ear = id === "fox" ? "#e57032" : "#ffb458";
    ears = both(path("M26 49 Q20 9 30 15 L55 33Z", ear) + path("M32 39 L30 24 43 32Z", pink, "none"));
    marks = id === "fox"
      ? path("M26 54 Q42 55 60 67 Q78 55 94 54 Q93 83 60 83 Q27 83 26 54", paper, "none")
      : path("M27 48 Q33 25 60 26 Q51 46 27 48", ear, "none") + both(path("M31 61 l-11 -2 M31 67 l-10 3"));
    if (id === "goldcat") marks += star(80, 41, 6, paper);
  } else if (id === "bunny") {
    ears = both(oval(40, 26, 10, 23, color, true) + oval(40, 24, 5, 15, "#ffb5b5"));
  } else if (id === "dog") {
    front = both(path("M35 34 C19 28 8 68 23 69 Q33 70 35 34Z", "#c77b41"));
    marks = oval(60, 68, 16, 11, paper);
  } else if (id === "penguin") {
    marks = path("M60 46 C33 17 12 80 60 82 C108 80 87 17 60 46", paper, "none");
  } else if (id === "dragon") {
    ears = both(path("M40 34 Q25 33 29 10 L39 18 44 12 48 32Z", gold) + path("M33 45 L13 37 Q15 59 35 56Z", color));
    marks = path("M54 41 L60 32 66 41 60 47Z", "#37998a", "none") + oval(60, 69, 16, 9, "#fff0b4");
  } else if (id === "ghost") {
    ears = path("M49 29 Q66 17 58 9 Q82 17 70 32", color);
    marks = both(oval(42, 43, 3, 4, "#ded3ef"));
  } else {
    const dark = id === "panda" || id === "raccoon";
    ears = both(oval(34, 32, 12, 12, dark ? "#514955" : color, true) + oval(34, 32, 6, 6, pink));
    if (dark) marks = both(oval(44, 57, 10, 11, "#625867") + oval(45, 57, 6, 7, paper));
    if (id === "bear") marks = oval(60, 66, 12, 10, paper);
    if (id === "frog") marks = oval(60, 71, 22, 9, "#dcf6a5");
  }
  return ears + path("M25 56 Q26 26 60 26 Q94 26 95 56 Q96 83 60 83 Q24 83 25 56Z", color) +
    marks + front + both(oval(37, 65, 6, 3.7, "#ffa899"));
}

export type Mood = "idle" | "happy" | "sad" | "shock" | "proud" | "focus";
function expression(mood: Mood, id: string) {
  const eyes = mood === "happy" ? path("M40 58 q5 -9 10 0") :
    mood === "proud" ? path("M40 57 q5 5 10 0") :
    oval(45, 57, mood === "shock" ? 5 : 3.5, 5, ink) + oval(44, 55, 1.2, 1.3, "white") +
    (mood === "sad" ? path("M40 50 l9 -4") + oval(45, 65, 2, 4, "#73cef9") :
    mood === "focus" ? path("M40 48 l9 3") : "");
  const mouth = mood === "sad" ? path("M55 69 q5 -6 10 0") :
    mood === "shock" ? oval(60, 68, 4, 5, pink, true) + path("M88 42 q-10 14 0 14 q10 0 0 -14", "#95e0ff") :
    mood === "happy" ? path("M53 65 Q60 68 67 65 Q60 83 53 65Z", pink) :
    path("M51 65 q4 6 9 -1 q5 7 9 1");
  return `<g class="av-eyes">${both(eyes)}</g>` + mouth +
    (id === "penguin" ? path("M54 62 Q60 56 66 62 L60 66Z", gold) : oval(60, 62, 3, 2, ink));
}
const glasses = both(oval(45, 57, 11, 10, "#ffffff35", true)) + path("M56 56 Q60 53 64 56");
const face: Record<string, string> = {
  round: glasses, mono: oval(75, 57, 11, 10, "#ffffff45", true) + path("M85 62 Q94 73 81 78"),
  shades: both(path("M31 51 H57 Q56 65 45 65 Q34 65 31 51Z", "#384353") + path("M39 60 l6 -6", "none", "white")) + path("M57 53 h6"),
  heart: both(path("M45 67 C17 49 43 42 45 53 C48 42 73 49 45 67Z", "#ef5087b0", "#aa275c")) + path("M57 55 h6"),
  mask: path("M26 45 L60 50 94 45 Q91 73 60 60 Q29 73 26 45Z", "#443b64") + both(oval(45, 56, 8, 5, paper) + oval(45, 56, 3, 4, ink)),
  blush: both(oval(36, 65, 1.5, 1.5, ink) + oval(40, 69, 1.4, 1.4, ink) + oval(43, 65, 1.4, 1.4, ink)),
  star: star(82, 67, 6), paint: path("M33 65 l8 4 M35 61 l9 5", "none", "#2a958e") + path("M82 63 l-6 4", "none", "#e34a69"),
};
const beret = (c: string) => path("M50 18 Q41 6 50 8 L57 16", c) + path("M33 29 C14 17 73 4 85 18 Q94 29 73 31 Q50 29 33 36Z", c) + path("M37 24 q4 -5 15 -5", "none", "#ffffff97");
const hats: Record<string, string> = {
  beret: beret("#ef5362"), legend: beret("#653782") + star(70, 22, 9),
  detective: path("M32 28 Q38 -2 76 16 Q86 22 87 36Z", "#c78f55") + path("M60 13 Q45 18 46 28 M68 14 Q60 20 61 30 M40 20 L80 28", "none", "#805031") + path("M72 32 Q29 40 23 27 Q25 21 72 32Z", "#b7754d"),
  crown: path("M39 33 L33 12 49 21 60 6 71 21 87 12 81 33Z", gold) + path("M55 25 l5 -7 5 7 -5 5Z", "#f25b79"),
  witch: path("M39 30 L61 4 83 12 68 13 81 30Z", "#664590") + oval(60, 31, 37, 6, "#8554ab", true) + star(61, 24, 7),
  bow: both(path("M60 26 Q35 3 36 25 Q34 48 60 26Z", "#e44b75")) + oval(60, 26, 7, 7, pink, true),
  cap: path("M32 32 C36 4 84 4 87 32Z", "#4480d0") + oval(71, 32, 23, 5, "#92d9ff", true) + star(56, 23, 6),
  top: path("M41 32 L38 7 H80 L78 32Z", "#4e4964") + path("M42 25 H77", "none", pink) + oval(60, 32, 30, 4, "#65527f", true),
  chef: path("M39 36 L39 26 C20 17 37 4 47 13 Q60 -5 73 13 C91 4 97 23 81 26 L81 36Z", "#fff") + path("M39 28 H81"),
  headset: path("M22 51 C16 0 104 0 98 51", "none", "#573879") + both(oval(24, 54, 8, 14, "#a67ddb", true)),
  sprout: path("M60 28 Q56 4 38 10 Q43 22 60 20 Q72 -1 86 8 Q80 21 60 20", "#93ce68"),
  flower: [0,1,2,3,4].map(i=>oval(81+9*Math.cos(i*1.257),30+9*Math.sin(i*1.257),6,6,pink,true)).join("") + oval(81,30,6,6,gold,true),
};
const coats: Record<string, string> = {
  stargazer: "#1b6096", apron: "#439b91", cape: "#81336d", sherlock: "#bb814c", robe: "#5a4489", royal: "#cb4752", hood: "#64cbbb", sailor: "#f7fbfe", master: "#313c68",
};
function outfit(id: string, color: string) {
  const base = path("M40 74 Q26 104 45 107 H75 Q94 104 80 74Z", coats[id] ?? color);
  const cape = ["cape","royal","robe","master","stargazer"].includes(id);
  const back = cape ? path("M41 74 L22 107 Q60 95 98 107 L79 74Z", coats[id]) : "";
  const details: Record<string,string> = {
    stargazer: star(60,91,10) + star(46,96,4) + star(74,96,4),
    apron: path("M48 90 H72 V95 Q60 105 48 95Z", "#8dd4bf") + oval(64,94,3,2,gold),
    sherlock: path("M45 79 L60 91 75 79 M60 91 V105 M43 99 H77", "none", "#694033"),
    hood: both(path("M52 80 V91", "none", paper)) + path("M49 101 L54 95 H66 L71 101"),
    sailor: path("M43 82 L60 92 77 82", "none", "#4772b0") + path("M60 89 l-4 11 h8Z", "#fe5c68"),
  };
  return back + both(oval(47,105,10,6,color,true)) + base + (details[id] ?? (cape ? star(60,91,9) : oval(60,91,11,10,paper)));
}
const stick = path("M80 97 L98 67","none","#82552f");
const brush = (c: string) => stick + path("M91 72 L98 76 103 67 97 63Z", "#ddd") + path("M96 64 Q93 54 111 49 Q104 55 105 61 Q104 71 96 64Z",c);
const hands: Record<string,string> = {
  lens: stick + oval(99,63,13,13,"#d2f5ffe0",true) + path("M93 61 l4 -4","none","white"),
  brush: brush("#f45372"), goldbrush: brush(gold) + star(111,70,5),
  wand: stick + star(101,60,12),
  pencil: path("M76 96 L99 53 106 49 107 58 84 100Z","#ff9655") + path("M99 53 l8 5"),
  flag: path("M82 98 L96 48") + path("M96 48 L116 60 91 66Z","#f5647a"),
  balloon: path("M81 94 Q104 82 103 58") + oval(104,46,12,16,"#ef6e96",true),
  quill: stick + path("M92 77 Q86 56 114 42 L108 61 101 65 107 65 Q103 73 92 77","#aca9fe"),
};
const grounds: Record<string,string> = { sky:"#bce5fb",dot:"#ffd7b5",together:"#ffc4cc",night:"#414471",mint:"#baeada",sunset:"#ffa785",rose:"#ffdae5",gold:"#ffdf77",stripe:"#d9cbfb",rainbow:"#d2f2ff" };
function ground(id: string) {
  if (!id) return "";
  const patterns: Record<string,string> = {
    dot: both([30,60,90].map(y=>oval(y===60?12:20,y,5,5,paper)).join("")), night: both(star(18,39,5) + star(12,65,4) + star(102,83,5)),
    together: both(path("M16 73 Q-3 56 16 60 Q35 56 16 73Z","#fb6684","none")),
    sunset: oval(86,43,19,19,gold), sky: both(oval(20,56,14,6,"white") + oval(23,52,7,7,"white")),
    gold: both(star(18,78,8,paper) + star(22,32,6,paper)),
    stripe: both(path("M9 57 h15 M10 67 h15 M13 77 h15","none","white")),
    rainbow: ["#f88699","#faca68","#83cb93","#72bde9"].map((c,i)=>path(`M${6+i*4} 79 Q60 ${-46+i*8} ${114-i*4} 79`,"none",c)).join(""),
  };
  return oval(60,60,56,56,grounds[id]) + (patterns[id] ?? "");
}
const effects: Record<string,string> = {
  shine: both(star(14,76,8) + star(20,24,5)),
  music: both(path("M12 80 V58 l9 -3 V61 l-9 2","#775bdb") + oval(9,80,6,4,"#775bdb",true)),
  petals: both(oval(12,68,4,7,pink) + oval(24,90,5,3,"#e96185") + oval(16,21,3,6,pink)),
  bubbles: both(oval(14,78,8,8,"#afdffb87",true) + oval(12,75,2,2,"white") + oval(10,45,4,4,"#98e7fa",true)),
  aura: both(star(16,38,9,pink)+star(10,63,7,"#7bdeee")+star(18,88,9)),
};
export function titleOf(avatar: Avatar) {
  return byId.get(avatar.title)?.name ?? "";
}
export function portrait(value: Avatar, mood: Mood = "idle", prop = "") {
  const a = cleanAvatar(value);
  const color = fur[a.body];
  const hand = prop || a.hand;
  return `<svg class="portrait av-${mood}" data-body="${a.body}" data-hat="${a.hat}" viewBox="0 0 120 120" role="img"
      aria-label="${Object.values(a).filter(Boolean).map((id) => byId.get(id)!.name).join("・")}"
      color="${ink}" stroke="currentColor" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round">
    ${ground(a.bg)}${outfit(a.coat,color)}${head(a.body)}${expression(mood,a.body)}${face[a.face] ?? ""}${hats[a.hat] ?? ""}
    <g class="av-paw">${hands[hand] ?? ""}${oval(82,89,8,8,color,true)}</g>${oval(38,89,8,8,color,true)}
    <g class="av-fx">${effects[a.fx] ?? ""}</g></svg>`;
}
