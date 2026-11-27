// Pestaña «Equipo»: armas, armadura, monedas, inventario y tesoros.

import { html, raw, richText, setHtml } from '../../ui/dom.js';
import { COINS } from '../../domain/constants.js';
import { createItem, createWeapon } from '../../domain/schema.js';
import { sectionCard, actionButton, bindAttrs, textArea, numberField, textField } from './common.js';
import { CURRENCIES, coinValues, convertCoins, currencyOf, formatBag, formatCp } from '../../domain/money.js';
import { choiceDialog, confirmDialog, openDialog, toast } from '../../ui/feedback.js';
import { getEntry } from '../../content/registry.js';
import { isHomebrewRef } from '../../content/schema.js';
import { ATTUNE_LIMIT, INVENTORY_FILTERS, CASILLAS_PERSONALES, ICONOS_INVENTARIO, consumedTraitIndex, homebrewUseMode, inventoryTotals, inventorySlots, toggleItemFlag, useItem, iconoDe, esArma, mochilaDe, bolsaDimDe } from '../../domain/inventory.js';

function weaponsTable(ctx) {
  const weapons = ctx.character.equipment.weapons;
  return sectionCard({
    title: 'Armas y ataques',
    actions: actionButton(ctx, { action: 'add-weapon', label: '＋ Añadir arma', variant: 'btn--ghost btn--sm' }),
    subtitle: ctx.sheet.inhibited ? 'Inhibición: tus ataques no causan daño (hacen 0). Puedes agarrar, empujar o derribar sin peligro.' : '',
    body: html`${weapons.length ? html`<div class="table-wrap"><table class="table table--edit">
        <thead><tr><th>Arma</th><th class="num">Bonif. ataque</th><th>Daño / tipo</th><th><span class="visually-hidden">Acciones</span></th></tr></thead>
        <tbody>${weapons.map((w, i) => html`<tr>
          <td data-label="Arma"><input class="input" type="text" maxlength="120" value="${w.name}" placeholder="Espada larga" aria-label="Nombre del arma ${i + 1}" ${bindAttrs(`equipment.weapons.${i}.name`, 'text', ctx.readOnly)}></td>
          <td data-label="Bonif." class="num"><input class="input input--num" type="text" maxlength="20" value="${w.attackBonus}" placeholder="+5" aria-label="Bonificador de ataque ${i + 1}" ${bindAttrs(`equipment.weapons.${i}.attackBonus`, 'text', ctx.readOnly)}></td>
          <td data-label="Daño"><input class="input" type="text" maxlength="120" value="${w.damage}" placeholder="1d8+3 cortante" aria-label="Daño del arma ${i + 1}" ${bindAttrs(`equipment.weapons.${i}.damage`, 'text', ctx.readOnly)}></td>
          <td class="num">${ctx.readOnly ? '' : html`<button type="button" class="icon-btn icon-btn--danger" data-action="remove-weapon" data-index="${i}" aria-label="Quitar arma ${w.name || i + 1}">×</button>`}</td>
        </tr>`)}</tbody>
      </table></div>` : html`<p class="muted">Sin armas.</p>`}
      ${textArea(ctx, { label: 'Otros ataques, conjuros de combate y notas', path: 'equipment.attacksNotes', rows: 5 })}`,
  });
}

function armorAndCoins(ctx) {
  return html`<div class="grid-2">
    ${sectionCard({
      title: 'Armadura',
      body: html`<div class="form-grid">
        ${textField(ctx, { label: 'Armadura / escudo', path: 'combat.armor', placeholder: 'Cota de mallas + escudo' })}
        ${numberField(ctx, { label: 'Clase de armadura (CA)', path: 'combat.armorClass', min: 0, max: 99 })}
      </div>`,
    })}
    ${coinsCard(ctx)}
  </div>`;
}

/** Monedas con su sistema (D&D o Lord 100) y el total; se pueden pasar al otro sistema sin perder valor. */
function coinsCard(ctx) {
  const bag = ctx.character.equipment.coins;
  const system = currencyOf(bag);
  const other = system === 'dnd' ? 'lord100' : 'dnd';
  const v = coinValues(system);
  return sectionCard({
    title: 'Monedas',
    subtitle: `${CURRENCIES[system].label} · 10 pc = 1 pp · ${v.gp / v.sp} pp = 1 po · ${v.pp / v.gp} po = 1 ppt`,
    actions: html`${ctx.canGive ? actionButton(ctx, { action: 'give-coins', label: '🤝 Dar', variant: 'btn--ghost btn--sm', title: 'Dar monedas a otro PJ de la campaña' }) : ''}${actionButton(ctx, { action: 'convert-coins', label: `Pasar a ${CURRENCIES[other].label}`, variant: 'btn--ghost btn--sm' })}`,
    body: html`<div class="coins">${COINS.map((coin) => numberField(ctx, { label: coin.label, path: `equipment.coins.${coin.key}`, min: 0, max: 99999999, hint: coin.title }))}</div>`,
  });
}

const FLAG_META = {
  equipped: { on: '⚔ Equipado', off: '⚔ Equipar', title: 'Lo llevas puesto o en la mano' },
  attuned: { on: '✨ Sintonizado', off: '✨ Sintonizar', title: `Sintonía con un objeto mágico (máximo ${ATTUNE_LIMIT})` },
  consumable: { on: '🧪 Consumible', off: '🧪 Consumible', title: 'Se gasta al usarlo' },
};

function flagButton(ctx, it, i, flag) {
  const meta = FLAG_META[flag];
  const on = Boolean(it[flag]);
  if (ctx.readOnly) return on ? html`<span class="badge badge--accent">${meta.on}</span>` : '';
  return html`<button type="button" class="chip-btn ${on ? 'is-on' : ''}" data-action="item-flag" data-flag="${flag}" data-index="${i}" aria-pressed="${on}" title="${meta.title}">${on ? meta.on : meta.off}</button>`;
}

/** Casillas: lo que cabe encima del PJ y en su mochila (guía, no bloquea nada). */
function slotsBar(s) {
  const pct = (n, max) => Math.min(100, Math.round((n / Math.max(1, max)) * 100));
  return html`<div class="inv-slots ${s.lleno ? 'is-over' : ''}" role="group" aria-label="Casillas del inventario">
    <span class="inv-slots__bag">${s.mochila ? `🎒 ${s.mochila.nombre}` : '🧍 Sin mochila'}</span>
    <span class="inv-slots__meter" title="Objetos: ${CASILLAS_PERSONALES.objetos} encima${s.mochila ? ` + ${s.mochila.objetos} en la mochila` : ''}">📦 ${s.objetos}/${s.cap.objetos} <i><b style="width:${pct(s.objetos, s.cap.objetos)}%" class="${s.objetos > s.cap.objetos ? 'is-over' : ''}"></b></i></span>
    <span class="inv-slots__meter" title="Armas: ${CASILLAS_PERSONALES.armas} encima${s.mochila ? ` + ${s.mochila.armas} en la mochila` : ''}">⚔️ ${s.armas}/${s.cap.armas} <i><b style="width:${pct(s.armas, s.cap.armas)}%" class="${s.armas > s.cap.armas ? 'is-over' : ''}"></b></i></span>
    ${s.dim ? html`<span class="inv-slots__meter" title="${s.dim.bolsas.map((b) => `${b.nombre}: ${b.casillas} casillas (${b.nota})`).join(' · ')}. Lo que guardas ahí no ocupa la mochila ni pesa.">👝 ${s.dim.usadas}/${s.dim.casillas} <i><b style="width:${pct(s.dim.usadas, s.dim.casillas)}%" class="${s.dim.lleno ? 'is-over' : ''}"></b></i></span>` : ''}
    ${s.lleno ? html`<small class="inv-slots__warn">No te cabe todo: ${s.mochila ? 'consigue una mochila más grande' : 'compra una mochila en la Tienda'} o deja algo.</small>` : !s.mochila ? html`<small class="muted">Una mochila suma casillas: pequeña +18/+2, mediana +27/+3, grande +36/+4.</small>` : ''}
  </div>`;
}

/** Una línea del inventario (vista Lista, y el detalle de la casilla elegida). */
function itemRow(ctx, it, i, slots, extra = '') {
  const dimOk = slots.dim && !bolsaDimDe(it) && !mochilaDe(it);
  return html`<li class="inv-item ${extra} ${it.equipped ? 'is-equipped' : ''} ${it.attuned ? 'is-attuned' : ''}">
        <div class="inv-item__main">
          <label class="visually-hidden" for="inv-n-${i}">Objeto ${i + 1}</label>
          <input id="inv-n-${i}" class="input inv-item__name" type="text" maxlength="120" value="${it.name}" placeholder="Cuerda de cáñamo" ${bindAttrs(`equipment.items.${i}.name`, 'text', ctx.readOnly)}>
          <label class="inv-item__qty"><span class="visually-hidden">Cantidad</span><span aria-hidden="true">×</span>
            <input class="input input--num" type="number" inputmode="numeric" min="0" max="99999" value="${it.quantity}" aria-label="Cantidad de ${it.name || `objeto ${i + 1}`}" ${bindAttrs(`equipment.items.${i}.quantity`, 'int', ctx.readOnly)} data-min="0" data-max="99999"></label>
        </div>
        <div class="inv-item__meta">
          <input class="input input--sm" type="text" maxlength="2000" value="${it.notes}" placeholder="Notas" aria-label="Notas de ${it.name || `objeto ${i + 1}`}" ${bindAttrs(`equipment.items.${i}.notes`, 'text', ctx.readOnly)}>
          <label class="inv-item__weight" title="Peso por unidad (libras)"><input class="input input--sm input--num" type="text" inputmode="decimal" maxlength="7" value="${it.weight ?? ''}" placeholder="—" aria-label="Peso por unidad de ${it.name || `objeto ${i + 1}`} (lb)" ${bindAttrs(`equipment.items.${i}.weight`, 'optnum', ctx.readOnly)} data-min="0" data-max="9999"><span>lb</span></label>
        </div>
        <div class="inv-item__actions">
          ${isHomebrewRef(it.ref) ? html`<button type="button" class="chip-btn" data-item-info="${i}" title="Ver la descripción del objeto Homebrew">📜 Ver</button>` : ''}
          ${dimOk && !ctx.readOnly ? html`<button type="button" class="chip-btn ${it.bag === 'dim' ? 'is-on' : ''}" data-action="item-bag" data-index="${i}" aria-pressed="${it.bag === 'dim'}" title="Lo guardado en una bolsa dimensional no ocupa casillas de la mochila ni pesa">${it.bag === 'dim' ? '👝 En la bolsa' : '👝 Guardar en la bolsa'}</button>` : ''}
          ${flagButton(ctx, it, i, 'equipped')}${flagButton(ctx, it, i, 'attuned')}${flagButton(ctx, it, i, 'consumable')}
          ${ctx.readOnly ? '' : html`<span class="inv-item__spacer"></span>
            ${it.candy ? html`<button type="button" class="btn btn--ghost btn--sm" data-action="candy-eat" data-index="${i}" ${it.quantity > 0 ? '' : raw('disabled')}>Comer</button>`
              : it.consumable ? html`<button type="button" class="btn btn--ghost btn--sm" data-action="use-item" data-index="${i}" ${it.quantity > 0 ? '' : raw('disabled')}>Usar</button>` : ''}
            ${ctx.canGive ? html`<button type="button" class="btn btn--ghost btn--sm" data-action="give-item" data-index="${i}" ${it.quantity > 0 && it.name.trim() ? '' : raw('disabled')}>🤝 Dar</button>` : ''}
            <button type="button" class="icon-btn icon-btn--danger" data-action="remove-item" data-index="${i}" aria-label="Quitar ${it.name || `objeto ${i + 1}`}">×</button>`}
        </div>
      </li>`;
}

const VISTA_KEY = 'agarias:inventario:vista';
/** Estilo del inventario elegido en este dispositivo: 'lista' o 'casillas'. */
function vistaInventario(ctx) {
  if (ctx.ui.invVista) return ctx.ui.invVista;
  try { return localStorage.getItem(VISTA_KEY) === 'casillas' ? 'casillas' : 'lista'; } catch { return 'lista'; }
}

/** Una casilla (vacía o con un objeto): icono, cantidad y nombre debajo. */
function casilla(ctx, it, i, { over = false, filter = 'todo' } = {}) {
  if (!it) return html`<li class="inv-cell is-empty" aria-hidden="true"></li>`;
  const sel = Number(ctx.ui.invSel) === i;
  const apagada = !INVENTORY_FILTERS[filter].test(it);
  return html`<li class="inv-cell ${sel ? 'is-sel' : ''} ${over ? 'is-over' : ''} ${apagada ? 'is-dim' : ''} ${it.equipped ? 'is-equipped' : ''} ${it.attuned ? 'is-attuned' : ''}">
    <button type="button" class="inv-cell__btn" data-action="inv-select" data-index="${i}" aria-pressed="${sel}" title="${it.name || 'Objeto sin nombre'}${it.quantity > 1 ? ` ×${it.quantity}` : ''}${over ? ' · no cabe' : ''}">
      <span class="inv-cell__icon" aria-hidden="true">${iconoDe(it)}</span>
      ${Number(it.quantity) > 1 ? html`<span class="inv-cell__qty">${it.quantity > 999 ? '999+' : it.quantity}</span>` : ''}
      ${it.equipped || it.attuned ? html`<span class="inv-cell__flag" aria-hidden="true">${it.attuned ? '✨' : '⚔'}</span>` : ''}
      <span class="inv-cell__name">${it.name || '—'}</span>
    </button>
  </li>`;
}

/** Rejilla de casillas de un grupo, con huecos vacíos hasta su capacidad. */
function rejilla(ctx, titulo, lista, cap, filter, clase = '') {
  const total = Math.max(cap, lista.length);
  return html`<section class="inv-grid ${clase}">
    <h4 class="inv-grid__title">${titulo} <small class="${lista.length > cap ? 'is-over' : 'muted'}">${lista.length}/${cap}</small></h4>
    <ul class="inv-grid__cells" role="list">${Array.from({ length: total }, (_, k) => (lista[k] ? casilla(ctx, lista[k][0], lista[k][1], { over: k >= cap, filter }) : casilla(ctx, null)))}</ul>
  </section>`;
}

/** Vista en casillas (estilo Minecraft): objetos, armas y bolsa dimensional. */
function casillas(ctx, slots, filter) {
  const items = ctx.character.equipment.items.map((it, i) => [it, i]);
  const enDim = (it) => slots.dim && it.bag === 'dim' && !bolsaDimDe(it) && !mochilaDe(it);
  const mochilas = items.filter(([it]) => mochilaDe(it));
  const armas = items.filter(([it]) => !mochilaDe(it) && !enDim(it) && esArma(it));
  const objetos = items.filter(([it]) => !mochilaDe(it) && !enDim(it) && !esArma(it));
  const dim = items.filter(([it]) => enDim(it));
  const sel = Number(ctx.ui.invSel);
  const elegido = Number.isInteger(sel) && ctx.character.equipment.items[sel] ? sel : null;
  return html`<div class="inv-grids">
    ${mochilas.length ? html`<p class="inv-grids__bags">${mochilas.map(([it, i]) => html`<button type="button" class="chip-btn ${elegido === i ? 'is-on' : ''}" data-action="inv-select" data-index="${i}">${iconoDe(it)} ${it.name}</button>`)}</p>` : ''}
    ${rejilla(ctx, `📦 ${slots.mochila ? `Encima y en la ${slots.mochila.nombre.toLowerCase()}` : 'Encima'}`, objetos, slots.cap.objetos, filter)}
    ${rejilla(ctx, '⚔️ Armas', armas, slots.cap.armas, filter, 'inv-grid--weapons')}
    ${slots.dim ? rejilla(ctx, `👝 ${slots.dim.bolsas.map((b) => b.nombre).join(' + ')}`, dim, slots.dim.casillas, filter, 'inv-grid--dim') : ''}
    ${elegido !== null ? html`<div class="inv-detail"><ul class="inv-list" role="list">${itemRow(ctx, ctx.character.equipment.items[elegido], elegido, slots, 'is-detail')}</ul>
      ${ctx.readOnly ? '' : html`<div class="inv-icons" role="group" aria-label="Icono de la casilla"><span class="muted">Icono:</span>
        <button type="button" class="chip-btn ${ctx.character.equipment.items[elegido].icon ? '' : 'is-on'}" data-action="item-icon" data-index="${elegido}" data-icon="">Auto</button>
        ${ICONOS_INVENTARIO.map((ic) => html`<button type="button" class="inv-icons__opt ${ctx.character.equipment.items[elegido].icon === ic ? 'is-on' : ''}" data-action="item-icon" data-index="${elegido}" data-icon="${ic}" aria-label="Icono ${ic}">${ic}</button>`)}</div>`}
    </div>` : html`<p class="muted inv-grids__hint"><small>Toca una casilla para ver y editar el objeto.</small></p>`}
  </div>`;
}

/** Inventario en tarjetas (cómodo en móvil): equipar, sintonizar, usar, dar y carga. */
function itemsList(ctx) {
  const items = ctx.character.equipment.items;
  const totals = inventoryTotals(ctx.character);
  const slots = inventorySlots(ctx.character);
  const filter = INVENTORY_FILTERS[ctx.ui.invFilter] ? ctx.ui.invFilter : 'todo';
  const shown = items.map((it, i) => [it, i]).filter(([it]) => INVENTORY_FILTERS[filter].test(it));
  const loadLabel = { normal: '', pesada: ' · carga pesada', excedida: ' · ⚠ sobrecargado' }[totals.load];
  const vista = vistaInventario(ctx);
  return sectionCard({
    title: 'Inventario',
    className: 'inventory',
    subtitle: [
      items.length ? `${items.length} objeto(s)` : '',
      `⚖ ${totals.weight} / ${totals.capacity} lb${loadLabel}`,
      `✨ ${totals.attuned}/${ATTUNE_LIMIT} sintonizados`,
    ].filter(Boolean).join(' · '),
    actions: html`<span class="row">${!ctx.readOnly && ctx.recordId ? html`<a class="btn btn--primary btn--sm" href="/tienda/${ctx.recordId}" data-link>🛒 Tienda</a>` : ''}${actionButton(ctx, { action: 'add-item', label: '＋ Añadir objeto', variant: 'btn--ghost btn--sm' })}<button type="button" class="icon-btn inv-gear" data-action="inv-style" title="Estilo del inventario: ${vista === 'casillas' ? 'casillas' : 'lista'}" aria-label="Cambiar el estilo del inventario">⚙️</button></span>`,
    body: html`
      ${slotsBar(slots)}
      ${items.length ? html`<div class="inv-filters" role="group" aria-label="Filtrar inventario">${Object.entries(INVENTORY_FILTERS).map(([k, f]) => html`<button type="button" class="chip-btn ${filter === k ? 'is-on' : ''}" data-action="inv-filter" data-filter="${k}" aria-pressed="${filter === k}">${f.label}</button>`)}</div>` : ''}
      ${vista === 'casillas' ? casillas(ctx, slots, filter) : shown.length ? html`<ul class="inv-list" role="list">${shown.map(([it, i]) => itemRow(ctx, it, i, slots))}</ul>`
        : html`<p class="muted">${items.length ? 'Nada con este filtro.' : 'El inventario está vacío.'}</p>`}
      ${totals.unknown ? html`<p class="field__hint">${totals.unknown} objeto(s) sin peso: escríbelo (lb por unidad) para calcular bien la carga. Lo comprado en la Tienda ya lo trae.</p>` : ''}`,
  });
}

/**
 * Descripción de un objeto Homebrew del inventario (también en sólo lectura).
 * Sale del Homebrew disponible o, si no, de la copia guardada en la ficha.
 */
/** Definición Homebrew de un objeto del inventario (la disponible o la copia de la ficha). */
function itemDefinition(character, it) {
  if (!it?.ref || !isHomebrewRef(it.ref)) return null;
  return getEntry(it.ref)?.item ?? character.content?.[it.ref]?.data ?? null;
}

export function showItemInfo(character, index) {
  const it = character.equipment.items[index];
  if (!it?.ref) return undefined;
  const entry = getEntry(it.ref);
  const data = entry?.item ?? character.content?.[it.ref]?.data ?? null;
  const meta = data ? [data.kind, data.rarity, data.attunement ? 'Requiere sintonía' : '', data.weight ? `Peso: ${data.weight}` : '', data.cost ? `Precio: ${data.cost}` : '',
    data.consumable === 'permanente' ? 'Al usarlo, sus efectos quedan para siempre' : data.consumable === 'si' ? 'Se gasta al usarlo' : ''].filter(Boolean) : [];
  return openDialog({
    title: `🗝️ ${data?.name ?? it.name}`,
    size: 'sm',
    render(el) {
      setHtml(el, data ? html`<div class="stack">
          ${meta.length ? html`<p class="muted">${meta.join(' · ')}</p>` : ''}
          ${data.description ? html`<div class="rich">${richText(data.description)}</div>` : html`<p class="muted">Sin descripción.</p>`}
          ${data.source ? html`<p class="field__hint">Fuente: ${data.source}</p>` : ''}
          ${!entry || entry.origin === 'snapshot' ? html`<p class="field__hint">Copia guardada en la ficha (el original no está en este dispositivo).</p>` : ''}
        </div>` : html`<p class="muted">No se encontró la descripción de este objeto.</p>`);
    },
  });
}

export function renderEquipment(ctx) {
  return html`<div class="stack">
    ${weaponsTable(ctx)}
    ${armorAndCoins(ctx)}
    ${itemsList(ctx)}
    ${sectionCard({ title: 'Tesoros', body: textArea(ctx, { label: 'Tesoros', path: 'equipment.treasure', rows: 6, hideLabel: true, placeholder: 'Gemas, objetos mágicos, recompensas…' }) })}
  </div>`;
}

export const equipmentActions = {
  'add-weapon': (ed) => ed.update((c) => { c.equipment.weapons.push(createWeapon()); }, { structural: true, focusLast: '[data-bind$=".name"][data-bind^="equipment.weapons"]' }),
  'remove-weapon': (ed, el) => ed.update((c) => { c.equipment.weapons.splice(Number(el.dataset.index), 1); }, { structural: true }),
  'add-item': (ed) => {
    ed.ui.invSel = ed.character.equipment.items.length; // en casillas, se abre el nuevo
    return ed.update((c) => { c.equipment.items.push(createItem()); }, { structural: true, focusLast: '[data-bind$=".name"][data-bind^="equipment.items"]' });
  },
  'inv-style': async (ed) => {
    const actual = vistaInventario(ed);
    const pick = await choiceDialog({
      title: '⚙️ Estilo del inventario',
      message: 'Elige cómo ver tu inventario en este dispositivo.',
      choices: [
        { value: 'lista', label: `${actual === 'lista' ? '✓ ' : ''}📋 Lista (tarjetas para editar)`, variant: actual === 'lista' ? 'btn--primary' : 'btn--ghost' },
        { value: 'casillas', label: `${actual === 'casillas' ? '✓ ' : ''}🔲 Casillas (como Minecraft)`, variant: actual === 'casillas' ? 'btn--primary' : 'btn--ghost' },
        { value: null, label: 'Cancelar' },
      ],
    });
    if (!pick) return;
    ed.ui.invVista = pick;
    try { localStorage.setItem(VISTA_KEY, pick); } catch { /* sin almacenamiento: sólo esta sesión */ }
    ed.rerender({ keepScroll: true });
  },
  'inv-select': (ed, el) => {
    const i = Number(el.dataset.index);
    ed.ui.invSel = Number(ed.ui.invSel) === i ? null : i;
    ed.rerender({ keepScroll: true });
  },
  'item-bag': (ed, el) => ed.update((c) => {
    const it = c.equipment.items[Number(el.dataset.index)];
    if (!it) return;
    if (it.bag === 'dim') delete it.bag; else it.bag = 'dim';
  }, { structural: true }),
  'item-icon': (ed, el) => ed.update((c) => {
    const it = c.equipment.items[Number(el.dataset.index)];
    if (!it) return;
    if (el.dataset.icon) it.icon = el.dataset.icon; else delete it.icon;
  }, { structural: true }),
  'remove-item': (ed, el) => {
    ed.ui.invSel = null;
    return ed.update((c) => { c.equipment.items.splice(Number(el.dataset.index), 1); }, { structural: true });
  },
  'item-flag': (ed, el) => {
    const res = toggleItemFlag(ed.character, Number(el.dataset.index), el.dataset.flag);
    if (res.error) return toast(res.error, { type: 'warning' });
    return ed.replace(res.character);
  },
  'use-item': async (ed, el) => {
    const index = Number(el.dataset.index);
    const it = ed.character.equipment.items[index];
    const definition = itemDefinition(ed.character, it);
    let permanent = null;
    const mode = homebrewUseMode(definition);
    // Si ya consumió uno igual y lo pasó a Rasgos, éste se suma sin preguntar.
    if (mode === 'permanente' || (mode === 'preguntar' && consumedTraitIndex(ed.character, it) >= 0)) permanent = definition;
    else if (mode === 'preguntar') {
      const pick = await choiceDialog({
        title: `Usar ${it.name}`,
        message: 'Este objeto tiene efectos. ¿Quedan para siempre? Si es así, pasan a tus Rasgos (los puedes editar o desactivar allí).',
        choices: [
          { value: 'rasgo', label: '✨ Sí, añadir a Rasgos', variant: 'btn--primary' },
          { value: 'gastar', label: 'No, sólo gastarlo' },
          { value: null, label: 'Cancelar' },
        ],
      });
      if (!pick) return undefined;
      if (pick === 'rasgo') permanent = definition;
    }
    const res = useItem(ed.character, index, { permanent });
    if (res.error) return toast(res.error, { type: 'warning' });
    ed.events.push(res.event);
    const left = res.left ? `Te quedan ${res.left}.` : 'Era el último.';
    const msg = res.stacked ? `«${res.trait.name}» en tus Rasgos: ×${res.trait.consumed}, con los bonos sumados. ${left}`
      : res.trait ? `«${res.trait.name}» está ahora en tus Rasgos. ${left}` : `${res.event.text} ${left}`;
    return ed.replace(res.character, { message: msg });
  },
  'inv-filter': (ed, el) => { ed.ui.invFilter = el.dataset.filter; ed.rerender({ keepScroll: true }); },
  'give-item': (ed, el) => ed.inventory?.giveItem(Number(el.dataset.index)),
  'give-coins': (ed) => ed.inventory?.giveCoins(),
  // Cambia el sistema de las monedas mostrando antes cómo quedan (mismo valor total).
  'convert-coins': async (ed) => {
    const bag = ed.character.equipment.coins;
    const to = currencyOf(bag) === 'dnd' ? 'lord100' : 'dnd';
    const res = convertCoins(bag, to);
    const ok = await confirmDialog({
      title: `Pasar a ${CURRENCIES[to].label}`,
      message: `Tus monedas quedarían así: ${formatBag(bag)} → ${formatBag(res.coins)}. El valor total es el mismo (${formatCp(res.total, { system: to })}). Normalmente lo hace la Tienda al entrar en una campaña con otro sistema.`,
      confirmLabel: 'Convertir',
    });
    if (ok) ed.update((c) => { c.equipment.coins = convertCoins(c.equipment.coins, to).coins; }, { structural: true });
  },
};
