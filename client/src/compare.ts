import { ART_HEIGHT, ART_WIDTH } from "../../shared/src/art";
import type { RoundAnswer } from "../../shared/src/protocol";
import { drawAnswerLayer } from "./paint";

// 原画と完成絵を同じ座標で重ね、境目だけ動かす。PNGには境界線を含めない。
export function compare(host: HTMLElement, image: CanvasImageSource, answer: RoundAnswer) {
  const wrap = document.createElement("div");
  wrap.className = "compare-sheet";
  wrap.innerHTML = '<canvas></canvas><canvas></canvas><i aria-hidden="true">↔</i><input type="range" min="0" max="100" value="50" aria-label="左は元の絵、右は完成した絵">';
  const [finished, original] = wrap.querySelectorAll("canvas");
  for (const canvas of [finished, original]) {
    canvas.width = ART_WIDTH;
    canvas.height = ART_HEIGHT;
    canvas.getContext("2d")!.drawImage(image,0,0,ART_WIDTH,ART_HEIGHT);
  }
  drawAnswerLayer(finished.getContext("2d")!,answer,false);
  const range = wrap.querySelector("input")!;
  range.oninput = () => wrap.style.setProperty("--split",range.value+"%");
  host.append(wrap);
  return wrap;
}
