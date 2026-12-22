// CPU が描き足す落書き。形は中心が(0,0)、幅と高さがおよそ-1〜1の点の列で持ち、大きさ・傾き・向きを変えて使う。
// 1つの落書きは、どの線も必ずほかの線につながるようにする(離れると、別々の加筆として採点されるため)。
import { ART_HEIGHT, ART_WIDTH } from "../../../shared/src/art";
import type { Rng } from "./rng";

/** x,y の列 */
type Line = number[];
/** main は1色目、accent は2色目で描く線 */
interface Doodle { main: Line[]; accent?: Line[] }

/** 楕円の弧。角度は度で、0が右、90が下 */
function arc(cx: number, cy: number, rx: number, ry: number, from = 0, to = 360): Line {
  const n = Math.max(4, Math.ceil(Math.abs(to - from) / 18));
  const out: Line = [];
  for (let i = 0; i <= n; i++) {
    const a = (from + (to - from) * i / n) * Math.PI / 180;
    out.push(cx + rx * Math.cos(a), cy + ry * Math.sin(a));
  }
  return out;
}
/** 中心から下へ抜ける、ひと巻き半の渦 */
function spiral(cx: number, cy: number, radius: number): Line {
  const out: Line = [];
  for (let i = 0; i <= 30; i++) {
    const a = (i * 18 - 90) * Math.PI / 180, r = radius * (.1 + .9 * i / 30);
    out.push(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
  return out;
}
function star(points: number, inner: number): Line {
  const out: Line = [];
  for (let i = 0; i <= points * 2; i++) {
    const a = i * Math.PI / points - Math.PI / 2, r = i % 2 ? inner : 1;
    out.push(r * Math.cos(a), r * Math.sin(a));
  }
  return out;
}

export const DOODLES: Readonly<Record<string, Doodle>> = {
  星: { main: [star(5, .45)] },
  ハート: { main: [[0, .9, -.75, .15, ...arc(-.45, -.3, .45, .45, 150, 360), ...arc(.45, -.3, .45, .45, 180, 390), .75, .15, 0, .9]] },
  花: { main: [arc(0, -.7, .35, .3), arc(.52, -.25, .35, .3), arc(.33, .3, .35, .3), arc(-.33, .3, .35, .3), arc(-.52, -.25, .35, .3)], accent: [arc(0, -.15, .26, .26)] },
  きのこ: { main: [[...arc(0, -.1, .95, .8, 180, 360), -.95, -.1]], accent: [[-.35, -.1, -.4, .8, .4, .8, .35, -.1], arc(-.4, -.45, .16, .14), arc(.3, -.5, .18, .15)] },
  魚: { main: [[...arc(-.2, 0, .75, .5, 20, 340), .95, .5, .95, -.5, .5, .17]], accent: [[-.2, -.48, .05, -.2, .05, .2, -.2, .48]] },
  気球: { main: [arc(0, -.35, .65, .65), [-.45, .1, -.2, .65], [.45, .1, .2, .65]], accent: [[-.25, .65, .25, .65, .2, 1, -.2, 1, -.25, .65]] },
  風船: { main: [arc(0, -.4, .5, .6), [0, .2, .12, .45, -.12, .7, 0, 1]] },
  ちょうちょ: { main: [arc(-.5, -.35, .48, .42), arc(.5, -.35, .48, .42), arc(-.4, .4, .38, .36), arc(.4, .4, .38, .36)], accent: [[0, -.6, 0, .7]] },
  傘: { main: [[...arc(0, 0, .95, .85, 180, 360), .48, -.12, 0, 0, -.48, -.12, -.95, 0]], accent: [[0, 0, 0, .75, ...arc(-.17, .75, .17, .2, 0, 180)]] },
  三日月: { main: [[...arc(0, 0, .9, .9, 50, 310), ...arc(.5, 0, .69, .69, 276, 84)]] },
  雲: { main: [[-.7, .4, ...arc(-.6, .1, .35, .3, 90, 270), ...arc(-.1, -.2, .45, .45, 190, 330), ...arc(.55, .1, .38, .3, 270, 450), -.7, .4]] },
  ヨット: { main: [[-.8, .5, .8, .5, .5, .9, -.5, .9, -.8, .5]], accent: [[0, .5, 0, -.9, .65, .25, 0, .25]] },
  おばけ: { main: [[-.6, .85, -.6, -.2, ...arc(0, -.2, .6, .7, 180, 360), .6, .85, .3, .6, 0, .85, -.3, .6, -.6, .85]] },
  王冠: { main: [[-.8, .6, -.9, -.5, -.4, .05, 0, -.75, .4, .05, .9, -.5, .8, .6, -.8, .6]] },
  鳥: { main: [[-1, -.35, -.55, -.6, -.2, -.35, 0, .1, .2, -.35, .55, -.6, 1, -.35]] },
  りんご: { main: [[0, -.35, ...arc(.4, .15, .5, .6, 255, 440), 0, .7, ...arc(-.4, .15, .5, .6, 100, 285), 0, -.35]], accent: [[0, -.35, .08, -.85, .45, -.8]] },
  音符: { main: [arc(-.35, .65, .3, .23), [-.05, .65, -.05, -.85, .55, -.55, .5, -.1]] },
  ねこ: { main: [[-.75, -.85, -.35, -.55, .35, -.55, .75, -.85, ...arc(0, .1, .8, .7, -20, 200), -.75, -.85]] },
  かたつむり: { main: [spiral(.2, 0, .68)], accent: [[.95, .7, -.6, .7, -.75, -.1, -.95, -.4]] },
  家: { main: [[-.65, -.1, -.65, .8, .65, .8, .65, -.1]], accent: [[-.9, -.05, 0, -.85, .9, -.05, -.9, -.05]] },
  さくらんぼ: { main: [arc(-.45, .55, .35, .35), arc(.4, .65, .35, .33)], accent: [[-.4, .2, .15, -.85, .4, .32]] },
  旗: { main: [[-.5, -.9, .75, -.5, -.5, -.05]], accent: [[-.5, .95, -.5, -.9]] },
};

/** 落書きを絵の上に置いた線にする。手描きに見えるよう、少し傾けて揺らす */
export function placeDoodle(rng: Rng, doodle: Doodle, x: number, y: number, radius: number) {
  const tilt = (rng() - .5) * .45, flip = rng() < .5 ? -1 : 1;
  const wide = 1 + (rng() - .5) * .3, phase = rng() * 6;
  const put = (line: Line) => {
    const out: number[] = [];
    for (let i = 0; i < line.length; i += 2) {
      // 揺れは場所だけで決める。つながっている線の端がずれないように
      const px = line[i] * flip * wide + .04 * Math.sin(phase + 5 * line[i + 1]);
      const py = line[i + 1] / wide + .04 * Math.sin(phase + 5 * line[i]);
      const at = (v: number, max: number) => Math.min(max - 1, Math.max(1, Math.round(v)));
      out.push(at(x + radius * (px * Math.cos(tilt) - py * Math.sin(tilt)), ART_WIDTH), at(y + radius * (px * Math.sin(tilt) + py * Math.cos(tilt)), ART_HEIGHT));
    }
    return out;
  };
  return { main: doodle.main.map(put), accent: (doodle.accent ?? []).map(put) };
}
