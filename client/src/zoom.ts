export const zoomButtons = `<div class="zoom">
        <button class="pan" title="ドラッグで移動" hidden>移動</button>
        <button class="minus" aria-label="縮小">−</button>
        <button class="reset" aria-label="全体に戻す" title="全体に戻す">1×</button>
        <button class="plus" aria-label="拡大">＋</button></div>`;
// 絵と入力面を一緒に動かす。座標変換は変形後の ink の矩形を使う。
export function bindZoom(ink: HTMLCanvasElement) {
  const frame = ink.parentElement!;
  const controls = frame.parentElement!.querySelector(".zoom");
  if (!controls) return;
  const pan = controls.querySelector<HTMLButtonElement>(".pan")!;
  const reset = controls.querySelector<HTMLButtonElement>(".reset")!;
  const plus = controls.querySelector<HTMLButtonElement>(".plus")!;
  const minus = controls.querySelector<HTMLButtonElement>(".minus")!;
  let level = 1, x = 0, y = 0, moving = false;
  let drag: {id:number; x:number; y:number} | undefined;
  const clamp = (v:number) => Math.max(1-level, Math.min(0,v));
  function apply() {
    x = clamp(x);
    y = clamp(y);
    frame.style.setProperty("--view", 'translate('+x*100+'%,'+y*100+'%) scale('+level+')');
    if (level === 1) moving = false;
    pan.hidden = level === 1;
    pan.setAttribute("aria-pressed", String(moving));
    frame.classList.toggle("moving", moving);
    reset.textContent = Math.round(level*10)/10+"×";
    minus.disabled = level === 1;
    plus.disabled = level === 4;
  }
  function zoom(next:number, cx=.5, cy=.5) {
    if (drag || ink.matches(":active")) return;
    next = Math.max(1, Math.min(4, Math.round(next)));
    x = cx - (cx-x)*next/level;
    y = cy - (cy-y)*next/level;
    level = next;
    apply();
  }
  plus.onclick = () => zoom(level+1);
  minus.onclick = () => zoom(level-1);
  reset.onclick = () => zoom(1);
  pan.onclick = () => { moving = !moving; apply(); };
  frame.addEventListener("wheel", e => {
    if (e.ctrlKey || !e.deltaY) return;
    e.preventDefault();
    const r = frame.getBoundingClientRect();
    zoom(level-Math.sign(e.deltaY), (e.clientX-r.left)/r.width, (e.clientY-r.top)/r.height);
  }, {passive:false});
  // キャンバスにフォーカスがある間だけ、スペースで一時的に移動する。
  let space=false;
  ink.addEventListener("keydown",e=>{
    if(e.code==="Space" && level>1) {
      e.preventDefault();
      space=true;
    }
  });
  ink.addEventListener("keyup",e=>{if(e.code==="Space") space=false;});
  ink.addEventListener("blur",()=>{space=false;});
  // 2本目で入力面からフレームにキャプチャを移し、描画中の線や指摘を破棄する。
  const fingers = new Map<number,PointerEvent>();
  let pinch: {distance:number; scale:number; u:number; v:number} | undefined;
  function gesture() {
    const [a,b] = fingers.values();
    const r = frame.getBoundingClientRect();
    return {
      distance: Math.max(1,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)),
      cx: ((a.clientX+b.clientX)/2-r.left)/r.width,
      cy: ((a.clientY+b.clientY)/2-r.top)/r.height,
    };
  }
  function lift(e:PointerEvent) {
    if(fingers.delete(e.pointerId) && fingers.size<2) pinch=undefined;
  }
  frame.addEventListener("pointercancel",lift,true);
  frame.addEventListener("pointerup",lift,true);
  frame.addEventListener("pointerdown", e => {
    if(e.pointerType==="touch"){
      fingers.set(e.pointerId,e);
      if(fingers.size>=2){
        e.stopPropagation();
        drag=undefined;
        for(const id of fingers.keys()) frame.setPointerCapture(id);
        const {distance,cx,cy}=gesture();
        pinch={distance,scale:level,u:(cx-x)/level,v:(cy-y)/level};
        return;
      }
    }
    if (e.isPrimary && !moving && !(level>1 && (space || e.button===1))) return;
    e.stopPropagation();
    if (!e.isPrimary || drag) return;
    frame.setPointerCapture(e.pointerId);
    drag = {id:e.pointerId,x:e.clientX,y:e.clientY};
  }, true);
  frame.addEventListener("pointermove", e => {
    if(fingers.has(e.pointerId)){
      fingers.set(e.pointerId,e);
      if(pinch){
        const {distance,cx,cy}=gesture();
        level=Math.max(1,Math.min(4,pinch.scale*distance/pinch.distance));
        x=cx-pinch.u*level;
        y=cy-pinch.v*level;
        apply();
        return;
      }
    }
    if (!drag || drag.id!==e.pointerId) return;
    x += (e.clientX-drag.x)/frame.clientWidth;
    y += (e.clientY-drag.y)/frame.clientHeight;
    drag.x = e.clientX;
    drag.y = e.clientY;
    apply();
  });
  frame.addEventListener("lostpointercapture", e => { if (drag?.id===e.pointerId) drag=undefined; });
  apply();
  // 自動再生時だけ注目する加筆を中央に寄せる。
  return (scale:number, cx=.5, cy=.5) => {
    level = scale;
    x = .5-cx*level;
    y = .5-cy*level;
    moving = false;
    apply();
  };
}
