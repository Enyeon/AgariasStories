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
  summonUsage, canManifest, calidadSombra, pgSombra, CRS, esMultiataque,
  capacidadesSombra, elegirCapacidadesSombra, opcionesElevacion, elevarSombra, limitesSombras,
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
    ${[['Rasgos', b.traits], ['Acciones', [...(b.multiattack ? [{ name: 'Multiataque', text: b.multiattack }] : []), ...(b.actions ?? [])]], ['Acciones adicionales', b.bonusActions], ['Reacciones', b.reactions], ['Acciones legendarias', b.legendary]].filter(([, l]) => l?.length).map(([title, list]) => html`<h5 class="statblock__title">${title}</h5>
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
          ${comp.present ? '' : html`<span class="badge badge--warning">${comp.bond === 'invocacion' ? 'Dentro (no manifestada)' : comp.bond === 'sombra' ? 'Reservada' : 'No presente'}</span>`}
          ${comp.bond === 'invocacion' && b.capacity === false ? html`<span class="badge">No ocupa capacidad</span>` : ''}
          ${b.calidad ? html`<span class="badge badge--gold sombra-q sombra-q--${b.calidad.id}">Calidad ${b.calidad.nombre}${b.elevada ? ' ⬆' : ''}</span>` : ''}
          ${b.pendiente ? html`<span class="badge badge--warning">Elige sus capacidades</span>` : ''}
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
      <button type="button" class="btn btn--ghost btn--sm" data-action="comp-present" data-id="${comp.id}">${comp.bond === 'invocacion' ? (comp.present ? 'Reabsorber' : 'Manifestar') : comp.bond === 'sombra' ? (comp.present ? '🌑 Guardar en tu sombra' : '✦ Liberar') : comp.present ? 'Marcar ausente' : 'Marcar presente'}</button>
    </div>`}
    <div class="chips" role="group" aria-label="Condiciones">${(ro ? comp.conditions : CONDITIONS).map((cond) => {
      const on = comp.conditions.includes(cond);
      return html`<button type="button" class="chip-toggle chip-toggle--sm ${on ? 'is-on' : ''}" aria-pressed="${on}" ${ro ? raw('disabled') : raw(`data-action="comp-condition" data-id="${comp.id}" data-key="${cond}"`)}>${cond}</button>`;
    })}</div>
    ${b.calidad && !ro ? sombraBotones(ctx, comp, b) : ''}
    ${comp.originDetail || comp.origin ? html`<p class="trait-card__origin">${TRAIT_ORIGINS[comp.origin] ?? ''}${comp.originDetail ? ` · ${comp.originDetail}` : ''}</p>` : ''}
    ${comp.notes ? html`<div class="rich">${richText(comp.notes)}</div>` : ''}
    <details class="disclosure disclosure--ghost" data-key="comp:${comp.id}">
      <summary><span>Estadísticas <span class="muted">· ${b.source}</span></span></summary>
      <div class="disclosure__body">${statBlock(b)}</div>
    </details>
  </article>`;
}

/** Botones de una sombra: elegir capacidades y subir de Calidad. */
function sombraBotones(ctx, comp, b) {
  const { grupos, multiataque } = capacidadesSombra(comp, ctx.character);
  const sobra = grupos.some((g) => g.todas.length > g.max) || Boolean(multiataque);
  const op = opcionesElevacion(ctx.character, comp.id);
  if (!sobra && !op?.siguiente) return '';
  return html`<div class="row companion__shadow">
    ${sobra ? html`<button type="button" class="btn ${b.pendiente ? 'btn--primary' : 'btn--ghost'} btn--sm" data-action="sombra-elegir" data-id="${comp.id}">🌑 ${b.pendiente ? 'Elegir capacidades' : 'Cambiar capacidades'}</button>` : ''}
    ${op?.siguiente ? html`<button type="button" class="btn btn--ghost btn--sm" data-action="sombra-elevar" data-id="${comp.id}" title="Sacrifica ${op.necesarias} sombras ${op.q.nombre.toLowerCase()}s (tienes ${op.candidatas.length})">⬆️ Subir calidad</button>` : ''}
  </div>`;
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

/** Cuántas sombras puede tener fuera (activas) y guardadas (reservadas) el Shadow Knight. */
function shadowLine(ctx) {
  const l = limitesSombras(ctx.character);
  if (!l) return '';
  const over = l.sobranActivas || l.sobranReservadas;
  const pill = (txt, usadas, max) => html`<span class="shadow-cap__pill ${usadas > max ? 'is-over' : usadas === max ? 'is-full' : ''}"><b>${usadas} / ${max}</b> ${txt}</span>`;
  return html`<div class="callout ${over ? 'callout--warning' : ''} shadow-cap" role="status">
    <strong>🌑 Sombras del SK</strong>
    ${pill('activas', l.usadasActivas, l.activas)}
    ${pill('reservadas', l.usadasReservadas, l.reservadas)}
    <small class="muted">${over
      ? [l.sobranActivas ? `Sobran ${l.sobranActivas} activa${l.sobranActivas === 1 ? '' : 's'}: guarda alguna en tu sombra.` : '', l.sobranReservadas ? `Sobran ${l.sobranReservadas} reservada${l.sobranReservadas === 1 ? '' : 's'}: tendrás que liberar o sacrificar alguna (o lo que diga tu DM).` : ''].filter(Boolean).join(' ')
      : 'Activas: materializadas en el mundo. Reservadas: guardadas dentro de tu sombra. Los límites suben con tu nivel.'}</small>
  </div>`;
}

export function renderCompanions(ctx) {
  const list = ctx.character.companions ?? [];
  return html`<div class="stack">
    ${capacityLine(ctx)}
    ${shadowLine(ctx)}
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
  { key: 'traits', titulo: 'Rasgos', icono: '✦', ayuda: 'Cualidades pasivas: olfato, anfibio, resistencia mágica…', ejemplo: { name: 'Olfato agudo', text: 'Tiene ventaja en las pruebas de Sabiduría (Percepción) que dependen del olfato.' } },
  { key: 'actions', titulo: 'Acciones', icono: '⚔️', ayuda: 'Ataques y acciones que gastan su acción.', ejemplo: { name: 'Mordisco', text: 'Ataque de arma cuerpo a cuerpo: +4 a impactar, alcance 5 pies, un objetivo. Impacto: 7 (2d4 + 2) de daño perforante.' } },
  { key: 'bonusActions', titulo: 'Acciones adicionales', icono: '⚡', ayuda: 'Lo que hace con su acción adicional.', ejemplo: { name: 'Retirada ágil', text: 'Usa la acción de Destrabarse o de Esconderse.' } },
  { key: 'reactions', titulo: 'Reacciones', icono: '🛡️', ayuda: 'Respuestas a algo que pasa fuera de su turno.', ejemplo: { name: 'Parada', text: 'Suma +2 a su CA contra un ataque cuerpo a cuerpo que lo impactaría. Debe ver al atacante.' } },
  { key: 'legendary', titulo: 'Acciones legendarias', icono: '👑', ayuda: 'Las que usa al final del turno de otra criatura.', ejemplo: { name: 'Ataque', text: 'Hace un ataque (cuesta 1 acción).' } },
];
const LINEAS = [
  ['saves', 'Salvaciones', 'DES +4, SAB +2'], ['skills', 'Habilidades', 'Percepción +3, Sigilo +4'],
  ['resistances', 'Resistencias', 'Frío'], ['immunities', 'Inmunidades', 'Veneno'], ['vulnerabilities', 'Vulnerabilidades', 'Fuego'],
  ['conditionImmunities', 'Inmune a', 'Envenenado'], ['senses', 'Sentidos', 'Visión en la oscuridad 60 pies, Percepción pasiva 13'],
  ['languages', 'Idiomas', 'Entiende el común pero no lo habla'], ['challenge', 'Desafío', '1/2'],
];

function listaEditor(x, l, abierta) {
  const list = x[l.key] ?? [];
  const extra = l.key === 'actions' && x.multiattack ? 1 : 0;
  return html`<details class="cp-list" data-list="${l.key}" ${abierta ? raw('open') : ''}>
    <summary class="cp-list__sum"><h5>${l.icono} ${l.titulo} <small class="muted">(${list.length + extra})</small></h5></summary>
    <div class="cp-list__head"><span class="muted"><small>${l.ayuda}</small></span>
      <span class="row"><button type="button" class="btn btn--ghost btn--sm" data-list-add="${l.key}">＋ Añadir</button>
      <button type="button" class="btn btn--ghost btn--sm" data-list-example="${l.key}" title="Añade un ejemplo para editar">＋ Con ejemplo</button></span></div>
    ${l.key === 'actions' ? html`<div class="field cp-multi"><label class="field__label" for="cp-multi">Multiataque</label>
      <textarea id="cp-multi" class="textarea" rows="2" name="multiattack" maxlength="2000" placeholder="Realiza dos ataques: uno con su Mordisco y otro con sus Garras.">${x.multiattack ?? ''}</textarea>
      <span class="field__hint">No es una acción propia: dice cuántos ataques hace al usar su acción. Déjalo vacío si no tiene.</span></div>` : ''}
    ${list.map((e, i) => html`<div class="cp-entry">
      <input class="input" name="${l.key}:${i}:name" maxlength="120" value="${e.name}" placeholder="Nombre" aria-label="Nombre de ${l.titulo.toLowerCase()} ${i + 1}">
      <textarea class="textarea" rows="2" name="${l.key}:${i}:text" aria-label="Descripción de ${l.titulo.toLowerCase()} ${i + 1}" placeholder="Qué hace (tirada, alcance, daño, CD…)">${e.text}</textarea>
      <span class="cp-entry__tools">
        <button type="button" class="icon-btn" data-list-up="${l.key}:${i}" ${i ? '' : raw('disabled')} aria-label="Subir">↑</button>
        <button type="button" class="icon-btn icon-btn--danger" data-list-del="${l.key}:${i}" aria-label="Quitar">×</button>
      </span>
    </div>`)}
  </details>`;
}

function sombraPanel(comp, x, mode) {
  const sb = comp.sombra ?? { cr: '0', hpOriginal: null };
  const q = calidadSombra(sb);
  const base = sb.hpOriginal ?? (mode === 'propio' ? Number(x.hpMax) || null : null);
  const n = (k) => (x[k] ?? []).length;
  const avisos = mode === 'propio' ? [
    n('traits') + n('bonusActions') > q.habilidades ? `conserva ${q.habilidades} de sus ${n('traits') + n('bonusActions')} habilidades (rasgos y acciones adicionales)` : '',
    n('actions') > q.acciones ? `conserva ${q.acciones} de sus ${n('actions')} acciones` : '',
    n('reactions') > q.reacciones ? `conserva ${q.reacciones || 'ninguna'} de sus ${n('reactions')} reacciones` : '',
  ].filter(Boolean) : [];
  return html`<fieldset class="choice-group cp-sombra"><legend>🌑 Sombra del Shadow Knight</legend>
    <p class="muted"><small>Escribe la criatura original <b>completa</b>. Su Calidad depende del desafío de la criatura de la que la arrancaste: conserva parte de sus PG y sólo algunas capacidades, que eliges al guardar. Pierde resistencias, inmunidades, debilidades, regeneración, acciones legendarias y de guarida.</small></p>
    <div class="form-grid">
      <div class="field"><label class="field__label" for="cp-cr">Desafío de la criatura original</label>
        <select id="cp-cr" class="select" name="sombraCr">${CRS.map((c) => html`<option value="${c}" ${sb.cr === c ? raw('selected') : ''}>${c}</option>`)}</select></div>
      <div class="field"><label class="field__label" for="cp-hporig">PG de la criatura original</label>
        <input id="cp-hporig" class="input input--num" type="number" min="1" max="9999" name="sombraHp" value="${sb.hpOriginal ?? ''}" placeholder="${mode === 'propio' ? 'Ej.: 37' : 'Los del catálogo'}"></div>
    </div>
    <div class="sombra-q sombra-q--${q.id}">
      <strong>Calidad ${q.nombre}</strong>
      ${calidadSombra(sb.cr).id !== q.id ? html`<span class="badge">Elevada</span>` : ''}
      <span>PG: ${q.pct} %${base ? html` → <b>${pgSombra(base, sb)}</b>` : ''}</span>
      <span>Habilidades: ${q.habilidades}</span><span>Acción: ${q.acciones}</span><span>Reacción: ${q.reacciones || '—'}</span><span>Conjuros: hasta nivel ${q.conjuro}</span>
    </div>
    ${avisos.length ? html`<p class="callout">Esta sombra ${avisos.join('; ')}: ${sb.elegidas ? 'lo que ya elegiste se mantiene; si falta algo, te lo preguntará al guardar' : 'al guardar elegirás cuáles se queda'}.</p>` : ''}
    ${n('legendary') ? html`<p class="muted"><small>Las acciones legendarias se guardan como parte de la criatura original, pero la sombra no las usa.</small></p>` : ''}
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
  // Un «Multiataque» escrito como acción pasa a su propio campo.
  const multi = x.actions.findIndex(esMultiataque);
  if (multi >= 0 && !x.multiattack) x.multiattack = x.actions.splice(multi, 1)[0].text;
  // Sombras antiguas: sus PG originales eran los «PG máximos» del bloque.
  if (comp.bond === 'sombra' && comp.sombra && !comp.sombra.hpOriginal && x.hpMax) comp.sombra = { ...comp.sombra, hpOriginal: Number(x.hpMax) || null };
  const abiertas = new Set(LISTAS.filter((l) => x[l.key].length || (l.key === 'actions' && x.multiattack)).map((l) => l.key));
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
                <div class="field"><label class="field__label" for="cp-hp">PG máximos</label>${comp.bond === 'sombra'
                  ? html`<input id="cp-hp" class="input input--num" type="number" disabled value="${comp.sombra?.hpOriginal ?? ''}" title="En una sombra, los PG salen de «PG de la criatura original»"><span class="field__hint">Se calculan con «PG de la criatura original».</span>`
                  : html`<input id="cp-hp" class="input input--num" type="number" min="1" max="9999" name="hpMax" value="${x.hpMax ?? ''}">`}</div>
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
              ${LISTAS.map((l) => listaEditor(x, l, abiertas.has(l.key)))}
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
        if (fd.has('sombraCr')) comp.sombra = { ...(comp.sombra ?? {}), cr: fd.get('sombraCr'), hpOriginal: Number(fd.get('sombraHp')) || null };
        if (fd.has('size')) {
          for (const k of ['size', 'type', 'alignment', 'ac', 'acNote', 'hpMax', 'hitDice', 'speed', 'text', 'multiattack', ...LINEAS.map(([k2]) => k2)]) x[k] = fd.get(k) ?? x[k] ?? '';
          // En una sombra, los PG máximos del bloque son los de la criatura original.
          if (comp.bond === 'sombra') x.hpMax = comp.sombra?.hpOriginal ?? '';
          x.abilities = fd.get('hasAbilities') ? Object.fromEntries(ABILITY_KEYS.map((k) => [k, Number(fd.get(`ab:${k}`)) || x.abilities?.[k] || 10])) : null;
          for (const l of LISTAS) x[l.key] = x[l.key].map((e, i) => ({ name: fd.get(`${l.key}:${i}:name`) ?? e.name, text: fd.get(`${l.key}:${i}:text`) ?? e.text }));
        }
      };
      // Se repinta después del evento: un «change» llega durante el blur y
      // reemplazar el formulario en ese momento rompe el foco.
      const later = (fn) => setTimeout(fn, 0);
      const redraw = () => { edited = true; snapshotForm(); later(draw); };
      draw();
      // Qué listas están desplegadas (se recuerda al repintar).
      body.addEventListener('toggle', (e) => {
        const k = e.target.matches?.('details[data-list]') ? e.target.dataset.list : null;
        if (k) { if (e.target.open) abiertas.add(k); else abiertas.delete(k); }
      }, true);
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
          abiertas.add(key);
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

// ── Sombras: elegir capacidades y elevar la Calidad ──────────────────────

const recorte = (t, n = 140) => { const s = String(t ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
const LISTA_TXT = { traits: 'Rasgo', bonusActions: 'Acción adicional', actions: 'Acción', reactions: 'Reacción' };

/**
 * Elige qué conserva la sombra: en cada grupo, tantas como permita su Calidad.
 * → { elegidas: { habilidades, acciones, reacciones }, multiataque } o null
 */
function pedirCapacidades(comp, character, { titulo = 'Elige qué conserva la sombra', aviso = '' } = {}) {
  const { q, grupos, multiataque, conservaMultiataque } = capacidadesSombra(comp, character);
  const sel = Object.fromEntries(grupos.map((g) => [g.id, new Set(g.elegidas)]));
  let multi = conservaMultiataque;
  const falta = (g) => Math.min(g.max, g.todas.length) - sel[g.id].size;
  return openDialog({
    title: titulo,
    size: 'md',
    render(body, close) {
      const draw = () => {
        const listo = grupos.every((g) => falta(g) === 0);
        setHtml(body, html`<div class="stack sombra-pick">
          <p class="muted"><small>${aviso ? html`${aviso} ` : ''}Una sombra de Calidad <b class="sombra-q--${q.id}">${q.nombre}</b> conserva ${q.habilidades} ${q.habilidades === 1 ? 'habilidad' : 'habilidades'} (rasgos o acciones adicionales), ${q.acciones} ${q.acciones === 1 ? 'acción' : 'acciones'} y ${q.reacciones ? `${q.reacciones} reacción` : 'ninguna reacción'}. Lo demás se guarda con la criatura original: podrás elegirlo si sube de Calidad.</small></p>
          ${grupos.filter((g) => g.todas.length).map((g) => html`<fieldset class="choice-group">
            <legend>${g.nombre} <span class="badge ${falta(g) ? 'badge--warning' : 'badge--accent'}">${sel[g.id].size} / ${Math.min(g.max, g.todas.length)}</span></legend>
            ${g.max === 0 ? html`<p class="muted"><small>Su Calidad no conserva ${g.nombre.toLowerCase()}.</small></p>` : ''}
            ${g.todas.map((x) => {
              const on = sel[g.id].has(x.clave);
              const lleno = !on && falta(g) <= 0;
              return html`<label class="sombra-pick__opt ${on ? 'is-on' : ''} ${lleno ? 'is-off' : ''}">
                <input type="checkbox" data-g="${g.id}" value="${x.clave}" ${on ? raw('checked') : ''} ${lleno ? raw('disabled') : ''}>
                <span><span class="sombra-pick__t"><b>${x.name || 'Sin nombre'}</b> <small>${LISTA_TXT[x.lista]}</small></span><small>${recorte(x.text)}</small></span>
              </label>`;
            })}
          </fieldset>`)}
          ${multiataque ? html`<fieldset class="choice-group"><legend>Multiataque</legend>
            <label class="sombra-pick__opt ${multi ? 'is-on' : ''}"><input type="checkbox" data-multi ${multi ? raw('checked') : ''}>
              <span><span class="sombra-pick__t"><b>Conserva el multiataque</b> <small>no ocupa espacio de acción</small></span><small>${recorte(multiataque)}</small><small>Las reglas de la clase no lo dicen: márcalo sólo si tu DM lo permite.</small></span></label>
          </fieldset>` : ''}
          <div class="dialog__footer"><button type="button" class="btn btn--ghost" data-v="no">Más tarde</button>
            <button type="button" class="btn btn--primary" data-v="si" ${listo ? '' : raw('disabled')}>Guardar elección</button></div>
        </div>`);
      };
      draw();
      body.addEventListener('change', (e) => {
        if (e.target.matches('[data-multi]')) { multi = e.target.checked; draw(); body.querySelector('[data-multi]')?.focus(); return; }
        const cb = e.target.closest('input[data-g]');
        if (!cb) return;
        if (cb.checked) sel[cb.dataset.g].add(cb.value); else sel[cb.dataset.g].delete(cb.value);
        draw();
        body.querySelector(`input[value="${CSS.escape(cb.value)}"]`)?.focus();
      });
      body.addEventListener('click', (e) => {
        const v = e.target.closest('[data-v]')?.dataset.v;
        if (v === 'no') close(null);
        if (v === 'si') close({ elegidas: Object.fromEntries(grupos.map((g) => [g.id, [...sel[g.id]]])), multiataque: multiataque ? multi : undefined });
      });
    },
  });
}

/** Si la sombra tiene más capacidades de las que permite su Calidad, pide cuáles conserva. */
async function elegirCapacidadesUI(ed, id, opts = {}) {
  const comp = ed.character.companions.find((x) => x.id === id);
  if (!comp?.sombra) return;
  const r = await pedirCapacidades(comp, ed.character, opts);
  if (!r) return;
  const res = elegirCapacidadesSombra(ed.character, id, r.elegidas, r.multiataque);
  if (res.errors.length) return toast(res.errors.join(' '), { type: 'error' });
  ed.replace(res.character, { keepScroll: true, message: 'Capacidades de la sombra guardadas.' });
}
const elegirSiHaceFalta = (ed, id) => (capacidadesSombra(ed.character.companions.find((x) => x.id === id) ?? {}, ed.character).pendiente ? elegirCapacidadesUI(ed, id) : null);

/** Elevación de la Calidad: elige las sombras a sacrificar y la mejora. → { ids, atributo } o null */
function pedirElevacion(comp, op) {
  const sel = new Set();
  let atributo = '';
  const sig = op.siguiente;
  return openDialog({
    title: `⬆️ Subir calidad: ${comp.name}`,
    size: 'md',
    render(body, close) {
      const fila = (x, ok) => {
        const q = calidadSombra(x.sombra);
        const on = sel.has(x.id);
        const lleno = !on && sel.size >= op.necesarias;
        return html`<label class="sombra-pick__opt ${on ? 'is-on' : ''} ${!ok || lleno ? 'is-off' : ''}">
          <input type="checkbox" data-s="${x.id}" ${on ? raw('checked') : ''} ${!ok || lleno ? raw('disabled') : ''}>
          <span><span class="sombra-pick__t"><b>${x.name}</b> <span class="badge sombra-q sombra-q--${q.id}">${q.nombre}</span></span>${ok ? '' : html`<small>No sirve: hacen falta sombras ${op.q.nombre.toLowerCase()}s.</small>`}</span>
        </label>`;
      };
      const draw = () => {
        const listo = sel.size === op.necesarias && (!sig.mejora || atributo);
        setHtml(body, html`<div class="stack sombra-pick">
          <p class="sombra-q sombra-q--${op.q.id}"><strong>${op.q.nombre}</strong> → <strong class="sombra-q--${sig.id}">${sig.nombre}</strong>
            <span>PG ${op.q.pct} % → ${sig.pct} %</span><span>Habilidades ${sig.habilidades} · Acciones ${sig.acciones} · Reacciones ${sig.reacciones}</span></p>
          <p class="muted"><small>Sacrifica <b>${op.necesarias} sombras ${op.q.nombre.toLowerCase()}s</b>. Lleva 1 hora y se hace fuera de combate. <b>Las sombras sacrificadas desaparecen para siempre.</b></small></p>
          ${op.candidatas.length < op.necesarias ? html`<p class="callout callout--warning">Te faltan sombras: tienes ${op.candidatas.length} ${op.q.nombre.toLowerCase()}${op.candidatas.length === 1 ? '' : 's'} además de esta y hacen falta ${op.necesarias}.</p>` : ''}
          <fieldset class="choice-group"><legend>Sombras a sacrificar <span class="badge ${sel.size === op.necesarias ? 'badge--accent' : 'badge--warning'}">${sel.size} / ${op.necesarias}</span></legend>
            ${op.candidatas.length || op.otras.length ? html`${op.candidatas.map((x) => fila(x, true))}${op.otras.map((x) => fila(x, false))}` : html`<p class="muted">No tienes más sombras.</p>`}
          </fieldset>
          ${sig.mejora ? html`<div class="field"><label class="field__label" for="sb-attr">Mejora de Calidad: +${sig.mejora} a…</label>
            <select id="sb-attr" class="select" data-attr><option value="">Elige una característica</option>${ABILITY_KEYS.map((k) => html`<option value="${k}" ${atributo === k ? raw('selected') : ''}>${ABILITY_LABEL[k]}</option>`)}</select>
            <span class="field__hint">No puede pasar de ${sig.tope}.${sig.id === 'roja' ? ' Además, sus ataques se consideran mágicos.' : ''}</span></div>` : ''}
          <div class="dialog__footer"><button type="button" class="btn btn--ghost" data-v="no">Cancelar</button>
            <button type="button" class="btn btn--danger" data-v="si" ${listo ? '' : raw('disabled')}>Sacrificar y elevar</button></div>
        </div>`);
      };
      draw();
      body.addEventListener('change', (e) => {
        if (e.target.matches('[data-attr]')) { atributo = e.target.value; draw(); return; }
        const cb = e.target.closest('input[data-s]');
        if (!cb) return;
        if (cb.checked) sel.add(cb.dataset.s); else sel.delete(cb.dataset.s);
        draw();
        body.querySelector(`input[data-s="${CSS.escape(cb.dataset.s)}"]`)?.focus();
      });
      body.addEventListener('click', (e) => {
        const v = e.target.closest('[data-v]')?.dataset.v;
        if (v === 'no') close(null);
        if (v === 'si') close({ ids: [...sel], atributo });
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
    if (added.bond === 'sombra') await elegirSiHaceFalta(ed, added.id);
  },
  async 'comp-edit'(ed, el) {
    const current = ed.character.companions.find((x) => x.id === el.dataset.id);
    if (!current) return;
    const raw = await openCompanionEditor(structuredClone(current), { blood: ed.sheet.bloodSummoning, catalog: catalogFor(ed), groups: ed.sheet.creatureGroups, raceKey: ed.character.race?.key });
    if (!raw) return;
    const res = updateCompanion(ed.character, current.id, raw);
    if (res.errors.length) return toast(res.errors.join(' '), { type: 'error' });
    ed.replace(res.character, { keepScroll: true });
    if (raw.bond === 'sombra') await elegirSiHaceFalta(ed, current.id);
  },
  'sombra-elegir': (ed, el) => elegirCapacidadesUI(ed, el.dataset.id),
  async 'sombra-elevar'(ed, el) {
    const comp = ed.character.companions.find((x) => x.id === el.dataset.id);
    const op = comp && opcionesElevacion(ed.character, comp.id);
    if (!op?.siguiente) return;
    const r = await pedirElevacion(comp, op);
    if (!r) return;
    const res = elevarSombra(ed.character, comp.id, r.ids, r.atributo);
    if (res.errors.length) return toast(res.errors.join(' '), { type: 'error' });
    ed.replace(res.character, { keepScroll: true, message: `${comp.name} sube a Calidad ${op.siguiente.nombre}.` });
    // Con la nueva Calidad caben más capacidades: elige las que se suman.
    const { grupos } = capacidadesSombra(ed.character.companions.find((x) => x.id === comp.id), ed.character);
    if (grupos.some((g) => g.todas.length > g.elegidas.size && g.elegidas.size < g.max)) {
      await elegirCapacidadesUI(ed, comp.id, { titulo: `Nuevas capacidades: Calidad ${op.siguiente.nombre}`, aviso: 'Su nueva Calidad conserva más cosas.' });
    }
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
