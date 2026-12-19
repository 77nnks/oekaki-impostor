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
    reset.textContent = level+"×";
    minus.disabled = level === 1;
    plus.disabled = level === 4;
  }
  function zoom(next:number, cx=.5, cy=.5) {
    if (drag || ink.matches(":active")) return;
    next = Math.max(1, Math.min(4, next));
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
  frame.addEventListener("pointerdown", e => {
    if (e.isPrimary && !moving && !(level>1 && e.button===1)) return;
    e.stopPropagation();
    if (!e.isPrimary || drag) return;
    frame.setPointerCapture(e.pointerId);
    drag = {id:e.pointerId,x:e.clientX,y:e.clientY};
  }, true);
  frame.addEventListener("pointermove", e => {
    if (!drag || drag.id!==e.pointerId) return;
    x += (e.clientX-drag.x)/frame.clientWidth;
    y += (e.clientY-drag.y)/frame.clientHeight;
    drag.x = e.clientX;
    drag.y = e.clientY;
    apply();
  });
  frame.addEventListener("lostpointercapture", e => { if (drag?.id===e.pointerId) drag=undefined; });
  apply();
}
