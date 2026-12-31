import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildCardUrlSearch,
  buildExportFilename,
  findCardIndexByIdParam,
  wrapText,
} from "../lib/card-logic.mjs";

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

describe("URL card id helpers", () => {
  const sample = [
    { id: 2, category: "رزق", text: "أ", source: "م" },
    { id: 42, category: "صبر", text: "ب", source: "م" },
  ];

  it("finds index matching valid ?id= query param", () => {
    assert.equal(findCardIndexByIdParam(sample, "?id=42"), 1);
    assert.equal(findCardIndexByIdParam(sample, "?foo=bar&id=2"), 0);
  });

  it("returns -1 for missing, invalid, or unknown ids", () => {
    assert.equal(findCardIndexByIdParam(sample, ""), -1);
    assert.equal(findCardIndexByIdParam(sample, "?id=abc"), -1);
    assert.equal(findCardIndexByIdParam(sample, "?id=0"), -1);
    assert.equal(findCardIndexByIdParam(sample, "?id=999"), -1);
  });

  it("updates ?id= while preserving other query parameters", () => {
    assert.equal(buildCardUrlSearch("", 42), "?id=42");
    assert.equal(buildCardUrlSearch("?foo=bar&id=2", 42), "?foo=bar&id=42");
  });
});
