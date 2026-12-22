// 記録の引き継ぎの画面。送る側はリンクを作り、受け取る側は見比べてから置き換える。
import { getServerUrl } from "./net";
import { panel } from "./panel";
import { progress } from "./progress";
import { applySave, decodeSave, encodeSave, hasRecord, readSave, savedBefore, saveCode, saveUrl, totalsOf, undoSave, type Save } from "./save";
import { sendText } from "./share";

const FAILED = "この端末に保存できませんでした。記録は元のままです。";
const time = (at: number) => new Date(at).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" });

/** 記録を送る・受け取る画面。done は記録が置き換わったときに呼ぶ */
export function openTransfer(done: () => void) {
  const before = savedBefore(localStorage);
  const dialog = panel("transfer", "記録の引き継ぎ", `
    <section><h3>この端末から送る</h3>
      <p>戦績・ポイント・持ち物などを、リンクにして別の端末に渡せます。</p>
      <button class="send primary">引き継ぎリンクを送る</button>
      <small>リンクを開いた人は記録を写せます。自分だけに送ってね。</small></section>
    <section><h3>この端末で受け取る</h3>
      <form><input aria-label="引き継ぎリンク" placeholder="リンクを貼り付け" autocomplete="off" spellcheck="false"><button>確かめる</button></form>
      ${before ? `<button class="undo">入れ替える前の記録に戻す（${time(before.at)}）</button>` : ""}</section>
    <div class="note" role="status"></div>`);
  const note = dialog.querySelector<HTMLElement>(".note")!;
  // 押してから作ると共有の画面を開けない端末があるので、先に作っておく
  const send = dialog.querySelector<HTMLButtonElement>(".send")!;
  send.disabled = true;
  void (async () => {
    try {
      const save = readSave(localStorage);
      if (!hasRecord(save)) {
        note.textContent = "まだ送る記録がありません。遊ぶとここから送れます。";
        return;
      }
      const url = saveUrl(await encodeSave(save), getServerUrl());
      send.disabled = false;
      send.onclick = () => void sendText(`お絵描きインポスターの記録（自分用）\n${url}`, note, "コピーしました。別の端末で開くか、貼り付けてください。");
    } catch {
      note.textContent = "記録を読み込めず、リンクを作れませんでした。";
    }
  })();
  dialog.querySelector("form")!.onsubmit = (ev) => {
    ev.preventDefault();
    const code = saveCode(dialog.querySelector("input")!.value);
    if (!code) {
      note.textContent = "引き継ぎリンクを貼り付けてください。";
      return;
    }
    dialog.close();
    void receiveSave(code, done);
  };
  const undo = dialog.querySelector<HTMLButtonElement>(".undo");
  if (undo) undo.onclick = () => {
    if (!confirm("今の記録と入れ替えます。もう一度押すと、今の記録に戻せます。")) return;
    try {
      undoSave(localStorage, Date.now());
      dialog.close();
      done();
    } catch {
      note.textContent = FAILED;
    }
  };
}

function rows(save: Save | null) {
  if (!save) return ["読めません", "―", "―", "―", "―"];
  const totals = totalsOf(save);
  return [save.name || "えかき", `${totals.games}試合`, `${totals.wins}回`, `${progress(totals, save).balance.toLocaleString("ja-JP")} pt`, `${totals.daily}日`];
}

/** 受け取った記録と今の記録を見比べて、置き換えるか選ぶ */
export async function receiveSave(code: string, done: () => void): Promise<HTMLDialogElement> {
  const save = await decodeSave(code);
  if (!save || save === "newer") {
    return panel("transfer", "記録の引き継ぎ", `<p>${save ? "新しい版で作られたリンクです。ゲームを最新版にしてから、もう一度開いてください。"
      : "リンクを読み取れませんでした。途中で切れていないか確かめて、もう一度送ってください。"}</p>`);
  }
  let now: Save | null = null;
  try { now = readSave(localStorage); } catch { /* 今の記録が壊れていても受け取れる */ }
  const labels = ["名前", "試合数", "優勝", "ポイント", "今日の挑戦 最長"];
  const dialog = panel("transfer", "記録を受け取る", `
    <table><thead><tr><th></th><th>今の記録</th><th>受け取る記録</th></tr></thead>
      <tbody>${labels.map((label) => `<tr><th>${label}</th><td></td><td></td></tr>`).join("")}</tbody></table>
    <p>${!now || hasRecord(now) ? "この端末の今の記録と入れ替わります。足し算はされません。「戦績・称号」の「引き継ぎ」から元に戻せます。" : "この端末で続きから遊べます。"}</p>
    <small>記録はブラウザごとに分かれます。メッセージアプリの中で開いているときは、いつも遊ぶブラウザで開き直してください。</small>
    <div class="note" role="status"></div>
    <div class="actions"><button class="cancel">やめる</button><button class="accept primary">受け取る</button></div>`);
  // 名前は誰でも書けるので、HTMLにせず文字として入れる
  const [mine, theirs] = [rows(now), rows(save)];
  dialog.querySelectorAll("tbody tr").forEach((tr, i) => {
    const [a, b] = tr.querySelectorAll("td");
    a.textContent = mine[i];
    b.textContent = theirs[i];
  });
  dialog.querySelector<HTMLButtonElement>(".cancel")!.onclick = () => dialog.close();
  dialog.querySelector<HTMLButtonElement>(".accept")!.onclick = () => {
    try {
      applySave(localStorage, save, Date.now());
      dialog.close();
      done();
    } catch {
      dialog.querySelector(".note")!.textContent = FAILED;
    }
  };
  return dialog;
}
