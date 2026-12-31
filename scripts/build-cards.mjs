import { mkdir, readFile, writeFile } from "node:fs/promises";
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
export function parseCsv(input) {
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

  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

/**
 * Parses CSV text, validates headers and approved rows, and returns card objects.
 * Fails strictly on missing columns, invalid/duplicate id, empty text/source,
 * or zero rows matching APPROVED_STATUS ("تمام").
 */
export function buildCardsFromCsv(csvText) {
  const rows = parseCsv(csvText);
  if (!rows.length) {
    throw new Error("CSV is empty (missing header row).");
  }

  const headers = rows[0].map((h) => h.trim());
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

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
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
    if (!Number.isSafeInteger(id)) {
      throw new Error(`Row ${rowNum}: id "${rawId}" is not a safe integer.`);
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

  return cards;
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

export async function runBuild(options = {}) {
  const resolved = {
    input: options.input ?? null,
    url: options.url ?? (process.env.SHEET_CSV_URL || DEFAULT_SHEET_URL),
    output: options.output ?? DEFAULT_OUTPUT_PATH,
  };

  const csvText = await readSourceCsv(resolved);
  const cards = buildCardsFromCsv(csvText);

  const outputPath = resolve(resolved.output);
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(cards, null, 2)}\n`, "utf8");

  return { count: cards.length, outputPath };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const { count, outputPath } = await runBuild(options);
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
