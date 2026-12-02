// Dibuja el tablero en SVG y lo actualiza con cada estado que llega del servidor.

const NS = "http://www.w3.org/2000/svg";
const GAP = 64;
const PAD = 22;

function el(tag, attrs, parent) {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  parent?.appendChild(node);
  return node;
}

function edgeList(n) {
  const list = [];
  for (let r = 0; r <= n; r++) for (let c = 0; c < n; c++) list.push({ t: "h", r, c, k: `h${r}_${c}` });
  for (let r = 0; r < n; r++) for (let c = 0; c <= n; c++) list.push({ t: "v", r, c, k: `v${r}_${c}` });
  return list;
}

function setColor(node, idx) {
  node.classList.remove("c0", "c1", "c2", "c3");
  if (idx != null) node.classList.add(`c${idx}`);
}

export function createBoard(svg, onEdge) {
  let size = 0;
  let edges = new Map(); // key -> <g>
  let cells = new Map(); // "r_c" -> { rect, text }
  let lastKey = null;

  function build(n) {
    size = n;
    edges = new Map();
    cells = new Map();
    lastKey = null;
    svg.textContent = "";
    const total = n * GAP + PAD * 2;
    svg.setAttribute("viewBox", `0 0 ${total} ${total}`);
    const P = (i) => PAD + i * GAP;

    const cellLayer = el("g", {}, svg);
    const edgeLayer = el("g", {}, svg);
    const dotLayer = el("g", {}, svg);

    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const rect = el("rect", { class: "cell", x: P(c) + 4, y: P(r) + 4, width: GAP - 8, height: GAP - 8, rx: 6 }, cellLayer);
        const text = el("text", { class: "mark", x: P(c) + GAP / 2, y: P(r) + GAP / 2 }, cellLayer);
        cells.set(`${r}_${c}`, { rect, text });
      }
    }

    for (const e of edgeList(n)) {
      const [x1, y1, x2, y2] = e.t === "h"
        ? [P(e.c), P(e.r), P(e.c + 1), P(e.r)]
        : [P(e.c), P(e.r), P(e.c), P(e.r + 1)];
      const g = el("g", {
        class: "edge",
        tabindex: 0,
        role: "button",
        "aria-label": `Raya ${e.t === "h" ? "horizontal" : "vertical"}, fila ${e.r + 1}, columna ${e.c + 1}`,
      }, edgeLayer);
      // Zona táctil más corta que la raya para no tocar la de al lado por error.
      const inset = 10;
      const hit = e.t === "h" ? [x1 + inset, y1, x2 - inset, y2] : [x1, y1 + inset, x2, y2 - inset];
      el("line", { class: "hit", x1: hit[0], y1: hit[1], x2: hit[2], y2: hit[3] }, g);
      el("line", { class: "vis", x1, y1, x2, y2 }, g);
      g.addEventListener("click", () => onEdge(e.k));
      g.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          onEdge(e.k);
        }
      });
      edges.set(e.k, g);
    }

    for (let r = 0; r <= n; r++) {
      for (let c = 0; c <= n; c++) el("circle", { class: "dot", cx: P(c), cy: P(r), r: 5 }, dotLayer);
    }
  }

  function render(state, { myTurn }) {
    if (state.size !== size) build(state.size);

    for (const [key, g] of edges) {
      const owner = state.lines[key];
      const taken = owner !== undefined;
      g.classList.toggle("taken", taken);
      setColor(g, taken ? owner : null);
      if (taken) g.removeAttribute("tabindex");
      else g.setAttribute("tabindex", "0");
    }

    if (state.last !== lastKey) {
      if (lastKey) edges.get(lastKey)?.classList.remove("last");
      if (state.last) edges.get(state.last)?.classList.add("last");
      lastKey = state.last;
    }

    for (const [key, { rect, text }] of cells) {
      const owner = state.boxes[key];
      const owned = owner !== undefined;
      rect.classList.toggle("owned", owned);
      setColor(rect, owned ? owner : null);
      setColor(text, owned ? owner : null);
      text.textContent = owned ? initial(state.players[owner]?.name) : "";
    }

    svg.classList.toggle("my-turn", myTurn);
  }

  // Animación de cuadrito ganado: el relleno crece con un pop y la inicial rebota.
  function pop(keys) {
    for (const key of keys) {
      const cell = cells.get(key);
      if (cell) for (const node of [cell.rect, cell.text]) replay(node, "pop");
    }
  }

  return { render, pop };
}

// Pone una clase de animación y la quita al terminar, para poder repetirla después.
export function replay(node, className) {
  node.classList.remove(className);
  void node.getBoundingClientRect(); // obliga al navegador a notar que se quitó
  node.classList.add(className);
  node.addEventListener("animationend", () => node.classList.remove(className), { once: true });
}

function initial(name = "?") {
  return [...name.trim()][0]?.toUpperCase() || "?";
}
