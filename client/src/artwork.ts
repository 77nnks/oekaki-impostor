// 画面のアイコン。OSの絵文字に依存せず、同じ線と色で描く。
const star = '<path fill="#ffcf48" d="m24 5 5.9 12 13.3 1.9-9.6 9.4 2.2 13.2L24 35l-11.8 6.5 2.2-13.2-9.6-9.4L18.1 17Z"/>';
const book = '<path d="M24 13Q15 5 3 10v29q12-4 21 1 9-5 21-1V10Q33 5 24 13Z" fill="#60b9b5"/><path d="M24 11Q16 4 6 7v27q11-2 18 4 7-6 18-4V7q-10-3-18 4ZM24 11v27" fill="#fffae6"/><path d="M11 15l8 2m-8 4 8 2m10-6 8-2m-8 8 8-2" stroke="#be925c"/><path d="M31 8v9l3-3 3 1V6" fill="#f26f58"/>';
const pencil = '<path fill="#ffd05a" d="M7 41 9 29 34 4Q37 1 43 9q1 2-1 4L18 38Z"/><path d="m9 29 9 9-11 3Z" fill="#fff1d1"/><path fill="#ff8571" d="m29 9 9 8 5-5q2-3-3-7t-7 0Z"/><path d="m15 30 16-16m-21 22 3 3"/>';
const paint = '<path d="M19 24Q39 1 44 4T26 31Z" fill="#ec7654"/><path d="m19 21 9 9-5 4-8-8Z" fill="#b9e3e1"/><path d="M17 26C6 26 12 38 3 41c13 6 27-5 19-12Z" fill="#fff2c8"/><path d="M4 41q5-1 6-7 4 7 12 3-6 9-18 4Z" fill="#42afa1"/>';
const lens = '<path d="M25 29 39 44Q45 46 45 39L30 25Z" fill="#e48356"/><circle cx="19.5" cy="19.5" r="16" fill="#ffc750"/><circle cx="19.5" cy="19.5" r="11" fill="#b5e6ea"/><path d="M13 19q1-5 6-6" stroke="white" stroke-width="3.4"/>';
const speaker = '<path d="M5 17h9L26 7v34L14 31H5Z" fill="#ffcf68"/>';
const icons = {
  gear: '<path d="M20 4h8l1 5 5 2 5-2 5 7-4 4 1 6 4 3-3 8-6-1-5 4-1 5H18l-1-5-5-4-6 1-3-8 4-3 1-6-4-4 5-7 5 2 5-2Z" fill="#58bfad"/><circle cx="24" cy="24" r="8" fill="#fff4ca"/>',
  book, pencil, star, paint, lens,
  palette: '<path d="M6 35C-7 11 27-6 41 12c6 8 1 14-5 14s-10 3-7 8C35 46 14 47 6 35Z" fill="#ffe09d"/><g stroke-width="1.6"><circle cx="14" cy="16" r="4" fill="#f27054"/><circle cx="25" cy="12" r="4" fill="#ffbe34"/><circle cx="35" cy="17" r="4" fill="#349da4"/><circle cx="10" cy="27" r="4" fill="#8bb869"/><ellipse cx="19" cy="35" rx="4" ry="3.2" fill="#fff8e8"/></g>',
  trophy: '<path d="M11 11H3q0 14 14 14m20-14h8q0 14-14 14" fill="none" stroke-width="4"/><path d="M10 7h28q-1 19-11 22v7h7v6H14v-6h7v-7Q11 26 10 7Z" fill="#ffc857"/><path d="M9 6h30v5H9Zm4 31h22v6H13Z" fill="#ffdf86"/><g transform="translate(13 9) scale(.45)">'+star+'</g>',
  sound: speaker+'<path d="M33 16q6 8 0 16M38 10q12 14 0 28" stroke-width="4"/>',
  silent: speaker+'<path d="m33 19 10 10m0-10L33 29" stroke-width="4"/>',
  group: '<circle cx="34" cy="16" r="8" fill="#ffcf61"/><path d="M23 38q0-13 11-13t11 13Z" fill="#ffcf61"/><circle cx="18" cy="14" r="10" fill="#fff4cf"/><path d="M3 41q0-16 15-16t15 16Z" fill="#fff4cf"/>',
  solo: '<rect x="5" y="11" width="38" height="27" rx="9" fill="#fff7de"/><path d="M24 5v6M6 22H2m44 0h-4"/><circle fill="#ffca4e" cx="24" cy="6" r="3.5"/><rect x="10" y="17" width="28" height="14" rx="7" fill="#685145"/><path d="M17 23v2m14-2v2" stroke="#ffefaa" stroke-width="4"/>',
  pen: '<path d="M6 42 11 25 31 5l12 12-20 20Z" fill="#7fbfcd"/><path d="m6 42 5-17 12 12Zm0 0 9-9" fill="#ffe09c"/>',
  eraser: '<path d="M6 26 27 5q2-2 4 0l12 12q2 2 0 4L22 42h-6L6 32q-3-3 0-6Z" fill="#ffaeb5"/><path d="m16 16 17 16-10 10-17-17Z" fill="#fff6e0"/>',
  marker: '<path d="m6 41 4-12 23-24 10 10-23 23Z" fill="#a5cc81"/><path d="m10 29 10 9-14 3Z" fill="#387e6b"/><path d="m26 13 10 10"/>',
  spray: '<path d="M15 19q14-5 21 0v23H15Z" fill="#ffcb70"/><path d="M20 16V9h10v7M15 24h21v11H15Z" fill="#f2886f"/><path d="M14 11h-2m-6 4H4m3-8H5" stroke-width="4"/>',
  watercolor: paint,
  crown: '<path d="M7 36 3 12l12 9 9-16 9 16 12-9-4 24Z" fill="#ffcc4f"/><path d="M7 36h34v5H7Z" fill="#ffe086"/><path d="m24 20 5 6-5 6-5-6Z" fill="#ee6c62"/>',
  lock: '<rect x="9" y="20" width="30" height="23" rx="5" fill="#ffcf65"/><path d="M15 20v-6a9 9 0 0 1 18 0v6M24 30v5" stroke-width="5"/>',
  gift: '<path d="M24 17C1 17 15-6 24 17c9-23 23 0 0 0Z" fill="#ff8c77"/><path d="M7 17h34v25H7Z" fill="#ffcd66"/><path d="M4 16h40v8H4Z" fill="#ffe09c"/><path d="M20 16h8v26h-8Z" fill="#ee705b"/>',
};
export function icon(key: keyof typeof icons) {
  return `<svg class="art-icon" viewBox="0 0 48 48" aria-hidden="true" stroke="#583629" fill="none" stroke-width="2.7" stroke-linejoin="round" stroke-linecap="round">${icons[key]}</svg>`;
}

export function logo() {
  const row = (s: string) => `<span>${[...s].map((c) => `<i>${c}</i>`).join("")}</span>`;
  return `<div class="masthead">
    <h1 aria-label="お絵描きインポスター">${row("お絵描き")}${row("インポスター")}</h1>
    <div class="logo-palette">${icon("palette")}</div><div class="logo-lens">${icon("lens")}</div>
    <div class="slogan">こっそり描いて、見破ろう！</div>
  </div>`;
}

export function sparkles() {
  return `<div class="glints" aria-hidden="true">${[[10,37],[24,56],[38,41],[53,61],[47,14],[9,71],[30,66],[21,16],[14,89],[34,57]].map(
    ([x,y],i) => `<i style="left:${x}%;top:${y}%;animation-delay:-${i*.67}s"></i>`).join("")}</div>`;
}
