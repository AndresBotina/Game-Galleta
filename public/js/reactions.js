// Reacciones con emojis: arma la fila de botones, manda la reacción al servidor
// y hace subir flotando los emojis que llegan, con el nombre de quien los mandó.

import { api } from "./api.js";
import { toast } from "./toast.js";

// La misma lista que REACTIONS en lib/game.js (el servidor rechaza cualquier otro emoji).
const REACTIONS = [
  { emoji: "😂", label: "risa" },
  { emoji: "🔥", label: "fuego" },
  { emoji: "😱", label: "susto" },
  { emoji: "👏", label: "aplausos" },
  { emoji: "😤", label: "rabia" },
  { emoji: "🐢", label: "tortuga" },
];

// El servidor ignora una reacción si llega menos de 700 ms después de la anterior.
// Aquí esperamos un poquito más, para no mostrar una que el servidor después ignore.
const PAUSE_MS = 800;
const FLOAT_MS = 1800; // lo que dura la animación (igual que en styles.css)

// getRoom() devuelve { session, state } de la sala actual, o null si no estamos en una.
// onFloat() se llama cada vez que sube un emoji (para el sonido).
export function createReactions(getRoom, onFloat = () => {}) {
  const layer = document.getElementById("floats");
  let lastId = 0;   // id de la última reacción que ya mostramos
  let lastSent = 0; // cuándo mandamos la última

  for (const row of document.querySelectorAll("[data-reactions]")) {
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", "Reacciones");
    for (const { emoji, label } of REACTIONS) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "react-btn";
      button.textContent = emoji;
      button.setAttribute("aria-label", `Reaccionar: ${label}`);
      button.addEventListener("click", () => send(emoji));
      row.append(button);
    }
  }

  async function send(emoji) {
    const room = getRoom();
    if (!room) return;
    const now = Date.now();
    if (now - lastSent < PAUSE_MS) return;
    lastSent = now;
    // La propia se ve de una, sin esperar al servidor.
    const { state, session } = room;
    float(emoji, state.players[state.you]?.name, state.you);
    try {
      await api("react", { ...session, emoji });
      // No hace falta usar la respuesta: la escucha de novedades trae el estado nuevo.
    } catch (err) {
      if (!err.aborted) toast(err.message);
    }
  }

  // Al entrar o volver a una sala: las reacciones que ya vienen son viejas, no se animan.
  function reset(state) {
    lastId = Math.max(0, ...(state.reactions ?? []).map((r) => r.id));
  }

  // Con cada estado que llega: anima las reacciones nuevas de los demás.
  function show(state) {
    for (const r of state.reactions ?? []) {
      if (r.id <= lastId) continue;
      lastId = r.id;
      if (r.from === state.you) continue; // la propia ya se mostró al tocar el botón
      if (document.hidden) continue;      // con la app en segundo plano no se amontonan
      float(r.emoji, state.players[r.from]?.name, r.from);
    }
  }

  function float(emoji, name = "", color) {
    const node = document.createElement("div");
    node.className = `float-react c${color}`;
    node.style.left = `${15 + Math.random() * 70}%`; // un poco al azar para que no se monten
    const icon = document.createElement("span");
    icon.className = "float-emoji";
    icon.textContent = emoji;
    const who = document.createElement("span");
    who.className = "float-name";
    who.textContent = name;
    node.append(icon, who);
    layer.append(node);
    onFloat();
    setTimeout(() => node.remove(), FLOAT_MS + 200);
  }

  return { reset, show };
}
