// Pruebas de la comparación de estados que decide las animaciones y sonidos (public/js/effects.js).
// Usa estados de verdad hechos con lib/game.js, como los que manda el servidor.

import { test } from "node:test";
import assert from "node:assert/strict";
import * as G from "../lib/game.js";
import { diffStates, winners } from "../public/js/effects.js";

const T0 = 1_000_000;

// Partida de 2×2 ya empezada entre Ana y Beto (código ABCD, o el que le pasemos).
function partida(code = "ABCD") {
  const g = G.newGame(code, 2, { id: "id0", name: "Ana" }, T0);
  g.players.push({ id: "id1", name: "Beto", score: 0, seen: T0, gone: false });
  G.startRound(g, 0);
  return g;
}

const jugar = (g, ...rayas) => rayas.forEach((r) => G.applyMove(g, g.turn, r));
// Lo que vería Ana (puesto 0). structuredClone: como llega por la red, sin compartir objetos.
const ver = (g) => structuredClone(G.view(g, 0, T0));

const nada = { lines: [], boxes: [], scored: [], ended: false };

test("el primer estado de una sala no dispara nada", () => {
  const g = partida();
  jugar(g, "h0_0", "h1_0", "v0_0", "v0_1"); // ya hay rayas y un cuadrito
  assert.deepEqual(diffStates(null, ver(g)), nada);
});

test("cambiar de sala no dispara nada", () => {
  const a = partida("AAAA");
  const b = partida("BBBB");
  jugar(b, "h0_0", "h1_0", "v0_0", "v0_1");
  assert.deepEqual(diffStates(ver(a), ver(b)), nada);
});

test("una raya nueva sin cuadrito", () => {
  const g = partida();
  const antes = ver(g);
  jugar(g, "h0_0");
  assert.deepEqual(diffStates(antes, ver(g)), { lines: ["h0_0"], boxes: [], scored: [], ended: false });
});

test("la raya propia ya dibujada (optimista) no cuenta otra vez al confirmarse", () => {
  const g = partida();
  const antes = ver(g);
  antes.lines = { ...antes.lines, h0_0: 0 }; // lo que hace onEdge antes de mandar el move
  jugar(g, "h0_0");
  assert.deepEqual(diffStates(antes, ver(g)).lines, []);
});

test("una raya que cierra dos cuadritos de una", () => {
  const g = partida();
  // Dos cuadritos de arriba con todo menos la raya del medio (v0_1)
  jugar(g, "h0_0", "h0_1", "h1_0", "h1_1", "v0_0", "v0_2");
  const antes = ver(g);
  const quien = g.turn;
  jugar(g, "v0_1");
  const d = diffStates(antes, ver(g));
  assert.deepEqual(d.lines, ["v0_1"]);
  assert.deepEqual(d.boxes, [{ key: "0_0", owner: quien }, { key: "0_1", owner: quien }]);
  assert.deepEqual(d.scored, [quien]);
  assert.equal(d.ended, false);
});

test("pasar de playing a over", () => {
  const g = partida();
  jugar(g, "h0_0", "h0_1", "h1_0", "h1_1", "v0_0", "v0_1", "v0_2", "h2_0", "h2_1", "v1_0", "v1_1");
  const antes = ver(g);
  jugar(g, "v1_2"); // el último cuadrito
  const d = diffStates(antes, ver(g));
  assert.equal(antes.status, "playing");
  assert.equal(d.ended, true);
  assert.equal(d.boxes.length, 1);
});

test("la revancha (tablero nuevo) no dispara nada", () => {
  const g = partida();
  jugar(g, "h0_0", "h0_1", "h1_0", "h1_1", "v0_0", "v0_1", "v0_2", "h2_0", "h2_1", "v1_0", "v1_1", "v1_2");
  const antes = ver(g);
  G.startRound(g, 1);
  jugar(g, "h0_0");
  assert.deepEqual(diffStates(antes, ver(g)), nada);
});

test("winners: uno solo, empate, y los que se fueron sin puntos no cuentan", () => {
  const s = (players) => ({ players });
  assert.deepEqual(winners(s([{ score: 3 }, { score: 1 }])), [0]);
  assert.deepEqual(winners(s([{ score: 2 }, { score: 2 }])), [0, 1]);
  assert.deepEqual(winners(s([{ score: 0, gone: true }, { score: 0 }])), [1]);
});
