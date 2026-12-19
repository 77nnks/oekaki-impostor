import type { Sketch, SketchLine } from "../../shared/src/protocol";
import { ART_WIDTH as W, ART_HEIGHT as H, findArt } from "../../shared/src/art";
import { bindZoom, zoomButtons } from "./zoom";
import { loadArt } from "./paint";

const colors = ["#382c38","#ee515b","#fc982c","#ffd453","#389963","#1f97ba","#594baa","#ffffff"];
export const easel = `<div class="easel"><div class="sheet"><canvas tabindex="0" aria-label="お絵描き用紙" width="${W}" height="${H}"></canvas></div>${zoomButtons}</div>`;
export const toolbox = `<div class="kit">
  <input type="color" value="#382c38" aria-label="好きな色">
  <div class="swatches"></div>
  <label>太さ <output>10</output><input aria-label="太さ" type="range" min="1" max="80" value="10"></label>
  <label><input type="checkbox" checked> 手ぶれ補正</label>
  <button class="rub" aria-pressed="false">消しゴム</button>
  <button class="back-line">↶ 戻す</button><button class="forward-line">↷ やり直す</button>
  <button class="wipe">全消去</button></div>`;

function surface() {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  return c.getContext("2d")!;
}

function trace(g: CanvasRenderingContext2D, s: SketchLine) {
  g.globalCompositeOperation = s.erase ? "destination-out" : "source-over";
  g.strokeStyle = s.color;
  g.lineWidth = s.width;
  g.lineJoin = g.lineCap = "round";
  g.beginPath();
  const p = s.points;
  g.moveTo(p[0], p[1]);
  if (p.length === 2) g.lineTo(p[0]+.01,p[1]);
  for (let i=2; i<p.length; i+=2) g.lineTo(p[i],p[i+1]);
  g.stroke();
}

// 前の人の線は背景に合成し、消しゴムが届かないようにする。
export function sketch(root: HTMLElement, work: Sketch, change?: (lines: SketchLine[])=>void) {
  const canvas = root.querySelector("canvas")!;
  const g = canvas.getContext("2d")!;
  const base = surface(), layer = surface();
  const focus = bindZoom(canvas);
  const original = work.layers.at(-1) ?? [];
  let lines = original;
  let playback = 0;
  let loaded = false;
  const display = () => {
    g.drawImage(base.canvas,0,0);
    g.drawImage(layer.canvas,0,0);
  };
  function paint() {
    layer.clearRect(0,0,W,H);
    for (const s of lines) trace(layer,s);
    display();
  }
  const art = findArt(work.art);
  const ready = (art ? loadArt(art.id,art.palette) : Promise.resolve(null)).then(img=>{
    base.fillStyle = "white";
    base.fillRect(0,0,W,H);
    if (img) base.drawImage(img,0,0,W,H);
    for (const part of work.layers.slice(0,-1)) {
      layer.clearRect(0,0,W,H);
      part.forEach(s=>trace(layer,s));
      base.drawImage(layer.canvas,0,0);
    }
    loaded = true;
    paint();
    return img;
  });
  async function replay() {
    const id = ++playback;
    const img = await ready;
    focus?.(1);
    const bg = surface(), ink = surface();
    const partial = surface();
    bg.fillStyle = "white";
    bg.fillRect(0,0,W,H);
    if (img) bg.drawImage(img,0,0,W,H);
    const parts = [...work.layers.slice(0,-1),lines];
    const count = parts.flat().reduce((n,s)=>n+s.points.length/2,0);
    const start = performance.now();
    let index=0,row=0,done=0;
    function frame(now:number) {
      if (id !== playback || !canvas.isConnected) return;
      const limit = Math.floor((now-start)*count/4500);
      while (index<parts.length) {
        const s = parts[index][row];
        if (!s) {
          bg.drawImage(ink.canvas,0,0);
          ink.clearRect(0,0,W,H);
          index++; row=0;
          continue;
        }
        if (done+s.points.length/2 > limit) {
          partial.clearRect(0,0,W,H);
          partial.globalCompositeOperation="source-over";
          partial.drawImage(ink.canvas,0,0);
          if (limit>done) trace(partial,{...s,points:s.points.slice(0,2*(limit-done))});
          break;
        }
        trace(ink,s);
        done+=s.points.length/2;
        row++;
      }
      g.drawImage(bg.canvas,0,0);
      g.drawImage(partial.canvas,0,0);
      if (index<parts.length) requestAnimationFrame(frame);
      else paint();
    }
    requestAnimationFrame(frame);
  }
  function download() {
    if (!loaded) return;
    playback++;
    paint();
    const link = document.createElement("a");
    link.href = canvas.toDataURL();
    link.download = "お絵描き-"+Date.now()+".png";
    link.click();
  }
  if (change) {
    const kit = root.querySelector<HTMLElement>(".kit")!;
    const picker = kit.querySelector<HTMLInputElement>('[type=color]')!;
    const width = kit.querySelector<HTMLInputElement>('[type=range]')!;
    const smooth = kit.querySelector<HTMLInputElement>('[type=checkbox]')!;
    const undo = kit.querySelector<HTMLButtonElement>(".back-line")!;
    const redo = kit.querySelector<HTMLButtonElement>(".forward-line")!;
    const rubber = kit.querySelector<HTMLButtonElement>(".rub")!;
    let erase = false;
    const history: SketchLine[][] = [], future: SketchLine[][] = [];
    let recent = [...colors];
    const use = (value:boolean) => {
      erase=value;
      rubber.setAttribute("aria-pressed",String(value));
    };
    const palette = () => {
      const box = kit.querySelector(".swatches")!;
      box.replaceChildren(...recent.map(color=>{
        const b = document.createElement("button");
        b.style.background = color;
        b.ariaLabel = color;
        b.onclick = ()=>{ picker.value=color; use(false); };
        return b;
      }));
    };
    palette();
    rubber.onclick = ()=>use(!erase);
    picker.oninput = ()=>use(false);
    width.oninput = ()=>kit.querySelector("output")!.value=width.value;
    let active: SketchLine | undefined;
    function set(next: SketchLine[]) {
      playback++;
      active=undefined;
      lines=next;
      undo.disabled=!history.length;
      redo.disabled=!future.length;
      paint();
      change?.(lines);
    }
    function commit(next: SketchLine[]) {
      history.push(lines);
      if (history.length>200) history.shift();
      future.length=0;
      set(next);
    }
    undo.disabled=redo.disabled=true;
    undo.onclick=()=>{ if(history.length){future.push(lines); set(history.pop()!);} };
    redo.onclick=()=>{ if(future.length){history.push(lines); set(future.pop()!);} };
    kit.querySelector<HTMLButtonElement>(".wipe")!.onclick=()=>{if(lines.length) commit([]);};
    root.onkeydown=e=>{
      if(e.target===canvas && !e.ctrlKey && !e.metaKey) {
        if(e.key.toLowerCase()==="e") use(true);
        if(e.key.toLowerCase()==="p") use(false);
      }
      if ((e.ctrlKey || e.metaKey) && ["z","y"].includes(e.key.toLowerCase())) {
        e.preventDefault();
        (e.shiftKey || e.key.toLowerCase()==="y" ? redo : undo).click();
      }
    };
    let remaining=0;
    function point(e:PointerEvent,final=false) {
      if (!active || remaining<2) return;
      const r=canvas.getBoundingClientRect();
      const p=active.points;
      const add=(v:number,max:number,last:number)=>{
        const a = !final && smooth.checked && last!=null ? last*.48+v*.52 : v;
        return Math.round(Math.min(max,Math.max(0,a)));
      };
      const x=add((e.clientX-r.left)*W/r.width,W,p.at(-2)!);
      const y=add((e.clientY-r.top)*H/r.height,H,p.at(-1)!);
      if (x===p.at(-2) && y===p.at(-1)) return;
      p.push(x,y);
      remaining-=2;
      trace(layer,{...active,points:p.slice(-4)});
      display();
    }
    canvas.onpointerdown=e=>{
      if(!loaded || active || e.button!==0 || !e.isPrimary) return;
      remaining = root.matches("dialog") ? Infinity : 24000-lines.reduce((n,l)=>n+l.points.length,0);
      if(remaining<2 || (!root.matches("dialog") && lines.length>=300)) {
        root.querySelector("output")!.textContent="上限";
        return;
      }
      playback++;
      canvas.focus({preventScroll:true});
      canvas.setPointerCapture(e.pointerId);
      active={color:picker.value,width:+width.value,erase,points:[]};
      point(e);
    };
    canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId)) point(e);};
    canvas.onpointerup=e=>{
      if(!active || !canvas.hasPointerCapture(e.pointerId)) return;
      point(e,true);
      if(!erase) {
        recent=[active.color,...recent.filter(c=>c!==active!.color)].slice(0,8);
        palette();
      }
      commit([...lines,active]);
    };
    canvas.onlostpointercapture=()=>{if(active){active=undefined;paint();}};
  }
  return {replay, download, ready};
}
