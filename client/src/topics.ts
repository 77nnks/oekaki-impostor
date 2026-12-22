// 今日のお題の決まり。日付だけから決まるので、サーバーを使わずに全員が同じお題になる。
import { seededRng } from "../../server/src/game/rng";

const TOPICS = `空飛ぶクジラ|雨の日のカエル|月の上のカフェ|眠そうな太陽|世界一大きなケーキ|ネコの郵便屋さん|海の底の学校|巨大なイチゴ|忍者のおでかけ|雲の上の家
おしゃれなペンギン|魔女の台所|森の音楽会|ロボットの休日|恐竜の誕生日|流れ星をつかまえる|空っぽの冷蔵庫|夜の遊園地|きのこの町|秘密の地下室
宇宙人のおみやげ|冬眠中のクマの夢|とんでもない帽子|おばけのお洗濯|逆さまの世界|パンでできた車|小さな王様|ドラゴンの歯みがき|砂漠の自動販売機|虹のすべり台
おにぎりの冒険|サーカスのゾウ|幽霊船|空飛ぶじゅうたん|未来の電車|真夜中の台所|動物たちの運動会|ラーメン温泉|大きな木の家|雪だるまの夏休み
迷子の星|カッパのプール|ふしぎな足あと|花火を見る犬|風船で空の旅|宝の地図|カメのレース|ねぼうした朝|月とうさぎ|おまつりの屋台
空から降ってきたもの|魔法のほうき|タコの料理人|古い時計台|海賊の昼ごはん|キツネの嫁入り|おもちゃの行進|自分だけの島|冷たい飲みもの|机の上の小人
猫だらけの部屋|怪獣のおさんぽ|火山の温泉|ひみつの抜け道|本の中の世界|とけるアイス|サボテンの友だち|オオカミの美容院|深海の電灯|夕焼けの帰り道
ピエロの落とし物|空飛ぶ自転車|おかしの家|ハリネズミの傘|雷さまの練習|水たまりの中の空|トラックいっぱいの花|お城の舞踏会|ひつじを数える夜|未来のペット
大きなくしゃみ|金魚のお引っこし|氷の宮殿|妖怪の宴会|三日月のブランコ|リスの貯金箱|不思議なたまご|世界一長い犬|カボチャの馬車|宇宙の釣り人
てるてる坊主|ジャングルの電話|いちばん好きな食べもの|笑う山|ヒーローの昼休み|手紙をくわえた鳥|おふろの海|霧の中の影|はじめてのおつかい|空の上の駅
パンダの寿司屋|踊る野菜|落ち葉のベッド|ガラスの靴の持ち主|ゆめの乗りもの|地球の反対側|ライオンの寝ぐせ|ひとつ目の友だち|星空のキャンプ|きょうの気分`.split(/[|\n]/);
export const topicCount = TOPICS.length;

/** 一巡するまで同じお題は出ない。一巡ごとに並び順を変える */
export function topicOf(day: string): string {
  const n = Math.floor(Date.parse(day) / 86400000);
  const round = Math.floor(n / TOPICS.length);
  const rng = seededRng(round * 7919 + 17);
  const order = TOPICS.map((text) => ({ text, rank: rng() })).sort((a, b) => a.rank - b.rank);
  return order[n % TOPICS.length].text;
}

/** 日曜始まりの月の表。前後の月にあたる所は null */
export function monthDays(month: string): (string | null)[] {
  const first = Date.parse(`${month}-01`);
  const blank = new Date(first).getUTCDay();
  const days = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  return [...Array<null>(blank).fill(null), ...Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`)];
}
export const moveMonth = (month: string, by: number) =>
  new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + by, 1)).toISOString().slice(0, 7);
