import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export const DEFAULT_SHEET_URL =
  "https://docs.google.com/spreadsheets/d/1MVTyRiSrBGyE_cuHcKfuUHdJdvDPfO4LHX_O3CUxPU0/export?format=csv&gid=94670511";
export const DEFAULT_OUTPUT_PATH = "data/cards.json";
export const APPROVED_STATUS = "تمام";

export const REQUIRED_COLUMNS = {
  id: "رقم",
  status: "حالة المراجعة",
  text: "النص على الكارت",
  source: "المصدر على الكارت",
  category: "التصنيف",
};

/**
 * RFC 4180 CSV parser supporting quoted fields, escaped quotes (""),
 * embedded newlines inside quoted cells, CRLF/LF/CR endings, and UTF-8 BOM.
 */
export function parseCsv(input, { keepBlankRows = false } = {}) {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      if (field.length === 0) {
        inQuotes = true;
      } else {
        throw new Error(`Unexpected quote in unquoted CSV field at index ${i}.`);
      }
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }

  if (inQuotes) {
    throw new Error("Malformed CSV: unterminated quoted field.");
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return keepBlankRows
    ? rows
    : rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

function normalizeForWarning(text) {
  return text.replace(/\s+/g, " ").trim();
}

function collectWarnings(cards) {
  const warnings = [];
  const seenTexts = new Map();

  for (const card of cards) {
    const norm = normalizeForWarning(card.text);
    if (seenTexts.has(norm)) {
      warnings.push(
        `Warning: card id ${card.id} has duplicate text matching id ${seenTexts.get(norm)}.`,
      );
    } else {
      seenTexts.set(norm, card.id);
    }

    const opens = (card.text.match(/﴿/g) || []).length;
    const closes = (card.text.match(/﴾/g) || []).length;
    if (opens !== closes) {
      warnings.push(
        `Warning: card id ${card.id} has unmatched verse brackets (﴿: ${opens}, ﴾: ${closes}).`,
      );
    }
  }

  return warnings;
}

/**
 * Parses CSV text, validates headers and approved rows, preserves actual
 * spreadsheet row numbers in error messages, sorts output by id ascending,
 * and collects non-fatal review warnings.
 */
export function buildCardsWithWarnings(csvText) {
  const rows = parseCsv(csvText, { keepBlankRows: true });
  const headerIndex = rows.findIndex((r) => r.some((cell) => cell.trim() !== ""));
  if (headerIndex === -1) {
    throw new Error("CSV is empty (missing header row).");
  }

  const headers = rows[headerIndex].map((h) => h.trim());
  const indexByName = new Map();
  headers.forEach((name, idx) => {
    if (name && !indexByName.has(name)) {
      indexByName.set(name, idx);
    }
  });

  const missingColumns = Object.values(REQUIRED_COLUMNS).filter(
    (col) => !indexByName.has(col),
  );
  if (missingColumns.length > 0) {
    throw new Error(
      `Missing required column(s): ${missingColumns.join(", ")}`,
    );
  }

  const idxId = indexByName.get(REQUIRED_COLUMNS.id);
  const idxStatus = indexByName.get(REQUIRED_COLUMNS.status);
  const idxText = indexByName.get(REQUIRED_COLUMNS.text);
  const idxSource = indexByName.get(REQUIRED_COLUMNS.source);
  const idxCategory = indexByName.get(REQUIRED_COLUMNS.category);

  const cards = [];
  const seenIds = new Map();

  for (let r = headerIndex + 1; r < rows.length; r++) {
    const row = rows[r];
    if (row.every((cell) => cell.trim() === "")) continue;

    const rowNum = r + 1;
    const status = (row[idxStatus] ?? "").trim();
    if (status !== APPROVED_STATUS) continue;

    const rawId = (row[idxId] ?? "").trim();
    if (!/^\d+$/.test(rawId)) {
      throw new Error(
        `Row ${rowNum}: invalid or missing id "${rawId}" in column "${REQUIRED_COLUMNS.id}".`,
      );
    }
    const id = Number(rawId);
    if (!Number.isSafeInteger(id) || id < 1) {
      throw new Error(`Row ${rowNum}: id "${rawId}" must be a positive integer (>= 1).`);
    }
    if (seenIds.has(id)) {
      throw new Error(
        `Duplicate id ${id} found on row ${rowNum} (already seen on row ${seenIds.get(id)}).`,
      );
    }
    seenIds.set(id, rowNum);

    const text = (row[idxText] ?? "").trim();
    if (!text) {
      throw new Error(
        `Row ${rowNum} (id ${id}): empty text field ("${REQUIRED_COLUMNS.text}").`,
      );
    }

    const source = (row[idxSource] ?? "").trim();
    if (!source) {
      throw new Error(
        `Row ${rowNum} (id ${id}): empty source field ("${REQUIRED_COLUMNS.source}").`,
      );
    }

    const category = (row[idxCategory] ?? "").trim();
    cards.push({ id, category, text, source });
  }

  if (cards.length === 0) {
    throw new Error(`No cards found with status "${APPROVED_STATUS}".`);
  }

  cards.sort((a, b) => a.id - b.id);
  const warnings = collectWarnings(cards);
  return { cards, warnings };
}

export function buildCardsFromCsv(csvText) {
  return buildCardsWithWarnings(csvText).cards;
}

export function parseArgs(argv) {
  const options = {
    input: null,
    url: process.env.SHEET_CSV_URL || DEFAULT_SHEET_URL,
    output: DEFAULT_OUTPUT_PATH,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--input" || arg === "--url" || arg === "--output") {
      const value = argv[++i];
      if (!value) {
        throw new Error(`Missing value for option ${arg}.`);
      }
      options[arg.slice(2)] = value;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  return options;
}

async function readSourceCsv({ input, url }) {
  if (input) {
    return readFile(resolve(input), "utf8");
  }

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(
      `Failed to fetch Google Sheet CSV: HTTP ${res.status} ${res.statusText}`,
    );
  }
  return res.text();
}

async function writeFileAtomic(targetPath, contents) {
  const dir = dirname(targetPath);
  await mkdir(dir, { recursive: true });
  const tempPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  try {
    await writeFile(tempPath, contents, "utf8");
    await rename(tempPath, targetPath);
  } catch (err) {
    await rm(tempPath, { force: true });
    throw err;
  }
}

export async function runBuild(options = {}) {
  const resolved = {
    input: options.input ?? null,
    url: options.url ?? (process.env.SHEET_CSV_URL || DEFAULT_SHEET_URL),
    output: options.output ?? DEFAULT_OUTPUT_PATH,
  };

  const csvText = await readSourceCsv(resolved);
  const { cards, warnings } = buildCardsWithWarnings(csvText);

  const outputPath = resolve(resolved.output);
  await writeFileAtomic(outputPath, `${JSON.stringify(cards, null, 2)}\n`);

  return { count: cards.length, outputPath, warnings };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const { count, outputPath, warnings } = await runBuild(options);
  for (const warning of warnings) {
    console.warn(warning);
  }
  console.log(`Wrote ${count} cards to ${outputPath}`);
}

const isDirectRun =
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isDirectRun) {
  main().catch((err) => {
    console.error(`Error: ${err.message}`);
    process.exitCode = 1;
  });
}
