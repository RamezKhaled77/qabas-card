export function buildExportFilename(id, size) {
  return `qabas-${id}-${size}.png`;
}

export function findCardIndexByIdParam(cards, search) {
  const params = new URLSearchParams(search || "");
  const raw = params.get("id");
  if (!raw || !/^\d+$/.test(raw.trim())) return -1;
  const targetId = Number(raw.trim());
  if (!Number.isSafeInteger(targetId) || targetId < 1) return -1;
  return cards.findIndex((c) => c.id === targetId);
}

export function buildCardUrlSearch(search, cardId) {
  const params = new URLSearchParams(search || "");
  params.set("id", String(cardId));
  return `?${params.toString()}`;
}

/**
 * Groups standalone ayah markers (۝) and closing brackets (﴾) with the
 * preceding word, and opening verse brackets (﴿) with the following word,
 * so they never orphan at line boundaries.
 */
function tokenizeParagraph(paragraph) {
  const raw = paragraph.trim().split(/[ \t]+/).filter(Boolean);
  const tokens = [];

  for (let i = 0; i < raw.length; i++) {
    const word = raw[i];
    if ((word === "۝" || word === "﴾") && tokens.length > 0) {
      tokens[tokens.length - 1] += " " + word;
    } else if (word === "﴿" && i + 1 < raw.length) {
      tokens.push(`${word} ${raw[++i]}`);
    } else {
      tokens.push(word);
    }
  }

  return tokens;
}

/**
 * Wraps text into lines respecting explicit newline characters and keeping
 * ayah markers (۝) attached to their preceding word.
 */
export function wrapText(measureWidth, text, max) {
  const normalized = String(text).replace(/\r\n?/g, "\n");
  const paragraphs = normalized.split("\n");
  const lines = [];

  for (const paragraph of paragraphs) {
    const tokens = tokenizeParagraph(paragraph);
    if (!tokens.length) {
      lines.push("");
      continue;
    }

    let line = "";
    for (const token of tokens) {
      const test = line ? `${line} ${token}` : token;
      if (line && measureWidth(test) > max) {
        lines.push(line);
        line = token;
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
  }

  return lines.length ? lines : [""];
}
