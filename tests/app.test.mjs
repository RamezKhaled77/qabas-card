import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, it } from "node:test";

import {
  ALL_CATEGORIES,
  CARD_CREDIT_TEXT,
  FAVORITES_FILTER,
  buildCardAccessibleText,
  buildCardUrlSearch,
  buildCategoryOptionLabel,
  buildDailyUrlSearch,
  buildExportFilename,
  buildFilterResultText,
  buildShareText,
  buildShareUrl,
  buildSocialShareLinks,
  findCardIndexByIdParam,
  getDailyCardIndex,
  getDailyDateKey,
  getPoolIndicesForCategory,
  getPoolIndicesForFavorites,
  getPoolIndicesForSearch,
  getUniqueCategories,
  hasDailyParam,
  normalizeSearchText,
  normalizeSeenIds,
  pickNextCard,
  resolveEffectiveTheme,
  resolveShortcutAction,
  resolveSwipeAction,
  toggleFavoriteId,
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
    assert.equal(buildCardUrlSearch("?daily=1&foo=bar", 42), "?foo=bar&id=42");
  });

  it("builds an absolute share URL preserving path, query, and hash", () => {
    assert.equal(
      buildShareUrl("https://example.com/qabas-card/?foo=bar#top", 42),
      "https://example.com/qabas-card/?foo=bar&id=42#top",
    );
    assert.equal(
      buildShareUrl("https://example.com/qabas-card/", 204),
      "https://example.com/qabas-card/?id=204",
    );
  });

  it("builds share/copy text with source and link", () => {
    const card = { id: 1, category: "صبر", text: "نص", source: "مصدر" };
    assert.equal(
      buildShareText(card, "https://example.com/?id=1"),
      "نص\nمصدر\nhttps://example.com/?id=1",
    );
  });
});

describe("daily card helpers", () => {
  const sample = Array.from({ length: 5 }, (_, idx) => ({
    id: idx + 1,
    category: "صبر",
    text: `نص ${idx + 1}`,
    source: "مصدر",
  }));

  it("detects the stable ?daily=1 flag", () => {
    assert.equal(hasDailyParam("?daily=1"), true);
    assert.equal(hasDailyParam("?foo=bar&daily=true"), true);
    assert.equal(hasDailyParam("?daily=0"), false);
    assert.equal(hasDailyParam("?daily=false"), false);
    assert.equal(hasDailyParam(""), false);
  });

  it("builds and preserves the stable daily URL search", () => {
    assert.equal(buildDailyUrlSearch(""), "?daily=1");
    assert.equal(
      buildDailyUrlSearch("?foo=bar&id=7"),
      "?foo=bar&daily=1",
    );
    assert.equal(buildDailyUrlSearch("?daily=1&foo=bar"), "?daily=1&foo=bar");
  });

  it("uses Cairo calendar dates across the UTC midnight boundary", () => {
    assert.equal(
      getDailyDateKey(new Date("2026-03-14T21:59:00Z")),
      "2026-03-14",
    );
    assert.equal(
      getDailyDateKey(new Date("2026-03-14T22:00:00Z")),
      "2026-03-15",
    );
  });

  it("maps each date deterministically and wraps across the card list", () => {
    const key = "2026-03-15";
    const index = getDailyCardIndex(sample, key);
    assert.equal(getDailyCardIndex(sample, key), index);
    assert.ok(index >= 0 && index < sample.length);
    assert.equal(
      getDailyCardIndex(sample, "2026-03-16"),
      (index + 1) % sample.length,
    );
    assert.equal(
      getDailyCardIndex(sample, "2026-03-14"),
      (index + sample.length - 1) % sample.length,
    );
    assert.equal(getDailyCardIndex(sample, "not-a-date"), 0);
    assert.equal(getDailyCardIndex([], key), -1);
  });
});

describe("card credit", () => {
  it("uses the official Facebook page address", () => {
    assert.equal(CARD_CREDIT_TEXT, "facebook.com/qabas90");
  });
});

describe("social share links", () => {
  const card = {
    id: 7,
    category: "صبر",
    text: "نص الكارت",
    source: "مصدر الكارت",
  };
  const url = "https://example.com/qabas-card/?id=7";

  it("builds encoded WhatsApp, Facebook, and Telegram share URLs", () => {
    const links = buildSocialShareLinks(card, url);
    assert.equal(
      links.whatsapp,
      `https://wa.me/?text=${encodeURIComponent(`${card.text}\n${card.source}\n${url}`)}`,
    );
    assert.equal(
      links.facebook,
      `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
    );
    assert.equal(
      links.telegram,
      `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(`${card.text}\n${card.source}`)}`,
    );
  });

  it("preserves the card URL and quote when parsed back", () => {
    const links = buildSocialShareLinks(card, url);
    const telegram = new URL(links.telegram);
    assert.equal(telegram.searchParams.get("url"), url);
    assert.equal(telegram.searchParams.get("text"), `${card.text}\n${card.source}`);
    const facebook = new URL(links.facebook);
    assert.equal(facebook.searchParams.get("u"), url);
    const whatsapp = new URL(links.whatsapp);
    assert.equal(
      whatsapp.searchParams.get("text"),
      `${card.text}\n${card.source}\n${url}`,
    );
  });
});

describe("accessible card text", () => {
  it("includes category, card text, and source with clear labels", () => {
    assert.equal(
      buildCardAccessibleText({
        category: "دعاء",
        text: "اللهم اغفر لي",
        source: "صحيح مسلم",
      }),
      "دعاء: اللهم اغفر لي. المصدر: صحيح مسلم",
    );
  });

  it("omits the category prefix when the category is empty or missing", () => {
    assert.equal(
      buildCardAccessibleText({ text: "نص", source: "مصدر" }),
      "نص. المصدر: مصدر",
    );
    assert.equal(
      buildCardAccessibleText({ category: "  ", text: " نص ", source: " مصدر " }),
      "نص. المصدر: مصدر",
    );
  });
});

describe("category and card-cycling helpers", () => {
  const sample = [
    { id: 1, category: "صبر", text: "أ", source: "م" },
    { id: 2, category: "دعاء", text: "ب", source: "م" },
    { id: 3, category: "صبر", text: "ج", source: "م" },
    { id: 4, category: "", text: "د", source: "م" },
  ];

  it("extracts unique non-empty sorted categories", () => {
    const cats = getUniqueCategories(sample);
    assert.equal(cats.length, 2);
    assert.ok(cats.includes("صبر"));
    assert.ok(cats.includes("دعاء"));
  });

  it("filters indices by category and returns all for ALL_CATEGORIES", () => {
    assert.deepEqual(getPoolIndicesForCategory(sample, ALL_CATEGORIES), [0, 1, 2, 3]);
    assert.deepEqual(getPoolIndicesForCategory(sample, "صبر"), [0, 2]);
    assert.deepEqual(getPoolIndicesForCategory(sample, "غير موجود"), []);
  });

  it("normalizes seen ids by dropping legacy strings, duplicates, and unknown ids", () => {
    const valid = new Set([1, 2, 3, 4]);
    assert.deepEqual(
      normalizeSeenIds(["old text", 1, 999, 1, 3, 2.5, null], valid),
      [1, 3],
    );
    assert.deepEqual(normalizeSeenIds("not-array", valid), []);
  });

  it("cycles through a category without duplicates and restarts only that category", () => {
    const pool = getPoolIndicesForCategory(sample, "صبر"); // ids 1, 3
    let step = pickNextCard({
      cards: sample,
      poolIndices: pool,
      seenIds: [2], // unrelated card seen in another category
      random: () => 0,
    });
    assert.equal(sample[step.index].id, 1);
    assert.equal(step.restarted, false);
    assert.deepEqual(step.nextSeenIds, [2, 1]);

    step = pickNextCard({
      cards: sample,
      poolIndices: pool,
      seenIds: step.nextSeenIds,
      random: () => 0,
    });
    assert.equal(sample[step.index].id, 3);
    assert.equal(step.restarted, false);
    assert.deepEqual(step.nextSeenIds, [2, 1, 3]);

    // Exhausted "صبر" -> restarts only "صبر", keeps id 2 in seenIds, avoids repeating lastId (3)
    step = pickNextCard({
      cards: sample,
      poolIndices: pool,
      seenIds: step.nextSeenIds,
      random: () => 0,
    });
    assert.equal(step.restarted, true);
    assert.equal(sample[step.index].id, 1);
    assert.deepEqual(step.nextSeenIds, [2, 1]);
  });

  it("handles single-card category restart without throwing", () => {
    const pool = getPoolIndicesForCategory(sample, "دعاء"); // only id 2
    const step = pickNextCard({
      cards: sample,
      poolIndices: pool,
      seenIds: [2],
      random: () => 0,
    });
    assert.equal(step.restarted, true);
    assert.equal(sample[step.index].id, 2);
    assert.deepEqual(step.nextSeenIds, [2]);
  });

  it("builds pool indices for favorites in card order", () => {
    assert.deepEqual(getPoolIndicesForFavorites(sample, [3, 1]), [0, 2]);
    assert.deepEqual(getPoolIndicesForFavorites(sample, [999]), []);
    assert.deepEqual(getPoolIndicesForFavorites(sample, []), []);
    assert.equal(typeof FAVORITES_FILTER, "string");
  });

  it("toggles favorite ids without duplicates", () => {
    assert.deepEqual(toggleFavoriteId([], 2), [2]);
    assert.deepEqual(toggleFavoriteId([2, 4], 3), [2, 4, 3]);
    assert.deepEqual(toggleFavoriteId([2, 4, 3], 4), [2, 3]);
  });

  it("searches cards across text, source, and category ignoring Arabic diacritics", () => {
    const searchSample = [
      { id: 1, category: "صبر", text: "الَّذِينَ آمَنُوا", source: "سورة البقرة" },
      { id: 2, category: "دعاء", text: "رَبِّ اغْفِرْ لِي", source: "حديث" },
      { id: 3, category: "رزق", text: "وَمَن يَتَّقِ اللَّهَ", source: "سورة الطلاق" },
    ];
    assert.equal(normalizeSearchText(" الَّذِينَ  آمَنُوا "), "الذين امنوا");
    assert.deepEqual(getPoolIndicesForSearch(searchSample, "الذين امنوا"), [0]);
    assert.deepEqual(getPoolIndicesForSearch(searchSample, "البقرة"), [0]);
    assert.deepEqual(getPoolIndicesForSearch(searchSample, "دعاء"), [1]);
    assert.deepEqual(getPoolIndicesForSearch(searchSample, "الطلاق"), [2]);
    assert.deepEqual(getPoolIndicesForSearch(searchSample, "غير موجود"), []);
    assert.deepEqual(getPoolIndicesForSearch(searchSample, "   "), [0, 1, 2]);
  });
});

describe("search and filter UX helpers", () => {
  it("labels category options with their card counts", () => {
    assert.equal(buildCategoryOptionLabel("الكل", 247), "الكل (247)");
    assert.equal(buildCategoryOptionLabel("المفضلة", 3), "المفضلة (3)");
    assert.equal(buildCategoryOptionLabel("رزق", 0), "رزق (0)");
  });

  it("summarizes total and filtered result counts", () => {
    assert.equal(
      buildFilterResultText({ total: 247, count: 247, isFiltered: false }),
      "إجمالي الكروت: 247",
    );
    assert.equal(
      buildFilterResultText({ total: 247, count: 12, isFiltered: true }),
      "النتايج: 12 من 247 كارت",
    );
    assert.equal(
      buildFilterResultText({ total: 247, count: 0, isFiltered: true }),
      "النتايج: 0 من 247 كارت",
    );
    assert.equal(
      buildFilterResultText({ total: 0, count: 0, isFiltered: false }),
      "مفيش كروت",
    );
  });
});

describe("theme and shortcut helpers", () => {
  it("resolves explicit theme preference over system setting", () => {
    assert.equal(resolveEffectiveTheme("dark", false), "dark");
    assert.equal(resolveEffectiveTheme("light", true), "light");
    assert.equal(resolveEffectiveTheme("", true), "dark");
    assert.equal(resolveEffectiveTheme("", false), "light");
  });

  it("maps keyboard shortcuts and ignores form controls or modifiers", () => {
    assert.equal(resolveShortcutAction({ code: "Space", key: " " }), "next");
    assert.equal(resolveShortcutAction({ key: "ArrowLeft" }), "next");
    assert.equal(resolveShortcutAction({ key: "ArrowRight" }), "prev");
    assert.equal(resolveShortcutAction({ key: "s" }), "save");
    assert.equal(resolveShortcutAction({ key: "C" }), "copy");
    assert.equal(resolveShortcutAction({ key: "/", code: "Slash" }), "focusSearch");
    assert.equal(resolveShortcutAction({ key: "ظ", code: "Slash" }), "focusSearch");
    assert.equal(resolveShortcutAction({ key: "c", ctrlKey: true }), null);
    assert.equal(resolveShortcutAction({ key: "s", metaKey: true }), null);
    assert.equal(resolveShortcutAction({ key: " ", code: "Space", tagName: "SELECT" }), null);
    assert.equal(resolveShortcutAction({ key: "s", tagName: "input" }), null);
    assert.equal(resolveShortcutAction({ key: "/", code: "Slash", tagName: "input" }), null);
    assert.equal(resolveShortcutAction({ key: "c", isContentEditable: true }), null);
  });

  it("maps horizontal swipes to next/prev and ignores other gestures", () => {
    const swipe = (overrides = {}) =>
      resolveSwipeAction({
        startX: 200,
        startY: 200,
        endX: 100,
        endY: 210,
        ...overrides,
      });
    assert.equal(swipe(), "next");
    assert.equal(swipe({ endX: 300 }), "prev");
    assert.equal(swipe({ endX: 170 }), null);
    assert.equal(swipe({ endX: 100, endY: 400 }), null);
    assert.equal(swipe({ tagName: "BUTTON" }), null);
    assert.equal(swipe({ tagName: "input" }), null);
    assert.equal(swipe({ isContentEditable: true }), null);
  });
});

describe("index.html structure", () => {
  it("keeps all interactive element ids and option attributes intact", async () => {
    const html = await readFile("index.html", "utf8");
    const ids = [
      "theme",
      "installApp",
      "offlineStatus",
      "progress",
      "card",
      "note",
      "next",
      "prev",
      "dailyCard",
      "arrowNext",
      "arrowPrev",
      "swipeHint",
      "cardLive",
      "category",
      "search",
      "clearSearch",
      "filterResult",
      "favorite",
      "face",
      "scale",
      "bold",
      "credit",
      "save",
      "copy",
      "copyLink",
      "shareWhatsapp",
      "shareFacebook",
      "shareTelegram",
      "preview",
    ];
    for (const id of ids) {
      assert.ok(html.includes(`id="${id}"`), `Missing id="${id}"`);
    }
    for (const size of ["post", "story", "square", "wide"]) {
      assert.ok(html.includes(`data-size="${size}"`));
    }
    for (const look of ["classic", "green", "frame", "calm"]) {
      assert.ok(html.includes(`data-look="${look}"`));
    }
  });

  it("keeps only unique save and copy actions in the actions grid", async () => {
    const html = await readFile("index.html", "utf8");
    const grid = html.match(/<div class="actions-grid">([\s\S]*?)<\/div>/);
    assert.ok(grid, "Missing actions grid");
    const ids = [...grid[1].matchAll(/<button\b[^>]*id="([^"]+)"/g)].map(
      (match) => match[1],
    );
    assert.deepEqual(ids, ["save", "copy", "copyLink"]);
    for (const removed of ["share", "copyImage", "shareImage"]) {
      assert.equal(
        html.includes(`id="${removed}"`),
        false,
        `Duplicate action ${removed} should be removed`,
      );
    }
  });

  it("includes decorative icons for all action buttons", async () => {
    const html = await readFile("index.html", "utf8");
    const actions = ["save", "copy", "copyLink"];
    for (const id of actions) {
      const match = html.match(
        new RegExp(`<button\\b[^>]*id="${id}"[\\s\\S]*?<\\/button>`),
      );
      assert.ok(match, `Missing action button ${id}`);
      assert.ok(match[0].includes("<svg"), `Missing icon for ${id}`);
      assert.ok(match[0].includes('aria-hidden="true"'));
      assert.ok(match[0].includes("<span>"), `Missing label span for ${id}`);
    }
  });

  it("includes search clear control, result summary, and slash hint", async () => {
    const html = await readFile("index.html", "utf8");
    const clear = html.match(/<button\b[^>]*id="clearSearch"[\s\S]*?<\/button>/);
    assert.ok(clear, "Missing clearSearch button");
    assert.ok(clear[0].includes('type="button"'));
    assert.ok(clear[0].includes('aria-label="مسح البحث"'));
    assert.ok(clear[0].includes("hidden"));
    assert.ok(html.includes('id="filterResult"'));
    assert.ok(html.includes('role="status"'));
    assert.ok(html.includes('aria-describedby="filterResult"'));
    assert.ok(html.includes('class="kbd-hint"'));
    assert.ok(html.includes("title=\"اضغط / للتركيز على البحث\""));
  });

  it("includes safe quick-share links for WhatsApp, Facebook, and Telegram", async () => {
    const html = await readFile("index.html", "utf8");
    const platforms = {
      shareWhatsapp: "whatsapp",
      shareFacebook: "facebook",
      shareTelegram: "telegram",
    };
    for (const [id, platform] of Object.entries(platforms)) {
      const match = html.match(new RegExp(`<a\\b[^>]*id="${id}"[\\s\\S]*?<\\/a>`));
      assert.ok(match, `Missing quick share link ${id}`);
      assert.ok(match[0].includes('target="_blank"'));
      assert.ok(match[0].includes('rel="noopener noreferrer"'));
      assert.ok(match[0].includes(`data-share-platform="${platform}"`));
    }
    assert.ok(html.includes("أو شارك صورة الكارت على"));
  });

  it("has a polite live region for announcing the current card", async () => {
    const html = await readFile("index.html", "utf8");
    const live = html.match(/<[^>]*id="cardLive"[^>]*>/);
    assert.ok(live, "Missing cardLive live region");
    assert.ok(live[0].includes('aria-live="polite"'));
    assert.ok(live[0].includes('aria-atomic="true"'));
    assert.ok(live[0].includes('class="sr-only"'));
    assert.ok(html.includes('id="note" role="status"'));
  });

  it("links to the official Facebook page in a new tab safely", async () => {
    const html = await readFile("index.html", "utf8");
    const match = html.match(/<a\b[^>]*class="facebook-card"[\s\S]*?<\/a>/);
    assert.ok(match, "Missing Facebook page link");
    const link = match[0];
    assert.ok(link.includes('href="https://www.facebook.com/qabas90"'));
    assert.ok(link.includes('target="_blank"'));
    assert.ok(link.includes('rel="noopener noreferrer"'));
    assert.ok(link.includes('aria-label="تابعنا على فيسبوك'));
    assert.ok(link.includes("تابعنا على فيسبوك"));
  });

  it("keeps versioned shell asset URLs in sync with the service worker precache", async () => {
    const html = await readFile("index.html", "utf8");
    const sw = await readFile("sw.js", "utf8");
    const css = html.match(/href="(styles\.css\?v=[^"]+)"/);
    const js = html.match(/src="(app\.js\?v=[^"]+)"/);
    assert.ok(css, "styles.css must be referenced with a cache-busting version");
    assert.ok(js, "app.js must be referenced with a cache-busting version");
    assert.ok(sw.includes(`"./${css[1]}"`), `SW missing ./${css[1]}`);
    assert.ok(sw.includes(`"./${js[1]}"`), `SW missing ./${js[1]}`);
  });
});

describe("PWA manifest and icons", () => {
  it("declares install icons, serves them locally, and precaches them", async () => {
    const manifest = JSON.parse(await readFile("manifest.webmanifest", "utf8"));
    assert.equal(manifest.start_url, "./");
    assert.equal(manifest.scope, "./");
    assert.equal(manifest.display, "standalone");
    assert.ok(Array.isArray(manifest.icons));

    const sw = await readFile("sw.js", "utf8");
    const html = await readFile("index.html", "utf8");
    const sizes = new Set();
    let hasMaskable = false;
    for (const icon of manifest.icons) {
      assert.ok(icon.src && icon.type === "image/png");
      await access(icon.src);
      const relative = `./${icon.src}`;
      assert.ok(sw.includes(relative), `Service worker missing ${relative}`);
      sizes.add(icon.sizes);
      if (icon.purpose === "maskable") hasMaskable = true;
    }
    assert.ok(sizes.has("192x192"));
    assert.ok(sizes.has("512x512"));
    assert.ok(hasMaskable, "Manifest must include a maskable icon");
    assert.ok(html.includes('rel="apple-touch-icon" href="assets/icons/icon-180.png"'));
    assert.ok(html.includes('rel="icon" type="image/png" href="assets/icons/icon-192.png"'));
  });
});

describe("offline font assets", () => {
  it("self-hosts all fonts and precaches them in the service worker", async () => {
    const html = await readFile("index.html", "utf8");
    assert.equal(html.includes("fonts.googleapis.com"), false);
    assert.ok(html.includes('href="assets/fonts/fonts.css"'));

    const fontsCss = await readFile("assets/fonts/fonts.css", "utf8");
    const urls = [...fontsCss.matchAll(/url\('([^']+)'\)/g)].map((m) => m[1]);
    assert.ok(urls.length > 0);

    const sw = await readFile("sw.js", "utf8");
    for (const url of urls) {
      await access(resolve("assets/fonts", url));
      const relative = `./assets/fonts/${url.replace(/^\.\//, "")}`;
      assert.ok(sw.includes(relative), `Service worker missing ${relative}`);
    }
    assert.ok(sw.includes("./assets/fonts/fonts.css"));
  });
});

describe("data/cards.json integrity", () => {
  it("contains sorted unique positive integer ids and non-empty text/source", async () => {
    const cards = JSON.parse(await readFile("data/cards.json", "utf8"));
    assert.ok(Array.isArray(cards) && cards.length > 0);
    const seen = new Set();
    let prevId = 0;
    for (const card of cards) {
      assert.deepEqual(Object.keys(card), ["id", "category", "text", "source"]);
      assert.ok(Number.isSafeInteger(card.id) && card.id >= 1);
      assert.equal(seen.has(card.id), false, `Duplicate id ${card.id}`);
      assert.ok(card.id > prevId, `Cards not sorted at id ${card.id}`);
      seen.add(card.id);
      prevId = card.id;
      assert.ok(typeof card.text === "string" && card.text.trim().length > 0);
      assert.ok(typeof card.source === "string" && card.source.trim().length > 0);
      assert.equal(typeof card.category, "string");
    }
  });
});
