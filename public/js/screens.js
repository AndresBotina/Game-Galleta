// Pinta la sala de espera y el marcador/estado de la partida a partir del estado del servidor.

import { replay } from "./board.js";

const MAX_PLAYERS = 4;
const $ = (id) => document.getElementById(id);

export function showScreen(name) {
  for (const id of ["home", "lobby", "game"]) $(id).hidden = id !== name;
}

export function setRoomTag(code) {
  const tag = $("roomTag");
  tag.hidden = !code;
  tag.textContent = code ? `Sala ${code}` : "";
}

function li(className = "") {
  const node = document.createElement("li");
  if (className) node.className = className;
  return node;
}

function span(className, text = "") {
  const node = document.createElement("span");
  node.className = className;
  node.textContent = text;
  return node;
}

export function renderLobby(state) {
  const link = `${location.origin}/?sala=${state.code}`;
  $("lobbyCode").textContent = state.code;
  $("shareLink").value = link;

  const active = state.players.filter((p) => !p.gone);
  $("lobbyCount").textContent = `${active.length}/${MAX_PLAYERS}`;

  const list = $("lobbyPlayers");
  list.textContent = "";
  state.players.forEach((p, i) => {
    if (p.gone) return;
    const item = li(`c${i}${p.online ? "" : " offline"}`);
    item.append(span("chip"), span("pname", p.name));
    if (i === state.you) item.append(span("badge", "tú"));
    if (i === state.host) item.append(span("badge", "anfitrión"));
    list.append(item);
  });
  for (let k = active.length; k < MAX_PLAYERS; k++) {
    const item = li("empty");
    item.append(span("chip"), span("pname", "Lugar libre"));
    list.append(item);
  }

  const isHost = state.you === state.host;
  const start = $("startBtn");
  start.hidden = !isHost;
  start.disabled = active.length < 2;
  $("lobbyInfo").textContent = isHost
    ? active.length < 2
      ? "Necesitas al menos 2 jugadores para empezar."
      : "Cuando estén todos, dale a empezar."
    : `Esperando a que ${state.players[state.host]?.name ?? "el anfitrión"} empiece la partida…`;
}

function winnersText(state) {
  const players = state.players.map((p, i) => ({ ...p, i })).filter((p) => !p.gone || p.score > 0);
  const best = Math.max(...players.map((p) => p.score));
  const winners = players.filter((p) => p.score === best);
  const plural = best === 1 ? "cuadrito" : "cuadritos";

  if (winners.length > 1) {
    return { text: `Empate entre ${winners.map((w) => w.name).join(" y ")} con ${best} ${plural}`, color: null };
  }
  const w = winners[0];
  return w.i === state.you
    ? { text: `¡Ganaste con ${best} ${plural}!`, color: w.i }
    : { text: `Ganó ${w.name} con ${best} ${plural}`, color: w.i };
}

export function renderGame(state) {
  const scores = $("scores");
  scores.textContent = "";
  state.players.forEach((p, i) => {
    const card = document.createElement("div");
    const classes = ["score", `c${i}`];
    if (state.status === "playing" && state.turn === i) classes.push("active");
    if (!p.online) classes.push("offline");
    if (p.gone) classes.push("gone");
    card.className = classes.join(" ");
    card.append(span("chip"), span("pname", p.name));
    if (i === state.you) card.append(span("you", "tú"));
    card.append(span("pts", String(p.score)));
    scores.append(card);
  });

  const status = $("status");
  status.classList.remove("c0", "c1", "c2", "c3");
  let color = state.turn;
  if (state.status === "over") {
    const result = winnersText(state);
    const isHost = state.you === state.host;
    status.textContent = isHost ? result.text : `${result.text}. Esperando revancha…`;
    color = result.color;
  } else if (state.turn === state.you) {
    status.textContent = "¡Tu turno!";
  } else {
    const p = state.players[state.turn];
    status.textContent = p.online ? `Turno de ${p.name}` : `Turno de ${p.name} (desconectado…)`;
  }
  if (color != null) status.classList.add(`c${color}`);

  $("rematchBtn").hidden = !(state.status === "over" && state.you === state.host);
}

// El número de quienes acaban de sumar da un saltico. Llamar después de renderGame.
export function bumpScores(indices) {
  const cards = $("scores").children;
  for (const i of indices) {
    const pts = cards[i]?.querySelector(".pts");
    if (pts) replay(pts, "bump");
  }
}
