# 開発者向けメモ

遊ぶ人向けの説明はトップの [README](../README.md) にあります。ここは作る側の情報です。

## 概要

身内で遊ぶためのPC向けパーティゲーム。AIで作ったイラストに、描く人がこっそり加筆し、見つける人が10秒の公開で見破る。
前作 [kaito-masquerade](https://github.com/77nnks/kaito-masquerade)・[midnight-auction](https://github.com/77nnks/midnight-auction) の中継・版管理・CI・Gate・自動プレイの仕組みを複製して作った。

- クライアント: Tauri 2 + TypeScript(Vite、フレームワークなし)。操作はすべて DOM
- 通信: Cloudflare Workers + Durable Objects(部屋ごとに1つのDOがWebSocketを中継)
- 加筆の位置(見つける人に知られてはいけない情報)はDOだけが持つ
- 配布: Windows向けインストーラ(自動更新つき)とzip(GitHub Actionsでビルド)

## 構成

```
shared/src/protocol.ts   通信メッセージの型(クライアントとサーバーで共有)
shared/src/modes.ts      種目の番号の名前(MODE.chain など。番号は通信で送るので変えない)
shared/src/art.ts        お題の絵の目録の型と確認(目録は art-manifest.json、採点用の縮小色データは art-colors.json。scripts/stock-art.py が書き足す)
server/                  Cloudflare Worker と Durable Object
  src/index.ts           部屋コード発行(POST /rooms)と WebSocket(/rooms/:code/ws)
  src/game/game.ts       1部屋分の進行(待合室→対戦中→結果、種目ごとの進め役を呼び分ける)
  src/game/modes.ts      種目ごとの決まり(3人から・人数分の絵・ツアーの時間・試合時間の見込み)
  src/game/festival.ts   ワードウルフ以降の種目の進行 / studio.ts 大喜利・リレーなど / party.ts 伝言・協力探索
  src/game/solo.ts       1人モード: 人間1人とCPUで Game を手元で動かす(クライアントから使う)
  test/                  vitest のテスト
  scripts/smoke.mjs      動いているサーバーで2〜4人のボットが通しプレイする確認用
  scripts/check-worker.mjs  公開先の /health と Wrangler のデプロイ結果を照合
client/                  Tauri アプリ(PC用の画面)
  src/main.ts            画面の切り替えと各画面(DOM)
  src/net.ts             中継サーバーとの通信と再接続
  src-tauri/             Rust 側(ウィンドウを開くことと自動更新だけ)
e2e/                     Playwright のブラウザ自動プレイ(タイトル、1人モード、2人対戦)
```

## 設計で守ること(2026-12-17 の検証から)

- 通信は「線の座標の列」で送る。キャンバスの画素をそのまま送らない(通信量が数百倍になる)
- 面積計算とタップの当たり判定はサーバーで、256×256 程度の粗い升目で行う(無料プランは1回の処理時間が短い)
- イラストはアプリに同梱せず、Cloudflare R2 に置いて必要な分だけ読み込み、端末に保存して使い回す
- 絵は中継サーバーの `GET /art/<id>.webp` で配る(R2 から読み、Cloudflare のキャッシュに1年置く。同じ id の絵は差し替えない)
- パレット(1枚ごとに12色ほど)は、イラストをストックするときにスクリプトで事前に抽出して一緒に置く。ゲーム中に外部APIは使わない
- スマホ用の画面は `client/src/layout.ts` が幅・高さを見て `<html>` に `.mobile` を付け、`style.css` の `.mobile …` で並びだけを変える。ゲームの中身・通信・線のデータ(shared/・server/src/game/・client/src/net.ts)は PC と共通。確かめるときは `?layout=mobile` で固定できる

無料プランの目安: 部屋が開いている時間の合計で1日およそ28時間分(4人で10分の試合なら1日170試合ほど)。超えるとその日はエラーで止まる(勝手に課金はされない)。足りなくなったら Workers の有料プラン(月5ドル)にする。

## 開発

必要なもの: Node.js 22 以上、Rust(Tauriでアプリとして起動するときだけ)

```sh
npm install
npm run dev:server        # 中継サーバーを http://localhost:8787 で起動(速い進行。本番の時間で試すなら npx -w server wrangler dev)
npm run dev:client        # 画面を http://localhost:1420 で起動(ブラウザで確認できる)
```

同じPCでブラウザのウィンドウを2つ開けば、2人プレイを確認できます(シークレットウィンドウでも可)。

テスト:

```sh
npm test                                          # ゲームロジック・版の照合・公開確認のテスト
npm run typecheck
node server/scripts/smoke.mjs http://localhost:8787 3   # 起動中のサーバーで3人の通しプレイ
node e2e/run.mjs                                  # ブラウザ自動プレイ(画面は e2e/out/)
```

時間などの数字は `server/src/game/game.ts` の `DEFAULT_RULES` にまとめてあり、試作で調整する前提の仮の値です。

## 配布の仕組み

前作と同じです(`.github/workflows/release.yml`)。main に入ると差分を見て、server/・shared/・client/ の変更なら中継サーバーを Cloudflare にデプロイ(ブラウザ版のページ `client/dist` も Workers の静的配信 `[assets]` で一緒に載る)、client/・shared/・docs/ の変更なら Windows 版を Releases に載せます。

必要なもの:

- リポジトリの Secrets: `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`、`TAURI_SIGNING_PRIVATE_KEY`(パスワードなし)
- 自動更新の署名鍵: いまは midnight-auction と同じ鍵の公開鍵を `client/src-tauri/tauri.conf.json` の `plugins.updater.pubkey` に置いている。Secrets にも同じ秘密鍵を入れる。別の鍵にするなら、配る前に公開鍵と秘密鍵を両方入れ替える
- ラベル「要確認」「Claude対応」「要望」「不具合」

まだのもの:

- 自動更新と配布リンクは Releases の公開URLを使うため、友達に配る前にリポジトリを公開にする(非公開のままだとダウンロードできない)
- アイコン(`client/src-tauri/icons/`)は前作のものを仮に置いている

中継サーバーの公開先は `https://oekaki-impostor.wanco-online.workers.dev`(`client/src/net.ts`)。同じURLでブラウザ版のページも開ける。ブラウザ版は開いたページと同じ場所につなぎ、招待リンクは `/?room=コード`。

## 次にやること

1. イラストのストック: 手順とスクリプトは用意済み(`docs/art-prompts.md`)。R2 のバケット作成と、最初の20〜30枚
2. 1人モード: キャンバス加筆、面積計算、10秒公開、タップ判定、CPU(描く側・見つける側)
3. 2〜4人のオンライン対戦
4. スマホ版(ブラウザ版+スマホ用の画面)… 済み

## 音楽・アイコン・更新の確認

- BGMは `node scripts/render-music.mjs` で3曲のループ用MP3を再生成できます。生成時のみ ffmpeg が必要です。
- アイコンの原画は `client/public/icon.svg` です。`node_modules/.bin/tauri icon client/public/icon.svg -o /tmp/oi-icon` で変換し、`client/src-tauri/icons` にある同名の6ファイルを更新します。
- `node e2e/run.mjs updates` はビルド版（既定で http://localhost:8787/、変更は `BUILT_URL`）でTauriの呼び出しを模擬します。先に `npm run build -w client` を実行し、`npm run dev:server` を起動してください。Windowsではインストーラ版の実行ファイルの隣に `.oekaki-installed` が作成され、zip版には含まれないことも確認します。

## 2〜4人での試遊

[遊んだ感想を送る](https://github.com/77nnks/oekaki-impostor/issues/new?template=playtest.yml) から、1件につき1つの場面を記録できます。GitHubに投稿しない場合は、人数・種目・印象に残った場面だけを手元に控えます。招待や引き継ぎに使うリンクは記録に含めません。

| 人数 | 試す場面 | 見るポイント |
| --- | --- | --- |
| 2人 | 以心伝心で「いぬ」と「しばいぬ」を提出 | 双方が「同じ意味」を選んで確定できたか。片方だけが選んだ場合の結果を説明できたか |
| 3人 | しりとりを6枚で遊ぶ | 自分の番と予想できる場面に気づいたか。待っている時間に何をしていたか |
| 4人 | バトルロイヤルで別々の相手の加筆を指摘 | 終了前に丸を置き直せたか。表示された得点と予想が違ったのはどこか |

最初の1試合は説明を足さずに見守ります。試合後に「もう一度やりたい場面」と「一番長く感じた場面」を一人ずつ聞きます。時間や得点を変える前に、同じ人数・設定で再現するかを確認し、操作の分かりにくさと制限時間の不足を切り分けます。

操作の再現にはサーバー（8787）と画面（1420）を両方起動して、`node e2e/run.mjs festival crowd votes` を実行します。新種目の進行、3〜4人の画面配置、作品を直接選ぶ投票を確認できます。これらは開発用画面が対象です。待ち時間の感じ方を調べるときは、進行を速めたテスト環境を避け、通常の制限時間で試してください。
