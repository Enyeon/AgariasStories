// Editor de efectos del catálogo cerrado (domain/effects.js), reutilizable en
// rasgos personalizados y en el editor de contenido Homebrew.
//
// Uso: `effectsFieldset(effects)` dentro de un <form>, `bindEffectsEditor(form)`
// tras pintarlo y `readEffects(form)` al enviar. Lo que el usuario deje a
// medias se descarta al normalizar: nunca llega un efecto inválido al motor.

import { html, raw, setHtml } from '../../ui/dom.js';
import { listClasses } from '../../data/index.js';
import { ABILITY_KEYS, ABILITY_LABEL, SKILL_NAMES } from '../../domain/constants.js';
import {
  EFFECT_TYPES, PROFICIENCY_KINDS, BONUS_TARGETS, DAMAGE_TYPES, CONDITIONS, RESOURCES, SPEEDS_EXTRA, normalizeEffects,
} from '../../domain/effects.js';

const opt = (value, label, current) => html`<option value="${value}" ${String(value) === String(current ?? '') ? raw('selected') : ''}>${label}</option>`;

function valueField(e) {
  switch (e.type) {
    case 'competencia': {
      const kind = e.kind ?? 'habilidad';
      let value;
      if (kind === 'habilidad') value = html`<select class="select" data-ef="value" aria-label="Habilidad">${SKILL_NAMES.map((s) => opt(s, s, e.value))}</select>`;
      else if (kind === 'salvacion') value = html`<select class="select" data-ef="value" aria-label="Salvación">${ABILITY_KEYS.map((k) => opt(k, ABILITY_LABEL[k], e.value))}</select>`;
      else value = html`<input class="input" data-ef="value" maxlength="80" value="${e.value ?? ''}" placeholder="Nombre" aria-label="Competencia">`;
      return html`<select class="select" data-ef="kind" aria-label="Tipo de competencia">${Object.entries(PROFICIENCY_KINDS).map(([k, l]) => opt(k, l, kind))}</select>${value}`;
    }
    case 'pericia':
      return html`<input class="input input--num" type="number" min="1" max="6" data-ef="amount" value="${e.amount ?? 1}" aria-label="Cantidad">`;
    case 'bono':
      return html`<select class="select" data-ef="target" aria-label="Destino">${Object.entries(BONUS_TARGETS).map(([k, l]) => opt(k, l, e.target))}</select>
        <input class="input input--num" type="number" min="-30" max="30" data-ef="value" value="${e.value ?? 1}" aria-label="Valor">`;
    case 'resistencia':
    case 'inmunidad':
    case 'vulnerabilidad':
      return html`<select class="select" data-ef="value" aria-label="Tipo de daño">${DAMAGE_TYPES.map((d) => opt(d.key, `${d.label}${d.official ? '' : ' (Agarias)'}`, e.value))}</select>`;
    case 'inmunidad_condicion':
      return html`<select class="select" data-ef="value" aria-label="Condición">${CONDITIONS.map((c) => opt(c, c, e.value))}</select>`;
    case 'habilita':
      return html`<select class="select" data-ef="value" aria-label="Recurso">${Object.entries(RESOURCES).map(([k, l]) => opt(k, l, e.value))}</select>`;
    case 'medio_competencia':
      return html`<span class="muted">Sin datos: suma la mitad del bono a las pruebas sin competencia.</span>`;
    case 'conjuro_preparado':
      return html`<input class="input" type="text" maxlength="80" data-ef="value" value="${e.value ?? ''}" placeholder="Nombre del conjuro (como en el catálogo)" aria-label="Conjuro">`;
    case 'lista_conjuros':
      return html`<select class="select" data-ef="value" aria-label="Clase">${listClasses().map((c) => opt(c.claseName, c.nombre, e.value))}</select>`;
    case 'ca_sin_armadura': {
      const [a1, a2] = e.atributos ?? ['destreza'];
      const attr = (k, cur, label) => html`<select class="select" data-ef="${k}" aria-label="${label}">${k === 'attr2' ? opt('', '— Ninguno —', cur) : ''}${ABILITY_KEYS.map((x) => opt(x, ABILITY_LABEL[x], cur))}</select>`;
      return html`<span class="muted">10 +</span>${attr('attr1', a1 ?? 'destreza', 'Primer atributo')}<span class="muted">+</span>${attr('attr2', a2 ?? '', 'Segundo atributo')}
        <label class="row field__inline"><input type="checkbox" data-ef="escudo" ${e.escudo ? raw('checked') : ''}> Admite escudo</label>`;
    }
    case 'velocidad_extra':
      return html`<select class="select" data-ef="key" aria-label="Velocidad">${SPEEDS_EXTRA.map((x) => opt(x.key, x.label, e.key ?? 'fly'))}</select>
        <input class="input input--num" type="number" min="5" max="999" step="5" data-ef="value" value="${e.value ?? 30}" aria-label="Pies">`;
    case 'recurso': {
      const m = e.max ?? { valor: 3 };
      const kind = m.bc ? 'bc' : m.atributo ? 'atributo' : m.nivel ? 'nivel' : 'valor';
      const corto = e.corto === 'todo' ? 'todo' : e.corto?.valor ? 'uno' : e.corto?.atributo ? 'atributo' : 'nada';
      return html`<input class="input" data-ef="nombre" maxlength="60" value="${e.nombre ?? ''}" placeholder="Nombre (p. ej. Furia)" aria-label="Nombre del recurso">
        <select class="select" data-ef="maxKind" aria-label="Usos máximos">${opt('valor', 'Número fijo', kind)}${opt('bc', 'Bonificador de competencia', kind)}${opt('atributo', 'Mod. de atributo (mín. 1)', kind)}${opt('nivel', 'Nivel', kind)}</select>
        <input class="input input--num" type="number" min="1" max="99" data-ef="maxValor" value="${m.valor ?? 3}" aria-label="Número de usos">
        <select class="select" data-ef="maxAtributo" aria-label="Atributo">${ABILITY_KEYS.map((x) => opt(x, ABILITY_LABEL[x], m.atributo ?? 'sabiduria'))}</select>
        <select class="select" data-ef="corto" aria-label="Descanso corto">${opt('nada', 'Corto: no recupera', corto)}${opt('uno', 'Corto: recupera 1', corto)}${opt('atributo', 'Corto: recupera el mod. del atributo', corto)}${opt('todo', 'Corto: recupera todo', corto)}</select>`;
    }
    default:
      return '';
  }
}

function row(e) {
  return html`<div class="effect-row" data-effect-row>
    <select class="select" data-ef="type" aria-label="Tipo de efecto">${Object.entries(EFFECT_TYPES).map(([k, l]) => opt(k, l, e.type))}</select>
    <div class="effect-row__fields">${valueField(e)}</div>
    <button type="button" class="icon-btn" data-effect-remove aria-label="Quitar efecto">×</button>
  </div>`;
}

export function effectsFieldset(effects = [], { legend = 'Efectos automáticos (opcional)', hint = '' } = {}) {
  return html`<fieldset class="choice-group" data-effects>
    <legend>${legend}</legend>
    <p class="field__hint">${hint || 'Sólo lo que la ficha puede calcular sola. Todo lo demás descríbelo en el texto.'}</p>
    <div class="stack stack--sm" data-effect-list>${effects.map(row)}</div>
    <div><button type="button" class="btn btn--ghost btn--sm" data-effect-add>+ Añadir efecto</button></div>
  </fieldset>`;
}

function readRow(r) {
  const get = (k) => r.querySelector(`[data-ef="${k}"]`)?.value;
  const type = get('type');
  if (type === 'ca_sin_armadura') {
    return { type, atributos: [get('attr1'), get('attr2')].filter(Boolean), escudo: Boolean(r.querySelector('[data-ef="escudo"]')?.checked) };
  }
  if (type === 'recurso') {
    const kind = get('maxKind');
    const atributo = get('maxAtributo');
    const max = kind === 'bc' ? { bc: true } : kind === 'atributo' ? { atributo } : kind === 'nivel' ? { nivel: true } : { valor: Number(get('maxValor')) };
    const c = get('corto');
    const corto = c === 'todo' ? 'todo' : c === 'uno' ? { valor: 1 } : c === 'atributo' ? { atributo } : 'nada';
    return { type, nombre: get('nombre'), max, corto };
  }
  if (type === 'velocidad_extra') return { type, key: get('key') ?? 'fly', value: Number(get('value') ?? 30) };
  return { type, kind: get('kind'), value: get('value'), target: get('target'), amount: get('amount') };
}

export function readEffects(root) {
  const rows = [...root.querySelectorAll('[data-effect-row]')].map(readRow).map((e) => (
    e.type === 'bono' || e.type === 'pericia' ? { ...e, value: Number(e.value), amount: Number(e.amount) } : e));
  return normalizeEffects(rows);
}

/**
 * Activa los editores de efectos dentro de `root` (delegación: también sirve
 * para los que se añadan después, p. ej. dentro de filas nuevas).
 */
export function bindEffectsEditor(root) {
  if (!root || root.dataset.effectsBound) return;
  root.dataset.effectsBound = '1';
  root.addEventListener('click', (ev) => {
    const add = ev.target.closest('[data-effect-add]');
    if (add) {
      const list = add.closest('[data-effects]').querySelector('[data-effect-list]');
      list.insertAdjacentHTML('beforeend', String(row({ type: 'competencia', kind: 'habilidad' })));
      list.lastElementChild?.querySelector('select')?.focus();
    }
    const rm = ev.target.closest('[data-effect-remove]');
    if (rm) rm.closest('[data-effect-row]').remove();
  });
  root.addEventListener('change', (ev) => {
    const r = ev.target.closest('[data-effect-row]');
    if (!r || !['type', 'kind'].includes(ev.target.dataset.ef)) return;
    const e = readRow(r);
    if (ev.target.dataset.ef === 'type') { e.value = undefined; e.kind = undefined; }
    else e.value = undefined;
    setHtml(r.querySelector('.effect-row__fields'), valueField(e));
  });
}
