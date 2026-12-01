// Contador de caracteres (AgSt 1.66). Un <input data-count="30"> con un
// <span data-count-out> dentro del mismo .field muestra «n/30» al escribir y se
// marca al pasar el límite (el límite real lo pone maxlength o el servidor).
// Se instala una sola vez para toda la app (delegación en document).

export function renderCount(input) {
  const out = input.closest('.field')?.querySelector('[data-count-out]');
  if (!out) return;
  const max = Number(input.dataset.count) || 0;
  const n = [...input.value].length;
  out.textContent = `${n}/${max}`;
  out.classList.toggle('is-over', max > 0 && n > max);
}

let installed = false;
export function installCharCounters() {
  if (installed) return;
  installed = true;
  document.addEventListener('input', (e) => {
    if (e.target instanceof HTMLInputElement && e.target.dataset.count) renderCount(e.target);
  }, true);
}
