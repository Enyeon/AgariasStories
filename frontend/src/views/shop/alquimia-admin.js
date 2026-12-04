/**
 * Pestaña «⚗️ Alquimia» del panel Mundo del DM (AgSt 1.85): la bandeja de
 * recetas inventadas. El DM aprueba (fijando rango, CD, horas y valor, y
 * corrigiendo el efecto si quiere) o rechaza con una respuesta.
 */
import { h } from './dom.js';
import { ESTADOS_RECETA } from '../../domain/shop/alquimia-dm.js';
import { ALQUIMIA as CFG, ESENCIAS } from '../../domain/oficios/alquimia/datos.js';
import { sugerencia } from '../../domain/oficios/alquimia/ensenanza.js';
import { RANGOS } from '../../domain/oficios/core/maestria.js';
import { formatCp } from '../../domain/money.js';

export function renderAlquimiaAdmin(service, { toast, rerender }) {
    const v = service.alquimia.view();
    const run = async (p, ok) => {
        const res = await p;
        if (res?.error) toast(res.error, 'error');
        else { toast(res?.message ?? ok, 'success'); rerender(); }
    };
    const lista = v.inventadas ?? [];
    const pendientes = lista.filter((x) => x.estado === 'pendiente').reverse();
    const resueltas = lista.filter((x) => x.estado !== 'pendiente').slice(-30).reverse();
    const mezcla = (x) => x.esencias.map((e) => `${ESENCIAS[e]?.icono ?? ''} ${ESENCIAS[e]?.nombre ?? e}`).join(' + ');

    const num = (label, value, min, max, extra = {}) => {
        const input = h('input', { class: 'input', type: 'number', inputmode: 'numeric', min: String(min), max: String(max), value: String(value), ...extra });
        return { input, el: h('label', { class: 'field' }, h('span', { class: 'field__label' }, label), input) };
    };

    const tarjeta = (x) => {
        const s = sugerencia(1, x.esencias.length);
        const rango = h('select', { class: 'select', 'aria-label': 'Rango' }, RANGOS.map((r, i) => h('option', { value: String(i), ...(i === s.rango ? { selected: true } : {}) }, r.nombre)));
        const cd = num('CD', s.cd, 5, 30);
        const horas = num('Horas', s.horas, 1, 48);
        const valor = num('Valor (pc, dosis Común)', s.valorCp, 1, 10_000_000);
        const ayuda = h('small', { class: 'muted' }, `Sugerido: ${formatCp(s.valorCp)}`);
        // Al cambiar el rango, se proponen CD, horas y valor (se pueden tocar después).
        rango.addEventListener('change', () => {
            const n = sugerencia(Number(rango.value), x.esencias.length);
            cd.input.value = String(n.cd);
            horas.input.value = String(n.horas);
            valor.input.value = String(n.valorCp);
            ayuda.textContent = `Sugerido: ${formatCp(n.valorCp)}`;
        });
        const efecto = h('textarea', { class: 'input', rows: '3', maxlength: String(CFG.inventadas.efectoMax), 'aria-label': 'Efecto' });
        efecto.value = x.efecto;
        const respuesta = h('textarea', { class: 'input', rows: '2', maxlength: '300', placeholder: 'Respuesta para el jugador (opcional): por qué sí, por qué no, qué cambiaste…', 'aria-label': 'Respuesta para el jugador' });
        const decidir = (aprobar) => run(service.alquimia.resolver(x.id, {
            aprobar, rango: Number(rango.value), cd: Number(cd.input.value), horas: Number(horas.input.value), valorCp: Number(valor.input.value), efecto: efecto.value, respuesta: respuesta.value,
        }), 'Hecho.');
        return h('li', { class: 'admin-item' },
            h('p', {}, h('b', {}, `⚗️ ${x.nombre}`), h('small', { class: 'muted' }, ` · ${x.charName || 'PJ'} · día ${x.dia} · ${CFG.familias[x.familia]?.icono ?? ''} ${CFG.familias[x.familia]?.nombre ?? x.familia}`)),
            h('p', { class: 'small' }, mezcla(x)),
            x.nota ? h('p', { class: 'small muted' }, `Nota: «${x.nota}»`) : null,
            h('label', { class: 'field' }, h('span', { class: 'field__label' }, 'Efecto (puedes corregirlo)'), efecto),
            h('div', { class: 'alq-dm-grid' }, h('label', { class: 'field' }, h('span', { class: 'field__label' }, 'Rango para prepararla'), rango), cd.el, horas.el, valor.el),
            ayuda,
            respuesta,
            h('div', { class: 'talk-controls' },
                h('button', { class: 'btn btn-sm btn-primary', onclick: () => decidir(true) }, '✅ Aprobar'),
                h('button', { class: 'btn btn-sm', onclick: () => decidir(false) }, '✕ Rechazar')));
    };

    return h('section', { class: 'world-section' },
        h('h3', {}, '⚗️ Recetas inventadas'),
        h('p', { class: 'small muted' }, 'Los alquimistas proponen mezclas nuevas. Si la apruebas, fijas el rango que pide, la CD, las horas y lo que vale una dosis Común (las demás calidades suben o bajan desde ahí). Sólo la sabe su inventor; otros pueden descubrirla experimentando con la misma mezcla o estudiando una copia que él les dé. Para enseñar una receta del oficio a un PJ, usa «⚗️ Conceder receta» en las herramientas de la campaña.'),
        pendientes.length ? h('ul', { class: 'admin-list' }, pendientes.map(tarjeta)) : h('p', { class: 'muted' }, 'No hay recetas pendientes.'),
        resueltas.length ? h('details', {}, h('summary', {}, `Resueltas (${resueltas.length})`),
            h('ul', { class: 'small' }, resueltas.map((x) => h('li', {},
                `${ESTADOS_RECETA[x.estado]?.icono ?? ''} ${x.nombre} · ${x.charName || 'PJ'} · ${mezcla(x)}${x.estado === 'aprobada' ? ` · ${RANGOS[x.rango]?.nombre} · CD ${x.cd} · ${formatCp(x.valorCp)}` : ''}${x.respuesta ? ` · «${x.respuesta}»` : ''} `,
                h('button', { class: 'btn btn-sm btn-ghost', onclick: () => run(service.alquimia.resolver(x.id, { aprobar: null }), 'Vuelve a la bandeja.') }, '↩ Reabrir'))))) : null);
}
