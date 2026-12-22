import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineConfig, type Plugin } from "vite";

/** ビルドでできたファイルの一覧を sw.js に入れる。曲は大きいので控えない(通信がないときは鳴らない) */
function offlineFiles(): Plugin {
  return {
    name: "offline-files",
    apply: "build",
    closeBundle() {
      const dist = join(import.meta.dirname, "dist");
      const files = readdirSync(dist, { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile() && !/\.(mp3|wav|txt)$|^(ogp\.jpg|sw\.js)$/.test(f.name))
        .map((f) => join(f.parentPath, f.name)).sort();
      const hash = createHash("sha256");
      for (const f of files) hash.update(f.slice(dist.length)).update(readFileSync(f));
      const paths = files.map((f) => f.slice(dist.length).replaceAll("\\", "/").replace(/^\/index\.html$/, "/"));
      writeFileSync(join(dist, "sw.js"), readFileSync(join(import.meta.dirname, "sw.js"), "utf8")
        .replace("__VERSION__", hash.digest("hex").slice(0, 12))
        .replace("__FILES__", JSON.stringify(paths)));
    },
  };
}

// Tauri の推奨設定: 開発サーバーは固定ポート、ビルドは dist へ
export default defineConfig({
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  envPrefix: ["VITE_", "TAURI_ENV_"],
  build: { target: "es2022", outDir: "dist" },
  plugins: [offlineFiles()],
});
