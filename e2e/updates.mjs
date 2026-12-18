// ビルド版を使い、Windowsの更新プラグインに対する呼び出しだけを置き換える。
import { openBrowser, check } from "./lib.mjs";

export async function run() {
  const browser = await openBrowser();
  try {
    const p = await browser.newPage();
    p.setDefaultTimeout(6500);
    await p.addInitScript(() => {
      const mode = new URLSearchParams(location.search).get("update");
      window.calls = [];
      window.__TAURI_INTERNALS__ = {
        metadata: { currentWindow: { label: "main" } },
        transformCallback: () => 1,
        invoke: async (cmd) => {
          window.calls.push(cmd);
          if (cmd === "installed_copy") return mode !== "zip";
          if (cmd === "plugin:updater|check") {
            if (mode === "offline") throw new Error("オフライン");
            if (mode === "current") return null;
            return {rid:1, version:"0.1.99", currentVersion:"0.1.98"};
          }
          if (cmd === "plugin:updater|download") {
            if (mode === "skip") await new Promise(done => window.complete = done);
            if (mode === "broken") throw new Error("署名が正しくありません");
            return 2;
          }
        }
      };
    });
    const open = async name => {
      const url = new URL(process.env.BUILT_URL || "http://localhost:8787/");
      url.searchParams.set("update", name);
      await p.goto(url.href);
      await p.waitForFunction(() => window.calls.includes("installed_copy"));
    };
    const installed = () => p.evaluate(() => window.calls.includes("plugin:updater|install"));
    for (const mode of ["zip","current","offline","broken","skip"]) {
      await open(mode);
      if (mode === "offline" || mode === "broken") {
        await p.waitForSelector(".retry");
        await p.click(".skip");
      }
      if (mode === "skip") {
        await p.waitForFunction(() => !!window.complete);
        await p.click(".skip");
        await p.evaluate(() => window.complete());
        await p.waitForFunction(() => window.calls.includes("plugin:resources|close"));
      }
      await p.waitForSelector(".startup", {state:"detached"});
      check(!await installed() && await p.isVisible(".to-solo"), `${mode} ではインストールせずタイトルへ進む`);
    }
    await open("normal");
    await p.waitForFunction(() => window.calls.includes("plugin:process|restart"));
    check(await installed(), "更新があれば操作なしでインストールし再起動する");
    await open("normal");
    await p.waitForSelector(".retry");
    check(!await installed(), "同じ版の更新が失敗して再起動しても自動更新を繰り返さない");
    await p.click(".retry");
    await p.waitForFunction(() => window.calls.includes("plugin:process|restart"));
    check(await installed(), "再試行で改めて更新できる");
  } finally { await browser.close(); }
}
