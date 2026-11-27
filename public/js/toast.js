// Aviso corto que aparece abajo de la pantalla.

const node = document.getElementById("toast");
let timer;

export function toast(message, ms = 3000) {
  node.textContent = message;
  node.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => (node.hidden = true), ms);
}
