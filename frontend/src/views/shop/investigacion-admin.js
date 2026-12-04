/**
 * Pestaña «🔎 Investigaciones» del panel Mundo del DM (AgSt 1.81): la bandeja
 * de hallazgos relevantes de los investigadores. El DM decide si es real
 * (y escribe qué es), si era poca cosa o si no había nada; el jugador lo ve
 * en su diario de investigación.
 */
import { h } from './dom.js';
import { ESTADOS_HALLAZGO } from '../../domain/shop/investigacion-dm.js';

const ICONOS = { mapa: '🗺️', material: '💎', entrada: '🚪', pista: '🔎' };

export function renderInvestigacionAdmin(service, { toast, rerender }) {
    const v = service.investigacion.view();
    const run = async (p, ok) => {
        const res = await p;
        if (res?.error) toast(res.error, 'error');
        else { toast(res?.message ?? ok, 'success'); rerender(); }
    };
    const pendientes = v.hallazgos.filter((x) => x.estado === 'pendiente').reverse();
    const resueltos = v.hallazgos.filter((x) => x.estado !== 'pendiente').slice(-20).reverse();

    const tarjeta = (x) => {
        const nota = h('textarea', { class: 'input', rows: '2', maxlength: '400', placeholder: 'Qué es en realidad (lo lee el jugador): «El mapa lleva a…», «Es una entrada al piso…»', 'aria-label': 'Nota para el jugador' });
        const boton = (estado, clase, texto) => h('button', { class: ['btn', 'btn-sm', clase], onclick: () => run(service.investigacion.resolver(x.id, estado, nota.value), 'Hecho.') }, texto);
        return h('li', { class: 'admin-item' },
            h('p', {}, h('b', {}, `${ICONOS[x.clase] ?? '🔎'} ${x.titulo || 'Hallazgo'}`), h('small', { class: 'muted' }, ` · ${x.charName || 'PJ'} · día ${x.dia}${x.lugar ? ` · ${x.lugar}` : ''}`)),
            h('p', {}, x.texto),
            nota,
            h('div', { class: 'talk-controls' },
                boton('real', 'btn-primary', '✅ Es real'),
                boton('menor', '', '🤏 Era poca cosa'),
                boton('descartado', '', '✕ No era nada')));
    };

    return h('section', { class: 'world-section' },
        h('h3', {}, '🔎 Hallazgos de los investigadores'),
        h('p', { class: 'small muted' }, 'Cada día, un investigador puede encontrar algo relevante: un mapa, un material raro, una entrada o una pista. Llega aquí con un texto genérico; tú decides qué es y qué cambia en la partida. Lo que escribas en la nota lo lee el jugador.'),
        pendientes.length ? h('ul', { class: 'admin-list' }, pendientes.map(tarjeta)) : h('p', { class: 'muted' }, 'No hay hallazgos pendientes.'),
        resueltos.length ? h('details', {}, h('summary', {}, `Resueltos (${resueltos.length})`),
            h('ul', { class: 'small' }, resueltos.map((x) => h('li', {},
                `${ESTADOS_HALLAZGO[x.estado]?.icono ?? ''} ${x.titulo} · ${x.charName || 'PJ'} · día ${x.dia}${x.nota ? ` · «${x.nota}»` : ''} `,
                h('button', { class: 'btn btn-sm btn-ghost', onclick: () => run(service.investigacion.resolver(x.id, 'pendiente', x.nota ?? ''), 'Vuelve a la bandeja.') }, '↩ Reabrir'))))) : null);
}
