// «⚔️ Ataques» del DM (AgSt 2.78): las criaturas de los eventos que atacaron
// a los personajes estos días, como encuentros listos para jugar (con enlace
// a cada ficha del Bestiario).
import { h } from './dom.js';
import { PELIGROS } from '../../domain/shop/eventos-peligro.js';
import { criaturasBestiario } from '../../domain/shop/misiones-materiales.js';

export function openAttacks(root, service) {
  const ids = new Map(criaturasBestiario().map((c) => [c.nombre.toLowerCase(), c]));
  const lista = service.recentAttacks();
  const dialog = h('dialog', { class: 'shop-dialog world-dialog', 'aria-label': 'Ataques' },
    h('header', {}, h('h2', {}, '⚔️ Ataques de los eventos'), h('button', { class: 'btn btn-icon', 'aria-label': 'Cerrar', onclick: () => dialog.close() }, '✕')),
    h('div', { class: 'world-dialog-body' },
      h('p', { class: 'small muted' }, 'Personajes que estaban en una zona de un evento con criaturas hostiles y a los que atacaron. Juega el encuentro en la mesa (o descártalo si no encaja).'),
      lista.length ? h('ul', { class: 'talk-list' }, lista.map((a) => h('li', { class: 'talk-favor' },
        h('b', {}, `Día ${a.dia} · ${a.nombre ?? 'Un personaje'} en ${a.lugar}`),
        h('small', { class: 'muted' }, ` · ${a.evento?.icon ?? '⚔️'} ${a.evento?.name ?? 'evento'} · peligro ${(PELIGROS[a.peligro] ?? PELIGROS.medio).label.toLowerCase()}`),
        h('ul', { class: 'small' }, a.criaturas.map((c) => {
          const m = ids.get(c.nombre.toLowerCase());
          return h('li', {}, `${c.n} × `, m ? h('a', { href: `/bestiario/${m.id}`, target: '_blank', rel: 'noopener' }, c.nombre) : c.nombre, m ? h('small', { class: 'muted' }, ` · VD ${m.vd}`) : null);
        }))))) : h('p', { class: 'small muted' }, 'Ningún ataque estos días.')));
  dialog.addEventListener('close', () => dialog.remove());
  root.querySelector('.shop-root').append(dialog);
  dialog.showModal();
}
