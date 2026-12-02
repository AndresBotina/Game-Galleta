// Pruebas de las reacciones con emojis: reglas (lib/game.js) y que lleguen al instante (api/room.js).

import { test } from "node:test";
import assert from "node:assert/strict";
import * as G from "../lib/game.js";
import handler from "../api/room.js";
import { getStore } from "../lib/store.js";

const T0 = 1_000_000; // un "ahora" fijo para que las pruebas no dependan del reloj
const store = getStore();

// Sala con Ana (anfitriona) y Beto, todavía en la sala de espera.
function sala(nombres = ["Ana", "Beto"]) {
  const g = G.newGame("ABCD", 3, { id: "id0", name: nombres[0] }, T0);
  nombres.slice(1).forEach((name, k) => {
    g.players.push({ id: `id${k + 1}`, name, score: 0, seen: T0, gone: false });
  });
  return g;
}

// Llama la API como lo haría el servidor HTTP, con un `res` de mentiras.
function call(body) {
  return new Promise((resolve) => {
    const res = {
      statusCode: 200,
      setHeader() {},
      status(code) { this.statusCode = code; return this; },
      json(obj) { resolve({ status: this.statusCode, ...obj }); },
    };
    handler({ method: "POST", body }, res);
  });
}

// ---------- Reglas ----------

test("un emoji que no está en la lista da error 400", async () => {
  const g = sala();
  assert.throws(() => G.addReaction(g, 0, "💩", T0), (err) => err.status === 400 && /no existe/.test(err.message));
  assert.equal(g.reactions.length, 0);

  // Y por la API también
  const ana = await call({ action: "create", name: "Ana", size: 3 });
  const r = await call({ action: "react", code: ana.state.code, playerId: ana.playerId, emoji: "🍕" });
  assert.equal(r.status, 400);
  assert.equal(r.error, "Esa reacción no existe.");
});

test("dos reacciones seguidas del mismo jugador en menos de 700 ms: la segunda se ignora", () => {
  const g = sala();
  assert.equal(G.addReaction(g, 0, "😂", T0), true);
  const v = g.v;
  assert.equal(G.addReaction(g, 0, "🔥", T0 + 699), false);
  assert.equal(g.reactions.length, 1);
  assert.equal(g.v, v, "la ignorada no sube la versión");

  // Otro jugador sí puede mandar en ese momento, y Ana puede cumplida la pausa.
  assert.equal(G.addReaction(g, 1, "👏", T0 + 100), true);
  assert.equal(G.addReaction(g, 0, "🔥", T0 + 700), true);
  assert.deepEqual(g.reactions.map((r) => r.emoji), ["😂", "👏", "🔥"]);
});

test("se guardan máximo 10 y los ids siempre suben, también después de una revancha", () => {
  const g = sala();
  for (let k = 0; k < 12; k++) G.addReaction(g, 0, "🐢", T0 + k * 1000);
  assert.equal(g.reactions.length, 10);
  assert.deepEqual(g.reactions.map((r) => r.id), [3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);

  G.startRound(g, 0); // empieza la partida
  G.startRound(g, 1); // y una revancha
  assert.equal(g.reactSeq, 12, "startRound no reinicia el contador");
  G.addReaction(g, 1, "😱", T0 + 20_000);
  assert.equal(g.reactions.at(-1).id, 13);
});

test("si cambian los puestos, cada reacción sigue siendo de quien la mandó", () => {
  const g = sala(["Ana", "Beto", "Caro"]);
  G.addReaction(g, 1, "😤", T0);
  G.addReaction(g, 2, "👏", T0);
  G.removePlayer(g, 0); // en la sala de espera: Beto pasa al puesto 0 y Caro al 1
  assert.deepEqual(g.reactions.map((r) => [g.players[r.from].name, r.emoji]), [["Beto", "😤"], ["Caro", "👏"]]);

  G.addReaction(g, 0, "😂", T0 + 1000);
  g.players.push({ id: "id9", name: "Dani", score: 0, seen: T0, gone: false });
  G.startRound(g, 0);
  G.removePlayer(g, 0); // Beto se va a mitad de partida…
  G.startRound(g, 0);   // …y en la revancha ya no está: sus reacciones se borran
  assert.deepEqual(g.reactions.map((r) => [g.players[r.from].name, r.emoji]), [["Caro", "👏"]]);
});

test("view() no manda reacciones de hace más de 5 s ni la hora de la pausa del jugador", () => {
  const g = sala();
  G.addReaction(g, 0, "😂", T0);
  G.addReaction(g, 1, "🔥", T0 + 3000);

  const ahora = G.view(g, 0, T0 + 4000);
  assert.deepEqual(ahora.reactions, [{ id: 1, from: 0, emoji: "😂" }, { id: 2, from: 1, emoji: "🔥" }]);

  const despues = G.view(g, 0, T0 + 5000);
  assert.deepEqual(despues.reactions, [{ id: 2, from: 1, emoji: "🔥" }]);

  assert.deepEqual(G.view(g, 0, T0 + 9000).reactions, []);
  assert.ok(!JSON.stringify(despues).includes("reactedAt"));
  assert.ok(!JSON.stringify(despues).includes(String(T0)), "no se ve ninguna hora");
});

// ---------- Al instante (long-polling) ----------

test("una reacción despierta a quien está esperando novedades", async () => {
  const ana = await call({ action: "create", name: "Ana", size: 3 });
  const code = ana.state.code;
  const beto = await call({ action: "join", code, name: "Beto" });
  const { v } = await store.get(code);

  // Beto se queda esperando con la versión que tiene (en la sala de espera)…
  const t = Date.now();
  const pendiente = call({ action: "state", code, playerId: beto.playerId, v });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(store.waiting(code), 1);

  // …Ana reacciona y a Beto le llega de una.
  const r = await call({ action: "react", code, playerId: ana.playerId, emoji: "👏" });
  assert.equal(r.status, 200);
  const { state } = await pendiente;
  assert.ok(Date.now() - t < 500);
  assert.equal(state.v, v + 1);
  assert.deepEqual(state.reactions, [{ id: 1, from: 0, emoji: "👏" }]);

  // Una segunda reacción de Ana muy seguida se ignora: no da error y no sube la versión.
  const otra = await call({ action: "react", code, playerId: ana.playerId, emoji: "😂" });
  assert.equal(otra.status, 200);
  assert.equal(otra.state.v, v + 1);
});
