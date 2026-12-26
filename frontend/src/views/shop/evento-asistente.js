// Asistente de eventos del Mundo de la Tienda (AgSt 2.78). En vez de reglas
// sueltas, el DM elige qué pasa (una plantilla), dónde y cuánto, y qué
// provoca, con interruptores claros; al final ve el evento en una frase.
// Guarda un evento normal (el mismo formato que el editor avanzado).
import { h, replace } from './dom.js';
import PLANTILLAS from '../../data/shop/plantillas-eventos.json';
import { PELIGROS, TERMINA, resumenEvento, criaturasBestiario } from '../../domain/shop/eventos-peligro.js';
import { principal } from '../../domain/misiones.js';

const PRODUCTOS = [
    ['armas', 'Armas'], ['armaduras', 'Armaduras'], ['consumibles', 'Consumibles'], ['consumibles/comida', 'Comida'], ['consumibles/pocion', 'Pociones'],
    ['consumibles/alquimia', 'Alquimia'], ['equipo', 'Equipo'], ['equipo/luz', 'Luz'], ['equipo/ropa', 'Ropa'], ['herramientas', 'Herramientas'],
    ['magicos', 'Objetos mágicos'], ['materias', 'Materias primas'], ['hogar', 'Hogar'], ['monturas', 'Monturas'], ['tecnologia', 'Tecnología'],
];
const nombreProducto = (p) => PRODUCTOS.find(([k]) => k === p)?.[1]?.toLowerCase() ?? p;

/**
 * @param {HTMLElement} root
 * @param {object} service   servicio de la Tienda
 * @param {{ toast, onDone, inicial?, contentId? }} opts  `inicial`: evento en formato del editor (para editar)
 */
export function openEventWizard(root, service, { toast, onDone, inicial = null, contentId = null }) {
    const ctx = service.ctx;
    let ev = inicial ? structuredClone(inicial) : null;
    let lanzar = !inicial;
    const body = h('div', { class: 'ev-wizard' });
    const dialog = h('dialog', { class: 'shop-dialog world-dialog wide', 'aria-label': 'Asistente de eventos' },
        h('header', {}, h('h2', {}, '✨ Asistente de eventos'), h('button', { class: 'btn btn-icon', 'aria-label': 'Cerrar', onclick: () => dialog.close() }, '✕')),
        h('div', { class: 'world-dialog-body' }, body));
    dialog.addEventListener('close', () => { dialog.remove(); onDone?.(); });
    const criaturas = criaturasBestiario();
    // 2.79: «termina con una misión» usa las Misiones de la campaña (llegan después).
    let misiones = null;
    service.campaignMissions().then((lista) => {
        misiones = lista.filter((m) => m.status !== 'fallida')
            .map((m) => ({ id: m.missionId, titulo: `${principal(m) ? `⭐ Piso ${principal(m)} · ` : ''}${m.title}${m.status === 'completada' ? ' (completada)' : ''}` }));
        if (ev?.terminaCon === 'mision') paint();
    });
    const critList = `ev-crit-${Math.random().toString(36).slice(2, 7)}`;

    const desdePlantilla = (p) => ({
        name: p.id === 'en-blanco' ? '' : p.nombre, icon: p.icono, description: '', source: '', notice: '', durationMin: 3, durationMax: 6, weight: 1, cooldown: 15,
        manual: true, regions: [], modifiers: [], demand: [], attitudes: [], closes: [], stock: [], hostiles: [], peligro: 'medio', peligroTerrenos: 0,
        cierraTodo: false, pisoDesde: 0, pisoHasta: 0, terminaCon: 'dias', misionId: '', plantilla: p.id, ...structuredClone(p.evento),
    });

    const paso1 = () => h('section', { class: 'ev-step' }, h('h3', {}, '1. ¿Qué pasa?'),
        h('div', { class: 'ev-cards' }, PLANTILLAS.plantillas.map((p) => h('button', {
            type: 'button', class: ['ev-card', ev?.plantilla === p.id && 'is-on'],
            onclick: () => { if (ev && ev.plantilla !== p.id && !globalThis.confirm('¿Cambiar de plantilla? Se pierde lo que ajustaste.')) return; ev = desdePlantilla(p); paint(); },
        }, h('span', { class: 'ev-card__icon', 'aria-hidden': 'true' }, p.icono), h('b', {}, p.nombre), h('small', { class: 'muted' }, p.descripcion)))));

    const num = (value, attrs, on) => h('input', { class: 'qty-input', type: 'number', value: String(value ?? 0), ...attrs, oninput: (e) => { on(Number(e.target.value) || 0); refresh(); } });
    const check = (checked, label, on) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: Boolean(checked), onchange: (e) => { on(e.target.checked); refresh(); } }), ` ${label}`);
    const text = (value, attrs, on) => h('input', { class: 'qty-input wide', value: value ?? '', ...attrs, oninput: (e) => { on(e.target.value); refresh(); } });

    const paso2 = () => {
        const regiones = [...ctx.regions.values()];
        return h('section', { class: 'ev-step' }, h('h3', {}, '2. ¿Dónde y cuánto?'),
            h('div', { class: 'ev-row' },
                h('label', { class: 'small' }, 'Nombre ', text(ev.name, { maxlength: 80, placeholder: 'La Clorofula toma los pisos bajos' }, (v) => { ev.name = v; })),
                h('label', { class: 'small' }, 'Icono ', h('input', { class: 'qty-input ev-icon', value: ev.icon ?? '📰', maxlength: 8, oninput: (e) => { ev.icon = e.target.value; } }))),
            h('div', { class: 'ev-row' },
                check(ev.pisoDesde > 0, 'Sólo en unos pisos', (v) => { ev.pisoDesde = v ? Math.max(1, ev.pisoDesde || 1) : 0; ev.pisoHasta = v ? Math.max(ev.pisoDesde, ev.pisoHasta || ev.pisoDesde) : 0; paint(); }),
                ev.pisoDesde > 0 ? [h('label', { class: 'small' }, 'del ', num(ev.pisoDesde, { min: 1, max: 999 }, (v) => { ev.pisoDesde = Math.max(1, v); })),
                    h('label', { class: 'small' }, 'al ', num(ev.pisoHasta || ev.pisoDesde, { min: 1, max: 999 }, (v) => { ev.pisoHasta = Math.max(ev.pisoDesde, v); }))] : null),
            regiones.length ? h('details', { class: 'small' }, h('summary', {}, `Regiones${ev.regions.length ? ` (${ev.regions.length})` : ' (todas)'}`),
                h('div', { class: 'ev-chips' }, regiones.map((r) => check(ev.regions.includes(r.id), `${r.icon ?? ''} ${r.name}`, (v) => { ev.regions = v ? [...ev.regions, r.id] : ev.regions.filter((x) => x !== r.id); })))) : null,
            h('div', { class: 'ev-row' },
                h('label', { class: 'small' }, 'Termina ', h('select', { class: 'sort-select', onchange: (e) => { ev.terminaCon = e.target.value; paint(); } },
                    Object.entries(TERMINA).map(([k, l]) => h('option', { value: k, selected: k === ev.terminaCon }, l)))),
                ev.terminaCon === 'dias' ? [h('label', { class: 'small' }, 'entre ', num(ev.durationMin, { min: 1, max: 60 }, (v) => { ev.durationMin = Math.max(1, v); })),
                    h('label', { class: 'small' }, 'y ', num(ev.durationMax, { min: 1, max: 60 }, (v) => { ev.durationMax = Math.max(ev.durationMin, v); })), h('span', { class: 'small' }, 'días')] : null,
                ev.terminaCon === 'mision' ? (misiones === null ? h('span', { class: 'small muted' }, 'Cargando misiones…')
                    : misiones.length
                    ? h('select', { class: 'sort-select', 'aria-label': 'Misión de la campaña', onchange: (e) => { ev.misionId = e.target.value; refresh(); } },
                        [h('option', { value: '' }, 'Elige la misión…'), ...misiones.map((m) => h('option', { value: m.id, selected: m.id === ev.misionId }, m.titulo))])
                    : h('span', { class: 'small muted' }, 'No hay misiones: créalas en Campañas → tu campaña → Misiones (sólo en campañas).')) : null),
            check(!ev.manual, 'También puede ocurrir solo, al azar (si no, sólo lo lanzas tú)', (v) => { ev.manual = !v; }));
    };

    const filasProducto = (lista, campo, etiqueta, ejemplo) => h('div', { class: 'ev-prod' },
        h('p', { class: 'small' }, etiqueta),
        lista.map((m, i) => h('div', { class: 'talk-controls' },
            h('select', { class: 'sort-select', 'aria-label': 'Producto', onchange: (e) => { m.product = e.target.value; refresh(); } }, PRODUCTOS.map(([k, l]) => h('option', { value: k, selected: k === m.product }, l))),
            num(m[campo], { min: -90, max: 300, 'aria-label': '%' }, (v) => { m[campo] = v; }), h('span', { class: 'small' }, '%'),
            h('button', { class: 'btn btn-sm btn-ghost', 'aria-label': 'Quitar', onclick: () => { lista.splice(i, 1); paint(); } }, '✕'))),
        h('button', { class: 'btn btn-sm btn-ghost', onclick: () => { lista.push({ product: 'armas', [campo]: ejemplo, label: '' }); paint(); } }, '＋ Añadir'));

    const paso3 = () => h('section', { class: 'ev-step' }, h('h3', {}, '3. ¿Qué provoca?'),
        check(ev.cierraTodo, '🏚️ Los comerciantes huyen: cierran todas las tiendas de la zona', (v) => { ev.cierraTodo = v; }),
        h('fieldset', { class: 'ev-box' }, h('legend', {}, '⚔️ Criaturas hostiles'),
            h('p', { class: 'small muted' }, 'Cada día, a quien esté en la zona lo pueden atacar: tú recibes el encuentro armado en el informe del día y el jugador, un aviso. La pelea se juega en la mesa.'),
            h('div', { class: 'ev-chips' }, ev.hostiles.map((c, i) => h('span', { class: 'chip' }, c, h('button', { class: 'btn btn-icon btn-sm', 'aria-label': `Quitar ${c}`, onclick: () => { ev.hostiles.splice(i, 1); paint(); } }, '✕')))),
            ev.hostiles.length < 12 ? h('input', { class: 'qty-input wide', list: critList, placeholder: '＋ Criatura del Bestiario (escribe y pulsa Intro)', onkeydown: (e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                const v = e.target.value.trim();
                if (v && !ev.hostiles.includes(v)) { ev.hostiles.push(v); paint(); }
            } }) : null,
            h('datalist', { id: critList }, criaturas.map((c) => h('option', { value: c.nombre }, `VD ${c.vd}`))),
            ev.hostiles.length ? h('label', { class: 'small' }, 'Peligro ', h('select', { class: 'sort-select', onchange: (e) => { ev.peligro = e.target.value; refresh(); } },
                Object.entries(PELIGROS).map(([k, p]) => h('option', { value: k, selected: k === ev.peligro }, `${p.label} (${Math.round(p.chance * 100)} % al día, ${p.min}–${p.max} criaturas)`)))) : null),
        h('label', { class: 'small' }, '☠️ Peligro extra de los terrenos ', h('select', { class: 'sort-select', onchange: (e) => { ev.peligroTerrenos = Number(e.target.value); refresh(); } },
            [0, 1, 2, 3].map((n) => h('option', { value: n, selected: n === ev.peligroTerrenos }, n ? `+${n}` : 'Ninguno')))),
        filasProducto(ev.modifiers, 'pct', '💰 Precios (+ sube, − baja)', 20),
        filasProducto(ev.demand, 'mult', '📦 Demanda (+ todos lo quieren, − nadie lo compra)', 50),
        h('label', { class: 'small ev-notice' }, '📰 Aviso para los jugadores', h('textarea', { class: 'qty-input wide', rows: 2, maxlength: 400, oninput: (e) => { ev.notice = e.target.value; } }, ev.notice ?? '')));

    const resumen = h('p', { class: 'ev-summary' });
    const refresh = () => {
        if (!ev) return;
        const vista = { ...ev, modifiers: ev.modifiers.map((m) => ({ ...m, product: nombreProducto(m.product) })), demand: ev.demand.map((m) => ({ ...m, product: nombreProducto(m.product) })) };
        resumen.textContent = resumenEvento(vista, ctx);
    };

    const guardar = async () => {
        if (!ev.name.trim()) return toast('Ponle un nombre al evento.', 'error');
        const res = await service.saveWorld('evento', ev, contentId);
        if (res.error) return toast(res.error, 'error');
        if (lanzar && service.canControlTime) {
            // El mundo se recargó con el evento nuevo: se busca por nombre entre los Homebrew.
            const def = [...service.ctx.events.values()].filter((d) => d.homebrew && d.name === ev.name.trim()).at(-1);
            if (def) {
                const r = await service.dm('triggerEvent', { eventId: def.id, days: ev.durationMax });
                if (r.error) toast(r.error, 'error');
            }
        }
        toast(`«${ev.name}» guardado${lanzar ? ' y lanzado' : ''}.`, 'success');
        return dialog.close();
    };

    function paint() {
        if (!ev) return replace(body, h('p', { class: 'small muted' }, 'Elige qué quieres que pase; después ajustas dónde, cuánto y qué provoca. Siempre puedes usar el editor avanzado.'), paso1());
        refresh();
        return replace(body, paso1(), paso2(), paso3(),
            h('section', { class: 'ev-step ev-final' }, h('h3', {}, '4. Así queda'), resumen,
                service.canControlTime ? check(lanzar, 'Lanzarlo ahora', (v) => { lanzar = v; }) : null,
                h('div', { class: 'talk-controls' }, h('button', { class: 'btn btn-primary', onclick: guardar }, '💾 Guardar evento'))));
    }
    paint();
    root.querySelector('.shop-root').append(dialog);
    dialog.showModal();
}
