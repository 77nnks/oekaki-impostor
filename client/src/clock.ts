/** 途中で止められる時計とタイマー。1人モードで画面を離れたときに使う */
export function pausableClock() {
  type Timer = { due: number; fn: () => void; handle: number };
  const timers = new Set<Timer>();
  let stoppedAt = 0;
  let shift = 0; // 止めていた時間の合計
  const now = () => (stoppedAt || Date.now()) - shift;
  const arm = (t: Timer) => {
    t.handle = window.setTimeout(() => {
      timers.delete(t);
      t.fn();
    }, Math.max(0, t.due - now()));
  };
  return {
    now,
    setTimer(ms: number, fn: () => void) {
      const t: Timer = { due: now() + ms, fn, handle: 0 };
      timers.add(t);
      if (!stoppedAt) arm(t);
      return () => {
        clearTimeout(t.handle);
        timers.delete(t);
      };
    },
    /** 止める。戻り値は止めた時刻 */
    pause() {
      stoppedAt = Date.now();
      for (const t of timers) clearTimeout(t.handle);
      return stoppedAt;
    },
    /** 続ける。戻り値は、この時計と端末の時計との差 */
    resume() {
      shift += Date.now() - stoppedAt;
      stoppedAt = 0;
      for (const t of timers) arm(t);
      return -shift;
    },
  };
}
