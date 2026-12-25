// «🏛️ Gremios» de la Tienda (AgSt 2.74), en los mundos sin Gremio por piso:
// por ahora, el Tablón de empleo del lugar donde estás. En Lord 100 el mismo
// tablón está en la pestaña del Gremio de cada piso.
import { h, replace } from './dom.js';
import { jobBoardSection } from './job-board.js';

export function openGuilds(root, service, { toast }) {
  const body = h('div', { class: 'estate' });
  const dialog = h('dialog', { class: 'shop-dialog world-dialog estate-dialog', 'aria-label': 'Gremios' },
    h('header', {}, h('h2', {}, '🏛️ Gremios'), h('button', { class: 'btn btn-icon', 'aria-label': 'Cerrar', onclick: () => dialog.close() }, '✕')),
    h('div', { class: 'world-dialog-body' }, body));
  dialog.addEventListener('close', () => dialog.remove());
  root.querySelector('.shop-root').append(dialog);
  const render = () => replace(body,
    h('div', { class: 'chips guild-nav', role: 'tablist' }, h('button', { class: 'chip active', role: 'tab', 'aria-selected': 'true' }, '🧑‍💼 Tablón de empleo')),
    jobBoardSection(service, { toast, rerender: render }));
  render();
  dialog.showModal();
}
