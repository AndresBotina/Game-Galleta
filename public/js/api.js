// Comunicación con el servidor y datos que el celular recuerda entre visitas.

const SESSION_KEY = "desparche:session";
const NAME_KEY = "desparche:name";

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function api(action, data = {}) {
  let res;
  try {
    res = await fetch("/api/room", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...data }),
    });
  } catch {
    throw new ApiError(0, "Sin conexión. Revisa tu internet.");
  }
  let json = {};
  try { json = await res.json(); } catch { /* respuesta vacía */ }
  if (!res.ok) throw new ApiError(res.status, json.error || "No se pudo conectar con el servidor.");
  return json;
}

function read(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key, value) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { /* modo privado: no pasa nada */ }
}

// { code, playerId } de la sala en la que está este celular.
export function loadSession() {
  try { return JSON.parse(read(SESSION_KEY)); } catch { return null; }
}
export function saveSession(session) {
  write(SESSION_KEY, session ? JSON.stringify(session) : null);
}

export const loadName = () => read(NAME_KEY) || "";
export const saveName = (name) => write(NAME_KEY, name);
