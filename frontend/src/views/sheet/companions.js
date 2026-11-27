// Pestaña «Criaturas»: mascotas, compañeros, familiares, monturas, invocaciones
// y criaturas vinculadas. Cada tarjeta muestra el vínculo (PG, condiciones,
// presencia) y, plegado, el bloque de estadísticas de la criatura.

import { html, raw, setHtml, richText } from '../../ui/dom.js';
import { openDialog, toast, confirmDialog, trackChanges } from '../../ui/feedback.js';
import { ABILITY_KEYS, ABILITY_LABEL } from '../../domain/constants.js';
import { BOND_TYPES } from '../../domain/schema.js';
import { CONDITIONS, DAMAGE_LABEL } from '../../domain/effects.js';
import { TRAIT_ORIGINS } from '../../domain/proficiencies.js';
import { abilityModifier, formatModifier } from '../../domain/rules.js';
import {
  creatureOptions, creatureBlock, companionHp, addCompanion, updateCompanion, removeCompanion, damageCompanion,
  summonUsage, canManifest, calidadSombra, pgSombra, CRS,
} from '../../domain/companions.js';
import { listEntries } from '../../content/registry.js';
import { renderBloodCreatures } from './extras.js';
import { sectionCard } from './common.js';

function statBlock(b) {
  return html`<div class="statblock">
    ${b.size || b.creatureType ? html`<p class="statblock__meta">${[b.size, b.creatureType, b.alignment].filter(Boolean).join(' · ')}</p>` : ''}
    ${b.abilities ? html`<div class="statblock__abilities">${ABILITY_KEYS.map((k) => html`<div><span>${ABILITY_LABEL[k].slice(0, 3)}</span><strong>${b.abilities[k]}</strong><small>${formatModifier(abilityModifier(b.abilities[k]))}</small></div>`)}</div>` : ''}
    <dl class="basics basics--compact">
      ${b.speed ? html`<div class="basics__row"><dt>Velocidad</dt><dd>${b.speed}</dd></div>` : ''}
      ${b.hitDice ? html`<div class="basics__row"><dt>Dados de golpe</dt><dd>${b.hitDice}</dd></div>` : ''}
      ${b.challenge ? html`<div class="basics__row"><dt>Desafío</dt><dd>${b.challenge}</dd></div>` : ''}
      ${b.lines.map((l) => html`<div class="basics__row"><dt>${l.label}</dt><dd>${l.text}</dd></div>`)}
      ${b.resistances?.length ? html`<div class="basics__row"><dt>Resistencias</dt><dd>${b.resistances.map((d) => DAMAGE_LABEL[d]).join(', ')}</dd></div>` : ''}
      ${b.immunities?.length ? html`<div class="basics__row"><dt>Inmunidades</dt><dd>${b.immunities.map((d) => DAMAGE_LABEL[d]).join(', ')}</dd></div>` : ''}
      ${b.vulnerabilities?.length ? html`<div class="basics__row"><dt>Vulnerabilidades</dt><dd>${b.vulnerabilities.map((d) => DAMAGE_LABEL[d]).join(', ')}</dd></div>` : ''}
      ${b.conditionImmunities?.length ? html`<div class="basics__row"><dt>Inmune a</dt><dd>${b.conditionImmunities.join(', ')}</dd></div>` : ''}
    </dl>
    ${b.description ? html`<div class="rich">${richText(b.description)}</div>` : ''}
    ${[['Rasgos', b.traits], ['Acciones', b.actions], ['Acciones adicionales', b.bonusActions], ['Reacciones', b.reactions], ['Acciones legendarias', b.legendary]].filter(([, l]) => l?.length).map(([title, list]) => html`<h5 class="statblock__title">${title}</h5>
      ${list.map((t) => html`<p><strong>${t.name}.</strong> ${t.text}</p>`)}`)}
  </div>`;
}

function companionCard(ctx, comp) {
  const b = creatureBlock(comp, ctx.character);
  const hp = companionHp(comp, b);
  const ro = ctx.readOnly;
  const down = hp !== null && hp <= 0;
  return html`<article class="card companion ${comp.present ? '' : 'is-absent'} ${down ? 'is-down' : ''}">
    <header class="companion__head">
      <div>
        <h3 class="companion__name">${comp.name || b.name}</h3>
        <div class="chips chips--static">
          <span class="badge badge--accent">${BOND_TYPES[comp.bond]}</span>
          ${comp.name && b.name && comp.name !== b.name ? html`<span class="badge">${b.name}</span>` : ''}
          ${comp.present ? '' : html`<span class="badge badge--warning">${comp.bond === 'invocacion' ? 'Dentro (no manifestada)' : 'No presente'}</span>`}
          ${comp.bond === 'invocacion' && b.capacity === false ? html`<span class="badge">No ocupa capacidad</span>` : ''}
          ${b.calidad ? html`<span class="badge badge--gold sombra-q sombra-q--${b.calidad.id}">Calidad ${b.calidad.nombre}</span>` : ''}
          ${b.missing ? html`<span class="badge badge--danger">Criatura no disponible</span>` : ''}
        </div>
      </div>
      ${ro ? '' : html`<div class="row">
        <button type="button" class="icon-btn" data-action="comp-edit" data-id="${comp.id}" aria-label="Editar ${comp.name}" title="Editar">✎</button>
        <button type="button" class="icon-btn icon-btn--danger" data-action="comp-remove" data-id="${comp.id}" aria-label="Quitar ${comp.name}" title="Quitar">🗑</button>
      </div>`}
    </header>
    <div class="companion__stats">
      <div class="stat-box"><span class="stat-box__label">CA</span><span class="stat-box__value">${b.ac ?? '—'}</span>${b.acNote ? html`<small class="muted">${b.acNote}</small>` : ''}</div>
      <div class="stat-box ${down ? 'stat-box--danger' : ''}"><span class="stat-box__label">PG</span><span class="stat-box__value">${hp ?? '—'}${b.hpMax ? html`<small> / ${b.hpMax}</small>` : ''}</span>${b.hpNote ? html`<small class="muted">${b.hpNote}</small>` : ''}</div>
      <div class="stat-box"><span class="stat-box__label">PG temp.</span><span class="stat-box__value">${comp.tempHp || 0}</span></div>
    </div>
    ${ro ? '' : html`<div class="row companion__hp" role="group" aria-label="Puntos de golpe de ${comp.name}">
      <input class="input input--num" type="number" min="1" max="999" value="1" data-comp-amount="${comp.id}" aria-label="Cantidad">
      <button type="button" class="btn btn--ghost btn--sm" data-action="comp-damage" data-id="${comp.id}">− Daño</button>
      <button type="button" class="btn btn--ghost btn--sm" data-action="comp-heal" data-id="${comp.id}">+ Curar</button>
      <button type="button" class="btn btn--ghost btn--sm" data-action="comp-temp" data-id="${comp.id}">PG temporales</button>
      <button type="button" class="btn btn--ghost btn--sm" data-action="comp-present" data-id="${comp.id}">${comp.bond === 'invocacion' ? (comp.present ? 'Reabsorber' : 'Manifestar') : comp.present ? 'Marcar ausente' : 'Marcar presente'}</button>
    </div>`}
    <div class="chips" role="group" aria-label="Condiciones">${(ro ? comp.conditions : CONDITIONS).map((cond) => {
      const on = comp.conditions.includes(cond);
      return html`<button type="button" class="chip-toggle chip-toggle--sm ${on ? 'is-on' : ''}" aria-pressed="${on}" ${ro ? raw('disabled') : raw(`data-action="comp-condition" data-id="${comp.id}" data-key="${cond}"`)}>${cond}</button>`;
    })}</div>
    ${comp.originDetail || comp.origin ? html`<p class="trait-card__origin">${TRAIT_ORIGINS[comp.origin] ?? ''}${comp.originDetail ? ` · ${comp.originDetail}` : ''}</p>` : ''}
    ${comp.notes ? html`<div class="rich">${richText(comp.notes)}</div>` : ''}
    <details class="disclosure disclosure--ghost" data-key="comp:${comp.id}">
      <summary><span>Estadísticas <span class="muted">· ${b.source}</span></span></summary>
      <div class="disclosure__body">${statBlock(b)}</div>
    </details>
  </article>`;
}

function capacityLine(ctx) {
  const cap = ctx.sheet.summonCapacity;
  if (!cap) return '';
  const u = summonUsage(ctx.character, cap);
  return html`<p class="callout ${u.over ? 'callout--warning' : ''} summon-capacity" role="status">
    <strong>Capacidad de Manifestación: ${u.used} / ${cap}</strong> invocaciones fuera a la vez.
    ${u.over ? ' Tienes más de las permitidas: reabsorbe alguna.' : ' Las que no ocupan capacidad (como el Conejo o la Ruleta) no cuentan.'}
  </p>`;
}

export function renderCompanions(ctx) {
  const list = ctx.character.companions ?? [];
  return html`<div class="stack">
    ${capacityLine(ctx)}
    ${sectionCard({
      title: 'Criaturas vinculadas',
      subtitle: 'Mascotas, compañeros, familiares, monturas, invocaciones… El tipo de vínculo es una etiqueta: las reglas concretas las da el rasgo o conjuro que la origina.',
      actions: ctx.readOnly ? '' : html`<button type="button" class="btn btn--primary" data-action="comp-add">＋ Añadir criatura</button>`,
      body: list.length ? html`<div class="companion-grid">${list.map((x) => companionCard(ctx, x))}</div>` : html`<p class="muted">${ctx.readOnly ? 'Sin criaturas.' : 'Todavía no tienes ninguna criatura vinculada.'}</p>`,
    })}
    ${ctx.sheet.bloodSummoning ? html`<details class="disclosure" data-key="blood-catalog">
      <summary>Catálogo: Criaturas de Sangre</summary>
      <div class="disclosure__body">${renderBloodCreatures(ctx)}</div>
    </details>` : ''}
  </div>`;
}

// ── Diálogo ──────────────────────────────────────────────────────────────

/** Listas de un bloque propio: rasgos, acciones, acciones adicionales, reacciones y legendarias. */
const LISTAS = [
  { key: 'traits', titulo: 'Rasgos', icono: '✦', ejemplo: { name: 'Olfato agudo', text: 'Tiene ventaja en las pruebas de Sabiduría (Percepción) que dependen del olfato.' } },
  { key: 'actions', titulo: 'Acciones', icono: '⚔️', ejemplo: { name: 'Mordisco', text: 'Ataque de arma cuerpo a cuerpo: +4 a impactar, alcance 5 pies, un objetivo. Impacto: 7 (2d4 + 2) de daño perforante.' } },
  { key: 'bonusActions', titulo: 'Acciones adicionales', icono: '⚡', ejemplo: { name: 'Retirada ágil', text: 'Usa la acción de Destrabarse o de Esconderse.' } },
  { key: 'reactions', titulo: 'Reacciones', icono: '🛡️', ejemplo: { name: 'Parada', text: 'Suma +2 a su CA contra un ataque cuerpo a cuerpo que lo impactaría. Debe ver al atacante.' } },
  { key: 'legendary', titulo: 'Acciones legendarias', icono: '👑', ejemplo: { name: 'Ataque', text: 'Hace un ataque (cuesta 1 acción).' } },
];
const LINEAS = [
  ['saves', 'Salvaciones', 'DES +4, SAB +2'], ['skills', 'Habilidades', 'Percepción +3, Sigilo +4'],
  ['resistances', 'Resistencias', 'Frío'], ['immunities', 'Inmunidades', 'Veneno'], ['vulnerabilities', 'Vulnerabilidades', 'Fuego'],
  ['conditionImmunities', 'Inmune a', 'Envenenado'], ['senses', 'Sentidos', 'Visión en la oscuridad 60 pies, Percepción pasiva 13'],
  ['languages', 'Idiomas', 'Entiende el común pero no lo habla'], ['challenge', 'Desafío', '1/2'],
];

function listaEditor(x, l) {
  const list = x[l.key] ?? [];
  return html`<div class="cp-list" data-list="${l.key}">
    <div class="cp-list__head"><h5>${l.icono} ${l.titulo} <small class="muted">(${list.length})</small></h5>
      <span class="row"><button type="button" class="btn btn--ghost btn--sm" data-list-add="${l.key}">＋ Añadir</button>
      <button type="button" class="btn btn--ghost btn--sm" data-list-example="${l.key}" title="Añade un ejemplo para editar">＋ Con ejemplo</button></span></div>
    ${list.map((e, i) => html`<div class="cp-entry">
      <input class="input" name="${l.key}:${i}:name" maxlength="120" value="${e.name}" placeholder="Nombre" aria-label="Nombre de ${l.titulo.toLowerCase()} ${i + 1}">
      <textarea class="textarea" rows="2" name="${l.key}:${i}:text" aria-label="Descripción de ${l.titulo.toLowerCase()} ${i + 1}" placeholder="Qué hace (tirada, alcance, daño, CD…)">${e.text}</textarea>
      <span class="cp-entry__tools">
        <button type="button" class="icon-btn" data-list-up="${l.key}:${i}" ${i ? '' : raw('disabled')} aria-label="Subir">↑</button>
        <button type="button" class="icon-btn icon-btn--danger" data-list-del="${l.key}:${i}" aria-label="Quitar">×</button>
      </span>
    </div>`)}
  </div>`;
}

function sombraPanel(comp, x, mode) {
  const sb = comp.sombra ?? { cr: '0', hpOriginal: null };
  const q = calidadSombra(sb.cr);
  const base = sb.hpOriginal ?? (mode === 'propio' ? Number(x.hpMax) || null : null);
  const n = (k) => (x[k] ?? []).length;
  const avisos = mode === 'propio' ? [
    n('traits') + n('bonusActions') > q.habilidades ? `conserva ${q.habilidades} habilidad(es) y tiene ${n('traits') + n('bonusActions')}` : '',
    n('actions') > q.acciones ? `conserva ${q.acciones} acción(es) y tiene ${n('actions')}` : '',
    n('reactions') > q.reacciones ? `conserva ${q.reacciones} reacción(es) y tiene ${n('reactions')}` : '',
    n('legendary') ? 'las sombras pierden las acciones legendarias' : '',
  ].filter(Boolean) : [];
  return html`<fieldset class="choice-group cp-sombra"><legend>🌑 Sombra del Shadow Knight</legend>
    <p class="muted"><small>Su Calidad depende del desafío de la criatura de la que la arrancaste: conserva parte de sus PG y sólo algunas capacidades. Pierde resistencias, inmunidades, regeneración, acciones legendarias y de guarida.</small></p>
    <div class="form-grid">
      <div class="field"><label class="field__label" for="cp-cr">Desafío de la criatura original</label>
        <select id="cp-cr" class="select" name="sombraCr">${CRS.map((c) => html`<option value="${c}" ${sb.cr === c ? raw('selected') : ''}>${c}</option>`)}</select></div>
      <div class="field"><label class="field__label" for="cp-hporig">PG de la criatura original</label>
        <input id="cp-hporig" class="input input--num" type="number" min="1" max="9999" name="sombraHp" value="${sb.hpOriginal ?? ''}" placeholder="${mode === 'propio' ? 'Los de «PG máximos»' : 'Los del catálogo'}"></div>
    </div>
    <div class="sombra-q sombra-q--${q.id}">
      <strong>Calidad ${q.nombre}</strong>
      <span>PG: ${q.pct} %${base ? html` → <b>${pgSombra(base, sb.cr)}</b>` : ''}</span>
      <span>Habilidades: ${q.habilidades}</span><span>Acción: ${q.acciones}</span><span>Reacción: ${q.reacciones || '—'}</span><span>Conjuros: hasta nivel ${q.conjuro}</span>
    </div>
    ${avisos.length ? html`<p class="callout callout--warning">Esta sombra ${avisos.join('; ')}.</p>` : ''}
  </fieldset>`;
}

function openCompanionEditor(initial, { blood, catalog, groups: creatureGroups = [], raceKey = null }) {
  const comp = initial ?? { bond: 'companero', name: '', creatureRef: null, custom: null, origin: 'dm', originDetail: '', notes: '' };
  const options = creatureOptions({ blood, catalog, groups: creatureGroups, raceKey });
  const groups = [...new Set(options.map((o) => o.group))];
  let mode = comp.creatureRef ? 'catalogo' : comp.custom ? 'propio' : options.length ? 'catalogo' : 'propio';
  const x = structuredClone(comp.custom ?? {});
  for (const l of LISTAS) x[l.key] ??= [];
  x.abilities ??= null;
  const tracker = trackChanges();
  let edited = false;
  return openDialog({
    guard: { isDirty: () => edited || tracker.guard.isDirty() },
    title: initial ? 'Editar criatura' : 'Añadir criatura',
    size: 'lg',
    render(body, close) {
      const draw = () => {
        const ab = x.abilities ?? Object.fromEntries(ABILITY_KEYS.map((k) => [k, 10]));
        setHtml(body, html`<form class="stack" data-form>
        <div class="form-grid form-grid--wide">
          <div class="field"><label class="field__label" for="cp-bond">Vínculo</label>
            <select id="cp-bond" class="select" name="bond">${Object.entries(BOND_TYPES).map(([k, l]) => html`<option value="${k}" ${comp.bond === k ? raw('selected') : ''}>${l}</option>`)}</select></div>
          <div class="field"><label class="field__label" for="cp-name">Nombre propio</label>
            <input id="cp-name" class="input" name="name" maxlength="120" value="${comp.name}" placeholder="Ej.: Sombra" autofocus></div>
        </div>
        ${comp.bond === 'sombra' ? sombraPanel(comp, x, mode) : ''}
        <fieldset class="choice-group"><legend>Estadísticas</legend>
          <div class="segmented" role="radiogroup">
            <label class="segmented__opt"><input type="radio" name="mode" value="catalogo" ${mode === 'catalogo' ? raw('checked') : ''}>De un catálogo</label>
            <label class="segmented__opt"><input type="radio" name="mode" value="propio" ${mode === 'propio' ? raw('checked') : ''}>Bloque propio</label>
          </div>
          ${mode === 'catalogo' && !options.length ? html`<p class="callout" data-empty-catalog>Todavía no hay criaturas en el catálogo. Se crean en <strong>Homebrew → Criaturas</strong> (en una campaña, las crea o aprueba el DM) y entonces aparecen aquí. Mientras tanto, puedes usar <strong>Bloque propio</strong>.</p>`
            : mode === 'catalogo' ? html`<div class="field"><label class="field__label" for="cp-ref">Criatura</label>
              <select id="cp-ref" class="select" name="creatureRef">${groups.map((g) => html`<optgroup label="${g}">${options.filter((o) => o.group === g).map((o) => html`<option value="${o.ref}" ${comp.creatureRef === o.ref ? raw('selected') : ''}>${o.name}</option>`)}</optgroup>`)}</select>
              <span class="field__hint">El DM puede crear criaturas en Homebrew; aparecerán aquí.</span></div>`
            : html`<div class="cp-block">
              <h5 class="cp-sub">Identidad</h5>
              <div class="form-grid">
                <div class="field"><label class="field__label" for="cp-size">Tamaño</label><input id="cp-size" class="input" name="size" maxlength="40" value="${x.size ?? ''}" placeholder="Mediano"></div>
                <div class="field"><label class="field__label" for="cp-type">Tipo</label><input id="cp-type" class="input" name="type" maxlength="60" value="${x.type ?? ''}" placeholder="Bestia"></div>
                <div class="field"><label class="field__label" for="cp-align">Alineamiento</label><input id="cp-align" class="input" name="alignment" maxlength="60" value="${x.alignment ?? ''}" placeholder="Sin alineamiento"></div>
              </div>
              <h5 class="cp-sub">Defensa y movimiento</h5>
              <div class="form-grid">
                <div class="field"><label class="field__label" for="cp-ac">CA</label><input id="cp-ac" class="input input--num" type="number" min="0" max="99" name="ac" value="${x.ac ?? ''}"></div>
                <div class="field"><label class="field__label" for="cp-acn">Origen de la CA</label><input id="cp-acn" class="input" name="acNote" maxlength="80" value="${x.acNote ?? ''}" placeholder="Armadura natural"></div>
                <div class="field"><label class="field__label" for="cp-hp">PG máximos</label><input id="cp-hp" class="input input--num" type="number" min="1" max="9999" name="hpMax" value="${x.hpMax ?? ''}"></div>
                <div class="field"><label class="field__label" for="cp-hd">Dados de golpe</label><input id="cp-hd" class="input" name="hitDice" maxlength="40" value="${x.hitDice ?? ''}" placeholder="3d8 + 3"></div>
                <div class="field field--wide"><label class="field__label" for="cp-speed">Velocidad</label><input id="cp-speed" class="input" name="speed" maxlength="120" value="${x.speed ?? ''}" placeholder="30 pies, trepar 30 pies"></div>
              </div>
              <h5 class="cp-sub">Atributos <label class="cp-toggle"><input type="checkbox" name="hasAbilities" ${x.abilities ? raw('checked') : ''}> usar</label></h5>
              ${x.abilities ? html`<div class="cp-abilities">${ABILITY_KEYS.map((k) => html`<label class="cp-ability"><span>${ABILITY_LABEL[k].slice(0, 3)}</span>
                <input class="input input--num" type="number" min="1" max="30" name="ab:${k}" value="${ab[k]}" aria-label="${ABILITY_LABEL[k]}"><small>${formatModifier(abilityModifier(ab[k]))}</small></label>`)}</div>`
                : html`<p class="muted"><small>Marca «usar» para escribir sus seis puntuaciones.</small></p>`}
              <h5 class="cp-sub">Detalles</h5>
              <div class="form-grid">${LINEAS.map(([k, l, ph]) => html`<div class="field"><label class="field__label" for="cp-${k}">${l}</label><input id="cp-${k}" class="input" name="${k}" maxlength="300" value="${x[k] ?? ''}" placeholder="${ph}"></div>`)}</div>
              <div class="field"><label class="field__label" for="cp-text">Descripción</label><textarea id="cp-text" class="textarea" rows="3" name="text" placeholder="Aspecto, carácter, notas libres…">${x.text ?? ''}</textarea></div>
              ${LISTAS.map((l) => listaEditor(x, l))}
            </div>`}
        </fieldset>
        <div class="form-grid form-grid--wide">
          <div class="field"><label class="field__label" for="cp-origin">Origen</label>
            <select id="cp-origin" class="select" name="origin">${Object.entries(TRAIT_ORIGINS).map(([k, l]) => html`<option value="${k}" ${comp.origin === k ? raw('selected') : ''}>${l}</option>`)}</select></div>
          <div class="field"><label class="field__label" for="cp-detail">¿De dónde viene?</label>
            <input id="cp-detail" class="input" name="originDetail" maxlength="2000" value="${comp.originDetail}" placeholder="${comp.bond === 'sombra' ? 'Ej.: Reanimar Sombras sobre un lobo terrible' : 'Ej.: Conjuro Encontrar familiar'}"></div>
        </div>
        <div class="field"><label class="field__label" for="cp-notes">Notas</label><textarea id="cp-notes" class="textarea" rows="3" name="notes">${comp.notes}</textarea></div>
        <p class="field__error" data-error role="alert"></p>
        <div class="dialog__footer"><button type="button" class="btn btn--ghost" data-dialog-close>Cancelar</button><button type="submit" class="btn btn--primary">Guardar</button></div>
      </form>`);
        tracker.watch(body.querySelector('[data-form]'));
      };
      const snapshotForm = () => {
        const fd = new FormData(body.querySelector('[data-form]'));
        for (const k of ['bond', 'name', 'origin', 'originDetail', 'notes']) comp[k] = fd.get(k) ?? comp[k];
        if (fd.has('creatureRef')) comp.creatureRef = fd.get('creatureRef');
        if (fd.has('sombraCr')) comp.sombra = { cr: fd.get('sombraCr'), hpOriginal: Number(fd.get('sombraHp')) || null };
        if (fd.has('size')) {
          for (const k of ['size', 'type', 'alignment', 'ac', 'acNote', 'hpMax', 'hitDice', 'speed', 'text', ...LINEAS.map(([k2]) => k2)]) x[k] = fd.get(k) ?? '';
          x.abilities = fd.get('hasAbilities') ? Object.fromEntries(ABILITY_KEYS.map((k) => [k, Number(fd.get(`ab:${k}`)) || x.abilities?.[k] || 10])) : null;
          for (const l of LISTAS) x[l.key] = x[l.key].map((e, i) => ({ name: fd.get(`${l.key}:${i}:name`) ?? e.name, text: fd.get(`${l.key}:${i}:text`) ?? e.text }));
        }
      };
      // Se repinta después del evento: un «change» llega durante el blur y
      // reemplazar el formulario en ese momento rompe el foco.
      const later = (fn) => setTimeout(fn, 0);
      const redraw = () => { edited = true; snapshotForm(); later(draw); };
      draw();
      body.addEventListener('change', (e) => {
        if (e.target.name === 'mode') { snapshotForm(); mode = e.target.value; edited = true; later(draw); return; }
        if (['bond', 'hasAbilities', 'sombraCr'].includes(e.target.name)) redraw();
        if (e.target.name === 'sombraHp' || e.target.name === 'hpMax') redraw();
      });
      body.addEventListener('click', (e) => {
        const add = e.target.closest('[data-list-add], [data-list-example]');
        if (add) {
          snapshotForm();
          const key = add.dataset.listAdd ?? add.dataset.listExample;
          if (x[key].length >= 20) return;
          x[key].push(add.dataset.listExample ? { ...LISTAS.find((l) => l.key === key).ejemplo } : { name: '', text: '' });
          edited = true; draw();
          body.querySelector(`[name="${key}:${x[key].length - 1}:name"]`)?.focus();
          return;
        }
        const del = e.target.closest('[data-list-del]');
        if (del) { snapshotForm(); const [key, i] = del.dataset.listDel.split(':'); x[key].splice(Number(i), 1); edited = true; draw(); return; }
        const up = e.target.closest('[data-list-up]');
        if (up) {
          snapshotForm();
          const [key, i0] = up.dataset.listUp.split(':');
          const i = Number(i0);
          if (i > 0) [x[key][i - 1], x[key][i]] = [x[key][i], x[key][i - 1]];
          edited = true; draw();
        }
      });
      body.addEventListener('submit', (e) => {
        e.preventDefault();
        snapshotForm();
        const custom = mode === 'propio' ? { ...x, ...Object.fromEntries(LISTAS.map((l) => [l.key, x[l.key].filter((it) => it.name.trim() || it.text.trim())])) } : null;
        const out = {
          ...(initial ?? {}),
          bond: comp.bond, name: String(comp.name ?? '').trim(), origin: comp.origin, originDetail: comp.originDetail, notes: comp.notes,
          creatureRef: mode === 'catalogo' ? comp.creatureRef : null,
          custom,
          sombra: comp.bond === 'sombra' ? comp.sombra ?? { cr: '0', hpOriginal: null } : undefined,
        };
        if (mode === 'catalogo' && !out.creatureRef) {
          body.querySelector('[data-error]').textContent = 'Elige una criatura del catálogo o usa «Bloque propio».';
          return;
        }
        if (!out.name && mode === 'propio') {
          body.querySelector('[data-error]').textContent = 'Ponle un nombre a la criatura.';
          return;
        }
        close(out);
      });
    },
  });
}

function catalogFor(ed) {
  return ed.permissions.homebrew.criatura ? listEntries('criatura') : [];
}

const amountOf = (ed, id) => Math.max(1, Math.trunc(Number(ed.root.querySelector(`[data-comp-amount="${id}"]`)?.value) || 1));

export const companionActions = {
  async 'comp-add'(ed) {
    const raw = await openCompanionEditor(null, { blood: ed.sheet.bloodSummoning, catalog: catalogFor(ed), groups: ed.sheet.creatureGroups, raceKey: ed.character.race?.key });
    if (!raw) return;
    // Las invocaciones de clase entran como «invocación»; si la capacidad está
    // llena, entran dentro (sin manifestar) en lugar de pasarse del límite.
    const isClass = raw.creatureRef?.startsWith('clase:');
    const pre = isClass ? {
      bond: 'invocacion', ...raw,
      ...(raw.bond === 'companero' ? { bond: 'invocacion' } : {}),
      ...(raw.origin === 'dm' && !raw.originDetail ? { origin: 'otro', originDetail: 'Invocación de tu raza o clase' } : {}),
    } : raw;
    const res = addCompanion(ed.character, pre);
    if (res.errors.length) return toast(res.errors.join(' '), { type: 'error' });
    let next = res.character;
    const added = next.companions.at(-1);
    const cap = ed.sheet.summonCapacity;
    if (cap && added.bond === 'invocacion' && summonUsage(next, cap).over) {
      next = updateCompanion(next, added.id, { present: false }).character;
      return ed.replace(next, { keepScroll: true, message: 'Invocación añadida sin manifestar: tu capacidad está llena.' });
    }
    ed.replace(next, { keepScroll: true, message: 'Criatura añadida.' });
  },
  async 'comp-edit'(ed, el) {
    const current = ed.character.companions.find((x) => x.id === el.dataset.id);
    if (!current) return;
    const raw = await openCompanionEditor(structuredClone(current), { blood: ed.sheet.bloodSummoning, catalog: catalogFor(ed), groups: ed.sheet.creatureGroups, raceKey: ed.character.race?.key });
    if (!raw) return;
    const res = updateCompanion(ed.character, current.id, raw);
    if (res.errors.length) return toast(res.errors.join(' '), { type: 'error' });
    ed.replace(res.character, { keepScroll: true });
  },
  async 'comp-remove'(ed, el) {
    const current = ed.character.companions.find((x) => x.id === el.dataset.id);
    if (!current) return;
    const ok = await confirmDialog({ title: `Quitar a ${current.name || 'la criatura'}`, message: 'Se quitará el vínculo y su estado (PG, condiciones, notas).', confirmLabel: 'Quitar', danger: true });
    if (ok) ed.replace(removeCompanion(ed.character, current.id), { keepScroll: true });
  },
  'comp-damage': (ed, el) => {
    const comp = ed.character.companions.find((x) => x.id === el.dataset.id);
    ed.replace(damageCompanion(ed.character, el.dataset.id, amountOf(ed, el.dataset.id), creatureBlock(comp, ed.character)), { keepScroll: true });
  },
  'comp-heal': (ed, el) => {
    const comp = ed.character.companions.find((x) => x.id === el.dataset.id);
    ed.replace(damageCompanion(ed.character, el.dataset.id, -amountOf(ed, el.dataset.id), creatureBlock(comp, ed.character)), { keepScroll: true });
  },
  'comp-temp': (ed, el) => ed.replace(updateCompanion(ed.character, el.dataset.id, { tempHp: amountOf(ed, el.dataset.id) }).character, { keepScroll: true }),
  'comp-present': (ed, el) => {
    const comp = ed.character.companions.find((x) => x.id === el.dataset.id);
    if (!canManifest(ed.character, comp.id, ed.sheet.summonCapacity)) {
      toast(`Ya tienes ${ed.sheet.summonCapacity} invocaciones fuera (tu Capacidad de Manifestación). Reabsorbe una antes.`, { type: 'warning' });
      return;
    }
    ed.replace(updateCompanion(ed.character, el.dataset.id, { present: !comp.present }).character, { keepScroll: true });
  },
  'comp-condition': (ed, el) => {
    const comp = ed.character.companions.find((x) => x.id === el.dataset.id);
    const has = comp.conditions.includes(el.dataset.key);
    const conditions = has ? comp.conditions.filter((c) => c !== el.dataset.key) : [...comp.conditions, el.dataset.key];
    ed.replace(updateCompanion(ed.character, el.dataset.id, { conditions }).character, { keepScroll: true });
  },
};
