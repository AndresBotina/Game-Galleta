// Pruebas de las reglas del juego (lib/game.js).
// Se corren con `npm test`, que usa el probador que ya trae Node: no hace falta instalar nada.

import { test } from "node:test";
import assert from "node:assert/strict";
import * as G from "../lib/game.js";

const T0 = 1_000_000; // un "ahora" fijo para que las pruebas no dependan del reloj

// Arma una partida ya empezada con los nombres que le pasemos.
function partida(size, nombres = ["Ana", "Beto"]) {
  const g = G.newGame("ABCD", size, { id: "id0", name: nombres[0] }, T0);
  nombres.slice(1).forEach((name, k) => {
    g.players.push({ id: `id${k + 1}`, name, score: 0, seen: T0, gone: false });
  });
  G.startRound(g, 0);
  return g;
}

// Pone varias rayas seguidas, cada una por quien tenga el turno en ese momento.
function jugar(g, ...rayas) {
  for (const r of rayas) G.applyMove(g, g.turn, r);
}

// ---------- Rayas y cuadritos ----------

test("parseEdge acepta rayas dentro del tablero y rechaza las de afuera", () => {
  assert.deepEqual(G.parseEdge("h2_1", 2), { t: "h", r: 2, c: 1, k: "h2_1" });
  assert.deepEqual(G.parseEdge("v1_2", 2), { t: "v", r: 1, c: 2, k: "v1_2" });
  assert.equal(G.parseEdge("h3_0", 2), null); // fila de más
  assert.equal(G.parseEdge("h0_2", 2), null); // horizontal no llega a la columna N
  assert.equal(G.parseEdge("v2_0", 2), null); // vertical no llega a la fila N
  assert.equal(G.parseEdge("x0_0", 2), null);
  assert.equal(G.parseEdge("h0_0; algo", 2), null);
  assert.equal(G.parseEdge(undefined, 2), null);
});

test("boxesOf: una raya del borde toca 1 cuadrito y una del medio toca 2", () => {
  const n = 2;
  assert.deepEqual(G.boxesOf(G.parseEdge("h0_0", n), n), [[0, 0]]);
  assert.deepEqual(G.boxesOf(G.parseEdge("h2_1", n), n), [[1, 1]]);
  assert.deepEqual(G.boxesOf(G.parseEdge("h1_0", n), n), [[0, 0], [1, 0]]);
  assert.deepEqual(G.boxesOf(G.parseEdge("v0_1", n), n), [[0, 0], [0, 1]]);
});

// ---------- Empezar ----------

test("no se puede empezar con un solo jugador", () => {
  const g = G.newGame("ABCD", 3, { id: "id0", name: "Ana" }, T0);
  assert.throws(() => G.startRound(g, 0), /al menos 2/);
});

test("startRound limpia el tablero, los puntos y sube la versión", () => {
  const g = partida(1);
  jugar(g, "h0_0", "h1_0", "v0_0", "v0_1");
  assert.equal(g.status, "over");
  const v = g.v;
  G.startRound(g, g.starter + 1);
  assert.equal(g.status, "playing");
  assert.deepEqual(g.lines, {});
  assert.deepEqual(g.boxes, {});
  assert.ok(g.players.every((p) => p.score === 0));
  assert.ok(g.v > v);
});

test("en la revancha empieza el siguiente y da la vuelta", () => {
  const g = partida(3, ["Ana", "Beto"]);
  assert.equal(g.turn, 0);
  G.startRound(g, g.starter + 1);
  assert.equal(g.turn, 1);
  G.startRound(g, g.starter + 1);
  assert.equal(g.turn, 0);
});

// ---------- Jugadas ----------

test("no se puede jugar fuera de turno, ni rayas inválidas o repetidas", () => {
  const g = partida(3);
  assert.throws(() => G.applyMove(g, 1, "h0_0"), /tu turno/);
  assert.throws(() => G.applyMove(g, 0, "h9_9"), /no existe/);
  G.applyMove(g, 0, "h0_0");
  assert.throws(() => G.applyMove(g, 1, "h0_0"), /ya está puesta/);
});

test("no se puede jugar si la partida no está en juego", () => {
  const g = G.newGame("ABCD", 3, { id: "id0", name: "Ana" }, T0);
  assert.throws(() => G.applyMove(g, 0, "h0_0"), /no está en juego/);
});

test("una raya que no cierra nada pasa el turno", () => {
  const g = partida(3);
  G.applyMove(g, 0, "h0_0");
  assert.equal(g.turn, 1);
  assert.equal(g.lines.h0_0, 0);
  assert.equal(g.last, "h0_0");
});

test("cerrar un cuadrito suma un punto y repite turno", () => {
  const g = partida(2);
  jugar(g, "h0_0", "h1_0", "v0_0"); // Ana, Beto, Ana
  assert.equal(g.turn, 1);
  G.applyMove(g, 1, "v0_1"); // Beto cierra el 0_0
  assert.equal(g.boxes["0_0"], 1);
  assert.equal(g.players[1].score, 1);
  assert.equal(g.turn, 1, "Beto juega otra vez");
  assert.equal(g.status, "playing");
});

test("una raya que cierra dos cuadritos da dos puntos", () => {
  const g = partida(2);
  // Todos los lados de los cuadritos 0_0 y 0_1 menos la raya del medio v0_1.
  jugar(g, "h0_0", "h0_1", "h1_0", "h1_1", "v0_0", "v0_2");
  const quien = g.turn;
  G.applyMove(g, quien, "v0_1");
  assert.equal(g.boxes["0_0"], quien);
  assert.equal(g.boxes["0_1"], quien);
  assert.equal(g.players[quien].score, 2);
  assert.equal(g.turn, quien);
});

test("la partida termina cuando todos los cuadritos tienen dueño", () => {
  const g = partida(1);
  jugar(g, "h0_0", "h1_0", "v0_0", "v0_1");
  assert.equal(g.status, "over");
  assert.equal(g.players[1].score, 1);
  assert.throws(() => G.applyMove(g, g.turn, "h0_0"), /no está en juego/);
});

test("cada jugada sube la versión exactamente en 1", () => {
  const g = partida(3);
  const v = g.v;
  jugar(g, "h0_0", "h0_1");
  assert.equal(g.v, v + 2);
});

// ---------- Turnos y conexión ----------

test("nextTurn se salta a los que se fueron", () => {
  const g = partida(3, ["Ana", "Beto", "Caro"]);
  g.players[1].gone = true;
  G.applyMove(g, 0, "h0_0");
  assert.equal(g.turn, 2);
});

test("se salta el turno de quien lleva 45 s sin noticias, no antes", () => {
  const g = partida(3);
  assert.equal(G.needsSkip(g, T0 + G.SKIP_MS), false);
  assert.equal(G.needsSkip(g, T0 + G.SKIP_MS + 1), true);
  const v = g.v;
  G.skipInactive(g, T0 + G.SKIP_MS + 1);
  assert.equal(g.turn, 1);
  assert.equal(g.v, v + 1);
});

test("skipInactive no hace nada si no hace falta", () => {
  const g = partida(3);
  const v = g.v;
  G.skipInactive(g, T0 + 1000);
  assert.equal(g.turn, 0);
  assert.equal(g.v, v);
});

// ---------- Salir ----------

test("salir en la sala de espera quita al jugador de la lista", () => {
  const g = G.newGame("ABCD", 3, { id: "id0", name: "Ana" }, T0);
  g.players.push({ id: "id1", name: "Beto", score: 0, seen: T0, gone: false });
  G.removePlayer(g, 0);
  assert.equal(g.players.length, 1);
  assert.equal(g.players[0].name, "Beto");
  assert.equal(G.hostIndex(g), 0, "Beto queda de anfitrión");
});

test("salir a mitad de partida pasa el turno si era el suyo", () => {
  const g = partida(3, ["Ana", "Beto", "Caro"]);
  G.removePlayer(g, 0);
  assert.equal(g.players[0].gone, true);
  assert.equal(g.turn, 1);
  assert.equal(g.status, "playing");
  assert.equal(G.hostIndex(g), 1, "el siguiente activo pasa a ser anfitrión");
});

test("si quedan menos de 2 activos, la partida termina", () => {
  const g = partida(3);
  G.removePlayer(g, 1);
  assert.equal(g.status, "over");
});

test("la revancha deja por fuera a los que se fueron", () => {
  const g = partida(3, ["Ana", "Beto", "Caro"]);
  G.removePlayer(g, 1);
  g.status = "over";
  G.startRound(g, g.starter + 1);
  assert.deepEqual(g.players.map((p) => p.name), ["Ana", "Caro"]);
});

// ---------- Nombres y lo que ve cada celular ----------

test("los nombres repetidos se desambiguan sin importar mayúsculas", () => {
  const g = partida(3, ["Caro", "Beto"]);
  assert.equal(G.uniqueName(g, "caro"), "caro 2");
  g.players.push({ id: "x", name: "caro 2", score: 0, seen: T0, gone: false });
  assert.equal(G.uniqueName(g, "Caro"), "Caro 3");
  assert.equal(G.uniqueName(g, "Dani"), "Dani");
});

test("view no muestra los ids secretos y marca quién está en línea", () => {
  const g = partida(3);
  g.players[1].seen = T0 - G.ONLINE_MS;
  const vista = G.view(g, 0, T0);
  assert.equal(JSON.stringify(vista).includes("id1"), false);
  assert.equal(vista.you, 0);
  assert.equal(vista.host, 0);
  assert.equal(vista.players[0].online, true);
  assert.equal(vista.players[1].online, false);
});
