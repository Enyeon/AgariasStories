/**
 * 🪑 Muebles y tu Casa (AgSt 2.58, fase 3 de la Construcción), en Tienda ›
 * Propiedades.
 *
 *   furnitureSection(service, { toast, onChange })
 *
 * Un bloque por espacio (la habitación alquilada y cada terreno con Vivienda,
 * Casa familiar o Mansión): huecos usados, los muebles colocados (con
 * «Recoger») y, en la Casa, los INVENTARIOS de sus muebles de guardar, cada uno
 * aparte y uno al lado del otro, para saber qué guarda cada mueble. Se guarda
 * desde la ficha y se saca a la ficha.
 *
 * Todo el texto entra como textContent (dom.js).
 */

import { h } from './dom.js';
import { iconoDe, esArma } from '../../domain/inventory.js';
import { casillasUsadas } from '../../domain/shop/furniture.js';

/** Casilla elegida en cada mueble de guardar: { 'prop:x:3': índice } (sobrevive a los repintados). */
const elegida = {};

function runner(toast, rerender) {
    return async (promise) => {
        const res = await promise;
        if (res?.error) {
            toast(res.error, 'error');
            return null;
        }
        toast(res?.message ?? 'Hecho.', 'success');
        rerender();
        return res;
    };
}

const CAL = { tosca: 'tosca', comun: '', buena: 'buena', excelente: 'excelente', maestra: 'de maestro' };
const nombrePieza = (p) => `${p.name}${p.carpinteria && CAL[p.calidad] ? ` (${CAL[p.calidad]})` : ''}`;

/** Medidor de casillas (como la ficha). */
function medidor(icono, usadas, max, titulo) {
    const pct = Math.min(100, Math.round((usadas / Math.max(1, max)) * 100));
    return h('span', { class: 'inv-slots__meter', title: titulo }, `${icono} ${usadas}/${max} `, h('i', {}, h('b', { class: usadas > max ? 'is-over' : '', style: { width: `${pct}%` } })));
}

/** Rejilla de casillas con huecos vacíos hasta la capacidad. */
function rejilla(titulo, celdas, cap, usadas, clase = '') {
    const vacias = Math.max(0, Math.min(24, cap - usadas));
    return h('section', { class: ['inv-grid', clase] },
        h('h4', { class: 'inv-grid__title' }, `${titulo} `, h('small', { class: usadas > cap ? 'is-over' : 'muted' }, `${usadas}/${cap}`)),
        h('ul', { class: 'inv-grid__cells', role: 'list' }, celdas, Array.from({ length: vacias }, () => h('li', { class: 'inv-cell is-empty', 'aria-hidden': 'true' }))));
}

/** Un mueble de guardar: su inventario, con guardar y sacar. */
function inventarioMueble(service, sp, p, run) {
    const key = `${sp.id}:${p.pos}`;
    const usadas = casillasUsadas(p.contents);
    const sel = Number.isInteger(elegida[key]) && p.contents[elegida[key]] ? elegida[key] : null;
    const celda = (it, i) => h('li', { class: ['inv-cell', i === sel && 'is-sel'] },
        h('button', { type: 'button', class: 'inv-cell__btn', 'aria-pressed': String(i === sel), title: it.name ?? 'Objeto', onclick: () => { elegida[key] = i === sel ? null : i; run(Promise.resolve({ message: '' }), true); } },
            h('span', { class: 'inv-cell__icon', 'aria-hidden': 'true' }, iconoDe(it)),
            (Number(it.quantity) || 0) > 1 ? h('span', { class: 'inv-cell__qty' }, String(it.quantity > 999 ? '999+' : it.quantity)) : null,
            h('span', { class: 'inv-cell__name' }, it.name || '—')));
    const objetos = [];
    const armas = [];
    p.contents.forEach((it, i) => (esArma(it) ? armas : objetos).push(celda(it, i)));

    // Sacar lo elegido.
    const s = sel === null ? null : p.contents[sel];
    const sacarQty = h('input', { type: 'number', class: 'qty-input', min: '1', max: String(Number(s?.quantity) || 1), value: String(Number(s?.quantity) || 1), 'aria-label': 'Cuántos sacar' });
    const detalle = s ? h('div', { class: 'casa-inv__sel' },
        h('p', { class: 'small' }, h('b', {}, `${iconoDe(s)} ${s.name ?? 'Objeto'}`), ` ×${Number(s.quantity) || 1}`, s.notes ? h('span', { class: 'muted' }, ` · ${String(s.notes).slice(0, 140)}`) : null),
        h('div', { class: 'talk-controls' }, (Number(s.quantity) || 0) > 1 ? sacarQty : null,
            h('button', { class: 'btn btn-sm', onclick: () => { elegida[key] = null; run(service.furniture.withdraw(sp.id, p.pos, sel, Number(sacarQty.value) || 1)); } }, '⬆️ Sacar a la ficha'))) : null;

    // Guardar desde la ficha.
    const items = (service.state.character?.equipment?.items ?? []).map((it, index) => ({ it, index })).filter(({ it }) => String(it?.name ?? '').trim() && (Number(it.quantity) || 0) > 0);
    const que = h('select', { class: 'sort-select', 'aria-label': `Qué guardar en ${p.name}` }, items.map(({ it, index }) => h('option', { value: String(index) }, `${iconoDe(it)} ${it.name}${(Number(it.quantity) || 0) > 1 ? ` ×${it.quantity}` : ''}${esArma(it) ? ' ⚔️' : ''}`)));
    const cuantos = h('input', { type: 'number', class: 'qty-input', min: '1', value: '1', 'aria-label': 'Cuántos guardar' });
    const guardar = items.length && service.state.character
        ? h('div', { class: 'talk-controls casa-inv__put' }, que, cuantos, h('button', { class: 'btn btn-sm btn-primary', onclick: () => run(service.furniture.deposit(sp.id, p.pos, Number(que.value), Number(cuantos.value) || 1)) }, '⬇️ Guardar'))
        : h('p', { class: 'small muted' }, 'No llevas nada que guardar.');

    return h('li', { class: 'casa-inv' },
        h('header', { class: 'casa-inv__head' }, h('span', { class: 'casa-inv__badge', 'aria-hidden': 'true' }, '🧰'),
            h('div', {}, h('strong', {}, nombrePieza(p)), h('br'), h('small', { class: 'muted' }, `Guarda ${p.guarda.objetos} objetos${p.guarda.armas ? ` y ${p.guarda.armas} armas` : ''}`))),
        h('div', { class: 'inv-slots', role: 'group', 'aria-label': `Casillas de ${p.name}` },
            medidor('📦', usadas.objetos, p.guarda.objetos, 'Casillas de objetos'),
            p.guarda.armas ? medidor('⚔️', usadas.armas, p.guarda.armas, 'Casillas de armas') : null),
        h('div', { class: 'inv-grids' },
            rejilla('📦 Objetos', objetos, p.guarda.objetos, usadas.objetos),
            p.guarda.armas || armas.length ? rejilla('⚔️ Armas', armas, p.guarda.armas, usadas.armas, 'inv-grid--weapons') : null),
        detalle ?? (p.contents.length ? h('p', { class: 'small muted' }, 'Toca una casilla para sacarla.') : null),
        guardar,
        p.contents.length ? null : h('div', { class: 'talk-controls' }, h('button', { class: 'btn btn-sm btn-ghost', onclick: () => run(service.furniture.removeAt(sp.id, p.pos)) }, '🪑 Recoger el mueble')));
}

/** Lo que se puede colocar en este espacio (de la Tienda y, en la Casa, de la Carpintería). */
function colocar(service, sp, run) {
    const tienda = service.furniture.list().filter((x) => x.stored > 0);
    const carp = sp.kind === 'property' ? service.furniture.carpentry() : [];
    if (!tienda.length && !carp.length) return null;
    const opts = [
        ...tienda.map(({ item, stored }) => h('option', { value: `t:${item.id}` }, `${item.name} · ocupa ${item.furniture.size}${stored > 1 ? ` · tienes ${stored}` : ''}`)),
        ...carp.map(({ index, pieza }) => h('option', { value: `c:${index}` }, `🪚 ${nombrePieza(pieza)} · ocupa ${pieza.size}`)),
    ];
    const sel = h('select', { class: 'sort-select', 'aria-label': `Qué mueble colocar en ${sp.label}` }, opts);
    const go = () => {
        const [k, v] = sel.value.split(/:(.*)/s);
        run(k === 'c' ? service.furniture.placeCarpentry(Number(v), sp.id) : service.furniture.place(v, sp.id));
    };
    return h('div', { class: 'talk-controls' }, sel, h('button', { class: 'btn btn-sm', disabled: sp.capacity <= 0, onclick: go }, 'Colocar'));
}

function bloqueEspacio(service, sp, run) {
    const guardan = sp.kind === 'property' ? sp.pieces.filter((p) => p.guarda) : [];
    const otros = sp.pieces.filter((p) => !guardan.includes(p));
    const pct = Math.min(100, Math.round((sp.used / Math.max(1, sp.capacity)) * 100));
    return h('details', { class: 'casa-space', open: true },
        h('summary', {}, h('b', {}, `${sp.icon} ${sp.label}`), h('small', { class: 'muted' }, ` · ${sp.used}/${sp.capacity} huecos`),
            sp.buildings?.length ? h('small', { class: 'muted' }, ` · ${sp.buildings.join(' + ')}`) : null),
        h('div', { class: 'inv-slots', role: 'group', 'aria-label': 'Huecos para muebles' },
            h('span', { class: 'inv-slots__meter', title: 'Huecos para muebles' }, `🪑 ${sp.used}/${sp.capacity} `, h('i', {}, h('b', { class: sp.used > sp.capacity ? 'is-over' : '', style: { width: `${pct}%` } })))),
        h('p', { class: 'small muted' }, sp.note),
        otros.length ? h('ul', { class: 'casa-pieces' }, otros.map((p) => h('li', { class: 'casa-piece' },
            h('div', {}, h('b', {}, nombrePieza(p)), h('small', { class: 'muted' }, ` · ocupa ${p.size}`),
                p.effect ? h('p', { class: 'small muted' }, `${p.kind === 'decorativo' ? 'Decorativo' : 'Funcional'}: ${p.effect}`) : null),
            h('button', { class: 'link', onclick: () => run(service.furniture.removeAt(sp.id, p.pos)) }, 'recoger')))) : null,
        guardan.length ? h('div', {},
            h('h4', { class: 'casa-invs__title' }, '🧰 Inventarios de la Casa'),
            h('ul', { class: 'casa-invs', role: 'list' }, guardan.map((p) => inventarioMueble(service, sp, p, run)))) : null,
        colocar(service, sp, run));
}

export function furnitureSection(service, { toast, onChange }) {
    const base = runner(toast, onChange);
    // Elegir una casilla sólo repinta (sin aviso).
    const run = (promise, silencioso = false) => (silencioso ? Promise.resolve(onChange()) : base(promise));
    const spaces = service.furniture.spaces();
    const sinSitio = service.furniture.list().some((x) => x.stored > 0) || service.furniture.carpentry().length;
    return h('fieldset', {}, h('legend', {}, '🪑 Muebles y tu Casa'),
        h('p', { class: 'small muted' }, 'Coloca muebles de la Tienda o de la Carpintería en tu habitación alquilada o en tu Casa (un terreno con 🏠 Vivienda, 🏡 Casa familiar o 🏰 Mansión). En la Casa, cada mueble de guardar (cofre, baúl, armario, estantería) es un inventario aparte; el banco de trabajo y el escritorio dan su +1 a los oficios.'),
        spaces.length
            ? spaces.map((sp) => bloqueEspacio(service, sp, run))
            : h('p', { class: 'small muted' }, sinSitio
                ? 'Tienes muebles, pero todavía no tienes dónde colocarlos: alquila una habitación (en una posada) o construye una Vivienda, una Casa familiar o una Mansión en un terreno tuyo.'
                : 'Todavía no tienes dónde colocar muebles: alquila una habitación (en una posada) o construye una Vivienda, una Casa familiar o una Mansión en un terreno tuyo.'));
}
