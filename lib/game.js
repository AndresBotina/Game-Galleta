// Reglas del juego (puntos y cajas, "la galleta"). Todo lo que decide quién juega y quién gana pasa aquí,
// en el servidor, para que ningún celular pueda hacer trampa.

export const MAX_PLAYERS = 4;
export const MIN_PLAYERS = 2;
export const SIZES = [3, 4, 5, 6, 7];
export const ONLINE_MS = 15_000; // sin noticias en este tiempo = desconectado
export const SKIP_MS = 45_000;   // si quien tiene el turno está desconectado tanto tiempo, se salta

// Reacciones: los únicos emojis que se pueden mandar.
export const REACTIONS = ["😂", "🔥", "😱", "👏", "😤", "🐢"];
export const REACT_PAUSE_MS = 700;  // si un jugador manda otra antes de esto, se ignora
export const REACT_KEEP = 10;       // cuántas guardamos por sala
export const REACT_SHOW_MS = 5000;  // las de hace más tiempo ya no se mandan a los celulares

export class GameError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function newGame(code, size, player, now) {
  return {
    code,
    size,
    status: "lobby", // lobby | playing | over
    players: [{ id: player.id, name: player.name, score: 0, seen: now, gone: false }],
    turn: 0,
    starter: 0,
    lines: {},  // "h2_3" -> índice del jugador que la trazó
    boxes: {},  // "r_c"  -> índice del dueño del cuadrito
    last: null,
    reactions: [], // { id, from, emoji, at }: las últimas REACT_KEEP
    reactSeq: 0,   // id de la última reacción; solo sube, nunca se repite en la sala
    v: 1,
  };
}

export function parseEdge(key, n) {
  const m = /^([hv])(\d+)_(\d+)$/.exec(String(key));
  if (!m) return null;
  const t = m[1], r = +m[2], c = +m[3];
  const ok = t === "h" ? r <= n && c < n : r < n && c <= n;
  return ok ? { t, r, c, k: key } : null;
}

export function boxesOf(e, n) {
  const b = [];
  if (e.t === "h") {
    if (e.r > 0) b.push([e.r - 1, e.c]);
    if (e.r < n) b.push([e.r, e.c]);
  } else {
    if (e.c > 0) b.push([e.r, e.c - 1]);
    if (e.c < n) b.push([e.r, e.c]);
  }
  return b;
}

export function sides(r, c, lines) {
  return (`h${r}_${c}` in lines) + (`h${r + 1}_${c}` in lines) + (`v${r}_${c}` in lines) + (`v${r}_${c + 1}` in lines);
}

export function activePlayers(g) {
  return g.players.filter((p) => !p.gone);
}

export function hostIndex(g) {
  return g.players.findIndex((p) => !p.gone);
}

export function indexOf(g, playerId) {
  if (!playerId) return -1;
  return g.players.findIndex((p) => p.id === playerId);
}

// Deja solo los jugadores de los puestos `keep` (en ese orden). Como las reacciones guardan
// el puesto de quien las mandó, se lo corregimos; las de quien ya no está se borran.
function keepPlayers(g, keep) {
  const newIndex = new Map(keep.map((old, i) => [old, i]));
  g.players = keep.map((old) => g.players[old]);
  g.reactions = g.reactions
    .filter((r) => newIndex.has(r.from))
    .map((r) => ({ ...r, from: newIndex.get(r.from) }));
}

export function startRound(g, starter) {
  keepPlayers(g, g.players.flatMap((p, i) => (p.gone ? [] : [i])));
  if (g.players.length < MIN_PLAYERS) throw new GameError(400, "Se necesitan al menos 2 jugadores.");
  g.players.forEach((p) => (p.score = 0));
  g.status = "playing";
  g.lines = {};
  g.boxes = {};
  g.last = null;
  g.starter = starter % g.players.length;
  g.turn = g.starter;
  g.v++;
}

export function nextTurn(g) {
  const n = g.players.length;
  for (let k = 1; k <= n; k++) {
    const j = (g.turn + k) % n;
    if (!g.players[j].gone) {
      g.turn = j;
      return;
    }
  }
}

export function applyMove(g, i, key) {
  if (g.status !== "playing") throw new GameError(409, "La partida no está en juego.");
  if (g.turn !== i) throw new GameError(409, "Todavía no es tu turno.");
  const e = parseEdge(key, g.size);
  if (!e) throw new GameError(400, "Esa raya no existe.");
  if (key in g.lines) throw new GameError(409, "Esa raya ya está puesta.");

  g.lines[key] = i;
  g.last = key;
  let closed = false;
  for (const [r, c] of boxesOf(e, g.size)) {
    if (sides(r, c, g.lines) === 4) {
      g.boxes[`${r}_${c}`] = i;
      g.players[i].score++;
      closed = true;
    }
  }
  if (Object.keys(g.boxes).length === g.size * g.size) g.status = "over";
  else if (!closed) nextTurn(g);
  g.v++;
}

export function needsSkip(g, now) {
  if (g.status !== "playing") return false;
  const p = g.players[g.turn];
  return p.gone || now - p.seen > SKIP_MS;
}

export function skipInactive(g, now) {
  if (!needsSkip(g, now)) return;
  nextTurn(g);
  g.v++;
}

export function removePlayer(g, i) {
  if (g.status === "lobby") {
    keepPlayers(g, g.players.flatMap((_, j) => (j === i ? [] : [j])));
  } else {
    g.players[i].gone = true;
    if (g.status === "playing") {
      if (activePlayers(g).length < MIN_PLAYERS) g.status = "over";
      else if (g.turn === i) nextTurn(g);
    }
  }
  g.v++;
}

export function uniqueName(g, name) {
  const taken = new Set(activePlayers(g).map((p) => p.name.toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  for (let k = 2; ; k++) {
    const candidate = `${name.slice(0, 12)} ${k}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

// El jugador `i` manda una reacción. Si mandó otra hace menos de REACT_PAUSE_MS, se ignora
// sin error (devuelve false). Sube la versión para que el long-polling despierte a todos.
export function addReaction(g, i, emoji, now) {
  if (!REACTIONS.includes(emoji)) throw new GameError(400, "Esa reacción no existe.");
  const p = g.players[i];
  if (p.reactedAt != null && now - p.reactedAt < REACT_PAUSE_MS) return false;
  p.reactedAt = now;
  g.reactSeq++;
  g.reactions.push({ id: g.reactSeq, from: i, emoji, at: now });
  g.reactions = g.reactions.slice(-REACT_KEEP);
  g.v++;
  return true;
}

// Lo que ve cada celular: sin los ids secretos de los demás.
export function view(g, you, now) {
  return {
    code: g.code,
    size: g.size,
    status: g.status,
    turn: g.turn,
    host: hostIndex(g),
    you,
    last: g.last,
    lines: g.lines,
    boxes: g.boxes,
    v: g.v,
    // Solo las recientes: el celular anima las que no ha visto (por id).
    reactions: g.reactions
      .filter((r) => now - r.at < REACT_SHOW_MS)
      .map(({ id, from, emoji }) => ({ id, from, emoji })),
    players: g.players.map((p) => ({
      name: p.name,
      score: p.score,
      gone: !!p.gone,
      online: !p.gone && now - p.seen < ONLINE_MS,
    })),
  };
}
