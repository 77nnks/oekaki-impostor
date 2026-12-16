// 配布版(インストーラで入れたアプリ)の自動更新。
// 起動時に Releases の latest.json を見て、新しい版があれば画面上に案内を出し、ボタンで入れ替える。
// ブラウザで動かしているとき(開発・自動プレイ)は何もしない。
const isTauri = () => "__TAURI_INTERNALS__" in window;

export async function checkForUpdate(): Promise<void> {
  if (!isTauri() || import.meta.env.DEV) return;
  let update: Awaited<ReturnType<typeof import("@tauri-apps/plugin-updater").check>>;
  try {
    const { check } = await import("@tauri-apps/plugin-updater");
    update = await check();
  } catch (e) {
    // つながらない・古い zip 版で更新の仕組みがない など。遊ぶのは止めない
    console.warn("更新の確認に失敗しました", e);
    return;
  }
  if (!update) return;
  const bar = document.createElement("div");
  bar.className = "update-bar";
  bar.innerHTML = `<span>新しい版があります。オンラインで遊ぶには更新が必要です。</span><button class="primary" type="button">今すぐ更新する</button>`;
  const btn = bar.querySelector("button")!;
  const label = bar.querySelector("span")!;
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    let total = 0;
    let got = 0;
    try {
      await update!.downloadAndInstall((ev) => {
        if (ev.event === "Started") total = ev.data.contentLength ?? 0;
        if (ev.event === "Progress") {
          got += ev.data.chunkLength;
          label.textContent = total ? `ダウンロード中… ${Math.floor((got / total) * 100)}%` : "ダウンロード中…";
        }
        if (ev.event === "Finished") label.textContent = "入れ替えています。自動で起動し直します…";
      });
      // Windows ではインストーラが動くときにアプリは自動で閉じる。閉じなかったときだけ自分で再起動する
      const { relaunch } = await import("@tauri-apps/plugin-process");
      await relaunch();
    } catch (e) {
      label.textContent = `更新に失敗しました(${String(e)})。Releases から最新版を入れ直してください。`;
      btn.disabled = false;
    }
  });
  document.body.append(bar);
}
