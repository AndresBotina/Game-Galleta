// Dónde se guardan las salas: en la memoria del servidor, sin base de datos.
// Funciona porque el servidor está siempre encendido (Render, Railway o tu compu).
// Si el servidor se reinicia, las salas abiertas se pierden.
//
// También lleva la lista de celulares "esperando novedades" de cada sala (long-polling):
// cuando algo cambia en una sala, les avisamos a todos de una vez en vez de esperar
// a que vuelvan a preguntar.

import { GameError } from "./game.js";

const ROOM_TTL_MS = 6 * 60 * 60 * 1000; // una sala sin movimiento se borra a las 6 horas
const CLEANUP_EVERY_MS = 10 * 60 * 1000;

const rooms = new Map();   // código -> { game, touched }
const waiters = new Map(); // código -> Set de funciones que despiertan a quien espera
const clone = (v) => structuredClone(v);

setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    if (now - room.touched > ROOM_TTL_MS) rooms.delete(code);
  }
}, CLEANUP_EVERY_MS).unref();

// Despierta a todos los que esperan novedades de esta sala.
function wake(code) {
  const set = waiters.get(code);
  if (!set) return;
  for (const done of [...set]) done(); // copia: cada `done` se borra solo del Set
}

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
    const before = room.game.v;
    const game = clone(room.game);
    const result = fn(game);
    rooms.set(code, { game: clone(game), touched: Date.now() });
    // Solo avisamos si cambió la versión: actualizar "visto por última vez" no despierta a nadie.
    if (game.v !== before) wake(code);
    return { game, result };
  },

  // Espera hasta que la sala pase de la versión `v` o hasta que pasen `ms` milisegundos,
  // lo que ocurra primero. Si ya cambió (o la sala no existe), vuelve de una.
  waitChange(code, v, ms) {
    const room = rooms.get(code);
    if (!room || room.game.v !== v) return Promise.resolve();
    return new Promise((resolve) => {
      let set = waiters.get(code);
      if (!set) waiters.set(code, (set = new Set()));
      const done = () => {
        clearTimeout(timer);
        set.delete(done);
        if (!set.size && waiters.get(code) === set) waiters.delete(code);
        resolve();
      };
      const timer = setTimeout(done, ms);
      set.add(done);
    });
  },

  // Cuántos están esperando en una sala (lo usan las pruebas).
  waiting(code) {
    return waiters.get(code)?.size ?? 0;
  },
};

export function getStore() {
  return store;
}
