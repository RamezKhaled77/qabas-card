import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildExportFilename, wrapText } from "../lib/card-logic.mjs";

const charMeasure = (t) => t.length;

describe("buildExportFilename", () => {
  it("includes card id and selected size", () => {
    assert.equal(buildExportFilename(42, "post"), "qabas-42-post.png");
    assert.equal(buildExportFilename(204, "story"), "qabas-204-story.png");
  });
});

describe("wrapText", () => {
  it("respects explicit newline characters", () => {
    const text = "وَمَن يَتَّقِ اللَّهَ\nوَيَرْزُقْهُ";
    assert.deepEqual(wrapText(charMeasure, text, 100), [
      "وَمَن يَتَّقِ اللَّهَ",
      "وَيَرْزُقْهُ",
    ]);
  });

  it("preserves intentional blank lines between paragraphs", () => {
    const text = "سطر أول\n\nسطر ثاني";
    assert.deepEqual(wrapText(charMeasure, text, 100), [
      "سطر أول",
      "",
      "سطر ثاني",
    ]);
  });

  it("keeps standalone ayah markers attached to the preceding word", () => {
    const text = "فَإِنَّ مَعَ الْعُسْرِ يُسْرًا ۝ إِنَّ مَعَ الْعُسْرِ يُسْرًا";
    const beforeMarkerLen = "فَإِنَّ مَعَ الْعُسْرِ يُسْرًا".length;
    const lines = wrapText(charMeasure, text, beforeMarkerLen);
    assert.ok(lines.length > 1);
    for (const line of lines) {
      assert.equal(line.startsWith("۝"), false, `Line starts with ۝: ${line}`);
    }
    assert.ok(lines.some((line) => line.includes("يُسْرًا ۝")));
  });

  it("keeps standalone opening verse bracket attached to the following word", () => {
    const lines = wrapText(charMeasure, "﴿ يَا أَيُّهَا الَّذِينَ آمَنُوا ﴾", 12);
    assert.equal(lines[0].startsWith("﴿ "), true);
    for (const line of lines) {
      assert.notEqual(line, "﴿");
      assert.notEqual(line, "﴾");
    }
  });

  it("wraps long single-line text without losing words", () => {
    const text = "word1 word2 word3 word4 word5";
    const lines = wrapText(charMeasure, text, 12);
    assert.deepEqual(lines, ["word1 word2", "word3 word4", "word5"]);
  });
});
