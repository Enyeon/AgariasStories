// Ciclotecnia (AgSt 2.10): cada círculo como componente individual.
//   · Ficha del círculo   su identidad (EX-01, IN-02…), tipo, lugar, nivel,
//                         lo que contiene y sus carreteras.
//   · Estructura          el árbol jerárquico completo; tocar una rama la enfoca.
//   · Conexiones          las carreteras, aparte de la jerarquía.
//   · Evaluación (DM)     qué dicen las reglas ocultas, sólo para el Personaje DM.
import { html } from '../../../ui/dom.js';
import { CICLO, circuloDe, claseDe, esDesconocido, etiquetaDe, enRuta, recorrer, rutaDe, nivelDe, ocupados, capacidadDe } from '../../../domain/oficios/ciclotecnia/hoja.js';

const LUGAR = { centro: 'en el centro de', linea: 'sobre la línea de', dentro: 'dentro de' };
const CLASE = { tema: 'Tema', externo: 'Externo', interno: 'Interno', auxiliar: 'Auxiliar' };
const k = (r) => JSON.stringify(r);

/** «EX-01 · Soporte» o «EX-01 · Externo desconocido». */
export function nombreComp(n) {
  if (!n) return 'Base';
  const def = circuloDe(n.c);
  return `${n.et ? `${n.et} · ` : ''}${def?.nombre ?? n.c}`;
}
const quienId = (hoja, id) => (id === 'base' ? 'Base' : etiquetaDe(enRuta(hoja, rutaDe(hoja, id) ?? [])));
const chip = (hoja, ruta) => {
  const n = ruta.length ? enRuta(hoja, ruta) : null;
  return html`<button type="button" class="cc-comp ${n && esDesconocido(n.c) ? 'is-desc' : ''}" data-cc-ir='${k(ruta)}' title="${nombreComp(n)}"><span lang="ja">${n ? circuloDe(n.c)?.k ?? '?' : circuloDe(hoja.base)?.k ?? '○'}</span>${n ? etiquetaDe(n) : 'Base'}</button>`;
};

/** Ficha del círculo enfocado. */
export function fichaCirculo(hoja, ruta) {
  const n = enRuta(hoja, ruta);
  if (!n) return '';
  const def = circuloDe(n.c);
  const desc = esDesconocido(n.c);
  const x = recorrer(hoja).find((y) => k(y.ruta) === k(ruta));
  const padreRuta = ruta.slice(0, x.lugar === 'centro' ? -1 : -2);
  const pos = Number.isInteger(ruta.at(-1)) ? `, posición ${ruta.at(-1) + 1}` : '';
  const hijos = (lugar) => (lugar === 'centro' ? (n.centro ? [[...ruta, 'centro']] : []) : (n[lugar] ?? []).map((_, i) => [...ruta, lugar, i]));
  const enl = (hoja.enlaces ?? []).map((e, i) => ({ ...e, i })).filter((e) => e.de === n.id || e.a === n.id);
  const cont = ocupados(n);
  return html`<section class="cc-ficha" aria-label="Ficha del círculo ${etiquetaDe(n)}">
    <h4><span class="cc-foco__k" lang="ja">${def?.k ?? '?'}</span> ${etiquetaDe(n)} <small class="muted">· ${desc ? `${CLASE[claseDe(n.c)]} de función desconocida` : def?.nombre ?? n.c}</small></h4>
    <dl class="cc-ficha__dl">
      <dt>Tipo</dt><dd>${CLASE[claseDe(n.c)] ?? claseDe(n.c)}${desc ? ' · ❔ función desconocida' : ''}</dd>
      <dt>Lugar</dt><dd>${LUGAR[x.lugar]} ${chip(hoja, padreRuta)}${pos}</dd>
      <dt>Nivel</dt><dd>${nivelDe(ruta)}${n.mejoras ? ` · ${'拡'.repeat(n.mejoras)} con Mejora` : ''}</dd>
      ${cont ? html`<dt>Contiene</dt><dd>${cont} de ${capacidadDe(n)}</dd>` : ''}
      ${hijos('centro').length ? html`<dt>Centro</dt><dd>${hijos('centro').map((r) => chip(hoja, r))} <small class="muted">(alcanza a todo lo de ${etiquetaDe(n)})</small></dd>` : ''}
      ${hijos('linea').length ? html`<dt>Sobre su línea</dt><dd class="cc-comps">${hijos('linea').map((r) => chip(hoja, r))}</dd>` : ''}
      ${hijos('dentro').length ? html`<dt>Dentro</dt><dd class="cc-comps">${hijos('dentro').map((r) => chip(hoja, r))}</dd>` : ''}
      <dt>Carreteras</dt><dd>${enl.length
        ? enl.map((e) => html`<span class="cc-cx">${circuloDe(e.tipo)?.k} ${e.de === n.id ? `→ ${quienId(hoja, e.a)}` : `← ${quienId(hoja, e.de)}`}</span> `)
        : hoja.conexionesDesconocidas ? html`<span class="muted">❔ desconocidas</span>` : html`<span class="muted">ninguna</span>`}</dd>
    </dl>
  </section>`;
}

/** Árbol jerárquico (no plano): cada círculo en su rama, con su lugar. */
export function arbolHtml(hoja, foco) {
  if (!hoja.base) return '';
  const rama = (n, ruta, lugar) => {
    const desc = esDesconocido(n.c);
    const sub = [
      ...(n.centro ? [[n.centro, [...ruta, 'centro'], 'centro']] : []),
      ...(n.linea ?? []).map((y, i) => [y, [...ruta, 'linea', i], 'linea']),
      ...(n.dentro ?? []).map((y, i) => [y, [...ruta, 'dentro', i], 'dentro']),
    ];
    return html`<li><button type="button" class="cc-arbol__n ${foco && k(foco) === k(ruta) ? 'is-foco' : ''} ${desc ? 'is-desc' : ''}" data-cc-ir='${k(ruta)}'><small class="muted">${{ centro: '◎', linea: '◯', dentro: '·' }[lugar]}</small> <b>${etiquetaDe(n)}</b> <span lang="ja">${circuloDe(n.c)?.k ?? '?'}</span> <small class="muted">${desc ? 'desconocido' : circuloDe(n.c)?.nombre}</small></button>${sub.length ? html`<ul>${sub.map(([y, r, l]) => rama(y, r, l))}</ul>` : ''}</li>`;
  };
  const top = [
    ...(hoja.centro ? [[hoja.centro, ['centro'], 'centro']] : []),
    ...hoja.linea.map((y, i) => [y, ['linea', i], 'linea']),
    ...hoja.dentro.map((y, i) => [y, ['dentro', i], 'dentro']),
  ];
  return html`<details class="cc-arbol" ${top.length > 5 ? 'open' : ''}>
    <summary>🌳 Estructura <small class="muted">· ◎ centro · ◯ sobre la línea · dentro</small></summary>
    <ul><li><span class="cc-arbol__base"><b>Base</b> <span lang="ja">${circuloDe(hoja.base)?.k}</span> <small class="muted">${circuloDe(hoja.base)?.nombre}${hoja.mejoras ? ` ${'拡'.repeat(hoja.mejoras)}` : ''}</small></span>${top.length ? html`<ul>${top.map(([y, r, l]) => rama(y, r, l))}</ul>` : ''}</li></ul>
  </details>`;
}

/** Las carreteras, aparte de la jerarquía. */
export function conexionesHtml(hoja, { dm = false } = {}) {
  if (!hoja.base) return '';
  const enl = hoja.enlaces ?? [];
  return html`<div class="cc-conexiones">
    <p class="cc-lupa__tit">🛣️ Conexiones <small class="muted">· ${enl.length} carretera${enl.length === 1 ? '' : 's'}</small></p>
    ${enl.length ? html`<ul class="cc-cxs">${enl.map((e, i) => html`<li><button type="button" class="cc-cx" data-cc-enlace="${i}"><span lang="ja">${circuloDe(e.tipo)?.k}</span> ${quienId(hoja, e.de)} → ${quienId(hoja, e.a)} <small class="muted">${circuloDe(e.tipo)?.nombre}</small></button></li>`)}</ul>` : ''}
    ${hoja.conexionesDesconocidas ? html`<p class="ofi-warn">❔ Este trazo tiene conexiones que existen pero no se conocen. No se inventan: lo que dependa de ellas queda sin confirmar.</p>` : ''}
    ${dm ? html`<button type="button" class="btn btn--ghost btn--sm" data-cc-cxdesc aria-pressed="${hoja.conexionesDesconocidas}">${hoja.conexionesDesconocidas ? 'Quitar «conexiones desconocidas»' : 'Marcar «conexiones desconocidas»'}</button>` : ''}
  </div>`;
}

/** Lo que dicen las reglas ocultas (sólo el Personaje DM lo ve). */
export function evaluacionDm(hoja, ev) {
  if (!hoja.base) return '';
  const F = CICLO.fallos;
  const titulo = ev.estado === 'estable' ? '✅ Estable' : ev.estado === 'fallo' ? `${F[ev.tipo]?.icono ?? ''} ${F[ev.tipo]?.nombre ?? ev.tipo} (${ev.regla})` : `${F[ev.estado]?.icono ?? ''} ${F[ev.estado]?.nombre ?? ev.estado}${ev.regla ? ` (${ev.regla})` : ''}`;
  const culpa = ev.culpable && ev.culpable[0] !== 'enlace' ? enRuta(hoja, ev.culpable) : null;
  return html`<details class="cc-eval">
    <summary>🎲 Evaluación (DM) · ${titulo}</summary>
    ${culpa ? html`<p>Culpable: ${chip(hoja, ev.culpable)}</p>` : ''}
    ${ev.canon ? html`<p>Coincide con el trazo canon <b>${ev.canon.nombre}</b>${ev.canon.proposito ? html`. Propósito conocido: ${ev.canon.proposito}` : ''}</p>` : ''}
    ${ev.desconocidos?.length ? html`<p>❔ ${ev.desconocidos.length} círculo${ev.desconocidos.length === 1 ? '' : 's'} de función desconocida.</p>` : ''}
    ${ev.dependencias?.length ? html`<p>Sin confirmar (dependen de lo desconocido):</p><ul>${ev.dependencias.map((d) => html`<li><b>${d.regla}</b> · ${d.texto}</li>`)}</ul>` : ''}
    ${ev.estado === 'indeterminado' ? html`<p class="muted"><small>Ninguna regla conocida se rompe, pero no se puede afirmar que funcione: depende de lo desconocido. Al probarlo no da objeto: te llega un aviso para decidir.</small></p>` : ''}
  </details>`;
}
