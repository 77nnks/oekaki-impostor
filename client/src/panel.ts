/** 画面の再描画中も残るダイアログ。Esc と「閉じる」で元の操作に戻れる。 */
export function panel(kind: string, title: string, body: string): HTMLDialogElement {
  const dialog = document.createElement("dialog");
  dialog.className = `panel ${kind}`;
  dialog.setAttribute("aria-labelledby", `${kind}-title`);
  dialog.innerHTML = `<header><h2 id="${kind}-title">${title}</h2><button class="dismiss">閉じる</button></header>${body}`;
  dialog.querySelector(".dismiss")!.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}
