const FIREBASE_DB_URL = "https://clash-royale-spy-default-rtdb.firebaseio.com";
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const MAFIA_ROLES = {
  host_mod: { id: "host_mod", title: "Ведущий", emoji: "🎩", color: "#e8c872", desc: "Видит роли, управляет ночью, днём и голосованием" },
  mafia: { id: "mafia", title: "Мафия", emoji: "🔫", color: "#e53935", desc: "Ночью выбирает жертву вместе с напарниками" },
  commissar: { id: "commissar", title: "Комиссар", emoji: "🕵️", color: "#42a5f5", desc: "Ночью проверяет одного игрока: мафия он или нет" },
  doctor: { id: "doctor", title: "Доктор", emoji: "🩺", color: "#2ecc71", desc: "Ночью спасает игрока (нельзя себя в 1-ю ночь и 2 раза подряд одного)" },
  butterfly: { id: "butterfly", title: "Ночная бабочка", emoji: "🦋", color: "#e066ff", desc: "Забирает игрока: защита и алиби на день (нельзя к себе и 2 раза подряд)" },
  maniac: { id: "maniac", title: "Маньяк", emoji: "🔪", color: "#ff9800", desc: "Играет сам за себя, ночью может убить любого, даже мафию" },
  civilian: { id: "civilian", title: "Мирный", emoji: "🧑", color: "#9a9aaa", desc: "Днём ищет мафию и маньяка и голосует на изгнании" },
};

const NIGHT_ORDER = ["commissar", "mafia", "doctor", "butterfly", "maniac"];
const ASSIGNABLE_ROLES = ["mafia", "commissar", "doctor", "butterfly", "maniac", "civilian"];

function esc(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function genCode() {
  let s = "";
  for (let i = 0; i < 6; i++) s += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return s;
}

function genId() {
  return "mw_" + Math.random().toString(36).slice(2, 10);
}

async function fbReq(method, path, body = null) {
  const res = await fetch(`${FIREBASE_DB_URL}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body !== null ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export function rolesForPlayerCount(count) {
  const n = Math.max(4, count);
  const res = ["host_mod", "mafia", "commissar", "civilian"];
  if (n >= 5) res.push("doctor");
  if (n >= 6) res.push("butterfly");
  if (n >= 7) res.push("maniac");
  for (let k = 8; k <= n; k++) {
    res.push(k % 3 === 0 ? "mafia" : "civilian");
  }
  return res;
}

function sortedPlayersOf(room) {
  return Object.values(room?.players || {}).sort((a, b) => {
    if (Boolean(a.isHost) !== Boolean(b.isHost)) return a.isHost ? -1 : 1;
    return (a.name || "").localeCompare(b.name || "", "ru");
  });
}

function nextAliveNightRole(room, afterRole) {
  const startIdx = !afterRole ? 0 : NIGHT_ORDER.indexOf(afterRole) + 1;
  const players = Object.values(room.players || {});
  for (let i = startIdx; i < NIGHT_ORDER.length; i++) {
    const rid = NIGHT_ORDER[i];
    if (players.some((p) => p.alive && p.role === rid)) return rid;
  }
  return "";
}

function disabledReasonForTarget(room, actor, target) {
  if (!target.alive || target.id === room.moderatorId) return "Недоступен";
  switch (actor.role) {
    case "commissar":
      return target.id === actor.id ? "Нельзя проверить себя" : null;
    case "doctor":
      if ((room.nightNumber || 1) <= 1 && target.id === actor.id) return "Нельзя лечить себя в 1-ю ночь";
      if (room.lastDoctorTarget && room.lastDoctorTarget === target.id) return "Лечили прошлой ночью";
      return null;
    case "butterfly":
      if (target.id === actor.id) return "Нельзя к себе";
      if (room.lastButterflyTarget && room.lastButterflyTarget === target.id) return "Были прошлой ночью";
      return null;
    case "maniac":
      return target.id === actor.id ? "Нельзя убить себя" : null;
    default:
      return null;
  }
}

function actionFeedback(roleId, target) {
  switch (roleId) {
    case "commissar":
      return target.role === "mafia"
        ? { text: `Ведущий: ${target.name} — МАФИЯ!`, color: "red" }
        : { text: `Ведущий: ${target.name} — НЕ мафия.`, color: "green" };
    case "mafia":
      return { text: `Вы (Мафия) выбрали целью игрока ${target.name}`, color: "red" };
    case "doctor":
      return { text: `Вы (Доктор) вылечили игрока ${target.name}`, color: "green" };
    case "butterfly":
      return { text: `Вы (Ночная бабочка) провели ночь с игроком ${target.name}`, color: "gold" };
    case "maniac":
      return { text: `Вы (Маньяк) атаковали игрока ${target.name}`, color: "red" };
    default:
      return { text: "Выбор подтверждён", color: "gold" };
  }
}

function checkWinner(room) {
  const aliveActive = Object.values(room.players || {}).filter(
    (p) => p.alive && p.id !== room.moderatorId && p.role !== "host_mod"
  );
  const aliveMafia = aliveActive.filter((p) => p.role === "mafia").length;
  const aliveManiac = aliveActive.filter((p) => p.role === "maniac").length;
  const aliveNonMafia = aliveActive.length - aliveMafia;

  if (aliveActive.length === 2 && aliveMafia === 1 && aliveManiac === 1) {
    return {
      ...room,
      phase: "MODERATOR_DECISION",
      winner: "",
      winnerReason: "Мафия и Маньяк остались 1 на 1! Ведущий выбирает победителя.",
    };
  }
  if (aliveMafia > 0 && aliveMafia >= aliveNonMafia) {
    return {
      ...room,
      phase: "FINISHED",
      winner: "mafia",
      winnerReason: "Мафия сравнялась по численности с остальными игроками и захватила город!",
    };
  }
  if (aliveMafia === 0 && aliveManiac === 0) {
    return {
      ...room,
      phase: "FINISHED",
      winner: "civilians",
      winnerReason: "Вся мафия и маньяк обезврежены! Город спит спокойно.",
    };
  }
  if (aliveMafia === 0 && aliveManiac > 0 && aliveActive.length - aliveManiac <= 1) {
    return {
      ...room,
      phase: "FINISHED",
      winner: "maniac",
      winnerReason: "Мафия повержена, а в живых не осталось сил остановить Маньяка — Маньяк победил!",
    };
  }
  return room;
}

function resolveNight(room) {
  const players = {};
  Object.entries(room.players || {}).forEach(([k, v]) => {
    players[k] = { ...v };
  });
  const pName = (id) => players[id]?.name || "?";
  const pNameRole = (id) => {
    const pl = players[id];
    if (!pl) return "?";
    const rt = (MAFIA_ROLES[pl.role] || MAFIA_ROLES.civilian).title;
    return `${pl.name} (${rt})`;
  };
  const lines = [];
  const publicLines = [];
  const killedSet = new Set();

  const docTarget = room.nightDoctorTarget || "";
  const docActor = room.nightDoctorActor || "";
  const butTarget = room.nightButterflyTarget || "";
  const butActor = room.nightButterflyActor || "";
  const mafTarget = room.nightMafiaTarget || "";
  const manTarget = room.nightManiacTarget || "";
  const manActor = room.nightManiacActor || "";
  let doctorSaved = false;

  if (room.nightCommissarTarget && room.nightCommissarActor) {
    const isMaf = players[room.nightCommissarTarget]?.role === "mafia";
    lines.push({
      text: `Этой ночью комиссар (${pName(room.nightCommissarActor)}) проверил игрока ${pNameRole(room.nightCommissarTarget)} и он ${isMaf ? "оказался мафией" : "не оказался мафией"}`,
      color: isMaf ? "bright_green" : "gray",
    });
    publicLines.push({
      text: "Комиссар совершил проверку",
      color: "gray",
    });
  }

  if (mafTarget) {
    const mafIds = Array.isArray(room.nightMafiaActors) && room.nightMafiaActors.length
      ? room.nightMafiaActors
      : Object.values(players).filter((p) => p.alive && p.role === "mafia").map((p) => p.id);
    const mafNames = mafIds.map(pName);
    const verb = mafNames.length > 1 ? "убили" : "убил";
    lines.push({
      text: `Мафия (${mafNames.join(", ")}) ${verb} игрока ${pNameRole(mafTarget)}`,
      color: "red",
    });
    if (docTarget && mafTarget === docTarget) {
      doctorSaved = true;
      lines.push({
        text: `Но доктор (${pName(docActor)}) вылечил игрока ${pNameRole(mafTarget)}, поэтому он остался жив`,
        color: "green",
      });
      publicLines.push({
        text: "Мафия атаковала, но Доктор спас жертву",
        color: "green",
      });
    } else if (butTarget && mafTarget === butTarget) {
      lines.push({
        text: `Но ночная бабочка (${pName(butActor)}) забрала игрока ${pNameRole(mafTarget)}, поэтому он остался жив`,
        color: "white",
      });
      publicLines.push({
        text: "Мафия атаковала, но Ночная бабочка спасла жертву",
        color: "white",
      });
    } else {
      killedSet.add(mafTarget);
      publicLines.push({
        text: `Мафия совершила убийство (выбыл: ${pName(mafTarget)})`,
        color: "red",
      });
    }
  }

  if (manTarget && manActor) {
    lines.push({
      text: `Маньяк (${pName(manActor)}) убил игрока ${pNameRole(manTarget)}`,
      color: "red",
    });
    const targetIsMafia = players[manTarget]?.role === "mafia";
    const protectedByBut = butTarget && manTarget === butTarget && !targetIsMafia;
    if (docTarget && manTarget === docTarget) {
      doctorSaved = true;
      lines.push({
        text: `Но доктор (${pName(docActor)}) вылечил игрока ${pNameRole(manTarget)}, поэтому он остался жив`,
        color: "green",
      });
      publicLines.push({
        text: "Маньяк атаковал, но Доктор спас жертву",
        color: "green",
      });
    } else if (protectedByBut) {
      lines.push({
        text: `Но ночная бабочка (${pName(butActor)}) забрала игрока ${pNameRole(manTarget)}, поэтому он остался жив`,
        color: "white",
      });
      publicLines.push({
        text: "Маньяк атаковал, но Ночная бабочка спасла жертву",
        color: "white",
      });
    } else {
      killedSet.add(manTarget);
      publicLines.push({
        text: `Маньяк совершил убийство (выбыл: ${pName(manTarget)})`,
        color: "red",
      });
    }
  }

  if (docTarget && docActor && !doctorSaved) {
    lines.push({
      text: `Доктор (${pName(docActor)}) вылечил игрока ${pNameRole(docTarget)}`,
      color: "white",
    });
    publicLines.push({
      text: "Доктор вылечил игрока",
      color: "white",
    });
  }

  if (butTarget && butActor) {
    lines.push({
      text: `Ночная бабочка (${pName(butActor)}) провела ночь с игроком ${pNameRole(butTarget)}`,
      color: "white",
    });
    publicLines.push({
      text: "Ночная бабочка провела ночь с игроком",
      color: "white",
    });
  }

  killedSet.forEach((kid) => {
    if (players[kid]) players[kid].alive = false;
  });

  const revealMode = room.revealOnElimination || "choice";
  const nextRevealed = { ...(room.revealedRoles || {}) };
  if (revealMode === "auto") {
    killedSet.forEach((kid) => {
      if (players[kid]?.role) nextRevealed[kid] = players[kid].role;
    });
  }

  const alibiId = butTarget && players[butTarget]?.alive ? butTarget : "";
  const prevHistory = Array.isArray(room.history) ? room.history : [];
  const nextRoom = {
    ...room,
    phase: "NIGHT_SUMMARY",
    players,
    revealedRoles: nextRevealed,
    activeNightRole: "",
    pendingTargets: {},
    confirmedTargets: {},
    lastDoctorTarget: docTarget,
    lastButterflyTarget: butTarget,
    alibiPlayerId: alibiId,
    history: [...prevHistory, { nightNumber: room.nightNumber, lines, publicLines, killedIds: [...killedSet] }],
    updatedAt: Date.now(),
  };
  return checkWinner(nextRoom);
}

function buildVotingQueue(room) {
  return Object.values(room.players || {})
    .filter((p) => p.alive && p.id !== room.moderatorId && p.role !== "host_mod" && p.id !== room.alibiPlayerId)
    .sort((a, b) => (a.name || "").localeCompare(b.name || "", "ru"))
    .map((p) => p.id);
}

function resolveDayVotes(room) {
  const votes = room.dayVotes || {};
  let skipCount = 0;
  const counts = {};
  Object.values(votes).forEach((v) => {
    if (v === "SKIP") skipCount++;
    else counts[v] = (counts[v] || 0) + 1;
  });
  const entries = Object.entries(counts);
  if (!entries.length) {
    return {
      ...room,
      phase: "DAY_DONE",
      exiledPlayerId: "",
      tieCandidates: [],
      dayBanner: "Игроки пропустили голосование — никто не изгнан.",
      updatedAt: Date.now(),
    };
  }
  const maxVotes = Math.max(...entries.map((e) => e[1]));
  const leaders = entries.filter((e) => e[1] === maxVotes).map((e) => e[0]);

  if (leaders.length > 1) {
    const names = leaders.map((id) => room.players?.[id]?.name || "?").join(", ");
    return {
      ...room,
      phase: "VOTE_TIE",
      exiledPlayerId: "",
      tieCandidates: leaders,
      dayBanner: `Ничья по голосам (${names} — по ${maxVotes}). Никто не выбывает, либо ведущий может провести переголосование.`,
      updatedAt: Date.now(),
    };
  }
  if (skipCount >= maxVotes) {
    return {
      ...room,
      phase: "DAY_DONE",
      exiledPlayerId: "",
      tieCandidates: [],
      dayBanner: `Большинство проголосовало «Пропустить» (${skipCount} против ${maxVotes}) — никто не изгнан.`,
      updatedAt: Date.now(),
    };
  }
  const exiledId = leaders[0];
  const players = { ...(room.players || {}) };
  if (players[exiledId]) players[exiledId] = { ...players[exiledId], alive: false };
  const exiledName = players[exiledId]?.name || "?";
  const revealMode = room.revealOnElimination || "choice";
  if (revealMode === "auto") {
    const rev = { ...(room.revealedRoles || {}) };
    if (players[exiledId]?.role) rev[exiledId] = players[exiledId].role;
    return checkWinner({
      ...room,
      phase: "DAY_DONE",
      players,
      revealedRoles: rev,
      exiledPlayerId: exiledId,
      tieCandidates: [],
      dayBanner: `По итогам голосования город изгоняет игрока ${exiledName} (${maxVotes} гол.).`,
      updatedAt: Date.now(),
    });
  }
  if (revealMode === "never") {
    return checkWinner({
      ...room,
      phase: "DAY_DONE",
      players,
      exiledPlayerId: exiledId,
      tieCandidates: [],
      dayBanner: `По итогам голосования город изгоняет игрока ${exiledName} (${maxVotes} гол.). Роль остаётся скрытой.`,
      updatedAt: Date.now(),
    });
  }
  return {
    ...room,
    phase: "EXILE_CHOICE",
    players,
    exiledPlayerId: exiledId,
    tieCandidates: [],
    dayBanner: `По итогам голосования город изгоняет игрока ${exiledName} (${maxVotes} гол.).`,
    updatedAt: Date.now(),
  };
}

function summaryLineHex(c) {
  switch (c) {
    case "bright_green": return "#4ade80";
    case "green": return "#2ecc71";
    case "red": return "#ff4d5a";
    case "gray": return "#9a9aaa";
    default: return "#f5f5f7";
  }
}

export const mafiaState = {
  room: null,
  myId: "",
  error: "",
  loading: false,
  showJoinBox: false,
  joinCode: "",
  copiedCode: false,
  pollTimer: null,
  pollActive: false,
  inFlightWrites: 0,
  manualMode: false,
  manualAssignments: {},
};

let deps = null;
export function initMafiaModule(d) {
  deps = d;
}

function renderHostApp() {
  deps?.render?.();
}

function nextTs(prev) {
  return Math.max(Date.now(), (prev || 0) + 1);
}

function stopPoll() {
  mafiaState.pollActive = false;
  if (mafiaState.pollTimer) {
    clearTimeout(mafiaState.pollTimer);
    mafiaState.pollTimer = null;
  }
}

function handleMafiaPhaseAudio(prevPhase, nextRoom) {
  if (!nextRoom || prevPhase === nextRoom.phase) return;
  if (nextRoom.phase === "ROLE_REVEAL") {
    deps?.playGameStart?.();
  } else if (nextRoom.phase === "NIGHT" || nextRoom.phase === "DAY") {
    deps?.vibrateRoundStart?.();
    if (nextRoom.phase === "NIGHT" && nextRoom.nightNumber === 1) {
      deps?.playGameStart?.();
    }
  } else if (nextRoom.phase === "FINISHED") {
    deps?.vibrateRoundEnd?.();
    const myId = mafiaState.myId;
    const myRole = nextRoom.players?.[myId]?.role;
    const iAmMod = nextRoom.moderatorId === myId;
    const iWon =
      iAmMod
        ? true
        : nextRoom.winner === "mafia"
          ? myRole === "mafia"
          : nextRoom.winner === "maniac"
            ? myRole === "maniac"
            : nextRoom.winner === "civilians"
              ? myRole !== "mafia" && myRole !== "maniac"
              : true;
    if (iWon) deps?.playVictory?.();
    else deps?.playDefeat?.();
  }
}

async function putMafiaRoom(room) {
  const prevPhase = mafiaState.room?.phase;
  const stamped = { ...room, updatedAt: nextTs(mafiaState.room?.updatedAt) };
  mafiaState.inFlightWrites += 1;
  mafiaState.room = stamped;
  handleMafiaPhaseAudio(prevPhase, stamped);
  renderHostApp();
  try {
    await fbReq("PUT", `/rooms/mafia_${stamped.code}.json`, stamped);
  } finally {
    mafiaState.inFlightWrites = Math.max(0, mafiaState.inFlightWrites - 1);
  }
}

function startPoll(code) {
  stopPoll();
  mafiaState.pollActive = true;
  const tick = async () => {
    if (!mafiaState.pollActive || deps.getRoute() !== "mafia_room") {
      stopPoll();
      return;
    }
    if (mafiaState.inFlightWrites === 0) {
      const writeSeqAtStart = mafiaState.inFlightWrites;
      try {
        const latest = await fbReq("GET", `/rooms/mafia_${code}.json`);
        if (!mafiaState.pollActive || mafiaState.inFlightWrites > 0 || writeSeqAtStart > 0) {
          // Игнорируем ответ, если за время GET пошла наша запись — 0 откатов кадров!
        } else if (!latest) {
          stopPoll();
          mafiaState.room = null;
          mafiaState.error = "Организатор закрыл комнату.";
          deps.setRoute("mafia_hub");
          renderHostApp();
          return;
        } else if (mafiaState.myId && mafiaState.myId !== latest.hostId && !latest.players?.[mafiaState.myId]) {
          stopPoll();
          mafiaState.room = null;
          mafiaState.error = "Вы были исключены из комнаты организатором.";
          deps.setRoute("mafia_hub");
          renderHostApp();
          return;
        } else {
          const prev = mafiaState.room;
          // Защита от устаревших снимков: никогда не откатываемся на меньший updatedAt!
          if (!prev || (latest.updatedAt || 0) >= (prev.updatedAt || 0)) {
            const changed = !prev || JSON.stringify(prev) !== JSON.stringify(latest);
            if (prev && prev.phase !== latest.phase) {
              handleMafiaPhaseAudio(prev.phase, latest);
            }
            mafiaState.room = latest;
            if (changed) renderHostApp();
          }
        }
      } catch {}
    }
    if (mafiaState.pollActive) {
      mafiaState.pollTimer = setTimeout(tick, 900);
    }
  };
  mafiaState.pollTimer = setTimeout(tick, 900);
}

async function mafiaCreateRoom() {
  const name = deps.getPlayerName().trim();
  if (!name) return;
  deps.savePlayerName(name);
  mafiaState.error = "";
  mafiaState.loading = true;
  renderHostApp();

  const pid = genId();
  const code = genCode();
  const room = {
    code,
    hostId: pid,
    roomName: `Мафия • ${name}`,
    phase: "LOBBY",
    hostIsModerator: false,
    revealOnElimination: "choice",
    manualRoles: false,
    moderatorId: "",
    players: { [pid]: { id: pid, name, isHost: true, role: "", alive: true } },
    nightNumber: 0,
    activeNightRole: "",
    pendingTargets: {},
    confirmedTargets: {},
    history: [],
    dayNumber: 0,
    turnQueue: [],
    turnIndex: 0,
    nominees: [],
    dayVotes: {},
    tieCandidates: [],
    exiledPlayerId: "",
    dayBanner: "",
    revealedRoles: {},
    winner: "",
    winnerReason: "",
    updatedAt: Date.now(),
  };
  try {
    await fbReq("PUT", `/rooms/mafia_${code}.json`, room);
    mafiaState.myId = pid;
    mafiaState.room = room;
    mafiaState.copiedCode = false;
    deps.setRoute("mafia_room");
    startPoll(code);
  } catch (e) {
    mafiaState.error = `Не удалось создать комнату: ${e.message}`;
  } finally {
    mafiaState.loading = false;
    renderHostApp();
  }
}

async function mafiaJoinRoom() {
  const name = deps.getPlayerName().trim();
  const code = mafiaState.joinCode.trim().toUpperCase();
  if (!name || code.length < 4) return;
  deps.savePlayerName(name);
  mafiaState.error = "";
  mafiaState.loading = true;
  renderHostApp();

  try {
    const existing = await fbReq("GET", `/rooms/mafia_${code}.json`);
    if (!existing) {
      mafiaState.error = `Комната ${code} не найдена.`;
      return;
    }
    if (existing.phase !== "LOBBY") {
      mafiaState.error = `В комнате ${code} партия уже началась.`;
      return;
    }
    const pid = genId();
    const me = { id: pid, name, isHost: false, role: "", alive: true };
    await fbReq("PUT", `/rooms/mafia_${code}/players/${pid}.json`, me);
    mafiaState.myId = pid;
    mafiaState.room = { ...existing, players: { ...(existing.players || {}), [pid]: me } };
    deps.setRoute("mafia_room");
    startPoll(code);
  } catch (e) {
    mafiaState.error = `Ошибка входа: ${e.message}`;
  } finally {
    mafiaState.loading = false;
    renderHostApp();
  }
}

export async function mafiaLeaveRoom(goToStart = false) {
  stopPoll();
  const r = mafiaState.room;
  const pid = mafiaState.myId;
  mafiaState.room = null;
  deps.setRoute(goToStart ? "start" : "mafia_hub");
  renderHostApp();
  if (r && pid) {
    try {
      if (r.hostId === pid) await fbReq("DELETE", `/rooms/mafia_${r.code}.json`);
      else await fbReq("DELETE", `/rooms/mafia_${r.code}/players/${pid}.json`);
    } catch {}
  }
}

async function mafiaConfirmNightChoice(targetId) {
  const r = mafiaState.room;
  const me = mafiaState.myId;
  const actor = r?.players?.[me];
  if (!r || !actor || r.phase !== "NIGHT" || !actor.alive || actor.role !== r.activeNightRole) return;
  const target = r.players?.[targetId];
  if (!target) return;

  const latest = (await fbReq("GET", `/rooms/mafia_${r.code}.json`).catch(() => r)) || r;
  if (latest.phase !== "NIGHT" || latest.activeNightRole !== actor.role) return;

  const newPending = { ...(latest.pendingTargets || {}), [me]: targetId };
  const newConfirmed = { ...(latest.confirmedTargets || {}), [me]: targetId };
  const fb = actionFeedback(actor.role, target);
  const newFeedback = { ...(latest.lastActionFeedback || {}), [me]: fb.text };
  const newColors = { ...(latest.lastActionColor || {}), [me]: fb.color };

  const aliveMafias = Object.values(latest.players || {}).filter((p) => p.alive && p.role === "mafia");
  const stepDone = actor.role === "mafia" && aliveMafias.length > 1
    ? aliveMafias.every((m) => newConfirmed[m.id] === targetId)
    : true;

  const intermediate = {
    ...latest,
    pendingTargets: newPending,
    confirmedTargets: newConfirmed,
    lastActionFeedback: newFeedback,
    lastActionColor: newColors,
    updatedAt: Date.now(),
  };
  await putMafiaRoom(intermediate);
  if (!stepDone) return;

  setTimeout(async () => {
    try {
      const after = (await fbReq("GET", `/rooms/mafia_${r.code}.json`)) || intermediate;
      if (after.phase !== "NIGHT" || after.activeNightRole !== actor.role) return;
      const recorded = { ...after };
      if (actor.role === "commissar") {
        recorded.nightCommissarActor = me;
        recorded.nightCommissarTarget = targetId;
        recorded.nightCommissarIsMafia = target.role === "mafia";
        recorded.commissarChecks = { ...(after.commissarChecks || {}), [targetId]: target.role === "mafia" };
      } else if (actor.role === "mafia") {
        recorded.nightMafiaActors = aliveMafias.map((m) => m.id);
        recorded.nightMafiaTarget = targetId;
      } else if (actor.role === "doctor") {
        recorded.nightDoctorActor = me;
        recorded.nightDoctorTarget = targetId;
      } else if (actor.role === "butterfly") {
        recorded.nightButterflyActor = me;
        recorded.nightButterflyTarget = targetId;
      } else if (actor.role === "maniac") {
        recorded.nightManiacActor = me;
        recorded.nightManiacTarget = targetId;
      }
      const nextRole = nextAliveNightRole(recorded, actor.role);
      const nextRoom = nextRole
        ? { ...recorded, activeNightRole: nextRole, pendingTargets: {}, confirmedTargets: {}, updatedAt: Date.now() }
        : resolveNight(recorded);
      await putMafiaRoom(nextRoom);
    } catch {}
  }, 1000);
}

function showSelfConfirmModal(title, message, onConfirm) {
  const overlayRoot = deps.overlayRoot;
  const modal = document.createElement("div");
  modal.className = "modal-backdrop";
  modal.innerHTML = `
    <div class="glass-card" style="width:min(88vw,360px);margin:0;text-align:center;padding:22px;border-color:var(--crimson);">
      <div style="font-size:19px;font-weight:800;color:var(--crimson);">${esc(title)}</div>
      <div style="font-size:14.5px;color:var(--text);margin:12px 0 20px;line-height:1.4;">${esc(message)}</div>
      <div class="grid-2">
        <button class="btn-outline" id="self-cf-no">Нет</button>
        <button class="btn-gold" id="self-cf-yes" style="height:48px;">Да</button>
      </div>
    </div>
  `;
  modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
  overlayRoot.appendChild(modal);
  modal.querySelector("#self-cf-no").onclick = () => modal.remove();
  modal.querySelector("#self-cf-yes").onclick = () => {
    modal.remove();
    onConfirm();
  };
}

function showMafiaHistoryModal(room, showFull = false) {
  const overlayRoot = deps.overlayRoot;
  const hist = Array.isArray(room.history) ? room.history : [];
  const modal = document.createElement("div");
  modal.className = "modal-backdrop";
  modal.innerHTML = `
    <div class="glass-card gold" style="width:min(92vw,420px);max-height:82dvh;display:flex;flex-direction:column;margin:0;padding:18px;">
      <div style="font-size:19px;font-weight:800;color:var(--gold);margin-bottom:10px;">${showFull ? "📜 Полная история ночей" : "📜 Хроника ночей"}</div>
      <div style="overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:8px;margin-bottom:12px;">
        ${
          hist.length === 0
            ? `<div style="color:var(--text-sec);font-size:14px;">История пока пуста.</div>`
            : hist
                .map(
                  (rec) => `
                <div style="font-weight:800;color:var(--gold);margin-top:4px;">${rec.nightNumber} ночь</div>
                ${(showFull ? rec.lines || [] : rec.publicLines || [])
                  .map(
                    (l) => `
                  <div class="mafia-summary-line" style="color:${summaryLineHex(l.color)};border-color:${summaryLineHex(l.color)}55;background:${summaryLineHex(l.color)}18;">
                    ${esc(l.text)}
                  </div>
                `
                  )
                  .join("")}
              `
                )
                .join("")
        }
      </div>
      <button class="btn-gold" id="mh-close" style="height:46px;">Закрыть</button>
    </div>
  `;
  modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
  overlayRoot.appendChild(modal);
  modal.querySelector("#mh-close").onclick = () => modal.remove();
}

function showMafiaRolesModal(room) {
  const overlayRoot = deps.overlayRoot;
  const players = sortedPlayersOf(room);
  const modal = document.createElement("div");
  modal.className = "modal-backdrop";
  modal.innerHTML = `
    <div class="glass-card gold" style="width:min(92vw,400px);max-height:82dvh;display:flex;flex-direction:column;margin:0;padding:18px;">
      <div style="font-size:19px;font-weight:800;color:var(--gold);margin-bottom:10px;">🎩 Роли игроков</div>
      <div style="overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:8px;margin-bottom:12px;">
        ${players
          .map((p) => {
            const role = MAFIA_ROLES[p.role] || MAFIA_ROLES.civilian;
            return `
              <div class="row-between" style="padding:6px 0;border-bottom:1px solid rgba(255,255,255,0.06);">
                <span style="color:${p.alive ? "var(--text)" : "var(--text-muted)"};">${p.alive ? "" : "☠️ "}${esc(p.name)}</span>
                <span class="pill" style="color:${role.color};border-color:${role.color}66;">${role.emoji} ${role.title}</span>
              </div>
            `;
          })
          .join("")}
      </div>
      <button class="btn-gold" id="mr-close" style="height:46px;">Закрыть</button>
    </div>
  `;
  modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
  overlayRoot.appendChild(modal);
  modal.querySelector("#mr-close").onclick = () => modal.remove();
}

export function renderMafiaHub(appEl) {
  const playerName = deps.getPlayerName();
  appEl.innerHTML = `
    <div class="screen">
      <div class="topbar">
        <button class="back-btn" id="mhub-back">←</button>
        <div>
          <div class="topbar-sub">Онлайн по коду • от 4 игроков</div>
          <div class="topbar-title">Мафия</div>
        </div>
      </div>

      ${mafiaState.error ? `<div class="error-box">${esc(mafiaState.error)}</div>` : ""}

      <p class="eyebrow">Профиль игрока</p>
      <div class="glass-card gold" id="mhub-name-card">
        <div id="mhub-name-title" style="font-weight:700;margin-bottom:4px;">👤 Ваше имя</div>
        <div style="font-size:13px;color:var(--text-sec);margin-bottom:10px;">Сохраняется автоматически для всех онлайн-игр.</div>
        <input class="input" id="mhub-name" placeholder="Например: Артём" value="${esc(playerName)}" />
      </div>

      <p class="eyebrow" style="margin-top:10px;">Выберите действие</p>
      <button class="btn-gold" id="mhub-create" ${mafiaState.loading ? "disabled" : ""}>
        ${mafiaState.loading && !mafiaState.showJoinBox ? "Создание комнаты..." : "＋ Создать комнату"}
      </button>
      <button class="btn-outline" id="mhub-toggle-join" style="margin-top:12px;" ${mafiaState.loading ? "disabled" : ""}>
        🔑 Войти по коду
      </button>

      ${
        mafiaState.showJoinBox
          ? `
          <div class="glass-card gold" style="margin-top:14px;">
            <div style="font-weight:600;margin-bottom:10px;">Введите 6-значный код</div>
            <input class="input code-input" id="mhub-code" maxlength="8" placeholder="K7M9PX" value="${esc(mafiaState.joinCode)}" />
            <button class="btn-gold" id="mhub-join" style="margin-top:12px;" ${mafiaState.loading || mafiaState.joinCode.trim().length < 4 ? "disabled" : ""}>
              ${mafiaState.loading ? "Подключение..." : "Войти в комнату"}
            </button>
          </div>
        `
          : ""
      }

      <button class="btn-outline" id="mhub-cards" style="margin-top:12px;">🃏 Карты ролей Мафии (7)</button>
      <button class="btn-outline" id="mhub-rules" style="margin-top:10px;">📖 Правила Мафии и роли</button>
    </div>
  `;

  document.getElementById("mhub-back").onclick = () => {
    mafiaState.showJoinBox = false;
    deps.setRoute("start");
    renderHostApp();
  };
  document.getElementById("mhub-cards").onclick = () => {
    deps.setRoute("mafia_cards");
    renderHostApp();
  };
  document.getElementById("mhub-rules").onclick = () => {
    deps.setRoute("mafia_rules");
    renderHostApp();
  };

  const nameCard = document.getElementById("mhub-name-card");
  const nameTitle = document.getElementById("mhub-name-title");
  const nameInp = document.getElementById("mhub-name");

  const requireName = () => {
    if (deps.getPlayerName().trim().length > 0) return true;
    deps.vibratePattern?.([25, 40, 25]);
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
    nameInp?.focus();
    return false;
  };

  nameInp.oninput = (e) => {
    deps.savePlayerName(e.target.value);
    if (e.target.value.trim().length > 0) {
      nameCard.classList.remove("name-error-card", "shake-anim");
      nameTitle.textContent = "👤 Ваше имя";
      nameTitle.style.color = "";
    }
  };
  document.getElementById("mhub-create").onclick = () => { if (requireName()) mafiaCreateRoom(); };
  document.getElementById("mhub-toggle-join").onclick = () => {
    if (requireName()) {
      mafiaState.showJoinBox = !mafiaState.showJoinBox;
      renderHostApp();
    }
  };
  const codeInp = document.getElementById("mhub-code");
  if (codeInp) {
    codeInp.oninput = (e) => {
      mafiaState.joinCode = e.target.value.toUpperCase();
      e.target.value = mafiaState.joinCode;
      const jb = document.getElementById("mhub-join");
      if (jb) jb.disabled = mafiaState.loading || mafiaState.joinCode.trim().length < 4;
    };
  }
  const jb = document.getElementById("mhub-join");
  if (jb) jb.onclick = () => { if (requireName()) mafiaJoinRoom(); };
}

export function renderMafiaCards(appEl) {
  const roleList = [
    { ...MAFIA_ROLES.host_mod, team: "Управление игрой", minP: "От 4 игроков" },
    { ...MAFIA_ROLES.mafia, team: "Команда Мафии", minP: "От 4 игроков" },
    { ...MAFIA_ROLES.commissar, team: "Команда Мирных", minP: "От 4 игроков" },
    { ...MAFIA_ROLES.civilian, team: "Команда Мирных", minP: "От 4 игроков" },
    { ...MAFIA_ROLES.doctor, team: "Команда Мирных", minP: "От 5 игроков" },
    { ...MAFIA_ROLES.butterfly, team: "Команда Мирных", minP: "От 6 игроков" },
    { ...MAFIA_ROLES.maniac, team: "Нейтрал (сам за себя)", minP: "От 7 игроков" },
  ];

  appEl.innerHTML = `
    <div class="screen">
      <div class="topbar">
        <button class="back-btn" id="mcards-back">←</button>
        <div>
          <div class="topbar-sub">Все роли • 7 карт</div>
          <div class="topbar-title">Карты Мафии</div>
        </div>
      </div>

      <div class="mafia-role-grid">
        ${roleList
          .map(
            (ro) => `
          <div class="mafia-role-card" data-mrole="${ro.id}" style="border-color:${ro.color}99;">
            <span class="pill" style="color:${ro.color};border-color:${ro.color}66;font-size:10px;padding:3px 7px;">${esc(ro.minP)}</span>
            <div class="mafia-role-card-emoji">${ro.emoji}</div>
            <div style="font-size:17px;font-weight:800;color:${ro.color};">${esc(ro.title)}</div>
            <div style="font-size:11.5px;color:var(--text-sec);margin-top:4px;line-height:1.35;">${esc(ro.team)}</div>
          </div>
        `
          )
          .join("")}
      </div>
    </div>
  `;

  document.getElementById("mcards-back").onclick = () => {
    deps.setRoute("mafia_hub");
    renderHostApp();
  };

  appEl.querySelectorAll("[data-mrole]").forEach((card) => {
    card.onclick = () => {
      const ro = roleList.find((x) => x.id === card.dataset.mrole);
      if (!ro) return;
      const modal = document.createElement("div");
      modal.className = "modal-backdrop";
      modal.innerHTML = `
        <div class="glass-card" style="width:min(90vw,380px);margin:0;text-align:center;padding:24px;border:3px solid ${ro.color};">
          <span class="pill" style="color:${ro.color};border-color:${ro.color}88;">${esc(ro.team.toUpperCase())}</span>
          <div style="font-size:74px;margin:14px 0 8px;">${ro.emoji}</div>
          <div style="font-size:26px;font-weight:900;color:${ro.color};">${esc(ro.title)}</div>
          <div style="font-size:12.5px;color:var(--gold);margin-top:4px;font-weight:700;">${esc(ro.minP)}</div>
          <div style="font-size:14.5px;color:var(--text-sec);margin:14px 0 20px;line-height:1.5;">${esc(ro.desc)}</div>
          <button class="btn-gold" id="mrole-close" style="height:46px;">Закрыть</button>
        </div>
      `;
      modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
      deps.overlayRoot.appendChild(modal);
      modal.querySelector("#mrole-close").onclick = () => modal.remove();
    };
  });
}

export function renderMafiaRules(appEl) {
  appEl.innerHTML = `
    <div class="screen">
      <div class="topbar">
        <button class="back-btn" id="mrules-back">←</button>
        <div>
          <div class="topbar-sub">Роли, ночь, день и условия победы</div>
          <div class="topbar-title">Правила Мафии</div>
        </div>
      </div>

      <div class="glass-card gold">
        <div class="eyebrow">Роли (от 4 игроков)</div>
        <div style="font-size:17px;font-weight:700;margin-bottom:6px;">Состав и порядок добавления</div>
        <div style="color:var(--text-sec);line-height:1.45;font-size:14px;">
          Минимум 4 игрока: Ведущий, Мафия, Комиссар и Мирный.<br/>
          • 5-й: + Доктор<br/>
          • 6-й: + Ночная бабочка<br/>
          • 7-й: + Маньяк<br/>
          • 8+: 8-й Мирный, 9-й Мафия, 10–11 Мирный, 12-й Мафия (далее Мирный → Мирный → Мафия).
        </div>
      </div>

      <div class="glass-card gold">
        <div class="eyebrow">Ночь</div>
        <div style="font-size:17px;font-weight:700;margin-bottom:6px;">Порядок пробуждения</div>
        <div style="color:var(--text-sec);line-height:1.45;font-size:14px;">
          1. <b>Комиссар</b> — проверяет игрока: Мафия красным, остальные (включая Маньяка) зелёным.<br/>
          2. <b>Мафия</b> — выбирает жертву (если их несколько — согласовывают одну цель).<br/>
          3. <b>Доктор</b> — лечит игрока (нельзя себя в 1-ю ночь и нельзя 2 раза подряд одного).<br/>
          4. <b>Ночная бабочка</b> — забирает игрока (нельзя себя и 2 раза подряд). Защищает и даёт алиби на день. Если забрала Мафию, а Маньяк убил Мафию — Мафия умирает, Бабочка остаётся жива.<br/>
          5. <b>Маньяк</b> — убивает любого игрока, включая Мафию.
        </div>
      </div>

      <div class="glass-card gold">
        <div class="eyebrow">День и победа</div>
        <div style="font-size:17px;font-weight:700;margin-bottom:6px;">Голосование и 3 исхода</div>
        <div style="color:var(--text-sec);line-height:1.45;font-size:14px;">
          Игроки по очереди выставляют кандидатов (или пропускают), затем по очереди голосуют (или пропускают). При ничьей никто не выбывает, но Ведущий может запустить переголосование. Изгнанный сам решает, открывать свою карту всем или нет.<br/><br/>
          • <b>Мирные</b> побеждают, когда выбыли вся Мафия и Маньяк.<br/>
          • <b>Мафия</b> побеждает, когда живых Мафий ≥ остальных живых (Маньяк считается за мирного, кроме дуэли 1 на 1 с Мафией).<br/>
          • <b>Маньяк</b> побеждает, когда Мафия мертва, а он остался 1 на 1 с мирным (или последним выжившим).<br/>
          • <b>Дуэль 1 на 1: Мафия против Маньяка</b> — победителя выбирает Ведущий.
        </div>
      </div>
    </div>
  `;
  document.getElementById("mrules-back").onclick = () => {
    deps.setRoute("mafia_hub");
    renderHostApp();
  };
}

export function renderMafiaRoom(appEl) {
  const r = mafiaState.room;
  if (!r) return;
  const players = sortedPlayersOf(r);
  const myId = mafiaState.myId;
  const me = r.players?.[myId];
  const isHost = r.hostId === myId;
  const isMod = r.moderatorId === myId;

  const phaseLabels = {
    LOBBY: "Лобби • ожидание игроков",
    ROLE_SETUP: "Распределение ролей",
    ROLE_REVEAL: "Раздача ролей",
    NIGHT: `🌙 Ночь ${r.nightNumber}`,
    NIGHT_SUMMARY: `🌅 Итоги ${r.nightNumber}-й ночи`,
    DAY: `☀️ День ${r.dayNumber} • Обсуждение`,
    NOMINATION: `☀️ День ${r.dayNumber} • Выставление`,
    VOTING: `🗳 День ${r.dayNumber} • Голосование`,
    VOTE_TIE: "⚖️ Ничья по голосам",
    EXILE_CHOICE: "⚖️ Изгнание игрока",
    DAY_DONE: `🌆 Итог дня ${r.dayNumber}`,
    MODERATOR_DECISION: "⚔️ Дуэль 1 на 1 • Выбор ведущего",
    FINISHED: "🏆 Партия завершена",
  };

  let bodyHtml = "";

  if (r.phase === "LOBBY") {
    bodyHtml = `
      <div class="glass-card gold clickable" id="m-copy-code" style="text-align:center;">
        <div class="eyebrow">Код комнаты</div>
        <div class="code-banner">${esc(r.code)}</div>
        <div style="font-size:13px;color:${mafiaState.copiedCode ? "var(--emerald)" : "var(--gold)"};">
          ${mafiaState.copiedCode ? "✓ Код скопирован!" : "📋 Нажмите, чтобы скопировать код"}
        </div>
      </div>

      <div class="glass-card">
        <div style="font-weight:700;margin-bottom:10px;">Игроки (${players.length}) • минимум 4</div>
        ${players
          .map(
            (p, i) => `
          <div class="row-between" style="padding:6px 0;">
            <span>${i + 1}. ${esc(p.name)}</span>
            ${
              p.isHost
                ? `<span class="pill">ХОСТ</span>`
                : isHost
                  ? `<button class="back-btn" data-mkick="${esc(p.id)}" style="width:32px;height:32px;font-size:14px;color:var(--crimson);border-color:rgba(229,57,53,0.4);">✕</button>`
                  : ""
            }
          </div>
        `
          )
          .join("")}
      </div>

      ${(() => {
        const revMode = r.revealOnElimination || "choice";
        const revLabels = [
          ["auto", "Автоматически"],
          ["choice", "По желанию"],
          ["never", "Нет"],
        ];
        const roClass = isHost ? "" : "readonly-host-box";
        const ctrlClass = isHost ? "" : "readonly-host-controls";
        return `
          <div class="glass-card gold ${roClass}">
            ${!isHost ? `<div class="row-between" style="margin-bottom:10px;"><span style="font-size:12px;color:var(--text-sec);font-weight:700;">⚙️ Настройки комнаты</span><span class="pill" style="font-size:10px;padding:3px 8px;color:var(--text-sec);border-color:rgba(255,255,255,0.2);">🔒 Только хост</span></div>` : ""}
            <div class="${ctrlClass}">
              <div class="row-between">
                <div>
                  <div style="font-weight:700;font-size:15px;">🎩 Ведущий — хост комнаты</div>
                  <div style="font-size:12.5px;color:var(--text-sec);margin-top:2px;">
                    ${r.hostIsModerator ? "ON: ведущим станет хост комнаты" : "OFF: ведущий выбирается случайно"}
                  </div>
                </div>
                <div style="display:flex;align-items:center;gap:8px;">
                  <span class="hs-pool-state ${r.hostIsModerator ? "on" : ""}">${r.hostIsModerator ? "ON" : "OFF"}</span>
                  <button class="toggle-switch ${r.hostIsModerator ? "on" : ""}" id="m-toggle-hostmod" ${isHost ? "" : "disabled"}><span class="toggle-knob"></span></button>
                </div>
              </div>

              <div style="height:1px;background:rgba(255,255,255,0.08);margin:14px 0;"></div>

              <div style="font-weight:700;font-size:15px;margin-bottom:4px;">🃏 Показать роль после вылета</div>
              <div style="font-size:12.5px;color:var(--text-sec);margin-bottom:10px;">
                ${
                  revMode === "auto"
                    ? "Роль выбывшего игрока сразу открывается всем"
                    : revMode === "never"
                      ? "Роли выбывших скрыты до конца партии"
                      : "Выбывший сам решает, открыть ли свою карту"
                }
              </div>
              <div class="segmented">
                ${revLabels
                  .map(
                    ([id, label]) =>
                      `<button class="seg-btn ${revMode === id ? "active" : ""}" data-mreveal="${id}" ${isHost ? "" : "disabled"} style="font-size:12px;padding:0 4px;">${label}</button>`
                  )
                  .join("")}
              </div>
            </div>
          </div>
          ${
            isHost
              ? `<button class="btn-gold" id="m-start-lobby" ${players.length < 4 ? "disabled" : ""}>
                  ${players.length < 4 ? `Ожидание игроков (${players.length}/4)` : "▶ Начать игру"}
                </button>`
              : `<div class="glass-card" style="text-align:center;color:var(--text-sec);">Ожидаем, пока организатор начнёт партию...</div>`
          }
        `;
      })()}
    `;
  } else if (r.phase === "ROLE_SETUP") {
    const modName = r.players?.[r.moderatorId]?.name || "Ведущий";
    if (!isMod) {
      bodyHtml = `
        <div class="glass-card gold" style="text-align:center;padding:24px;">
          <div style="font-size:52px;">🎩</div>
          <div style="font-size:20px;font-weight:800;color:var(--gold);margin-top:10px;">Ведущий: ${esc(modName)}</div>
          <div style="color:var(--text-sec);margin-top:6px;">Ведущий настраивает раздачу ролей...</div>
        </div>
      `;
    } else {
      const nonMods = players.filter((p) => p.id !== r.moderatorId);
      const autoRoles = rolesForPlayerCount(players.length).filter((x) => x !== "host_mod");
      const roleQuotas = {};
      autoRoles.forEach((rid) => (roleQuotas[rid] = (roleQuotas[rid] || 0) + 1));
      const usedCounts = {};
      nonMods.forEach((p) => {
        const rid = mafiaState.manualAssignments[p.id];
        if (rid) usedCounts[rid] = (usedCounts[rid] || 0) + 1;
      });
      const remainingCount = nonMods.filter((p) => !mafiaState.manualAssignments[p.id]).length;
      const allValid = !mafiaState.manualMode || (
        remainingCount === 0 &&
        Object.entries(roleQuotas).every(([rid, need]) => (usedCounts[rid] || 0) === need)
      );

      bodyHtml = `
        <div class="glass-card gold">
          <span class="pill">ВЫ — ВЕДУЩИЙ</span>
          <div class="row-between" style="margin-top:12px;">
            <div>
              <div style="font-weight:700;font-size:15px;">Раздать роли вручную</div>
              <div style="font-size:12.5px;color:var(--text-sec);margin-top:2px;">
                ${mafiaState.manualMode ? "ON: выберите роль каждому ниже (повторный клик снимает)" : "OFF: роли раздадутся случайно"}
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="hs-pool-state ${mafiaState.manualMode ? "on" : ""}">${mafiaState.manualMode ? "ON" : "OFF"}</span>
              <button class="toggle-switch ${mafiaState.manualMode ? "on" : ""}" id="m-toggle-manual"><span class="toggle-knob"></span></button>
            </div>
          </div>
        </div>
        ${
          !mafiaState.manualMode
            ? `
            <div class="glass-card">
              <div style="font-weight:700;color:var(--gold);margin-bottom:8px;">Состав на ${players.length} игроков:</div>
              <div style="font-size:14px;line-height:1.6;">
                🎩 Ведущий: 1 (Вы)<br/>
                ${Object.entries(roleQuotas)
                  .map(([rid, cnt]) => `${MAFIA_ROLES[rid].emoji} ${MAFIA_ROLES[rid].title}: ${cnt}`)
                  .join("<br/>")}
              </div>
            </div>
          `
            : `
            <div class="glass-card" style="padding:12px 14px;">
              <div style="font-size:12.5px;font-weight:700;color:var(--gold);margin-bottom:6px;">Квота ролей на ${players.length} игроков:</div>
              <div style="font-size:12.5px;color:var(--text-sec);line-height:1.5;">
                ${ASSIGNABLE_ROLES.filter((rid) => (roleQuotas[rid] || 0) > 0)
                  .map((rid) => `${MAFIA_ROLES[rid].emoji} ${MAFIA_ROLES[rid].title}: ${usedCounts[rid] || 0}/${roleQuotas[rid]}`)
                  .join(" &nbsp;•&nbsp; ")}
              </div>
            </div>
            ${nonMods
              .map((p) => {
                const cur = mafiaState.manualAssignments[p.id] || "";
                const curRo = cur ? MAFIA_ROLES[cur] : null;
                return `
                  <div class="glass-card" style="padding:14px;">
                    <div class="row-between" style="margin-bottom:8px;">
                      <span style="font-weight:700;">${esc(p.name)}</span>
                      ${curRo ? `<span class="pill" style="color:${curRo.color};border-color:${curRo.color}66;">${curRo.emoji} ${curRo.title}</span>` : `<span class="pill" style="color:var(--text-muted);">Не выбрана</span>`}
                    </div>
                    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;">
                      ${ASSIGNABLE_ROLES.map((rid) => {
                        const ro = MAFIA_ROLES[rid];
                        const sel = cur === rid;
                        const maxQ = roleQuotas[rid] || 0;
                        const used = usedCounts[rid] || 0;
                        const disabled = !sel && (maxQ <= 0 || used >= maxQ);
                        return `<button class="filter-pill-btn ${sel ? "active" : ""}" ${disabled ? "disabled" : ""} data-massign="${esc(p.id)}:${rid}" style="${sel ? `background:${ro.color};border-color:${ro.color};color:#050507;` : disabled ? "background:#18181f;border-color:#262630;color:rgba(154,154,170,0.35);cursor:not-allowed;" : ""}font-size:11px;padding:7px 4px;">${ro.emoji} ${ro.title.split(" ")[0]}</button>`;
                      }).join("")}
                    </div>
                  </div>
                `;
              })
              .join("")}
          `
        }
        <button class="btn-gold" id="m-confirm-roles" ${allValid ? "" : "disabled"}>
          ${allValid ? "Подтвердить и раздать роли" : `Назначьте роли всем игрокам (осталось: ${remainingCount})`}
        </button>
      `;
    }
  } else if (r.phase === "ROLE_REVEAL") {
    if (isMod) {
      bodyHtml = `
        <div class="glass-card gold">
          <span class="pill">ВЕДУЩИЙ • СПИСОК РОЛЕЙ</span>
          <div style="margin-top:12px;display:flex;flex-direction:column;gap:8px;">
            ${players
              .map((p) => {
                const ro = MAFIA_ROLES[p.role] || MAFIA_ROLES.civilian;
                return `
                  <div class="row-between">
                    <span>${esc(p.name)}</span>
                    <span class="pill" style="color:${ro.color};border-color:${ro.color}66;">${ro.emoji} ${ro.title}</span>
                  </div>
                `;
              })
              .join("")}
          </div>
        </div>
        <button class="btn-gold" id="m-start-night">🌙 Начать 1-ю ночь</button>
      `;
    } else if (me) {
      const ro = MAFIA_ROLES[me.role] || MAFIA_ROLES.civilian;
      const allies = me.role === "mafia" ? players.filter((p) => p.role === "mafia" && p.id !== me.id).map((p) => p.name) : [];
      bodyHtml = `
        <div class="glass-card" style="text-align:center;border-color:${ro.color};padding:24px;">
          <span class="pill" style="color:${ro.color};border-color:${ro.color}66;">ВАША РОЛЬ</span>
          <div style="font-size:70px;margin:14px 0 8px;">${ro.emoji}</div>
          <div style="font-size:28px;font-weight:900;color:${ro.color};">${ro.title}</div>
          <div style="color:var(--text-sec);font-size:14px;margin-top:8px;line-height:1.4;">${ro.desc}</div>
          ${allies.length ? `<div style="color:var(--crimson);font-weight:700;margin-top:12px;">Напарники по мафии: ${esc(allies.join(", "))}</div>` : ""}
          <div style="color:var(--text-muted);font-size:12.5px;margin-top:16px;">Ожидаем, пока ведущий объявит 1-ю ночь...</div>
        </div>
      `;
    }
  } else if (r.phase === "NIGHT") {
    const activeRole = MAFIA_ROLES[r.activeNightRole] || MAFIA_ROLES.civilian;
    const myFb = r.lastActionFeedback?.[myId];
    const myFbCol = r.lastActionColor?.[myId];
    const fbHex = myFbCol === "red" ? "#ff4d5a" : myFbCol === "green" ? "#4ade80" : "#e8c872";

    if (isMod) {
      const pendingEntries = Object.entries(r.pendingTargets || {});
      const pendingSet = new Set(Object.values(r.pendingTargets || {}));
      bodyHtml = `
        <div class="glass-card gold">
          <span class="pill">🌙 НОЧЬ ${r.nightNumber} • ЭКРАН ВЕДУЩЕГО</span>
          <div style="font-size:20px;font-weight:800;color:${activeRole.color};margin-top:10px;">
            Сейчас ходит: ${activeRole.emoji} ${activeRole.title}
          </div>
          <div style="margin-top:8px;font-size:14px;">
            ${
              pendingEntries.length
                ? pendingEntries
                    .map(([aid, tid]) => {
                      const ok = r.confirmedTargets?.[aid] === tid;
                      return `<div style="color:${ok ? "#4ade80" : "#ffd60a"};font-weight:700;">${ok ? "✓" : "⏳"} ${esc(r.players?.[aid]?.name)} → ${esc(r.players?.[tid]?.name)}</div>`;
                    })
                    .join("")
                : `<span style="color:var(--text-sec);">Ждём выбора игрока...</span>`
            }
          </div>
        </div>
        <div class="glass-card">
          <div style="font-weight:700;margin-bottom:8px;">Игроки</div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${players
              .filter((p) => p.id !== r.moderatorId)
              .map((p) => {
                const isPend = pendingSet.has(p.id);
                const ro = MAFIA_ROLES[p.role] || MAFIA_ROLES.civilian;
                return `
                  <div class="mafia-player-row ${isPend ? "pending" : ""}">
                    <span style="color:${isPend ? "#ffd60a" : p.alive ? "var(--text)" : "var(--text-muted)"};font-weight:${isPend ? "800" : "500"};">
                      ${p.alive ? "" : "☠️ "}${esc(p.name)}
                    </span>
                    <span class="pill" style="color:${ro.color};border-color:${ro.color}66;">${ro.emoji} ${ro.title}</span>
                  </div>
                `;
              })
              .join("")}
          </div>
        </div>
      `;
    } else if (!me || !me.alive || me.role !== r.activeNightRole) {
      const myRo = me ? MAFIA_ROLES[me.role] : null;
      const isGhost = me && !me.alive;
      bodyHtml = `
        <div class="glass-card" style="text-align:center;padding:24px;${isGhost ? "border-color:#b388ff;" : ""}">
          <div style="font-size:58px;">${isGhost ? "👻" : "🌙"}</div>
          <div style="font-size:24px;font-weight:800;color:${isGhost ? "#b388ff" : "var(--gold)"};margin-top:8px;">
            ${isGhost ? `Вы — Призрак (Ночь ${r.nightNumber})` : `Ночь ${r.nightNumber}`}
          </div>
          <div style="color:var(--text-sec);margin-top:6px;">
            ${isGhost ? "Вы выбыли из игры. Наблюдайте за партией как призрак и не подсказывайте живым." : "Город спит... Ожидайте своей очереди."}
          </div>
          ${myRo ? `<div style="margin-top:12px;"><span class="pill" style="color:${myRo.color};border-color:${myRo.color}66;">Ваша роль: ${myRo.emoji} ${myRo.title}</span></div>` : ""}
          ${myFb ? `<div class="mafia-summary-line" style="margin-top:14px;color:${fbHex};border-color:${fbHex};background:${fbHex}22;text-align:center;">${esc(myFb)}</div>` : ""}
        </div>
      `;
    } else {
      const myPending = r.pendingTargets?.[myId] || "";
      const confirmed = Boolean(r.confirmedTargets?.[myId]);
      const aliveMafias = players.filter((p) => p.alive && p.role === "mafia");
      const multiMafia = me.role === "mafia" && aliveMafias.length > 1;
      const prompts = {
        commissar: "Выберите игрока для проверки:",
        mafia: multiMafia ? "Согласуйте с напарниками и выберите жертву:" : "Выберите жертву на эту ночь:",
        doctor: "Выберите игрока, которого вылечите:",
        butterfly: "Выберите игрока, к которому придёте:",
        maniac: "Выберите жертву на эту ночь:",
      };
      bodyHtml = `
        <div class="glass-card" style="border-color:${activeRole.color};">
          <span class="pill" style="color:${activeRole.color};border-color:${activeRole.color}66;">🌙 НОЧЬ ${r.nightNumber} • ВАШ ХОД (${activeRole.title.toUpperCase()})</span>
          <div style="font-size:17px;font-weight:700;margin-top:10px;">${prompts[me.role] || "Выберите игрока:"}</div>
          ${
            multiMafia
              ? aliveMafias
                  .filter((a) => a.id !== myId)
                  .map((a) => {
                    const ap = r.pendingTargets?.[a.id];
                    const aok = Boolean(r.confirmedTargets?.[a.id]);
                    return `<div style="font-size:12.5px;color:#38bdf8;margin-top:4px;font-weight:700;">🔫 Напарник ${esc(a.name)}: ${ap ? esc(r.players?.[ap]?.name) + (aok ? " ✓" : " (выбирает)") : "ещё не выбрал"}</div>`;
                  })
                  .join("")
              : ""
          }
        </div>
        ${myFb ? `<div class="mafia-summary-line" style="margin-bottom:12px;color:${fbHex};border-color:${fbHex};background:${fbHex}22;text-align:center;">${esc(myFb)}</div>` : ""}
        <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:14px;">
          ${players
            .filter((p) => p.id !== r.moderatorId && p.alive)
            .map((cand) => {
              const reason = disabledReasonForTarget(r, me, cand);
              const sel = myPending === cand.id;
              const allyPickers = multiMafia
                ? aliveMafias.filter((a) => a.id !== myId && r.pendingTargets?.[a.id] === cand.id)
                : [];
              const hasAlly = allyPickers.length > 0;
              const commMark = me.role === "commissar" && r.commissarChecks && Object.prototype.hasOwnProperty.call(r.commissarChecks, cand.id)
                ? r.commissarChecks[cand.id]
                : null;
              const rowCls = sel && hasAlly ? "agreed" : sel ? "pending" : hasAlly ? "ally-pick" : "";
              const nameCol = sel && hasAlly ? "#4ade80" : sel ? "#ffd60a" : hasAlly ? "#38bdf8" : reason ? "var(--text-muted)" : "var(--text)";
              return `
                <div class="mafia-player-row ${rowCls} ${reason || confirmed ? "disabled" : "clickable"}" data-mpick="${reason || confirmed ? "" : esc(cand.id)}">
                  <div>
                    <div style="font-weight:${sel || hasAlly ? "800" : "600"};color:${nameCol};">
                      ${esc(cand.name)}${cand.id === myId ? " (Вы)" : ""}
                    </div>
                    ${reason ? `<div style="font-size:11.5px;color:var(--text-muted);">${esc(reason)}</div>` : ""}
                    ${
                      hasAlly
                        ? `<div style="font-size:11.5px;color:#38bdf8;font-weight:700;margin-top:2px;">🔫 Напарник: ${esc(allyPickers.map((a) => a.name + (r.confirmedTargets?.[a.id] ? " ✓" : "")).join(", "))}</div>`
                        : ""
                    }
                  </div>
                  <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;justify-content:flex-end;">
                    ${
                      commMark !== null
                        ? `<span class="pill" style="color:${commMark ? "#ff4d5a" : "#4ade80"};border-color:${commMark ? "#ff4d5a" : "#4ade80"};">${commMark ? "🔫 МАФИЯ" : "✓ Не мафия"}</span>`
                        : ""
                    }
                    ${
                      sel
                        ? `<span class="pill" style="color:${hasAlly ? "#4ade80" : "#ffd60a"};border-color:${hasAlly ? "#4ade80" : "#ffd60a"};">${hasAlly ? "СОГЛАСОВАНО" : "ВЫБРАНО"}</span>`
                        : hasAlly
                          ? `<span class="pill" style="color:#38bdf8;border-color:#38bdf8;">🔫 ${esc(allyPickers[0].name)}</span>`
                          : ""
                    }
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
        <button class="btn-gold" id="m-confirm-night" ${!myPending || confirmed ? "disabled" : ""}>
          ${confirmed ? "Выбор подтверждён..." : "Подтвердить выбор"}
        </button>
      `;
    }
  } else if (r.phase === "NIGHT_SUMMARY") {
    if (!isMod) {
      bodyHtml = `
        <div class="glass-card gold" style="text-align:center;padding:24px;">
          <div style="font-size:54px;">🌅</div>
          <div style="font-size:22px;font-weight:800;color:var(--gold);margin-top:8px;">Ночь ${r.nightNumber} завершилась</div>
          <div style="color:var(--text-sec);margin-top:6px;">Ведущий читает итоги ночи и скоро объявит утро...</div>
        </div>
      `;
    } else {
      const latest = (r.history || [])[(r.history || []).length - 1];
      const killedNames = (latest?.killedIds || []).map((id) => r.players?.[id]?.name).filter(Boolean);
      bodyHtml = `
        <div class="glass-card gold">
          <span class="pill">ИТОГОВАЯ СВОДКА ДЛЯ ВЕДУЩЕГО</span>
          <div style="font-size:22px;font-weight:800;color:var(--gold);margin:10px 0;">${r.nightNumber} ночь</div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${
              (latest?.lines || []).length
                ? latest.lines
                    .map(
                      (l) => `
                    <div class="mafia-summary-line" style="color:${summaryLineHex(l.color)};border-color:${summaryLineHex(l.color)}55;background:${summaryLineHex(l.color)}18;">
                      ${esc(l.text)}
                    </div>
                  `
                    )
                    .join("")
                : `<div style="color:var(--text-sec);">Этой ночью никто не совершал действий.</div>`
            }
          </div>
          <div style="margin-top:12px;font-weight:800;color:${killedNames.length ? "#ff4d5a" : "#4ade80"};">
            ${killedNames.length ? `☠️ Погибли этой ночью: ${esc(killedNames.join(", "))}` : "✨ Этой ночью никто не погиб!"}
          </div>
        </div>
        <button class="btn-gold" id="m-start-day">☀️ Начать день ${(r.dayNumber || 0) + 1}</button>
      `;
    }
  } else if (r.phase === "DAY") {
    const isComm = me?.role === "commissar";
    const isGhost = me && !me.alive && !isMod;
    bodyHtml = `
      ${
        isGhost
          ? `<div class="glass-card" style="border-color:#b388ff;text-align:center;color:#b388ff;font-weight:600;">
              <div>👻 Вы — Призрак. Вы выбыли из игры и не участвуете в обсуждении и голосовании.</div>
              ${
                (r.revealOnElimination || "choice") === "choice" && !r.revealedRoles?.[me.id]
                  ? `<button class="btn-outline" id="m-ghost-reveal" style="margin-top:10px;height:42px;font-size:13.5px;border-color:var(--gold-border);color:var(--gold);">🃏 Показать мою карту всем</button>`
                  : ""
              }
            </div>`
          : ""
      }
      <div class="glass-card gold" style="text-align:center;">
        <div style="font-size:44px;">☀️</div>
        <div style="font-size:22px;font-weight:800;color:var(--gold);margin-top:4px;">День ${r.dayNumber} • Обсуждение</div>
        <div style="color:var(--text-sec);font-size:13.5px;margin-top:4px;">Обсуждайте вживую, кто может быть мафией или маньяком.</div>
      </div>
      <div class="glass-card">
        <div style="font-weight:700;margin-bottom:8px;">Жители города</div>
        ${players
          .filter((p) => p.id !== r.moderatorId)
          .map((p) => {
            const alibi = p.alive && p.id === r.alibiPlayerId;
            const rev = r.revealedRoles?.[p.id];
            const ro = rev ? MAFIA_ROLES[rev] : null;
            const commMark = isComm && r.commissarChecks && Object.prototype.hasOwnProperty.call(r.commissarChecks, p.id)
              ? r.commissarChecks[p.id]
              : null;
            return `
              <div class="row-between" style="padding:7px 0;border-bottom:1px solid rgba(255,255,255,0.06);">
                <div>
                  <div style="color:${p.alive ? "var(--text)" : "var(--text-muted)"};">${p.alive ? "" : "👻 "}${esc(p.name)}</div>
                  ${alibi ? `<div style="font-size:11.5px;color:#e066ff;">🦋 Алиби от бабочки — не голосует и за него нельзя голосовать</div>` : ""}
                </div>
                <div style="display:flex;gap:6px;align-items:center;">
                  ${commMark !== null ? `<span class="pill" style="color:${commMark ? "#ff4d5a" : "#4ade80"};border-color:${commMark ? "#ff4d5a" : "#4ade80"};">${commMark ? "🔫 МАФИЯ" : "✓ Не мафия"}</span>` : ""}
                  ${ro ? `<span class="pill" style="color:${ro.color};border-color:${ro.color}66;">${ro.emoji} ${ro.title}</span>` : !p.alive ? `<span class="pill" style="color:#b388ff;border-color:#b388ff66;">👻 ПРИЗРАК</span>` : ""}
                </div>
              </div>
            `;
          })
          .join("")}
      </div>
      ${isMod ? `<button class="btn-gold" id="m-start-voting">🗳 Начать голосование</button>` : ""}
    `;
  } else if (r.phase === "NOMINATION") {
    const queue = r.turnQueue || [];
    const curId = queue[r.turnIndex || 0];
    const curName = r.players?.[curId]?.name || "?";
    const myTurn = curId === myId;
    const nominees = r.nominees || [];
    bodyHtml = `
      <div class="glass-card gold">
        <span class="pill">ВЫСТАВЛЕНИЕ (${(r.turnIndex || 0) + 1}/${queue.length})</span>
        <div style="font-size:20px;font-weight:800;color:${myTurn ? "#ffd60a" : "var(--text)"};margin-top:8px;">
          ${myTurn ? "Ваша очередь выставить подозреваемого!" : `Сейчас выставляет: ${esc(curName)}`}
        </div>
        ${nominees.length ? `<div style="color:var(--gold);font-size:13.5px;margin-top:6px;">Уже выставлены: ${esc(nominees.map((id) => r.players?.[id]?.name).join(", "))}</div>` : ""}
      </div>
      ${
        !myTurn
          ? `<div class="glass-card" style="text-align:center;color:var(--text-sec);">${myId === r.alibiPlayerId ? "У вас алиби от Ночной бабочки — вы пропускаете голосование." : "Ожидайте своей очереди..."}</div>`
          : `
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${players
                .filter((p) => p.alive && p.id !== r.moderatorId && p.id !== myId && p.id !== r.alibiPlayerId)
                .map((p) => {
                  const already = nominees.includes(p.id);
                  return `<button class="btn-outline" data-mnom="${esc(p.id)}" style="${already ? "border-color:var(--gold);color:var(--gold);" : ""}">${already ? `Поддержать: ${esc(p.name)} (уже выставлен)` : `Выставить: ${esc(p.name)}`}</button>`;
                })
                .join("")}
              <button class="btn-outline crimson" data-mnom="">Пропустить ход</button>
            </div>
          `
      }
    `;
  } else if (r.phase === "VOTING") {
    const queue = r.turnQueue || [];
    const curId = queue[r.turnIndex || 0];
    const curName = r.players?.[curId]?.name || "?";
    const myTurn = curId === myId;
    const nominees = r.nominees || [];
    bodyHtml = `
      <div class="glass-card gold">
        <span class="pill crimson">ГОЛОСОВАНИЕ (${(r.turnIndex || 0) + 1}/${queue.length})</span>
        <div style="font-size:20px;font-weight:800;color:${myTurn ? "#ffd60a" : "var(--text)"};margin-top:8px;">
          ${myTurn ? "Ваша очередь голосовать!" : `Сейчас голосует: ${esc(curName)}`}
        </div>
      </div>
      ${
        !myTurn
          ? `<div class="glass-card" style="text-align:center;color:var(--text-sec);">${myId === r.alibiPlayerId ? "У вас алиби от Ночной бабочки — вы не голосуете." : "Ожидайте своей очереди..."}</div>`
          : `
            <div style="display:flex;flex-direction:column;gap:10px;">
              ${nominees.map((nid) => `<button class="btn-gold" data-mvote="${esc(nid)}">Изгнать: ${esc(r.players?.[nid]?.name || "?")}${nid === myId ? " (Вы)" : ""}</button>`).join("")}
              <button class="btn-outline" data-mvote="SKIP">Пропустить (никого не изгонять)</button>
            </div>
          `
      }
    `;
  } else if (r.phase === "VOTE_TIE") {
    bodyHtml = `
      <div class="glass-card" style="border-color:#ffd60a;text-align:center;">
        <span class="pill" style="color:#ffd60a;border-color:#ffd60a;">НИЧЬЯ ПО ГОЛОСАМ</span>
        <div style="margin-top:10px;line-height:1.45;">${esc(r.dayBanner)}</div>
      </div>
      ${
        isMod
          ? `
            <button class="btn-gold" id="m-revote">🔄 Провести переголосование</button>
            <button class="btn-outline" id="m-next-night" style="margin-top:10px;">🌙 Оставить всех и начать ночь ${(r.nightNumber || 0) + 1}</button>
          `
          : `<div style="text-align:center;color:var(--text-sec);">Ведущий решает: переголосование или переход к ночи...</div>`
      }
    `;
  } else if (r.phase === "EXILE_CHOICE") {
    const exiled = r.players?.[r.exiledPlayerId];
    const isExiled = myId === r.exiledPlayerId;
    bodyHtml = `
      <div class="glass-card" style="border-color:var(--crimson);text-align:center;">
        <span class="pill crimson">ИЗГНАНИЕ</span>
        <div style="margin-top:10px;font-weight:700;">${esc(r.dayBanner)}</div>
      </div>
      ${
        isExiled
          ? `
            <div style="text-align:center;margin-bottom:10px;font-weight:600;">Хотите показать свою карту всем игрокам?</div>
            <button class="btn-gold" id="m-show-card">🃏 Показать мою карту всем</button>
            <button class="btn-outline" id="m-hide-card" style="margin-top:10px;">🔒 Скрыть карту</button>
          `
          : `
            <div class="glass-card" style="text-align:center;color:var(--text-sec);">
              Ожидаем, пока ${esc(exiled?.name || "игрок")} решит — показывать карту или нет...
            </div>
            ${isMod ? `<button class="btn-outline" id="m-hide-card">Продолжить без показа карты (Ведущий)</button>` : ""}
          `
      }
    `;
  } else if (r.phase === "DAY_DONE") {
    const exiled = r.players?.[r.exiledPlayerId];
    const rev = exiled ? r.revealedRoles?.[exiled.id] : null;
    const ro = rev ? MAFIA_ROLES[rev] : null;
    bodyHtml = `
      <div class="glass-card gold" style="text-align:center;">
        <span class="pill">ИТОГ ДНЯ ${r.dayNumber}</span>
        <div style="margin-top:10px;">${esc(r.dayBanner || "День завершён.")}</div>
        ${
          ro
            ? `<div style="font-size:52px;margin-top:12px;">${ro.emoji}</div><div style="font-weight:800;color:${ro.color};margin-top:4px;">${esc(exiled.name)} открыл карту: ${ro.title}</div>`
            : ""
        }
      </div>
      ${
        isMod
          ? `<button class="btn-gold" id="m-next-night">🌙 Начать ночь ${(r.nightNumber || 0) + 1}</button>`
          : `<div style="text-align:center;color:var(--text-sec);">Ожидаем, пока ведущий объявит ночь...</div>`
      }
    `;
  } else if (r.phase === "MODERATOR_DECISION") {
    bodyHtml = `
      <div class="glass-card" style="border-color:#ffd60a;text-align:center;">
        <span class="pill" style="color:#ffd60a;border-color:#ffd60a;">⚔️ ФИНАЛ 1 НА 1</span>
        <div style="font-size:21px;font-weight:800;color:var(--gold);margin-top:10px;">Мафия и Маньяк остались 1 на 1!</div>
        <div style="color:var(--text-sec);margin-top:6px;">
          ${isMod ? "Выберите, кому присудить победу в этой партии:" : "Ведущий решает, кто победил в финальной дуэли..."}
        </div>
      </div>
      ${
        isMod
          ? `
            <button class="btn-gold" id="m-pick-mafia">🔫 Победа Мафии</button>
            <button class="btn-outline" id="m-pick-maniac" style="margin-top:10px;border-color:#ff9800;color:#ff9800;">🔪 Победа Маньяка</button>
          `
          : ""
      }
    `;
  } else if (r.phase === "FINISHED") {
    const banner = r.winner === "civilians" ? "ПОБЕДА МИРНЫХ" : r.winner === "mafia" ? "ПОБЕДА МАФИИ" : "ПОБЕДА МАНЬЯКА";
    const accent = r.winner === "civilians" ? "#2ecc71" : r.winner === "mafia" ? "#e53935" : "#ff9800";
    bodyHtml = `
      <div class="glass-card" style="border-color:${accent};text-align:center;">
        <span class="pill" style="color:${accent};border-color:${accent};">${banner}</span>
        <div style="margin-top:12px;line-height:1.45;">${esc(r.winnerReason)}</div>
      </div>
      <div class="glass-card">
        <div style="font-weight:700;margin-bottom:8px;">Все роли партии</div>
        ${players
          .map((p) => {
            const ro = MAFIA_ROLES[p.role] || MAFIA_ROLES.civilian;
            return `<div class="row-between" style="padding:6px 0;"><span style="color:${p.alive ? "var(--text)" : "var(--text-muted)"};">${p.alive ? "" : "☠️ "}${esc(p.name)}</span><span class="pill" style="color:${ro.color};border-color:${ro.color}66;">${ro.emoji} ${ro.title}</span></div>`;
          })
          .join("")}
      </div>
      <button class="btn-outline" id="m-open-history">📜 История всех ночей (${(r.history || []).length})</button>
      ${isHost || isMod ? `<button class="btn-gold" id="m-back-lobby" style="margin-top:10px;">🔄 Новая партия (в лобби)</button>` : ""}
    `;
  }

  const myHeaderHtml = (() => {
    if (!me || r.phase === "LOBBY" || r.phase === "ROLE_SETUP") return "";
    const myRo = MAFIA_ROLES[me.role] || MAFIA_ROLES.civilian;
    const isGhost = !me.alive && !isMod;
    const col = isGhost ? "#b388ff" : myRo.color;
    return `
      <div class="row-between" style="padding:8px 12px;border-radius:12px;margin-bottom:10px;background:${col}1f;border:1px solid ${col}77;">
        <span style="font-weight:700;font-size:13.5px;color:${col};">${isGhost ? "👻" : myRo.emoji} ${esc(me.name)} (${myRo.title})</span>
        ${isGhost ? `<span class="pill" style="color:#b388ff;border-color:#b388ff88;">👻 ПРИЗРАК</span>` : ""}
      </div>
    `;
  })();

  appEl.innerHTML = `
    <div class="screen">
      <div class="topbar">
        <button class="back-btn" id="m-leave">←</button>
        <div>
          <div class="topbar-sub">${esc(phaseLabels[r.phase] || "Мафия")}</div>
          <div class="topbar-title">Код: ${esc(r.code)}</div>
        </div>
      </div>
      ${myHeaderHtml}
      ${
        isMod && r.phase !== "LOBBY" && r.phase !== "ROLE_SETUP" && r.phase !== "FINISHED"
          ? `
          <div class="grid-2" style="margin-bottom:12px;">
            <button class="btn-outline" id="m-top-roles" style="height:40px;font-size:13px;border-color:var(--gold-border);color:var(--gold);">🎩 Список ролей</button>
            <button class="btn-outline" id="m-top-history" style="height:40px;font-size:13px;border-color:var(--gold-border);color:var(--gold);">📜 История (${(r.history || []).length})</button>
          </div>
        `
          : ""
      }
      ${bodyHtml}
      ${
        r.phase !== "LOBBY" && r.phase !== "FINISHED"
          ? `<div class="ingame-settings-corner">⚙ Ведущий: ${r.hostIsModerator ? "Хост" : "Случ."} • Вылет: ${
              (r.revealOnElimination || "choice") === "auto"
                ? "Авто"
                : (r.revealOnElimination || "choice") === "never"
                  ? "Нет"
                  : "По жел."
            }</div>`
          : ""
      }
    </div>
  `;

  document.getElementById("m-leave").onclick = () => {
    if (r.phase !== "LOBBY") deps.showExitConfirmModal(() => mafiaLeaveRoom(true));
    else mafiaLeaveRoom(false);
  };
  const topRoles = document.getElementById("m-top-roles");
  if (topRoles) topRoles.onclick = () => showMafiaRolesModal(r);
  const topHist = document.getElementById("m-top-history");
  if (topHist) topHist.onclick = () => showMafiaHistoryModal(r, true);
  const openHist = document.getElementById("m-open-history");
  if (openHist) openHist.onclick = () => showMafiaHistoryModal(r, isMod || r.phase === "FINISHED");

  const copyEl = document.getElementById("m-copy-code");
  if (copyEl) {
    copyEl.onclick = async () => {
      try { await navigator.clipboard.writeText(r.code); } catch {}
      mafiaState.copiedCode = true;
      renderHostApp();
    };
  }
  appEl.querySelectorAll("[data-mkick]").forEach((btn) => {
    btn.onclick = async () => {
      const tid = btn.dataset.mkick;
      const np = { ...(r.players || {}) };
      delete np[tid];
      await fbReq("DELETE", `/rooms/mafia_${r.code}/players/${tid}.json`).catch(() => {});
      await putMafiaRoom({ ...r, players: np, updatedAt: Date.now() });
    };
  });
  const togHost = document.getElementById("m-toggle-hostmod");
  if (togHost && isHost) {
    togHost.onclick = () => putMafiaRoom({ ...r, hostIsModerator: !r.hostIsModerator, updatedAt: Date.now() });
  }
  if (isHost) {
    appEl.querySelectorAll("[data-mreveal]").forEach((btn) => {
      btn.onclick = () => {
        const mode = btn.dataset.mreveal;
        if (!mode || mode === (r.revealOnElimination || "choice")) return;
        putMafiaRoom({ ...r, revealOnElimination: mode, updatedAt: Date.now() });
      };
    });
  }
  const ghostRevealBtn = document.getElementById("m-ghost-reveal");
  if (ghostRevealBtn && me && !me.alive) {
    ghostRevealBtn.onclick = () => {
      const rev = { ...(r.revealedRoles || {}), [me.id]: me.role };
      putMafiaRoom({ ...r, revealedRoles: rev, updatedAt: Date.now() });
    };
  }
  const startLobby = document.getElementById("m-start-lobby");
  if (startLobby) {
    startLobby.onclick = () => {
      const ids = Object.keys(r.players || {});
      const modId = r.hostIsModerator ? r.hostId : ids[Math.floor(Math.random() * ids.length)];
      const up = {};
      Object.entries(r.players || {}).forEach(([id, p]) => {
        up[id] = { ...p, role: id === modId ? "host_mod" : "", alive: true };
      });
      mafiaState.manualMode = false;
      mafiaState.manualAssignments = {};
      putMafiaRoom({
        ...r,
        phase: "ROLE_SETUP",
        moderatorId: modId,
        manualRoles: false,
        players: up,
        nightNumber: 0,
        dayNumber: 0,
        history: [],
        revealedRoles: {},
        winner: "",
        winnerReason: "",
        alibiPlayerId: "",
        commissarChecks: {},
        lastDoctorTarget: "",
        lastButterflyTarget: "",
        updatedAt: Date.now(),
      });
    };
  }
  const togMan = document.getElementById("m-toggle-manual");
  if (togMan) {
    togMan.onclick = () => {
      mafiaState.manualMode = !mafiaState.manualMode;
      renderHostApp();
    };
  }
  appEl.querySelectorAll("[data-massign]").forEach((btn) => {
    btn.onclick = () => {
      if (btn.disabled) return;
      const [pid, rid] = btn.dataset.massign.split(":");
      if (mafiaState.manualAssignments[pid] === rid) {
        delete mafiaState.manualAssignments[pid];
      } else {
        mafiaState.manualAssignments[pid] = rid;
      }
      renderHostApp();
    };
  });
  const confRoles = document.getElementById("m-confirm-roles");
  if (confRoles) {
    confRoles.onclick = () => {
      const nonMods = Object.keys(r.players || {}).filter((id) => id !== r.moderatorId);
      const up = { ...(r.players || {}) };
      up[r.moderatorId] = { ...up[r.moderatorId], role: "host_mod", alive: true };
      if (mafiaState.manualMode) {
        nonMods.forEach((pid) => {
          up[pid] = { ...up[pid], role: mafiaState.manualAssignments[pid] || "civilian", alive: true };
        });
      } else {
        const pool = rolesForPlayerCount(Object.keys(up).length).filter((x) => x !== "host_mod");
        for (let i = pool.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [pool[i], pool[j]] = [pool[j], pool[i]];
        }
        nonMods.forEach((pid, i) => {
          up[pid] = { ...up[pid], role: pool[i] || "civilian", alive: true };
        });
      }
      putMafiaRoom({ ...r, phase: "ROLE_REVEAL", manualRoles: mafiaState.manualMode, players: up, updatedAt: Date.now() });
    };
  }
  const startNightFn = () => {
    const nextN = (r.nightNumber || 0) + 1;
    const first = nextAliveNightRole(r, null);
    const base = {
      ...r,
      phase: "NIGHT",
      nightNumber: nextN,
      activeNightRole: first,
      pendingTargets: {},
      confirmedTargets: {},
      nightCommissarActor: "",
      nightCommissarTarget: "",
      nightCommissarIsMafia: false,
      nightMafiaActors: [],
      nightMafiaTarget: "",
      nightDoctorActor: "",
      nightDoctorTarget: "",
      nightButterflyActor: "",
      nightButterflyTarget: "",
      nightManiacActor: "",
      nightManiacTarget: "",
      lastActionFeedback: {},
      lastActionColor: {},
      exiledPlayerId: "",
      dayBanner: "",
      updatedAt: Date.now(),
    };
    putMafiaRoom(first ? base : resolveNight(base));
  };
  const startNightBtn = document.getElementById("m-start-night") || document.getElementById("m-next-night");
  if (startNightBtn) startNightBtn.onclick = startNightFn;

  appEl.querySelectorAll("[data-mpick]").forEach((row) => {
    const tid = row.dataset.mpick;
    if (!tid) return;
    row.onclick = async () => {
      const ts = nextTs(r.updatedAt);
      const np = { ...(r.pendingTargets || {}), [myId]: tid };
      mafiaState.inFlightWrites += 1;
      mafiaState.room = { ...r, pendingTargets: np, updatedAt: ts };
      renderHostApp();
      try {
        await Promise.all([
          fbReq("PUT", `/rooms/mafia_${r.code}/pendingTargets/${myId}.json`, tid),
          fbReq("PUT", `/rooms/mafia_${r.code}/updatedAt.json`, ts),
        ]);
      } catch {} finally {
        mafiaState.inFlightWrites = Math.max(0, mafiaState.inFlightWrites - 1);
      }
    };
  });
  const confNight = document.getElementById("m-confirm-night");
  if (confNight) {
    confNight.onclick = () => {
      const tid = r.pendingTargets?.[myId];
      if (!tid) return;
      if (me?.role === "mafia" && tid === myId) {
        showSelfConfirmModal(
          "Выбор против себя",
          "Вы выбрали самого себя в качестве цели Мафии! Вы точно уверены?",
          () => mafiaConfirmNightChoice(tid)
        );
      } else {
        mafiaConfirmNightChoice(tid);
      }
    };
  }
  const startDayBtn = document.getElementById("m-start-day");
  if (startDayBtn) {
    startDayBtn.onclick = () =>
      putMafiaRoom({
        ...r,
        phase: "DAY",
        dayNumber: (r.dayNumber || 0) + 1,
        nominees: [],
        dayVotes: {},
        tieCandidates: [],
        exiledPlayerId: "",
        dayBanner: "",
        updatedAt: Date.now(),
      });
  }
  const startVotBtn = document.getElementById("m-start-voting");
  if (startVotBtn) {
    startVotBtn.onclick = () => {
      const q = buildVotingQueue(r);
      if (!q.length) {
        putMafiaRoom({ ...r, phase: "DAY_DONE", dayBanner: "Нет игроков, которые могут голосовать.", updatedAt: Date.now() });
      } else {
        putMafiaRoom({ ...r, phase: "NOMINATION", turnQueue: q, turnIndex: 0, nominees: [], dayVotes: {}, tieCandidates: [], updatedAt: Date.now() });
      }
    };
  }
  appEl.querySelectorAll("[data-mnom]").forEach((btn) => {
    btn.onclick = () => {
      const tid = btn.dataset.mnom || "";
      const curNom = [...(r.nominees || [])];
      if (tid && !curNom.includes(tid)) curNom.push(tid);
      const nextIdx = (r.turnIndex || 0) + 1;
      if (nextIdx < (r.turnQueue || []).length) {
        putMafiaRoom({ ...r, nominees: curNom, turnIndex: nextIdx, updatedAt: Date.now() });
      } else if (!curNom.length) {
        putMafiaRoom({ ...r, phase: "DAY_DONE", nominees: [], dayBanner: "Никто не был выставлен на голосование — город засыпает.", updatedAt: Date.now() });
      } else {
        putMafiaRoom({ ...r, phase: "VOTING", nominees: curNom, turnIndex: 0, dayVotes: {}, updatedAt: Date.now() });
      }
    };
  });
  appEl.querySelectorAll("[data-mvote]").forEach((btn) => {
    btn.onclick = () => {
      const choice = btn.dataset.mvote;
      const submitVote = () => {
        const newVotes = { ...(r.dayVotes || {}), [myId]: choice };
        const nextIdx = (r.turnIndex || 0) + 1;
        if (nextIdx < (r.turnQueue || []).length) {
          putMafiaRoom({ ...r, dayVotes: newVotes, turnIndex: nextIdx, updatedAt: Date.now() });
        } else {
          putMafiaRoom(resolveDayVotes({ ...r, dayVotes: newVotes }));
        }
      };
      if (choice === myId) {
        showSelfConfirmModal(
          "Голос за себя",
          "Вы голосуете за изгнание самого себя! Вы точно уверены?",
          submitVote
        );
      } else {
        submitVote();
      }
    };
  });
  const revoteBtn = document.getElementById("m-revote");
  if (revoteBtn) {
    revoteBtn.onclick = () => {
      const q = buildVotingQueue(r);
      putMafiaRoom({
        ...r,
        phase: "VOTING",
        nominees: (r.tieCandidates || []).length ? r.tieCandidates : r.nominees || [],
        turnQueue: q,
        turnIndex: 0,
        dayVotes: {},
        tieCandidates: [],
        updatedAt: Date.now(),
      });
    };
  }
  const respondExile = (show) => {
    const exiled = r.players?.[r.exiledPlayerId];
    const rev = { ...(r.revealedRoles || {}) };
    if (show && exiled) rev[exiled.id] = exiled.role;
    putMafiaRoom(checkWinner({ ...r, phase: "DAY_DONE", revealedRoles: rev, updatedAt: Date.now() }));
  };
  const showCardBtn = document.getElementById("m-show-card");
  if (showCardBtn) showCardBtn.onclick = () => respondExile(true);
  const hideCardBtn = document.getElementById("m-hide-card");
  if (hideCardBtn) hideCardBtn.onclick = () => respondExile(false);

  const pickWinner = (w) =>
    putMafiaRoom({
      ...r,
      phase: "FINISHED",
      winner: w,
      winnerReason:
        w === "maniac"
          ? "Мафия и Маньяк остались 1 на 1 — по решению ведущего побеждает Маньяк!"
          : "Мафия и Маньяк остались 1 на 1 — по решению ведущего побеждает Мафия!",
      updatedAt: Date.now(),
    });
  const pickMaf = document.getElementById("m-pick-mafia");
  if (pickMaf) pickMaf.onclick = () => pickWinner("mafia");
  const pickMan = document.getElementById("m-pick-maniac");
  if (pickMan) pickMan.onclick = () => pickWinner("maniac");

  const backLob = document.getElementById("m-back-lobby");
  if (backLob) {
    backLob.onclick = () => {
      const up = {};
      Object.entries(r.players || {}).forEach(([id, p]) => {
        up[id] = { ...p, role: "", alive: true };
      });
      putMafiaRoom({
        ...r,
        phase: "LOBBY",
        moderatorId: "",
        players: up,
        nightNumber: 0,
        dayNumber: 0,
        activeNightRole: "",
        pendingTargets: {},
        confirmedTargets: {},
        lastDoctorTarget: "",
        lastButterflyTarget: "",
        alibiPlayerId: "",
        commissarChecks: {},
        history: [],
        nominees: [],
        dayVotes: {},
        tieCandidates: [],
        exiledPlayerId: "",
        dayBanner: "",
        revealedRoles: {},
        winner: "",
        winnerReason: "",
        updatedAt: Date.now(),
      });
    };
  }
}
