// 種目ごとの決まり(人数・絵の枚数・時間の見込み)を1か所にまとめる。Game はここを引いて分岐する。
import { MODE } from "../../../shared/src/modes";

/** 3人以上で遊ぶ種目(描き手推理・ワードウルフ) */
export function needsThree(mode: number): boolean {
  return mode === MODE.guessDrawer || mode === MODE.wolf;
}

/** 1人1枚ずつ別の絵を使うので、絞り込んだ絵が人数分いる種目 */
export function needsArtPerPlayer(mode: number): boolean {
  return mode === MODE.guessDrawer || mode === MODE.together || mode === MODE.relay;
}

/** パーティーツアーに入れられる種目(描き手推理は3人以上の推理が要るので外す) */
export const TOUR_MODES: readonly number[] = Object.values(MODE).filter((m) => m !== MODE.guessDrawer);

/** パーティーツアーでの1回の加筆時間 */
export function tourDrawMs(mode: number): number {
  return mode === MODE.oneStroke ? 15000 : mode >= MODE.oogiri ? 40000 : 20000;
}

/** 通常の探す試合ではなく、お題を描いて見せ合う種目(大喜利以降) */
export function isWorkshopMode(mode: number): boolean {
  return mode >= MODE.oogiri;
}

/** Festival(ワードウルフ以降)で進める種目 */
export function isFestivalMode(mode: number): boolean {
  return mode >= MODE.wolf;
}

export interface MatchTimes {
  memorizeMs: number;
  drawMs: number;
  revealMs: number;
  judgeMs: number;
  roundEndMs: number;
}

/**
 * 通常(0)以外の種目で、誰も早送りしないときの試合全体の秒数の見込み。
 * 通常は CPU の早送りがあるので Game.matchSeconds が自分で数える。
 */
export function modeSeconds(mode: number, r: MatchTimes, players: number, chainLength: number): number {
  switch (mode) {
    case MODE.wolf: return r.drawMs / 1000 + 63;
    case MODE.chain: return chainLength * r.drawMs / 1000;
    case MODE.memory: return r.drawMs / 1000 + 35;
    case MODE.dare: return r.drawMs / 1000 + 40;
    case MODE.telepathy: return r.drawMs / 1000 + 25;
    case MODE.battle: return (r.drawMs + r.revealMs) / 1000;
    case MODE.hunt: return 3 * (r.memorizeMs + r.revealMs + 7000) / 1000;
    case MODE.yaminabe:
    case MODE.montage: return r.drawMs / 1000 + 7;
    case MODE.telephone: return 2 * (r.drawMs / 1000 + 20) + 7 * players;
  }
  if (isWorkshopMode(mode)) {
    const relay = mode === MODE.relay;
    return Math.ceil(((relay ? players : 1) * r.drawMs + 7000 * players + (relay ? 0 : 20000)) / 1000);
  }
  return Math.ceil((r.drawMs + players * (r.memorizeMs + r.revealMs + r.judgeMs + r.roundEndMs)) / 1000);
}
