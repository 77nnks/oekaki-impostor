// 遊び方の案内(PC 用の画面部品)。タイトル・待合室・対戦中のどこからでも開ける説明と、
// 段階が変わったときに出す大きな案内(バナー)。絵は ChatGPT で作った画面用のイラスト。
import stepMemorize from "./assets/ui/step1-memorize.webp";
import stepDraw from "./assets/ui/step2-draw.webp";
import stepFind from "./assets/ui/step3-find.webp";
import stepAnswer from "./assets/ui/step4-answer.webp";


/** 段階ごとの絵 */
export const STEP_IMAGES = {
  memorize: stepMemorize,
  draw: stepDraw,
  find: stepFind,
  answer: stepAnswer,
} as const;

/** 遊び方の4つの場面 */
const STEPS: { img: string; title: string; body: string }[] = [
  {
    img: stepMemorize,
    title: "1. 覚える",
    body: "はじめにAIが描いた絵を数秒だけ見せます。見つける人は、どこに何があるかよく覚えておきます。",
  },
  {
    img: stepDraw,
    title: "2. こっそり描き足す",
    body: "描く人は、その絵の色だけを使ってこっそり描き足します。見つける人の画面は隠れています。たくさん塗るほど点になります。",
  },
  {
    img: stepFind,
    title: "3. 見つける",
    body: "描き足した絵を少しだけ公開。見つける人は「ここが変わった!」と思う所を1か所だけ指摘できます(見送りも可)。",
  },
  {
    img: stepAnswer,
    title: "4. 答え合わせ",
    body: "加筆を順に再生します。「元の絵」と「完成」を比べたり、公開ごとの指摘を確認したりできます。全員が1回ずつ描いたら試合終了。",
  },
];

/** 遊び方の説明(重ねて表示する) */
export function howtoHtml(): string {
  const cards = STEPS.map(
    (s) => `<div class="howto-step"><img src="${s.img}" alt="" draggable="false"><h3>${s.title}</h3><p>${s.body}</p></div>`,
  ).join("");
  return `<div class="howto-overlay" role="dialog" aria-label="遊び方">
    <div class="howto">
      <button class="close-howto" aria-label="閉じる">×</button>
      <h2>遊び方</h2>
      <nav class="guide-tabs"><button aria-pressed="true">試合の流れ</button><button aria-pressed="false">得点・道具</button></nav>
      <p class="lead">AIが描いた絵に、<b>ばれないように</b>こっそり描き足すゲームです。描く人と見つける人を順番に交代します。</p>
      <div class="howto-steps">${cards}</div>
      <div class="howto-points">
        <div class="pt draw"><h4>描く人の点</h4><p>塗った面積がそのまま点に。<br>ただし見破られると、<b>見つかった線を描いた回の分を没収</b>(ほかの回の分は残ります)。前の回の線も、あとの公開で見つかることがあります。</p></div>
        <div class="pt find"><h4>見つける人の点</h4><p>当たり <b>+30点</b> / はずれ <b>-10点</b><br>自信がなければ「見送る」で点は変わりません。</p></div>
        <div class="pt tools"><h4>描く道具</h4><p>絵から取った12色、太さ3段階、ペン・マーカー・水彩・鉛筆・スプレー。消しゴムはその回に自分が描いた線だけ消せます。</p></div>
      </div>
      <p class="hint">コツ: 大きく塗るほど点は伸びますが、目立つと見つかります。絵になじむ色と場所を選ぶのが勝負どころ。</p>
      <button class="close-howto primary big">わかった!</button>
    </div>
  </div>`;
}

/** 開く・閉じるボタンをつなぐ */
export function bindHowto(root: HTMLElement, open: (v: boolean) => void) {
  const guide = root.querySelector<HTMLElement>(".howto")!;
  const tabs = guide.querySelectorAll<HTMLButtonElement>(".guide-tabs button");
  tabs.forEach((btn,i) => btn.onclick = () => {
    guide.classList.toggle("show-points", i === 1);
    tabs.forEach(b => b.setAttribute("aria-pressed",String(b === btn)));
  });
  root.querySelectorAll(".close-howto").forEach((b) => b.addEventListener("click", () => open(false)));
  root.querySelector(".howto-overlay")?.addEventListener("click", (ev) => {
    if (ev.target === ev.currentTarget) open(false);
  });
}

/** 待合室に出す、遊び方の短いまとめ */
export function miniGuideHtml(): string {
  const items = STEPS.map((s) => `<li><img src="${s.img}" alt="" draggable="false"><span>${s.title.replace(/^\d\. /, "")}</span></li>`).join(
    `<li class="arrow">→</li>`,
  );
  return `<div class="mini-guide"><ol>${items}</ol><button class="open-howto link">遊び方をくわしく見る</button></div>`;
}
