import { describe, expect, it } from "vitest";
import { MODE } from "../../shared/src/modes";
import { ballotModes, PARTY_MODES, SETTING_CHOICES } from "../../shared/src/protocol";
import { modeSeconds, needsThree, TOUR_MODES } from "../src/game/modes";

describe("種目の一覧", () => {
  it("種目の名前・選べる番号・画面の名前が同じ数だけそろっている", () => {
    const ids = Object.values(MODE);
    expect([...SETTING_CHOICES.mode]).toEqual(ids);
    expect(PARTY_MODES.length).toBe(ids.length);
  });
  it("ツアーには描き手推理以外の全種目を入れられ、3人の投票候補と同じ", () => {
    expect(TOUR_MODES).not.toContain(MODE.guessDrawer);
    expect(TOUR_MODES).toEqual(ballotModes(3));
    expect(ballotModes(2).some(needsThree)).toBe(false);
  });
  it("試合時間の見込みはどの種目でも正の秒数", () => {
    const r = { memorizeMs: 15000, drawMs: 20000, revealMs: 30000, judgeMs: 4000, roundEndMs: 10000 };
    for (const m of Object.values(MODE).filter(m => m !== MODE.classic)) {
      for (const n of [2, 4]) expect(modeSeconds(m, r, n, 4)).toBeGreaterThan(0);
    }
    expect(modeSeconds(MODE.chain, r, 3, 8)).toBe(160);
    expect(modeSeconds(MODE.relay, r, 3, 4)).toBe(81);
  });
});
