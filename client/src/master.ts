// 添付動画の 10.0、9.5、13.33 秒のポーズ。座標は 480×270 の映像に対応。
const poses = [
  ["170 23 272 145", "M274 45L279 31Q293 23 305 35L302 56L317 68L339 55Q376 64 370 80L364 83L358 79L358 70L343 67Q329 95 317 91L307 119L347 142L401 130L406 133Q427 125 438 140L407 142L403 148L340 164L304 159L291 163L253 151L227 145L211 149Q201 162 193 152Q171 151 175 139L209 142L207 133L247 123L271 128L263 91L264 85L227 91Q205 86 188 74L191 64L198 66L200 74L225 81L242 77L265 64L284 63L283 58L277 55Z"],
  ["78 10 264 152","M160 29L165 17Q182 9 189 24L188 42L195 48L207 48L230 32L248 28L263 31L263 40L257 42L248 32L239 39L225 45L214 68L207 71L206 102L247 133L298 109L303 111Q325 96 338 111L330 116L310 118L303 126L255 153L246 157L237 150L193 147L181 151L151 121L146 111L123 87L115 90L108 85L109 77L101 70L99 60L82 39L85 30L92 29L94 43L117 58L134 58L165 52L174 53L172 46L163 42L159 33Z M113 67L121 86L130 75L158 87L154 76L136 74Z"],
  ["185 4 211 242","M297 55L303 41Q318 31 329 48L324 65L321 71L346 64L357 66L365 70L386 63L392 65L366 81L356 94L338 119L318 138L285 157L282 164L249 168L220 203L216 222L196 240L189 240L192 232L204 211L204 203L210 194L217 165L249 127L254 118L269 77L232 54L229 14L232 7L241 7L243 14L236 21L244 48L270 57L290 60L303 69L303 64Z M333 90L353 77L347 70L335 78Z"]
];

let lastFlight = -Infinity;
export function flyMaster() {
  const now = performance.now();
  if (document.hidden || document.documentElement.classList.contains("still") ||
      matchMedia("(prefers-reduced-motion: reduce)").matches || now-lastFlight < 12000) return;
  lastFlight = now;
  const show = document.createElement("div");
  show.className = "master-show";
  show.setAttribute("aria-hidden","true");
  show.innerHTML = `<div class="master-intro"><div></div><strong>パンパンやな</strong></div>
    <div class="master-flight">${poses.map(([box,path],i) =>
      `<svg viewBox="${box}"><defs><clipPath id="pose-${i}"><path clip-rule="evenodd" d="${path}"/></clipPath></defs>
      <image width="480" height="270" href="/master/${i}.webp" clip-path="url(#pose-${i})"/></svg>`).join("")}</div>`;
  document.body.append(show);
  setTimeout(() => show.remove(), 4000);
}
