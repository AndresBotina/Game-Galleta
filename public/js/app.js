// Punto de entrada: conecta los botones, se queda escuchando las novedades del servidor y decide qué pantalla mostrar.

import { api, loadSession, saveSession, loadName, saveName } from "./api.js";
import { createBoard } from "./board.js";
import { showScreen, setRoomTag, renderLobby, renderGame, bumpScores } from "./screens.js";
import { createReactions } from "./reactions.js";
import { createEffects } from "./effects.js";
import * as sound from "./sound.js";
import { toast } from "./toast.js";

// El servidor espera hasta 8 s una novedad antes de responder (long-polling).
// Le damos 2 s más de margen para el viaje por la red; si pasa de ahí, la consulta se dio por perdida.
const WAIT_TIMEOUT_MS = 10000;
const RETRY_MS = 1500; // pausa antes de reintentar cuando falla la conexión
const $ = (id) => document.getElementById(id);

let session = loadSession(); // { code, playerId }
let state = null;
let loopId = 0;          // sube cada vez que arrancamos o paramos la escucha; un ciclo viejo se da cuenta y termina
let pollCtrl = null;     // para cancelar la consulta en curso
let moving = null;       // la raya propia que va en camino al servidor (o null)

const board = createBoard($("board"), onEdge);
const reactions = createReactions(() => (session && state ? { session, state } : null), sound.pop);
const effects = createEffects({ sound, board, screens: { bumpScores } });
sound.setupSound($("soundBtn"));

// ---------- Estado ----------

const isMyTurn = () => state?.status === "playing" && state.turn === state.you;

// quiet: solo poner al día la pantalla, sin animaciones, sonidos ni reacciones
// (al volver a la app o recuperar la conexión: eso pasó mientras no mirábamos).
function apply(next, { quiet = false } = {}) {
  // Ignora respuestas viejas que lleguen tarde.
  if (state && next.code === state.code && next.v < state.v) return;
  // Mientras va nuestra jugada puede llegar un estado más nuevo (una reacción, alguien que entra)
  // que todavía no trae nuestra raya. La conservamos hasta que responda el move, para que no se borre.
  if (moving && next.status === "playing" && !(moving in next.lines)) {
    next.lines = { ...next.lines, [moving]: next.you };
  }
  const wasMyTurn = isMyTurn();
  const prev = state;
  state = next;
  setRoomTag(state.code);
  if (quiet) reactions.reset(state);
  else reactions.show(state);

  if (state.status === "lobby") {
    renderLobby(state);
    showScreen("lobby");
    return;
  }
  renderGame(state);
  board.render(state, { myTurn: isMyTurn() && !moving });
  showScreen("game");
  if (!quiet) effects.play(prev, state);
  if (!wasMyTurn && isMyTurn()) navigator.vibrate?.(40);
}

function enterRoom(playerId, next) {
  session = { code: next.code, playerId };
  saveSession(session);
  history.replaceState(null, "", `/?sala=${next.code}`);
  state = null;
  reactions.reset(next);
  apply(next);
  startPolling();
}

function exitRoom(message) {
  stopPolling();
  saveSession(null);
  session = null;
  state = null;
  setRoomTag(null);
  history.replaceState(null, "", "/");
  showScreen("home");
  if (message) toast(message);
}

// ---------- Escuchar novedades (long-polling) ----------
// Le mandamos al servidor la versión que tenemos; él responde apenas haya algo nuevo
// (o a los 8 s si no pasó nada) y volvemos a preguntar de una. Siempre hay una sola consulta abierta.

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// resync: la primera consulta pide el estado de una (sin `v`) y lo pinta en silencio.
// También después de un error de conexión: lo que pasó mientras tanto no se anima.
async function pollLoop(id, resync) {
  while (id === loopId && session) {
    pollCtrl = new AbortController();
    const started = Date.now();
    try {
      const { state: next } = await api(
        "state",
        { ...session, v: resync ? undefined : state?.v },
        { timeout: WAIT_TIMEOUT_MS, signal: pollCtrl.signal },
      );
      if (id !== loopId) return;
      // Mientras va nuestra jugada, solo aceptamos estados más nuevos: uno igual
      // borraría la raya que ya dibujamos.
      if (!moving || next.v > state.v) apply(next, { quiet: resync });
      resync = false;
    } catch (err) {
      if (id !== loopId) return;
      if (err.status === 403 || err.status === 404) return exitRoom(err.message);
      resync = true;
      // Si falló rápido (sin internet), esperamos un poco para no martillar al servidor.
      // Si falló porque se acabó el tiempo, ya esperamos bastante: reintentamos de una.
      const elapsed = Date.now() - started;
      if (!err.aborted && elapsed < RETRY_MS) await wait(RETRY_MS - elapsed);
    }
  }
}

// Pide el estado de una, sin esperar novedades (sin `v`). Sirve para deshacer
// una raya optimista que el servidor rechazó: el estado que llega tiene la misma versión.
async function fetchNow() {
  if (!session) return;
  try {
    const { state: next } = await api("state", session);
    apply(next);
  } catch (err) {
    if (err.status === 403 || err.status === 404) exitRoom(err.message);
  }
}

function startPolling(resync = false) {
  stopPolling();
  pollLoop(++loopId, resync);
}

function stopPolling() {
  loopId++;
  pollCtrl?.abort();
  pollCtrl = null;
}

// Al volver a la app (pantalla apagada, cambio de app) o cuando vuelve el internet,
// la consulta que estaba abierta pudo quedar congelada: la cortamos y preguntamos de una.
function refresh() {
  if (session) startPolling(true);
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") refresh();
});
window.addEventListener("online", refresh);

// ---------- Acciones ----------

function readName() {
  const name = $("name").value.trim();
  if (!name) {
    toast("Escribe tu nombre primero.");
    $("name").focus();
    return null;
  }
  saveName(name);
  return name;
}

async function withButton(button, fn) {
  button.disabled = true;
  try {
    await fn();
  } catch (err) {
    toast(err.message);
  } finally {
    button.disabled = false;
  }
}

$("createBtn").addEventListener("click", (ev) => {
  const name = readName();
  if (!name) return;
  withButton(ev.currentTarget, async () => {
    const r = await api("create", { name, size: Number($("size").value) });
    enterRoom(r.playerId, r.state);
  });
});

$("joinBtn").addEventListener("click", (ev) => {
  const name = readName();
  if (!name) return;
  const code = $("joinCode").value.trim().toUpperCase();
  if (!/^[A-Z]{4}$/.test(code)) {
    toast("El código de la sala tiene 4 letras.");
    $("joinCode").focus();
    return;
  }
  withButton(ev.currentTarget, async () => {
    const playerId = session?.code === code ? session.playerId : undefined;
    const r = await api("join", { code, name, playerId });
    enterRoom(r.playerId, r.state);
  });
});

$("joinCode").addEventListener("input", (ev) => {
  ev.target.value = ev.target.value.toUpperCase().replace(/[^A-Z]/g, "");
});
$("joinCode").addEventListener("keydown", (ev) => {
  if (ev.key === "Enter") $("joinBtn").click();
});

$("copyBtn").addEventListener("click", async () => {
  const input = $("shareLink");
  try {
    if (navigator.share) {
      await navigator.share({ title: "Desparche", text: `Únete a mi partida en Desparche, sala ${state.code}`, url: input.value });
      return;
    }
    await navigator.clipboard.writeText(input.value);
    toast("Enlace copiado.");
  } catch (err) {
    if (err?.name === "AbortError") return; // cerró el menú de compartir
    input.select();
    toast("Selecciona el enlace y cópialo.");
  }
});

$("startBtn").addEventListener("click", (ev) => {
  withButton(ev.currentTarget, async () => {
    const r = await api("start", session);
    apply(r.state);
  });
});

$("rematchBtn").addEventListener("click", (ev) => {
  withButton(ev.currentTarget, async () => {
    const r = await api("rematch", session);
    apply(r.state);
  });
});

async function leave() {
  const current = session;
  exitRoom();
  try { await api("leave", current); } catch { /* ya salimos de todos modos */ }
}

$("leaveLobbyBtn").addEventListener("click", leave);
$("leaveGameBtn").addEventListener("click", () => {
  if (state?.status === "playing" && !confirm("¿Seguro que quieres salir de la partida?")) return;
  leave();
});

async function onEdge(key) {
  if (!isMyTurn() || moving || key in state.lines) return;
  moving = key;
  // Se dibuja al instante; el servidor confirma (y decide si cerraste un cuadrito).
  state.lines = { ...state.lines, [key]: state.you };
  board.render(state, { myTurn: false });
  effects.ownLine(); // suena ya; cuando el servidor confirme no vuelve a sonar
  try {
    const r = await api("move", { ...session, edge: key });
    apply(r.state);
  } catch (err) {
    toast(err.message);
    moving = null;
    await fetchNow(); // borra la raya que dibujamos antes de tiempo
  } finally {
    moving = null;
  }
}

// ---------- Arranque ----------

async function init() {
  $("name").value = loadName();
  const urlCode = new URLSearchParams(location.search).get("sala")?.toUpperCase() ?? "";
  if (urlCode) $("joinCode").value = urlCode;

  if (session && (!urlCode || urlCode === session.code)) {
    try {
      const { state: next } = await api("state", session);
      reactions.reset(next);
      apply(next);
      startPolling();
      return;
    } catch {
      saveSession(null);
      session = null;
    }
  }
  showScreen("home");
  if (urlCode) ($("name").value ? $("joinBtn") : $("name")).focus();
}

init();
