// PC 用とスマホ用の画面の切り替え。
// ゲームの中身・通信・線のデータは共通で、スマホでは <html> に .mobile を付けて並び(style.css)だけを差し替える。
// 幅が狭い(縦持ち)か、高さが低い(横持ちのスマホ)ときにスマホ用にする。?layout=mobile / ?layout=pc で固定もできる。
const QUERY = "(max-width: 760px), (max-height: 500px)";

export function isMobileLayout(): boolean {
  return document.documentElement.classList.contains("mobile");
}

export function setupLayout() {
  const forced = new URLSearchParams(location.search).get("layout");
  const mq = window.matchMedia(QUERY);
  const apply = () => {
    const mobile = forced === "mobile" ? true : forced === "pc" ? false : mq.matches;
    document.documentElement.classList.toggle("mobile", mobile);
  };
  apply();
  mq.addEventListener("change", apply);
}
