# お題の絵: 生成プロンプト集とストックの手順

お題の絵は ChatGPT の画像生成で作り、Cloudflare R2 に置きます。アプリには同梱しません。
目録(`shared/src/art-manifest.json`)には、絵の名前・テーマ・パレット12色・ワールド・難易度などを入れます。採点用の縮小色データは大きいので `shared/src/art-colors.json` に分けて入れます(ブラウザ版の最初の読み込みを軽くするため)。

## 絵のきまり

描き足しが「なじむか、浮くか」がゲームの肝なので、次をそろえます。

- **横長 3:2**(ChatGPT では横長を指定。取り込み時に 1536×1024 にそろえる)
- **塗りは平坦寄りの絵本・イラスト調**。写真調やグラデーションの強い絵は、パレットの単色で描き足すとすぐ浮くので避ける
- **描き足せる余白を残す**。やさしい絵は目印になる大きな物と広い余白、ふつうは適度な小物、むずかしい絵は細かな模様を加える。縮小表示で主役が読めるか、拡大時に小物や輪郭が崩れていないか確認する
- **人物は小さめ・少なめ**。顔に描き足すと目立ちすぎるため
- **文字・ロゴ・透かしなし**
- 1枚に使う色はおおむね 10〜16 色程度に収まる配色

## 共通スタイル(全プロンプトの先頭に付ける)

> **共通スタイル**: Flat storybook illustration, landscape 3:2, one full-bleed scene, no panels, distinct silhouettes and room to add drawings, clean shapes with simple flat colors and very subtle texture, limited palette of about 12 colors, soft even lighting, no strong gradients, no text, no letters, no logos, no watermark, people small or absent.

日本語で頼むときの例:

> 絵本のような平坦な塗りのイラスト。横長3:2。小物がたくさんある落ち着いた場面。色数は12色くらいに抑え、強いグラデーションや写真のような質感はなし。文字・ロゴ・透かしは入れない。人物は小さく、いなくてもよい。

## テーマ一覧(最初の30)

かぶり防止と出し分けのため、取り込むときにテーマ名を付けます(`--theme`)。同じテーマで3〜5枚ずつ作ると、毎回違う絵が出せます。

| テーマ名 | プロンプトの続き(共通スタイルのあとに付ける) |
|---|---|
| 窓辺の部屋 | a cozy living room by a big window, a cat on a sofa, plants, bookshelf, rug |
| 台所 | a home kitchen with shelves of jars, pots, fruit bowl, hanging utensils |
| 書斎 | a study with a wooden desk, lamp, stacked books, globe, pinned notes |
| 子ども部屋 | a kid's room with toys, bunk bed, posters without text, toy box |
| パン屋 | a small bakery counter with many kinds of bread, baskets, chalkboard without text |
| 花屋 | a flower shop with buckets of flowers, watering cans, hanging pots |
| 駄菓子屋 | a Japanese candy shop with colorful jars and small toys |
| 商店街 | a Japanese shopping street with shop fronts, bicycles, lanterns, no readable signs |
| 駅のホーム | a small countryside train platform with benches, a vending machine, a clock |
| 公園 | a park with playground, trees, pond with ducks, benches |
| 海辺 | a beach with parasols, sandcastle, boats, seagulls |
| 港町 | a harbor town with fishing boats, crates, nets, lighthouse |
| 森の小道 | a forest path with mushrooms, small animals, wooden signpost without text |
| 畑と納屋 | a farm with a red barn, vegetables, chickens, tractor |
| 雪の村 | a snowy village with cottages, snowman, sled, warm windows |
| 夜の屋台 | a night food stall street with lanterns and steam, no readable text |
| 喫茶店 | a retro coffee shop interior with counter, cups, cake display |
| 図書館 | a library with tall shelves, reading tables, ladders, lamps |
| 教室 | a school classroom with desks, blackboard without text, plants, backpacks |
| 美術室 | an art room with easels, paint jars, sculptures, drying paintings |
| 水族館 | an aquarium tunnel with fish, jellyfish, visitors as small silhouettes |
| 遊園地 | an amusement park with a ferris wheel, carousel, balloons |
| キャンプ場 | a campsite with tents, campfire, lanterns, mountains behind |
| 温泉宿 | a Japanese hot spring inn with wooden bath, towels, lanterns, steam |
| 雑貨屋 | a cluttered general store with shelves of small goods |
| おもちゃ屋 | a toy shop with shelves of plush toys, robots, trains |
| 宇宙船の中 | the inside of a cute spaceship with control panels, plants, a round window to space |
| 魔法使いの部屋 | a wizard's room with potion bottles, books, candles, a cauldron |
| 海の底 | an underwater scene with coral, treasure chest, fish, seaweed |
| お祭り | a Japanese summer festival with stalls, lanterns, goldfish scooping |

## テーマ一覧(追加の26、2026-12-18)

同じ会話の中で「Next image, exactly the same style and rules (flat storybook, landscape 3:2, about 12 flat colors, many small objects, no text). Scene: …」と続けて頼むと、画風がそろいます。前の絵ができる前に次を送ると、2つがまとめて送られるので、1枚ずつ待ってから送ります。

| テーマ名 | Scene |
|---|---|
| 動物園 | a small zoo with giraffes, elephants, penguins pool, monkeys on ropes |
| 水族館 | an aquarium tunnel with many fish, jellyfish, a sea turtle, coral |
| お祭り | a Japanese summer festival at dusk with food stalls, paper lanterns, goldfish scooping |
| 雨の街角 | a rainy town street corner with umbrellas, puddles, a post box, shop awnings |
| 秋の山道 | an autumn mountain trail with maple trees, a small shrine gate, stone steps |
| 桜の公園 | a park in cherry blossom season with picnic sheets, a small bridge over a stream |
| 朝市 | an outdoor morning market with vegetables, fish on ice, fruit crates |
| 帆船の甲板 | the deck of a sailing ship with ropes, barrels, a ship's wheel |
| ガレージ | a cluttered garage workshop with tools on a pegboard, bicycles, paint cans |
| お城の広間 | a castle great hall with a long table, chandeliers, suits of armor |
| 恐竜の谷 | a friendly dinosaur valley with ferns, a volcano, a river, eggs in a nest |
| お菓子の国 | a candy land with lollipop trees, cookie houses, a chocolate river |
| 屋上菜園 | a rooftop garden in a city with potted plants, laundry lines, a water tank |
| 理科室 | a school science lab with beakers, microscopes, a skeleton model |
| お風呂場 | a cozy bathroom with a clawfoot tub, rubber ducks, towels, plants |
| 夜の子ども部屋 | a child's bedroom at night with a starry window, quilt, stuffed animals |
| 空港 | a small airport terminal with big windows, airplanes, suitcases |
| 古道具屋 | a cluttered antique shop with old clocks, teapots, a gramophone |
| 温室 | a glass greenhouse with tropical plants, cacti, a small fountain |
| 山小屋 | a ski lodge interior with a fireplace, skis, mugs of cocoa |
| 砂漠のオアシス | a desert oasis with palm trees, a pond, camels, tents |
| 南の島 | a tropical island beach hut with hammocks, surfboards, parrots |
| 忍者屋敷 | a playful ninja house with tatami, sliding doors, a secret trapdoor |
| ハロウィンの夜 | a cute Halloween night street with pumpkins, a friendly haunted house |
| クリスマスの部屋 | a cozy living room on Christmas eve with a tree, presents, stockings |
| 月面基地 | a cute moon base with domes, a rover, solar panels, earth in the sky |

## 新しいお題（動物のいる仕事場）

| テーマ名 | プロンプトの続き |
|---|---|
| カエルの郵便局 | a frog postmaster wrapping parcels beside a lily pond, cubbies of letters, red post box, snail courier |
| ペンギンのコインランドリー | a seaside laundromat with three penguins, colorful towels, round washing machines and a distant lighthouse |
| 星見の天文台 | an observatory with a brass telescope, owl, orrery, star charts, constellations and crescent moon |

## テーマ一覧(追加の30、2026-12-21)

ChatGPT に「Create an image: 」+ 共通スタイル + 「Scene: 」+ 下の文 を1行で送って作りました。

| テーマ名 | Scene |
|---|---|
| 映画館のロビー | a small cinema lobby with a popcorn stand, framed posters without text, red carpet, lamps, ticket booth |
| 美容室 | a hair salon with mirrors, barber chairs, shelves of bottles, plants, hair dryers |
| 郵便局 | a cozy post office counter with parcels, scales, wooden mail slots, envelopes, a red mailbox |
| 楽器店 | a music shop with guitars on the walls, drums, an upright piano, violins, music stands |
| 洗濯物の庭 | a backyard with laundry on clotheslines, a garden shed, flower pots, a bicycle, a cat |
| 冬の暖炉 | a living room in winter with a fireplace, knitted blankets, armchair, snowy window, mugs |
| ピクニック | a picnic on a grassy hill with a basket, checkered blanket, kites, trees, distant town |
| 灯台 | a lighthouse on a rocky coast with small cottages, fishing boats, gulls, nets |
| 田んぼの村 | a Japanese rice field village with farmhouses, a scarecrow, mountains, a small river |
| 神社 | a Japanese shrine with a torii gate, stone lanterns, big trees, stone path, small fox statues |
| 茶室 | a Japanese tea room with tatami, a tea set, a hanging scroll painting without text, garden view |
| ラーメン屋 | a ramen shop counter with bowls, big pots, ladles, plain noren curtains, stools |
| 寿司屋 | a sushi bar counter with a glass fish case, plates of sushi, tea cups, wooden shelves |
| 文房具店 | a stationery shop with shelves of pens, notebooks, paint sets, globes, paper rolls |
| 手芸店 | a craft shop with baskets of yarn balls, fabric rolls, buttons, sewing machine |
| 陶芸工房 | a pottery studio with a potter's wheel, shelves of bowls and vases, a kiln, clay buckets |
| 鉄道模型の部屋 | a room with a big model train layout with tiny houses, tunnels, trees and bridges |
| 天文台 | an observatory with a big telescope, star charts without text, desk with books, night sky |
| 海賊の宝島 | a pirate treasure island with a chest of coins, palm trees, a pirate ship, rocks, crabs |
| 妖精の森 | a fairy forest with mushroom houses, tiny doors, lanterns, flowers, butterflies |
| スキー場 | a ski resort with a wooden lodge, ski lifts, snowmen, pine trees, sleds |
| 夏の縁側 | a Japanese veranda in summer with a paper fan, watermelon slices, wind chime, garden, cicada tree |
| ペットショップ | a pet shop with fish tanks, bird cages, puppies in a pen, bags of food, toys |
| 博物館 | a museum hall with a dinosaur skeleton, display cases, vases, maps without text |
| 消防署 | a fire station with a red fire truck, hoses, helmets, boots, ladders |
| ツリーハウス | a treehouse in a big tree with rope ladder, lanterns, swing, forest |
| 雪の夜の街 | a snowy town at night with lit windows, street lamps, snowman, small shops |
| 学校の校庭 | a schoolyard with playground equipment, sports field, flower beds, school building |
| 運河のカフェ | an outdoor cafe terrace by a canal with umbrellas, bicycles, flower boxes, boats |
| 画家のアトリエ | a painter's studio with easels, canvases, paint jars, brushes, big windows |

## 取り込みの手順

1. ChatGPT で絵を作り、PNG で保存する(1枚ずつ。まとめて1枚に並べない)。
2. 取り込む(Pillow が必要: `pip install pillow`):
   ```sh
   python3 scripts/stock-art.py --theme "窓辺の部屋" --world 5 --difficulty 1 ~/Downloads/room1.png
   ```
   - ワールドは 1 森と動物、2 海と水辺、3 和の風景、4 空想と宇宙、5 暮らしと工房、6 街と旅
   - 難易度は 1 やさしい、2 ふつう、3 むずかしい。CPUの強さには影響しない
   - 3:2 に中央で切り抜いた 1536×1024 の webp が `art/images/<id>.webp` にできる
   - パレット12色を抜き出し、`shared/src/art-manifest.json` に、採点用の縮小色データを `shared/src/art-colors.json` に書き足す
3. `art/images/` と目録の変更をPRにする。CIが目録の形(12色・重なりなし)と、目録の絵がすべて `art/images/` にあることを確かめる。
4. main に入ると `upload-art.yml` が新しい絵を R2(バケット `oekaki-impostor-art`)に上げる。全部を上げ直すときは Actions から手動で実行する。
   - 手元で試すときは、表示される `--local` のコマンドで手元の R2 に置くと、`npm run dev:server` の http://localhost:8787/art/<id>.webp で確認できる

絵はリポジトリにも残す(R2 が消えても上げ直せるように)。1枚 250KB 前後なので、数百枚まではこのままでよい。

パレットが気に入らないときは、目録の `palette` を手で直してよい(#rrggbb の小文字12色、重なりなし)。

## 量の目安

- まず 20〜30 枚で遊び心地を確かめる
- 1試合(4人なら4ラウンド)で4枚使う。同じ部屋で続けて遊んでもかぶらないよう、最終的には 200 枚以上を目標にする
- R2 の無料枠は 10GB。1枚 250KB 前後なので、1万枚でも 3GB 程度

## 画面用のイラスト(client/src/assets/ui/)

お題の絵とは別に、タイトル・遊び方・結果発表で使う画面用の絵も ChatGPT で作っています(2026-12-17)。
同じ会話の中で「同じキャラクター・同じ画風で」と続けて頼むと、絵柄がそろいます。

- 共通: フラットでやわらかい絵本風、太めのやさしい輪郭線、クリーム色(#fdf7ef)の背景、ピンク(#e05a7a)と青緑(#2a7f74)のアクセント、文字・数字なし
- キャラクター: ベレー帽の絵描き(描く人)、鹿撃ち帽・眼鏡・リボンの探偵たち(見つける人)
- hero(横長): 額縁の風景画にベレー帽の絵描きがこっそり描き足し、探偵たちが虫めがねで見比べる。上部にタイトル用の余白
- step1〜4(正方形): 覚える / こっそり描き足す / 見つける / 答え合わせ
- result(横長): 表彰台で筆型トロフィーを掲げる
- 取り込み: hero は横1280、step は512、result は960 に縮めて WebP(品質82)にする
