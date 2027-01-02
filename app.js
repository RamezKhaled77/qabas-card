import {
  ALL_CATEGORIES,
  CARD_CREDIT_TEXT,
  FAVORITES_FILTER,
  buildCardAccessibleText,
  buildCategoryOptionLabel,
  buildCardUrlSearch,
  buildDailyUrlSearch,
  buildExportFilename,
  buildFilterResultText,
  buildShareText,
  buildSocialShareLinks,
  buildShareUrl,
  findCardIndexByIdParam,
  getDailyCardIndex,
  getDailyDateKey,
  getPoolIndicesForCategory,
  getPoolIndicesForFavorites,
  getPoolIndicesForSearch,
  getUniqueCategories,
  hasDailyParam,
  normalizeSeenIds,
  pickNextCard,
  resolveEffectiveTheme,
  resolveShortcutAction,
  resolveSwipeAction,
  toggleFavoriteId,
  wrapText,
} from "./lib/card-logic.mjs";

let cards = [];
const $ = (id) => document.getElementById(id);
const SIZES = {
  post: [1080, 1350],
  story: [1080, 1920],
  square: [1080, 1080],
  wide: [1920, 1080],
};
const PALETTE = {
  classic: {
    bg: "#f7f2e8",
    ink: "#1f2a26",
    soft: "#6b6a5e",
    accent: "#1e5b4b",
    top: "#dcd4c2",
    bottom: "#1e5b4b",
  },
  green: {
    bg: "#1e5b4b",
    ink: "#f7f2e8",
    soft: "#d9e2dc",
    accent: "#e3c68e",
    top: "#3c8b76",
    bottom: "#14382f",
  },
  frame: {
    bg: "#f7f2e8",
    ink: "#1f2a26",
    soft: "#6b6a5e",
    accent: "#1e5b4b",
  },
  calm: {
    bg: "#f7f2e8",
    ink: "#1f2a26",
    soft: "#6b6a5e",
    accent: "#1e5b4b",
    top: "#dcd4c2",
  },
};
const load = (k, d) => {
  try {
    return localStorage.getItem(k) || d;
  } catch (e) {
    return d;
  }
};
const keep = (k, v) => {
  try {
    localStorage.setItem(k, v);
  } catch (e) {}
};
let i = 0,
  downloads = null,
  ticket = 0,
  cardHistory = [],
  swappingCards = false,
  swapAnimationToken = 0,
  swipeHintDismissed = false,
  deferredInstallPrompt = null,
  dailyMode = false,
  dailyDateKey = "";
let look = load("qabas-look", "classic"),
  size = load("qabas-size", "post");
if (!PALETTE[look]) look = "classic";
if (!SIZES[size]) size = "post";
let face = load("qabas-face", "Amiri"),
  scale = Number(load("qabas-scale", "100")) || 100,
  weight = load("qabas-weight", "400"),
  selectedCategory = load("qabas-category", ALL_CATEGORIES),
  themePref = load("qabas-theme", ""),
  showCredit = load("qabas-credit", "1") !== "0";

function getEffectiveTheme() {
  const prefersDark = Boolean(
    window.matchMedia &&
      window.matchMedia("(prefers-color-scheme: dark)").matches,
  );
  return resolveEffectiveTheme(themePref, prefersDark);
}

function applyTheme() {
  const effective = getEffectiveTheme();
  if (themePref === "dark" || themePref === "light") {
    document.documentElement.setAttribute("data-theme", themePref);
  }
  const btn = $("theme");
  if (btn) {
    const isDark = effective === "dark";
    btn.setAttribute("aria-pressed", String(isDark));
    btn.textContent = isDark ? "وضع نهاري" : "وضع ليلي";
  }
}

applyTheme();
$("face").value = face;
if ($("face").selectedIndex < 0) $("face").value = face = "Amiri";
$("scale").value = scale;
$("bold").setAttribute("aria-pressed", weight === "700");
if ($("credit")) $("credit").setAttribute("aria-pressed", String(showCredit));
let rawSeen = [];
try {
  rawSeen = JSON.parse(load("qabas-seen", "[]"));
} catch (e) {}
let seen = Array.isArray(rawSeen) ? rawSeen : [];
let rawFavorites = [];
try {
  rawFavorites = JSON.parse(load("qabas-favorites", "[]"));
} catch (e) {}
let favorites = Array.isArray(rawFavorites) ? rawFavorites : [];
let searchQuery = "";
if (window.claude && window.claude.use)
  window.claude
    .use("downloads")
    .then((d) => (downloads = d))
    .catch(() => {});

function wrap(x, text, max) {
  return wrapText((t) => x.measureText(t).width, text, max);
}

function paint(c) {
  const [W, H] = SIZES[size],
    p = PALETTE[look],
    cv = $("card");
  cv.width = W;
  cv.height = H;
  const x = cv.getContext("2d"),
    m = Math.min(W, H),
    mid = W / 2;
  const dot = (cx, cy, r, col) => {
    x.fillStyle = col;
    x.beginPath();
    x.arc(cx, cy, r, 0, 7);
    x.fill();
  };
  x.fillStyle = p.bg;
  x.fillRect(0, 0, W, H);
  if (p.top) dot(30, 20, m * 0.24, p.top);
  if (p.bottom) dot(W, H + m * 0.05, m * 0.27, p.bottom);
  x.strokeStyle = "#b8975a";
  x.lineWidth = 3;
  if (look === "frame") {
    x.strokeRect(36, 36, W - 72, H - 72);
    x.strokeRect(54, 54, W - 108, H - 108);
  }
  if (look === "classic" || look === "green") {
    x.beginPath();
    x.arc(W - 320, 300, 220, -1.45, -0.45);
    x.stroke();
  }
  // الستوري محتاج مسافة أمان فوق وتحت عشان أزرار التطبيقات
  const head = size === "story" ? 310 : Math.max(150, H * 0.14);
  const foot = size === "story" ? H - 250 : H - 80;
  const srcY = foot - 110,
    areaTop = head + 70,
    areaH = srcY - 90 - areaTop;
  x.direction = "rtl";
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillStyle = p.accent;
  x.font = "700 48px Tajawal, Tahoma";
  x.fillText(c.category, mid, head);
  const maxW = size === "wide" ? W - 440 : W - 200;
  const font = (n) => weight + " " + n + "px '" + face + "', serif";
  const fits = (n) => {
    x.font = font(n);
    const l = wrap(x, c.text, maxW);
    return (
      l.length * n * 1.85 <= areaH &&
      l.every((v) => x.measureText(v).width <= maxW)
    );
  };
  let f = Math.round(72 * Math.max(scale / 100, 1));
  while (f > 24 && !fits(f)) f -= 2;
  if (scale < 100) f = Math.round((f * scale) / 100);
  x.font = font(f);
  const lines = wrap(x, c.text, maxW);
  const lh = f * 1.85,
    cy = areaTop + areaH / 2;
  x.fillStyle = p.ink;
  lines.forEach((l, n) =>
    x.fillText(l, mid, cy - ((lines.length - 1) * lh) / 2 + n * lh),
  );
  x.fillStyle = "#b8975a";
  x.fillRect(mid - 40, srcY - 55, 80, 4);
  x.fillStyle = p.soft;
  x.font = "36px Tajawal, Tahoma";
  x.fillText(c.source, mid, srcY, maxW);
  x.font = "56px Rakkas, serif";
  x.fillText("قبس", mid, foot);
  if (showCredit) {
    x.fillStyle = p.soft;
    x.font = "28px Tajawal, Tahoma";
    x.direction = "ltr";
    x.textAlign = "left";
    x.fillText(CARD_CREDIT_TEXT, 66, foot + 8);
    x.textAlign = "center";
    x.direction = "rtl";
  }
  cv.setAttribute("aria-label", buildCardAccessibleText(c));
}

function announceCard(card) {
  const live = $("cardLive");
  if (!live || !card) return;
  live.textContent = "الكارت الحالي — " + buildCardAccessibleText(card);
}

async function render() {
  if (!cards.length) return;
  const mine = ++ticket,
    c = cards[i];
  $("preview").hidden = true;
  paint(c);
  try {
    await Promise.all([
      document.fonts.load(weight + " 60px '" + face + "'", c.text),
      document.fonts.load("40px Tajawal", c.source + c.category),
      document.fonts.load("28px Tajawal", CARD_CREDIT_TEXT),
      document.fonts.load("56px Rakkas", "قبس"),
    ]);
  } catch (e) {}
  if (mine === ticket) paint(c);
}

function press(attr, value) {
  document
    .querySelectorAll("[data-" + attr + "]")
    .forEach((b) =>
      b.setAttribute("aria-pressed", b.dataset[attr] === value),
    );
}
document.querySelectorAll("[data-look]").forEach(
  (b) =>
    (b.onclick = () => {
      look = b.dataset.look;
      keep("qabas-look", look);
      press("look", look);
      render();
    }),
);
document.querySelectorAll("[data-size]").forEach(
  (b) =>
    (b.onclick = () => {
      size = b.dataset.size;
      keep("qabas-size", size);
      press("size", size);
      render();
    }),
);

function updateHistoryButtons() {
  const shouldDisable = cardHistory.length <= 1;
  for (const id of ["prev", "arrowPrev"]) {
    const btn = $(id);
    if (btn) btn.disabled = shouldDisable;
  }
}

function dismissSwipeHint() {
  if (swipeHintDismissed) return;
  swipeHintDismissed = true;
  const hint = $("swipeHint");
  if (hint) hint.classList.add("hidden");
}

function syncUrlSearch(search) {
  try {
    if (!window.history || !window.history.replaceState) return;
    const nextUrl = `${window.location.pathname}${search}${window.location.hash || ""}`;
    window.history.replaceState(null, "", nextUrl);
  } catch (e) {}
}

function syncUrlCardId(cardId) {
  syncUrlSearch(buildCardUrlSearch(window.location.search, cardId));
}

function updateDailyButton() {
  const btn = $("dailyCard");
  if (!btn) return;
  if (dailyMode) btn.setAttribute("aria-current", "true");
  else btn.removeAttribute("aria-current");
}

function updateFavoriteButton() {
  const btn = $("favorite");
  if (!btn || !cards.length) return;
  const isFavorite = favorites.includes(cards[i].id);
  btn.setAttribute("aria-pressed", String(isFavorite));
  btn.textContent = isFavorite ? "★ في المفضلة" : "☆ أضف للمفضلة";
}

function refreshFavoritesOption() {
  const select = $("category");
  if (!select) return;
  const option = select.querySelector(
    `option[value="${FAVORITES_FILTER}"]`,
  );
  if (option) {
    option.textContent = buildCategoryOptionLabel("المفضلة", favorites.length);
  }
}

function updateClearSearchButton() {
  const btn = $("clearSearch");
  const input = $("search");
  if (!btn || !input) return;
  btn.hidden = !input.value;
}

function updateFilterSummary() {
  const el = $("filterResult");
  if (!el) return;
  if (!cards.length) {
    el.textContent = "";
    el.classList.remove("is-empty", "is-filtered");
    return;
  }
  const isFiltered =
    Boolean(searchQuery.trim()) || selectedCategory !== ALL_CATEGORIES;
  const count = getCurrentPoolIndices().length;
  el.textContent = buildFilterResultText({
    total: cards.length,
    count,
    isFiltered,
  });
  el.classList.toggle("is-empty", count === 0);
  el.classList.toggle("is-filtered", isFiltered && count > 0);
}

function refreshFilterUI() {
  updateClearSearchButton();
  updateFilterSummary();
}

function updateProgress() {
  const el = $("progress");
  if (!el) return;
  if (!cards.length) {
    el.textContent = "";
    return;
  }
  const seenCount = Math.min(seen.length, cards.length);
  el.textContent = `ظهرت ${seenCount} من ${cards.length}`;
}

function animateCardSwap(direction, applyChange) {
  const cv = $("card");
  const reduceMotion =
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!cv || !cv.animate || reduceMotion) {
    applyChange();
    return;
  }
  swappingCards = true;
  const token = ++swapAnimationToken;
  const outX = direction === "prev" ? 28 : -28;
  const inX = -outX;
  const out = cv.animate(
    [
      { opacity: 1, transform: "translateX(0) scale(1)" },
      { opacity: 0, transform: `translateX(${outX}px) scale(0.96)` },
    ],
    { duration: 160, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "both" },
  );
  out.finished
    .then(() => {
      if (token !== swapAnimationToken) return;
      out.cancel();
      applyChange();
      if (token !== swapAnimationToken) return;
      const enter = cv.animate(
        [
          { opacity: 0, transform: `translateX(${inX}px) scale(0.96)` },
          { opacity: 1, transform: "translateX(0) scale(1)" },
        ],
        {
          duration: 240,
          easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
          fill: "both",
        },
      );
      enter.finished
        .catch(() => {})
        .then(() => {
          if (token === swapAnimationToken) enter.cancel();
        })
        .finally(() => {
          if (token === swapAnimationToken) swappingCards = false;
        });
    })
    .catch(() => {
      if (token === swapAnimationToken) {
        out.cancel();
        swappingCards = false;
        applyChange();
      }
    });
}

function showCard(
  index,
  { pushHistory = true, note = "", direction = null, asDaily = false } = {},
) {
  const applyChange = () => {
    i = index;
    dailyMode = asDaily;
    if (pushHistory && cardHistory[cardHistory.length - 1] !== i) {
      cardHistory.push(i);
    }
    updateHistoryButtons();
    updateFavoriteButton();
    updateProgress();
    updateDailyButton();
    if (dailyMode) {
      syncUrlSearch(buildDailyUrlSearch(window.location.search));
    } else {
      syncUrlCardId(cards[i].id);
    }
    updateShareLinks();
    $("note").classList.remove("error");
    $("note").setAttribute("role", "status");
    $("note").textContent = note;
    render();
    announceCard(cards[i]);
  };
  if (direction) {
    animateCardSwap(direction, applyChange);
  } else {
    applyChange();
  }
}

function showDailyCard({ animate = true, initial = false } = {}) {
  if (!cards.length || swappingCards) return;
  const dateKey = getDailyDateKey(new Date());
  const index = getDailyCardIndex(cards, dateKey);
  if (index < 0) return;
  dailyDateKey = dateKey;
  if (dailyMode && i === index) {
    setNote("كارت اليوم");
    return;
  }
  const cardId = cards[index].id;
  if (!seen.includes(cardId)) {
    seen.push(cardId);
    keep("qabas-seen", JSON.stringify(seen));
  }
  if (!initial) dismissSwipeHint();
  showCard(index, {
    asDaily: true,
    note: "كارت اليوم",
    direction: !initial && animate ? "next" : null,
  });
}

function populateCategories() {
  const select = $("category");
  if (!select) return;
  const categories = getUniqueCategories(cards);
  select.innerHTML = "";
  const allOption = document.createElement("option");
  allOption.value = ALL_CATEGORIES;
  allOption.textContent = buildCategoryOptionLabel(
    ALL_CATEGORIES,
    cards.length,
  );
  select.appendChild(allOption);
  const favoritesOption = document.createElement("option");
  favoritesOption.value = FAVORITES_FILTER;
  favoritesOption.textContent = buildCategoryOptionLabel(
    "المفضلة",
    favorites.length,
  );
  select.appendChild(favoritesOption);
  for (const cat of categories) {
    const opt = document.createElement("option");
    opt.value = cat;
    opt.textContent = buildCategoryOptionLabel(
      cat,
      getPoolIndicesForCategory(cards, cat).length,
    );
    select.appendChild(opt);
  }
  if (
    (selectedCategory === FAVORITES_FILTER && favorites.length === 0) ||
    (selectedCategory !== ALL_CATEGORIES &&
      selectedCategory !== FAVORITES_FILTER &&
      !categories.includes(selectedCategory))
  ) {
    selectedCategory = ALL_CATEGORIES;
    keep("qabas-category", selectedCategory);
  }
  select.value = selectedCategory;
  refreshFilterUI();
}

function getCurrentPoolIndices() {
  const basePool =
    selectedCategory === FAVORITES_FILTER
      ? getPoolIndicesForFavorites(cards, favorites)
      : getPoolIndicesForCategory(cards, selectedCategory);
  if (!searchQuery.trim()) return basePool;
  const searchSet = new Set(getPoolIndicesForSearch(cards, searchQuery));
  return basePool.filter((idx) => searchSet.has(idx));
}

function nextCard({ animate = true, dismissHint = true } = {}) {
  if (!cards.length || swappingCards) return;
  if (dismissHint) dismissSwipeHint();
  if (
    selectedCategory === FAVORITES_FILTER &&
    !getPoolIndicesForFavorites(cards, favorites).length
  ) {
    setNote("مفيش كروت في المفضلة لسه، اضغط ☆ أضف للمفضلة على أي كارت");
    return;
  }
  const hasSearch = searchQuery.trim().length > 0;
  let poolIndices = getCurrentPoolIndices();
  if (!poolIndices.length && hasSearch) {
    setNote(`مفيش نتايج للبحث «${searchQuery.trim()}»، جرّب كلمة تانية`, true);
    return;
  }
  if (!poolIndices.length) {
    selectedCategory = ALL_CATEGORIES;
    keep("qabas-category", selectedCategory);
    const select = $("category");
    if (select) select.value = selectedCategory;
    poolIndices = getCurrentPoolIndices();
  }
  const { index, nextSeenIds, restarted } = pickNextCard({
    cards,
    poolIndices,
    seenIds: seen,
  });
  seen = nextSeenIds;
  keep("qabas-seen", JSON.stringify(seen));
  const poolName =
    selectedCategory === FAVORITES_FILTER ? "المفضلة" : selectedCategory;
  const restartMessage = hasSearch
    ? "شفت كل نتايج البحث، وبدأنا لفة جديدة"
    : selectedCategory === ALL_CATEGORIES
      ? "شفت كل الكروت، وبدأنا لفة جديدة"
      : `شفت كل كروت «${poolName}»، وبدأنا لفة جديدة`;
  showCard(index, {
    note: restarted ? restartMessage : "",
    direction: animate ? "next" : null,
  });
}

function prevCard() {
  if (swappingCards || cardHistory.length <= 1) return;
  dismissSwipeHint();
  cardHistory.pop();
  const prevIndex = cardHistory[cardHistory.length - 1];
  showCard(prevIndex, {
    pushHistory: false,
    note: "",
    direction: "prev",
  });
}

$("next").onclick = () => nextCard();
$("prev").onclick = () => prevCard();
if ($("dailyCard")) $("dailyCard").onclick = () => showDailyCard();
if ($("arrowNext")) $("arrowNext").onclick = () => nextCard();
if ($("arrowPrev")) $("arrowPrev").onclick = () => prevCard();
$("category").onchange = () => {
  selectedCategory = $("category").value;
  keep("qabas-category", selectedCategory);
  refreshFilterUI();
  nextCard();
};
$("search").oninput = () => {
  searchQuery = $("search").value;
  refreshFilterUI();
};
$("search").onchange = () => {
  searchQuery = $("search").value;
  refreshFilterUI();
  nextCard();
};
$("search").onkeydown = (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    searchQuery = $("search").value;
    refreshFilterUI();
    nextCard();
  } else if (e.key === "Escape" && $("search").value) {
    e.preventDefault();
    $("search").value = "";
    searchQuery = "";
    refreshFilterUI();
  }
};
if ($("clearSearch")) {
  $("clearSearch").onmousedown = (e) => e.preventDefault();
  $("clearSearch").onclick = () => {
    const input = $("search");
    if (!input) return;
    input.value = "";
    searchQuery = "";
    refreshFilterUI();
    input.focus();
  };
}
$("face").onchange = () => {
  face = $("face").value;
  keep("qabas-face", face);
  render();
};
$("scale").oninput = () => {
  scale = Number($("scale").value);
  keep("qabas-scale", String(scale));
  render();
};
$("bold").onclick = () => {
  weight = weight === "700" ? "400" : "700";
  keep("qabas-weight", weight);
  $("bold").setAttribute("aria-pressed", weight === "700");
  render();
};
if ($("credit")) {
  $("credit").onclick = () => {
    showCredit = !showCredit;
    keep("qabas-credit", showCredit ? "1" : "0");
    $("credit").setAttribute("aria-pressed", String(showCredit));
    render();
  };
}
$("theme").onclick = () => {
  themePref = getEffectiveTheme() === "dark" ? "light" : "dark";
  keep("qabas-theme", themePref);
  applyTheme();
};
$("favorite").onclick = () => {
  if (!cards.length) return;
  const cardId = cards[i].id;
  favorites = toggleFavoriteId(favorites, cardId);
  keep("qabas-favorites", JSON.stringify(favorites));
  updateFavoriteButton();
  refreshFavoritesOption();
  refreshFilterUI();
  setNote(
    favorites.includes(cardId)
      ? "اتضاف الكارت للمفضلة"
      : "اتشال الكارت من المفضلة",
  );
};

function setNote(message, error = false) {
  const note = $("note");
  note.classList.toggle("error", error);
  note.setAttribute("role", error ? "alert" : "status");
  note.textContent = message;
}

function currentShareUrl() {
  if (dailyMode) {
    const url = new URL(window.location.href);
    url.search = buildDailyUrlSearch(url.search);
    return url.toString();
  }
  return buildShareUrl(window.location.href, cards[i].id);
}

const SHARE_PLATFORM_LABELS = {
  whatsapp: "واتساب",
  facebook: "فيسبوك",
  telegram: "تيليجرام",
};

function updateShareLinks() {
  if (!cards.length) return;
  const links = buildSocialShareLinks(cards[i], currentShareUrl());
  const targets = {
    shareWhatsapp: links.whatsapp,
    shareFacebook: links.facebook,
    shareTelegram: links.telegram,
  };
  for (const [id, href] of Object.entries(targets)) {
    const el = $(id);
    if (el) el.href = href;
  }
}

async function createCardBlob() {
  if (!cards.length) return null;
  return await new Promise((r) => $("card").toBlob(r, "image/png"));
}

function downloadCardBlob(blob, filename) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

function canShareCardFiles() {
  if (
    typeof File === "undefined" ||
    typeof navigator.share !== "function" ||
    typeof navigator.canShare !== "function"
  ) {
    return false;
  }
  try {
    return navigator.canShare({
      files: [new File(["x"], "qabas.png", { type: "image/png" })],
    });
  } catch (e) {
    return false;
  }
}

async function prepareShareFallback() {
  if (!cards.length) return;
  const card = cards[i];
  const blob = await createCardBlob();
  let downloaded = false;
  if (blob) {
    downloadCardBlob(blob, buildExportFilename(card.id, size));
    downloaded = true;
  }
  let copied = false;
  try {
    await navigator.clipboard.writeText(
      buildShareText(card, currentShareUrl()),
    );
    copied = true;
  } catch (e) {}
  if (downloaded && copied) {
    setNote("نزّلنا صورة الكارت ونسخنا النص — ارفقهم في الرسالة أو البوست");
  } else if (downloaded) {
    setNote("نزّلنا صورة الكارت — ارفقها في الرسالة أو البوست");
  } else if (copied) {
    setNote("نسخنا النص، لكن تعذّر تجهيز الصورة — جرّب «حفظ كصورة»");
  } else {
    setNote("تعذّر تجهيز صورة الكارت، جرّب «حفظ كصورة»", true);
  }
}

async function shareCardImage(platform = "") {
  if (!cards.length) return;
  const card = cards[i];
  const label = SHARE_PLATFORM_LABELS[platform] || "";
  const blob = await createCardBlob();
  if (!blob) {
    setNote("تعذّر إنشاء صورة الكارت، جرّب تاني", true);
    return;
  }
  const file = new File([blob], buildExportFilename(card.id, size), {
    type: "image/png",
  });
  if (
    typeof navigator.share !== "function" ||
    typeof navigator.canShare !== "function" ||
    !navigator.canShare({ files: [file] })
  ) {
    await prepareShareFallback();
    return;
  }
  try {
    setNote(
      label
        ? `جاري مشاركة صورة الكارت على ${label}`
        : "جاري مشاركة صورة الكارت",
    );
    await navigator.share({
      files: [file],
      title: "قبس",
      text: buildShareText(card, currentShareUrl()),
    });
    setNote("تم تجهيز صورة الكارت للمشاركة");
  } catch (e) {
    if (e.name === "AbortError") {
      setNote("");
      return;
    }
    await prepareShareFallback();
  }
}

function bindQuickShareLink(id, platform) {
  const link = $(id);
  if (!link) return;
  link.addEventListener("click", (e) => {
    if (!cards.length) {
      e.preventDefault();
      return;
    }
    if (canShareCardFiles()) {
      e.preventDefault();
      shareCardImage(platform);
      return;
    }
    // Fallback when native file sharing is unavailable: open the platform
    // without sharing the bare site link, and prepare the card image + text.
    if (platform === "facebook") {
      e.preventDefault();
      window.open("https://www.facebook.com/", "_blank", "noopener,noreferrer");
    }
    prepareShareFallback();
  });
}

bindQuickShareLink("shareWhatsapp", "whatsapp");
bindQuickShareLink("shareFacebook", "facebook");
bindQuickShareLink("shareTelegram", "telegram");

async function saveCardImage() {
  if (!cards.length) return;
  const cv = $("card");
  const blob = await createCardBlob();
  if (!blob) {
    setNote("تعذّر إنشاء صورة الكارت، جرّب تاني", true);
    return;
  }
  const filename = buildExportFilename(cards[i].id, size);
  if (downloads) {
    try {
      await downloads.save({
        filename,
        data: blob,
      });
      return;
    } catch (e) {}
  }
  if (!window.claude) {
    downloadCardBlob(blob, filename);
    setNote("لو الصورة مانزلتش، اضغط مطولاً على اللي تحت واحفظها");
    $("preview").src = cv.toDataURL("image/png");
    $("preview").hidden = false;
    return;
  }
  $("preview").src = cv.toDataURL("image/png");
  $("preview").hidden = false;
  setNote("اضغط مطولاً على الصورة اللي تحت واحفظها");
}

async function copyCardText() {
  if (!cards.length) return;
  const text = buildShareText(cards[i], currentShareUrl());
  try {
    await navigator.clipboard.writeText(text);
    setNote("اتنسخ النص والمصدر والرابط");
  } catch (e) {
    setNote("تعذّر نسخ النص هنا", true);
  }
}

async function copyCardLink() {
  if (!cards.length) return;
  try {
    await navigator.clipboard.writeText(currentShareUrl());
    setNote("اتنسخ رابط الكارت");
  } catch (e) {
    setNote("تعذّر نسخ الرابط هنا", true);
  }
}

$("save").onclick = saveCardImage;
$("copy").onclick = copyCardText;
$("copyLink").onclick = copyCardLink;

let swipeStart = null;

document.addEventListener(
  "touchstart",
  (e) => {
    if (e.touches.length !== 1) {
      swipeStart = null;
      return;
    }
    const t = e.touches[0];
    swipeStart = {
      x: t.clientX,
      y: t.clientY,
      target: e.target,
    };
  },
  { passive: true },
);

document.addEventListener(
  "touchend",
  (e) => {
    if (!swipeStart || !e.changedTouches.length) return;
    const start = swipeStart;
    swipeStart = null;
    const t = e.changedTouches[0];
    const target = start.target || {};
    const action = resolveSwipeAction({
      startX: start.x,
      startY: start.y,
      endX: t.clientX,
      endY: t.clientY,
      tagName: target.tagName || "",
      isContentEditable: Boolean(target.isContentEditable),
    });
    if (!action) return;
    if (action === "next") {
      nextCard();
    } else if (action === "prev") {
      prevCard();
    }
  },
  { passive: true },
);

document.addEventListener("touchcancel", () => {
  swipeStart = null;
});

document.addEventListener("keydown", (e) => {
  const action = resolveShortcutAction({
    key: e.key,
    code: e.code,
    metaKey: e.metaKey,
    ctrlKey: e.ctrlKey,
    altKey: e.altKey,
    tagName: e.target && e.target.tagName ? e.target.tagName : "",
    isContentEditable: Boolean(e.target && e.target.isContentEditable),
  });
  if (!action) return;
  if (action === "next") {
    e.preventDefault();
    nextCard();
  } else if (action === "prev") {
    e.preventDefault();
    prevCard();
  } else if (action === "save") {
    $("save").click();
  } else if (action === "copy") {
    copyCardText();
  } else if (action === "focusSearch") {
    const search = $("search");
    if (search) {
      e.preventDefault();
      search.focus();
      search.select();
    }
  }
});

function showLoadError(err) {
  console.error("Failed to load data/cards.json:", err);
  const note = $("note");
  note.classList.add("error");
  note.setAttribute("role", "alert");
  note.textContent =
    window.location.protocol === "file:"
      ? "تعذّر تحميل الكروت من data/cards.json. افتح الصفحة من خلال سيرفر محلي وجرّب تاني."
      : "تعذّر تحميل الكروت من data/cards.json. اتأكد إن الملف موجود وجرّب تحدّث الصفحة.";
}

let lastCardsRefreshCheck = Date.now();

async function refreshCards() {
  if (!cards.length) return;
  try {
    const res = await fetch("data/cards.json", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    if (!Array.isArray(data) || !data.length) return;
    if (JSON.stringify(data) === JSON.stringify(cards)) return;

    const currentId = cards[i] && cards[i].id;
    const historyIds = cardHistory
      .map((idx) => cards[idx] && cards[idx].id)
      .filter((id) => Number.isInteger(id));
    cards = data;
    const validIds = new Set(cards.map((c) => c.id));
    seen = normalizeSeenIds(seen, validIds);
    keep("qabas-seen", JSON.stringify(seen));
    favorites = normalizeSeenIds(favorites, validIds);
    keep("qabas-favorites", JSON.stringify(favorites));
    populateCategories();
    cardHistory = historyIds
      .map((id) => cards.findIndex((c) => c.id === id))
      .filter((idx) => idx >= 0);
    const currentIndex = currentId
      ? cards.findIndex((c) => c.id === currentId)
      : -1;
    if (dailyMode) {
      dailyMode = false;
      cardHistory = [];
      showDailyCard({ animate: false });
    } else if (currentIndex >= 0) {
      showCard(currentIndex, {
        pushHistory: false,
        note: "تم تحديث الكروت",
      });
    } else {
      cardHistory = [];
      nextCard({ animate: false, dismissHint: false });
    }
  } catch (e) {}
}

function maybeRefreshCards() {
  const now = Date.now();
  if (now - lastCardsRefreshCheck < 15000) return;
  lastCardsRefreshCheck = now;
  if (dailyMode && dailyDateKey !== getDailyDateKey(new Date())) {
    showDailyCard({ animate: false });
    return;
  }
  refreshCards();
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) maybeRefreshCards();
});
window.addEventListener("focus", maybeRefreshCards);
window.addEventListener("pageshow", maybeRefreshCards);

async function init() {
  press("look", look);
  press("size", size);
  try {
    const res = await fetch("data/cards.json");
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    if (!Array.isArray(data) || !data.length) {
      throw new Error("Invalid cards data");
    }
    cards = data;
    const validIds = new Set(cards.map((c) => c.id));
    seen = normalizeSeenIds(seen, validIds);
    favorites = normalizeSeenIds(favorites, validIds);
    keep("qabas-favorites", JSON.stringify(favorites));
    populateCategories();
    const linkedIndex = findCardIndexByIdParam(cards, window.location.search);
    if (linkedIndex >= 0) {
      const linkedId = cards[linkedIndex].id;
      if (!seen.includes(linkedId)) {
        seen.push(linkedId);
        keep("qabas-seen", JSON.stringify(seen));
      }
      showCard(linkedIndex);
    } else if (hasDailyParam(window.location.search)) {
      showDailyCard({ initial: true });
    } else {
      nextCard({ animate: false, dismissHint: false });
    }
  } catch (err) {
    showLoadError(err);
  }
}

function isStandaloneMode() {
  return Boolean(
    (window.matchMedia &&
      window.matchMedia("(display-mode: standalone)").matches) ||
      window.navigator.standalone === true,
  );
}

function hideInstallButton() {
  const btn = $("installApp");
  if (btn) btn.hidden = true;
}

function showInstallButton() {
  if (isStandaloneMode()) return;
  const btn = $("installApp");
  if (btn) btn.hidden = false;
}

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
  showInstallButton();
});

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  hideInstallButton();
  setNote("تم تثبيت قبس على جهازك");
});

async function installApp() {
  if (!deferredInstallPrompt) return;
  const promptEvent = deferredInstallPrompt;
  deferredInstallPrompt = null;
  hideInstallButton();
  try {
    await promptEvent.prompt();
    await promptEvent.userChoice;
  } catch (e) {}
}

$("installApp").onclick = installApp;

function updateOnlineStatus() {
  const badge = $("offlineStatus");
  if (!badge) return;
  badge.hidden = navigator.onLine !== false;
}

window.addEventListener("online", updateOnlineStatus);
window.addEventListener("offline", updateOnlineStatus);
updateOnlineStatus();

function registerServiceWorker() {
  const isSecureContext =
    window.location.protocol === "https:" ||
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1";
  if (!isSecureContext || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}

init();
registerServiceWorker();
