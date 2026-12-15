// Ciclotecnia (AgSt 2.07): un grimorio abierto (Fracasos / Éxitos), en la
// Ciclotecnia y en la ficha («📖 Abrir Grimorio N»).
import { html } from '../../../ui/dom.js';
import { CICLO } from '../../../domain/oficios/ciclotecnia/hoja.js';
import { nombreGrimorio, PAGINAS } from '../../../domain/oficios/ciclotecnia/grimorio.js';
import { lugarTexto, costosDe } from '../../../domain/oficios/ciclotecnia/acciones.js';
import { paginaConEfecto } from '../../../domain/oficios/ciclotecnia/descripcion.js';
import { dibujarHoja } from './dibujo.js';
import './ciclotecnia.css';

const SECC = { fracaso: 'Fracasos', exito: 'Éxitos' };
const nombreRes = (res) => (res.tipo === 'exito' ? '✅ Funciona' : res.tipo === 'oculto' ? 'No funciona' : `${CICLO.fallos[res.tipo]?.icono ?? ''} ${CICLO.fallos[res.tipo]?.nombre ?? res.tipo}`);

/**
 * opts = { seccion: 'fracaso'|'exito', idx, editable, otros: [{ n, nombre }], tinta (¿le alcanza para copiar?),
 *          soportes: [{ id, nombre, ok }] (2.22: pasar una página de Éxitos a un soporte) }
 * Botones: data-cl-sec, data-cl-pag (±1), data-cl-mesa, data-cl-mover, data-cl-copiar, data-cl-guardar
 */
export function libroHtml(g, { seccion = 'fracaso', idx = 0, editable = false, otros = [], tinta = false, soportes = [] } = {}) {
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
      ${['fracaso', 'exito'].map((t) => html`<button type="button" role="tab" class="cl-cinta cl-cinta--${t}" data-cl-sec="${t}" aria-selected="${t === seccion}">${SECC[t]} · ${de(t).length}</button>`)}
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
          ${v.res.texto ? html`<dt>Qué pasó</dt><dd>${v.res.texto}</dd>` : ''}
          <dt>Gasto</dt><dd>${p.gasto || '—'}</dd>
          ${p.de ? html`<dt>De</dt><dd>${p.de}</dd>` : ''}
        </dl>
        ${editable ? html`<label class="cl-campo">Nombre<input class="input input--sm" type="text" maxlength="80" value="${p.nombre}" data-cl-nombre></label>
          <label class="cl-campo">Notas del autor<textarea class="input input--sm" rows="3" maxlength="400" data-cl-nota>${p.nota}</textarea></label>
          <div class="row cl-acc">
            <button type="button" class="btn btn--ghost btn--sm" data-cl-guardar="${p.id}">Guardar notas</button>
            <button type="button" class="btn btn--ghost btn--sm" data-cl-mesa="${p.id}">Llevar a la Mesa</button>
            <button type="button" class="btn btn--ghost btn--sm cl-quitar" data-cl-quitar="${p.id}" title="Arranca la página: se borra para siempre">🗑️ Quitar</button>
          </div>
          ${seccion === 'exito' && soportes.length ? html`<div class="row cl-acc">
            <label class="cl-campo cl-campo--fila">📜 Pasar a <select class="select select--sm" data-cl-soporte>${soportes.map((s) => html`<option value="${s.id}" ${s.ok ? '' : 'disabled'}>${s.nombre}${s.ok ? '' : ' (no tienes)'}</option>`)}</select></label>
            <input class="input input--sm" type="text" maxlength="80" placeholder="Dónde (sólo lugar fijo)" aria-label="Dónde lo trazas, si es un lugar fijo" data-cl-lugar>
            <button type="button" class="btn btn--gold btn--sm" data-cl-pasar="${p.id}" title="Se copia sin tirada: gasta el soporte y la tinta, y va a tu inventario">Pasar (${costosDe(p.hoja).tinta} tinta)</button>
          </div>` : ''}
          ${otros.length ? html`<div class="row cl-acc">
            <label class="cl-campo cl-campo--fila">A <select class="select select--sm" data-cl-destino>${otros.map((o) => html`<option value="${o.n ?? o}">${o.nombre ?? nombreGrimorio(o)}</option>`)}</select></label>
            <button type="button" class="btn btn--ghost btn--sm" data-cl-mover="${p.id}" title="La página pasa al otro grimorio y aquí queda libre">Mover</button>
            <button type="button" class="btn btn--ghost btn--sm" data-cl-copiar="${p.id}" ${tinta ? '' : 'disabled'} title="Copiarla a mano gasta ${CICLO.grimorio.copiarTinta} de tinta arcana">Copiar (${CICLO.grimorio.copiarTinta} tinta)</button>
          </div>` : html`<p class="muted"><small>Con otro grimorio podrás mover o copiar páginas.</small></p>`}`
        : html`${p.nota ? html`<p class="cl-nota">${p.nota}</p>` : ''}`}
      </div>
    </div>
    <div class="cl-nav">
      <button type="button" class="icon-btn" data-cl-pag="-1" ${i > 0 ? '' : 'disabled'} aria-label="Página anterior">‹</button>
      <span>${SECC[seccion].slice(0, -1)} ${i + 1} de ${lista.length}</span>
      <button type="button" class="icon-btn" data-cl-pag="1" ${i < lista.length - 1 ? '' : 'disabled'} aria-label="Página siguiente">›</button>
    </div>` : html`<p class="cl-vacio">${seccion === 'exito' ? 'Todavía no anotaste ningún éxito.' : 'Todavía no anotaste ningún fracaso.'} Después de «Probar», toca «Anotar en el grimorio».</p>`}
  </div>`;
}
