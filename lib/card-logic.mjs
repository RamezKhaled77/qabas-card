export const ALL_CATEGORIES = "الكل";
export const FAVORITES_FILTER = "__favorites__";
export const CARD_CREDIT_TEXT = "facebook.com/qabas90";

export function toggleFavoriteId(favoriteIds, cardId) {
  const set = new Set(favoriteIds);
  if (set.has(cardId)) {
    set.delete(cardId);
  } else {
    set.add(cardId);
  }
  return [...set];
}

export function buildExportFilename(id, size) {
  return `qabas-${id}-${size}.png`;
}

export function resolveEffectiveTheme(themePref, prefersDark = false) {
  if (themePref === "dark" || themePref === "light") return themePref;
  return prefersDark ? "dark" : "light";
}

export function resolveShortcutAction({
  key,
  code,
  metaKey = false,
  ctrlKey = false,
  altKey = false,
  tagName = "",
  isContentEditable = false,
}) {
  if (metaKey || ctrlKey || altKey) return null;
  const tag = tagName.toLowerCase();
  if (
    tag === "input" ||
    tag === "select" ||
    tag === "textarea" ||
    isContentEditable
  ) {
    return null;
  }
  if (code === "Space" || key === "ArrowLeft") return "next";
  if (key === "ArrowRight") return "prev";
  if (key === "s" || key === "S") return "save";
  if (key === "c" || key === "C") return "copy";
  if (key === "/" || code === "Slash") return "focusSearch";
  return null;
}

export function resolveSwipeAction({
  startX,
  startY,
  endX,
  endY,
  minDistance = 50,
  tagName = "",
  isContentEditable = false,
}) {
  const tag = tagName.toLowerCase();
  if (
    tag === "input" ||
    tag === "select" ||
    tag === "textarea" ||
    tag === "button" ||
    tag === "a" ||
    isContentEditable
  ) {
    return null;
  }
  const dx = endX - startX;
  const dy = endY - startY;
  if (Math.abs(dx) < minDistance || Math.abs(dx) <= Math.abs(dy) * 1.5) {
    return null;
  }
  return dx < 0 ? "next" : "prev";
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
  params.delete("daily");
  return `?${params.toString()}`;
}

export function hasDailyParam(search) {
  const value = new URLSearchParams(search || "").get("daily");
  return value !== null && value !== "0" && value !== "false";
}

export function buildDailyUrlSearch(search) {
  const params = new URLSearchParams(search || "");
  params.delete("id");
  params.set("daily", "1");
  return `?${params.toString()}`;
}

export function getDailyDateKey(date = new Date(), timeZone = "Africa/Cairo") {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const values = Object.fromEntries(
      parts
        .filter((part) => part.type !== "literal")
        .map((part) => [part.type, part.value]),
    );
    if (!values.year || !values.month || !values.day) {
      throw new Error("Missing date part");
    }
    return `${values.year}-${values.month}-${values.day}`;
  } catch (e) {
    return date.toISOString().slice(0, 10);
  }
}

export function getDailyCardIndex(cards, dateKey) {
  if (!Array.isArray(cards) || !cards.length) return -1;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey ?? ""));
  if (!match) return 0;
  const dayNumber = Math.floor(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) /
      86400000,
  );
  return ((dayNumber % cards.length) + cards.length) % cards.length;
}

export function buildShareUrl(href, cardId) {
  const url = new URL(href);
  url.search = buildCardUrlSearch(url.search, cardId);
  return url.toString();
}

export function buildShareText(card, url) {
  return `${card.text}\n${card.source}\n${url}`;
}

export function buildSocialShareLinks(card, url) {
  const shareText = buildShareText(card, url);
  const quote = `${card.text}\n${card.source}`;
  return {
    whatsapp: `https://wa.me/?text=${encodeURIComponent(shareText)}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
    telegram: `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(quote)}`,
  };
}

export function buildCardAccessibleText(card) {
  const category = String(card?.category ?? "").trim();
  const text = String(card?.text ?? "").trim();
  const source = String(card?.source ?? "").trim();
  return `${category ? `${category}: ` : ""}${text}. المصدر: ${source}`;
}

export function buildCategoryOptionLabel(name, count) {
  return `${name} (${count})`;
}

export function buildFilterResultText({
  total = 0,
  count = 0,
  isFiltered = false,
} = {}) {
  if (!total) return "مفيش كروت";
  if (!isFiltered) return `إجمالي الكروت: ${total}`;
  return `النتايج: ${count} من ${total} كارت`;
}

export function getUniqueCategories(cards) {
  const categories = new Set();
  for (const card of cards) {
    const cat = (card.category ?? "").trim();
    if (cat) categories.add(cat);
  }
  return [...categories].sort((a, b) => a.localeCompare(b, "ar"));
}

export function getPoolIndicesForCategory(cards, category) {
  if (!category || category === ALL_CATEGORIES) {
    return cards.map((_, idx) => idx);
  }
  const indices = [];
  for (let idx = 0; idx < cards.length; idx++) {
    if ((cards[idx].category ?? "").trim() === category) {
      indices.push(idx);
    }
  }
  return indices;
}

export function getPoolIndicesForFavorites(cards, favoriteIds) {
  const favoriteSet = new Set(favoriteIds);
  const indices = [];
  for (let idx = 0; idx < cards.length; idx++) {
    if (favoriteSet.has(cards[idx].id)) {
      indices.push(idx);
    }
  }
  return indices;
}

export function normalizeSearchText(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ")
    .trim();
}

export function getPoolIndicesForSearch(cards, query) {
  const normalized = normalizeSearchText(query);
  if (!normalized) return cards.map((_, idx) => idx);
  const indices = [];
  for (let idx = 0; idx < cards.length; idx++) {
    const card = cards[idx];
    const haystack = normalizeSearchText(
      `${card.text} ${card.source} ${card.category}`,
    );
    if (haystack.includes(normalized)) {
      indices.push(idx);
    }
  }
  return indices;
}

export function normalizeSeenIds(rawSeen, validIds) {
  if (!Array.isArray(rawSeen)) return [];
  const validSet = validIds instanceof Set ? validIds : new Set(validIds);
  const result = [];
  const added = new Set();
  for (const id of rawSeen) {
    if (Number.isInteger(id) && validSet.has(id) && !added.has(id)) {
      added.add(id);
      result.push(id);
    }
  }
  return result;
}

export function pickNextCard({
  cards,
  poolIndices,
  seenIds,
  random = Math.random,
}) {
  const pool = poolIndices.length ? poolIndices : cards.map((_, idx) => idx);
  const poolIdSet = new Set(pool.map((idx) => cards[idx].id));
  const seenSet = new Set(seenIds);
  let left = pool.filter((idx) => !seenSet.has(cards[idx].id));
  const restarted = left.length === 0;
  let nextSeenIds;

  if (restarted) {
    const lastId = seenIds[seenIds.length - 1];
    nextSeenIds = seenIds.filter((id) => !poolIdSet.has(id));
    left = pool.filter((idx) => cards[idx].id !== lastId);
    if (!left.length) left = pool;
  } else {
    nextSeenIds = [...seenIds];
  }

  const chosen = left[Math.floor(random() * left.length)];
  nextSeenIds.push(cards[chosen].id);
  return { index: chosen, nextSeenIds, restarted };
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
