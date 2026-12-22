/** 文章を送る。スマホは共有の画面を出し、なければコピーする。どちらもできないときは、選んでコピーできる欄を出す */
export async function sendText(text: string, status: HTMLElement, copied: string) {
  try {
    if (navigator.share) await navigator.share({ text });
    else {
      await navigator.clipboard.writeText(text);
      status.textContent = copied;
    }
  } catch (e) {
    if ((e as Error).name === "AbortError") return;
    const box = document.createElement("textarea");
    box.readOnly = true;
    box.value = text;
    status.replaceChildren("長押しか Ctrl+C でコピーしてね", box);
    box.select();
  }
}
