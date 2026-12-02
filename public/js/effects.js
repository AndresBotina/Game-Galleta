// Animaciones y sonidos según lo que acaba de pasar en la partida.
// app.js le pasa el estado anterior y el nuevo; aquí se decide qué celebrar.
//
// diffStates y winners son funciones puras (no tocan la página): así se pueden probar
// con `npm test`, sin navegador. Lo demás solo toca la página cuando se llama.

const NOTHING = Object.freeze({ lines: [], boxes: [], scored: [], ended: false });

// Qué cambió entre dos estados de la misma ronda:
// - lines: rayas nuevas
// - boxes: cuadritos nuevos, [{ key, owner }]
// - scored: puestos de los jugadores que sumaron
// - ended: si la partida acaba de terminar (pasó de playing a over)
// Sin estado anterior, con otra sala o con otra ronda (revancha), no cuenta nada como nuevo.
export function diffStates(prev, next) {
  if (!prev || !next || prev.code !== next.code) return NOTHING;
  if (next.status === "playing" && prev.status !== "playing") return NOTHING; // empezó una ronda
  const lines = Object.keys(next.lines ?? {}).filter((k) => !(k in (prev.lines ?? {})));
  const boxes = Object.entries(next.boxes ?? {})
    .filter(([k]) => !(k in (prev.boxes ?? {})))
    .map(([key, owner]) => ({ key, owner }));
  const scored = next.players.flatMap((p, i) => (prev.players[i] && p.score > prev.players[i].score ? [i] : []));
  const ended = prev.status === "playing" && next.status === "over";
  return { lines, boxes, scored, ended };
}

// Puestos de quienes tienen más cuadritos (más de uno si hay empate).
// Igual que en screens.js: los que se fueron sin puntos no cuentan.
export function winners(state) {
  const players = state.players.map((p, i) => ({ ...p, i })).filter((p) => !p.gone || p.score > 0);
  const best = Math.max(...players.map((p) => p.score));
  return players.filter((p) => p.score === best).map((p) => p.i);
}

const CONFETTI_PIECES = 40;
const CONFETTI_MS = 2500;

// sound: el módulo sound.js. board / screens: para poner las clases de animación.
export function createEffects({ sound, board, screens }) {
  const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Llamar después de pintar el estado nuevo.
  function play(prev, next) {
    if (document.hidden) return;
    const d = diffStates(prev, next);

    if (d.boxes.length) {
      board.pop(d.boxes.map((b) => b.key));
      sound.pling(d.boxes.length);
    } else if (d.lines.length) {
      sound.tick(); // raya de otro (la propia ya sonó al tocarla)
    }
    if (d.scored.length) screens.bumpScores(d.scored);

    if (d.ended) {
      const won = winners(next);
      const at = d.boxes.length ? 0.35 : 0; // que primero suene el pling del último cuadrito
      if (won.length === 1 && won[0] === next.you) sound.win(at);
      else sound.lose(at);
      if (!reducedMotion()) confetti(next, won);
    }
  }

  // Al tocar una raya propia: suena de una, sin esperar al servidor.
  function ownLine() {
    sound.tick();
  }

  return { play, ownLine };
}

// Papelitos de colores que caen. Si hay un solo ganador, casi todos son de su color.
function confetti(state, won) {
  const layer = document.getElementById("confetti");
  const colors = state.players.flatMap((p, i) => (p.gone ? [] : [i]));
  const main = won.length === 1 ? won[0] : null;
  for (let k = 0; k < CONFETTI_PIECES; k++) {
    const color = main !== null && Math.random() < 0.65 ? main : colors[Math.floor(Math.random() * colors.length)];
    const piece = document.createElement("i");
    piece.className = `piece c${color}`;
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.setProperty("--drift", `${(Math.random() - 0.5) * 30}vw`);
    piece.style.setProperty("--spin", `${(Math.random() < 0.5 ? -1 : 1) * (360 + Math.random() * 540)}deg`);
    piece.style.animationDuration = `${CONFETTI_MS * (0.8 + Math.random() * 0.4)}ms`;
    piece.style.animationDelay = `${Math.random() * 300}ms`;
    if (Math.random() < 0.4) piece.classList.add("round");
    layer.append(piece);
  }
  // Se borra solo (la más lenta dura 1,2 × CONFETTI_MS + 300 ms de espera).
  setTimeout(() => (layer.textContent = ""), CONFETTI_MS * 1.2 + 500);
}
