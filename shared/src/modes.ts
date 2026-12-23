// 種目の番号(GameSettings.mode)に名前を付ける。番号そのものは通信で送るので変えない。
// 新しい種目を足すときは、ここと protocol.ts の SETTING_CHOICES.mode・PARTY_MODES に足す。
export const MODE = {
  classic: 0, // 通常
  guessDrawer: 1, // 描き手推理
  together: 2, // 同時加筆
  oogiri: 3, // お絵描き大喜利
  relay: 4, // リレーお絵描き
  oneStroke: 5, // 一筆入魂
  telephone: 6, // お絵描き伝言
  hunt: 7, // 協力探索
  yaminabe: 8, // 闇鍋お絵描き
  montage: 9, // お絵描きモンタージュ
  orders: 10, // 注文の多いお絵描き
  wolf: 11, // お絵描きワードウルフ
  chain: 12, // お絵描きしりとり
  memory: 13, // うろ覚え選手権
  battle: 14, // 間違い探しバトルロイヤル
  telepathy: 15, // 以心伝心お絵描き
  dare: 16, // お絵描き無茶振り対決
} as const;

export type ModeId = (typeof MODE)[keyof typeof MODE];

/** 単発の初期時間。ツアーには専用の短い設定がある。 */
export function recommendedTimes(mode:number){
  const drawSec=mode<MODE.oogiri?20:mode===MODE.oneStroke?15:mode===MODE.oogiri?90:
    mode===MODE.orders || mode===MODE.relay?60:45;
  return {drawSec,memorizeSec:mode<MODE.oogiri?15:10,revealSec:30};
}
