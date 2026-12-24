// Pestaña «Equipo»: armas, armadura, monedas, inventario y tesoros.

import { usosDe, intransferible, esEnergizador } from '../../domain/oficios/ciclotecnia/usos.js';
import { html, raw, richText, setHtml } from '../../ui/dom.js';
import { COINS } from '../../domain/constants.js';
import { createItem, createWeapon } from '../../domain/schema.js';
import { sectionCard, actionButton, bindAttrs, textArea, numberField, textField } from './common.js';
import { CURRENCIES, coinValues, convertCoins, currencyOf, formatBag, formatCp } from '../../domain/money.js';
import { choiceDialog, confirmDialog, openDialog, toast } from '../../ui/feedback.js';
import { getEntry } from '../../content/registry.js';
import { isHomebrewRef } from '../../content/schema.js';
import { ATTUNE_LIMIT, INVENTORY_FILTERS, CASILLAS_PERSONALES, CATEGORIAS_INV, ICONOS_INVENTARIO, categoriaDe, filtroInventario, consumedTraitIndex, homebrewUseMode, inventoryTotals, inventorySlots, toggleItemFlag, useItem, iconoDe, esArma, mochilaDe, bolsaDimDe } from '../../domain/inventory.js';
import { esCelda, cargaDe, alcanzaPara, cargasPorDisparo, cargasTotales, opcionesRecarga, recargarCelda } from '../../domain/celdas.js';
import { TIPOS_ARMA, TIPOS_DANO, CARAS, FRECUENCIAS, RECARGAS, CON_DISPARO, FORMAS_AREA, SALVA_AREA, danoDetalle, detalleDesdeTexto, faltaEnArma } from '../../domain/arma-detalle.js';
import { ataqueArma } from '../../domain/homebrew-armas.js';
import { MUNICIONES, TIPOS_SUGERIDOS, armaDelCatalogo, ataqueSugerido, catalogoArmas, disparar, disponiblesPara, municionDe, recargaDe, recargar, tieneRafaga, cdRafaga, balasRafaga, recargarCon, etiquetaMunicion } from '../../domain/armas.js';

/** 2.47: el cubo de la ráfaga (la ametralladora rotativa rocía uno de 20 pies). */
const ladoRafaga = (w) => (balasRafaga(w) >= 30 ? '20 pies (4 casillas)' : '10 pies (2 casillas)');
function rafagaBtn(w, i, total, cargados) {
  const n = balasRafaga(w);
  return html`<button type="button" class="chip-btn" data-action="weapon-fire" data-n="${n}" data-index="${i}" ${total >= n && (cargados ?? n) >= n ? '' : raw('disabled')} title="Fuego en ráfaga: ${n} disparos sobre un cubo de ${ladoRafaga(w)}; salvación de Destreza CD ${cdRafaga(w)} o daño normal del arma">💥 Ráfaga (${n})</button>`;
}

/** Munición del arma: cuánta llevas, disparar, recargar y ráfaga. */
function weaponAmmo(ctx, w, i) {
  const tipo = municionDe(w);
  if (!tipo) return '';
  const total = disponiblesPara(ctx.character, w);
  const rec = recargaDe(w);
  const cargados = rec ? (Number.isInteger(w.loaded) ? w.loaded : rec) : null;
  const ro = ctx.readOnly;
  return html`<div class="weapon-ammo ${total ? '' : 'is-empty'}">
    <span title="${tipo === 'celdas' ? `Disparos que te quedan: gasta ${cargasPorDisparo(w)} carga${cargasPorDisparo(w) === 1 ? '' : 's'} por disparo (tienes ${cargasTotales(ctx.character)} en tus celdas)` : 'Munición en tu inventario'}">${tipo === 'celdas' ? '🔋' : '➶'} ${etiquetaMunicion(w)}: <b>${total}</b>${tipo === 'celdas' ? ' disparos' : ''}</span>
    ${rec ? html`<span class="weapon-ammo__mag" title="Disparos cargados (Recarga ${rec})">🔄 ${cargados}/${rec}</span>` : ''}
    ${ro ? '' : html`<button type="button" class="chip-btn" data-action="weapon-fire" data-index="${i}" ${total && (cargados ?? 1) > 0 ? '' : raw('disabled')} title="Gasta 1 de munición">🎯 Disparar</button>
      ${tieneRafaga(w) ? rafagaBtn(w, i, total, cargados) : ''}
      ${rec ? html`<button type="button" class="chip-btn" data-action="weapon-reload" data-index="${i}" ${cargados < rec && total > cargados ? '' : raw('disabled')} title="${recargarCon(w) === 'accion' ? 'Recargar: te lleva tu acción' : 'Recargar: una acción o una acción adicional'}">🔄 Recargar</button>` : ''}`}
    ${total ? '' : html`<small class="muted">${tipo === 'agarias' ? 'Sin munición que dispare esta arma: fabrícala en el Taller o pídesela al DM.' : `Sin munición: cómprala en la Tienda${MUNICIONES[tipo].tienda ? '' : ' o pídesela al DM'}.`}</small>`}
  </div>`;
}

const opts = (entries, current) => entries.map(([v, l]) => html`<option value="${v}" ${String(current) === String(v) ? raw('selected') : ''}>${l}</option>`);

/** Un daño extra del detalle (dados, bono, tipo, condición y frecuencia). */
function extraRow(ctx, base, x, i, j) {
  const p = `${base}.extras.${j}`;
  const ro = ctx.readOnly;
  return html`<div class="weapon-extra" role="group" aria-label="Daño extra ${j + 1}">
    <span class="weapon-dice"><input class="input input--num input--xs" type="number" min="0" max="40" value="${x.n}" aria-label="Dados del extra ${j + 1}" ${bindAttrs(`${p}.n`, 'int', ro)} data-min="0" data-max="40">
      <span aria-hidden="true">d</span><select class="select select--sm" aria-label="Caras" ${bindAttrs(`${p}.cara`, 'int', ro)}>${opts(CARAS.map((c) => [c, c]), x.cara)}</select>
      <span aria-hidden="true">+</span><input class="input input--num input--xs" type="number" min="-20" max="50" value="${x.bono}" aria-label="Bono del extra ${j + 1}" ${bindAttrs(`${p}.bono`, 'int', ro)} data-min="-20" data-max="50"></span>
    <select class="select select--sm" aria-label="Tipo de daño del extra" ${bindAttrs(`${p}.tipoDano`, 'text', ro)}>${opts([['', 'Tipo…'], ...TIPOS_DANO.map((t) => [t, t])], x.tipoDano)}</select>
    <select class="select select--sm" aria-label="Frecuencia" ${bindAttrs(`${p}.frecuencia`, 'text', ro)}>${opts(Object.entries(FRECUENCIAS).map(([k, f]) => [k, f.label]), x.frecuencia)}</select>
    <input class="input input--sm weapon-extra__cond" type="text" maxlength="160" value="${x.condicion}" placeholder="Condición (contra no muertos, con ventaja…)" aria-label="Condición del extra ${j + 1}" ${bindAttrs(`${p}.condicion`, 'text', ro)}>
    ${ro ? '' : html`<button type="button" class="icon-btn icon-btn--danger" data-action="weapon-extra-remove" data-index="${i}" data-extra="${j}" aria-label="Quitar daño extra ${j + 1}">×</button>`}
  </div>`;
}

/** Detalle estructurado (AgSt 2.69): lo lee el analizador del grupo. Opcional. */
function weaponDetail(ctx, w, i) {
  const d = w.detalle;
  const ro = ctx.readOnly;
  const falta = faltaEnArma(w);
  if (!d) {
    return html`<div class="weapon-detail weapon-detail--empty">
      ${falta.length ? html`<span class="badge badge--warning" title="Sin esto, el análisis del grupo tiene que suponer">Información incompleta: falta ${falta.join(' y ')}</span>` : ''}
      <button type="button" class="link-btn" data-action="weapon-detail" data-index="${i}">＋ Detallar (tipo, dados, daños extra${/pistola|rifle|mosquete/i.test(w.name) ? ', cargador' : ''})</button>
    </div>`;
  }
  const base = `equipment.weapons.${i}.detalle`;
  const dd = danoDetalle(w);
  return html`<details class="weapon-detail" data-key="arma-detalle-${i}">
    <summary><span class="weapon-detail__sum">📐 ${TIPOS_ARMA[d.tipo].label} · ${dd.texto}${d.extras.length ? ` · ${d.extras.length} extra${d.extras.length === 1 ? '' : 's'}` : ''}</span>
      <span class="muted small">≈${Math.round(dd.porImpacto * 10) / 10} por impacto${dd.potencial ? ` (+${Math.round(dd.potencial * 10) / 10} si se cumple lo extra)` : ''}</span></summary>
    <div class="weapon-detail__body">
      <div class="weapon-detail__grid">
        <label class="field"><span class="field__label">Tipo</span><select class="select select--sm" ${bindAttrs(`${base}.tipo`, 'text', ro)}>${opts(Object.entries(TIPOS_ARMA).map(([k, t]) => [k, t.label]), d.tipo)}</select></label>
        <div class="field"><span class="field__label">Daño base</span><span class="weapon-dice">
          <input class="input input--num input--xs" type="number" min="0" max="40" value="${d.dados.n}" aria-label="Número de dados" ${bindAttrs(`${base}.dados.n`, 'int', ro)} data-min="0" data-max="40">
          <span aria-hidden="true">d</span><select class="select select--sm" aria-label="Caras del dado" ${bindAttrs(`${base}.dados.cara`, 'int', ro)}>${opts(CARAS.map((c) => [c, c]), d.dados.cara)}</select>
          <span aria-hidden="true">+</span><input class="input input--num input--xs" type="number" min="-20" max="50" value="${d.bonoDano}" aria-label="Bono al daño" ${bindAttrs(`${base}.bonoDano`, 'int', ro)} data-min="-20" data-max="50"></span></div>
        <label class="field"><span class="field__label">Tipo de daño</span><select class="select select--sm" ${bindAttrs(`${base}.tipoDano`, 'text', ro)}>${opts([['', '—'], ...TIPOS_DANO.map((t) => [t, t])], d.tipoDano)}</select></label>
        <label class="field weapon-detail__wide"><span class="field__label">Requisitos</span><input class="input input--sm" type="text" maxlength="160" value="${d.requisitos}" placeholder="Fuerza 13, competencia con armas marciales…" ${bindAttrs(`${base}.requisitos`, 'text', ro)}></label>
      </div>
      ${CON_DISPARO.includes(d.tipo) ? html`<fieldset class="weapon-detail__fire"><legend>${{ fuego: '🔫 Arma de fuego', energia: '⚡ Arma de energía', explosivo: '💣 Explosiva' }[d.tipo]}</legend><div class="weapon-detail__grid">
        <label class="field"><span class="field__label">Alcance normal (pies)</span><input class="input input--num" type="number" min="0" max="9999" value="${d.fuego?.alcance ?? ''}" ${bindAttrs(`${base}.fuego.alcance`, 'optint', ro)} data-min="0" data-max="9999"></label>
        <label class="field"><span class="field__label">Alcance máximo (pies)</span><input class="input input--num" type="number" min="0" max="9999" value="${d.fuego?.alcanceMax ?? ''}" ${bindAttrs(`${base}.fuego.alcanceMax`, 'optint', ro)} data-min="0" data-max="9999"></label>
        <label class="field"><span class="field__label">Cargador (disparos)</span><input class="input input--num" type="number" min="0" max="999" value="${d.fuego?.cargador ?? ''}" ${bindAttrs(`${base}.fuego.cargador`, 'optint', ro)} data-min="0" data-max="999"></label>
        <label class="field"><span class="field__label">Munición</span><input class="input input--sm" type="text" maxlength="80" value="${d.fuego?.municion ?? ''}" placeholder="Balas de plomo" ${bindAttrs(`${base}.fuego.municion`, 'text', ro)}></label>
        <label class="field"><span class="field__label">Recarga</span><select class="select select--sm" ${bindAttrs(`${base}.fuego.recarga`, 'text', ro)}>${opts(Object.entries(RECARGAS), d.fuego?.recarga ?? 'accion')}</select></label>
      </div></fieldset>` : ''}
      ${d.area || d.tipo === 'explosivo' ? html`<fieldset class="weapon-detail__fire"><legend>💥 Área <small class="muted">(sin tirada de ataque: salvación)</small></legend><div class="weapon-detail__grid">
        <label class="field"><span class="field__label">Forma</span><select class="select select--sm" ${bindAttrs(`${base}.area.forma`, 'text', ro)}>${opts([['', '— Sin área —'], ...Object.entries(FORMAS_AREA)], d.area?.forma ?? '')}</select></label>
        <label class="field"><span class="field__label">Tamaño (pies)</span><input class="input input--num" type="number" min="5" max="500" value="${d.area?.tamano ?? ''}" ${bindAttrs(`${base}.area.tamano`, 'optint', ro)} data-min="5" data-max="500"></label>
        <label class="field"><span class="field__label">Salvación</span><select class="select select--sm" ${bindAttrs(`${base}.area.salvacion`, 'text', ro)}>${opts(Object.entries(SALVA_AREA), d.area?.salvacion ?? 'des')}</select></label>
        <label class="field"><span class="field__label">CD</span><input class="input input--num" type="number" min="5" max="30" value="${d.area?.cd ?? ''}" ${bindAttrs(`${base}.area.cd`, 'optint', ro)} data-min="5" data-max="30"></label>
      </div></fieldset>` : ''}
      <div class="weapon-detail__extras">
        <p class="field__label">Daños extra <small class="muted">(sólo «En cada impacto» cuenta siempre; el resto, como potencial)</small></p>
        ${d.extras.map((x, j) => extraRow(ctx, base, x, i, j))}
        ${ro || d.extras.length >= 6 ? '' : html`<button type="button" class="btn btn--ghost btn--sm" data-action="weapon-extra-add" data-index="${i}">＋ Daño extra</button>`}
      </div>
      ${ro ? '' : html`<p class="small muted">Los campos de arriba (bonificador, «1d8+3 cortante») siguen valiendo para la tirada; el análisis usa este detalle y no los suma dos veces. <button type="button" class="link-btn" data-action="weapon-detail-remove" data-index="${i}">Quitar detalle</button></p>`}
    </div>
  </details>`;
}

function weaponsTable(ctx) {
  const weapons = ctx.character.equipment.weapons;
  return sectionCard({
    title: 'Armas y ataques',
    actions: actionButton(ctx, { action: 'add-weapon', label: '＋ Añadir arma', variant: 'btn--ghost btn--sm' }),
    subtitle: ctx.sheet.inhibited ? 'Inhibición: tus ataques no causan daño (hacen 0). Puedes agarrar, empujar o derribar sin peligro.' : '',
    body: html`${weapons.length ? html`<div class="table-wrap"><table class="table table--edit weapons-table">
        <thead><tr><th>Arma</th><th class="num">Bonif. ataque</th><th>Daño / tipo</th><th><span class="visually-hidden">Acciones</span></th></tr></thead>
        <tbody>${weapons.map((w, i) => html`<tr>
          <td data-label="Arma"><input class="input" type="text" maxlength="120" value="${w.name}" placeholder="Espada larga" aria-label="Nombre del arma ${i + 1}" ${bindAttrs(`equipment.weapons.${i}.name`, 'text', ctx.readOnly)}>
            ${w.props || !ctx.readOnly ? html`<input class="input input--sm weapon-props" type="text" maxlength="200" value="${w.props ?? ''}" placeholder="Propiedades (sutil, munición 80/320…)" aria-label="Propiedades del arma ${i + 1}" ${bindAttrs(`equipment.weapons.${i}.props`, 'text', ctx.readOnly)}>` : ''}
            ${weaponAmmo(ctx, w, i)}</td>
          <td data-label="Bonif." class="num"><input class="input input--num" type="text" maxlength="20" value="${w.attackBonus}" placeholder="+5" aria-label="Bonificador de ataque ${i + 1}" ${bindAttrs(`equipment.weapons.${i}.attackBonus`, 'text', ctx.readOnly)}></td>
          <td data-label="Daño"><input class="input" type="text" maxlength="120" value="${w.damage}" placeholder="1d8+3 cortante" aria-label="Daño del arma ${i + 1}" ${bindAttrs(`equipment.weapons.${i}.damage`, 'text', ctx.readOnly)}></td>
          <td class="num weapon-actions">${ctx.readOnly ? '' : html`<button type="button" class="icon-btn" data-action="weapon-to-bag" data-index="${i}" title="Guardar en la mochila (pasa al inventario)" aria-label="Guardar ${w.name || `arma ${i + 1}`} en la mochila">🎒</button><button type="button" class="icon-btn icon-btn--danger" data-action="remove-weapon" data-index="${i}" aria-label="Quitar arma ${w.name || i + 1}">×</button>`}</td>
        </tr>
        ${w.detalle || !ctx.readOnly ? html`<tr class="weapon-detail-row"><td colspan="4">${weaponDetail(ctx, w, i)}</td></tr>` : ''}`)}</tbody>
      </table></div>` : html`<p class="muted">Sin armas. Añade una o sácala de tu inventario (botón «⚔️ A Armas y ataques»).</p>`}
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
    ${s.infinito ? html`<small class="muted">♾️ Personaje DM: el inventario no se llena (siempre queda una casilla libre).</small>` : s.lleno ? html`<small class="inv-slots__warn">No te cabe todo: ${s.mochila ? 'consigue una mochila más grande' : 'compra una mochila en la Tienda'} o deja algo.</small>` : !s.mochila ? html`<small class="muted">Una mochila suma casillas: pequeña +18/+2, mediana +27/+3, grande +36/+4.</small>` : ''}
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
          <label class="inv-item__cat" title="Categoría (la usan los filtros y los comerciantes)"><span class="visually-hidden">Categoría de ${it.name || `objeto ${i + 1}`}</span>
            <select class="select select--sm" ${bindAttrs(`equipment.items.${i}.cat`, 'text', ctx.readOnly)}>
              <option value="" ${it.cat ? '' : 'selected'}>${CATEGORIAS_INV[categoriaDe({ ...it, cat: undefined })].icono} Auto (${CATEGORIAS_INV[categoriaDe({ ...it, cat: undefined })].label.toLowerCase()})</option>
              ${Object.entries(CATEGORIAS_INV).map(([k, c]) => html`<option value="${k}" ${it.cat === k ? 'selected' : ''}>${c.icono} ${c.label}</option>`)}
            </select></label>
          <input class="input input--sm inv-item__tipo" type="text" maxlength="60" value="${it.tipo ?? ''}" placeholder="Tipo" list="inv-tipos" title="Qué es, aunque se llame distinto: «Mack bullet» de tipo «Balas de plomo». Las armas encuentran su munición por el tipo." aria-label="Tipo de ${it.name || `objeto ${i + 1}`}" ${bindAttrs(`equipment.items.${i}.tipo`, 'text', ctx.readOnly)}>
          <input class="input input--sm" type="text" maxlength="2000" value="${it.notes}" placeholder="Notas" aria-label="Notas de ${it.name || `objeto ${i + 1}`}" ${bindAttrs(`equipment.items.${i}.notes`, 'text', ctx.readOnly)}>
          <label class="inv-item__weight" title="Peso por unidad (libras)"><input class="input input--sm input--num" type="text" inputmode="decimal" maxlength="7" value="${it.weight ?? ''}" placeholder="—" aria-label="Peso por unidad de ${it.name || `objeto ${i + 1}`} (lb)" ${bindAttrs(`equipment.items.${i}.weight`, 'optnum', ctx.readOnly)} data-min="0" data-max="9999"><span>lb</span></label>
        </div>
        <div class="inv-item__actions">
          ${isHomebrewRef(it.ref) ? html`<button type="button" class="chip-btn" data-item-info="${i}" title="Ver la descripción del objeto Homebrew">📜 Ver</button>` : ''}
          ${it.grimorio ? html`<button type="button" class="chip-btn" data-action="grimorio-open" data-index="${i}" title="Leer las páginas de este grimorio de Ciclotecnia">📖 Abrir ${it.name}</button>` : ''}
          ${it.circulo && ctx.recordId && !ctx.readOnly ? html`<a class="chip-btn" href="/oficios/ciclotecnia?pj=${ctx.recordId}&cc=circulos" data-link title="Usar este círculo de Ciclotecnia (${it.circulo.porDia ? `${it.circulo.porDia} usos por día` : usosDe(it.circulo).texto})">⭕ Usar</a>` : ''}
          ${esCelda(it) ? (() => { const k = cargaDe(it); return html`<button type="button" class="chip-btn" data-action="celda-ver" data-index="${i}" title="Cargas de la celda: para cuánto alcanza y recargarla">🔋 ${k.cargas}/${k.max} (${k.pct} %)</button>`; })() : ''}
          ${esEnergizador(it) && ctx.recordId && !ctx.readOnly ? html`<a class="chip-btn" href="/oficios/ciclotecnia?pj=${ctx.recordId}&cc=circulos" data-link title="Recargar este cristal energizador">⚡ Recargar</a>` : ''}
          ${dimOk && !ctx.readOnly ? html`<button type="button" class="chip-btn ${it.bag === 'dim' ? 'is-on' : ''}" data-action="item-bag" data-index="${i}" aria-pressed="${it.bag === 'dim'}" title="Lo guardado en una bolsa dimensional no ocupa casillas de la mochila ni pesa">${it.bag === 'dim' ? '👝 En la bolsa' : '👝 Guardar en la bolsa'}</button>` : ''}
          ${esArma(it) && !ctx.readOnly ? html`<button type="button" class="chip-btn" data-action="item-to-weapons" data-index="${i}" ${it.quantity > 0 ? '' : raw('disabled')} title="Sacar de la mochila: pasa a «Armas y ataques»">⚔️ A Armas y ataques</button>` : ''}
          ${flagButton(ctx, it, i, 'equipped')}${flagButton(ctx, it, i, 'attuned')}${flagButton(ctx, it, i, 'consumable')}
          ${ctx.readOnly ? '' : html`<span class="inv-item__spacer"></span>
            ${it.candy ? html`<button type="button" class="btn btn--ghost btn--sm" data-action="candy-eat" data-index="${i}" ${it.quantity > 0 ? '' : raw('disabled')}>Comer</button>`
              : it.consumable ? html`<button type="button" class="btn btn--ghost btn--sm" data-action="use-item" data-index="${i}" ${it.quantity > 0 ? '' : raw('disabled')}>Usar${it.dosis ? html` <small class="muted">(${it.dosis} ${it.dosis === 1 ? 'uso' : 'usos'})</small>` : ''}</button>` : ''}
            ${ctx.canGive && !intransferible(it) ? html`<button type="button" class="btn btn--ghost btn--sm" data-action="give-item" data-index="${i}" ${it.quantity > 0 && it.name.trim() ? '' : raw('disabled')}>🤝 Dar</button>` : ''}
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
  const apagada = !filtroInventario(filter).test(it);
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
  const filter = ctx.ui.invFilter && filtroInventario(ctx.ui.invFilter) !== INVENTORY_FILTERS.todo ? ctx.ui.invFilter : 'todo';
  const shown = items.map((it, i) => [it, i]).filter(([it]) => filtroInventario(filter).test(it));
  // Filtros por categoría: sólo las que hay en el inventario.
  const cats = [...new Set(items.map(categoriaDe))].filter((k) => CATEGORIAS_INV[k] && k !== 'consumible').sort((a, b) => Object.keys(CATEGORIAS_INV).indexOf(a) - Object.keys(CATEGORIAS_INV).indexOf(b));
  const filtros = [...Object.entries(INVENTORY_FILTERS), ...(cats.length > 1 || (cats.length === 1 && items.some((it) => categoriaDe(it) === 'consumible')) ? cats.map((k) => [`cat:${k}`, filtroInventario(`cat:${k}`)]) : [])];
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
      ${items.length ? html`<div class="inv-filters" role="group" aria-label="Filtrar inventario">${filtros.map(([k, f]) => html`<button type="button" class="chip-btn ${filter === k ? 'is-on' : ''}" data-action="inv-filter" data-filter="${k}" aria-pressed="${filter === k}">${f.label}</button>`)}</div>` : ''}
      <datalist id="inv-tipos">${TIPOS_SUGERIDOS.map((t) => html`<option value="${t}"></option>`)}</datalist>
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
    data.consumable === 'permanente' ? 'Al usarlo, sus efectos quedan para siempre' : data.consumable === 'temporal' ? `Al usarlo, sus efectos duran ${data.duration || 'un tiempo'}` : data.consumable === 'si' ? 'Se gasta al usarlo' : '',
    data.doses > 1 ? `${data.doses} usos por unidad${it.dosis ? ` (a ésta le quedan ${it.dosis})` : ''}` : '', data.heal ? `Cura ${data.heal} PG` : '', data.tempHp ? `Da ${data.tempHp} PG temporales` : ''].filter(Boolean) : [];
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

/** Elegir un arma del catálogo (Tienda y armas de fuego) o escribirla a mano. → id, '' (a mano) o null. */
function weaponPicker(sheet) {
  const grupos = catalogoArmas();
  return openDialog({
    title: '＋ Añadir arma',
    size: 'sm',
    render(el, close) {
      setHtml(el, html`<form class="stack" data-f>
        <label class="field"><span class="field__label">Arma</span>
          <select class="select" name="arma">
            <option value="">✍️ Escribirla a mano</option>
            ${grupos.map((g) => html`<optgroup label="${g.grupo}">${g.armas.map((a) => html`<option value="${a.id}">${a.nombre} · ${a.dano}</option>`)}</optgroup>`)}
          </select></label>
        <p class="field__hint" data-info>Se rellena el daño, las propiedades y un bonificador de ataque sugerido (lo puedes cambiar).</p>
        <div class="dialog__footer"><button type="button" class="btn btn--ghost" data-dialog-close>Cancelar</button><button class="btn btn--primary">Añadir</button></div>
      </form>`);
      const form = el.querySelector('[data-f]');
      const sel = form.querySelector('[name="arma"]');
      const info = form.querySelector('[data-info]');
      sel.addEventListener('change', () => {
        const a = armaDelCatalogo(sel.value);
        info.textContent = a ? `${a.dano}${a.props ? ` · ${a.props}` : ''} · ataque ${ataqueSugerido(sheet, a).texto}${a.tipo === 'fuego' ? ' · la competencia con armas de fuego la decide tu DM' : ''}` : 'Se añade una fila vacía para escribirla.';
      });
      sel.focus();
      form.addEventListener('submit', (e) => { e.preventDefault(); close(sel.value); });
    },
  }).then((v) => (v === undefined ? null : v));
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
  'grimorio-open': async (ed, el) => {
    const { abrirGrimorio } = await import('../oficios/ciclotecnia/abrir.js');
    return abrirGrimorio(ed.character.equipment.items[Number(el.dataset.index)]);
  },
  'add-weapon': async (ed) => {
    const pick = await weaponPicker(ed.sheet);
    if (pick === null) return undefined;
    if (pick === '') return ed.update((c) => { c.equipment.weapons.push(createWeapon()); }, { structural: true, focusLast: '[data-bind$=".name"][data-bind^="equipment.weapons"]' });
    const a = armaDelCatalogo(pick);
    if (!a) return undefined;
    const atk = ataqueSugerido(ed.sheet, a);
    return ed.update((c) => {
      c.equipment.weapons.push(createWeapon({ name: a.nombre, attackBonus: atk.texto, damage: a.dano, ...(a.props ? { props: a.props } : {}), ref: a.id, ...(a.peso ? { weight: a.peso } : {}) }));
    }, { structural: true, message: `${a.nombre} añadida (${atk.texto} al ataque${atk.competente ? ', con competencia' : ', sin competencia: si la tienes, súmala'}).` });
  },
  // Guardar un arma en la mochila: pasa al inventario con sus datos de ataque (y vuelve igual).
  'weapon-to-bag': (ed, el) => ed.update((c) => {
    const i = Number(el.dataset.index);
    const w = c.equipment.weapons[i];
    if (!w) return;
    c.equipment.weapons.splice(i, 1);
    c.equipment.items.push(createItem({
      name: w.name || 'Arma', quantity: 1, cat: 'arma',
      arma: { attackBonus: w.attackBonus ?? '', damage: w.damage ?? '', ...(w.props ? { props: w.props } : {}), ...(w.detalle ? { detalle: w.detalle } : {}) },
      ...(w.ref ? { ref: w.ref } : {}), ...(w.weight ? { weight: w.weight } : {}),
    }));
  }, { structural: true, keepScroll: true, message: 'Guardada en la mochila (Inventario).' }),
  'item-to-weapons': (ed, el) => ed.update((c) => {
    const i = Number(el.dataset.index);
    const it = c.equipment.items[i];
    if (!it || !(Number(it.quantity) > 0)) return;
    const cat = armaDelCatalogo(it.ref);
    const dano = it.arma?.damage || cat?.dano || (/Daño:\s*([^·]+)/.exec(it.notes ?? '')?.[1] ?? '').trim();
    const props = it.arma?.props || cat?.props || (/Propiedades:\s*([^·]+)/.exec(it.notes ?? '')?.[1] ?? '').trim();
    // 2.73: un arma Homebrew (dada por el DM o comprada) calcula el suyo con su definición.
    const hb = it.ref?.startsWith('hb:') ? c.content?.[it.ref] ?? null : null;
    const atk = it.arma?.attackBonus || (cat ? ataqueSugerido(ed.sheet, cat).texto
      : hb?.type === 'arma' ? ataqueArma(hb.data, ed.sheet)
        : it.arma?.detalle ? ataqueSugerido(ed.sheet, { tipo: TIPOS_ARMA[it.arma.detalle.tipo]?.distancia ? 'dist' : '', props }).texto : '');
    c.equipment.weapons.push(createWeapon({
      name: it.name, attackBonus: atk, damage: dano, ...(props ? { props } : {}),
      ...(it.ref ? { ref: it.ref } : {}), ...(it.weight ? { weight: it.weight } : {}), ...(it.arma?.detalle ? { detalle: structuredClone(it.arma.detalle) } : {}),
    }));
    if (Number(it.quantity) > 1) it.quantity = Number(it.quantity) - 1;
    else { c.equipment.items.splice(i, 1); ed.ui.invSel = null; }
  }, { structural: true, keepScroll: true, message: 'Ahora está en «Armas y ataques».' }),
  'weapon-fire': (ed, el) => {
    const n = Number(el.dataset.n) || 1;
    const c = structuredClone(ed.character);
    const res = disparar(c, Number(el.dataset.index), n);
    if (res.error) return toast(res.error, { type: 'warning' });
    const w = c.equipment.weapons[Number(el.dataset.index)];
    const extra = n >= 10 ? ` Ráfaga: cada criatura del cubo de ${ladoRafaga(w)} hace una salvación de Destreza CD ${cdRafaga(w)} o recibe el daño del arma.` : '';
    return ed.replace(c, { keepScroll: true, message: `🎯 ${n > 1 ? `${n} disparos` : 'Disparo'}: te quedan ${res.quedan}${res.cargados !== null ? ` (${res.cargados} cargados)` : ''}.${extra}` });
  },
  // 2.23: celdas de energía — contador, para cuánto alcanza y recarga.
  'celda-ver': (ed, el) => {
    const index = Number(el.dataset.index);
    const intMod = ed.sheet?.scores?.inteligencia?.modifier ?? 0;
    openDialog({
      title: `🔋 ${ed.character.equipment.items[index]?.name ?? 'Celda de energía'}`,
      render(body, close) {
        const pintar = () => {
          const it = ed.character.equipment.items[index];
          const k = it && cargaDe(it);
          if (!k) { body.textContent = 'Esa celda ya no está.'; return; }
          const ops = ed.readOnly ? [] : opcionesRecarga(ed.character, index, { intMod });
          setHtml(body, html`<div class="celda">
            <p><b>${k.cargas}</b> de ${k.max} cargas${Number(it.quantity) > 1 ? ` (${it.quantity} celdas)` : ''} · ${k.nivel.texto}</p>
            <div class="ofi-bar" role="meter" aria-valuemin="0" aria-valuemax="${k.max}" aria-valuenow="${k.cargas}" aria-label="Carga"><span class="ofi-bar__fill" style="width:${k.pct}%"></span></div>
            <h4>Alcanza para</h4>
            <ul class="celda__lista">${alcanzaPara(k.cargas, k.max).map((x) => html`<li><span aria-hidden="true">${x.icono}</span> <b>${x.cuantos}</b> ${x.nombre} <small class="muted">(llena: ${x.lleno} · ${x.cargas} carga${x.cargas === 1 ? '' : 's'} c/u)</small></li>`)}</ul>
            ${ops.length ? html`<h4>Recargar</h4><div class="row">${ops.map((o) => html`<button type="button" class="btn btn--sm ${o.ok ? 'btn--gold' : 'btn--ghost'}" data-celda-recarga="${o.id}" ${o.ok ? '' : raw('disabled')} title="${o.motivo || o.detalle || ''}">⚡ ${o.nombre}</button>`)}</div>` : ''}
          </div>`);
        };
        pintar();
        body.addEventListener('click', (e) => {
          const id = e.target.closest('[data-celda-recarga]')?.dataset.celdaRecarga;
          if (!id) return;
          const res = recargarCelda(ed.character, index, id, { intMod });
          if (res.error) { toast(res.error, { type: 'warning' }); return; }
          ed.replace(res.character, { keepScroll: true, message: res.texto });
          close();
        });
      },
    });
  },
  'weapon-reload': (ed, el) => {
    const c = structuredClone(ed.character);
    const res = recargar(c, Number(el.dataset.index));
    if (res.error) return toast(res.error, { type: 'warning' });
    return ed.replace(c, { keepScroll: true, message: `🔄 Recargada: ${res.cargados}/${res.max} disparos (acción o acción adicional).` });
  },
  'weapon-detail': (ed, el) => ed.update((c) => {
    const w = c.equipment.weapons[Number(el.dataset.index)];
    if (w && !w.detalle) w.detalle = detalleDesdeTexto(w);
  }, { structural: true, keepScroll: true, message: 'Detalle añadido: revísalo (sale del texto del daño).' }),
  'weapon-detail-remove': (ed, el) => ed.update((c) => {
    const w = c.equipment.weapons[Number(el.dataset.index)];
    if (w) delete w.detalle;
  }, { structural: true, keepScroll: true }),
  'weapon-extra-add': (ed, el) => ed.update((c) => {
    const d = c.equipment.weapons[Number(el.dataset.index)]?.detalle;
    if (d && d.extras.length < 6) d.extras.push({ n: 1, cara: 6, bono: 0, tipoDano: '', condicion: '', frecuencia: 'condicion' });
  }, { structural: true, keepScroll: true }),
  'weapon-extra-remove': (ed, el) => ed.update((c) => {
    c.equipment.weapons[Number(el.dataset.index)]?.detalle?.extras.splice(Number(el.dataset.extra), 1);
  }, { structural: true, keepScroll: true }),
  'remove-weapon': (ed, el) => ed.update((c) => { c.equipment.weapons.splice(Number(el.dataset.index), 1); }, { structural: true }),
  'add-item': async (ed) => {
    const cat = await choiceDialog({
      title: '＋ Añadir objeto',
      message: '¿Qué vas a añadir? La categoría ayuda a filtrar el inventario y a venderlo en la Tienda (la puedes cambiar luego).',
      choices: [
        ...Object.entries(CATEGORIAS_INV).map(([k, c]) => ({ value: k, label: `${c.icono} ${c.label}` })),
        { value: null, label: 'Cancelar' },
      ],
    });
    if (!cat) return undefined;
    ed.ui.invSel = ed.character.equipment.items.length; // en casillas, se abre el nuevo
    ed.ui.invFilter = 'todo';
    return ed.update((c) => { c.equipment.items.push(createItem({ cat, ...(cat === 'consumible' ? { consumable: true } : {}) })); }, { structural: true, focusLast: '[data-bind$=".name"][data-bind^="equipment.items"]' });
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
    let temporal = null;
    if (mode === 'temporal') temporal = definition;
    else if (mode === 'permanente' || (mode === 'preguntar' && consumedTraitIndex(ed.character, it) >= 0)) permanent = definition;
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
    const res = useItem(ed.character, index, { permanent, temporal, consumible: definition, hpMax: ed.sheet?.hp?.max });
    if (res.error) return toast(res.error, { type: 'warning' });
    ed.events.push(res.event);
    const left = res.usos ? `A ésta le ${res.usos === 1 ? 'queda 1 uso' : `quedan ${res.usos} usos`}.` : res.left ? `Te quedan ${res.left}.` : 'Era el último.';
    const cura = [res.cura ? `❤️ +${res.cura} PG` : '', res.pgTemp ? `🛡️ ${res.pgTemp} PG temporales` : ''].filter(Boolean).join(' · ');
    const msg = [temporal ? `«${res.trait.name}» está en tus Rasgos${temporal.duration ? ` (dura ${temporal.duration})` : ''}.`
      : res.stacked ? `«${res.trait.name}» en tus Rasgos: ×${res.trait.consumed}, con los bonos sumados.`
        : res.trait ? `«${res.trait.name}» está ahora en tus Rasgos.` : res.event.text, cura, left].filter(Boolean).join(' ');
    return ed.replace(res.character, { message: msg });
  },
  'inv-filter': (ed, el) => { ed.ui.invFilter = el.dataset.filter; ed.rerender({ keepScroll: true }); },
  'give-item': (ed, el) => (intransferible(ed.character.equipment.items[Number(el.dataset.index)]) ? undefined : ed.inventory?.giveItem(Number(el.dataset.index))),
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
