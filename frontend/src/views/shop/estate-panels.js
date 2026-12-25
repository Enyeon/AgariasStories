/**
 * Propiedades, negocio, empleados e informes de exploración.
 *
 *   openEstate(root, service, { toast })   jugador: terrenos, obras, negocios, bolsa, empleados, informes
 *   (2.74: el Tablón de empleo está en la Tienda › Gremio: views/shop/job-board.js)
 *   renderEstate(body, root, service, …)    lo mismo sobre cualquier contenedor (página de Terrenos)
 *   openReportsInbox(root, service, …)     DM: confirma o cambia lo que encontraron los exploradores
 *
 * Todo lo que mueve dinero u objetos pasa por service.estate(), que guarda
 * mercado y ficha juntos (si la ficha falla, se deshace el mercado).
 */

import { h, replace } from './dom.js';
import { formatCp, coinValues, displayCurrency } from '../../domain/money.js';
import { popularityLabel, entrepreneurStage } from '../../domain/shop/popularity.js';
import { PERIODS } from '../../domain/shop/staff.js';
import { JORNADAS, ROLES_CON_JORNADA } from '../../domain/shop/trabajadores.js';
import { furnitureSection } from './casa-panel.js';
import { gridBlock, elegirSitioObra } from './terreno-grid.js';
import { textoTamano, nombreTamano } from '../../domain/territorio/cuadricula.js';
import { bolsaSection } from './bolsa-panel.js';
import { QUALITY, PELIGRO, stockName } from '../../domain/shop/estate.js';
import { ESTADOS, ESPECIALES, SEGURIDAD, DISPONIBILIDAD, M2_POR_PARCELA } from '../../domain/shop/land.js';

const CATEGORY = { vivienda: '🏠 Viviendas', negocio: '🏪 Negocios', taller: '⚒️ Talleres', granja: '🌾 Granjas', gremio: '🏛️ Gremios', defensa: '🛡️ Defensas', acceso: '🛤️ Caminos y puentes', vehiculos: '🛞 Para vehículos', otro: 'Otras' };
const CAL = { pobre: 'pobre', comun: 'común', fina: 'fina', excepcional: 'excepcional' };

// Los importes se escriben en piezas de oro del sistema monetario activo (100 pc en D&D, 1000 en Lord 100).
const PO = () => coinValues(displayCurrency()).gp;

function dialogShell(root, title, ...content) {
    const dialog = h(
        'dialog',
        { class: 'shop-dialog world-dialog estate-dialog', 'aria-label': title },
        h('header', {}, h('h2', {}, title), h('button', { class: 'btn btn-icon', 'aria-label': 'Cerrar', onclick: () => dialog.close() }, '✕')),
        h('div', { class: 'world-dialog-body' }, content),
    );
    dialog.addEventListener('close', () => dialog.remove());
    root.querySelector('.shop-root').append(dialog);
    dialog.showModal();
    return dialog;
}

const num = (attrs = {}) => h('input', { type: 'number', class: 'qty-input', ...attrs });
const select = (label, options, value) => h('select', { class: 'sort-select', 'aria-label': label }, options.map(([v, text]) => h('option', { value: v, selected: String(v) === String(value ?? '') }, text)));
const poToCp = (v) => Math.round(Number(v) * PO());

/** Botón que pide una segunda pulsación antes de algo difícil de deshacer. */
function confirmButton(label, confirmLabel, onConfirm, cls = 'btn btn-sm btn-ghost') {
    let armed = false;
    const btn = h('button', { class: cls, onclick: () => {
        if (!armed) {
            armed = true;
            btn.textContent = confirmLabel;
            return;
        }
        onConfirm();
    } }, label);
    return btn;
}

const OUTCOMES = { exito: '✅ Éxito', fracaso: '❌ Fracaso', descubrimiento: '🌟 Descubrimiento' };

export function openEstate(root, service, { toast }) {
    const body = h('div', { class: 'estate' });
    dialogShell(root, '🏠 Propiedades y negocios', body);
    renderEstate(body, root, service, { toast });
}

const QUALITY_TEXT = (q) => `${QUALITY[q]?.icon ?? ''} ${QUALITY[q]?.label ?? 'Común'}`;
const dangerChip = (n) => h('span', { class: `chip estate-danger d${n}`, title: 'Peligro alrededor: abarata el terreno, alarga las obras y baja su calidad' }, `${n ? '⚠️'.repeat(Math.min(3, n)) : '🛡️'} ${PELIGRO[n] ?? ''}`);

/**
 * Todo el panel de propiedades sobre `body` (lo usan el diálogo de la Tienda
 * y la página de Terrenos). Se vuelve a pintar solo tras cada acción.
 */
export function renderEstate(body, root, service, { toast, onRender = null }) {
    const ctx = () => service.ctx;

    const run = async (action, params, ok) => {
        const res = await service.estate(action, params);
        if (res.error) {
            toast(res.error, 'error');
            return false;
        }
        toast(res.result?.text ?? ok ?? 'Hecho.', 'success');
        render();
        return true;
    };

    const stageCard = () => {
        const st = entrepreneurStage(service.state.world, service.state.characterId);
        return h('div', { class: 'estate-stage' },
            h('span', { class: 'estate-stage-icon', 'aria-hidden': 'true' }, st.icon),
            h('div', {}, h('b', {}, st.label), h('small', { class: 'muted' }, ` · ${st.sold} invento${st.sold === 1 ? '' : 's'} vendido${st.sold === 1 ? '' : 's'} · fama aquí: ${service.renown.label}`),
                st.next ? h('p', { class: 'small muted' }, `Siguiente: ${st.next.icon} ${st.next.label}. ${st.hint}`) : h('p', { class: 'small muted' }, st.hint)));
    };

    const plotsSection = () => {
        const plots = service.plotsHere();
        const dm = service.canEditWorld;
        const agent = plots.find((p) => p.plot.agent)?.plot.agent;
        const lots = plots.filter((p) => !p.rental);
        const locals = plots.filter((p) => p.rental);
        const floor = lots.find((p) => p.plot.floor)?.plot.floor ?? null;
        const alliances = service.landAlliances();
        const estadoChip = (x) => {
            const e = ESTADOS[x.estado] ?? ESTADOS.disponible;
            return h('span', { class: `chip land-state land-${x.estado}`, title: x.motivo ?? e.label }, `${e.icon} ${x.ocupadoPor ? `Ocupado · ${x.ocupadoPor}` : e.label}`);
        };
        const lotItem = (x) => {
            const { plot, prop, mine, value, comprable } = x;
            const esp = plot.especial ? ESPECIALES[plot.especial] : null;
            const seg = plot.seguridad ? SEGURIDAD[String(plot.seguridad)]?.label : null;
            return h('li', { class: 'talk-favor land-lot' },
                h('div', {}, h('b', {}, plot.name), ' ', estadoChip(x),
                    h('p', { class: 'small muted' }, [`${plot.size} · ${(plot.m2 ?? plot.parcelas * M2_POR_PARCELA).toLocaleString('es')} m² (${plot.parcelas} parcelas)`, seg ? `seguridad ${seg.toLowerCase()}` : null, plot.estrategico === 'alto' ? 'valor estratégico alto' : null, `${formatCp(value)}`].filter(Boolean).join(' · '), ' ', dangerChip(plot.peligro ?? 0)),
                    h('p', { class: 'small' }, plot.description),
                    esp ? h('p', { class: 'small' }, `${esp.icon} Ya tiene ${esp.label.toLowerCase()}: cómpralo y repáralo (${esp.tarea.toLowerCase()}); sale más barato que construir de cero.`) : null,
                    x.estado === 'bloqueado' ? h('p', { class: 'small callout' }, `🔒 ${x.motivo}${dm ? ' (dálo por cumplido abajo, en «Piso»)' : ' Cuando se cumpla, el DM lo habilita.'}`) : null,
                    plot.peligro && plot.peligroTexto ? h('p', { class: 'small muted' }, `Alrededores: ${plot.peligroTexto}`) : null,
                    prop?.buildings?.length ? h('p', { class: 'small muted' }, `Ya construido: ${prop.buildings.map((b) => ctx().estate.buildings.get(b)?.label ?? b).join(', ')}`) : null,
                    dm ? h('label', { class: 'small' }, 'Estado (DM): ', landStateSelect(plot.id, x)) : null),
                h('div', { class: 'land-actions' },
                    mine ? h('span', { class: 'chip' }, 'Tuyo') : null,
                    comprable ? [
                        confirmButton(`Comprar (${formatCp(value)})`, `¿Seguro? ${formatCp(value)}`, () => run('buy', { plotId: plot.id }), 'btn btn-sm btn-primary'),
                        plot.agent ? h('button', { class: 'btn btn-sm btn-ghost', title: `Persuasión contra CD ${plot.agent.cd}; una vez por día`, onclick: () => run('haggle', { plotId: plot.id }) }, '🗣️ Regatear') : null,
                        ...alliances.map((a) => confirmButton(
                            a.vote ? `🗳️ Proponer para «${a.name}»` : `🛡️ Para «${a.name}»`,
                            a.vote ? '¿Crear la votación?' : `¿Pagar ${formatCp(value)} del Tesoro (${formatCp(a.treasuryCp)})?`,
                            async () => { const res = await service.buyForAlliance(plot.id, a.allianceId); toast(res.error ?? res.result.text, res.error ? 'error' : 'success'); render(); },
                            'btn btn-sm btn-ghost')),
                    ] : null));
        };
        const landStateSelect = (plotId, x) => {
            const sel = h('select', { class: 'sort-select', 'aria-label': 'Estado del terreno' },
                h('option', { value: '' }, 'Por defecto'),
                Object.entries(ESTADOS).filter(([k]) => !['ocupado', 'bloqueado'].includes(k)).map(([k, e]) => h('option', { value: k, selected: x.estado === k && !x.ocupadoPor }, `${e.icon} ${e.label}`)));
            sel.addEventListener('change', async () => { const res = await service.setPlotLandState(plotId, sel.value || null); if (res.error) toast(res.error, 'error'); render(); });
            return sel;
        };
        const floorControls = () => {
            if (!dm || !floor) return null;
            const st = service.floorLandState(floor);
            const d = lots[0]?.plot.disp;
            const DISP = DISPONIBILIDAD[d] ?? DISPONIBILIDAD.si;
            const open = h('select', { class: 'sort-select', 'aria-label': 'Terrenos en este piso' },
                h('option', { value: '' }, `Por defecto (${DISP.label})`), h('option', { value: 'si', selected: st.abierto === true }, 'Abierto'), h('option', { value: 'no', selected: st.abierto === false }, 'Cerrado'));
            open.addEventListener('change', async () => { await service.setFloorLand(floor, { abierto: open.value === '' ? null : open.value === 'si' }); render(); });
            const done = h('input', { type: 'checkbox', checked: Boolean(st.cumplida) });
            done.addEventListener('change', async () => { await service.setFloorLand(floor, { cumplida: done.checked }); render(); });
            return h('div', { class: 'land-floor callout small' }, h('b', {}, `🎲 Piso ${floor} (DM): `), `${DISP.icon} ${DISP.label} según el Manual. `, open,
                ['limitado', 'mision', 'jefe'].includes(d) ? h('label', {}, ' ', done, ' Condición cumplida') : null,
                h('p', { class: 'muted' }, lots[0]?.plot.condicion ?? ''));
        };
        const localItem = ({ plot, mine, free }) => h('li', { class: 'talk-favor' },
            h('div', {}, h('b', {}, `🏪 ${plot.name}`), h('small', { class: 'muted' }, ` · alquiler ${formatCp(plot.rentCp)}/día · ${plot.slots} productos`), h('p', { class: 'small' }, plot.description)),
            mine ? h('span', { class: 'chip' }, 'Lo alquilas tú') : free
                ? h('button', { class: 'btn btn-sm', onclick: () => run('rent', { plotId: plot.id }) }, `Alquilar (${formatCp(plot.rentCp)}/día)`)
                : h('span', { class: 'chip muted' }, 'Alquilado'));
        const sellerCard = agent && lots.length ? h('div', { class: 'land-seller' },
            h('p', {}, `${agent.portrait ?? '🧑‍💼'} `, h('b', {}, agent.name), ` · ${agent.icon ?? ''} ${agent.title ?? 'Vendedor'}`),
            agent.personalidad ? h('p', { class: 'small muted' }, `${agent.personalidad}. ${agent.motivo ?? ''}.`) : null,
            agent.condiciones?.length ? h('p', { class: 'small' }, `Condiciones: ${agent.condiciones.join(' · ')}${agent.reputacion ? ` · reputación ${agent.reputacion} en el piso` : ''}.`) : null,
            dm && agent.problema ? h('p', { class: 'small muted' }, `🎲 Sólo el DM lo ve — posible problema: ${agent.problema}.`) : null) : null;
        return h('fieldset', {}, h('legend', {}, `🏞️ Terrenos en ${service.location?.name ?? 'este lugar'}`),
            sellerCard,
            floorControls(),
            lots.length ? h('ul', { class: 'talk-list' }, lots.map(lotItem)) : null,
            locals.length ? h('ul', { class: 'talk-list' }, locals.map(localItem)) : null,
            plots.length ? null : h('p', { class: 'muted small' }, ctx().worldKind === 'lord100'
                ? 'Aquí no hay terrenos a la venta. En la Torre se venden en la zona más poblada de cada piso donde el DM lo permite.'
                : 'Aquí no hay terrenos ni locales. Prueba en otro lugar.'),
            lots.length && !plots.some((x) => x.comprable && !x.rental) && !dm ? h('p', { class: 'muted small' }, 'Por ahora no hay terrenos que se puedan comprar aquí.') : null);
    };

    const stockTable = (p) => {
        const biz = p.prop.business;
        const id = p.plot.id;
        const rows = Object.entries(biz.stock).map(([key, s]) => {
            const name = stockName(ctx(), key, s);
            const price = num({ min: '0.01', step: '0.01', value: String(s.price / PO()), 'aria-label': `Precio de ${name} (po)` });
            price.addEventListener('change', () => run('price', { plotId: id, itemId: key, price: poToCp(price.value) }, 'Precio actualizado.'));
            const pop = service.popularity(key);
            const pend = biz.pendiente?.[key] ?? 0;
            return h('tr', {},
                h('td', {}, s.own ? '✋ ' : '', name, h('small', { class: 'muted' }, ` ${pop.label}${s.own ? ' · tuyo' : ''}`)),
                h('td', {}, s.qty > 0 ? String(s.qty) : h('span', { class: 'muted' }, `Agotado${pend ? ` · ${pend} por reponer` : ''}`)),
                h('td', {}, price, ' po'),
                h('td', {}, h('button', { class: 'btn btn-sm btn-ghost', disabled: !p.here, onclick: () => run('withdrawStock', { plotId: id, itemId: key }) }, s.qty > 0 ? 'Recoger' : 'Quitar')));
        });
        return h('table', { class: 'estate-stock' },
            h('thead', {}, h('tr', {}, h('th', {}, 'Producto'), h('th', {}, 'Uds.'), h('th', {}, 'Precio'), h('th', {}, ''))),
            h('tbody', {}, rows.length ? rows : h('tr', {}, h('td', { colspan: '4', class: 'muted small' }, `Vacío · caben ${p.effects.slots} productos distintos.`))));
    };

    const businessBlock = (p) => {
        const biz = p.prop.business;
        const fx = p.effects;
        const id = p.plot.id;
        if (!biz) {
            if (!fx.business) return h('p', { class: 'small muted' }, 'Para abrir un negocio y vender en la Tienda construye un 🏪 Local comercial (o una 🛏️ Posada), o alquila un local.');
            const name = h('input', { class: 'qty-input wide', placeholder: 'Nombre del negocio', maxlength: '60', 'aria-label': 'Nombre del negocio' });
            return h('div', { class: 'talk-controls' }, name, h('button', { class: 'btn btn-sm btn-primary', disabled: !p.here, title: p.here ? '' : 'Tienes que estar allí', onclick: () => run('open', { plotId: id, name: name.value }) }, 'Abrir negocio'));
        }
        const sellers = p.staff.filter((s) => s.role === 'vendedor');
        const per = biz.periodo ?? {};
        const stockable = service.stockable();
        const pick = select('Producto', [['', 'Del catálogo…'], ...stockable.map(({ item, units }) => [item.id, `${item.name} (tienes ${units})`])]);
        const qty = num({ min: '1', value: '1', 'aria-label': 'Cantidad' });
        const depPrice = num({ min: '0.01', step: '0.01', placeholder: 'Precio po (auto)', 'aria-label': 'Precio (po)' });
        const own = service.ownProducts();
        const ownPick = select('Producto propio', [['', 'Tus creaciones (Oficios y Forja)…'], ...own.map((o) => [o.key, `${o.label} (tienes ${o.units}) · ${formatCp(o.valueCp)}`])]);
        const ownQty = num({ min: '1', value: '1', 'aria-label': 'Cantidad' });
        const ownPrice = num({ min: '0.01', step: '0.01', placeholder: 'Precio po (auto)', 'aria-label': 'Precio (po)' });
        const promo = num({ min: '1', step: '1', value: '5', 'aria-label': 'Inversión en promoción (po)' });
        return h('div', { class: 'estate-business' },
            h('p', {}, h('b', {}, `🏪 ${biz.name}`), h('small', { class: 'muted' }, ` · ${popularityLabel(biz.popularity)} (${Math.round(biz.popularity)}) · ventas ayer: ${formatCp(biz.lastRevenue ?? 0)} · en el periodo: ${formatCp(per.ventas ?? 0)} · mantenimiento ${formatCp(fx.upkeep)}/día${fx.inn ? ` · 🛏️ ${Math.round(fx.inn.rooms)} habitaciones` : ''}`)),
            biz.closed ? h('p', { class: 'small callout' }, '🔒 El casero cerró el local: debes más de una semana de renta. Págala sacando dinero de la bolsa.') : null,
            sellers.length ? null : h('p', { class: 'small callout' }, 'Sin vendedor asignado el negocio no vende. Contrata uno en el Tablón de empleo (Tienda › Gremio).'),
            stockTable(p),
            p.here ? h('div', { class: 'talk-controls' }, pick, qty, depPrice,
                h('button', { class: 'btn btn-sm', onclick: () => {
                    if (!pick.value) return toast('Elige un producto.', 'error');
                    run('deposit', { plotId: id, itemId: pick.value, qty: qty.value, price: depPrice.value === '' ? null : poToCp(depPrice.value) });
                } }, 'Poner a la venta')) : h('p', { class: 'small muted' }, 'Para reponer o recoger mercancía tienes que estar allí. Los precios se cambian desde cualquier lugar.'),
            p.here && own.length ? h('div', { class: 'talk-controls' }, ownPick, ownQty, ownPrice,
                h('button', { class: 'btn btn-sm', title: 'Lo que sacaste de tus Oficios o forjaste: no cuesta reponerlo', onclick: () => {
                    if (!ownPick.value) return toast('Elige un producto.', 'error');
                    run('depositOwn', { plotId: id, key: ownPick.value, qty: ownQty.value, price: ownPrice.value === '' ? null : poToCp(ownPrice.value) });
                } }, 'Vender lo mío')) : null,
            h('div', { class: 'talk-controls' }, promo, ' po ',
                h('button', { class: 'btn btn-sm btn-ghost', disabled: !p.here, title: 'Pregoneros y muestras: sube la fama del negocio y de lo que vende', onclick: () => run('promote', { plotId: id, amount: poToCp(promo.value) }) }, '📣 Promocionar')),
            biz.log?.length ? h('details', {}, h('summary', { class: 'small' }, 'Libro de cuentas'), h('ul', { class: 'small' }, biz.log.slice(0, 8).map((l) => h('li', {}, `Día ${l.day}: ${l.text}`)))) : null);
    };

    /** Elegir construcción con su presupuesto (materiales, días, calidad). */
    const buildBlock = (p) => {
        if (p.prop.rental) return null;
        if (p.prop.works) {
            const b = ctx().estate.buildings.get(p.prop.works.buildingId);
            return h('p', { class: 'small' }, `🏗️ Obra en curso: ${b?.icon ?? ''} ${p.prop.works.mejora !== undefined ? `mejorar ${b?.label} a nivel ${p.prop.works.nivel}` : b?.label} · termina el día ${p.prop.works.ends} · calidad ${QUALITY_TEXT(p.prop.works.quality)}. Puedes acelerarla trabajando en ella (Oficios › Construcción).`);
        }
        if (!p.here) return h('p', { class: 'small muted' }, `Para construir${p.prop.ruinas?.length ? ' o reparar' : ''} tienes que estar allí.`);
        const options = service.buildings();
        const groups = new Map();
        for (const b of options) {
            const cat = CATEGORY[b.category] ?? CATEGORY.otro;
            if (!groups.has(cat)) groups.set(cat, []);
            groups.get(cat).push(b);
        }
        const pick = h('select', { class: 'sort-select', 'aria-label': 'Construcción' },
            [...groups.entries()].map(([label, list]) => h('optgroup', { label }, list.map((b) => h('option', { value: b.id }, `${b.icon} ${b.label} · ${b.tamano ? nombreTamano(b.tamano).toLowerCase() : b.parcelas ? `${b.parcelas} parc.` : 'anexo'}`)))));
        const orden = select('Materiales', [['comun', 'Gastar primero lo común'], ['mejor', 'Usar lo mejor que tenga']], 'comun');
        const quote = h('div', { class: 'estate-quote' });
        const show = () => {
            const q = service.quoteWorks(p.plot.id, pick.value, orden.value);
            const b = q.building;
            replace(quote,
                b ? h('p', { class: 'small' }, b.description, h('small', { class: 'muted' }, ` · ${textoTamano(b.tamano)}${q.pos ? ` · irá en (${q.pos.x + 1}, ${q.pos.y + 1})` : ''}`)) : null,
                q.plan ? h('ul', { class: 'small estate-materials' }, q.plan.lineas.map((l) => h('li', { class: l.faltan ? 'falta' : 'ok' },
                    `${l.faltan ? '🛒' : '✅'} ${l.n} × ${l.nombre}`,
                    l.usos.length ? h('small', { class: 'muted' }, ` · tienes ${l.usos.map((u) => (u.cubre ? `${u.n} × ${u.nombre.toLowerCase()} ${CAL[u.calidad]} (cubre${u.n === 1 ? '' : 'n'} ${u.cubre})` : `${u.n} ${CAL[u.calidad]}`)).join(', ')}${l.argamasa ? ' · la obra dura menos' : ''}`) : null,
                    l.faltan ? h('small', {}, ` · faltan ${l.faltan}: se compran por ${formatCp(l.compraCp)}`) : null))) : null,
                q.error ? h('p', { class: 'small callout' }, q.error)
                    : h('p', { class: 'small' }, `Coste ${formatCp(q.cost)}${q.plan.compraCp ? ` + materiales ${formatCp(q.plan.compraCp)}` : ''} = `, h('b', {}, formatCp(q.total)), ` · ${q.days} días · calidad prevista ${QUALITY_TEXT(q.quality)}${q.builders ? ' · con tu constructor' : ''}${q.danger ? ` · peligro ${q.danger} (más lento, peor calidad)` : ''}`),
                h('button', { class: 'btn btn-sm', disabled: Boolean(q.error), onclick: () => run('build', { plotId: p.plot.id, buildingId: pick.value, orden: orden.value, pos: q.pos }) }, q.pos ? 'Construir ahí' : 'Construir'),
                q.pos && !q.error ? h('button', { class: 'btn btn-sm btn-ghost', title: 'Toca la casilla en la cuadrícula del terreno', onclick: () => { elegirSitioObra(p.plot.id, pick.value, orden.value); render(); } }, '📍 Elegir otro sitio') : null);
        };
        pick.addEventListener('change', show);
        orden.addEventListener('change', show);
        show();
        return h('details', { class: 'estate-build' }, h('summary', { class: 'small' }, '🏗️ Construir…'), h('div', { class: 'talk-controls' }, pick, orden), quote);
    };

    /** 2.57: mejorar lo construido (nivel 2 y 3), con el oficio de Construcción. */
    const upgradeBlock = (p) => {
        if (p.prop.rental || p.prop.works || !p.here) return null;
        const quotes = (p.prop.buildings ?? []).map((_, i) => ({ i, q: service.quoteUpgrade(p.plot.id, i) })).filter(({ q }) => q.building && !/no se puede mejorar|Ya está en el nivel/.test(q.error ?? ''));
        if (!quotes.length) return null;
        return h('details', { class: 'estate-build' }, h('summary', { class: 'small' }, '⬆️ Mejorar…'),
            h('ul', { class: 'small estate-materials' }, quotes.map(({ i, q }) => h('li', { class: q.error ? 'falta' : 'ok' },
                `${q.building.icon ?? ''} ${q.building.label.replace(/^Mejorar: /, '')} · ${formatCp(q.total)} · ${q.days} días · ${q.building.description}`,
                q.error ? h('small', {}, ` · ${q.error}`) : ' ',
                q.error ? null : h('button', { class: 'btn btn-sm', onclick: () => run('upgrade', { plotId: p.plot.id, index: i }) }, '⬆️ Mejorar')))),
            h('p', { class: 'small muted' }, 'Se mejora con el oficio de Construcción (Oficial para el nivel 2, Maestro para el 3). Mientras dura, puedes acelerarla trabajando en ella.'));
    };

    /** Estructuras que ya estaban (ruinas, castillo abandonado…): se reparan (AgSt 1.70). */
    const ruinsBlock = (p) => {
        const ruins = p.prop.ruinas ?? [];
        if (!ruins.length) return null;
        return h('div', { class: 'land-ruins' }, ruins.map((r, i) => {
            const esp = ESPECIALES[r.especial] ?? { icon: '🏚️', tarea: '' };
            const q = p.here && !p.prop.works ? service.quoteWorks(p.plot.id, null, 'comun', i) : null;
            return h('div', { class: 'small' },
                h('p', {}, `${esp.icon} ${r.label} — en ruinas. ${esp.tarea}.`),
                q && !q.error ? h('p', { class: 'muted' }, `Reparar: ${formatCp(q.total)}${q.plan.compraCp ? ` (incluye ${formatCp(q.plan.compraCp)} de materiales que faltan)` : ''} · ${q.days} días · queda como ${q.building.label.split('→ ')[1] ?? ''} de calidad ${QUALITY_TEXT(q.quality)}.`) : null,
                q && !q.error ? h('button', { class: 'btn btn-sm', onclick: () => run('build', { plotId: p.plot.id, repair: i }) }, '🛠️ Reparar') : null);
        }));
    };

    const propertiesSection = () => {
        const props = service.myProperties();
        if (!props.length) return null;
        return h('fieldset', {}, h('legend', {}, '🏠 Tus terrenos y locales'),
            props.map((p) => {
                const built = p.prop.buildings ?? [];
                const granero = Object.entries(p.prop.granero ?? {}).filter(([, n]) => n > 0);
                return h('section', { class: 'estate-property' },
                    h('header', {}, h('h3', {}, p.plot.name),
                        h('small', { class: 'muted' }, `${p.location?.icon ?? '📍'} ${p.location?.name ?? ''}${p.prop.rental ? ` · alquiler ${formatCp(p.prop.rentCp)}/día${p.prop.rentOwed ? ` · ⚠️ debes ${formatCp(p.prop.rentOwed)}` : ''}` : ` · ${p.plot.size} · vale ${formatCp(p.value)}`}${p.here ? ' · 📍 estás aquí' : ''}`),
                        p.prop.rental ? null : [' ', dangerChip(p.danger)]),
                    p.prop.rental ? null : h('p', { class: 'small' }, built.length
                        ? built.map((b, i) => { const def = ctx().estate.buildings.get(b); const n = p.prop.niveles?.[i] ?? 1; return `${def?.icon ?? ''} ${def?.label ?? b} (${QUALITY[p.prop.qualities?.[i]]?.label ?? 'Común'}${n > 1 ? ` · nivel ${n}` : ''})`; }).join(' · ')
                        : 'Terreno sin construir.'),
                    gridBlock(p, { service, run, rerender: render, toast }),
                    ruinsBlock(p),
                    buildBlock(p),
                    upgradeBlock(p),
                    granero.length ? h('div', { class: 'talk-controls' }, h('span', { class: 'small' }, `🌾 Granero: ${granero.map(([c, n]) => `${n} × ${c}`).join(', ')}`),
                        h('button', { class: 'btn btn-sm', disabled: !p.here, onclick: () => run('collect', { plotId: p.plot.id }) }, 'Recoger'),
                        p.prop.business ? h('button', { class: 'btn btn-sm btn-ghost', disabled: !p.here, onclick: () => run('collect', { plotId: p.plot.id, toStock: true }) }, 'A la venta') : null) : null,
                    p.effects.forge && !service.forgeInstalled() ? h('div', { class: 'talk-controls' }, h('span', { class: 'small' }, '🔥 Tienes una forja construida.'),
                        h('button', { class: 'btn btn-sm', onclick: () => run('installForge', {}) }, 'Usarla como mi forja en Oficios')) : null,
                    businessBlock(p),
                    p.staff.length ? h('p', { class: 'small muted' }, `Trabajan aquí: ${p.staff.map((s) => s.name).join(', ')}`) : null,
                    p.here ? (p.prop.rental
                        ? confirmButton('Dejar el local', '¿Seguro? Pulsa otra vez', () => run('leave', { plotId: p.plot.id }))
                        : confirmButton(`Vender la propiedad (${formatCp(Math.round(p.value * 0.8))})`, '¿Seguro? Pulsa otra vez para vender', () => run('sell', { plotId: p.plot.id }))) : null);
            }));
    };

    const staffSection = () => {
        const list = service.myStaff();
        if (!list.length) return null;
        const roles = new Map(service.staffRoles().map((r) => [r.id, r]));
        const props = service.myProperties();
        const map = service.map();
        return h('fieldset', {}, h('legend', {}, '👷 Tus empleados'),
            h('ul', { class: 'talk-list' }, list.map((e) => {
                const role = roles.get(e.role);
                const assign = select('Destino', [['', 'Sin destino'], ...props.map((p) => [p.plot.id, p.plot.name])], e.assignment);
                assign.addEventListener('change', () => run('assign', { staffId: e.id, plotId: assign.value || null }, 'Destino cambiado.'));
                const wage = num({ min: '0.01', step: '0.01', value: String(e.wage / PO()), 'aria-label': 'Salario diario (po)' });
                const period = select('Pago', Object.entries(PERIODS), e.period);
                const share = num({ min: '0', max: '50', step: '1', value: String(Math.round(e.share * 100)), 'aria-label': '% de las ventas' });
                const days = num({ min: '0', step: '1', placeholder: 'Indef.', value: e.until ? String(Math.max(0, e.until - service.clock.day)) : '', 'aria-label': 'Días de contrato (vacío = indefinido)' });
                // 2.76: jornada de los que trabajan solos (constructor, granjero).
                const jornada = ROLES_CON_JORNADA.includes(e.role) ? select('Jornada', Object.entries(JORNADAS), e.jornada === 12 ? '12' : '8') : null;
                const terms = h('details', {}, h('summary', { class: 'small' }, 'Condiciones'),
                    h('div', { class: 'talk-controls' },
                        h('label', { class: 'small' }, 'Salario/día ', wage, ' po'),
                        h('label', { class: 'small' }, 'Pago ', period),
                        h('label', { class: 'small' }, 'Parte de ventas ', share, ' %'),
                        h('label', { class: 'small' }, 'Días restantes ', days),
                        jornada ? h('label', { class: 'small' }, 'Jornada ', jornada) : null,
                        h('button', { class: 'btn btn-sm', onclick: () => run('terms', { staffId: e.id, wage: poToCp(wage.value), period: period.value, share: Number(share.value) / 100, days: days.value === '' ? null : Number(days.value), ...(jornada ? { jornada: Number(jornada.value) } : {}) }, 'Condiciones actualizadas.') }, 'Guardar')),
                    jornada ? h('p', { class: 'small muted' }, e.role === 'constructor'
                        ? 'Trabaja solo cada día en la obra de su destino: cada 4 h es una jornada de obra, con los mismos límites que los jugadores (la mitad de los días entre todos y 2 por día cada uno).'
                        : 'Trabaja solo cada día en la granja de su destino: con 12 h la granja rinde más.') : null);
                let explore = null;
                if (e.role === 'explorador' && !e.task) {
                    const target = select('Destino', map.flatMap((r) => [[r.id, `${r.icon} ${r.name} (toda la región)`], ...r.locations.map((l) => [l.id, `  · ${l.name}`])]));
                    const eDays = num({ min: '1', max: '30', value: '3', 'aria-label': 'Días' });
                    const goal = h('input', { class: 'qty-input wide', maxlength: '300', placeholder: 'Objetivo: qué buscar (el DM lo verá)', 'aria-label': 'Objetivo' });
                    explore = h('details', {}, h('summary', { class: 'small' }, '🧭 Enviar a explorar'),
                        h('div', { class: 'talk-controls' }, target, eDays, ' días', goal,
                            h('button', { class: 'btn btn-sm', onclick: () => run('explore', { staffId: e.id, target: target.value, days: eDays.value, objective: goal.value }) }, 'Enviar')));
                }
                return h('li', { class: 'talk-favor estate-employee' },
                    h('div', {},
                        h('b', {}, `${role?.icon ?? '👤'} ${e.name}`),
                        h('small', { class: 'muted' }, ` · ${role?.label ?? e.role} · habilidad ${Math.round(e.skill * 100)} % · ${formatCp(e.wage)}/día (${PERIODS[e.period].toLowerCase()})${e.share ? ` · ${Math.round(e.share * 100)} % de ventas` : ''}${e.until ? ` · hasta el día ${e.until}` : ''}`),
                        h('p', { class: 'small' }, `Ánimo ${Math.round(e.satisfaction)}/100${e.owed ? ` · ⚠️ se le deben ${formatCp(e.owed)}` : ''}${e.earned ? ` · ha ganado ${formatCp(e.earned)} en comisiones` : ''}${e.sickUntil >= service.clock.day ? ' · 🤒 enfermo' : ''}${e.cansadoHasta >= service.clock.day ? ' · 😮‍💨 cansado (hoy 4 h)' : ''}${ROLES_CON_JORNADA.includes(e.role) ? ` · jornada de ${e.jornada === 12 ? 12 : 8} h` : ''}${e.task ? ` · 🧭 explorando hasta el día ${e.task.ends}` : ''}`),
                        e.log?.[0] ? h('p', { class: 'small muted' }, `Día ${e.log[0].day}: ${e.log[0].text}`) : null,
                        e.task ? null : h('div', { class: 'talk-controls' }, assign),
                        terms, explore),
                    h('div', { class: 'talk-controls' },
                        e.owed ? h('button', { class: 'btn btn-sm', onclick: () => run('payStaff', { staffId: e.id }, 'Deuda saldada.') }, `Pagar ${formatCp(e.owed)}`) : null,
                        confirmButton('Despedir', '¿Seguro?', () => run('dismiss', { staffId: e.id }, 'Despedido.'))));
            })),
            h('p', { class: 'small muted' }, 'Los salarios salen de tu bolsa de negocios; si no alcanza, quedan como deuda (se paga al sacar dinero de la bolsa o aquí, de tu bolsillo). Con el ánimo por debajo de 15, renuncian. Los granjeros trabajan tus granjas y los constructores aceleran las obras y mejoran su calidad.'));
    };

    const reportsSection = () => {
        const list = service.myReports();
        if (!list.length) return null;
        return h('fieldset', {}, h('legend', {}, '🧭 Informes de exploración'),
            h('ul', { class: 'talk-list' }, list.slice(0, 10).map((r) => h('li', { class: 'talk-favor' },
                h('div', {},
                    h('b', {}, `${r.staffName} · ${ctx().regions.get(r.target)?.name ?? ctx().location(r.target)?.name ?? r.target}`),
                    h('small', { class: 'muted' }, ` · día ${r.day}`),
                    r.status === 'pendiente'
                        ? h('p', { class: 'small muted' }, '⏳ El DM está revisando lo que encontró.')
                        : h('div', {},
                            h('p', { class: 'small' }, `${OUTCOMES[r.final.outcome] ?? ''} — ${r.final.text}`),
                            r.final.revealed ? h('p', { class: 'small' }, `📍 Nuevo lugar en tu mapa: ${ctx().location(r.final.revealed)?.name ?? r.final.revealed}`) : null,
                            r.final.rumor ? h('p', { class: 'small' }, '📔 Trajo un rumor: está en tu diario.') : null))))));
    };

    const render = () => {
        if (!service.state.characterId) return replace(body, h('p', { class: 'muted' }, 'Elige un personaje.'));
        replace(body, stageCard(), bolsaSection(root, service, { toast, onChange: render }), plotsSection(), propertiesSection(), furnitureSection(service, { toast, onChange: render }), staffSection(), jobBoardHint(service), reportsSection());
        onRender?.();
    };
    render();
    return { render };
}

/** 2.74: el Tablón de empleo se mudó al Gremio de la Tienda: aquí sólo queda el aviso. */
function jobBoardHint(service) {
    if (!service.state.characterId) return null;
    return h('p', { class: 'small muted' }, `📋 Para contratar vendedores, constructores, exploradores o granjeros, ve al Tablón de empleo: Tienda › ${service.ctx.guild ? 'el Gremio del piso › 🧑‍💼 Empleo' : '🏛️ Gremios'}.`);
}

/** Bandeja del DM: informes de exploración pendientes de confirmar. */
export function openReportsInbox(root, service, { toast }) {
    const body = h('div', { class: 'estate' });
    dialogShell(root, '📨 Informes de exploradores', body);
    const ctx = service.ctx;
    const render = () => {
        const list = service.pendingReports();
        replace(body, list.length
            ? list.map((r) => {
                const regionId = ctx.regions.get(r.target) ? r.target : ctx.location(r.target)?.regionId;
                const region = ctx.regions.get(regionId);
                const outcome = select('Resultado', Object.entries(OUTCOMES), r.outcome);
                const text = h('textarea', { class: 'qty-input wide', rows: '3', maxlength: '2000', 'aria-label': 'Lo que cuenta al volver' }, r.proposal);
                const hiddenLocs = (region?.locations ?? []).filter((l) => l.hidden);
                const reveal = select('Revelar lugar', [['', 'No revelar ningún lugar'], ...hiddenLocs.map((l) => [l.id, `${r.suggestions?.locations?.includes(l.id) ? '★ ' : ''}${l.name}`])], r.outcome === 'descubrimiento' ? r.suggestions?.locations?.[0] : '');
                const rumors = [...ctx.rumors.values()].filter((x) => x.region === regionId);
                const rumor = select('Rumor', [['', 'Sin rumor'], ...rumors.map((x) => [x.id, `${r.suggestions?.rumors?.includes(x.id) ? '★ ' : ''}${x.text.slice(0, 70)}`])], r.outcome !== 'fracaso' ? r.suggestions?.rumors?.[0] : '');
                return h('section', { class: 'estate-property' },
                    h('header', {}, h('h3', {}, `🧭 ${r.staffName} → ${region?.name ?? ''}${ctx.location(r.target) ? ` · ${ctx.location(r.target).name}` : ''}`),
                        h('small', { class: 'muted' }, `Volvió el día ${r.day} · tirada ${r.roll.d20} → ${r.roll.total} contra CD ${r.roll.dc}${r.hurt ? ' · vuelve herido' : ''}`)),
                    r.objective ? h('p', { class: 'small' }, `Objetivo: «${r.objective}»`) : null,
                    h('div', { class: 'talk-controls' }, outcome, reveal, rumor),
                    text,
                    h('p', { class: 'small muted' }, '★ = sugerencia del sistema. El jugador sólo verá el resultado cuando lo confirmes.'),
                    h('button', { class: 'btn btn-sm btn-primary', onclick: async () => {
                        const res = await service.resolveReport(r.id, { outcome: outcome.value, text: text.value, revealLocation: reveal.value || null, rumorId: rumor.value || null });
                        if (res.error) return toast(res.error, 'error');
                        toast('Informe confirmado: el jugador ya puede verlo.', 'success');
                        render();
                    } }, 'Confirmar y enviar al jugador'));
            })
            : h('p', { class: 'muted' }, 'No hay informes pendientes.'));
    };
    render();
}
