import {nearMiss,radius} from "./nearMiss";
// 結果画面のアルバム。答え合わせを受信した回だけ、待合室に戻るまで手元に残す。
import { ART_HEIGHT, ART_WIDTH, findArt } from "../../shared/src/art";
import {award,podium} from "../../shared/src/moments";
import {panel as openPanel} from "./panel";
import type { Phase, RoundAnswer } from "../../shared/src/protocol";
import { compare } from "./compare";
import { makeMovie, movieType } from "./movie";
import { drawAnswerLayer, loadArt } from "./paint";

type Entry = { artId: string; palette: string[]; answer: RoundAnswer };
const entries = new Map<number, Entry>();
let dialog: HTMLDialogElement | undefined;

type Scene={entry:Entry;caption:string;cycle:number;title:string;rank:number};
const moments:Scene[]=[],best:Scene[]=[];
export function clearMoments(){
  document.querySelector<HTMLDialogElement>(".moment-book")?.close();
  moments.length=best.length=0;
}
export function momentCount(){return moments.length}
export function openMoments(){
  if(!moments.length)return;
  const book=openPanel("moment-book","今夜の名場面",'<div class="scene-tabs"><button>ベスト3</button><button>珍プレー名鑑</button></div><canvas></canvas><p></p><nav><button>前へ</button><b></b><button>次へ</button></nav>');
  const canvas=book.querySelector("canvas")!;
  canvas.width=ART_WIDTH;canvas.height=ART_HEIGHT;
  const ctx=canvas.getContext("2d")!;
  const [prev,next]=book.querySelectorAll<HTMLButtonElement>("nav button");
  const [top,history]=book.querySelectorAll<HTMLButtonElement>(".scene-tabs button");
  let list=best;
  top.onclick=()=>{list=best;void page(0)};
  history.onclick=()=>{list=moments;void page(0)};
  let revision=0;
  async function page(index:number){
    const token=++revision;
    const {caption,entry,cycle,title}=list[index];
    top.setAttribute("aria-pressed",String(list===best));
    history.setAttribute("aria-pressed",String(list===moments));
    book.querySelector("b")!.textContent=`${index+1} / ${list.length}`;
    book.querySelector("p")!.textContent=(list===best?["🥇","🥈","🥉"][index]:"🏅")+title+"　"+caption;
    prev.disabled=index===0;next.disabled=index===list.length-1;
    prev.onclick=()=>page(index-1);next.onclick=()=>page(index+1);
    ctx.clearRect(0,0,ART_WIDTH,ART_HEIGHT);
    const img=await loadArt(entry.artId,entry.palette);
    if(!book.open || revision!==token)return;
    ctx.drawImage(img,0,0,ART_WIDTH,ART_HEIGHT);
    drawAnswerLayer(ctx,{...entry.answer,strokes:entry.answer.strokes.filter(s=>s.cycle<=cycle)},true);
    for(const f of entry.answer.judges[cycle].finds){
      if(!f.tap || f.alreadyFound)continue;
      ctx.beginPath();ctx.arc(f.tap.x,f.tap.y,29,0,2*Math.PI);
      ctx.lineWidth=12;ctx.strokeStyle="white";ctx.stroke();
      ctx.lineWidth=7;ctx.strokeStyle=f.hit?"#128771":"#ed4b33";ctx.stroke();
    }
  }
  void page(0);
}

export function rememberAnswer(phase: Phase | undefined, answer: RoundAnswer,players:{id:string;name:string}[]) {
  if (phase?.kind !== "playing" || phase.step !== "roundEnd" || phase.round !== answer.round) return;
  const entry={artId:phase.artId,palette:phase.palette,answer};
  if(!entries.has(answer.round)){
    const name=players.find(p=>p.id===answer.drawerId)?.name??"";
    answer.judges.forEach((j,cycle)=>{
      const prize=award(j,players,answer.drawerId);
      if(!prize)return;
      const scene={entry,cycle,...prize,caption:`${name}の公開${cycle+1} ・ ${prize.caption}`};
      moments.unshift(scene);
      podium(best,scene);
    });
    moments.length=Math.min(12,moments.length);
  }
  entries.set(answer.round,entry);
}

export function clearGallery() {
  document.querySelector<HTMLDialogElement>(".highlight-film")?.close();
  dialog?.close();
  entries.clear();
}

export function galleryButton() {
  return entries.size ? `<button class="open-gallery">絵を見返す・保存する（${entries.size}枚）</button>` : "";
}

const modes = { original: "元の絵", finished: "完成", answer: "答え", pair: "2枚を並べる" };
type Mode = keyof typeof modes;

async function makePng(entry: Entry, mode: Mode) {
  const { artId, palette, answer } = entry;
  const image = await loadArt(artId, palette);
  const canvas = document.createElement("canvas");
  canvas.width = mode === "pair" ? ART_WIDTH * 2 : ART_WIDTH;
  canvas.height = ART_HEIGHT;
  const g = canvas.getContext("2d")!;
  if (mode === "pair") g.translate(ART_WIDTH, 0);
  g.drawImage(image, 0, 0, ART_WIDTH, ART_HEIGHT);
  if (mode !== "original") drawAnswerLayer(g, answer, mode === "answer");
  if (mode === "pair") {
    // 境目を越えた太い筆が元絵にかからないよう、左側を最後に描く。
    g.resetTransform();
    g.drawImage(image, 0, 0, ART_WIDTH, ART_HEIGHT);
  }
  // 出力には絵と加筆だけを使い、名前・指摘位置・部屋コードは入れない。
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("PNGを作成できません");
  return new File([blob], `oekaki-${answer.round + 1}-${artId}-${mode}.png`, { type: blob.type });
}

export function openGallery() {
  if (!entries.size || dialog?.open) return;
  const panel = document.createElement("dialog");
  dialog = panel;
  panel.className = "gallery";
  panel.setAttribute("aria-labelledby", "gallery-title");
  panel.innerHTML = `
    <header><h2 id="gallery-title">この試合のアルバム</h2><button class="compare-gallery" aria-pressed="false">比較</button><button class="close-gallery" aria-label="閉じる">×</button></header>
    <select aria-label="ラウンドを選ぶ"></select>
    <div class="gallery-preview"><img alt=""></div>
    <div class="gallery-modes" role="group" aria-label="保存する絵">
      ${Object.entries(modes).map(([key, label]) => `<button data-mode="${key}">${label}</button>`).join("")}
    </div>
    <p role="status"></p>
    <div class="gallery-actions"><button class="save-png primary" disabled>PNGで保存</button><button class="share-png" hidden>画像を共有</button></div>`;
  document.body.append(panel);
  const select = panel.querySelector("select")!;
  for (const [round, entry] of entries) {
    const theme = findArt(entry.artId)?.theme ?? "お題";
    select.add(new Option(`ラウンド ${round + 1}　${theme}`, String(round)));
  }
  const preview = panel.querySelector("img")!;
  const status = panel.querySelector("p")!;
  const save = panel.querySelector<HTMLButtonElement>(".save-png")!;
  const share = panel.querySelector<HTMLButtonElement>(".share-png")!;
  const buttons = panel.querySelectorAll<HTMLButtonElement>("[data-mode]");
  const toggle = panel.querySelector<HTMLButtonElement>(".compare-gallery")!;
  // 動画は作れるブラウザでだけ出す
  const movie = document.createElement("button");
  movie.className = "make-movie";
  movie.textContent = "▶ 動画";
  if (movieType()) panel.querySelector(".gallery-modes")!.append(movie);
  let recording: AbortController | undefined;
  let split = false;
  let mode: Mode = "finished";
  let file: File | undefined;
  let url = "";
  let revision = 0;

  /** 前の表示を片付けて、新しく作り始める */
  const begin = () => {
    recording?.abort();
    recording = undefined;
    panel.querySelectorAll(".compare-sheet, .gallery-preview :is(canvas, video)").forEach((el) => el.remove());
    movie.setAttribute("aria-pressed", "false");
    save.textContent = "PNGで保存";
    share.textContent = "画像を共有";
    share.hidden = true;
    save.disabled = true;
    file = undefined;
    preview.removeAttribute("src");
    preview.alt = "";
    if (url) URL.revokeObjectURL(url);
    url = "";
    return ++revision;
  };
  const update = async () => {
    const current = begin();
    preview.hidden = split;
    toggle.setAttribute("aria-pressed",String(split));
    const entry = entries.get(Number(select.value))!;
    buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
    status.textContent = "画像を準備中…";
    try {
      if (split) {
        const image = await loadArt(entry.artId,entry.palette);
        if (revision !== current || !panel.open) return;
        compare(preview.parentElement!,image,entry.answer);
      }
      const png = await makePng(entry, mode);
      if (revision !== current || !panel.open) return;
      file = png;
      url = URL.createObjectURL(png);
      preview.src = url;
      preview.alt = select.selectedOptions[0].text + " " + modes[mode];
      save.disabled = false;
      share.hidden = !navigator.canShare?.({ files: [png] });
      status.textContent = split ? "左が元の絵、右が完成。保存は完成絵です。" : mode === "pair" ? "左が元の絵、右が完成した絵です。" : "名前や部屋コードは画像に入りません。";
    } catch {
      if (revision === current) status.textContent = "画像を作れませんでした。もう一度選んでください。";
    }
  };
  movie.onclick = async () => {
    const current = begin();
    const entry = entries.get(Number(select.value))!;
    split = false;
    toggle.setAttribute("aria-pressed", "false");
    buttons.forEach((b) => b.setAttribute("aria-pressed", "false"));
    movie.setAttribute("aria-pressed", "true");
    save.textContent = "動画を保存";
    share.textContent = "動画を共有";
    preview.hidden = true;
    const canvas = document.createElement("canvas");
    preview.after(canvas);
    status.textContent = "動画を準備中…";
    const control = recording = new AbortController();
    try {
      const image = await loadArt(entry.artId, entry.palette);
      const blob = await makeMovie(canvas, image, entry.answer, control.signal, (ratio) => {
        status.textContent = `描いた順に録画しています… ${Math.floor(ratio * 100)}%`;
      });
      if (revision !== current || !panel.open) return;
      file = new File([blob], `oekaki-${entry.answer.round + 1}-${entry.artId}.${blob.type.endsWith("mp4") ? "mp4" : "webm"}`, { type: blob.type });
      url = URL.createObjectURL(file);
      const video = document.createElement("video");
      Object.assign(video, { src: url, controls: true, loop: true, muted: true, playsInline: true, autoplay: true });
      canvas.replaceWith(video);
      save.disabled = false;
      share.hidden = !navigator.canShare?.({ files: [file] });
      status.textContent = "名前や部屋コードは動画に入りません。";
    } catch {
      if (revision === current && panel.open) status.textContent = "動画を作れませんでした。録画中は画面を開いたまま、もう一度「動画」を押してください。";
    } finally {
      control.abort(); // 画面を離れたかどうかの見張りも、ここで外れる
    }
  };
  toggle.onclick = () => {
    split = !split;
    mode = "finished";
    void update();
  };
  select.onchange = update;
  buttons.forEach((b) => b.onclick = () => {
    split = false;
    mode = b.dataset.mode as Mode;
    void update();
  });
  save.onclick = () => {
    if (!file) return;
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    link.click();
    status.textContent = "保存できない場合は、絵を長押しまたは右クリックしてください。";
  };
  share.onclick = async () => {
    if (!file) return;
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) status.textContent = "共有できませんでした。保存はできます。";
    }
  };
  panel.querySelector<HTMLButtonElement>(".close-gallery")!.onclick = () => panel.close();
  panel.onclose = () => {
    recording?.abort();
    if (url) URL.revokeObjectURL(url);
    panel.remove();
    if (dialog === panel) dialog = undefined;
  };
  panel.showModal();
  void update();
}

// 各ラウンドで一番得点の大きい加筆を選び、元絵と答えを切り替える。
export function highlights(players:{id:string;name:string}[]) {
  const scenes=[...entries.values()].filter(e=>e.answer.strokes.some(s=>s.stroke.brush!=="eraser"));
  function priority({answer:a}:typeof scenes[number]){
    const hits=new Set(a.judges.flatMap(j=>j.finds.filter(f=>f.hit).map(f=>f.playerId)));
    if(!hits.size && a.cycles.some(c=>c.points>0)) return 2;
    return hits.size===1 && players.length>2 ? 1 : 0;
  }
  const points=(e:Entry)=>Math.max(0,...e.answer.cycles.map(c=>c.kept));
  scenes.sort((a,b)=>priority(b)-priority(a)||points(b)-points(a));
  const closest=scenes.flatMap(entry=>{
    const miss=nearMiss(entry.answer);
    return miss?[{entry,miss}]:[];
  }).sort((a,b)=>a.miss.gap-b.miss.gap)[0];
  const film=document.createElement("dialog");
  film.className="panel highlight-film";
  film.innerHTML='<header><h2>名場面</h2><button>閉じる</button></header><canvas></canvas><p></p>';
  document.body.append(film);
  film.showModal();
  film.querySelector("button")!.onclick=()=>film.close();
  const canvas=film.querySelector("canvas")!;
  canvas.width=ART_WIDTH;
  canvas.height=ART_HEIGHT;
  const g=canvas.getContext("2d")!;
  const label=film.querySelector("p")!;
  const name=(id:string)=>players.find(p=>p.id===id)?.name??"";
  let index=0;
  let timer=0;
  film.onclose=()=>{clearTimeout(timer);canvas.getAnimations().forEach(a=>a.cancel());film.remove()};
  let round=0;
  if(closest){
    const button=document.createElement("button");
    button.textContent="惜しい指摘";
    film.querySelector("header")!.insertBefore(button,film.querySelector("button"));
    button.onclick=async()=>{
      clearTimeout(timer);
      canvas.getAnimations().forEach(a=>a.cancel());
      const token=++round;
      if(index===-1){index=0;button.textContent="惜しい指摘";void scene();return}
      index=-1;
      button.textContent="最初から";
      const {entry,miss}=closest;
      const image=await loadArt(entry.artId,entry.palette);
      if(!film.open || token!==round)return;
      const a=entry.answer;
      g.drawImage(image,0,0,ART_WIDTH,ART_HEIGHT);
      drawAnswerLayer(g,{...a,strokes:a.strokes.filter(s=>s.cycle<=miss.cycle)},false);
      const w=ART_WIDTH/4,h=ART_HEIGHT/4;
      const x=Math.min(ART_WIDTH-w,Math.max(0,miss.tap.x-w/2));
      const y=Math.min(ART_HEIGHT-h,Math.max(0,miss.tap.y-h/2));
      g.drawImage(canvas,x,y,w,h,0,0,ART_WIDTH,ART_HEIGHT);
      g.save();
      g.scale(4,4);g.translate(-x,-y);
      g.beginPath();g.arc(miss.tap.x,miss.tap.y,radius,0,2*Math.PI);
      g.lineWidth=5;g.strokeStyle="white";g.stroke();
      g.lineWidth=2.5;g.strokeStyle="#df3924";g.stroke();
      g.beginPath();g.arc(miss.x,miss.y,6,0,2*Math.PI);
      g.fillStyle="#ffcf35";g.fill();g.stroke();
      g.restore();
      label.textContent=name(miss.playerId)+"の指摘 ・ 赤い円から黄色の印まであと約"+Math.ceil(miss.gap)+"px（原画）";
    };
  }
  async function scene() {
    const token=++round;
    const entry=scenes[index++];
    if(!entry) {
      if(!scenes.length) label.textContent="見返せる加筆がありません";
      else film.close();
      return;
    }
    const a=entry.answer;
    const image=await loadArt(entry.artId,entry.palette);
    if(!film.open || token!==round) return;
    const best=a.cycles.reduce((x,y)=>x.points>=y.points?x:y);
    const finders=[...new Set(a.judges.flatMap(j=>j.finds.filter(f=>f.hit).map(f=>f.playerId)))];
    const caption=!finders.length && best.points?"全員をだました！":finders.length===1 && players.length>2?"唯一の発見者 "+name(finders[0]):"発見した人 "+finders.length+"人";
    let left=ART_WIDTH,right=0,top=ART_HEIGHT,bottom=0;
    const cycle=a.cycles.indexOf(best);
    for(const s of a.strokes){
      if(s.cycle!==cycle || s.stroke.brush==="eraser")continue;
      const p=s.stroke.points;
      for(let i=0;i<p.length;i+=2){
        left=Math.min(left,p[i]); right=Math.max(right,p[i]);
        top=Math.min(top,p[i+1]); bottom=Math.max(bottom,p[i+1]);
      }
    }
    g.drawImage(image,0,0,ART_WIDTH,ART_HEIGHT);
    label.textContent=`${index}/${scenes.length}　${name(a.drawerId)}の加筆前`;
    timer=window.setTimeout(()=>{
      drawAnswerLayer(g,a,true);
      label.textContent=(index===1?"★ 注目の一枚　":"")+name(a.drawerId)+"　"+caption;
      if(right>=left && !document.documentElement.classList.contains("still") && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const scale=Math.max(1,Math.min(2.5,ART_WIDTH/(right-left+160),ART_HEIGHT/(bottom-top+160)));
        const shift=(center:number)=>Math.min(0,Math.max(1-scale,.5-center*scale))*100;
        const x=shift((left+right)/(2*ART_WIDTH)),y=shift((top+bottom)/(2*ART_HEIGHT));
        canvas.style.transformOrigin="0 0";
        const close=`translate(${x}%,${y}%) scale(${scale})`;
        canvas.animate({transform:["none",close,close,"none"]},{duration:2700,easing:"ease-in-out"});
      }
      timer=window.setTimeout(scene,3000);
    },1200);
  }
  void scene();
}
