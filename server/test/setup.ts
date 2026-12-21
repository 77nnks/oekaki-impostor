// サーバーの起動時(src/index.ts)と同じく、採点用の縮小色データを目録につないでからテストする
import { attachColorMaps } from "../../shared/src/art";
import artColors from "../../shared/src/art-colors.json";

attachColorMaps(artColors);
