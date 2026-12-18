// インストーラ版だけで起動時に実行。確認中にタイトルへ進んだ場合、後から試合を中断しない。
import { IS_APP } from "./net";

export async function checkForUpdate() {
  if (!IS_APP || import.meta.env.DEV) return;
  const dialog = document.createElement("dialog");
  dialog.className = "panel startup";
  dialog.setAttribute("aria-label", "アプリの更新");
  dialog.innerHTML = `<h2>アップデート</h2>
    <p role="status">新しいバージョンを確認しています…</p>
    <progress aria-label="更新の進み具合"></progress>
    <div class="actions"><button class="skip">今回はスキップ</button><button class="retry primary" hidden>再試行</button></div>`;
  document.body.append(dialog);
  dialog.showModal();
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  const label = dialog.querySelector("p")!;
  const skip = dialog.querySelector<HTMLButtonElement>(".skip")!;
  const retry = dialog.querySelector<HTMLButtonElement>(".retry")!;
  const bar = dialog.querySelector("progress")!;
  let installing = false;
  dialog.oncancel = ev => { if (installing) ev.preventDefault(); };
  skip.onclick = () => dialog.close();
  const pending = "oi.installing";
  function fallback(message: string) {
    label.textContent = message;
    installing = skip.disabled = false;
    retry.hidden = false;
    bar.hidden = true;
    skip.textContent = "このまま遊ぶ";
  }
  async function run(manual: boolean) {
    let update: Awaited<ReturnType<typeof import("@tauri-apps/plugin-updater").check>> = null;
    try {
      retry.hidden = true;
      bar.hidden = false;
      bar.removeAttribute("value");
      label.textContent = "新しいバージョンを確認しています…";
      const { invoke } = await import("@tauri-apps/api/core");
      if (!await invoke<boolean>("installed_copy")) return dialog.close();
      const { check } = await import("@tauri-apps/plugin-updater");
      update = await check({timeout: 6000});
      if (!dialog.open) return;
      if (!update) {
        localStorage.removeItem(pending);
        return dialog.close();
      }
      if (!manual && localStorage.getItem(pending) === update.version) {
        return fallback("前回の更新が完了していません。もう一度試すか、配布ページから最新版を入れ直してください。");
      }
      label.textContent = `最新版 ${update.version} をダウンロード中…`;
      let received = 0;
      await update.download(ev => {
        if (ev.event === "Started" && ev.data.contentLength) bar.max = ev.data.contentLength;
        if (ev.event === "Progress" && bar.max > 1) {
          received += ev.data.chunkLength;
          bar.value = received;
          label.textContent = `ダウンロード中… ${Math.floor(bar.position * 100)}%`;
        }
      }, { timeout: 60000 });
      if (!dialog.open) return;
      // 署名検証済みの更新だけを適用する。失敗して再起動した場合は自動で繰り返さない。
      localStorage.setItem(pending, update.version);
      installing = skip.disabled = true;
      label.textContent = "更新しています。完了すると自動で再起動します。";
      await update.install({restartAfterInstall:true});
      const { relaunch } = await import("@tauri-apps/plugin-process");
      await relaunch();
    } catch (error) {
      console.warn("起動時の更新に失敗しました", error);
      if (dialog.open) fallback("更新できませんでした。通信環境を確認してください。1人モードはそのまま遊べます。");
    } finally {
      await update?.close().catch(() => {});
    }
  }
  retry.onclick = () => void run(true);
  await run(false);
}
