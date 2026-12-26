import { initMafiaModule, mafiaState, renderMafiaHub, renderMafiaRoom, renderMafiaRules, renderMafiaCards } from "./mafia.js?v=31";
import { isSoundEnabled, setSoundEnabled, playCardFlip, playCardToDeck, playGameStart, playVictory, playDefeat } from "./sfx.js?v=31";

const FIREBASE_DB_URL = "https://clash-royale-spy-default-rtdb.firebaseio.com";
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const appEl = document.getElementById("app");
const overlayRoot = document.getElementById("overlay-root");

const CATEGORIES = {
  classic_spy: {
    id: "classic_spy",
    title: "Обычный Шпион",
    icon: "icon-512.png",
    deckTitle: "Список локаций",
    deckShort: "Локации",
    itemWord: "локаций",
    searchPlaceholder: "Поиск локации...",
    hasElixir: false,
    isSquare: true,
    isClassicSpy: true,
    folder: "",
    sortModes: [],
  },
  clash_royale: {
    id: "clash_royale",
    title: "Clash Royale",
    icon: "assets/cat_clash.png",
    deckTitle: "Колода Clash Royale",
    deckShort: "Колода",
    itemWord: "карт",
    searchPlaceholder: "Поиск карты...",
    hasElixir: true,
    isSquare: false,
    folder: "cards",
    sortModes: [
      { id: "name", label: "Название" },
      { id: "elixir", label: "Эликсир" },
      { id: "rarity", label: "Редкость" },
      { id: "type", label: "По типу" },
    ],
  },
  brawl_stars: {
    id: "brawl_stars",
    title: "Brawl Stars",
    icon: "assets/cat_brawl.png",
    deckTitle: "Список персонажей",
    deckShort: "Персонажи",
    itemWord: "бойцов",
    searchPlaceholder: "Поиск персонажа...",
    hasElixir: false,
    isSquare: true,
    folder: "brawlers",
    sortModes: [
      { id: "name", label: "Название" },
      { id: "type", label: "По типу" },
      { id: "rarity", label: "Редкость" },
    ],
  },
  hearthstone: {
    id: "hearthstone",
    title: "Hearthstone",
    icon: "assets/cat_hearthstone.png",
    deckTitle: "Галерея Hearthstone",
    deckShort: "Карты",
    itemWord: "карт",
    searchPlaceholder: "Поиск карты...",
    hasElixir: false,
    isSquare: false,
    isHearthstone: true,
    folder: "hs_cards",
    sortModes: [],
  },
};

function loadVibrationPref() {
  const saved = localStorage.getItem("spy_vibration_enabled");
  return saved === null ? true : saved === "true";
}

function vibratePattern(pattern) {
  if (!state.vibrationEnabled) return;
  try {
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch {}
}

function vibrateRoundStart() {
  vibratePattern([60, 65, 100]);
}

function vibrateRoundEnd() {
  vibratePattern([95, 55, 140]);
}

function playSpyFinishSfx(room) {
  if (!room) return;
  const meIsSpy = (room.spyIds || []).includes(state.myPlayerId);
  if (room.winner === "spies") {
    if (meIsSpy) playVictory();
    else playDefeat();
  } else if (room.winner === "civilians") {
    if (!meIsSpy) playVictory();
    else playDefeat();
  } else {
    playGameStart();
  }
}

function loadHsPools() {
  try {
    const raw = JSON.parse(localStorage.getItem("spy_hs_pools") || "null");
    if (raw && typeof raw === "object") {
      return {
        standard: Boolean(raw.standard),
        bg: Boolean(raw.bg),
        heroes: Boolean(raw.heroes),
      };
    }
  } catch {}
  return { standard: false, bg: false, heroes: false };
}

function saveHsPools() {
  localStorage.setItem("spy_hs_pools", JSON.stringify(state.hsPools));
}

function hasAnyHsPool() {
  return Boolean(state.hsPools.standard || state.hsPools.bg || state.hsPools.heroes);
}

function currentHsPoolIds() {
  const out = [];
  if (state.hsPools.standard) out.push("standard");
  if (state.hsPools.bg) out.push("bg");
  if (state.hsPools.heroes) out.push("heroes");
  return out;
}

function formatHsPoolsShort(poolIds) {
  if (!Array.isArray(poolIds) || !poolIds.length) return "";
  const map = { standard: "1v1", bg: "ПС", heroes: "Герои" };
  return poolIds.map((id) => map[id] || id).join(", ");
}

const state = {
  cardsByCat: {
    classic_spy: [],
    clash_royale: [],
    brawl_stars: [],
    hearthstone: [],
    hs_bg: [],
    hs_heroes: [],
  },
  category: "classic_spy",
  classicGroup: null,
  hsPools: loadHsPools(),
  hsPoolTab: "standard", // standard | bg | heroes
  hsFilter: { types: new Set(), rarities: new Set(), sets: new Set(), classes: new Set() },
  bgFilter: {
    types: new Set(),
    races: new Set(),
    tiers: new Set(),
    atkMin: "",
    atkMax: "",
    hpMin: "",
    hpMax: "",
    tavernOnly: false,
    tavernCoins: new Set(),
  },
  heroArmorFilter: new Set(),
  vibrationEnabled: loadVibrationPref(),
  route: "start", // start | categories | settings | home | pass_count | pass_names | pass_reveal | pass_play | pass_result | online_hub | online_room | deck | rules
  // Pass & Play
  playerCount: 4,
  spyCount: 1,
  timerSeconds: 0,
  customMinText: "",
  customSecText: "",
  nameInputs: ["", "", "", ""],
  passRound: null,
  cardFlipped: false,
  remainingSec: 0,
  timerPaused: false,
  timerInterval: null,
  // Online Firebase
  onlineName: localStorage.getItem("spy_online_name") || "",
  showJoinBox: false,
  joinCode: "",
  myPlayerId: "",
  onlineRoom: null,
  onlineError: "",
  onlineLoading: false,
  onlinePollTimer: null,
  onlineTimerTick: null,
  onlineCardFlipped: false,
  copiedCode: false,
  // Deck
  deckSearch: "",
  deckSort: "name", // name | elixir | rarity | type
  deckOverlayOpen: false,
};

function currentCat() {
  return CATEGORIES[state.category] || CATEGORIES.clash_royale;
}

function activeCards() {
  return state.cardsByCat[state.category] || [];
}

function activeHsTotalCount() {
  return (
    (state.cardsByCat.hearthstone?.length || 0) +
    (state.cardsByCat.hs_bg?.length || 0) +
    (state.cardsByCat.hs_heroes?.length || 0)
  );
}

function activeHsDeckCards(tab = state.hsPoolTab) {
  if (tab === "bg") return state.cardsByCat.hs_bg || [];
  if (tab === "heroes") return state.cardsByCat.hs_heroes || [];
  return state.cardsByCat.hearthstone || [];
}

function activeGameCards() {
  if (state.category !== "hearthstone") return activeCards();
  const out = [];
  if (state.hsPools.standard) out.push(...(state.cardsByCat.hearthstone || []));
  if (state.hsPools.bg) out.push(...(state.cardsByCat.hs_bg || []));
  if (state.hsPools.heroes) out.push(...(state.cardsByCat.hs_heroes || []));
  return out;
}

function resetHsFilter(f = state.hsFilter) {
  f.types.clear();
  f.rarities.clear();
  f.sets.clear();
  f.classes.clear();
}

function resetBgFilter(f = state.bgFilter) {
  f.types.clear();
  f.races.clear();
  f.tiers.clear();
  f.atkMin = "";
  f.atkMax = "";
  f.hpMin = "";
  f.hpMax = "";
  f.tavernOnly = false;
  f.tavernCoins.clear();
}

function isBgFilterEmpty(f = state.bgFilter) {
  return (
    f.types.size === 0 &&
    f.races.size === 0 &&
    f.tiers.size === 0 &&
    !f.atkMin &&
    !f.atkMax &&
    !f.hpMin &&
    !f.hpMax &&
    !f.tavernOnly &&
    f.tavernCoins.size === 0
  );
}

function isBgPowerActive(f = state.bgFilter) {
  return Boolean(f.atkMin || f.atkMax || f.hpMin || f.hpMax);
}

function getBgStatRanges() {
  const cards = state.cardsByCat.hs_bg || [];
  let minAtk = Infinity, maxAtk = -Infinity, minHp = Infinity, maxHp = -Infinity;
  cards.forEach((c) => {
    if (typeof c.bgAttack === "number" && c.bgAttack >= 0) {
      if (c.bgAttack < minAtk) minAtk = c.bgAttack;
      if (c.bgAttack > maxAtk) maxAtk = c.bgAttack;
    }
    if (typeof c.bgHealth === "number" && c.bgHealth >= 0) {
      if (c.bgHealth < minHp) minHp = c.bgHealth;
      if (c.bgHealth > maxHp) maxHp = c.bgHealth;
    }
  });
  return {
    minAtk: Number.isFinite(minAtk) ? minAtk : 0,
    maxAtk: Number.isFinite(maxAtk) ? maxAtk : 17,
    minHp: Number.isFinite(minHp) ? minHp : 1,
    maxHp: Number.isFinite(maxHp) ? maxHp : 30,
  };
}

function matchesBgFilter(card, f = state.bgFilter) {
  if (f.tavernOnly || f.tavernCoins.size > 0) {
    if (!card.bgIsTavern) return false;
    if (f.tavernCoins.size > 0 && !f.tavernCoins.has(card.bgCoinCost)) return false;
    return true;
  }
  if (f.types.size > 0 && !f.types.has(card.typeLabel)) return false;
  if (f.races.size > 0 && !(card.bgRaces || []).some((r) => f.races.has(r))) return false;
  if (f.tiers.size > 0 && !f.tiers.has(card.bgTier)) return false;
  if (isBgPowerActive(f)) {
    const aMin = f.atkMin !== "" ? Number(f.atkMin) : null;
    const aMax = f.atkMax !== "" ? Number(f.atkMax) : null;
    const hMin = f.hpMin !== "" ? Number(f.hpMin) : null;
    const hMax = f.hpMax !== "" ? Number(f.hpMax) : null;
    if (aMin !== null || aMax !== null) {
      if (typeof card.bgAttack !== "number" || card.bgAttack < 0) return false;
      if (aMin !== null && card.bgAttack < aMin) return false;
      if (aMax !== null && card.bgAttack > aMax) return false;
    }
    if (hMin !== null || hMax !== null) {
      if (typeof card.bgHealth !== "number" || card.bgHealth < 0) return false;
      if (hMin !== null && card.bgHealth < hMin) return false;
      if (hMax !== null && card.bgHealth > hMax) return false;
    }
  }
  return true;
}

function isHsFilterEmpty(f = state.hsFilter) {
  return f.types.size === 0 && f.rarities.size === 0 && f.sets.size === 0 && f.classes.size === 0;
}

function matchesHsFilter(card, f = state.hsFilter) {
  if (f.types.size > 0 && !f.types.has(card.typeLabel)) return false;
  if (f.rarities.size > 0 && !f.rarities.has(card.rarityLabel)) return false;
  if (f.sets.size > 0 && !f.sets.has(card.hsSet)) return false;
  if (f.classes.size > 0 && !(card.hsClasses || []).some((cl) => f.classes.has(cl))) return false;
  return true;
}

function getSortedDeckCards(searchText, sortMode, hsFilterObj = state.hsFilter, poolTab = state.hsPoolTab, locGroup = state.classicGroup) {
  const cat = currentCat();
  const q = (searchText || "").trim().toLowerCase();
  const list = cat.isHearthstone ? activeHsDeckCards(poolTab) : activeCards();
  let base = q ? list.filter((c) => c.name.toLowerCase().includes(q)) : [...list];
  if (cat.isClassicSpy) {
    if (locGroup) base = base.filter((c) => c.typeLabel === locGroup);
    return base.sort((a, b) => a.name.localeCompare(b.name, "ru"));
  }
  if (cat.isHearthstone) {
    if (poolTab === "bg") {
      base = base.filter((c) => matchesBgFilter(c, state.bgFilter));
      return base.sort((a, b) => (a.bgTier ?? 99) - (b.bgTier ?? 99) || a.name.localeCompare(b.name, "ru"));
    }
    if (poolTab === "heroes") {
      if (state.heroArmorFilter.size > 0) {
        base = base.filter((c) => state.heroArmorFilter.has(c.hsArmor));
      }
      return base.sort((a, b) => a.name.localeCompare(b.name, "ru"));
    }
    base = base.filter((c) => matchesHsFilter(c, hsFilterObj));
    return base.sort((a, b) => (a.elixir ?? 0) - (b.elixir ?? 0) || a.name.localeCompare(b.name, "ru"));
  }
  if (sortMode === "elixir" && cat.hasElixir) {
    return base.sort(
      (a, b) =>
        (a.elixir ?? 99) - (b.elixir ?? 99) ||
        (a.rarityRank ?? 0) - (b.rarityRank ?? 0) ||
        a.name.localeCompare(b.name, "ru")
    );
  }
  if (sortMode === "rarity") {
    return base.sort((a, b) =>
      cat.hasElixir
        ? (a.rarityRank ?? 0) - (b.rarityRank ?? 0) ||
          (a.elixir ?? 99) - (b.elixir ?? 99) ||
          a.name.localeCompare(b.name, "ru")
        : (a.rarityRank ?? 0) - (b.rarityRank ?? 0) ||
          (a.typeRank ?? 0) - (b.typeRank ?? 0) ||
          a.name.localeCompare(b.name, "ru")
    );
  }
  if (sortMode === "type") {
    return base.sort((a, b) =>
      cat.hasElixir
        ? (a.typeRank ?? 0) - (b.typeRank ?? 0) ||
          (a.elixir ?? 99) - (b.elixir ?? 99) ||
          (a.rarityRank ?? 0) - (b.rarityRank ?? 0) ||
          a.name.localeCompare(b.name, "ru")
        : (a.typeRank ?? 0) - (b.typeRank ?? 0) ||
          (a.rarityRank ?? 0) - (b.rarityRank ?? 0) ||
          a.name.localeCompare(b.name, "ru")
    );
  }
  return base.sort((a, b) => a.name.localeCompare(b.name, "ru"));
}

function rarityHexCss(rarity, catId = state.category) {
  switch (rarity) {
    case "common": return catId === "hearthstone" ? "#cfd8dc" : "#8fa8b8";
    case "starter": return "#90caf9";
    case "rare": return catId === "brawl_stars" ? "#5ce65c" : catId === "hearthstone" ? "#42a5f5" : "#ff9800";
    case "super_rare": return "#42a5f5";
    case "epic": return "#ba68c8";
    case "mythic": return "#ff5252";
    case "legendary": return catId === "brawl_stars" ? "#ffd54f" : catId === "hearthstone" ? "#ff9800" : "#26c6da";
    case "ultra_legendary": return "#ff80ab";
    case "champion": return "#ffd54f";
    default: return "#e8c872";
  }
}

function cardGlowClassAndStyle(card, idx = 0) {
  const delay = (-((idx % 7) * 0.42)).toFixed(2);
  if (card.rarity === "ultra_legendary") {
    return {
      cls: "deck-item rarity-ultra",
      style: `--od:${delay}s;`,
    };
  }
  const hex = rarityHexCss(card.rarity);
  return {
    cls: "deck-item rarity-glow",
    style: `--rc:${hex};--od:${delay}s;`,
  };
}

function formatTimerLabel(totalSec) {
  if (!totalSec || totalSec <= 0) return "Без таймера";
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  if (s === 0) return `${m} мин`;
  if (m === 0) return `${s} сек`;
  return `${m} мин ${s} сек`;
}

function createDeckCardNode(c, idx, isSquare = currentCat().isSquare) {
  const glow = cardGlowClassAndStyle(c, idx);
  const node = document.createElement("div");
  node.className = glow.cls;
  node.dataset.cardId = c.id;
  node.setAttribute("style", glow.style);
  if (c.emoji) {
    node.innerHTML = `<div class="loc-emoji-thumb">${esc(c.emoji)}</div><span>${esc(c.name)}</span>`;
  } else {
    node.innerHTML = `<img class="${isSquare ? "square-art" : ""}" src="${cardImgUrl(c)}" alt="${esc(c.name)}" loading="lazy" decoding="async" /><span>${esc(c.name)}</span>`;
  }
  return node;
}

function mountSmartDeckGrid(gridEl, cards, scrollContainer = null, chunkSize = 40) {
  if (!gridEl) return;
  if (gridEl._loadObs) { gridEl._loadObs.disconnect(); gridEl._loadObs = null; }
  if (gridEl._sentinelEl) { gridEl._sentinelEl.remove(); gridEl._sentinelEl = null; }

  const isSquare = currentCat().isSquare;
  const useChunking = cards.length > 60;
  gridEl._chunked = useChunking;
  gridEl.innerHTML = "";

  let rendered = 0;
  const appendNextChunk = () => {
    const end = useChunking ? Math.min(cards.length, rendered + chunkSize) : cards.length;
    const frag = document.createDocumentFragment();
    for (let i = rendered; i < end; i++) {
      frag.appendChild(createDeckCardNode(cards[i], i, isSquare));
    }
    gridEl.appendChild(frag);
    rendered = end;
    if (rendered >= cards.length && gridEl._sentinelEl) {
      if (gridEl._loadObs) { gridEl._loadObs.disconnect(); gridEl._loadObs = null; }
      gridEl._sentinelEl.remove();
      gridEl._sentinelEl = null;
    }
  };

  appendNextChunk();

  if (useChunking && rendered < cards.length) {
    const sentinel = document.createElement("div");
    sentinel.className = "deck-load-sentinel";
    sentinel.style.cssText = "height:40px;width:100%;display:grid;place-items:center;color:var(--text-muted);font-size:12px;margin-top:8px;";
    sentinel.textContent = "Загрузка следующих карт...";
    gridEl.parentElement.insertBefore(sentinel, gridEl.nextSibling);
    gridEl._sentinelEl = sentinel;

    if ("IntersectionObserver" in window) {
      const loadObs = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            appendNextChunk();
          }
        },
        { root: scrollContainer || null, rootMargin: "450px 0px" }
      );
      loadObs.observe(sentinel);
      gridEl._loadObs = loadObs;
    } else {
      sentinel.onclick = () => appendNextChunk();
    }
  }
}

function flipReorderDeckGrid(gridEl, sortedCards, sortMode, scrollContainer = null) {
  if (!gridEl) return;
  if (sortedCards.length > 140 || gridEl._chunked) {
    mountSmartDeckGrid(gridEl, sortedCards, scrollContainer);
    return;
  }
  const savedScroll = scrollContainer ? scrollContainer.scrollTop : window.scrollY;
  const firstRects = new Map();
  const existingNodes = new Map();
  gridEl.querySelectorAll(".deck-item").forEach((node) => {
    const id = node.dataset.cardId;
    firstRects.set(id, node.getBoundingClientRect());
    existingNodes.set(id, node);
  });

  const targetIds = new Set(sortedCards.map((c) => c.id));
  existingNodes.forEach((node, id) => {
    if (!targetIds.has(id)) node.remove();
  });

  sortedCards.forEach((c, idx) => {
    let node = existingNodes.get(c.id);
    const glow = cardGlowClassAndStyle(c, idx);
    if (!node) {
      node = createDeckCardNode(c, idx, currentCat().isSquare);
    } else {
      node.className = glow.cls;
      node.style.setProperty("--rc", rarityHexCss(c.rarity));
    }
    gridEl.appendChild(node);
  });

  // Сохраняем позицию скролла на том же месте, где был пользователь
  if (scrollContainer) {
    scrollContainer.scrollTop = savedScroll;
  } else {
    window.scrollTo(0, savedScroll);
  }

  // FLIP animation: плавное передвижение каждой карты на новую позицию
  sortedCards.forEach((c) => {
    const node = gridEl.querySelector(`.deck-item[data-card-id="${CSS.escape(c.id)}"]`);
    const first = firstRects.get(c.id);
    if (!node || !first) return;
    const last = node.getBoundingClientRect();
    const dx = first.left - last.left;
    const dy = first.top - last.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    node.style.transition = "none";
    node.style.transform = `translate(${dx}px, ${dy}px)`;
  });

  void gridEl.offsetHeight; // force reflow
  requestAnimationFrame(() => {
    gridEl.querySelectorAll(".deck-item").forEach((node) => {
      node.style.transition = "transform 420ms cubic-bezier(0.22, 1, 0.36, 1)";
      node.style.transform = "translate(0, 0)";
    });
  });
}

function esc(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function cardImgUrl(card) {
  if (
    card.imageUrl &&
    (card._folder === "hs_cards" ||
      card._folder === "hs_bg" ||
      card._folder === "hs_heroes" ||
      currentCat().isHearthstone)
  ) {
    return card.imageUrl;
  }
  const folder = card._folder || currentCat().folder;
  return `assets/${folder}/${encodeURIComponent(card.file)}`;
}

function variantImgUrl(variant) {
  return `assets/variants/${encodeURIComponent(variant.file)}`;
}

function findCardById(id) {
  return (
    activeCards().find((c) => c.id === id) ||
    state.cardsByCat.classic_spy.find((c) => c.id === id) ||
    state.cardsByCat.clash_royale.find((c) => c.id === id) ||
    state.cardsByCat.brawl_stars.find((c) => c.id === id) ||
    state.cardsByCat.hearthstone.find((c) => c.id === id) ||
    state.cardsByCat.hs_bg.find((c) => c.id === id) ||
    state.cardsByCat.hs_heroes.find((c) => c.id === id) ||
    null
  );
}

function maxSpiesFor(n) {
  return Math.max(1, Math.floor((n - 1) / 2));
}

function isDefaultName(s) {
  return /^Игрок \d+$/.test((s || "").trim());
}

function loadSavedNames() {
  try {
    const raw = JSON.parse(localStorage.getItem("spy_pass_names") || "[]");
    if (Array.isArray(raw)) return raw.filter((x) => typeof x === "string" && !isDefaultName(x));
  } catch {}
  return [];
}

function saveCustomNames(names) {
  localStorage.setItem("spy_pass_names", JSON.stringify(names));
}

function syncNameInputs(count) {
  const saved = loadSavedNames();
  state.nameInputs = Array.from({ length: count }, (_, i) => {
    const cur = state.nameInputs[i];
    if (cur && cur.trim() && !isDefaultName(cur)) return cur;
    return saved[i] || "";
  });
}

function stopPassTimer() {
  if (state.timerInterval) {
    clearInterval(state.timerInterval);
    state.timerInterval = null;
  }
}

function startPassTimer() {
  stopPassTimer();
  if (state.timerSeconds <= 0) return;
  state.timerInterval = setInterval(() => {
    if (state.route === "pass_play" && !state.timerPaused && state.remainingSec > 0) {
      state.remainingSec -= 1;
      const el = document.getElementById("live-timer-val");
      const pill = document.getElementById("live-timer-pill");
      if (el) {
        el.textContent = formatMMSS(state.remainingSec);
        el.classList.toggle("urgent", state.remainingSec <= 60);
      }
      if (pill && state.remainingSec === 0) {
        pill.textContent = "ВРЕМЯ ВЫШЛО!";
        pill.classList.add("crimson");
      }
    }
  }, 1000);
}

function formatMMSS(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function createRoundData(playerNames, spyCount) {
  const list = activeGameCards();
  const pool = list.length > 0 ? list : activeCards();
  const actualSpies = Math.min(Math.max(1, spyCount), maxSpiesFor(playerNames.length));
  const card = pool[Math.floor(Math.random() * pool.length)];
  const indices = playerNames.map((_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  const spySet = new Set(indices.slice(0, actualSpies));
  const players = playerNames.map((name, i) => ({
    id: `p_${i}`,
    name,
    isSpy: spySet.has(i),
  }));
  const firstPlayerName = players[Math.floor(Math.random() * players.length)].name;
  return { card, players, currentIndex: 0, firstPlayerName };
}

function generateRoomCode() {
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

function randomId() {
  return "w_" + Math.random().toString(36).slice(2, 10);
}

// ------------------------------------------------------------------
// Firebase Realtime Database REST (100% совместим с Android-приложением!)
// ------------------------------------------------------------------

async function fbReq(method, path, body = null) {
  const res = await fetch(`${FIREBASE_DB_URL}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body !== null ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function stopOnlinePoll() {
  if (state.onlinePollTimer) {
    clearInterval(state.onlinePollTimer);
    state.onlinePollTimer = null;
  }
  if (state.onlineTimerTick) {
    clearInterval(state.onlineTimerTick);
    state.onlineTimerTick = null;
  }
}

function startOnlineCountdownTick() {
  if (state.onlineTimerTick) clearInterval(state.onlineTimerTick);
  state.onlineTimerTick = setInterval(() => {
    const r = state.onlineRoom;
    const pill = document.getElementById("online-live-timer");
    if (!r || r.phase !== "PLAYING" || !r.timerEndsAt || !pill) return;
    const rem = Math.max(0, Math.floor((r.timerEndsAt - Date.now()) / 1000));
    pill.textContent = rem === 0 ? "ВРЕМЯ ВЫШЛО! 00:00" : `ТАЙМЕР: ${formatMMSS(rem)}`;
    pill.classList.toggle("crimson", rem <= 60);
  }, 500);
}

async function onlineCreateRoom() {
  const name = state.onlineName.trim();
  if (!name) return;
  localStorage.setItem("spy_online_name", name);
  state.onlineError = "";
  state.onlineLoading = true;
  render();

  const pid = randomId();
  const code = generateRoomCode();
  const room = {
    code,
    hostId: pid,
    roomName: `Комната ${name}`,
    category: state.category,
    phase: "LOBBY",
    spyCount: 1,
    timerSeconds: 0,
    timerEndsAt: 0,
    hsPools: state.category === "hearthstone" ? currentHsPoolIds() : [],
    players: { [pid]: { id: pid, name, isHost: true } },
    spyIds: [],
    cardId: "",
    cardName: "",
    firstPlayerName: "",
    votes: {},
    winner: "",
    reason: "",
    updatedAt: Date.now(),
  };

  try {
    await fbReq("PUT", `/rooms/${code}.json`, room);
    state.myPlayerId = pid;
    state.onlineRoom = room;
    state.onlineCardFlipped = false;
    state.copiedCode = false;
    state.route = "online_room";
    startOnlinePoll(code);
  } catch (e) {
    state.onlineError = `Не удалось создать комнату: ${e.message}`;
  } finally {
    state.onlineLoading = false;
    render();
  }
}

async function onlineJoinRoom() {
  const name = state.onlineName.trim();
  const code = state.joinCode.trim().toUpperCase();
  if (!name || code.length < 4) return;
  localStorage.setItem("spy_online_name", name);
  state.onlineError = "";
  state.onlineLoading = true;
  render();

  try {
    const existing = await fbReq("GET", `/rooms/${code}.json`);
    if (!existing) {
      state.onlineError = `Комната ${code} не найдена.`;
      return;
    }
    if (existing.phase !== "LOBBY") {
      state.onlineError = `В комнате ${code} раунд уже начался.`;
      return;
    }
    const pid = randomId();
    const me = { id: pid, name, isHost: false };
    await fbReq("PUT", `/rooms/${code}/players/${pid}.json`, me);
    state.myPlayerId = pid;
    if (existing.category && CATEGORIES[existing.category]) {
      state.category = existing.category;
    }
    state.onlineRoom = {
      ...existing,
      players: { ...(existing.players || {}), [pid]: me },
    };
    state.onlineCardFlipped = false;
    state.route = "online_room";
    startOnlinePoll(code);
  } catch (e) {
    state.onlineError = `Ошибка входа: ${e.message}`;
  } finally {
    state.onlineLoading = false;
    render();
  }
}

function startOnlinePoll(code) {
  stopOnlinePoll();
  state.onlinePollTimer = setInterval(async () => {
    if (state.route !== "online_room") {
      stopOnlinePoll();
      return;
    }
    try {
      const latest = await fbReq("GET", `/rooms/${code}.json`);
      if (!latest) {
        stopOnlinePoll();
        state.onlineRoom = null;
        state.onlineError = "Организатор закрыл комнату.";
        state.route = "online_hub";
        render();
        return;
      }
      if (
        state.myPlayerId &&
        state.myPlayerId !== latest.hostId &&
        !(latest.players && latest.players[state.myPlayerId])
      ) {
        stopOnlinePoll();
        state.onlineRoom = null;
        state.onlineError = "Вы были исключены из комнаты организатором.";
        state.route = "online_hub";
        render();
        return;
      }
      const prevPhase = state.onlineRoom?.phase;
      const prevUpdated = state.onlineRoom?.updatedAt;
      const prevPlayers = Object.keys(state.onlineRoom?.players || {}).length;
      const prevVotes = Object.keys(state.onlineRoom?.votes || {}).length;
      const newPlayers = Object.keys(latest.players || {}).length;
      const newVotes = Object.keys(latest.votes || {}).length;

      if (latest.category && CATEGORIES[latest.category]) {
        state.category = latest.category;
      }
      state.onlineRoom = latest;
      if (prevPhase !== latest.phase) {
        state.onlineCardFlipped = false;
        if (latest.phase === "PLAYING") {
          vibrateRoundStart();
          playGameStart();
        }
        if (latest.phase === "FINISHED") {
          vibrateRoundEnd();
          playSpyFinishSfx(latest);
        }
      }

      // Хост автоматически подводит итог, когда все проголосовали
      if (
        latest.hostId === state.myPlayerId &&
        latest.phase === "VOTING" &&
        newPlayers > 0 &&
        newVotes >= newPlayers
      ) {
        await onlineFinalizeVoting();
        return;
      }

      if (
        prevPhase !== latest.phase ||
        prevUpdated !== latest.updatedAt ||
        prevPlayers !== newPlayers ||
        prevVotes !== newVotes
      ) {
        render();
      }
    } catch {}
  }, 1200);
}

function getOnlinePlayers(room) {
  return Object.values(room?.players || {}).sort((a, b) => {
    if (a.isHost !== b.isHost) return a.isHost ? -1 : 1;
    return a.name.localeCompare(b.name, "ru");
  });
}

async function onlineSetSpies(count) {
  const r = state.onlineRoom;
  if (!r || r.hostId !== state.myPlayerId) return;
  r.spyCount = count;
  r.updatedAt = Date.now();
  render();
  await fbReq("PATCH", `/rooms/${r.code}.json`, { spyCount: count, updatedAt: r.updatedAt });
}

async function onlineSetTimer(seconds) {
  const r = state.onlineRoom;
  if (!r || r.hostId !== state.myPlayerId || r.phase !== "LOBBY") return;
  const clamped = Math.max(0, Math.min(7200, Math.floor(seconds || 0)));
  r.timerSeconds = clamped;
  r.updatedAt = Date.now();
  await fbReq("PATCH", `/rooms/${r.code}.json`, { timerSeconds: clamped, updatedAt: r.updatedAt });
}

async function onlineSetHsPools(poolIds) {
  const r = state.onlineRoom;
  if (!r || r.hostId !== state.myPlayerId || r.phase !== "LOBBY") return;
  r.hsPools = poolIds;
  r.updatedAt = Date.now();
  await fbReq("PATCH", `/rooms/${r.code}.json`, { hsPools: poolIds, updatedAt: r.updatedAt });
}

async function onlineKickPlayer(targetId) {
  const r = state.onlineRoom;
  if (!r || r.hostId !== state.myPlayerId || targetId === r.hostId) return;
  if (r.players) delete r.players[targetId];
  r.updatedAt = Date.now();
  render();
  try {
    await fbReq("DELETE", `/rooms/${r.code}/players/${targetId}.json`);
    await fbReq("PATCH", `/rooms/${r.code}.json`, { updatedAt: r.updatedAt });
  } catch {}
}

async function onlineStartRound() {
  const r = state.onlineRoom;
  if (!r || r.hostId !== state.myPlayerId) return;
  const players = getOnlinePlayers(r);
  if (players.length < 3) return;

  const actualSpies = Math.min(Math.max(1, r.spyCount || 1), maxSpiesFor(players.length));
  const round = createRoundData(players.map((p) => p.name), actualSpies);
  const spyIds = players.filter((_, i) => round.players[i].isSpy).map((p) => p.id);

  const now = Date.now();
  const endsAt = (r.timerSeconds || 0) > 0 ? now + r.timerSeconds * 1000 : 0;
  const updated = {
    ...r,
    phase: "PLAYING",
    spyCount: actualSpies,
    timerEndsAt: endsAt,
    spyIds,
    cardId: round.card.id,
    cardName: round.card.name,
    firstPlayerName: round.firstPlayerName,
    votes: {},
    winner: "",
    reason: "",
    updatedAt: now,
  };
  state.onlineRoom = updated;
  state.onlineCardFlipped = false;
  vibrateRoundStart();
  playGameStart();
  render();
  await fbReq("PUT", `/rooms/${r.code}.json`, updated);
}

async function onlineStartVoting() {
  const r = state.onlineRoom;
  if (!r || r.phase !== "PLAYING") return;
  const updated = { ...r, phase: "VOTING", votes: {}, updatedAt: Date.now() };
  state.onlineRoom = updated;
  render();
  await fbReq("PUT", `/rooms/${r.code}.json`, updated);
}

async function onlineCastVote(targetId) {
  const r = state.onlineRoom;
  if (!r || r.phase !== "VOTING" || targetId === state.myPlayerId) return;
  r.votes = { ...(r.votes || {}), [state.myPlayerId]: targetId };
  render();
  await fbReq("PUT", `/rooms/${r.code}/votes/${state.myPlayerId}.json`, targetId);
}

async function onlineFinalizeVoting() {
  const r = state.onlineRoom;
  if (!r || r.hostId !== state.myPlayerId || r.phase !== "VOTING") return;
  const players = getOnlinePlayers(r);
  const votes = r.votes || {};
  const counts = {};
  Object.values(votes).forEach((t) => (counts[t] = (counts[t] || 0) + 1));
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);

  let winner = "spies";
  let reason = "Никто не проголосовал — шпионы остались нераскрытыми!";
  if (entries.length > 0) {
    const topVotes = entries[0][1];
    const tied = entries.filter((e) => e[1] === topVotes);
    if (tied.length > 1) {
      reason = "Голоса разделились поровну — шпионы ушли от разоблачения!";
    } else {
      const accused = players.find((p) => p.id === tied[0][0]);
      if (accused && (r.spyIds || []).includes(accused.id)) {
        winner = "civilians";
        reason = `Игроки разоблачили шпиона (${accused.name})!`;
      } else if (accused) {
        winner = "spies";
        reason = `Игроки ошиблись и обвинили мирного (${accused.name})!`;
      }
    }
  }
  const updated = { ...r, phase: "FINISHED", winner, reason, updatedAt: Date.now() };
  state.onlineRoom = updated;
  vibrateRoundEnd();
  playSpyFinishSfx(updated);
  render();
  await fbReq("PUT", `/rooms/${r.code}.json`, updated);
}

async function onlineGuessCard(cardId) {
  const r = state.onlineRoom;
  if (!r || !(r.spyIds || []).includes(state.myPlayerId)) return;
  const spyName = r.players?.[state.myPlayerId]?.name || "Шпион";
  const guessed = findCardById(cardId);
  if (!guessed) return;
  const correct = guessed.id === r.cardId;
  const updated = {
    ...r,
    phase: "FINISHED",
    winner: correct ? "spies" : "civilians",
    reason: correct
      ? `Шпион (${spyName}) угадал карту: ${guessed.name}!`
      : `Шпион (${spyName}) назвал «${guessed.name}» и ошибся! Была карта: ${r.cardName}.`,
    updatedAt: Date.now(),
  };
  state.onlineRoom = updated;
  vibrateRoundEnd();
  playSpyFinishSfx(updated);
  render();
  await fbReq("PUT", `/rooms/${r.code}.json`, updated);
}

async function onlineRevealAll() {
  const r = state.onlineRoom;
  if (!r || r.hostId !== state.myPlayerId) return;
  const updated = {
    ...r,
    phase: "FINISHED",
    winner: "none",
    reason: "Организатор раскрыл карты раунда.",
    updatedAt: Date.now(),
  };
  state.onlineRoom = updated;
  vibrateRoundEnd();
  playSpyFinishSfx(updated);
  render();
  await fbReq("PUT", `/rooms/${r.code}.json`, updated);
}

async function onlineBackToLobby() {
  const r = state.onlineRoom;
  if (!r || r.hostId !== state.myPlayerId) return;
  const updated = {
    ...r,
    phase: "LOBBY",
    timerEndsAt: 0,
    spyIds: [],
    cardId: "",
    cardName: "",
    votes: {},
    winner: "",
    reason: "",
    updatedAt: Date.now(),
  };
  state.onlineRoom = updated;
  render();
  await fbReq("PUT", `/rooms/${r.code}.json`, updated);
}

async function onlineLeaveRoom() {
  stopOnlinePoll();
  const r = state.onlineRoom;
  const pid = state.myPlayerId;
  state.onlineRoom = null;
  state.route = "online_hub";
  render();
  if (r) {
    try {
      if (r.hostId === pid) {
        await fbReq("DELETE", `/rooms/${r.code}.json`);
      } else {
        await fbReq("DELETE", `/rooms/${r.code}/players/${pid}.json`);
      }
    } catch {}
  }
}

// ------------------------------------------------------------------
// Overlays (Deck overlay during game + Large Card Preview + Spy Guess)
// ------------------------------------------------------------------

function showExitConfirmModal(onConfirm) {
  const modal = document.createElement("div");
  modal.className = "modal-backdrop";
  modal.innerHTML = `
    <div class="glass-card gold" style="width:min(88vw,360px);margin:0;text-align:center;padding:22px;">
      <div style="font-size:20px;font-weight:800;color:var(--gold);">Выход в главное меню</div>
      <div style="font-size:15px;color:var(--text);margin:12px 0 20px;line-height:1.4;">
        Вы уверены, что хотите выйти в главное меню?
      </div>
      <div class="grid-2">
        <button class="btn-outline" id="confirm-exit-no">Нет</button>
        <button class="btn-gold" id="confirm-exit-yes" style="height:50px;">Да</button>
      </div>
    </div>
  `;
  modal.onclick = (e) => {
    if (e.target === modal) modal.remove();
  };
  overlayRoot.appendChild(modal);
  modal.querySelector("#confirm-exit-no").onclick = () => modal.remove();
  modal.querySelector("#confirm-exit-yes").onclick = () => {
    modal.remove();
    onConfirm();
  };
}

function placesWord(n) {
  const m100 = n % 100;
  const m10 = n % 10;
  if (m100 >= 11 && m100 <= 14) return "мест";
  if (m10 === 1) return "место";
  if (m10 >= 2 && m10 <= 4) return "места";
  return "мест";
}

function renderClassicCatBarHtml(barId, activeGroup = state.classicGroup) {
  const all = state.cardsByCat.classic_spy || [];
  const groups = [];
  const seen = new Map();
  all.forEach((loc) => {
    if (!seen.has(loc.typeLabel)) {
      const entry = { label: loc.typeLabel, count: 0, rarity: loc.rarity };
      seen.set(loc.typeLabel, entry);
      groups.push(entry);
    }
    seen.get(loc.typeLabel).count += 1;
  });
  return `
    <div class="loc-cat-bar" id="${barId}">
      <button class="loc-cat-btn ${activeGroup === null ? "active" : ""}" data-locg="" style="--rc:#e8c872;">
        <span class="loc-cat-title">Все</span>
        <span class="loc-cat-count">${all.length} ${placesWord(all.length)}</span>
      </button>
      ${groups
        .map((g) => {
          const hex = rarityHexCss(g.rarity, "classic_spy");
          const isAct = activeGroup === g.label;
          return `
            <button class="loc-cat-btn ${isAct ? "active" : ""}" data-locg="${esc(g.label)}" style="--rc:${hex};">
              <span class="loc-cat-title">${esc(g.label)}</span>
              <span class="loc-cat-count">${g.count} ${placesWord(g.count)}</span>
            </button>
          `;
        })
        .join("")}
    </div>
  `;
}

function renderHsPoolSelectorHtml(customPools = null, readOnly = false) {
  const poolsObj = customPools || state.hsPools;
  const rows = [
    ["standard", "Карты 1 vs 1", `${state.cardsByCat.hearthstone.length} карт`],
    ["bg", "Поля сражений", `${state.cardsByCat.hs_bg.length} карт`],
    ["heroes", "Список героев", `${state.cardsByCat.hs_heroes.length} героев`],
  ];
  return `
    <div class="glass-card gold ${readOnly ? "readonly-host-box" : ""}">
      <div class="row-between" style="margin-bottom:2px;">
        <div style="font-weight:700;">Списки карт для игры</div>
        ${readOnly ? `<span class="pill" style="font-size:10px;padding:3px 8px;color:var(--text-sec);border-color:rgba(255,255,255,0.2);">🔒 Только хост</span>` : ""}
      </div>
      <div style="font-size:12.5px;color:var(--text-sec);margin-bottom:8px;">
        ${readOnly ? "Списки Hearthstone, выбранные организатором" : "Выберите один или несколько списков Hearthstone (выбор запоминается)"}
      </div>
      <div class="${readOnly ? "readonly-host-controls" : ""}">
        ${rows
          .map(([key, label, sub]) => {
            const isOn = Boolean(poolsObj[key]);
            return `
              <div class="hs-pool-row">
                <div>
                  <div style="font-weight:700;font-size:15px;">${label}</div>
                  <div style="font-size:12px;color:var(--text-muted);">${sub}</div>
                </div>
                <div style="display:flex;align-items:center;gap:8px;">
                  <span class="hs-pool-state ${isOn ? "on" : ""}">${isOn ? "ON" : "OFF"}</span>
                  <button class="toggle-switch ${isOn ? "on" : ""}" data-hspool="${key}" ${readOnly ? "disabled" : ""} aria-label="${label}">
                    <span class="toggle-knob"></span>
                  </button>
                </div>
              </div>
            `;
          })
          .join("")}
      </div>
    </div>
  `;
}

function bindHsPoolSelector(onChange) {
  appEl.querySelectorAll("[data-hspool]").forEach((btn) => {
    btn.onclick = () => {
      const k = btn.dataset.hspool;
      state.hsPools[k] = !state.hsPools[k];
      saveHsPools();
      onChange();
    };
  });
}

function renderHsSubTabsHtml(barId) {
  const tabs = [
    ["standard", "Карты 1 vs 1"],
    ["bg", "Поля сражений"],
    ["heroes", "Список героев"],
  ];
  return `
    <div class="segmented" style="margin-bottom:10px;" id="${barId}">
      ${tabs
        .map(
          ([id, lbl]) =>
            `<button class="seg-btn ${state.hsPoolTab === id ? "active" : ""}" data-hstab="${id}" style="font-size:12px;padding:0 4px;">${lbl}</button>`
        )
        .join("")}
    </div>
  `;
}

function renderBgFilterBarHtml(barId) {
  const f = state.bgFilter;
  const allActive = isBgFilterEmpty(f);
  const pwrActive = isBgPowerActive(f);
  const tavActive = f.tavernOnly || f.tavernCoins.size > 0;
  return `
    <div class="filter-wrap" id="${barId}">
      <button class="filter-pill-btn ${allActive ? "active" : ""}" data-bgf="all">Все</button>
      <button class="filter-pill-btn ${f.types.size > 0 ? "active" : ""}" data-bgf="types">${f.types.size > 0 ? `Тип (${f.types.size})` : "Тип"}</button>
      <button class="filter-pill-btn ${f.races.size > 0 ? "active" : ""}" data-bgf="races">${f.races.size > 0 ? `Существо (${f.races.size})` : "Тип существа"}</button>
      <button class="filter-pill-btn ${f.tiers.size > 0 ? "active" : ""}" data-bgf="tiers">${f.tiers.size > 0 ? `Таверна ур. (${f.tiers.size})` : "Ур. таверны"}</button>
      <button class="filter-pill-btn ${pwrActive ? "active" : ""}" data-bgf="power">${pwrActive ? "Сила ✓" : "Сила"}</button>
      <button class="filter-pill-btn ${tavActive ? "active" : ""}" data-bgf="tavern">${f.tavernCoins.size > 0 ? `Таверна (${f.tavernCoins.size})` : tavActive ? "Таверна ✓" : "Таверна"}</button>
    </div>
  `;
}

function openBgFilterModal(groupKey, onApplied) {
  const cards = state.cardsByCat.hs_bg || [];
  const f = state.bgFilter;
  const titles = { types: "Тип", races: "Тип существа", tiers: "Уровень таверны" };
  let options = [];
  if (groupKey === "types") {
    options = [...new Set(cards.filter((c) => !c.bgIsTavern).map((c) => c.typeLabel).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b, "ru")
    );
  } else if (groupKey === "races") {
    options = [...new Set(cards.flatMap((c) => c.bgRaces || []).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b, "ru")
    );
  } else if (groupKey === "tiers") {
    options = [...new Set(cards.map((c) => c.bgTier).filter((t) => typeof t === "number" && t > 0))].sort((a, b) => a - b);
  }

  const modal = document.createElement("div");
  modal.className = "modal-backdrop";
  const draw = () => {
    const sel = f[groupKey];
    modal.innerHTML = `
      <div class="glass-card gold" style="width:min(90vw,380px);max-height:80dvh;display:flex;flex-direction:column;margin:0;padding:18px;">
        <div class="row-between" style="margin-bottom:10px;">
          <div style="font-size:18px;font-weight:800;color:var(--gold);">Фильтр: ${titles[groupKey]}</div>
          ${sel.size > 0 ? `<button id="bgf-clear" style="background:none;border:none;color:var(--crimson);font-weight:700;cursor:pointer;">Сбросить</button>` : ""}
        </div>
        <div style="overflow-y:auto;display:flex;flex-direction:column;gap:6px;flex:1;margin-bottom:12px;">
          ${options
            .map((opt) => {
              const checked = sel.has(opt);
              const label = groupKey === "tiers" ? `Уровень ${opt}` : opt;
              return `
                <div class="hs-check-row ${checked ? "checked" : ""}" data-bgopt="${esc(opt)}">
                  <span style="width:18px;text-align:center;">${checked ? "☑" : "☐"}</span>
                  <span>${esc(label)}</span>
                </div>
              `;
            })
            .join("")}
        </div>
        <button class="btn-gold" id="bgf-done" style="height:48px;">Готово</button>
      </div>
    `;
    const clr = modal.querySelector("#bgf-clear");
    if (clr) {
      clr.onclick = () => {
        sel.clear();
        draw();
        onApplied();
      };
    }
    modal.querySelectorAll("[data-bgopt]").forEach((row) => {
      row.onclick = () => {
        const val = groupKey === "tiers" ? Number(row.dataset.bgopt) : row.dataset.bgopt;
        f.tavernOnly = false;
        f.tavernCoins.clear();
        if (sel.has(val)) sel.delete(val);
        else sel.add(val);
        draw();
        onApplied();
      };
    });
    modal.querySelector("#bgf-done").onclick = () => modal.remove();
  };
  modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
  overlayRoot.appendChild(modal);
  draw();
}

function openBgPowerModal(onApplied) {
  const f = state.bgFilter;
  const r = getBgStatRanges();
  const modal = document.createElement("div");
  modal.className = "modal-backdrop";
  modal.innerHTML = `
    <div class="glass-card gold" style="width:min(90vw,380px);margin:0;padding:18px;">
      <div class="row-between" style="margin-bottom:12px;">
        <div style="font-size:18px;font-weight:800;color:var(--gold);">Фильтр: Сила</div>
        <button id="pwr-clear" style="background:none;border:none;color:var(--crimson);font-weight:700;cursor:pointer;">Сбросить</button>
      </div>
      <div class="power-group">
        <div class="power-group-title">⚔️ Урон</div>
        <div class="power-row">
          <label for="bg-atk-min">Больше</label>
          <input id="bg-atk-min" inputmode="numeric" placeholder="от ${r.minAtk} до ${r.maxAtk}" value="${esc(f.atkMin)}" />
        </div>
        <div class="power-row">
          <label for="bg-atk-max">Меньше</label>
          <input id="bg-atk-max" inputmode="numeric" placeholder="от ${r.minAtk} до ${r.maxAtk}" value="${esc(f.atkMax)}" />
        </div>
      </div>
      <div class="power-group">
        <div class="power-group-title">❤️ ХП</div>
        <div class="power-row">
          <label for="bg-hp-min">Больше</label>
          <input id="bg-hp-min" inputmode="numeric" placeholder="от ${r.minHp} до ${r.maxHp}" value="${esc(f.hpMin)}" />
        </div>
        <div class="power-row">
          <label for="bg-hp-max">Меньше</label>
          <input id="bg-hp-max" inputmode="numeric" placeholder="от ${r.minHp} до ${r.maxHp}" value="${esc(f.hpMax)}" />
        </div>
      </div>
      <button class="btn-gold" id="pwr-done" style="height:48px;margin-top:4px;">Готово</button>
    </div>
  `;
  const bindNum = (id, key) => {
    const el = modal.querySelector(id);
    el.oninput = () => {
      el.value = el.value.replace(/\D/g, "").slice(0, 3);
      f[key] = el.value;
      f.tavernOnly = false;
      f.tavernCoins.clear();
      onApplied();
    };
  };
  bindNum("#bg-atk-min", "atkMin");
  bindNum("#bg-atk-max", "atkMax");
  bindNum("#bg-hp-min", "hpMin");
  bindNum("#bg-hp-max", "hpMax");
  modal.querySelector("#pwr-clear").onclick = () => {
    f.atkMin = "";
    f.atkMax = "";
    f.hpMin = "";
    f.hpMax = "";
    modal.querySelectorAll("input").forEach((i) => (i.value = ""));
    onApplied();
  };
  modal.querySelector("#pwr-done").onclick = () => modal.remove();
  modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
  overlayRoot.appendChild(modal);
}

function openBgTavernModal(onApplied) {
  const cards = (state.cardsByCat.hs_bg || []).filter((c) => c.bgIsTavern);
  const f = state.bgFilter;
  const coinOptions = [...new Set(cards.map((c) => c.bgCoinCost).filter((x) => typeof x === "number" && x >= 0))].sort(
    (a, b) => a - b
  );
  const coinWord = (n) => (n === 1 ? "монета" : n >= 2 && n <= 4 ? "монеты" : "монет");

  const modal = document.createElement("div");
  modal.className = "modal-backdrop";
  const draw = () => {
    modal.innerHTML = `
      <div class="glass-card gold" style="width:min(90vw,380px);max-height:80dvh;display:flex;flex-direction:column;margin:0;padding:18px;">
        <div class="row-between" style="margin-bottom:6px;">
          <div style="font-size:18px;font-weight:800;color:var(--gold);">Таверна • Стоимость</div>
          ${f.tavernOnly || f.tavernCoins.size > 0 ? `<button id="tav-clear" style="background:none;border:none;color:var(--crimson);font-weight:700;cursor:pointer;">Сбросить</button>` : ""}
        </div>
        <div style="font-size:12.5px;color:var(--text-sec);margin-bottom:10px;">
          Карты таверны без типа существа. Выберите стоимость в монетах:
        </div>
        <div style="overflow-y:auto;display:flex;flex-direction:column;gap:6px;flex:1;margin-bottom:12px;">
          <div class="hs-check-row ${f.tavernOnly && f.tavernCoins.size === 0 ? "checked" : ""}" id="tav-all-row">
            <span style="width:18px;text-align:center;">${f.tavernOnly && f.tavernCoins.size === 0 ? "☑" : "☐"}</span>
            <span>Все карты таверны (${cards.length})</span>
          </div>
          ${coinOptions
            .map((cost) => {
              const checked = f.tavernCoins.has(cost);
              return `
                <div class="hs-check-row ${checked ? "checked" : ""}" data-coin="${cost}">
                  <span style="width:18px;text-align:center;">${checked ? "☑" : "☐"}</span>
                  <span>${cost} ${coinWord(cost)}</span>
                </div>
              `;
            })
            .join("")}
        </div>
        <button class="btn-gold" id="tav-done" style="height:48px;">Готово</button>
      </div>
    `;
    const clr = modal.querySelector("#tav-clear");
    if (clr) {
      clr.onclick = () => {
        f.tavernOnly = false;
        f.tavernCoins.clear();
        draw();
        onApplied();
      };
    }
    modal.querySelector("#tav-all-row").onclick = () => {
      f.types.clear();
      f.races.clear();
      f.tiers.clear();
      f.atkMin = f.atkMax = f.hpMin = f.hpMax = "";
      f.tavernCoins.clear();
      f.tavernOnly = !f.tavernOnly;
      draw();
      onApplied();
    };
    modal.querySelectorAll("[data-coin]").forEach((row) => {
      row.onclick = () => {
        const val = Number(row.dataset.coin);
        f.types.clear();
        f.races.clear();
        f.tiers.clear();
        f.atkMin = f.atkMax = f.hpMin = f.hpMax = "";
        if (f.tavernCoins.has(val)) f.tavernCoins.delete(val);
        else f.tavernCoins.add(val);
        f.tavernOnly = f.tavernCoins.size > 0;
        draw();
        onApplied();
      };
    });
    modal.querySelector("#tav-done").onclick = () => modal.remove();
  };
  modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
  overlayRoot.appendChild(modal);
  draw();
}

function renderHeroFilterBarHtml(barId) {
  const cnt = state.heroArmorFilter.size;
  return `
    <div class="filter-wrap" id="${barId}">
      <button class="filter-pill-btn ${cnt === 0 ? "active" : ""}" data-hf="all">Все</button>
      <button class="filter-pill-btn ${cnt > 0 ? "active" : ""}" data-hf="armor">${cnt > 0 ? `Уровень защиты (${cnt})` : "Уровень защиты"}</button>
    </div>
  `;
}

function openHeroArmorModal(onApplied) {
  const heroes = state.cardsByCat.hs_heroes || [];
  const options = [...new Set(heroes.map((h) => h.hsArmor).filter((x) => typeof x === "number"))].sort((a, b) => a - b);
  const sel = state.heroArmorFilter;
  const modal = document.createElement("div");
  modal.className = "modal-backdrop";
  const draw = () => {
    modal.innerHTML = `
      <div class="glass-card gold" style="width:min(90vw,380px);max-height:80dvh;display:flex;flex-direction:column;margin:0;padding:18px;">
        <div class="row-between" style="margin-bottom:10px;">
          <div style="font-size:18px;font-weight:800;color:var(--gold);">Уровень защиты</div>
          ${sel.size > 0 ? `<button id="hf-clear" style="background:none;border:none;color:var(--crimson);font-weight:700;cursor:pointer;">Сбросить</button>` : ""}
        </div>
        <div style="overflow-y:auto;display:flex;flex-direction:column;gap:6px;flex:1;margin-bottom:12px;">
          ${options
            .map((arm) => {
              const checked = sel.has(arm);
              return `
                <div class="hs-check-row ${checked ? "checked" : ""}" data-armor="${arm}">
                  <span style="width:18px;text-align:center;">${checked ? "☑" : "☐"}</span>
                  <span>🛡️ Броня: ${arm}</span>
                </div>
              `;
            })
            .join("")}
        </div>
        <button class="btn-gold" id="hf-done" style="height:48px;">Готово</button>
      </div>
    `;
    const clr = modal.querySelector("#hf-clear");
    if (clr) {
      clr.onclick = () => {
        sel.clear();
        draw();
        onApplied();
      };
    }
    modal.querySelectorAll("[data-armor]").forEach((row) => {
      row.onclick = () => {
        const val = Number(row.dataset.armor);
        if (sel.has(val)) sel.delete(val);
        else sel.add(val);
        draw();
        onApplied();
      };
    });
    modal.querySelector("#hf-done").onclick = () => modal.remove();
  };
  modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
  overlayRoot.appendChild(modal);
  draw();
}

function renderHsFilterBarHtml(f, barId) {
  const allActive = isHsFilterEmpty(f);
  const groups = [
    ["types", "Тип"],
    ["rarities", "Редкость"],
    ["sets", "Набор"],
    ["classes", "Класс"],
  ];
  return `
    <div class="segmented seg-5" style="margin-top:10px;" id="${barId}">
      <button class="seg-btn ${allActive ? "active" : ""}" data-hsf="all">Все</button>
      ${groups
        .map(([k, lbl]) => {
          const cnt = f[k].size;
          return `<button class="seg-btn ${cnt > 0 ? "active" : ""}" data-hsf="${k}">${cnt > 0 ? `${lbl} (${cnt})` : lbl}</button>`;
        })
        .join("")}
    </div>
  `;
}

function openHsFilterModal(groupKey, f, onApplied) {
  const cards = activeCards();
  const titles = { types: "Тип", rarities: "Редкость", sets: "Набор", classes: "Класс" };
  let options = [];
  if (groupKey === "types") {
    options = [...new Set(cards.map((c) => c.typeLabel).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ru"));
  } else if (groupKey === "rarities") {
    const map = new Map();
    cards.forEach((c) => { if (c.rarityLabel && !map.has(c.rarityLabel)) map.set(c.rarityLabel, c.rarityRank ?? 0); });
    options = [...map.entries()].sort((a, b) => a[1] - b[1]).map((e) => e[0]);
  } else if (groupKey === "sets") {
    options = [...new Set(cards.map((c) => c.hsSet).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ru"));
  } else if (groupKey === "classes") {
    options = [...new Set(cards.flatMap((c) => c.hsClasses || []).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ru"));
  }

  const modal = document.createElement("div");
  modal.className = "modal-backdrop";
  const draw = () => {
    const sel = f[groupKey];
    modal.innerHTML = `
      <div class="glass-card gold" style="width:min(90vw,380px);max-height:80dvh;display:flex;flex-direction:column;margin:0;padding:18px;">
        <div class="row-between" style="margin-bottom:10px;">
          <div style="font-size:18px;font-weight:800;color:var(--gold);">Фильтр: ${titles[groupKey]}</div>
          ${sel.size > 0 ? `<button id="hsf-clear" style="background:none;border:none;color:var(--crimson);font-weight:700;cursor:pointer;">Сбросить</button>` : ""}
        </div>
        <div style="overflow-y:auto;display:flex;flex-direction:column;gap:6px;flex:1;margin-bottom:12px;">
          ${options
            .map((opt) => {
              const checked = sel.has(opt);
              return `
                <div class="hs-check-row ${checked ? "checked" : ""}" data-opt="${esc(opt)}">
                  <span style="width:18px;text-align:center;">${checked ? "☑" : "☐"}</span>
                  <span>${esc(opt)}</span>
                </div>
              `;
            })
            .join("")}
        </div>
        <button class="btn-gold" id="hsf-done" style="height:48px;">Готово</button>
      </div>
    `;
    const clr = modal.querySelector("#hsf-clear");
    if (clr) {
      clr.onclick = () => {
        sel.clear();
        draw();
        onApplied();
      };
    }
    modal.querySelectorAll("[data-opt]").forEach((row) => {
      row.onclick = () => {
        const val = row.dataset.opt;
        if (sel.has(val)) sel.delete(val);
        else sel.add(val);
        draw();
        onApplied();
      };
    });
    modal.querySelector("#hsf-done").onclick = () => modal.remove();
  };
  modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
  overlayRoot.appendChild(modal);
  draw();
}

function renderSortButtonsHtml(sortModes, activeMode, dataAttr) {
  const segClass = sortModes.length === 4 ? "segmented seg-4" : "segmented";
  return `
    <div class="${segClass}" style="margin-top:10px;" id="${dataAttr}-bar">
      ${sortModes
        .map(
          (m) =>
            `<button class="seg-btn ${activeMode === m.id ? "active" : ""}" data-${dataAttr}="${m.id}">${m.label}</button>`
        )
        .join("")}
    </div>
  `;
}

function abilityKindHex(kind) {
  switch (kind) {
    case "attack": return "#ff7043";
    case "super": return "#ffd54f";
    case "star_power": return "#ffca28";
    case "gadget": return "#66bb6a";
    case "hypercharge": return "#c06bff";
    case "gear": return "#42a5f5";
    default: return "#e8c872";
  }
}

let currentVoiceAudio = null;
let lastVoiceUrl = null;
function playRandomBrawlerVoice(card) {
  const urls = Array.isArray(card?.voiceUrls) ? card.voiceUrls : [];
  if (!urls.length) return;
  const pool = urls.length > 1 && lastVoiceUrl ? urls.filter((u) => u !== lastVoiceUrl) : urls;
  const chosen = pool[Math.floor(Math.random() * pool.length)];
  lastVoiceUrl = chosen;
  try {
    if (currentVoiceAudio) {
      currentVoiceAudio.pause();
      currentVoiceAudio = null;
    }
    const audio = new Audio(chosen);
    currentVoiceAudio = audio;
    audio.play().catch(() => {});
  } catch {}
}

function stopBrawlerVoice() {
  if (currentVoiceAudio) {
    try { currentVoiceAudio.pause(); } catch {}
    currentVoiceAudio = null;
  }
}

function showCardPreviewModal(card, appendToOverlay = false) {
  const cat = currentCat();
  const variants = Array.isArray(card.variants) ? card.variants : [];
  const abilities = Array.isArray(card.abilities) ? card.abilities : [];
  const skins = Array.isArray(card.skins) ? card.skins : [];
  const hasVoices = Array.isArray(card.voiceUrls) && card.voiceUrls.length > 0;
  let activeIdx = -1; // Clash Royale: -1 = Обычная, 0..n = Эво/Герой
  let brawlerTab = 0; // Brawl Stars: 0 = Боец, 1 = Способности, 2 = Скины

  if (hasVoices) playRandomBrawlerVoice(card);

  const modal = document.createElement("div");
  modal.className = "modal-backdrop";

  const closeModal = () => {
    stopBrawlerVoice();
    modal.remove();
  };

  const drawContent = () => {
    const v = activeIdx >= 0 ? variants[activeIdx] : null;
    const imgSrc = v ? variantImgUrl(v) : cardImgUrl(card);
    const title = v ? (v.name || card.name) : card.name;
    const rarityHex = rarityHexCss(card.rarity);
    const accent = !v ? rarityHex : v.kind === "evo" ? "#c06bff" : "#42e2f5";
    const isUltraModal = !v && card.rarity === "ultra_legendary";
    const modalCls = isUltraModal ? "card-preview-modal rarity-modal-ultra" : "card-preview-modal rarity-modal-glow";
    const modalStyle = isUltraModal ? "" : `--rc:${accent};`;
    const metaText = cat.hasElixir
      ? `${card.typeLabel || "Воин"} • ${card.rarityLabel || ""} • ${card.elixirLabel || "?"} эл.`
      : `${card.typeLabel || ""} • ${card.rarityLabel || ""}`;

    let topTabsHtml = "";
    if (variants.length > 0) {
      topTabsHtml = `
        <div class="variant-tabs">
          <button class="variant-tab ${activeIdx === -1 ? "active-base" : ""}" data-vidx="-1">Обычная</button>
          ${variants
            .map(
              (item, idx) =>
                `<button class="variant-tab ${activeIdx === idx ? (item.kind === "evo" ? "active-evo" : "active-hero") : ""}" data-vidx="${idx}">${esc(item.label)}</button>`
            )
            .join("")}
        </div>
      `;
    } else if (cat.isHearthstone) {
      const isHero = card._folder === "hs_heroes" || card.cardType === "hero";
      topTabsHtml = `
        <div class="variant-tabs">
          <button class="variant-tab ${brawlerTab === 0 ? "active-base" : ""}" style="${brawlerTab === 0 ? `background:${rarityHex};color:#050507;` : ""}" data-btab="0">${isHero ? "Герой" : "Карта"}</button>
          <button class="variant-tab ${brawlerTab === 1 ? "active-base" : ""}" style="${brawlerTab === 1 ? `background:${rarityHex};color:#050507;` : ""}" data-btab="1">Описание</button>
        </div>
      `;
    } else if (abilities.length > 0 || skins.length > 0) {
      topTabsHtml = `
        <div class="variant-tabs">
          <button class="variant-tab ${brawlerTab === 0 ? "active-base" : ""}" style="${brawlerTab === 0 ? `background:${rarityHex};color:#050507;` : ""}" data-btab="0">Боец</button>
          ${abilities.length > 0 ? `<button class="variant-tab ${brawlerTab === 1 ? "active-base" : ""}" style="${brawlerTab === 1 ? `background:${rarityHex};color:#050507;` : ""}" data-btab="1">Способности</button>` : ""}
          ${skins.length > 0 ? `<button class="variant-tab ${brawlerTab === 2 ? "active-base" : ""}" style="${brawlerTab === 2 ? `background:${rarityHex};color:#050507;` : ""}" data-btab="2">Скины</button>` : ""}
        </div>
      `;
    }

    let bodyHtml = "";
    if (cat.isHearthstone && brawlerTab === 1) {
      const isHero = card._folder === "hs_heroes" || card.cardType === "hero";
      const isBg = card._folder === "hs_bg";
      const hpSrc = card.hsHeroPowerUrl || (card.hsHeroPowerFile ? `assets/hs_heropowers/${encodeURIComponent(card.hsHeroPowerFile)}` : "");
      const hpFallback = `onerror="this.style.display='none';"`;
      const metaRows = isHero
        ? [
            ["Тип", card.typeLabel || "Герой"],
            ["Уровень защиты", typeof card.hsArmor === "number" ? String(card.hsArmor) : ""],
            ["Сила героя", card.hsHeroPowerName],
          ].filter(([, v]) => Boolean(v))
        : isBg
          ? [
              ["Тип", card.bgIsTavern ? "Заклинание таверны" : card.typeLabel],
              ["Тип существа", card.bgRaceLabel],
              ["Уровень таверны", card.bgTier > 0 ? String(card.bgTier) : ""],
              [
                "Сила (Урон / ХП)",
                card.bgAttack >= 0 && card.bgHealth >= 0 ? `${card.bgAttack} / ${card.bgHealth}` : "",
              ],
              ["Стоимость (монет)", card.bgCoinCost >= 0 ? String(card.bgCoinCost) : ""],
            ].filter(([, v]) => Boolean(v))
          : [
              ["Тип", card.typeLabel],
              ["Редкость", card.rarityLabel],
              ["Набор", card.hsSet],
              ["Класс", card.hsClassLabel],
              ["Изготовление", card.hsCraftCost],
              ["Распыление", card.hsDisenchant],
              ["Статус", card.hsCollectible],
            ].filter(([, v]) => Boolean(v));
      bodyHtml = `
        <div style="font-size:20px;font-weight:800;color:${rarityHex};">${esc(card.name)}</div>
        <div class="abilities-list">
          ${card.hsDescription ? `<div class="hs-desc-box" style="border-color:${rarityHex}55;">${esc(card.hsDescription)}</div>` : ""}
          ${
            isHero && hpSrc
              ? `
                <div class="hs-heropower-wrap">
                  <div style="font-size:11px;font-weight:800;letter-spacing:0.8px;color:var(--gold);text-transform:uppercase;">Способность героя</div>
                  <img src="${hpSrc}" alt="${esc(card.hsHeroPowerName || "Способность")}" ${hpFallback} />
                </div>
              `
              : ""
          }
          ${metaRows
            .map(
              ([k, val]) => `
            <div class="hs-meta-row">
              <span style="color:var(--text-muted);">${k}</span>
              <span style="color:${rarityHex};font-weight:700;text-align:right;">${esc(val)}</span>
            </div>
          `
            )
            .join("")}
        </div>
        <div class="preview-close-trigger" style="font-size:13px;font-weight:700;color:var(--text-sec);margin-top:12px;cursor:pointer;">
          Закрыть
        </div>
      `;
    } else if (abilities.length > 0 && brawlerTab === 1) {
      bodyHtml = `
          <div style="font-size:20px;font-weight:800;color:${rarityHex};">${esc(card.name)}</div>
          <div class="abilities-list">
            ${abilities
              .map((ab) => {
                const col = abilityKindHex(ab.kind);
                return `
                  <div class="ability-row" style="border-color:${col}44;">
                    ${ab.icon ? `<img src="assets/brawl_abilities/${encodeURIComponent(ab.icon)}" alt="${esc(ab.name)}" loading="lazy" />` : ""}
                    <div>
                      <div class="ability-kind" style="color:${col};">${esc(ab.kindLabel)}</div>
                      <div class="ability-name">${esc(ab.name)}</div>
                    </div>
                  </div>
                `;
              })
              .join("")}
          </div>
          <div class="preview-close-trigger" style="font-size:13px;font-weight:700;color:var(--text-sec);margin-top:12px;cursor:pointer;">
            Закрыть
          </div>
        `;
    } else if (skins.length > 0 && brawlerTab === 2) {
      bodyHtml = `
          <div style="font-size:19px;font-weight:800;color:${rarityHex};">${esc(card.name)} • Скины (${skins.length})</div>
          <div class="abilities-list">
            ${skins
              .map(
                (sk) => `
                  <div class="skin-row" style="border-color:${rarityHex}44;">
                    ${sk.imageUrl ? `<img src="${esc(sk.imageUrl)}" alt="${esc(sk.name)}" referrerpolicy="no-referrer" loading="lazy" />` : ""}
                    <div>
                      <div class="skin-name">${esc(sk.name)}</div>
                      ${sk.obtain ? `<div class="skin-obtain">${esc(sk.obtain)}</div>` : ""}
                    </div>
                  </div>
                `
              )
              .join("")}
          </div>
          <div class="preview-close-trigger" style="font-size:13px;font-weight:700;color:var(--text-sec);margin-top:12px;cursor:pointer;">
            Закрыть
          </div>
        `;
    } else {
      const artHtml = card.emoji
        ? `<div class="loc-emoji-large preview-close-trigger" style="cursor:pointer;">${esc(card.emoji)}</div>`
        : `<img src="${imgSrc}" alt="${esc(title)}" class="${hasVoices ? "preview-voice-trigger" : "preview-close-trigger"} ${cat.isSquare ? "square-art" : ""}" style="cursor:pointer;" />`;
      bodyHtml = `
          ${artHtml}
          <div style="display:flex;align-items:center;justify-content:center;gap:8px;margin-top:14px;">
            <span style="font-size:24px;font-weight:800;color:${accent};">${esc(title)}</span>
            ${hasVoices ? `<span class="preview-voice-trigger" style="font-size:20px;cursor:pointer;" title="Реплика">🔊</span>` : ""}
          </div>
          <div style="margin-top:8px;">
            <span class="pill">${esc(card.emoji ? card.typeLabel : metaText)}</span>
          </div>
          <div class="preview-close-trigger" style="font-size:12px;color:var(--text-muted);margin-top:8px;cursor:pointer;">
            ${hasVoices ? "Нажмите на бойца для фразы • Закрыть" : "Нажмите, чтобы закрыть"}
          </div>
        `;
    }

    modal.innerHTML = `
      <div class="${modalCls}" style="${modalStyle}">
        ${topTabsHtml}
        ${bodyHtml}
      </div>
    `;

    modal.querySelectorAll("[data-vidx]").forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        activeIdx = Number(btn.dataset.vidx);
        drawContent();
      };
    });
    modal.querySelectorAll("[data-btab]").forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        brawlerTab = Number(btn.dataset.btab);
        drawContent();
      };
    });
    modal.querySelectorAll(".preview-voice-trigger").forEach((el) => {
      el.onclick = (e) => {
        e.stopPropagation();
        playRandomBrawlerVoice(card);
      };
    });
    modal.querySelectorAll(".preview-close-trigger").forEach((el) => {
      el.onclick = () => closeModal();
    });
  };

  modal.onclick = (e) => {
    if (e.target === modal) closeModal();
  };

  if (!appendToOverlay) overlayRoot.innerHTML = "";
  overlayRoot.appendChild(modal);
  drawContent();
}

function openDeckOverlay() {
  state.deckOverlayOpen = true;
  renderDeckOverlay();
}

let activeScrollCleanup = null;

function cleanupDeckScrollHelpers() {
  if (activeScrollCleanup) {
    activeScrollCleanup();
    activeScrollCleanup = null;
  }
}

function smoothScrollToTop(scrollContainer, durationMs = 360) {
  const start = scrollContainer ? scrollContainer.scrollTop : window.scrollY;
  if (start <= 2) return;
  const startTime = performance.now();
  const step = (now) => {
    const p = Math.min(1, (now - startTime) / durationMs);
    const eased = 1 - Math.pow(1 - p, 3); // easeOutCubic — быстрый и плавный
    const nextY = start * (1 - eased);
    if (scrollContainer) scrollContainer.scrollTop = nextY;
    else window.scrollTo(0, nextY);
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function collectActiveFilterTags(poolTab = state.hsPoolTab, locGroup = state.classicGroup, onMutate) {
  const cat = currentCat();
  const tags = [];
  if (cat.isClassicSpy) {
    if (locGroup) {
      tags.push({
        id: `loc_${locGroup}`,
        label: locGroup,
        remove: () => {
          state.classicGroup = null;
          onMutate("loc");
        },
      });
    }
  } else if (cat.isHearthstone) {
    if (poolTab === "standard") {
      [
        ["types", "t"],
        ["rarities", "r"],
        ["sets", "s"],
        ["classes", "c"],
      ].forEach(([k, pfx]) => {
        state.hsFilter[k].forEach((val) => {
          tags.push({
            id: `${pfx}_${val}`,
            label: val,
            remove: () => {
              state.hsFilter[k].delete(val);
              onMutate();
            },
          });
        });
      });
    } else if (poolTab === "bg") {
      const f = state.bgFilter;
      if (f.tavernOnly && f.tavernCoins.size === 0) {
        tags.push({
          id: "bgtav_all",
          label: "Таверна: все",
          remove: () => {
            f.tavernOnly = false;
            onMutate();
          },
        });
      }
      [...f.tavernCoins].sort((a, b) => a - b).forEach((c) => {
        tags.push({
          id: `bgtav_${c}`,
          label: `Таверна: ${c} монет`,
          remove: () => {
            f.tavernCoins.delete(c);
            f.tavernOnly = f.tavernCoins.size > 0;
            onMutate();
          },
        });
      });
      f.types.forEach((v) => tags.push({ id: `bgt_${v}`, label: v, remove: () => { f.types.delete(v); onMutate(); } }));
      f.races.forEach((v) => tags.push({ id: `bgr_${v}`, label: v, remove: () => { f.races.delete(v); onMutate(); } }));
      [...f.tiers].sort((a, b) => a - b).forEach((v) =>
        tags.push({ id: `bgtier_${v}`, label: `Ур. таверны ${v}`, remove: () => { f.tiers.delete(v); onMutate(); } })
      );
      if (f.atkMin) tags.push({ id: "bgamin", label: `Урон ≥ ${f.atkMin}`, remove: () => { f.atkMin = ""; onMutate(); } });
      if (f.atkMax) tags.push({ id: "bgamax", label: `Урон ≤ ${f.atkMax}`, remove: () => { f.atkMax = ""; onMutate(); } });
      if (f.hpMin) tags.push({ id: "bghmin", label: `ХП ≥ ${f.hpMin}`, remove: () => { f.hpMin = ""; onMutate(); } });
      if (f.hpMax) tags.push({ id: "bghmax", label: `ХП ≤ ${f.hpMax}`, remove: () => { f.hpMax = ""; onMutate(); } });
    } else if (poolTab === "heroes") {
      [...state.heroArmorFilter].sort((a, b) => a - b).forEach((a) => {
        tags.push({
          id: `ha_${a}`,
          label: `🛡️ Броня: ${a}`,
          remove: () => {
            state.heroArmorFilter.delete(a);
            onMutate();
          },
        });
      });
    }
  }
  return tags;
}

function renderActiveFiltersStripHtml(tags, stripId) {
  if (!tags || tags.length === 0) return "";
  return `
    <div class="active-filters-strip" id="${stripId}">
      ${tags
        .map(
          (t, i) => `
        <button class="active-filter-chip" data-rfidx="${i}">
          <span>${esc(t.label)}</span>
          <span class="afc-x">✕</span>
        </button>
      `
        )
        .join("")}
    </div>
  `;
}

function bindActiveFiltersStrip(stripId, tags) {
  const el = document.getElementById(stripId);
  if (!el) return;
  el.onclick = (e) => {
    const btn = e.target.closest("[data-rfidx]");
    if (!btn) return;
    const tag = tags[Number(btn.dataset.rfidx)];
    if (tag) tag.remove();
  };
}

function mountDeckScrollHelpers({ scrollContainer, hostParent, tags = [], requireConfirm = false, insideModal = false }) {
  cleanupDeckScrollHelpers();
  const fab = document.createElement("button");
  fab.className = "scroll-top-fab";
  fab.textContent = "↑";
  if (insideModal) {
    fab.style.position = "absolute";
    fab.style.right = "12px";
    fab.style.bottom = "12px";
  }
  hostParent.appendChild(fab);

  let corner = null;
  let expanded = true;
  if (tags.length > 0) {
    corner = document.createElement("div");
    corner.className = "floating-filters-corner";
    if (insideModal) {
      corner.style.position = "absolute";
      corner.style.left = "12px";
      corner.style.bottom = "12px";
    }
    const drawCorner = () => {
      const shown = expanded ? tags.slice(0, 5) : [];
      corner.innerHTML = `
        <div class="floating-filters-title" data-fc-toggle="1">Фильтры (${tags.length}) ${expanded ? "▾" : "▸"}</div>
        ${shown
          .map(
            (t, i) => `
          <div class="floating-filter-pill" data-fc-idx="${i}">
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(t.label)}</span>
            <span class="afc-x">✕</span>
          </div>
        `
          )
          .join("")}
        ${expanded && tags.length > 5 ? `<div style="font-size:10px;color:var(--text-muted);">и ещё ${tags.length - 5}...</div>` : ""}
      `;
    };
    drawCorner();
    corner.onclick = (e) => {
      if (e.target.closest("[data-fc-toggle]")) {
        expanded = !expanded;
        drawCorner();
        return;
      }
      const pill = e.target.closest("[data-fc-idx]");
      if (pill) {
        const tag = tags[Number(pill.dataset.fcIdx)];
        if (tag) tag.remove();
      }
    };
    hostParent.appendChild(corner);
  }

  let armed = false;
  let armTimer = null;
  const resetArm = () => {
    armed = false;
    if (armTimer) { clearTimeout(armTimer); armTimer = null; }
    fab.classList.remove("armed");
    fab.textContent = "↑";
  };

  fab.onclick = (e) => {
    e.stopPropagation();
    if (requireConfirm && !armed) {
      armed = true;
      fab.classList.add("armed");
      fab.textContent = "↑ Наверх?";
      armTimer = setTimeout(resetArm, 2000);
      return;
    }
    resetArm();
    smoothScrollToTop(scrollContainer, 360);
  };

  const target = scrollContainer || window;
  const onScroll = () => {
    const y = scrollContainer ? scrollContainer.scrollTop : window.scrollY;
    const show = y > 240;
    fab.classList.toggle("visible", show);
    if (!show && armed) resetArm();
    if (corner) corner.classList.toggle("visible", y > 170);
  };
  target.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  activeScrollCleanup = () => {
    target.removeEventListener("scroll", onScroll);
    resetArm();
    fab.remove();
    if (corner) corner.remove();
  };
}

function renderDeckOverlay() {
  if (!state.deckOverlayOpen) {
    cleanupDeckScrollHelpers();
    overlayRoot.innerHTML = "";
    return;
  }
  const cat = currentCat();
  const total = cat.isHearthstone ? activeHsDeckCards().length : activeCards().length;
  if (!cat.isHearthstone && !cat.sortModes.some((m) => m.id === state.deckSort)) state.deckSort = "name";
  const list = getSortedDeckCards(state.deckSearch, state.deckSort, state.hsFilter, state.hsPoolTab);
  const activeTags = collectActiveFilterTags(state.hsPoolTab, state.classicGroup, () => renderDeckOverlay());
  const hsFilterBar = cat.isClassicSpy
    ? renderClassicCatBarHtml("ov-locg-bar", state.classicGroup)
    : !cat.isHearthstone
      ? renderSortButtonsHtml(cat.sortModes, state.deckSort, "ovsort")
      : state.hsPoolTab === "bg"
        ? renderBgFilterBarHtml("ov-bgf-bar")
        : state.hsPoolTab === "heroes"
          ? renderHeroFilterBarHtml("ov-hf-bar")
          : renderHsFilterBarHtml(state.hsFilter, "ov-hsf-bar");
  const countWord = cat.isHearthstone && state.hsPoolTab === "heroes" ? "героев" : cat.itemWord;

  overlayRoot.innerHTML = `
    <div class="overlay-screen" id="deck-overlay-scroll">
      <div class="app-shell">
        <div class="screen">
          <div class="topbar">
            <button class="back-btn" id="deck-overlay-back">←</button>
            <div>
              <div class="topbar-sub" id="deck-overlay-count">${list.length} из ${total} ${countWord}</div>
              <div class="topbar-title">${esc(cat.deckTitle)}</div>
            </div>
          </div>
          ${cat.isHearthstone ? renderHsSubTabsHtml("ov-hstab-bar") : ""}
          <input class="input" id="deck-overlay-search" placeholder="${esc(cat.searchPlaceholder)}" value="${esc(state.deckSearch)}" />
          ${hsFilterBar}
          ${renderActiveFiltersStripHtml(activeTags, "ov-active-filters")}
          ${
            list.length === 0
              ? `<div id="ov-empty" style="text-align:center;color:var(--gold);font-weight:700;padding:48px 16px;">Нет карт по вашим фильтрам</div>`
              : ""
          }
          <div class="deck-grid ${cat.isHearthstone ? "hs-grid" : ""}" id="deck-overlay-grid"></div>
        </div>
      </div>
    </div>
  `;

  document.getElementById("deck-overlay-back").onclick = () => {
    cleanupDeckScrollHelpers();
    state.deckOverlayOpen = false;
    state.deckSearch = "";
    overlayRoot.innerHTML = "";
  };

  bindActiveFiltersStrip("ov-active-filters", activeTags);
  const scrollEl = document.getElementById("deck-overlay-scroll");
  const gridEl = document.getElementById("deck-overlay-grid");
  mountSmartDeckGrid(gridEl, list, scrollEl);
  mountDeckScrollHelpers({ scrollContainer: scrollEl, hostParent: scrollEl, tags: activeTags, requireConfirm: true });
  const countEl = document.getElementById("deck-overlay-count");
  const applyOverlayUpdate = () => {
    const sorted = getSortedDeckCards(state.deckSearch, state.deckSort, state.hsFilter, state.hsPoolTab);
    if (countEl) countEl.textContent = `${sorted.length} из ${total} ${countWord}`;
    const existingEmpty = document.getElementById("ov-empty");
    if (sorted.length === 0 && !existingEmpty) {
      const div = document.createElement("div");
      div.id = "ov-empty";
      div.style.cssText = "text-align:center;color:var(--gold);font-weight:700;padding:48px 16px;";
      div.textContent = "Нет карт по вашим фильтрам";
      gridEl.parentElement.insertBefore(div, gridEl);
    } else if (sorted.length > 0 && existingEmpty) {
      existingEmpty.remove();
    }
    flipReorderDeckGrid(gridEl, sorted, state.deckSort, scrollEl);
  };

  document.getElementById("deck-overlay-search").oninput = (e) => {
    state.deckSearch = e.target.value;
    applyOverlayUpdate();
  };

  if (cat.isClassicSpy) {
    const locBar = document.getElementById("ov-locg-bar");
    if (locBar) {
      locBar.onclick = (e) => {
        const btn = e.target.closest("[data-locg]");
        if (!btn) return;
        const g = btn.dataset.locg || null;
        state.classicGroup = state.classicGroup === g ? null : g;
        renderDeckOverlay();
      };
    }
  } else if (cat.isHearthstone) {
    document.getElementById("ov-hstab-bar").onclick = (e) => {
      const btn = e.target.closest("[data-hstab]");
      if (!btn) return;
      state.hsPoolTab = btn.dataset.hstab;
      renderDeckOverlay();
    };
    const hsfBar = document.getElementById("ov-hsf-bar");
    if (hsfBar) {
      hsfBar.onclick = (e) => {
        const btn = e.target.closest("[data-hsf]");
        if (!btn) return;
        if (btn.dataset.hsf === "all") {
          resetHsFilter();
          renderDeckOverlay();
        } else {
          openHsFilterModal(btn.dataset.hsf, state.hsFilter, () => renderDeckOverlay());
        }
      };
    }
    const bgfBar = document.getElementById("ov-bgf-bar");
    if (bgfBar) {
      bgfBar.onclick = (e) => {
        const btn = e.target.closest("[data-bgf]");
        if (!btn) return;
        const g = btn.dataset.bgf;
        if (g === "all") { resetBgFilter(); renderDeckOverlay(); }
        else if (g === "power") openBgPowerModal(() => renderDeckOverlay());
        else if (g === "tavern") openBgTavernModal(() => renderDeckOverlay());
        else openBgFilterModal(g, () => renderDeckOverlay());
      };
    }
    const hfBar = document.getElementById("ov-hf-bar");
    if (hfBar) {
      hfBar.onclick = (e) => {
        const btn = e.target.closest("[data-hf]");
        if (!btn) return;
        if (btn.dataset.hf === "all") { state.heroArmorFilter.clear(); renderDeckOverlay(); }
        else openHeroArmorModal(() => renderDeckOverlay());
      };
    }
  } else {
    document.getElementById("ovsort-bar").onclick = (e) => {
      const btn = e.target.closest("[data-ovsort]");
      if (!btn) return;
      state.deckSort = btn.dataset.ovsort;
      document.querySelectorAll("#ovsort-bar .seg-btn").forEach((b) =>
        b.classList.toggle("active", b.dataset.ovsort === state.deckSort)
      );
      applyOverlayUpdate();
    };
  }

  gridEl.onclick = (e) => {
    const item = e.target.closest(".deck-item");
    if (!item) return;
    const card = findCardById(item.dataset.cardId);
    if (card) showCardPreviewModal(card, true);
  };
}

function openSpyGuessModal() {
  const cat = currentCat();
  let query = "";
  let sortMode = "name";
  let guessTab = state.hsPoolTab || "standard";
  let guessLocGroup = null;

  const drawGuessModal = () => {
    const initialList = getSortedDeckCards(query, sortMode, state.hsFilter, guessTab, guessLocGroup);
    overlayRoot.innerHTML = `
      <div class="modal-backdrop" id="guess-backdrop">
        <div class="glass-card" id="guess-card-host" style="position:relative;width:min(94vw,440px);height:84dvh;display:flex;flex-direction:column;border-color:rgba(229,57,53,0.55);margin:0;padding:14px;">
          <div class="row-between" style="margin-bottom:8px;">
            <div style="font-size:18px;font-weight:700;color:var(--gold);">${cat.isClassicSpy ? "Угадать локацию" : cat.isHearthstone ? "Угадать карту / героя" : cat.hasElixir ? "Угадать карту" : "Угадать персонажа"}</div>
            <button class="back-btn" id="guess-close" style="width:34px;height:34px;font-size:16px;">✕</button>
          </div>
          ${
            cat.isHearthstone
              ? `<div class="segmented" style="margin-bottom:8px;" id="gtab-bar">
                  <button class="seg-btn ${guessTab === "standard" ? "active" : ""}" data-gtab="standard" style="font-size:11px;padding:0 4px;">1 vs 1</button>
                  <button class="seg-btn ${guessTab === "bg" ? "active" : ""}" data-gtab="bg" style="font-size:11px;padding:0 4px;">Поля сражений</button>
                  <button class="seg-btn ${guessTab === "heroes" ? "active" : ""}" data-gtab="heroes" style="font-size:11px;padding:0 4px;">Герои</button>
                </div>`
              : ""
          }
          <input class="input" id="guess-search" placeholder="${esc(cat.searchPlaceholder)}" value="${esc(query)}" style="height:44px;margin-bottom:0;" />
          ${cat.isClassicSpy ? renderClassicCatBarHtml("glocg-bar", guessLocGroup) : cat.isHearthstone ? "" : renderSortButtonsHtml(cat.sortModes, sortMode, "gsort")}
          <div style="overflow-y:auto;flex:1;margin-top:8px;" id="guess-scroll">
            <div class="deck-grid ${cat.isHearthstone ? "hs-grid" : ""}" id="guess-grid" style="margin-top:0;gap:8px;"></div>
          </div>
        </div>
      </div>
    `;

    const closeGuess = () => {
      cleanupDeckScrollHelpers();
      overlayRoot.innerHTML = "";
    };
    document.getElementById("guess-close").onclick = closeGuess;
    document.getElementById("guess-backdrop").onclick = (e) => {
      if (e.target.id === "guess-backdrop") closeGuess();
    };

    const scrollEl = document.getElementById("guess-scroll");
    const gridEl = document.getElementById("guess-grid");
    const cardHost = document.getElementById("guess-card-host");
    mountSmartDeckGrid(gridEl, initialList, scrollEl);
    const guessTags = cat.isClassicSpy && guessLocGroup
      ? [{ id: `gloc_${guessLocGroup}`, label: guessLocGroup, remove: () => { guessLocGroup = null; drawGuessModal(); } }]
      : [];
    mountDeckScrollHelpers({ scrollContainer: scrollEl, hostParent: cardHost, tags: guessTags, requireConfirm: true, insideModal: true });
    const applyGuessUpdate = () => {
      const sorted = getSortedDeckCards(query, sortMode, state.hsFilter, guessTab, guessLocGroup);
      flipReorderDeckGrid(gridEl, sorted, sortMode, scrollEl);
    };

    const glocBar = document.getElementById("glocg-bar");
    if (glocBar) {
      glocBar.onclick = (e) => {
        const btn = e.target.closest("[data-locg]");
        if (!btn) return;
        const g = btn.dataset.locg || null;
        guessLocGroup = guessLocGroup === g ? null : g;
        drawGuessModal();
      };
    }

    document.getElementById("guess-search").oninput = (e) => {
      query = e.target.value;
      applyGuessUpdate();
    };

    const gtabBar = document.getElementById("gtab-bar");
    if (gtabBar) {
      gtabBar.onclick = (e) => {
        const btn = e.target.closest("[data-gtab]");
        if (!btn) return;
        guessTab = btn.dataset.gtab;
        drawGuessModal();
      };
    }

    const gsortBar = document.getElementById("gsort-bar");
    if (gsortBar) {
      gsortBar.onclick = (e) => {
        const btn = e.target.closest("[data-gsort]");
        if (!btn) return;
        sortMode = btn.dataset.gsort;
        document.querySelectorAll("#gsort-bar .seg-btn").forEach((b) =>
          b.classList.toggle("active", b.dataset.gsort === sortMode)
        );
        applyGuessUpdate();
      };
    }

    gridEl.onclick = (e) => {
      const item = e.target.closest(".deck-item");
      if (!item) return;
      const cid = item.dataset.cardId;
      overlayRoot.innerHTML = "";
      onlineGuessCard(cid);
    };
  };

  drawGuessModal();
}

// ------------------------------------------------------------------
// Render Views
// ------------------------------------------------------------------

function render() {
  cleanupDeckScrollHelpers();
  switch (state.route) {
    case "start":
      renderStart();
      break;
    case "categories":
      renderCategories();
      break;
    case "settings":
      renderSettings();
      break;
    case "home":
      renderHome();
      break;
    case "pass_count":
      renderPassCount();
      break;
    case "pass_names":
      renderPassNames();
      break;
    case "pass_reveal":
      renderPassReveal();
      break;
    case "pass_play":
      renderPassPlay();
      break;
    case "pass_result":
      renderPassResult();
      break;
    case "online_hub":
      renderOnlineHub();
      break;
    case "online_room":
      renderOnlineRoom();
      break;
    case "deck":
      renderDeck();
      break;
    case "rules":
      renderRules();
      break;
    case "mafia_hub":
      renderMafiaHub(appEl);
      break;
    case "mafia_room":
      renderMafiaRoom(appEl);
      break;
    case "mafia_rules":
      renderMafiaRules(appEl);
      break;
    case "mafia_cards":
      renderMafiaCards(appEl);
      break;
  }
}

function renderStart() {
  stopPassTimer();
  const catCount = Object.keys(CATEGORIES).length;
  const catWord = catCount % 100 >= 11 && catCount % 100 <= 14 ? "категорий" : catCount % 10 === 1 ? "категория" : catCount % 10 >= 2 && catCount % 10 <= 4 ? "категории" : "категорий";
  appEl.innerHTML = `
    <div class="screen" style="justify-content:space-between;align-items:center;text-align:center;padding-top:28px;padding-bottom:28px;">
      <div style="margin-top:10px;display:flex;flex-direction:column;align-items:center;">
        <span class="pill">ИГРЫ ДЛЯ КОМПАНИИ</span>
        <img src="icon-512.png" alt="Шпион и Мафия" class="start-hero-icon" style="margin:20px 0 18px;" />
        <h1 class="hero-title" style="margin:0 0 8px;font-size:34px;letter-spacing:3px;">ШПИОН & МАФИЯ</h1>
        <p class="hero-sub" style="margin:0;max-width:320px;">
          Выберите игру для вашей компании — на одном телефоне или онлайн по коду.
        </p>
      </div>

      <div style="width:100%;display:flex;flex-direction:column;gap:12px;">
        <div class="glass-card gold clickable" id="btn-start-categories" style="margin:0;padding:16px 20px;text-align:left;">
          <div class="row-between">
            <div style="display:flex;align-items:center;gap:12px;">
              <span style="font-size:24px;">🕵️</span>
              <div>
                <div style="font-weight:800;font-size:18px;color:var(--gold);">Шпион</div>
                <div style="font-size:12.5px;color:var(--text-sec);">Категории (${catCount} ${catWord}) • Выбор вселенной</div>
              </div>
            </div>
            <span style="color:var(--gold);font-size:22px;">›</span>
          </div>
        </div>

        <div class="glass-card gold clickable" id="btn-start-mafia" style="margin:0;padding:16px 20px;text-align:left;">
          <div class="row-between">
            <div style="display:flex;align-items:center;gap:12px;">
              <span style="font-size:24px;">🎩</span>
              <div>
                <div style="font-weight:800;font-size:18px;color:var(--gold);">Мафия</div>
                <div style="font-size:12.5px;color:var(--text-sec);">Онлайн по коду • от 4 игроков • 7 ролей</div>
              </div>
            </div>
            <span style="color:var(--gold);font-size:22px;">›</span>
          </div>
        </div>

        <div class="glass-card clickable" id="btn-start-settings" style="margin:0;padding:15px 20px;">
          <div class="row-between">
            <div style="display:flex;align-items:center;gap:12px;font-weight:700;font-size:16px;">
              <span>⚙️</span>
              <span>Настройки</span>
            </div>
            <span style="color:var(--text-sec);font-size:20px;">›</span>
          </div>
        </div>
      </div>
    </div>
  `;

  document.getElementById("btn-start-categories").onclick = () => {
    state.route = "categories";
    render();
  };
  document.getElementById("btn-start-mafia").onclick = () => {
    mafiaState.error = "";
    state.route = "mafia_hub";
    render();
  };
  document.getElementById("btn-start-settings").onclick = () => {
    state.route = "settings";
    render();
  };
}

function renderCategories() {
  appEl.innerHTML = `
    <div class="screen">
      <div class="topbar">
        <button class="back-btn" id="cat-back">←</button>
        <div>
          <div class="topbar-sub">Выберите игру</div>
          <div class="topbar-title">Категории</div>
        </div>
      </div>

      <div class="glass-card gold clickable" id="cat-classic">
        <div class="mode-row">
          <img src="icon-512.png" alt="Обычный Шпион" class="cat-icon" style="background:#fff;" />
          <div style="flex:1;">
            <div class="mode-title" style="font-size:19px;">Обычный Шпион</div>
            <div class="mode-desc">${state.cardsByCat.classic_spy.length} локаций • 9 категорий мест</div>
          </div>
          <div style="color:var(--gold);font-size:22px;">›</div>
        </div>
      </div>

      <div class="glass-card gold clickable" id="cat-clash">
        <div class="mode-row">
          <img src="assets/cat_clash.png" alt="Clash Royale" class="cat-icon" />
          <div style="flex:1;">
            <div class="mode-title" style="font-size:19px;">Clash Royale</div>
            <div class="mode-desc">${state.cardsByCat.clash_royale.length} карт • Эволюции и Герои</div>
          </div>
          <div style="color:var(--gold);font-size:22px;">›</div>
        </div>
      </div>

      <div class="glass-card gold clickable" id="cat-brawl">
        <div class="mode-row">
          <img src="assets/cat_brawl.png" alt="Brawl Stars" class="cat-icon" />
          <div style="flex:1;">
            <div class="mode-title" style="font-size:19px;">Brawl Stars</div>
            <div class="mode-desc">${state.cardsByCat.brawl_stars.length} бойцов • Все классы и редкости</div>
          </div>
          <div style="color:var(--gold);font-size:22px;">›</div>
        </div>
      </div>

      <div class="glass-card gold clickable" id="cat-hs">
        <div class="mode-row">
          <img src="assets/cat_hearthstone.png" alt="Hearthstone" class="cat-icon" />
          <div style="flex:1;">
            <div class="mode-title" style="font-size:19px;">Hearthstone</div>
            <div class="mode-desc">${activeHsTotalCount()} карт и героев • 1 vs 1, Поля сражений</div>
          </div>
          <div style="color:var(--gold);font-size:22px;">›</div>
        </div>
      </div>
    </div>
  `;

  document.getElementById("cat-back").onclick = () => {
    state.route = "start";
    render();
  };
  document.getElementById("cat-classic").onclick = () => {
    state.category = "classic_spy";
    state.classicGroup = null;
    state.route = "home";
    render();
  };
  document.getElementById("cat-clash").onclick = () => {
    state.category = "clash_royale";
    state.deckSort = "name";
    state.route = "home";
    render();
  };
  document.getElementById("cat-brawl").onclick = () => {
    state.category = "brawl_stars";
    state.deckSort = "name";
    state.route = "home";
    render();
  };
  document.getElementById("cat-hs").onclick = () => {
    state.category = "hearthstone";
    resetHsFilter();
    state.route = "home";
    render();
  };
}

function renderSettings() {
  const sndOn = isSoundEnabled();
  appEl.innerHTML = `
    <div class="screen">
      <div class="topbar">
        <button class="back-btn" id="set-back">←</button>
        <div>
          <div class="topbar-sub">Параметры игры</div>
          <div class="topbar-title">Настройки</div>
        </div>
      </div>

      <div class="glass-card gold">
        <div class="row-between">
          <div>
            <div style="font-size:17px;font-weight:700;">🔊 Звуковые эффекты</div>
            <div style="font-size:13px;color:var(--text-sec);margin-top:3px;">
              Переворот карты, старт игры, победа и поражение
            </div>
          </div>
          <button class="toggle-switch ${sndOn ? "on" : ""}" id="toggle-sound" aria-label="Звуки">
            <span class="toggle-knob"></span>
          </button>
        </div>
      </div>

      <div class="glass-card gold">
        <div class="row-between">
          <div>
            <div style="font-size:17px;font-weight:700;">📳 Вибрация</div>
            <div style="font-size:13px;color:var(--text-sec);margin-top:3px;">
              Отклик при начале и завершении раунда
            </div>
          </div>
          <button class="toggle-switch ${state.vibrationEnabled ? "on" : ""}" id="toggle-vibration" aria-label="Вибрация">
            <span class="toggle-knob"></span>
          </button>
        </div>
      </div>
    </div>
  `;

  document.getElementById("set-back").onclick = () => {
    state.route = "start";
    render();
  };
  document.getElementById("toggle-sound").onclick = () => {
    const next = !isSoundEnabled();
    setSoundEnabled(next);
    if (next) playGameStart();
    renderSettings();
  };
  document.getElementById("toggle-vibration").onclick = () => {
    state.vibrationEnabled = !state.vibrationEnabled;
    localStorage.setItem("spy_vibration_enabled", String(state.vibrationEnabled));
    if (state.vibrationEnabled) vibrateRoundStart();
    renderSettings();
  };
}

function renderHome() {
  stopPassTimer();
  const cat = currentCat();
  const total = cat.isHearthstone ? activeHsTotalCount() : activeCards().length;
  appEl.innerHTML = `
    <div class="screen">
      <div class="topbar">
        <button class="back-btn" id="home-to-cats">←</button>
        <div>
          <div class="topbar-sub">Шпион • Категория</div>
          <div class="topbar-title">${esc(cat.title)}</div>
        </div>
      </div>

      <div style="display:flex;align-items:center;gap:12px;">
        <img src="${cat.icon}" style="width:46px;height:46px;border-radius:12px;border:1px solid var(--gold-border);object-fit:cover;" alt="" />
        <span class="pill">${esc(cat.title.toUpperCase())} EDITION</span>
      </div>
      <h1 class="hero-title">ШПИОН</h1>
      <p class="hero-sub">Вычислите шпиона среди игроков, описывая загаданного персонажа ${esc(cat.title)}.</p>

      <p class="eyebrow">Выберите режим</p>

      <div class="glass-card gold clickable" id="btn-mode-pass">
        <div class="mode-row">
          <div class="mode-icon">📱</div>
          <div style="flex:1;">
            <div class="mode-title">На одном телефоне</div>
            <div class="mode-desc">Передавайте смартфон по кругу • 3D-карта • 100% оффлайн</div>
          </div>
          <div style="color:var(--gold);font-size:20px;">›</div>
        </div>
      </div>

      <div class="glass-card gold clickable" id="btn-mode-online">
        <div class="mode-row">
          <div class="mode-icon">🌐</div>
          <div style="flex:1;">
            <div class="mode-title">Онлайн по коду</div>
            <div class="mode-desc">Кроссплей iPhone ↔ Android • вход по 6-значному коду</div>
          </div>
          <div style="color:var(--gold);font-size:20px;">›</div>
        </div>
      </div>

      <p class="eyebrow" style="margin-top:16px;">Справочник</p>
      <div class="grid-2">
        <div class="glass-card clickable" id="btn-deck" style="margin:0;">
          <div style="font-size:22px;margin-bottom:10px;">🃏</div>
          <div style="font-weight:700;">${esc(cat.deckShort)}</div>
          <div style="font-size:13px;color:var(--text-sec);margin-top:2px;">${total} ${cat.itemWord}</div>
        </div>
        <div class="glass-card clickable" id="btn-rules" style="margin:0;">
          <div style="font-size:22px;margin-bottom:10px;">📖</div>
          <div style="font-weight:700;">Правила</div>
          <div style="font-size:13px;color:var(--text-sec);margin-top:2px;">Как играть</div>
        </div>
      </div>
    </div>
  `;

  document.getElementById("home-to-cats").onclick = () => {
    state.route = "categories";
    render();
  };
  document.getElementById("btn-mode-pass").onclick = () => {
    state.route = "pass_count";
    render();
  };
  document.getElementById("btn-mode-online").onclick = () => {
    state.onlineError = "";
    state.route = "online_hub";
    render();
  };
  document.getElementById("btn-deck").onclick = () => {
    state.deckSearch = "";
    state.route = "deck";
    render();
  };
  document.getElementById("btn-rules").onclick = () => {
    state.route = "rules";
    render();
  };
}

function renderPassCount() {
  const maxS = maxSpiesFor(state.playerCount);
  if (state.spyCount > maxS) state.spyCount = maxS;

  appEl.innerHTML = `
    <div class="screen">
      <div class="topbar">
        <button class="back-btn" id="back-home">←</button>
        <div>
          <div class="topbar-sub">Шаг 1 • Параметры игры</div>
          <div class="topbar-title">На одном телефоне</div>
        </div>
      </div>

      <div class="glass-card gold" style="text-align:center;">
        <div class="eyebrow">Количество игроков</div>
        <div class="stepper">
          <button class="stepper-btn" id="cnt-minus" ${state.playerCount <= 3 ? "disabled" : ""}>−</button>
          <div class="stepper-val">${state.playerCount}</div>
          <button class="stepper-btn" id="cnt-plus">+</button>
        </div>
        <div class="chips" style="justify-content:center;">
          ${[3, 4, 5, 6, 7, 8, 10, 12]
            .map((n) => `<button class="chip ${state.playerCount === n ? "active" : ""}" data-cnt="${n}">${n}</button>`)
            .join("")}
        </div>
      </div>

      <div class="glass-card">
        <div style="font-weight:600;margin-bottom:10px;">Количество шпионов</div>
        <div class="segmented">
          ${[1, 2, 3]
            .map(
              (s) =>
                `<button class="seg-btn ${state.spyCount === s ? "active" : ""}" data-spy="${s}" ${s > maxS ? "disabled" : ""}>${s}</button>`
            )
            .join("")}
        </div>
      </div>

      <div class="glass-card">
        <div class="row-between" style="margin-bottom:10px;">
          <div style="font-weight:600;">⏱ Таймер раунда</div>
          <div id="pass-timer-label" style="color:var(--gold);font-weight:700;font-size:13px;">${formatTimerLabel(state.timerSeconds)}</div>
        </div>
        <div class="chips">
          ${[0, 3, 5, 8, 10, 15]
            .map(
              (m) =>
                `<button class="chip ${state.timerSeconds === m * 60 && !state.customMinText && !state.customSecText ? "active" : ""}" data-time="${m}">${m === 0 ? "Без таймера" : m + " мин"}</button>`
            )
            .join("")}
        </div>
        <div class="compact-time-row">
          <span style="font-size:13px;color:var(--text-sec);">Своё время</span>
          <div class="compact-time-boxes">
            <div class="time-box">
              <input id="pass-custom-min" inputmode="numeric" maxlength="3" placeholder="00" value="${esc(state.customMinText)}" />
              <span>мин</span>
            </div>
            <span class="time-colon">:</span>
            <div class="time-box">
              <input id="pass-custom-sec" inputmode="numeric" maxlength="2" placeholder="00" value="${esc(state.customSecText)}" />
              <span>сек</span>
            </div>
          </div>
        </div>
      </div>

      ${currentCat().isHearthstone ? renderHsPoolSelectorHtml() : ""}

      <button class="btn-gold" id="btn-next-names" style="margin-top:8px;" ${currentCat().isHearthstone && !hasAnyHsPool() ? "disabled" : ""}>
        ${currentCat().isHearthstone && !hasAnyHsPool() ? "Включите хотя бы один список" : "Далее — имена игроков →"}
      </button>
    </div>
  `;

  if (currentCat().isHearthstone) {
    bindHsPoolSelector(() => renderPassCount());
  }

  document.getElementById("back-home").onclick = () => {
    state.route = "home";
    render();
  };
  document.getElementById("cnt-minus").onclick = () => {
    if (state.playerCount > 3) {
      state.playerCount -= 1;
      render();
    }
  };
  document.getElementById("cnt-plus").onclick = () => {
    if (state.playerCount < 30) {
      state.playerCount += 1;
      render();
    }
  };
  appEl.querySelectorAll("[data-cnt]").forEach((btn) => {
    btn.onclick = () => {
      state.playerCount = Number(btn.dataset.cnt);
      render();
    };
  });
  appEl.querySelectorAll("[data-spy]").forEach((btn) => {
    btn.onclick = () => {
      state.spyCount = Number(btn.dataset.spy);
      render();
    };
  });
  appEl.querySelectorAll("[data-time]").forEach((btn) => {
    btn.onclick = () => {
      state.timerSeconds = Number(btn.dataset.time) * 60;
      state.customMinText = "";
      state.customSecText = "";
      render();
    };
  });
  const syncCustomPassTimer = () => {
    const m = Math.min(120, Number(state.customMinText || 0));
    const s = Math.min(59, Number(state.customSecText || 0));
    state.timerSeconds = m * 60 + s;
    const lbl = document.getElementById("pass-timer-label");
    if (lbl) lbl.textContent = formatTimerLabel(state.timerSeconds);
    appEl.querySelectorAll("[data-time]").forEach((b) => b.classList.remove("active"));
  };
  document.getElementById("pass-custom-min").oninput = (e) => {
    const d = e.target.value.replace(/\D/g, "").slice(0, 3);
    state.customMinText = d;
    e.target.value = d;
    syncCustomPassTimer();
  };
  document.getElementById("pass-custom-sec").oninput = (e) => {
    let d = e.target.value.replace(/\D/g, "").slice(0, 2);
    if (d && Number(d) > 59) d = "59";
    state.customSecText = d;
    e.target.value = d;
    syncCustomPassTimer();
  };
  document.getElementById("btn-next-names").onclick = () => {
    syncNameInputs(state.playerCount);
    state.route = "pass_names";
    render();
  };
}

function renderPassNames() {
  const filledCount = state.nameInputs.filter((s) => s.trim().length > 0).length;
  const noneFilled = filledCount === 0;
  const allFilled = filledCount === state.nameInputs.length;
  const canStart = noneFilled || allFilled;

  appEl.innerHTML = `
    <div class="screen">
      <div class="topbar">
        <button class="back-btn" id="back-count">←</button>
        <div>
          <div class="topbar-sub">Шаг 2 • Имена (${state.playerCount} чел.)</div>
          <div class="topbar-title">На одном телефоне</div>
        </div>
      </div>

      <div class="glass-card gold">
        <div style="font-weight:600;margin-bottom:4px;">Введите имена игроков</div>
        <div style="font-size:13px;color:var(--text-sec);margin-bottom:14px;">
          Оставьте все поля пустыми для игры с именами «Игрок 1..${state.playerCount}» или заполните каждое поле.
        </div>
        <div style="display:flex;flex-direction:column;gap:10px;">
          ${state.nameInputs
            .map(
              (val, idx) =>
                `<input class="input" data-name-idx="${idx}" placeholder="Игрок ${idx + 1}" value="${esc(val)}" />`
            )
            .join("")}
        </div>
      </div>

      <button class="btn-gold" id="btn-start-pass" ${canStart ? "" : "disabled"}>
        ${canStart ? "▶ Начать игру" : `Заполните все имена (${filledCount}/${state.nameInputs.length})`}
      </button>

      ${
        filledCount > 0
          ? `<button class="btn-outline crimson" id="btn-clear-names" style="margin-top:10px;">🗑 Очистить имена</button>`
          : ""
      }
    </div>
  `;

  document.getElementById("back-count").onclick = () => {
    state.route = "pass_count";
    render();
  };

  appEl.querySelectorAll("[data-name-idx]").forEach((inp) => {
    inp.oninput = (e) => {
      const idx = Number(inp.dataset.nameIdx);
      state.nameInputs[idx] = e.target.value;
      const fc = state.nameInputs.filter((s) => s.trim().length > 0).length;
      const ok = fc === 0 || fc === state.nameInputs.length;
      const btn = document.getElementById("btn-start-pass");
      if (btn) {
        btn.disabled = !ok;
        btn.textContent = ok ? "▶ Начать игру" : `Заполните все имена (${fc}/${state.nameInputs.length})`;
      }
      if ((fc > 0) !== Boolean(document.getElementById("btn-clear-names"))) {
        const pos = e.target.selectionStart;
        renderPassNames();
        const again = appEl.querySelector(`[data-name-idx="${idx}"]`);
        if (again) {
          again.focus();
          again.setSelectionRange(pos, pos);
        }
      }
    };
  });

  const clearBtn = document.getElementById("btn-clear-names");
  if (clearBtn) {
    clearBtn.onclick = () => {
      state.nameInputs = Array(state.playerCount).fill("");
      saveCustomNames([]);
      renderPassNames();
    };
  }

  document.getElementById("btn-start-pass").onclick = () => {
    const fc = state.nameInputs.filter((s) => s.trim().length > 0).length;
    if (fc > 0 && fc < state.nameInputs.length) return;
    const names =
      fc === 0
        ? Array.from({ length: state.playerCount }, (_, i) => `Игрок ${i + 1}`)
        : state.nameInputs.map((s) => s.trim());
    if (fc > 0) saveCustomNames(names);

    state.passRound = createRoundData(names, state.spyCount);
    state.cardFlipped = false;
    state.remainingSec = state.timerSeconds;
    state.timerPaused = false;
    state.route = "pass_reveal";
    vibrateRoundStart();
    playGameStart();
    render();
  };
}

function renderPassReveal() {
  const r = state.passRound;
  if (!r) return;
  const p = r.players[r.currentIndex];
  const isLast = r.currentIndex + 1 >= r.players.length;
  const allies = p.isSpy ? r.players.filter((x) => x.isSpy && x.id !== p.id).map((x) => x.name) : [];

  appEl.innerHTML = `
    <div class="screen" style="align-items:center;">
      <div class="topbar" style="width:100%;">
        <button class="back-btn" id="back-names">←</button>
        <div>
          <div class="topbar-sub">Раздача карт</div>
          <div class="topbar-title">Игрок ${r.currentIndex + 1} из ${r.players.length}</div>
        </div>
      </div>

      <div class="flip-scene" id="flip-scene">
        <div class="flip-card ${state.cardFlipped ? "flipped" : ""}" id="flip-card">
          <div class="flip-face flip-front">
            <span class="pill">СЕКРЕТНАЯ КАРТА</span>
            <div style="width:86px;height:86px;border-radius:50%;margin:24px 0;background:rgba(232,200,114,0.12);border:1.5px solid rgba(212,175,55,0.5);display:grid;place-items:center;font-size:34px;">👁</div>
            <div style="font-size:26px;font-weight:800;">${esc(p.name)}</div>
            <div style="font-size:13px;color:var(--text-sec);margin-top:8px;line-height:1.4;">
              Убедитесь, что никто не смотрит в экран,<br/>и нажмите на карту
            </div>
          </div>
          <div class="flip-face flip-back ${p.isSpy ? "spy" : ""}">
            <span class="pill ${p.isSpy ? "crimson" : ""}">${p.isSpy ? "ВЫ — ШПИОН" : "МИРНЫЙ ИГРОК"}</span>
            ${
              p.isSpy
                ? `
                <img class="spy-art-large" src="assets/spy.jpg" alt="Шпион" style="margin:18px 0 14px;" />
                <div style="font-size:26px;font-weight:900;color:var(--crimson);letter-spacing:2px;">ШПИОН</div>
                <div style="font-size:13px;color:var(--text-sec);margin-top:6px;">
                  ${allies.length ? `Напарник: ${esc(allies.join(", "))}<br/>` : ""}${currentCat().isClassicSpy ? "Вы не знаете загаданную локацию. Маскируйтесь!" : currentCat().isHearthstone ? "Вы не знаете карту/героя Hearthstone. Маскируйтесь!" : currentCat().hasElixir ? "Вы не знаете карту Clash Royale. Маскируйтесь!" : "Вы не знаете персонажа Brawl Stars. Маскируйтесь!"}
                </div>
              `
                : `
                ${r.card.emoji ? `<div class="loc-emoji-large">${esc(r.card.emoji)}</div>` : `<img class="card-art-large" src="${cardImgUrl(r.card)}" alt="${esc(r.card.name)}" style="margin:14px 0 12px;" />`}
                <div style="font-size:24px;font-weight:800;color:var(--gold);">${esc(r.card.name)}</div>
                <div style="font-size:13px;color:var(--text-sec);margin-top:4px;">${currentCat().isClassicSpy ? `${esc(r.card.typeLabel)} • Вычислите шпиона, не называя локацию` : "Вычислите шпиона, не называя карту"}</div>
              `
            }
          </div>
        </div>
      </div>

      <div style="margin-top:auto;width:100%;padding-top:18px;">
        <button class="btn-gold" id="btn-next-player" style="${state.cardFlipped ? "" : "display:none;"}">
          ${isLast ? "Скрыть и начать раунд" : "Скрыть и передать дальше"}
        </button>
        <div id="pass-hint" style="text-align:center;color:var(--text-sec);font-size:14px;padding:12px 0;${state.cardFlipped ? "display:none;" : ""}">
          Передайте телефон игроку <b>${esc(p.name)}</b>
        </div>
      </div>
    </div>
  `;

  document.getElementById("back-names").onclick = () => {
    showExitConfirmModal(() => {
      state.passRound = null;
      state.route = "start";
      render();
    });
  };

  document.getElementById("flip-scene").onclick = () => {
    state.cardFlipped = !state.cardFlipped;
    vibratePattern(20);
    playCardFlip();
    document.getElementById("flip-card").classList.toggle("flipped", state.cardFlipped);
    document.getElementById("btn-next-player").style.display = state.cardFlipped ? "inline-flex" : "none";
    document.getElementById("pass-hint").style.display = state.cardFlipped ? "none" : "block";
  };

  document.getElementById("btn-next-player").onclick = () => {
    playCardToDeck();
    state.cardFlipped = false;
    if (isLast) {
      state.route = "pass_play";
      startPassTimer();
      vibrateRoundStart();
    } else {
      r.currentIndex += 1;
    }
    render();
  };
}

function renderPassPlay() {
  const r = state.passRound;
  if (!r) return;
  const spiesCount = r.players.filter((p) => p.isSpy).length;

  appEl.innerHTML = `
    <div class="screen">
      <div class="topbar">
        <button class="back-btn" id="back-setup">←</button>
        <div>
          <div class="topbar-sub">Обсуждение</div>
          <div class="topbar-title">На одном телефоне</div>
        </div>
      </div>

      <div class="glass-card gold" style="text-align:center;padding:24px 18px;">
        ${
          state.timerSeconds > 0
            ? `
            <span class="pill ${state.remainingSec <= 60 ? "crimson" : ""}" id="live-timer-pill">
              ${state.remainingSec === 0 ? "ВРЕМЯ ВЫШЛО!" : "ТАЙМЕР"}
            </span>
            <div class="timer-display ${state.remainingSec <= 60 ? "urgent" : ""}" id="live-timer-val">
              ${formatMMSS(state.remainingSec)}
            </div>
            <button class="chip" id="btn-pause-timer" style="margin-bottom:18px;">
              ${state.timerPaused ? "▶ Продолжить" : "⏸ Пауза"}
            </button>
          `
            : `<span class="pill" style="margin-bottom:16px;">РАУНД ИДЁТ • БЕЗ ТАЙМЕРА</span>`
        }
        <div style="font-size:13px;color:var(--text-sec);margin-top:6px;">Первым задаёт вопрос</div>
        <div style="font-size:28px;font-weight:800;color:var(--gold);margin:6px 0 12px;">${esc(r.firstPlayerName)}</div>
        <div style="font-size:13px;color:var(--text-sec);">Шпионов: ${spiesCount} • Игроков: ${r.players.length}</div>
      </div>

      ${(() => {
        const hsHint = currentCat().isHearthstone ? formatHsPoolsShort(currentHsPoolIds()) : "";
        return `<div class="ingame-settings-corner">⚙ Шпионов: ${spiesCount} • Таймер: ${formatTimerLabel(state.timerSeconds)}${hsHint ? ` • ${hsHint}` : ""}</div>`;
      })()}

      <button class="btn-outline" id="btn-open-deck-overlay">🃏 Открыть ${esc(currentCat().deckTitle.toLowerCase())} (${activeCards().length})</button>

      <div style="margin-top:auto;padding-top:20px;">
        <button class="btn-gold" id="btn-reveal-round">👁 ${currentCat().hasElixir ? "Раскрыть шпиона и карту" : "Раскрыть шпиона и бойца"}</button>
      </div>
    </div>
  `;

  document.getElementById("back-setup").onclick = () => {
    showExitConfirmModal(() => {
      stopPassTimer();
      state.passRound = null;
      state.route = "start";
      render();
    });
  };
  const pauseBtn = document.getElementById("btn-pause-timer");
  if (pauseBtn) {
    pauseBtn.onclick = () => {
      state.timerPaused = !state.timerPaused;
      renderPassPlay();
    };
  }
  document.getElementById("btn-open-deck-overlay").onclick = () => openDeckOverlay();
  document.getElementById("btn-reveal-round").onclick = () => {
    stopPassTimer();
    vibrateRoundEnd();
    playVictory();
    state.route = "pass_result";
    render();
  };
}

function renderPassResult() {
  const r = state.passRound;
  if (!r) return;

  appEl.innerHTML = `
    <div class="screen">
      <div class="topbar">
        <button class="back-btn" id="back-home-res">←</button>
        <div>
          <div class="topbar-sub">Итоги раунда</div>
          <div class="topbar-title">На одном телефоне</div>
        </div>
      </div>

      <div class="glass-card gold" style="text-align:center;padding:20px;">
        <span class="pill">${currentCat().isClassicSpy ? "ЗАГАДАННАЯ ЛОКАЦИЯ" : currentCat().hasElixir ? "ЗАГАДАННАЯ КАРТА" : "ЗАГАДАННЫЙ ПЕРСОНАЖ"}</span>
        ${
          r.card.emoji
            ? `<div class="loc-emoji-large">${esc(r.card.emoji)}</div>`
            : `<div style="margin:16px auto 12px;width:78%;max-width:280px;">
                <img src="${cardImgUrl(r.card)}" alt="${esc(r.card.name)}" style="width:100%;aspect-ratio:${currentCat().isSquare ? "1/1" : "97/120"};object-fit:${currentCat().isSquare ? "cover" : "fill"};border-radius:18px;display:block;" />
              </div>`
        }
        <div style="font-size:26px;font-weight:800;color:var(--gold);">${esc(r.card.name)}</div>
      </div>

      <div class="glass-card">
        <div style="font-weight:700;margin-bottom:10px;">Роли игроков</div>
        ${r.players
          .map(
            (p) => `
          <div class="row-between" style="padding:6px 0;">
            <span style="font-weight:${p.isSpy ? "700" : "400"};">${esc(p.name)}</span>
            <span class="pill ${p.isSpy ? "crimson" : ""}">${p.isSpy ? "ШПИОН" : "МИРНЫЙ"}</span>
          </div>
        `
          )
          .join("")}
      </div>

      <button class="btn-gold" id="btn-again">🔄 Новый раунд с теми же игроками</button>
      <button class="btn-outline" id="btn-change-params" style="margin-top:10px;">Изменить параметры / игроков</button>
    </div>
  `;

  document.getElementById("back-home-res").onclick = () => {
    showExitConfirmModal(() => {
      state.route = "start";
      render();
    });
  };
  document.getElementById("btn-again").onclick = () => {
    state.passRound = createRoundData(r.players.map((p) => p.name), state.spyCount);
    state.cardFlipped = false;
    state.remainingSec = state.timerSeconds;
    state.timerPaused = false;
    state.route = "pass_reveal";
    render();
  };
  document.getElementById("btn-change-params").onclick = () => {
    state.passRound = null;
    state.route = "pass_count";
    render();
  };
}

function renderOnlineHub() {
  appEl.innerHTML = `
    <div class="screen">
      <div class="topbar">
        <button class="back-btn" id="back-home">←</button>
        <div>
          <div class="topbar-sub">Кроссплей iPhone ↔ Android</div>
          <div class="topbar-title">Онлайн по коду</div>
        </div>
      </div>

      ${state.onlineError ? `<div class="error-box">${esc(state.onlineError)}</div>` : ""}

      <p class="eyebrow">Профиль игрока</p>
      <div class="glass-card gold" id="online-name-card">
        <div id="online-name-title" style="font-weight:700;margin-bottom:4px;">👤 Ваше имя</div>
        <div style="font-size:13px;color:var(--text-sec);margin-bottom:10px;">Сохраняется автоматически для всех онлайн-игр.</div>
        <input class="input" id="online-name" placeholder="Например: Артём" value="${esc(state.onlineName)}" />
      </div>

      <p class="eyebrow" style="margin-top:10px;">Выберите действие</p>

      <button class="btn-gold" id="btn-create-room" ${state.onlineLoading ? "disabled" : ""}>
        ${state.onlineLoading && !state.showJoinBox ? "Создание комнаты..." : "＋ Создать комнату"}
      </button>

      <button class="btn-outline" id="btn-toggle-join" style="margin-top:12px;" ${state.onlineLoading ? "disabled" : ""}>
        🔑 Войти по коду
      </button>

      ${
        state.showJoinBox
          ? `
          <div class="glass-card gold" style="margin-top:14px;">
            <div style="font-weight:600;margin-bottom:10px;">Введите 6-значный код</div>
            <input class="input code-input" id="online-code" maxlength="8" placeholder="K7M9PX" value="${esc(state.joinCode)}" />
            <button class="btn-gold" id="btn-join-room" style="margin-top:12px;" ${state.onlineLoading || state.joinCode.trim().length < 4 ? "disabled" : ""}>
              ${state.onlineLoading ? "Подключение..." : "Войти в комнату"}
            </button>
          </div>
        `
          : ""
      }
    </div>
  `;

  document.getElementById("back-home").onclick = () => {
    state.showJoinBox = false;
    state.route = "home";
    render();
  };

  const nameCard = document.getElementById("online-name-card");
  const nameTitle = document.getElementById("online-name-title");
  const nameInp = document.getElementById("online-name");

  const triggerNameShake = () => {
    vibratePattern([25, 40, 25]);
    if (nameCard) {
      nameCard.classList.add("name-error-card");
      nameCard.classList.remove("shake-anim");
      void nameCard.offsetWidth;
      nameCard.classList.add("shake-anim");
    }
    if (nameTitle) {
      nameTitle.textContent = "👤 Введите ваше имя!";
      nameTitle.style.color = "var(--crimson)";
    }
    if (nameInp) nameInp.focus();
    setTimeout(() => {
      if (state.onlineName.trim().length === 0 && nameCard) {
        nameCard.classList.remove("shake-anim");
      }
    }, 400);
  };

  const requireOnlineName = () => {
    if (state.onlineName.trim().length > 0) return true;
    triggerNameShake();
    return false;
  };

  nameInp.oninput = (e) => {
    state.onlineName = e.target.value;
    localStorage.setItem("spy_online_name", state.onlineName.trim());
    if (state.onlineName.trim().length > 0 && nameCard) {
      nameCard.classList.remove("name-error-card", "shake-anim");
      if (nameTitle) {
        nameTitle.textContent = "👤 Ваше имя";
        nameTitle.style.color = "";
      }
    }
  };

  document.getElementById("btn-create-room").onclick = () => {
    if (requireOnlineName()) onlineCreateRoom();
  };
  document.getElementById("btn-toggle-join").onclick = () => {
    if (requireOnlineName()) {
      state.showJoinBox = !state.showJoinBox;
      renderOnlineHub();
    }
  };
  const codeInp = document.getElementById("online-code");
  if (codeInp) {
    codeInp.oninput = (e) => {
      state.joinCode = e.target.value.toUpperCase();
      e.target.value = state.joinCode;
      const joinBtn = document.getElementById("btn-join-room");
      if (joinBtn) joinBtn.disabled = state.onlineLoading || state.joinCode.trim().length < 4;
    };
  }
  const joinBtn = document.getElementById("btn-join-room");
  if (joinBtn) {
    joinBtn.onclick = () => {
      if (requireOnlineName()) onlineJoinRoom();
    };
  }
}

function renderOnlineRoom() {
  const r = state.onlineRoom;
  if (!r) return;
  const players = getOnlinePlayers(r);
  const isHost = r.hostId === state.myPlayerId;
  const isSpy = (r.spyIds || []).includes(state.myPlayerId);

  let bodyHtml = "";
  if (r.phase === "LOBBY") {
    const maxS = maxSpiesFor(Math.max(players.length, 3));
    bodyHtml = `
      <div class="glass-card gold clickable" id="copy-code-card" style="text-align:center;">
        <div class="eyebrow">Код комнаты</div>
        <div class="code-banner">${esc(r.code)}</div>
        <div style="font-size:13px;color:${state.copiedCode ? "var(--emerald)" : "var(--gold)"};">
          ${state.copiedCode ? "✓ Код скопирован!" : "📋 Нажмите, чтобы скопировать код"}
        </div>
      </div>

      <div class="glass-card">
        <div style="font-weight:700;margin-bottom:10px;">Игроки (${players.length})</div>
        ${players
          .map(
            (p, i) => `
          <div class="row-between" style="padding:6px 0;">
            <span>${i + 1}. ${esc(p.name)}</span>
            ${
              p.isHost
                ? `<span class="pill">ХОСТ</span>`
                : isHost
                  ? `<button class="back-btn" data-kick-id="${esc(p.id)}" title="Исключить" style="width:32px;height:32px;font-size:14px;color:var(--crimson);border-color:rgba(229,57,53,0.4);">✕</button>`
                  : ""
            }
          </div>
        `
          )
          .join("")}
      </div>

      ${(() => {
        const roBox = isHost ? "" : "readonly-host-box";
        const roCtrl = isHost ? "" : "readonly-host-controls";
        const lockBadge = isHost ? "" : `<span class="pill" style="font-size:10px;padding:3px 8px;color:var(--text-sec);border-color:rgba(255,255,255,0.2);">🔒 Только хост</span>`;
        const guestPoolIds = Array.isArray(r.hsPools) ? r.hsPools : [];
        const guestPoolsObj = {
          standard: guestPoolIds.includes("standard"),
          bg: guestPoolIds.includes("bg"),
          heroes: guestPoolIds.includes("heroes"),
        };
        return `
          <div class="glass-card ${roBox}">
            <div class="row-between" style="margin-bottom:10px;">
              <div style="font-weight:600;">Количество шпионов</div>
              ${lockBadge}
            </div>
            <div class="segmented ${roCtrl}">
              ${[1, 2, 3]
                .map(
                  (s) =>
                    `<button class="seg-btn ${r.spyCount === s ? "active" : ""}" data-ospy="${s}" ${!isHost || s > maxS ? "disabled" : ""}>${s}</button>`
                )
                .join("")}
            </div>
          </div>
          <div class="glass-card ${roBox}">
            <div class="row-between" style="margin-bottom:10px;">
              <div style="font-weight:600;">⏱ Таймер раунда</div>
              <div style="display:flex;align-items:center;gap:8px;">
                <div id="online-timer-label" style="color:var(--gold);font-weight:700;font-size:13px;">${formatTimerLabel(r.timerSeconds || 0)}</div>
                ${lockBadge}
              </div>
            </div>
            ${
              isHost
                ? `
                <div class="chips">
                  ${[0, 3, 5, 8, 10, 15]
                    .map(
                      (m) =>
                        `<button class="chip ${(r.timerSeconds || 0) === m * 60 ? "active" : ""}" data-otime="${m}">${m === 0 ? "Без таймера" : m + " мин"}</button>`
                    )
                    .join("")}
                </div>
                <div class="compact-time-row">
                  <span style="font-size:13px;color:var(--text-sec);">Своё время</span>
                  <div class="compact-time-boxes">
                    <div class="time-box">
                      <input id="online-custom-min" inputmode="numeric" maxlength="3" placeholder="00" value="${(r.timerSeconds || 0) > 0 && ![180, 300, 480, 600, 900].includes(r.timerSeconds) ? Math.floor(r.timerSeconds / 60) : ""}" />
                      <span>мин</span>
                    </div>
                    <span class="time-colon">:</span>
                    <div class="time-box">
                      <input id="online-custom-sec" inputmode="numeric" maxlength="2" placeholder="00" value="${(r.timerSeconds || 0) > 0 && ![180, 300, 480, 600, 900].includes(r.timerSeconds) ? String(r.timerSeconds % 60).padStart(2, "0") : ""}" />
                      <span>сек</span>
                    </div>
                  </div>
                </div>
              `
                : `<div class="chips ${roCtrl}">${[0, 3, 5, 8, 10, 15].map((m) => `<button class="chip ${(r.timerSeconds || 0) === m * 60 ? "active" : ""}" disabled>${m === 0 ? "Без таймера" : m + " мин"}</button>`).join("")}</div>`
            }
          </div>
          ${currentCat().isHearthstone ? renderHsPoolSelectorHtml(isHost ? state.hsPools : guestPoolsObj, !isHost) : ""}
          ${
            isHost
              ? `<button class="btn-gold" id="btn-online-start" ${players.length < 3 || (currentCat().isHearthstone && !hasAnyHsPool()) ? "disabled" : ""}>
                  ${currentCat().isHearthstone && !hasAnyHsPool() ? "Включите хотя бы один список" : players.length < 3 ? `Ожидание игроков (${players.length}/3)` : "▶ Начать раунд"}
                </button>`
              : `<div class="glass-card" style="text-align:center;color:var(--text-sec);">Ожидаем, пока организатор начнёт раунд...</div>`
          }
        `;
      })()}
    `;
  } else if (r.phase === "PLAYING") {
    const card = isSpy ? null : findCardById(r.cardId);
    const allies = isSpy
      ? players.filter((p) => (r.spyIds || []).includes(p.id) && p.id !== state.myPlayerId).map((p) => p.name)
      : [];
    const remSec = r.timerEndsAt > 0 ? Math.max(0, Math.floor((r.timerEndsAt - Date.now()) / 1000)) : 0;
    bodyHtml = `
      <div style="text-align:center;margin-bottom:14px;display:flex;flex-direction:column;align-items:center;gap:8px;">
        <span class="pill">ПЕРВЫМ ХОДИТ: ${esc(r.firstPlayerName)}</span>
        ${
          (r.timerSeconds || 0) > 0 && r.timerEndsAt > 0
            ? `<span class="pill ${remSec <= 60 ? "crimson" : ""}" id="online-live-timer">${remSec === 0 ? "ВРЕМЯ ВЫШЛО! 00:00" : `ТАЙМЕР: ${formatMMSS(remSec)}`}</span>`
            : ""
        }
      </div>
      <div class="flip-scene" id="online-flip-scene">
        <div class="flip-card ${state.onlineCardFlipped ? "flipped" : ""}" id="online-flip-card">
          <div class="flip-face flip-front">
            <span class="pill">СЕКРЕТНАЯ КАРТА</span>
            <div style="width:86px;height:86px;border-radius:50%;margin:24px 0;background:rgba(232,200,114,0.12);border:1.5px solid rgba(212,175,55,0.5);display:grid;place-items:center;font-size:34px;">👁</div>
            <div style="font-size:22px;font-weight:700;">Нажмите, чтобы открыть</div>
            <div style="font-size:13px;color:var(--text-sec);margin-top:8px;">Повторное нажатие скроет карту</div>
          </div>
          <div class="flip-face flip-back ${isSpy ? "spy" : ""}">
            <span class="pill ${isSpy ? "crimson" : ""}">${isSpy ? "ВЫ — ШПИОН" : "МИРНЫЙ ИГРОК"}</span>
            ${
              isSpy
                ? `
                <img class="spy-art-large" src="assets/spy.jpg" alt="Шпион" style="margin:18px 0 14px;" />
                <div style="font-size:26px;font-weight:900;color:var(--crimson);letter-spacing:2px;">ШПИОН</div>
                <div style="font-size:13px;color:var(--text-sec);margin-top:6px;">
                  ${allies.length ? `Напарник: ${esc(allies.join(", "))}<br/>` : ""}${currentCat().isClassicSpy ? "Слушайте подсказки и угадайте загаданную локацию!" : currentCat().isHearthstone ? "Слушайте подсказки и угадайте карту/героя Hearthstone!" : currentCat().hasElixir ? "Слушайте подсказки и угадайте карту Clash Royale!" : "Слушайте подсказки и угадайте персонажа Brawl Stars!"}
                </div>
              `
                : `
                ${card ? (card.emoji ? `<div class="loc-emoji-large">${esc(card.emoji)}</div>` : `<img class="card-art-large" src="${cardImgUrl(card)}" alt="${esc(card.name)}" style="margin:14px 0 12px;" />`) : ""}
                <div style="font-size:24px;font-weight:800;color:var(--gold);">${esc(r.cardName)}</div>
              `
            }
          </div>
        </div>
      </div>

      <button class="btn-gold" id="btn-online-vote" style="margin-top:18px;">🗳 Начать голосование</button>
      ${isSpy ? `<button class="btn-outline crimson" id="btn-online-guess" style="margin-top:10px;">🎯 Угадать карту (Шпион)</button>` : ""}
      <button class="btn-outline" id="btn-online-deck" style="margin-top:10px;">🃏 Открыть колоду</button>
      ${isHost ? `<button class="btn-outline" id="btn-online-reveal" style="margin-top:10px;">👁 Завершить и раскрыть карты</button>` : ""}
    `;
  } else if (r.phase === "VOTING") {
    const votes = r.votes || {};
    const votedCount = Object.keys(votes).length;
    const alreadyVoted = Boolean(votes[state.myPlayerId]);
    bodyHtml = `
      <div style="text-align:center;margin-bottom:14px;">
        <span class="pill">ГОЛОСОВАНИЕ (${votedCount}/${players.length})</span>
        <div style="font-size:16px;font-weight:600;margin-top:12px;">
          ${alreadyVoted ? "Ваш голос учтён. Ожидаем остальных..." : "Выберите подозреваемого:"}
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:10px;">
        ${players
          .filter((p) => p.id !== state.myPlayerId)
          .map(
            (p) =>
              `<button class="btn-outline" data-vote-id="${esc(p.id)}" ${alreadyVoted ? "disabled" : ""}>${esc(p.name)}</button>`
          )
          .join("")}
      </div>
      ${isHost ? `<button class="btn-gold" id="btn-online-end-vote" style="margin-top:18px;">Подвести итоги сейчас</button>` : ""}
    `;
  } else if (r.phase === "FINISHED") {
    const card = findCardById(r.cardId);
    const pillClass = r.winner === "civilians" ? "emerald" : r.winner === "spies" ? "crimson" : "";
    const banner =
      r.winner === "civilians" ? "ПОБЕДА МИРНЫХ" : r.winner === "spies" ? "ПОБЕДА ШПИОНОВ" : "РАУНД ЗАВЕРШЁН";
    const spyNames = players.filter((p) => (r.spyIds || []).includes(p.id)).map((p) => p.name);
    bodyHtml = `
      <div class="glass-card gold" style="text-align:center;padding:20px;">
        <span class="pill ${pillClass}">${banner}</span>
        <div style="margin:12px 0;font-size:15px;">${esc(r.reason)}</div>
        ${
          card
            ? card.emoji
              ? `<div class="loc-emoji-large">${esc(card.emoji)}</div>`
              : `<div style="margin:14px auto 12px;width:78%;max-width:280px;"><img src="${cardImgUrl(card)}" style="width:100%;aspect-ratio:${currentCat().isSquare ? "1/1" : "97/120"};object-fit:${currentCat().isSquare ? "cover" : "fill"};border-radius:18px;display:block;" /></div>`
            : ""
        }
        <div style="font-size:26px;font-weight:800;color:var(--gold);">${esc(r.cardName)}</div>
        ${spyNames.length ? `<div style="color:var(--crimson);font-weight:700;margin-top:8px;">Шпион(ы): ${esc(spyNames.join(", "))}</div>` : ""}
      </div>
      ${
        isHost
          ? `
          <button class="btn-gold" id="btn-online-restart">🔄 Новый раунд</button>
          <button class="btn-outline" id="btn-online-lobby" style="margin-top:10px;">Вернуться в лобби</button>
        `
          : `<div style="text-align:center;color:var(--text-sec);margin-top:12px;">Ожидаем решения организатора...</div>`
      }
    `;
  }

  appEl.innerHTML = `
    <div class="screen">
      <div class="topbar">
        <button class="back-btn" id="online-leave">←</button>
        <div>
          <div class="topbar-sub">${esc(r.roomName)}</div>
          <div class="topbar-title">Код: ${esc(r.code)}</div>
        </div>
      </div>
      ${bodyHtml}
      ${
        r.phase === "PLAYING" || r.phase === "VOTING"
          ? (() => {
              const hsHint = currentCat().isHearthstone ? formatHsPoolsShort(r.hsPools || currentHsPoolIds()) : "";
              return `<div class="ingame-settings-corner">⚙ Шпионов: ${r.spyCount || 1} • Таймер: ${formatTimerLabel(r.timerSeconds || 0)}${hsHint ? ` • ${hsHint}` : ""}</div>`;
            })()
          : ""
      }
    </div>
  `;

  document.getElementById("online-leave").onclick = () => {
    if (r.phase !== "LOBBY") {
      showExitConfirmModal(() => {
        onlineLeaveRoom();
        state.route = "start";
        render();
      });
    } else {
      onlineLeaveRoom();
    }
  };

  if (r.phase === "PLAYING" && r.timerEndsAt > 0) {
    startOnlineCountdownTick();
  }

  const copyCard = document.getElementById("copy-code-card");
  if (copyCard) {
    copyCard.onclick = async () => {
      try {
        await navigator.clipboard.writeText(r.code);
      } catch {}
      state.copiedCode = true;
      renderOnlineRoom();
    };
  }
  appEl.querySelectorAll("[data-ospy]").forEach((btn) => {
    btn.onclick = () => onlineSetSpies(Number(btn.dataset.ospy));
  });
  appEl.querySelectorAll("[data-otime]").forEach((btn) => {
    btn.onclick = () => {
      const sec = Number(btn.dataset.otime) * 60;
      onlineSetTimer(sec);
      renderOnlineRoom();
    };
  });
  const oMin = document.getElementById("online-custom-min");
  const oSec = document.getElementById("online-custom-sec");
  if (oMin && oSec) {
    const syncOnlineCustom = () => {
      const m = Math.min(120, Number(oMin.value || 0));
      const s = Math.min(59, Number(oSec.value || 0));
      const total = m * 60 + s;
      const lbl = document.getElementById("online-timer-label");
      if (lbl) lbl.textContent = formatTimerLabel(total);
      appEl.querySelectorAll("[data-otime]").forEach((b) => b.classList.remove("active"));
      onlineSetTimer(total);
    };
    oMin.oninput = () => {
      oMin.value = oMin.value.replace(/\D/g, "").slice(0, 3);
      syncOnlineCustom();
    };
    oSec.oninput = () => {
      let d = oSec.value.replace(/\D/g, "").slice(0, 2);
      if (d && Number(d) > 59) d = "59";
      oSec.value = d;
      syncOnlineCustom();
    };
  }
  appEl.querySelectorAll("[data-kick-id]").forEach((btn) => {
    btn.onclick = () => onlineKickPlayer(btn.dataset.kickId);
  });
  if (currentCat().isHearthstone && isHost && r.phase === "LOBBY") {
    bindHsPoolSelector(() => {
      onlineSetHsPools(currentHsPoolIds());
      renderOnlineRoom();
    });
  }
  const startBtn = document.getElementById("btn-online-start");
  if (startBtn) startBtn.onclick = () => onlineStartRound();

  const flipScene = document.getElementById("online-flip-scene");
  if (flipScene) {
    flipScene.onclick = () => {
      state.onlineCardFlipped = !state.onlineCardFlipped;
      vibratePattern(20);
      playCardFlip();
      document.getElementById("online-flip-card").classList.toggle("flipped", state.onlineCardFlipped);
    };
  }
  const voteBtn = document.getElementById("btn-online-vote");
  if (voteBtn) voteBtn.onclick = () => onlineStartVoting();

  const guessBtn = document.getElementById("btn-online-guess");
  if (guessBtn) guessBtn.onclick = () => openSpyGuessModal();

  const deckBtn = document.getElementById("btn-online-deck");
  if (deckBtn) deckBtn.onclick = () => openDeckOverlay();

  const revealBtn = document.getElementById("btn-online-reveal");
  if (revealBtn) revealBtn.onclick = () => onlineRevealAll();

  appEl.querySelectorAll("[data-vote-id]").forEach((btn) => {
    btn.onclick = () => onlineCastVote(btn.dataset.voteId);
  });
  const endVoteBtn = document.getElementById("btn-online-end-vote");
  if (endVoteBtn) endVoteBtn.onclick = () => onlineFinalizeVoting();

  const restartBtn = document.getElementById("btn-online-restart");
  if (restartBtn) restartBtn.onclick = () => onlineStartRound();

  const lobbyBtn = document.getElementById("btn-online-lobby");
  if (lobbyBtn) lobbyBtn.onclick = () => onlineBackToLobby();
}

function renderDeck() {
  const cat = currentCat();
  const total = cat.isHearthstone ? activeHsDeckCards().length : activeCards().length;
  if (!cat.isHearthstone && !cat.sortModes.some((m) => m.id === state.deckSort)) state.deckSort = "name";
  const list = getSortedDeckCards(state.deckSearch, state.deckSort, state.hsFilter, state.hsPoolTab);
  const countWord = cat.isHearthstone && state.hsPoolTab === "heroes" ? "героев" : cat.itemWord;
  const activeTags = collectActiveFilterTags(state.hsPoolTab, state.classicGroup, () => renderDeck());
  const filterOrSortHtml = cat.isClassicSpy
    ? renderClassicCatBarHtml("locg-deck-bar", state.classicGroup)
    : !cat.isHearthstone
      ? renderSortButtonsHtml(cat.sortModes, state.deckSort, "dsort")
      : state.hsPoolTab === "bg"
        ? renderBgFilterBarHtml("bgf-deck-bar")
        : state.hsPoolTab === "heroes"
          ? renderHeroFilterBarHtml("hf-deck-bar")
          : renderHsFilterBarHtml(state.hsFilter, "hsf-deck-bar");

  appEl.innerHTML = `
    <div class="screen">
      <div class="topbar">
        <button class="back-btn" id="deck-back">←</button>
        <div>
          <div class="topbar-sub" id="deck-count">${list.length} из ${total} ${countWord}</div>
          <div class="topbar-title">${esc(cat.deckTitle)}</div>
        </div>
      </div>
      ${cat.isHearthstone ? renderHsSubTabsHtml("hstab-deck-bar") : ""}
      <input class="input" id="deck-search" placeholder="${esc(cat.searchPlaceholder)}" value="${esc(state.deckSearch)}" />
      ${filterOrSortHtml}
      ${renderActiveFiltersStripHtml(activeTags, "deck-active-filters")}
      ${
        list.length === 0
          ? `<div id="deck-empty" style="text-align:center;color:var(--gold);font-weight:700;padding:48px 16px;">Нет карт по вашим фильтрам</div>`
          : ""
      }
      <div class="deck-grid ${cat.isHearthstone ? "hs-grid" : ""}" id="deck-grid"></div>
    </div>
  `;

  document.getElementById("deck-back").onclick = () => {
    state.route = "home";
    render();
  };

  bindActiveFiltersStrip("deck-active-filters", activeTags);
  const gridEl = document.getElementById("deck-grid");
  mountSmartDeckGrid(gridEl, list, null);
  mountDeckScrollHelpers({ scrollContainer: null, hostParent: document.body, tags: activeTags, requireConfirm: false });
  const countEl = document.getElementById("deck-count");
  const applyDeckUpdate = () => {
    const sorted = getSortedDeckCards(state.deckSearch, state.deckSort, state.hsFilter, state.hsPoolTab);
    if (countEl) countEl.textContent = `${sorted.length} из ${total} ${countWord}`;
    if (cat.isHearthstone) {
      const existingEmpty = document.getElementById("deck-empty");
      if (sorted.length === 0 && !existingEmpty) {
        const div = document.createElement("div");
        div.id = "deck-empty";
        div.style.cssText = "text-align:center;color:var(--gold);font-weight:700;padding:48px 16px;";
        div.textContent = "Нет карт по вашим фильтрам";
        gridEl.parentElement.insertBefore(div, gridEl);
      } else if (sorted.length > 0 && existingEmpty) {
        existingEmpty.remove();
      }
    }
    flipReorderDeckGrid(gridEl, sorted, state.deckSort);
  };

  document.getElementById("deck-search").oninput = (e) => {
    state.deckSearch = e.target.value;
    applyDeckUpdate();
  };

  if (cat.isClassicSpy) {
    const locBar = document.getElementById("locg-deck-bar");
    if (locBar) {
      locBar.onclick = (e) => {
        const btn = e.target.closest("[data-locg]");
        if (!btn) return;
        const g = btn.dataset.locg || null;
        state.classicGroup = state.classicGroup === g ? null : g;
        renderDeck();
      };
    }
  } else if (cat.isHearthstone) {
    document.getElementById("hstab-deck-bar").onclick = (e) => {
      const btn = e.target.closest("[data-hstab]");
      if (!btn) return;
      state.hsPoolTab = btn.dataset.hstab;
      renderDeck();
    };
    const bar = document.getElementById("hsf-deck-bar");
    if (bar) {
      bar.onclick = (e) => {
        const btn = e.target.closest("[data-hsf]");
        if (!btn) return;
        const g = btn.dataset.hsf;
        if (g === "all") {
          resetHsFilter();
          renderDeck();
        } else {
          openHsFilterModal(g, state.hsFilter, () => renderDeck());
        }
      };
    }
    const bgBar = document.getElementById("bgf-deck-bar");
    if (bgBar) {
      bgBar.onclick = (e) => {
        const btn = e.target.closest("[data-bgf]");
        if (!btn) return;
        const g = btn.dataset.bgf;
        if (g === "all") {
          resetBgFilter();
          renderDeck();
        } else if (g === "power") {
          openBgPowerModal(() => renderDeck());
        } else if (g === "tavern") {
          openBgTavernModal(() => renderDeck());
        } else {
          openBgFilterModal(g, () => renderDeck());
        }
      };
    }
    const hBar = document.getElementById("hf-deck-bar");
    if (hBar) {
      hBar.onclick = (e) => {
        const btn = e.target.closest("[data-hf]");
        if (!btn) return;
        if (btn.dataset.hf === "all") {
          state.heroArmorFilter.clear();
          renderDeck();
        } else {
          openHeroArmorModal(() => renderDeck());
        }
      };
    }
  } else {
    document.getElementById("dsort-bar").onclick = (e) => {
      const btn = e.target.closest("[data-dsort]");
      if (!btn) return;
      state.deckSort = btn.dataset.dsort;
      document.querySelectorAll("#dsort-bar .seg-btn").forEach((b) =>
        b.classList.toggle("active", b.dataset.dsort === state.deckSort)
      );
      applyDeckUpdate();
    };
  }

  gridEl.onclick = (e) => {
    const item = e.target.closest(".deck-item");
    if (!item) return;
    const card = findCardById(item.dataset.cardId);
    if (card) showCardPreviewModal(card);
  };
}

function renderRules() {
  const cat = currentCat();
  const isClassic = cat.id === "classic_spy";
  const isBrawl = cat.id === "brawl_stars";
  const isHs = cat.id === "hearthstone";
  const blocks = isClassic
    ? [
        [
          "Шаг 01",
          "Раздача локаций",
          "Все мирные игроки получают одну и ту же секретную локацию (из более чем 200 мест). Шпион локацию не знает и должен скрывать это.",
        ],
        [
          "Шаг 02",
          "Вопросы и намёки",
          "Игроки по очереди задают вопросы о локации: какая там одежда, чем люди занимаются, какие звуки слышны, дорого ли туда попасть, в помещении это или на улице. Называть место напрямую нельзя!",
        ],
        [
          "Шаг 03",
          "Победа мирных",
          "Вычислите шпиона по странным или слишком общим ответам и проголосуйте против него.",
        ],
        [
          "Шаг 04",
          "Победа шпиона",
          "Не выдайте себя на голосовании ИЛИ в любой момент рискните и точно назовите загаданную локацию из списка.",
        ],
      ]
    : isHs
    ? [
        [
          "Шаг 01",
          "Раздача карт Hearthstone",
          "Все мирные игроки получают одну и ту же карту Hearthstone. Шпион карту не знает и должен скрывать это.",
        ],
        [
          "Шаг 02",
          "Вопросы и намёки",
          "Игроки по очереди задают вопросы о карте: класс (Маг, Воин, Общая и т. д.), тип (существо, заклинание, оружие, область или герой), стоимость маны, редкость, набор или механика (Боевой клич, Предсмертный хрип, Провокация). Называть карту напрямую нельзя!",
        ],
        [
          "Шаг 03",
          "Победа мирных",
          "Вычислите шпиона по неточным ответам и проголосуйте против него.",
        ],
        [
          "Шаг 04",
          "Победа шпиона",
          "Не выдайте себя на голосовании ИЛИ в любой момент рискните и выберите точную загаданную карту Hearthstone с помощью фильтров.",
        ],
      ]
    : isBrawl
    ? [
        [
          "Шаг 01",
          "Раздача бойцов",
          "Все мирные игроки получают одного и того же бойца Brawl Stars. Шпион бойца не знает и должен скрывать это.",
        ],
        [
          "Шаг 02",
          "Вопросы и намёки",
          "Игроки по очереди задают вопросы о персонаже: класс (Метатель, Стрелок, Урон, Контроль, Помощник, Убийца или Танк), редкость, дальность атаки, Супер (ульта), гаджеты, звёздные силы или лучшие режимы. Называть имя бойца напрямую нельзя!",
        ],
        [
          "Шаг 03",
          "Победа мирных",
          "Вычислите шпиона по неточным или слишком общим ответам и проголосуйте против него.",
        ],
        [
          "Шаг 04",
          "Победа шпиона",
          "Останьтесь незамеченным на голосовании ИЛИ рискните в любой момент и точно угадайте загаданного бойца Brawl Stars из списка персонажей.",
        ],
      ]
    : [
        [
          "Шаг 01",
          "Раздача карт",
          "Все мирные игроки получают фото одной и той же карты Clash Royale. Шпион карту не знает и должен маскироваться.",
        ],
        [
          "Шаг 02",
          "Вопросы и подсказки",
          "Задавайте вопросы о карте: стоимость эликсира, редкость, тип (воин, здание или заклинание), воздух/земля, эволюция или герой, контр-карты. Называть карту напрямую нельзя!",
        ],
        [
          "Шаг 03",
          "Победа мирных",
          "Вычислите шпиона по расплывчатым ответам и проголосуйте против него.",
        ],
        [
          "Шаг 04",
          "Победа шпиона",
          "Не выдайте себя на голосовании ИЛИ в любой момент рискните и назовите точную загаданную карту Clash Royale.",
        ],
      ];

  appEl.innerHTML = `
    <div class="screen">
      <div class="topbar">
        <button class="back-btn" id="rules-back">←</button>
        <div>
          <div class="topbar-sub">Шпион: ${esc(cat.title)}</div>
          <div class="topbar-title">Правила игры</div>
        </div>
      </div>

      ${blocks
        .map(
          ([step, title, body]) => `
        <div class="glass-card gold">
          <div class="eyebrow">${step}</div>
          <div style="font-size:18px;font-weight:700;margin-bottom:6px;">${title}</div>
          <div style="color:var(--text-sec);line-height:1.45;">${body}</div>
        </div>
      `
        )
        .join("")}
    </div>
  `;
  document.getElementById("rules-back").onclick = () => {
    state.route = "home";
    render();
  };
}

async function init() {
  initMafiaModule({
    overlayRoot,
    render,
    getRoute: () => state.route,
    setRoute: (r) => { state.route = r; },
    getPlayerName: () => state.onlineName,
    savePlayerName: (n) => {
      state.onlineName = n;
      localStorage.setItem("spy_online_name", n.trim());
    },
    vibratePattern,
    vibrateRoundStart,
    vibrateRoundEnd,
    playGameStart,
    playVictory,
    playDefeat,
    showExitConfirmModal,
  });
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
  try {
    const [locRes, crRes, bsRes, hsRes, bgRes, heroRes] = await Promise.all([
      fetch("assets/classic_spy.json"),
      fetch("assets/cards.json"),
      fetch("assets/brawlers.json"),
      fetch("assets/hearthstone.json"),
      fetch("assets/hs_bg.json"),
      fetch("assets/hs_heroes.json"),
    ]);
    const loc = await locRes.json();
    const cr = await crRes.json();
    const bs = await bsRes.json();
    const hs = await hsRes.json();
    const bg = await bgRes.json();
    const heroes = await heroRes.json();
    state.cardsByCat.classic_spy = loc.map((c) => ({ ...c, _folder: "" }));
    state.cardsByCat.clash_royale = cr.map((c) => ({ ...c, _folder: "cards" }));
    state.cardsByCat.brawl_stars = bs.map((c) => ({ ...c, _folder: "brawlers" }));
    state.cardsByCat.hearthstone = hs.map((c) => ({ ...c, _folder: "hs_cards" }));
    state.cardsByCat.hs_bg = bg.map((c) => ({ ...c, _folder: "hs_bg" }));
    state.cardsByCat.hs_heroes = heroes.map((c) => ({ ...c, _folder: "hs_heroes" }));
  } catch {
    state.cardsByCat.classic_spy = [];
    state.cardsByCat.clash_royale = [];
    state.cardsByCat.brawl_stars = [];
    state.cardsByCat.hearthstone = [];
    state.cardsByCat.hs_bg = [];
    state.cardsByCat.hs_heroes = [];
  }
  render();
}

init();
