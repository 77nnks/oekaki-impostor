import { icon } from "./artwork";
import { IS_APP, APP_BUILD } from "./net";
import { panel } from "./panel";
import { cheer, currentTrack, isMuted, saveSound, setMuted, sfx, sound, tracks } from "./sound";
import "./settings.css";

const sizes = [[1024,700], [1280,820], [1600,900]];
const key = "oi.display";
const size = () => sizes.find(([w]) => String(w) === localStorage.getItem(key));
const fullscreen = () => IS_APP ? localStorage.getItem("oi.fullscreen") === "1" : !!document.fullscreenElement;

async function resize(preset = size()) {
  if (IS_APP) {
    const { getCurrentWindow, LogicalSize } = await import("@tauri-apps/api/window");
    const win = getCurrentWindow();
    if (await win.isFullscreen()) await win.setFullscreen(false);
    if (await win.isMaximized()) await win.unmaximize();
    const [w,h] = preset ?? sizes[1];
    await win.setSize(new LogicalSize(Math.min(w,screen.availWidth-16), Math.min(h,screen.availHeight-42)));
    await win.center();
    localStorage.removeItem("oi.fullscreen");
  } else {
    document.documentElement.style.setProperty("--screen-width", preset ? preset[0]+"px" : "100%");
  }
}
async function toggleFull(enabled: boolean) {
  if (IS_APP) {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await getCurrentWindow().setFullscreen(enabled);
    localStorage.setItem("oi.fullscreen", enabled ? "1" : "0");
  } else if (enabled) await document.documentElement.requestFullscreen();
  else if (document.fullscreenElement) await document.exitFullscreen();
}

export const menuButton = `<button class="open-menu help" aria-label="メニュー・設定" title="メニュー・設定（Esc）">${icon("gear")}</button>`;

function syncSpeakers() {
  for (const b of document.querySelectorAll(".mute, .title-sound, .master-sound")) {
    b.innerHTML = icon(isMuted() ? "silent" : "sound");
    b.setAttribute("aria-pressed", String(!isMuted()));
  }
}

function openMenu(howto: () => void) {
  const volumes = [["music","BGM"], ["effects","効果音"], ["voice","ボイス"]] as const;
  const dialog = panel("preferences", "メニュー", `
    <nav><button data-tab="audio">音楽・ボイス</button><button data-tab="screen">画面・演出</button></nav>
    <section data-page="audio">
      <div class="now-playing">
        <button class="master-sound" aria-label="すべての音"></button>
        <label>BGM 選曲<select class="music-choice">
          <option value="auto">おまかせ</option>${Object.entries(tracks).map(([key, item]) => `<option value="${key}">${item.title}</option>`).join("")}
        </select></label>
        <small class="now"></small>
      </div>
      ${volumes.map(([name,label]) => `<label class="volume">${label}<input type="range" min="0" max="100" step="1" aria-label="${label}の音量" name="${name}"><output></output></label>`).join("")}
      <div class="option"><label>声<select class="voice-type"><option value="character">キャラ声</option><option value="speech">日本語</option></select></label>
      <button class="listen">試聴</button></div>
      <small>日本語音声がない端末ではキャラ声が流れます。</small>
    </section>
    <section data-page="screen" hidden>
      <label class="option">${IS_APP ? "画面サイズ" : "ゲームの表示幅"}
        <select class="window-size">${IS_APP ? "" : '<option value="auto">自動</option>'}${sizes.map(([w,h]) => `<option value="${w}">${IS_APP ? w+" × "+h : w+" px"}</option>`).join("")}</select>
      </label>
      <label class="option">全画面<input type="checkbox" name="full"></label>
      <small>${IS_APP ? "画面に合わせてウィンドウの大きさを調整します。" : "表示幅は画面の幅が上限です。全画面では端末の幅に合わせます。"}</small>
      <label class="option">スタンプを表示<input type="checkbox" name="stamps"></label>
      <label class="option">動きを抑える<input type="checkbox" name="motion"></label>
      <label class="option" title="絵を見せている間、BGMを絞って鼓動の音を鳴らします">公開中のドキドキ音<input type="checkbox" name="tension"></label>
      <small>スタンプを隠すと受信時のボイスも止まります。</small>
      <p class="build"></p>
    </section>
    <div class="menu-notice" role="status"></div>
    <div class="actions"><button class="guide">遊び方</button><button class="back-game primary">戻る</button></div>`);
  const get = <T extends HTMLElement>(sel: string) => dialog.querySelector<T>(sel)!;
  const input = (name: string) => get<HTMLInputElement>(`[name="${name}"]`);
  const choice = get<HTMLSelectElement>(".music-choice");
  const voice = get<HTMLSelectElement>(".voice-type");
  const width = get<HTMLSelectElement>(".window-size");
  const note = get(".menu-notice");
  const full = input("full");
  const notify = () => {
    get(".now").textContent = isMuted() ? "消音中" : sound.music ? "♪ "+tracks[currentTrack()].title : "BGM オフ";
    note.textContent = document.querySelector(".playing") ? "メニューを開いている間も試合は進みます。" : "";
  };
  function tab(name: string) {
    dialog.querySelectorAll<HTMLElement>("[data-tab]").forEach(el => el.setAttribute("aria-pressed", String(el.dataset.tab === name)));
    dialog.querySelectorAll<HTMLElement>("[data-page]").forEach(el => el.hidden = el.dataset.page !== name);
  }
  dialog.querySelectorAll<HTMLElement>("[data-tab]").forEach(el => el.onclick = () => tab(el.dataset.tab!));
  tab("audio");
  get(".build").textContent = APP_BUILD;
  get(".guide").onclick = () => { dialog.close(); howto(); };
  get(".back-game").onclick = () => dialog.close();
  get(".master-sound").onclick = () => { setMuted(!isMuted()); syncSpeakers(); notify(); };
  syncSpeakers();
  choice.value = sound.track;
  choice.onchange = () => {
    sound.track = choice.value as typeof sound.track;
    saveSound();
    notify();
  };
  for (const [key] of volumes) {
    const slider = input(key);
    const out = slider.nextElementSibling!;
    slider.value = String(sound[key]);
    out.textContent = slider.value+"%";
    slider.oninput = () => {
      sound[key] = slider.valueAsNumber;
      out.textContent = slider.value+"%";
      saveSound();
      notify();
    };
    if (key === "effects") slider.onchange = sfx.click;
  }
  voice.value = sound.speech ? "speech" : "character";
  voice.onchange = () => { sound.speech = voice.value === "speech"; saveSound(); };
  get(".listen").onclick = () => {
    if (!sound.voice || isMuted()) note.textContent = "消音を解除してボイスの音量を上げてください。";
    else cheer(5, "おみごと！");
  };
  input("tension").checked = sound.tension;
  input("tension").onchange = () => { sound.tension = input("tension").checked; saveSound(); };
  input("stamps").checked = sound.stamps;
  input("stamps").onchange = () => {
    sound.stamps = input("stamps").checked;
    if (!sound.stamps) document.querySelector(".stamp-layer")?.remove();
    saveSound();
  };
  input("motion").checked = document.documentElement.classList.contains("still");
  input("motion").onchange = () => {
    document.documentElement.classList.toggle("still", input("motion").checked);
    localStorage.setItem("oi.still", input("motion").checked ? "1" : "0");
  };
  function display() {
    full.checked = fullscreen();
    full.disabled = !IS_APP && !document.fullscreenEnabled;
    width.disabled = full.checked;
    width.value = String(size()?.[0] ?? (IS_APP ? 1280 : "auto"));
  }
  display();
  document.addEventListener("fullscreenchange", display);
  dialog.addEventListener("close", () => document.removeEventListener("fullscreenchange", display), { once:true });
  async function change(fn: () => Promise<void>) {
    full.disabled = width.disabled = true;
    try { await fn(); notify(); }
    catch { note.textContent = "画面設定を変更できませんでした。"; }
    display();
  }
  full.onchange = () => change(() => toggleFull(full.checked));
  width.onchange = () => change(async () => {
    const previous = localStorage.getItem(key);
    localStorage.setItem(key, width.value);
    try { await resize(); }
    catch (e) { localStorage.setItem(key, previous ?? "auto"); throw e; }
  });
  notify();
}

export function setupMenu(howto: () => void, closeGuide: () => void) {
  document.documentElement.classList.toggle("still", localStorage.getItem("oi.still") === "1");
  if (fullscreen() && IS_APP) void toggleFull(true).catch(() => localStorage.removeItem("oi.fullscreen"));
  else if (size() || (IS_APP && (screen.availWidth < 1296 || screen.availHeight < 862))) void resize().catch(() => localStorage.removeItem(key));
  const open = () => {
    if (!document.querySelector("dialog[open], .howto-overlay")) openMenu(howto);
  };
  document.addEventListener("click", ev => {
    if (!(ev.target instanceof Element)) return;
    if (ev.target.closest(".open-menu")) open();
    if (ev.target.closest(".mute, .title-sound")) {
      setMuted(!isMuted());
      syncSpeakers();
      sfx.click();
    }
  });
  document.addEventListener("keydown", ev => {
    if (ev.key !== "Escape" || ev.isComposing || ev.repeat || document.querySelector("dialog[open]")) return;
    ev.preventDefault();
    if (document.querySelector(".howto-overlay")) closeGuide();
    else open();
  });
}
