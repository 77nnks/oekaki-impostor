import {openBrowser,newPlayer,check,URL} from "./lib.mjs";

export async function run(){
  const browser=await openBrowser(),errors=[];
  try{
    const [a,b,c]=await Promise.all(["部屋主","友人","途中参加"].map(async name=>{
      const p=await newPlayer(browser,errors,name);
      await p.goto(URL);
      await p.click(".to-online");
      return p;
    }));
    await a.click(".create");
    const code=await a.textContent(".big-code");
    async function join(p){
      await p.fill(".code",code);
      await p.click(".join");
      await p.waitForSelector(".party-open");
    }
    await join(b);
    await a.evaluate(()=>localStorage.setItem("oi.recentModes","[2,3,4,5,6,7]"));
    await a.click(".party-open");
    await a.click("[data-tab=games]");
    const wolf=a.locator(".game-grid [data-mode='11']");
    check(await wolf.count()===0,"2人のおすすめにウルフを出さない");
    await join(c);
    await wolf.waitFor();
    check(true,"3人目の参加でおすすめにウルフが出る");
    await a.selectOption(".shelf-bar select","最近選んだ");
    await c.close();
    await a.waitForSelector(".shelf-foot:has-text('2人向け')");
    check(await a.inputValue(".shelf-bar select")==="最近選んだ","退出時も分類を保持");
    await a.selectOption(".shelf-bar select","おすすめ");
    check(await wolf.count()===0,"退出後は2人向けに戻る");
    const selected=await a.evaluate(()=>{
      const random=Math.random;
      try{
        Math.random=()=>0;
        document.querySelector(".shuffle").click();
        return JSON.parse(localStorage.getItem("oi.recentModes"))[0];
      }finally{Math.random=random}
    });
    check(selected===8,"抽選の先頭候補から現在の種目、3人専用、直近6種目を除外");
    check(!errors.length,"種目画面のエラーなし "+errors.join());
  }finally{await browser.close()}
}
