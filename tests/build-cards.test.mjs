import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, it } from "node:test";
import { promisify } from "node:util";

import {
  buildCardsFromCsv,
  buildCardsWithWarnings,
  DEFAULT_OUTPUT_PATH,
  DEFAULT_SHEET_URL,
  parseArgs,
  parseCsv,
} from "../scripts/build-cards.mjs";

const execFileAsync = promisify(execFile);
const SCRIPT_PATH = resolve("scripts/build-cards.mjs");
const HEADER = "رقم,حالة المراجعة,الأولوية,النص على الكارت,المصدر على الكارت,التصنيف";

describe("parseCsv", () => {
  it("handles BOM, CRLF, quoted commas, escaped quotes, and embedded newlines", () => {
    const csv =
      '\uFEFFa,b,c\r\n' +
      '1,"hello, ""world""","line1\nline2"\r\n' +
      '2,plain,end\r\n' +
      "\r\n";

    assert.deepEqual(parseCsv(csv), [
      ["a", "b", "c"],
      ["1", 'hello, "world"', "line1\nline2"],
      ["2", "plain", "end"],
    ]);
  });

  it("throws on unterminated quoted field", () => {
    assert.throws(
      () => parseCsv('a,b\n1,"unterminated'),
      /unterminated quoted field/i,
    );
  });

  it("throws on unexpected quote inside an unquoted field", () => {
    assert.throws(
      () => parseCsv('a,b\n1,bad"quote'),
      /Unexpected quote/i,
    );
  });
});

describe("buildCardsFromCsv", () => {
  it("outputs only approved cards with exact keys and trimmed outer whitespace", () => {
    const csv = [
      HEADER,
      '2, تمام ,عالية,"  سطر أول\nسطر ثاني  "," سورة الطلاق: 2-3 "," رزق "',
      "3,مراجعة,عالية,نص قيد المراجعة,مصدر,صبر",
      '4,تمام,متوسطة,"«قول، مقتبس»","مصدر ""أ""",',
      "5,,منخفضة,نص بلا حالة,مصدر,دعاء",
    ].join("\n");

    const cards = buildCardsFromCsv(csv);
    assert.deepEqual(cards, [
      {
        id: 2,
        category: "رزق",
        text: "سطر أول\nسطر ثاني",
        source: "سورة الطلاق: 2-3",
      },
      {
        id: 4,
        category: "",
        text: "«قول، مقتبس»",
        source: 'مصدر "أ"',
      },
    ]);
    assert.deepEqual(Object.keys(cards[0]), [
      "id",
      "category",
      "text",
      "source",
    ]);
  });

  it("ignores duplicate ids on rows that are not approved", () => {
    const csv = [
      HEADER,
      "10,مراجعة,عالية,مسودة 1,مصدر,صبر",
      "10,مراجعة,عالية,مسودة 2,مصدر,صبر",
      "10,تمام,عالية,نسخة معتمدة,مصدر معتمد,صبر",
    ].join("\n");

    assert.equal(buildCardsFromCsv(csv).length, 1);
    assert.equal(buildCardsFromCsv(csv)[0].id, 10);
  });

  it("fails on empty CSV", () => {
    assert.throws(() => buildCardsFromCsv(""), /empty/i);
  });

  it("fails when a required column is missing", () => {
    const csv = "رقم,الحالة,النص على الكارت,المصدر على الكارت,التصنيف\n1,تمام,نص,مصدر,صبر";
    assert.throws(() => buildCardsFromCsv(csv), /حالة المراجعة/);
  });

  it("fails on duplicate id among approved cards", () => {
    const csv = [
      HEADER,
      "7,تمام,عالية,نص أول,مصدر 1,صبر",
      "7,تمام,عالية,نص ثان,مصدر 2,توكل",
    ].join("\n");
    assert.throws(() => buildCardsFromCsv(csv), /Duplicate id 7/);
  });

  it("fails on invalid or missing id among approved cards", () => {
    const csvMissing = `${HEADER}\n,تمام,عالية,نص,مصدر,صبر`;
    assert.throws(() => buildCardsFromCsv(csvMissing), /invalid or missing id/i);

    const csvAlpha = `${HEADER}\nabc,تمام,عالية,نص,مصدر,صبر`;
    assert.throws(() => buildCardsFromCsv(csvAlpha), /invalid or missing id/i);

    const csvZero = `${HEADER}\n0,تمام,عالية,نص,مصدر,صبر`;
    assert.throws(() => buildCardsFromCsv(csvZero), /positive integer/i);
  });

  it("sorts output cards ascending by id", () => {
    const csv = [
      HEADER,
      "20,تمام,عالية,نص 20,مصدر,صبر",
      "5,تمام,عالية,نص 5,مصدر,رزق",
      "12,تمام,عالية,نص 12,مصدر,دعاء",
    ].join("\n");
    assert.deepEqual(
      buildCardsFromCsv(csv).map((c) => c.id),
      [5, 12, 20],
    );
  });

  it("preserves spreadsheet row numbers across blank rows in error messages", () => {
    const csv = [
      HEADER,
      "",
      ",,,,,",
      "9,تمام,عالية,   ,مصدر,صبر",
    ].join("\n");
    assert.throws(() => buildCardsFromCsv(csv), /Row 4 \(id 9\): empty text field/);
  });

  it("collects non-fatal warnings for duplicate normalized texts and unmatched verse brackets", () => {
    const csv = [
      HEADER,
      "1,تمام,عالية,﴿ آية كريمة,مصدر 1,صبر",
      "2,تمام,عالية,  ﴿ آية   كريمة ,مصدر 2,صبر",
    ].join("\n");
    const { cards, warnings } = buildCardsWithWarnings(csv);
    assert.equal(cards.length, 2);
    assert.ok(warnings.some((w) => w.includes("duplicate text")));
    assert.ok(warnings.some((w) => w.includes("unmatched verse brackets")));
  });

  it("fails on empty text field", () => {
    const csv = `${HEADER}\n12,تمام,عالية,   ,مصدر,صبر`;
    assert.throws(() => buildCardsFromCsv(csv), /empty text field/i);
  });

  it("fails on empty source field", () => {
    const csv = `${HEADER}\n12,تمام,عالية,نص الكارت,  ,صبر`;
    assert.throws(() => buildCardsFromCsv(csv), /empty source field/i);
  });

  it("fails when no cards have status تمام", () => {
    const csv = [
      HEADER,
      "1,مراجعة,عالية,نص,مصدر,صبر",
      "2,مرفوض,منخفضة,نص آخر,مصدر,رزق",
    ].join("\n");
    assert.throws(() => buildCardsFromCsv(csv), /No cards found with status "تمام"/);
  });
});

describe("parseArgs", () => {
  it("returns defaults when no flags are provided", () => {
    const orig = process.env.SHEET_CSV_URL;
    delete process.env.SHEET_CSV_URL;
    try {
      assert.deepEqual(parseArgs([]), {
        input: null,
        url: DEFAULT_SHEET_URL,
        output: DEFAULT_OUTPUT_PATH,
      });
    } finally {
      if (orig !== undefined) process.env.SHEET_CSV_URL = orig;
    }
  });

  it("parses --input, --url, and --output", () => {
    assert.deepEqual(
      parseArgs([
        "--input",
        "sample.csv",
        "--url",
        "https://example.com/sheet.csv",
        "--output",
        "out/cards.json",
      ]),
      {
        input: "sample.csv",
        url: "https://example.com/sheet.csv",
        output: "out/cards.json",
      },
    );
  });

  it("throws on missing option value or unknown flag", () => {
    assert.throws(() => parseArgs(["--input"]), /Missing value/);
    assert.throws(() => parseArgs(["--bogus"]), /Unknown option/);
  });
});

describe("CLI execution", () => {
  it("writes JSON on valid CSV and preserves existing output on failure", async () => {
    const dir = await mkdtemp(join(tmpdir(), "qabas-build-test-"));
    try {
      const validCsv = join(dir, "valid.csv");
      const invalidCsv = join(dir, "invalid.csv");
      const outputJson = join(dir, "cards.json");

      await writeFile(
        validCsv,
        `${HEADER}\n1,تمام,عالية,نص الكارت,مصدر الكارت,صبر\n`,
        "utf8",
      );

      const okRun = await execFileAsync(process.execPath, [
        SCRIPT_PATH,
        "--input",
        validCsv,
        "--output",
        outputJson,
      ]);
      assert.match(okRun.stdout, /Wrote 1 cards/);

      const writtenRaw = await readFile(outputJson, "utf8");
      assert.ok(writtenRaw.endsWith("\n"));
      assert.deepEqual(JSON.parse(writtenRaw), [
        {
          id: 1,
          category: "صبر",
          text: "نص الكارت",
          source: "مصدر الكارت",
        },
      ]);

      await writeFile(
        invalidCsv,
        `${HEADER}\n1,تمام,عالية,نص 1,مصدر,صبر\n1,تمام,عالية,نص 2,مصدر,صبر\n`,
        "utf8",
      );

      await assert.rejects(
        execFileAsync(process.execPath, [
          SCRIPT_PATH,
          "--input",
          invalidCsv,
          "--output",
          outputJson,
        ]),
        (err) => {
          assert.notEqual(err.code, 0);
          assert.match(err.stderr, /Duplicate id 1/);
          return true;
        },
      );

      const afterFail = await readFile(outputJson, "utf8");
      assert.equal(afterFail, writtenRaw);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
