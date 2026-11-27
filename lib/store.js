// Dónde se guardan las salas: en la memoria del servidor, sin base de datos.
// Funciona porque el servidor está siempre encendido (Render, Railway o tu compu).
// Si el servidor se reinicia, las salas abiertas se pierden.

import { GameError } from "./game.js";

const ROOM_TTL_MS = 6 * 60 * 60 * 1000; // una sala sin movimiento se borra a las 6 horas
const CLEANUP_EVERY_MS = 10 * 60 * 1000;

const rooms = new Map(); // código -> { game, touched }
const clone = (v) => structuredClone(v);

setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    if (now - room.touched > ROOM_TTL_MS) rooms.delete(code);
  }
}, CLEANUP_EVERY_MS).unref();

const store = {
  async get(code) {
    const room = rooms.get(code);
    return room ? clone(room.game) : null;
  },

  async create(code, game) {
    if (rooms.has(code)) return false;
    rooms.set(code, { game: clone(game), touched: Date.now() });
    return true;
  },

  // Entre leer y guardar no hay ningún await, así que dos jugadas no se pisan.
  async mutate(code, fn) {
    const room = rooms.get(code);
    if (!room) throw new GameError(404, "No existe una sala con ese código.");
    const game = clone(room.game);
    const result = fn(game);
    rooms.set(code, { game: clone(game), touched: Date.now() });
    return { game, result };
  },
};

export function getStore() {
  return store;
}
