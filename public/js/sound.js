// Sonidos del juego hechos con Web Audio (sin archivos de audio).
// Los celulares no dejan sonar nada hasta que el usuario toca la pantalla, así que
// el AudioContext se crea (o se reanuda) con el primer toque.
// Nada de esto toca la página al cargar el archivo: todo pasa dentro de las funciones.

const KEY = "desparche:sound";
const VOLUME = 0.5; // volumen general (cada nota tiene además el suyo, bajito)

let ctx = null;
let master = null;
let on = null; // se lee de localStorage la primera vez que hace falta

export function isOn() {
  if (on === null) {
    try { on = localStorage.getItem(KEY) !== "off"; } catch { on = true; }
  }
  return on;
}

function setOn(value) {
  on = value;
  try { localStorage.setItem(KEY, value ? "on" : "off"); } catch { /* modo privado */ }
}

// Crea o reanuda el audio. Hay que llamarla dentro de un toque o tecla del usuario.
function unlock() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  if (!ctx) {
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = VOLUME;
    master.connect(ctx.destination);
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
}

// Escucha los toques para desbloquear el audio y conecta el botón 🔊/🔇.
export function setupSound(button) {
  // Se quedan escuchando: en iPhone el audio se puede volver a suspender (llamada, otra app).
  document.addEventListener("pointerdown", unlock, true);
  document.addEventListener("keydown", unlock, true);

  const paint = () => {
    button.textContent = isOn() ? "🔊" : "🔇";
    button.setAttribute("aria-label", isOn() ? "Silenciar sonidos" : "Activar sonidos");
  };
  button.addEventListener("click", () => {
    setOn(!isOn());
    paint();
    if (isOn()) tick(); // para que se note que ya suena
  });
  paint();
}

// ¿Se puede sonar ahora? Con la app en segundo plano o en silencio, no.
function ready() {
  return isOn() && !document.hidden && ctx && ctx.state === "running";
}

// Una nota corta: sube rápido y se apaga suave (sin "clic" al empezar o terminar).
function note(freq, at, dur, { type = "sine", vol = 0.12, slideTo = null } = {}) {
  const t = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(master);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

// Tic al poner una raya.
export function tick() {
  if (!ready()) return;
  note(1400, 0, 0.05, { type: "triangle", vol: 0.08 });
}

// "Pling" de dos notas que suben al cerrar un cuadrito; `times` = cuántos se cerraron (máx. 2).
export function pling(times = 1) {
  if (!ready()) return;
  for (let k = 0; k < Math.min(times, 2); k++) {
    const at = k * 0.2;
    note(880, at, 0.1, { vol: 0.1 });
    note(1320, at + 0.08, 0.16, { vol: 0.1 });
  }
}

// Ganaste: cuatro notas que suben (do, mi, sol, do). `at` = cuándo empieza (s).
export function win(at = 0) {
  if (!ready()) return;
  [523, 659, 784, 1047].forEach((f, k) => note(f, at + k * 0.11, k === 3 ? 0.35 : 0.14, { type: "triangle", vol: 0.12 }));
}

// Perdiste o empataste: dos notas tranquilas, más cortas.
export function lose(at = 0) {
  if (!ready()) return;
  note(392, at, 0.16, { type: "triangle", vol: 0.09 });
  note(330, at + 0.15, 0.26, { type: "triangle", vol: 0.09 });
}

// Pop muy suave cuando llega una reacción.
export function pop() {
  if (!ready()) return;
  note(620, 0, 0.07, { vol: 0.05, slideTo: 320 });
}
