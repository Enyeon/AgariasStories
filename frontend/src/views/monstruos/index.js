// Manual de monstruos (AgSt 2.40): lista con búsqueda, filtros y ordenador, y
// la ficha completa de cada criatura. Se carga sólo al entrar (el bestiario
// pesa unos 700 KB).

import { html, setHtml, raw } from '../../ui/dom.js';
import datos from '../../data/bestiario/monstruos.json';
import {
  ORDENES, CATEGORIAS, TAMANOS, VALORES_VD, VD_MAX,
  ordenar, filtrar, grupoDe, tiposCon, vdTexto, esEpica, lineaTipo,
} from '../../domain/monstruos.js';
import { botinDe, pruebaDe, cdDespiece, minutosDe, precioTexto, BOTIN } from '../../domain/botin.js';
import { bloqueHtml, parrafos } from './bloque.js';

const CRIATURAS = datos.criaturas;
const POR_ID = new Map(CRIATURAS.map((c) => [c.id, c]));
const ORIGENES = [['todos', 'Todos'], ['Reglas básicas', 'Reglas básicas'], ['Agarias', 'Agarias']];

// El estado se conserva al entrar y salir de una ficha.
const estado = { texto: '', orden: 'nombre', categoria: 'todas', tipo: 'todos', tamano: 'todos', origen: 'todos', vdMin: 0, vdMax: VD_MAX };


function insignias(c) {
  return html`${c.origen === 'Agarias' ? html`<span class="badge badge--gold">Agarias</span>` : ''}
    ${c.unico ? html`<span class="badge">Única</span>` : ''}
    ${esEpica(c) ? html`<span class="badge badge--warning">Épica</span>` : ''}`;
}

function tarjeta(c) {
  return html`<a class="mon-card" href="/monstruos/${c.id}" data-link>
    <span class="mon-card__vd" title="Valor de desafío">VD ${vdTexto(c.vdNum)}</span>
    <span class="mon-card__body">
      <strong class="mon-card__name">${c.nombre}</strong>
      <span class="mon-card__meta">${lineaTipo(c)}</span>
      <span class="mon-card__stats">CA ${c.ca} · PG ${c.pg} ${insignias(c)}</span>
    </span>
  </a>`;
}

function lista() {
  const visibles = ordenar(filtrar(CRIATURAS, estado), estado.orden);
  if (!visibles.length) return html`<p class="muted">Ninguna criatura coincide con la búsqueda y los filtros.</p>`;
  const grupos = [];
  for (const c of visibles) {
    const g = grupoDe(c, estado.orden);
    if (!grupos.length || grupos.at(-1).g !== g) grupos.push({ g, items: [] });
    grupos.at(-1).items.push(c);
  }
  return html`<p class="muted mon-count" role="status">${visibles.length} de ${CRIATURAS.length} criaturas</p>
    ${grupos.map(({ g, items }) => html`<section class="mon-group">
      ${g ? html`<h2 class="mon-group__title">${g} <small class="muted">(${items.length})</small></h2>` : ''}
      <div class="mon-grid">${items.map(tarjeta)}</div>
    </section>`)}`;
}

function opcionesVd(sel) {
  return VALORES_VD.map((v) => html`<option value="${v}" ${v === sel ? raw('selected') : ''}>${vdTexto(v)}</option>`);
}

function controles() {
  const sel = (v, actual) => (v === actual ? raw('selected') : '');
  return html`<div class="mon-controls">
    <label class="field mon-field--search"><span class="field__label">Buscar</span>
      <input class="input" type="search" placeholder="Nombre, tipo, rasgo…" value="${estado.texto}" data-f="texto" aria-label="Buscar criaturas"></label>
    <label class="field"><span class="field__label">Ordenar por</span>
      <select class="select" data-f="orden">${ORDENES.map((o) => html`<option value="${o.id}" ${sel(o.id, estado.orden)}>${o.label}</option>`)}</select></label>
    <label class="field"><span class="field__label">Tipo</span>
      <select class="select" data-f="tipo"><option value="todos">Todos</option>${tiposCon(CRIATURAS).map(({ tipo, n }) => html`<option value="${tipo}" ${sel(tipo, estado.tipo)}>${tipo} (${n})</option>`)}</select></label>
    <label class="field"><span class="field__label">Tamaño</span>
      <select class="select" data-f="tamano"><option value="todos">Todos</option>${TAMANOS.map((t) => html`<option value="${t}" ${sel(t, estado.tamano)}>${t}</option>`)}</select></label>
    <div class="field mon-field--vd"><span class="field__label">Desafío</span>
      <span class="mon-vd">
        <select class="select" data-f="vdMin" aria-label="Desafío desde">${opcionesVd(estado.vdMin)}</select>
        <span aria-hidden="true">a</span>
        <select class="select" data-f="vdMax" aria-label="Desafío hasta">${opcionesVd(estado.vdMax)}</select>
      </span></div>
  </div>
  <div class="mon-chips">
    <div class="mon-chipgroup"><span class="field__label">Categoría</span><div class="chips" role="group" aria-label="Categoría">${['todas', ...CATEGORIAS].map((c) => html`<button type="button" class="chip-toggle ${estado.categoria === c ? 'is-on' : ''}" aria-pressed="${estado.categoria === c}" data-cat="${c}">${c === 'todas' ? 'Todas' : c}</button>`)}</div></div>
    <div class="mon-chipgroup"><span class="field__label">Origen</span><div class="chips" role="group" aria-label="Origen">${ORIGENES.map(([id, label]) => html`<button type="button" class="chip-toggle ${estado.origen === id ? 'is-on' : ''}" aria-pressed="${estado.origen === id}" data-origen="${id}">${label}</button>`)}</div></div>
    <button type="button" class="btn btn--ghost btn--sm" data-limpiar>Quitar filtros</button>
  </div>`;
}

function montarLista(page) {
  setHtml(page, html`
    <header class="page-header">
      <div><h1>Manual de monstruos</h1><p>Criaturas de las reglas básicas y de Agarias, con su bloque de estadísticas completo.</p></div>
    </header>
    <div data-controles>${controles()}</div>
    <div data-lista>${lista()}</div>
    <p class="mon-attrib muted">${datos.atribucion}</p>`);

  const refrescar = () => setHtml(page.querySelector('[data-lista]'), lista());
  const repintarControles = () => setHtml(page.querySelector('[data-controles]'), controles());

  page.addEventListener('input', (e) => {
    const f = e.target.dataset?.f;
    if (f !== 'texto') return;
    estado.texto = e.target.value;
    refrescar();
  });
  page.addEventListener('change', (e) => {
    const f = e.target.dataset?.f;
    if (!f || f === 'texto') return;
    estado[f] = f === 'vdMin' || f === 'vdMax' ? Number(e.target.value) : e.target.value;
    // Si el rango queda al revés, se acomoda el otro extremo.
    if (estado.vdMin > estado.vdMax) {
      if (f === 'vdMin') estado.vdMax = estado.vdMin; else estado.vdMin = estado.vdMax;
      repintarControles();
    }
    refrescar();
  });
  page.addEventListener('click', (e) => {
    const cat = e.target.closest('[data-cat]');
    const ori = e.target.closest('[data-origen]');
    if (e.target.closest('[data-limpiar]')) {
      Object.assign(estado, { texto: '', categoria: 'todas', tipo: 'todos', tamano: 'todos', origen: 'todos', vdMin: 0, vdMax: VD_MAX });
    } else if (cat) estado.categoria = cat.dataset.cat;
    else if (ori) estado.origen = ori.dataset.origen;
    else return;
    repintarControles();
    refrescar();
  });
}

/** El botín al derrotarla (2.67): un chip pequeño que se despliega con los 5 materiales. */
function botinHtml(c) {
  const items = botinDe(c);
  if (!items.length) return '';
  const { prueba, herramienta } = pruebaDe(c);
  const min = minutosDe(c);
  return html`<details class="mon-botin">
    <summary title="Lo que puede soltar al ser derrotada"><span aria-hidden="true">🎁</span> Botín</summary>
    <div class="mon-botin__panel">
      <ul class="mon-botin__lista">${items.map((b) => html`<li class="${b.especial ? 'is-especial' : ''}">
        <span class="mon-botin__icono" aria-hidden="true">${b.icono}</span>
        <span class="mon-botin__txt"><span><b>${b.nombre}${b.unidades ? ` ×${b.unidades}` : ''}</b>${b.especial ? html` <span class="badge badge--accent">única</span>` : ''}</span><small>${b.uso}</small></span>
        <span class="mon-botin__precio">${precioTexto(b.po)}</span>
      </li>`)}</ul>
      <p class="muted"><small>Despiece: ${prueba} CD ${cdDespiece(c)}, ${min >= 60 ? `${min / 60} h` : `${min} min`} por material${herramienta ? ` (ventaja con ${herramienta})` : ''}. ${BOTIN.despiece.resultado} Precios por unidad de calidad Común.</small></p>
    </div>
  </details>`;
}

function montarFicha(page, c) {
  setHtml(page, html`
    <p><a href="/monstruos" data-link>← Manual de monstruos</a></p>
    <article class="card mon-sheet">
      <header class="mon-sheet__head">
        <h1>${c.nombre}</h1>
        <p class="statblock__meta">${lineaTipo(c)}</p>
        <p class="mon-sheet__badges">${insignias(c)}<span class="badge">${c.categoria}</span>${c.origen === 'Agarias' ? '' : html`<span class="badge">${c.origen}</span>`}</p>
      </header>
      ${botinHtml(c)}
      ${c.descripcion ? html`<p class="mon-sheet__desc">${c.descripcion}</p>` : ''}
      ${bloqueHtml(c)}
      ${c.lore?.length ? html`<section class="mon-lore"><h2>Historia</h2>${c.lore.map((s) => html`<h3>${s.titulo}</h3>${parrafos(s.texto)}`)}</section>` : ''}
    </article>
    ${c.origen === 'Agarias'
    ? html`<p class="mon-attrib muted">Criatura propia de Agarias.</p>`
    : html`<p class="mon-attrib muted">${datos.atribucion}</p>`}`);
}

export function mountMonstruos(container, _ctx, id) {
  const page = document.createElement('section');
  page.className = 'page mon-page';
  container.append(page);
  if (id) {
    const c = POR_ID.get(id);
    if (c) montarFicha(page, c);
    else setHtml(page, html`<div class="empty-state"><h1>Criatura no encontrada</h1><p><a href="/monstruos" data-link>Volver al Manual de monstruos</a></p></div>`);
  } else {
    montarLista(page);
  }
  return null;
}
