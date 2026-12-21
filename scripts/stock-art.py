# ChatGPT で作ったお題の絵を、ゲーム用にそろえて目録に加える。
# 使い方: python3 scripts/stock-art.py --theme "窓辺の部屋" <画像> [<画像> ...]
#   - 絵を 3:2 に中央で切り抜き、1536×1024 の webp にして art/images/<id>.webp に書き出す(リポジトリに入れ、main に入ると upload-art.yml が R2 に上げる)
#   - 絵から 12 色のパレットを抜き出し、shared/src/art-manifest.json に1件ずつ書き足す(採点用の縮小色データは shared/src/art-colors.json)
#   - 最後に R2 へ上げるコマンドを表示する(上げるのは手で。docs/art-prompts.md 参照)
# 必要なもの: Python 3 と Pillow(pip install pillow)
import base64, argparse, datetime, json, os, secrets, sys
from PIL import Image

W, H = 1536, 1024
PALETTE_SIZE = 12
OUT_DIR = "art/images"
MANIFEST = "shared/src/art-manifest.json"
COLORS = "shared/src/art-colors.json"  # 採点用の縮小色データ(大きいので目録と分ける)
BUCKET = "oekaki-impostor-art"


def fit(im):
    """3:2 に中央で切り抜いて W×H にする"""
    im = im.convert("RGB")
    target = W / H
    if im.width / im.height > target:
        nw = round(im.height * target)
        x = (im.width - nw) // 2
        im = im.crop((x, 0, x + nw, im.height))
    else:
        nh = round(im.width / target)
        y = (im.height - nh) // 2
        im = im.crop((0, y, im.width, y + nh))
    return im.resize((W, H), Image.LANCZOS)


def dist2(a, b):
    # 人の目に近づけるため、緑を重く見る簡易な重み
    return 2 * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + 3 * (a[2] - b[2]) ** 2


def color_map(im):
    # 判定用の4×4升ごとに平均色をRGB565で記録する。
    pixels = im.convert("RGB").resize((60, 40), Image.Resampling.BOX)
    data = bytearray()
    values = pixels.get_flattened_data() if hasattr(pixels, "get_flattened_data") else pixels.getdata()
    for r, g, b in values:
        data.extend(((r >> 3) << 11 | (g >> 2) << 5 | (b >> 3)).to_bytes(2, "big"))
    return base64.b64encode(data).decode("ascii")


def palette(im, n=PALETTE_SIZE):
    """多く使われている順に、互いに似すぎない n 色を選ぶ"""
    small = im.resize((192, 128), Image.BILINEAR)
    q = small.quantize(colors=48, method=Image.Quantize.MEDIANCUT)
    pal = q.getpalette()
    counts = sorted(q.getcolors(), reverse=True)  # (数, 番号)
    cands = [tuple(pal[i * 3 : i * 3 + 3]) for _, i in counts]
    for limit in (1800, 900, 400, 100, 0):  # 似すぎの基準を少しずつ緩め、必ず n 色そろえる
        chosen = []
        for c in cands:
            if all(dist2(c, d) > limit for d in chosen):
                chosen.append(c)
            if len(chosen) == n:
                return ["#%02x%02x%02x" % c for c in chosen]
    # 色が極端に少ない絵: 足りない分は、選んだ色の明暗違いと灰色の段階で補う
    out = ["#%02x%02x%02x" % c for c in chosen]
    extra = []
    for c in chosen:
        for f in (0.5, 0.75, 1.25, 1.5, 1.75):
            extra.append(tuple(max(0, min(255, round(v * f))) for v in c))
    extra += [(g, g, g) for g in range(0, 256, 17)]
    for c in extra:
        h = "#%02x%02x%02x" % c
        if h not in out:
            out.append(h)
        if len(out) == n:
            break
    return out


def main():
    ap = argparse.ArgumentParser(description="お題の絵を目録に加える")
    ap.add_argument("--theme", required=True, help="テーマ名(docs/art-prompts.md の一覧)")
    ap.add_argument("--world", type=int, choices=range(1, 7), default=6, help="1森 2海 3和 4空想 5暮らし 6街と旅")
    ap.add_argument("--difficulty", type=int, choices=range(1, 4), default=2, help="1やさしい 2ふつう 3むずかしい")
    ap.add_argument("images", nargs="+")
    args = ap.parse_args()

    with open(MANIFEST, encoding="utf-8") as f:
        entries = json.load(f)
    with open(COLORS, encoding="utf-8") as f:
        colors = json.load(f)
    known = {e["id"] for e in entries}
    os.makedirs(OUT_DIR, exist_ok=True)
    today = datetime.date.today().isoformat()
    added = []
    for path in args.images:
        with Image.open(path) as source:
            if source.width < W or source.height < H:
                print(f"注意: {path} は拡大されます。{W}×{H} 以上の原画を推奨します。", file=sys.stderr)
            im = fit(source)
        aid = secrets.token_hex(4)
        while aid in known:
            aid = secrets.token_hex(4)
        known.add(aid)
        out = f"{OUT_DIR}/{aid}.webp"
        im.save(out, quality=86, method=6)
        with Image.open(out) as saved:
            entry = {
                "id": aid, "theme": args.theme, "palette": palette(im), "addedAt": today,
                "world": args.world, "difficulty": args.difficulty,
            }
            colors[aid] = color_map(saved)
        entries.append(entry)
        added.append(entry)
        print(f"{path} → {out}  パレット: {' '.join(entry['palette'])}")

    with open(MANIFEST, "w", encoding="utf-8") as f:
        json.dump(entries, f, ensure_ascii=False, indent=2)
        f.write("\n")
    with open(COLORS, "w", encoding="utf-8") as f:
        json.dump(colors, f, indent=0)
        f.write("\n")
    print(f"\n目録に {len(added)} 枚を加えました(全 {len(entries)} 枚)。")
    print(f"{OUT_DIR}/ と目録をPRにすると、main に入ったときに upload-art.yml が R2 に上げます。")
    print("手元の開発用サーバーで試すときは:")
    for e in added:
        print(f"  npx -w server wrangler r2 object put {BUCKET}/art/{e['id']}.webp --file ../{OUT_DIR}/{e['id']}.webp --content-type image/webp --local")


if __name__ == "__main__":
    sys.exit(main())
