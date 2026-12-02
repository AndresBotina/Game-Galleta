// Única ruta de la API: POST /api/room con { action, ... }.
// Acciones: create, join, state, start, move, react, rematch, leave.

import { randomUUID, randomInt } from "node:crypto";
import * as G from "../lib/game.js";
import { getStore } from "../lib/store.js";

const CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // sin I ni O para no confundir con 1 y 0

function randomCode() {
  let s = "";
  for (let i = 0; i < 4; i++) s += CODE_LETTERS[randomInt(CODE_LETTERS.length)];
  return s;
}

function cleanName(name) {
  const n = String(name ?? "").replace(/\s+/g, " ").trim().slice(0, 14);
  if (!n) throw new G.GameError(400, "Escribe tu nombre.");
  return n;
}

function cleanCode(code) {
  const c = String(code ?? "").trim().toUpperCase();
  if (!/^[A-Z]{4}$/.test(c)) throw new G.GameError(400, "El código de la sala tiene 4 letras.");
  return c;
}

function requirePlayer(g, playerId) {
  const i = G.indexOf(g, playerId);
  if (i < 0) throw new G.GameError(403, "Ya no estás en esta sala.");
  return i;
}

function requireHost(g, i, what) {
  if (G.hostIndex(g) !== i) throw new G.GameError(403, `Solo quien creó la sala puede ${what}.`);
}

// Cuánto se queda esperando el servidor una novedad antes de responder "nada nuevo".
// Tiene que ser bastante menor que G.ONLINE_MS (15 s): mientras alguien espera no lo
// vemos, y no queremos que aparezca como desconectado solo por estar esperando.
export const WAIT_MS = 8000;

// Marca al jugador como visto y salta el turno de quien lleva mucho desconectado.
// Solo escribimos si hace falta: así cada consulta cuesta una lectura.
async function touch(store, code, playerId, now) {
  let game = await store.get(code);
  if (!game) throw new G.GameError(404, "Esta sala ya no existe.");
  let i = requirePlayer(game, playerId);
  if (now - game.players[i].seen > 5000 || G.needsSkip(game, now)) {
    ({ game, result: i } = await store.mutate(code, (g) => {
      const j = requirePlayer(g, playerId);
      g.players[j].seen = now;
      G.skipInactive(g, now);
      return j;
    }));
  }
  return { game, i };
}

const actions = {
  async create(b, store, now) {
    const name = cleanName(b.name);
    const size = G.SIZES.includes(Number(b.size)) ? Number(b.size) : 4;
    for (let attempt = 0; attempt < 8; attempt++) {
      const code = randomCode();
      const id = randomUUID();
      const game = G.newGame(code, size, { id, name }, now);
      if (await store.create(code, game)) return { playerId: id, state: G.view(game, 0, now) };
    }
    throw new G.GameError(503, "No pude crear la sala, intenta otra vez.");
  },

  async join(b, store, now) {
    const code = cleanCode(b.code);
    const name = cleanName(b.name);
    let playerId;
    const { game, result: i } = await store.mutate(code, (g) => {
      const known = G.indexOf(g, b.playerId);
      if (known >= 0) {
        // Volvió el mismo celular (recargó la página, se le cayó el internet…)
        g.players[known].seen = now;
        g.players[known].gone = false;
        playerId = g.players[known].id;
        return known;
      }
      if (g.status === "playing") throw new G.GameError(409, "Esa partida ya empezó. Podrás entrar cuando termine.");
      if (G.activePlayers(g).length >= G.MAX_PLAYERS) throw new G.GameError(409, "La sala está llena (máximo 4 jugadores).");
      playerId = randomUUID();
      g.players.push({ id: playerId, name: G.uniqueName(g, name), score: 0, seen: now, gone: false });
      g.v++;
      return g.players.length - 1;
    });
    return { playerId, state: G.view(game, i, now) };
  },

  // Long-polling: si el celular manda la versión `v` que ya tiene y no hay nada nuevo,
  // no respondemos de una: esperamos hasta que algo cambie (o hasta WAIT_MS).
  // Así la jugada del otro llega apenas pasa, sin esperar a la siguiente consulta.
  // Sin `v` responde de una, como antes.
  async state(b, store, now) {
    const code = cleanCode(b.code);
    let { game, i } = await touch(store, code, b.playerId, now);
    if (Number.isInteger(b.v) && game.v === b.v) {
      await store.waitChange(code, b.v, WAIT_MS);
      now = Date.now();
      ({ game, i } = await touch(store, code, b.playerId, now));
    }
    return { state: G.view(game, i, now) };
  },

  async start(b, store, now) {
    const { game, result: i } = await store.mutate(cleanCode(b.code), (g) => {
      const j = requirePlayer(g, b.playerId);
      requireHost(g, j, "empezar la partida");
      if (g.status === "lobby") G.startRound(g, 0);
      return G.indexOf(g, b.playerId);
    });
    return { state: G.view(game, i, now) };
  },

  async move(b, store, now) {
    const { game, result: i } = await store.mutate(cleanCode(b.code), (g) => {
      const j = requirePlayer(g, b.playerId);
      g.players[j].seen = now;
      G.applyMove(g, j, b.edge);
      return j;
    });
    return { state: G.view(game, i, now) };
  },

  // Reacción con emoji: sirve en la sala de espera, en juego y al final.
  async react(b, store, now) {
    const { game, result: i } = await store.mutate(cleanCode(b.code), (g) => {
      const j = requirePlayer(g, b.playerId);
      g.players[j].seen = now;
      G.addReaction(g, j, b.emoji, now);
      return j;
    });
    return { state: G.view(game, i, now) };
  },

  async rematch(b, store, now) {
    const { game, result: i } = await store.mutate(cleanCode(b.code), (g) => {
      const j = requirePlayer(g, b.playerId);
      requireHost(g, j, "pedir la revancha");
      if (g.status === "over") G.startRound(g, g.starter + 1);
      return G.indexOf(g, b.playerId); // los índices cambian si alguien se fue
    });
    return { state: G.view(game, i, now) };
  },

  async leave(b, store) {
    await store.mutate(cleanCode(b.code), (g) => {
      const i = G.indexOf(g, b.playerId);
      if (i >= 0) G.removePlayer(g, i);
    });
    return { ok: true };
  },
};

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Usa POST." });

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  body = body || {};

  const action = actions[body.action];
  if (!action) return res.status(400).json({ error: "Acción desconocida." });

  try {
    const store = getStore();
    res.status(200).json(await action(body, store, Date.now()));
  } catch (err) {
    if (err instanceof G.GameError) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: "Algo falló en el servidor. Intenta de nuevo." });
  }
}
