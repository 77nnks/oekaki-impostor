// 落書き図鑑: 見破り挑戦と今日の挑戦で見つけた落書きを集める。
import { ART_HEIGHT as H, ART_WIDTH as W } from "../../shared/src/art";
import type { Stroke } from "../../shared/src/protocol";
import { DOODLES } from "../../server/src/game/doodles";
import { drawStroke, ring } from "./paint";
import { panel } from "./panel";
import { DOODLE_KEY, parseDoodles } from "./save";
import { DOODLE_NAMES, doodleOf, type Spot } from "./spot";

const load = () => parseDoodles(localStorage.getItem(DOODLE_KEY));

/** 見つけた落書きを1つ数える。画面に出す言葉を返す */
export function collect(name: string): string {
  const found = load();
  const isNew = !found[name];
  found[name] = (found[name] ?? 0) + 1;
  localStorage.setItem(DOODLE_KEY, JSON.stringify(found));
  if (!isNew) return "";
  return Object.keys(found).length === DOODLE_NAMES.length ? "　図鑑がそろった！ 称号「落書き博士」解放！" : "　図鑑に追加！";
}

function picture(name: string) {
  const { main, accent = [] } = DOODLES[name];
  const lines = (list: number[][]) => list.map((line) => `<polyline points="${line.map((n) => n.toFixed(2)).join(" ")}"/>`).join("");
  return `<svg viewBox="-1.2 -1.2 2.4 2.4" aria-hidden="true">${lines(main)}<g>${lines(accent)}</g></svg>`;
}

export function openBook() {
  const found = load();
  const count = Object.keys(found).length;
  panel("doodle-book", "落書き図鑑", `
    <p>${count === DOODLE_NAMES.length ? "全部そろった！ 称号「落書き博士」をマイアトリエで使えるよ。" : `${count} / ${DOODLE_NAMES.length}種類　全部見つけると称号「落書き博士」`}</p>
    <ul>${DOODLE_NAMES.map((name) => found[name]
      ? `<li class="found">${picture(name)}<b>${name}</b><small>${found[name]}回</small></li>`
      : `<li>${picture(name)}<b>？？？</b><small>まだ</small></li>`).join("")}</ul>`);
}

/** 図鑑を開くボタン。挑戦の始まりと終わりに出す */
export function bookButton(before: HTMLElement) {
  const button = document.createElement("button");
  button.className = "to-book";
  button.onclick = openBook;
  before.before(button);
  return (show: boolean) => {
    button.hidden = !show;
    button.textContent = `図鑑 ${Object.keys(load()).length}/${DOODLE_NAMES.length}`;
  };
}

/** 答え合わせで、元の絵と増えたあとの絵を切り替えるボタン */
export function swapButton(before: HTMLElement, art: CanvasRenderingContext2D, marks: CanvasRenderingContext2D) {
  const button = document.createElement("button");
  button.className = "swap";
  button.hidden = true;
  before.before(button);
  return {
    hide: () => { button.hidden = true; },
    show(img: CanvasImageSource, strokes: Stroke[], spot: Spot, color: string) {
      let original = false;
      const draw = () => {
        art.drawImage(img, 0, 0, W, H);
        if (!original) for (const s of strokes) drawStroke(art, s);
        marks.clearRect(0, 0, W, H);
        ring(marks, spot, color);
        button.textContent = original ? `「${doodleOf(spot)}」に戻す` : "元の絵を見る";
      };
      button.onclick = () => { original = !original; draw(); };
      button.hidden = false;
      draw();
    },
  };
}
