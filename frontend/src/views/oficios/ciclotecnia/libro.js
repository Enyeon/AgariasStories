// Ciclotecnia (AgSt 2.07): un grimorio abierto (Fracasos / Éxitos), en la
// Ciclotecnia y en la ficha («📖 Abrir Grimorio N»).
import { html } from '../../../ui/dom.js';
import { CICLO } from '../../../domain/oficios/ciclotecnia/hoja.js';
import { nombreGrimorio, PAGINAS } from '../../../domain/oficios/ciclotecnia/grimorio.js';
import { lugarTexto, costosDe } from '../../../domain/oficios/ciclotecnia/acciones.js';
import { paginaConEfecto, conocidoDe } from '../../../domain/oficios/ciclotecnia/descripcion.js';
import { dibujarHoja } from './dibujo.js';
import './ciclotecnia.css';

// 2.49: Éxitos primero.
const ORDEN = ['exito', 'fracaso'];
const SECC = { fracaso: 'Fracasos', exito: 'Éxitos' };
const nombreRes = (res) => (res.tipo === 'exito' ? '✅ Funciona' : res.tipo === 'oculto' ? 'No funciona' : `${CICLO.fallos[res.tipo]?.icono ?? ''} ${CICLO.fallos[res.tipo]?.nombre ?? res.tipo}`);

/**
 * opts = { seccion: 'fracaso'|'exito', idx, editable, otros: [{ n, nombre }], tinta (¿le alcanza para copiar?),
 *          soportes: [{ id, nombre, ok }] (2.22: pasar una página de Éxitos a un soporte),
 *          accion: la opción abierta de la Mesa de trabajo (2.49), dm: ¿puede escribir el efecto? }
 * La página sólo dice qué es; lo que se hace con ella está en la «🪵 Mesa de trabajo»
 * de abajo (2.49): cada botón abre sus campos.
 * Botones: data-cl-sec, data-cl-pag (±1), data-cl-accion, data-cl-mesa, data-cl-mover, data-cl-copiar,
 *          data-cl-guardar, data-cl-pasar, data-cl-quitar, data-cl-efecto-guardar
 */
export function libroHtml(g, { seccion = 'fracaso', idx = 0, editable = false, otros = [], tinta = false, soportes = [], accion = null, dm = false } = {}) {
  const de = (t) => g.paginas.filter((p) => p.tipo === t);
  const lista = de(seccion);
  const i = Math.max(0, Math.min(lista.length - 1, idx));
  const p = lista[i] ?? null;
  const numPag = p ? g.paginas.indexOf(p) + 1 : 0;
  // 2.44: si el diseño es conocido, la página dice qué hace (sin tocar lo guardado).
  const v = p ? paginaConEfecto(p) : null;
  const dib = p ? dibujarHoja(p.hoja, { culpable: p.res.culpable, mini: true }) : null;
  return html`<div class="cl-libro">
    <div class="cl-cintas" role="tablist" aria-label="Secciones del grimorio">
      ${ORDEN.map((t) => html`<button type="button" role="tab" class="cl-cinta cl-cinta--${t}" data-cl-sec="${t}" aria-selected="${t === seccion}">${SECC[t]} · ${de(t).length}</button>`)}
      <span class="cl-cuenta">${g.paginas.length} de ${PAGINAS} páginas</span>
    </div>
    ${p ? html`<div class="cl-abierto">
      <div class="cl-pag cl-pag--izq">
        <p class="cl-cab">${seccion === 'exito' ? 'Éxito' : 'Fracaso'} · página ${numPag}</p>
        <h3 class="cl-titulo">${v.nombre || (seccion === 'exito' ? 'Círculo sin nombre' : 'Intento sin nombre')}</h3>
        ${dib.svg}
        ${p.hoja.diagrama?.length ? html`<p class="muted"><small>🔗 Con ${p.hoja.diagrama.length} círculo${p.hoja.diagrama.length === 1 ? '' : 's'} diagramado${p.hoja.diagrama.length === 1 ? '' : 's'}: ${p.hoja.diagrama.map((d) => d.nombre ?? 'sin nombre').join(', ')}.</small></p>` : ''}
      </div>
      <div class="cl-pag cl-pag--der">
        <dl class="cl-datos">
          <dt>Fecha</dt><dd>Día ${p.dia}</dd>
          <dt>Resultado</dt><dd class="cl-res cl-res--${p.res.tipo}">${nombreRes(p.res)}</dd>
          ${p.res.culpable ? html`<dt>Culpable</dt><dd>${lugarTexto(p.hoja, p.res.culpable)}</dd>` : ''}
          ${v.res.texto || v.pendiente ? html`<dt>${p.res.tipo === 'exito' ? 'Qué hace' : 'Qué pasó'}</dt><dd>${v.res.texto}${v.pendiente ? html`<span class="cl-pendiente">⏳ ${v.pendiente}</span>` : ''}</dd>` : ''}
          <dt>Gasto</dt><dd>${p.gasto || '—'}</dd>
          ${p.de ? html`<dt>De</dt><dd>${p.de}</dd>` : ''}
          ${p.nota ? html`<dt>Notas del autor</dt><dd class="cl-nota">${p.nota}</dd>` : ''}
        </dl>
      </div>
    </div>
    <div class="cl-nav">
      <button type="button" class="icon-btn" data-cl-pag="-1" ${i > 0 ? '' : 'disabled'} aria-label="Página anterior">‹</button>
      <span>${SECC[seccion].slice(0, -1)} ${i + 1} de ${lista.length}</span>
      <button type="button" class="icon-btn" data-cl-pag="1" ${i < lista.length - 1 ? '' : 'disabled'} aria-label="Página siguiente">›</button>
    </div>
    ${editable ? mesaHtml(p, { seccion, otros, tinta, soportes, accion, dm }) : ''}` : html`<p class="cl-vacio">${seccion === 'exito' ? 'Todavía no anotaste ningún éxito.' : 'Todavía no anotaste ningún fracaso.'} Después de «Probar», toca «Anotar en el grimorio».</p>`}
  </div>`;
}

/** 2.49: lo que se puede hacer con la página, como sobre una mesa. */
function mesaHtml(p, { seccion, otros, tinta, soportes, accion, dm }) {
  const puedePasar = seccion === 'exito' && soportes.length > 0;
  const puedeEfecto = dm && p.tipo === 'exito' && p.res.tipo === 'exito' && !conocidoDe(p.hoja);
  const opciones = [
    { id: 'editar', icono: '✏️', texto: 'Editar', title: 'Cambiar el nombre y las notas del autor' },
    { id: 'mesa', icono: '🧭', texto: 'A la Mesa', title: 'Llevar este trazo a la hoja de borrador', directo: html`data-cl-mesa="${p.id}"` },
    ...(puedePasar ? [{ id: 'pasar', icono: '📜', texto: 'Pasar', title: 'Pasarla a un soporte (pergamino, tatuaje…)' }] : []),
    { id: 'mover', icono: '📚', texto: 'Mover', title: otros.length ? 'Pasarla a otro grimorio' : 'Con otro grimorio podrás mover páginas', off: !otros.length },
    { id: 'copiar', icono: '📄', texto: 'Copiar', title: otros.length ? 'Copiarla a otro grimorio' : 'Con otro grimorio podrás copiar páginas', off: !otros.length },
    ...(puedeEfecto ? [{ id: 'efecto', icono: '✍️', texto: 'Efecto (DM)', title: 'Escribir qué hace este diseño' }] : []),
    { id: 'quitar', icono: '🗑️', texto: 'Quitar', title: 'Arranca la página: se borra para siempre', directo: html`data-cl-quitar="${p.id}"`, peligro: true },
  ];
  const abierta = opciones.find((o) => o.id === accion && !o.directo && !o.off)?.id ?? null;
  return html`<section class="cl-mesa" aria-label="Mesa de trabajo">
    <p class="cl-mesa__titulo">🪵 Mesa de trabajo</p>
    <div class="cl-mesa__botones">
      ${opciones.map((o) => html`<button type="button" class="btn btn--ghost btn--sm ${o.peligro ? 'cl-quitar' : ''} ${abierta === o.id ? 'is-on' : ''}" ${o.directo ?? html`data-cl-accion="${o.id}" aria-expanded="${abierta === o.id}"`} title="${o.title}" ${o.off ? 'disabled' : ''}>${o.icono} ${o.texto}</button>`)}
    </div>
    ${abierta ? html`<div class="cl-mesa__panel">${panel(abierta, p, { otros, tinta, soportes })}</div>` : ''}
  </section>`;
}

function panel(id, p, { otros, tinta, soportes }) {
  const destino = html`<label class="cl-campo cl-campo--fila">A <select class="select select--sm" data-cl-destino>${otros.map((o) => html`<option value="${o.n ?? o}">${o.nombre ?? nombreGrimorio(o)}</option>`)}</select></label>`;
  switch (id) {
    case 'editar': return html`<label class="cl-campo">Nombre<input class="input input--sm" type="text" maxlength="80" value="${p.nombre}" data-cl-nombre></label>
      <label class="cl-campo">Notas del autor<textarea class="input input--sm" rows="3" maxlength="400" data-cl-nota>${p.nota}</textarea></label>
      <div class="row cl-acc"><button type="button" class="btn btn--gold btn--sm" data-cl-guardar="${p.id}">Guardar</button></div>`;
    case 'pasar': return html`<div class="row cl-acc">
      <label class="cl-campo cl-campo--fila">Pasar a <select class="select select--sm" data-cl-soporte>${soportes.map((s) => html`<option value="${s.id}" ${s.ok ? '' : 'disabled'}>${s.nombre}${s.ok ? '' : ' (no tienes)'}</option>`)}</select></label>
      <input class="input input--sm" type="text" maxlength="80" placeholder="Dónde (sólo lugar fijo)" aria-label="Dónde lo trazas, si es un lugar fijo" data-cl-lugar>
      <button type="button" class="btn btn--gold btn--sm" data-cl-pasar="${p.id}" title="Se copia sin tirada: gasta el soporte y la tinta, y va a tu inventario">Pasar (${costosDe(p.hoja).tinta} tinta)</button></div>`;
    case 'mover': return html`<div class="row cl-acc">${destino}
      <button type="button" class="btn btn--gold btn--sm" data-cl-mover="${p.id}" title="La página pasa al otro grimorio y aquí queda libre">Mover</button></div>`;
    case 'copiar': return html`<div class="row cl-acc">${destino}
      <button type="button" class="btn btn--gold btn--sm" data-cl-copiar="${p.id}" ${tinta ? '' : 'disabled'} title="Copiarla a mano gasta ${CICLO.grimorio.copiarTinta} de tinta arcana">Copiar (${CICLO.grimorio.copiarTinta} tinta)</button></div>`;
    case 'efecto': return html`<label class="cl-campo">Qué hace este diseño <small class="muted">(lo ve el jugador en la página y en los círculos que pase a un soporte)</small><textarea class="input input--sm" rows="3" maxlength="600" data-cl-efecto>${p.efecto ?? ''}</textarea></label>
      <div class="row cl-acc"><button type="button" class="btn btn--gold btn--sm" data-cl-efecto-guardar="${p.id}">Guardar efecto</button></div>`;
    default: return '';
  }
}
