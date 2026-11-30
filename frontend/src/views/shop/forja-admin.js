/**
 * Pestaña «🔨 Forja» del panel Mundo del DM (AgSt 1.64, fase 4 de la Forja):
 *   - efectos inventados por los jugadores: aprobar (fijando la rareza) o rechazar;
 *   - ajustes del mundo: precio de la forja alquilada y ritmo del trabajo;
 *   - tasa del Gremio de los negocios de los jugadores (AgSt 1.65).
 */
import { h } from './dom.js';

const RAREZAS = [['comun', 'Común'], ['poco-comun', 'Poco común'], ['raro', 'Raro'], ['muy-raro', 'Muy raro'], ['legendario', 'Legendario']];

export function renderForjaAdmin(service, { toast, rerender }) {
    const v = service.forja.view();
    const run = async (p, ok) => {
        const res = await p;
        if (res?.error) toast(res.error, 'error');
        else { toast(res?.message ?? ok, 'success'); rerender(); }
    };
    const pendientes = v.solicitudes.filter((s) => s.estado === 'pendiente');
    const resueltas = v.solicitudes.filter((s) => s.estado !== 'pendiente').slice(-15).reverse();

    const tarjeta = (s) => {
        const selects = s.otros.map((o, i) => h('label', { class: 'field' },
            h('span', { class: 'field__label' }, `${o.via === 'magia' ? '🔮' : '⚙️'} ${o.texto}`),
            h('select', { class: 'select', 'data-i': String(i), 'aria-label': 'Rareza' }, RAREZAS.map(([k, n]) => h('option', { value: k, ...(k === o.rareza ? { selected: true } : {}) }, n)))));
        const nota = h('input', { type: 'text', class: 'input', maxlength: '300', placeholder: 'Nota para el jugador (opcional)', 'aria-label': 'Nota' });
        const rarezas = () => selects.map((l) => l.querySelector('select').value);
        return h('li', { class: 'admin-item' },
            h('p', {}, h('b', {}, s.nombre || 'Diseño sin nombre'), h('small', { class: 'muted' }, ` · ${s.charName || 'PJ'} · día ${s.dia}`)),
            h('p', { class: 'small muted' }, 'La rareza decide la dificultad, el tiempo y el valor. El efecto exacto lo aplicas tú en la mesa.'),
            ...selects,
            nota,
            h('div', { class: 'talk-controls' },
                h('button', { class: 'btn btn-sm btn-primary', onclick: () => run(service.forja.resolver(s.id, true, { rarezas: rarezas(), nota: nota.value }), 'Aprobado.') }, '✅ Aprobar'),
                h('button', { class: 'btn btn-sm', onclick: () => run(service.forja.resolver(s.id, false, { nota: nota.value }), 'Rechazado.') }, '✕ Rechazar')));
    };

    const alquiler = h('input', { type: 'number', class: 'qty-input', min: '0', step: '10', value: String(v.ajustes.alquilerCp), 'aria-label': 'Alquiler por día (pc)' });
    const tiempo = h('select', { class: 'select', 'aria-label': 'Ritmo del trabajo' },
        [[0.5, 'Rápido (×0,5)'], [0.75, 'Ágil (×0,75)'], [1, 'Normal (×1)'], [1.5, 'Lento (×1,5)'], [2, 'Muy lento (×2)']].map(([x, n]) => h('option', { value: String(x), ...(Number(x) === v.ajustes.tiempo ? { selected: true } : {}) }, n)));

    return h('section', { class: 'world-section' },
        h('h3', {}, '🎲 Efectos inventados por los jugadores'),
        pendientes.length ? h('ul', { class: 'admin-list' }, pendientes.map(tarjeta)) : h('p', { class: 'muted' }, 'No hay nada pendiente.'),
        resueltas.length ? h('details', {}, h('summary', {}, `Resueltas (${resueltas.length})`),
            h('ul', { class: 'small' }, resueltas.map((s) => h('li', {}, `${s.estado === 'aprobada' ? '✅' : '✕'} ${s.nombre || 'Diseño'} · ${s.charName || 'PJ'} · ${s.otros.map((o) => o.texto).join(' / ')}${s.nota ? ` · «${s.nota}»` : ''}`)))) : null,
        h('h3', {}, '⚙️ Ajustes de la Forja'),
        h('div', { class: 'talk-controls' },
            h('label', {}, 'Forja alquilada (pc por día) ', alquiler),
            h('label', {}, 'Ritmo del trabajo ', tiempo),
            h('button', { class: 'btn btn-sm btn-primary', onclick: () => run(service.forja.ajustar({ alquilerCp: Number(alquiler.value), tiempo: Number(tiempo.value) }), 'Guardado.') }, 'Guardar')),
        h('p', { class: 'small muted' }, 'El ritmo multiplica las horas de las obras que se empiecen desde ahora; el alquiler se aplica a las forjas que se alquilen desde ahora.'),
        negociosAdmin(service, run));
}

/** Tasa del Gremio sobre la ganancia operativa de los negocios de los jugadores (AgSt 1.65). */
function negociosAdmin(service, run) {
    const tasa = h('input', { type: 'number', class: 'qty-input', min: '0', max: '50', step: '1', value: String(service.bolsa().tasaPct), 'aria-label': 'Tasa del Gremio (%)' });
    return h('div', {},
        h('h3', {}, '🏠 Negocios de los jugadores'),
        h('div', { class: 'talk-controls' },
            h('label', {}, 'Tasa del Gremio (% de la ganancia operativa) ', tasa),
            h('button', { class: 'btn btn-sm btn-primary', onclick: () => run(service.setGuildTax(Number(tasa.value)), 'Guardado.') }, 'Guardar')),
        h('p', { class: 'small muted' }, 'Se cobra cuando un jugador saca dinero de su bolsa de negocios, sólo si la ganancia operativa del periodo es positiva. Con una sede de gremio propia paga la mitad.'));
}
