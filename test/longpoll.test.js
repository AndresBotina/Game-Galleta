// Pruebas del long-polling: que el servidor espere cuando no hay nada nuevo
// y que despierte apenas alguien juega.

import { test } from "node:test";
import assert from "node:assert/strict";
import handler, { WAIT_MS } from "../api/room.js";
import { getStore } from "../lib/store.js";
import { ONLINE_MS } from "../lib/game.js";

const store = getStore();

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

// Crea una sala con Ana (anfitriona) y Beto, y empieza la partida.
async function salaEnJuego() {
  const ana = await call({ action: "create", name: "Ana", size: 3 });
  const code = ana.state.code;
  const beto = await call({ action: "join", code, name: "Beto" });
  await call({ action: "start", code, playerId: ana.playerId });
  return { code, ana: ana.playerId, beto: beto.playerId };
}

test("la espera tiene que ser menor que el tiempo para verse desconectado", () => {
  assert.ok(WAIT_MS < ONLINE_MS - 3000);
});

test("waitChange vuelve de una si la versión ya cambió", async () => {
  const { code } = await salaEnJuego();
  const t = Date.now();
  await store.waitChange(code, 1, 5000); // la sala ya va en una versión mayor
  assert.ok(Date.now() - t < 50);
});

test("waitChange se rinde al cumplirse el tiempo si nada cambia", async () => {
  const { code } = await salaEnJuego();
  const { v } = await store.get(code);
  const t = Date.now();
  await store.waitChange(code, v, 80);
  assert.ok(Date.now() - t >= 75);
  assert.equal(store.waiting(code), 0, "no deja basura en la lista de espera");
});

test("actualizar 'visto' no despierta a los que esperan; una jugada sí", async () => {
  const { code, ana } = await salaEnJuego();
  const { v } = await store.get(code);
  let desperto = false;
  const espera = store.waitChange(code, v, 2000).then(() => (desperto = true));

  await store.mutate(code, (g) => { g.players[1].seen = Date.now(); }); // no sube la versión
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(desperto, false);

  await call({ action: "move", code, playerId: ana, edge: "h0_0" });
  await espera;
  assert.equal(desperto, true);
});

test("state sin v responde de una (como antes)", async () => {
  const { code, beto } = await salaEnJuego();
  const t = Date.now();
  const r = await call({ action: "state", code, playerId: beto });
  assert.equal(r.status, 200);
  assert.ok(Date.now() - t < 50);
});

test("state con v viejo responde de una con lo nuevo", async () => {
  const { code, beto } = await salaEnJuego();
  const r = await call({ action: "state", code, playerId: beto, v: 1 });
  assert.ok(r.state.v > 1);
});

test("la jugada de Ana le llega a Beto apenas pasa", async () => {
  const { code, ana, beto } = await salaEnJuego();
  const { state } = await call({ action: "state", code, playerId: beto });

  // Beto se queda esperando con la versión que tiene…
  const t = Date.now();
  const pendiente = call({ action: "state", code, playerId: beto, v: state.v });
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(store.waiting(code), 1);

  // …Ana juega, y a Beto le llega la raya sin esperar los 8 s.
  await call({ action: "move", code, playerId: ana, edge: "h0_0" });
  const r = await pendiente;
  const tardo = Date.now() - t;
  assert.equal(r.state.lines.h0_0, 0);
  assert.equal(r.state.v, state.v + 1);
  assert.ok(tardo < 500, `tardó ${tardo} ms`);
  assert.equal(store.waiting(code), 0);
});

test("varios esperando en la misma sala despiertan todos", async () => {
  const { code, ana, beto } = await salaEnJuego();
  const { v } = await store.get(code);
  const a = call({ action: "state", code, playerId: ana, v });
  const b = call({ action: "state", code, playerId: beto, v });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(store.waiting(code), 2);
  await call({ action: "leave", code, playerId: beto });
  const [ra, rb] = await Promise.all([a, b]);
  assert.equal(ra.state.status, "over"); // quedó sola Ana
  assert.equal(rb.status, 200);
});

test("si la sala no existe, state responde 404 sin esperar", async () => {
  const r = await call({ action: "state", code: "ZZZZ", playerId: "x", v: 3 });
  assert.equal(r.status, 404);
});
