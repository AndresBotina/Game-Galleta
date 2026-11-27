// Punto de entrada: conecta los botones, consulta el servidor cada segundo y decide qué pantalla mostrar.

import { api, loadSession, saveSession, loadName, saveName } from "./api.js";
import { createBoard } from "./board.js";
import { showScreen, setRoomTag, renderLobby, renderGame } from "./screens.js";
import { toast } from "./toast.js";

const POLL_MS = 1200;
const $ = (id) => document.getElementById(id);

let session = loadSession(); // { code, playerId }
let state = null;
let pollTimer = null;
let polling = false; // hay una consulta en curso
let moving = false;  // hay una jugada propia en camino

const board = createBoard($("board"), onEdge);

// ---------- Estado ----------

const isMyTurn = () => state?.status === "playing" && state.turn === state.you;

function apply(next) {
  // Ignora respuestas viejas que lleguen tarde.
  if (state && next.code === state.code && next.v < state.v) return;
  const wasMyTurn = isMyTurn();
  state = next;
  setRoomTag(state.code);

  if (state.status === "lobby") {
    renderLobby(state);
    showScreen("lobby");
    return;
  }
  renderGame(state);
  board.render(state, { myTurn: isMyTurn() });
  showScreen("game");
  if (!wasMyTurn && isMyTurn()) navigator.vibrate?.(40);
}

function enterRoom(playerId, next) {
  session = { code: next.code, playerId };
  saveSession(session);
  history.replaceState(null, "", `/?sala=${next.code}`);
  state = null;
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

// ---------- Consulta periódica ----------

async function poll() {
  if (!session || polling) return;
  polling = true;
  try {
    const { state: next } = await api("state", session);
    if (!moving) apply(next);
  } catch (err) {
    if (err.status === 403 || err.status === 404) exitRoom(err.message);
  } finally {
    polling = false;
  }
}

function startPolling() {
  stopPolling();
  pollTimer = setInterval(poll, POLL_MS);
}

function stopPolling() {
  clearInterval(pollTimer);
  pollTimer = null;
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") poll();
});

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
  moving = true;
  // Se dibuja al instante; el servidor confirma (y decide si cerraste un cuadrito).
  state.lines = { ...state.lines, [key]: state.you };
  board.render(state, { myTurn: false });
  try {
    const r = await api("move", { ...session, edge: key });
    apply(r.state);
  } catch (err) {
    toast(err.message);
    moving = false;
    await poll();
  } finally {
    moving = false;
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
