// Comunicación con el servidor y datos que el celular recuerda entre visitas.

const SESSION_KEY = "desparche:session";
const NAME_KEY = "desparche:name";

export class ApiError extends Error {
  constructor(status, message, aborted = false) {
    super(message);
    this.status = status;
    this.aborted = aborted; // true si la cancelamos nosotros a propósito (no es un error de red)
  }
}

// Tiempo máximo que esperamos una respuesta. Sin esto, en el celular una petición puede quedarse
// colgada mucho rato (cambio de wifi a datos, pantalla apagada…) y el juego se ve "pegado".
const TIMEOUT_MS = 8000;

// options.timeout: cuánto esperar (ms). options.signal: para cancelarla desde afuera.
export async function api(action, data = {}, options = {}) {
  const { timeout = TIMEOUT_MS, signal } = options;
  // Un solo AbortController para las dos razones de cancelar: se acabó el tiempo o nos la cancelaron.
  // (No usamos AbortSignal.any porque celulares no tan nuevos no lo tienen).
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, timeout);
  const onAbort = () => ctrl.abort();
  if (signal?.aborted) ctrl.abort();
  signal?.addEventListener("abort", onAbort);

  try {
    let res;
    try {
      res = await fetch("/api/room", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...data }),
        signal: ctrl.signal,
      });
    } catch {
      if (timedOut) throw new ApiError(0, "La conexión está lenta. Intenta otra vez.");
      if (ctrl.signal.aborted) throw new ApiError(0, "Cancelada.", true);
      throw new ApiError(0, "Sin conexión. Revisa tu internet.");
    }
    let json = {};
    try { json = await res.json(); } catch { /* respuesta vacía o cortada */ }
    // Si se canceló mientras llegaba el cuerpo, la respuesta quedó a medias: no sirve.
    if (ctrl.signal.aborted) {
      throw timedOut
        ? new ApiError(0, "La conexión está lenta. Intenta otra vez.")
        : new ApiError(0, "Cancelada.", true);
    }
    if (!res.ok) throw new ApiError(res.status, json.error || "No se pudo conectar con el servidor.");
    return json;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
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
