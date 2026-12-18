// Inventario en casillas (AgSt 1.98): el mismo aspecto que el inventario y la
// mochila de la ficha del PJ (sheet/equipment.js → .inv-*) para cualquier otro
// inventario de la página: carretas y almacenes de grupos y Alianzas, bolsas
// de los Oficios… Sólo pinta; cada vista decide qué hace al tocar una casilla.

import { html, raw } from '../../ui/dom.js';

/** Atributos data-* seguros para `casilla({ attrs })`: { al: 'cell', s: 'x1' } → data-al="cell" data-s="x1". */
export const datos = (obj) => Object.entries(obj).map(([k, v]) => `data-${k.replace(/[^a-z0-9-]/gi, '')}="${String(v).replace(/[&"<>]/g, (ch) => ({ '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' })[ch])}"`).join(' ');

const pct = (n, max) => Math.min(100, Math.round((n / Math.max(1, max)) * 100));

/**
 * Barra de casillas (como la de la ficha): `etiqueta` a la izquierda y un
 * medidor por cada tipo de casilla.
 * @param {{ etiqueta?: string, medidores: Array<{ icono: string, usadas: number, max: number, titulo?: string }>, aviso?: string }} o
 */
export function barraCasillas({ etiqueta = '', medidores = [], aviso = '' }) {
  const lleno = medidores.some((m) => m.usadas > m.max);
  return html`<div class="inv-slots ${lleno ? 'is-over' : ''}" role="group" aria-label="Casillas">
    ${etiqueta ? html`<span class="inv-slots__bag">${etiqueta}</span>` : ''}
    ${medidores.map((m) => html`<span class="inv-slots__meter" title="${m.titulo ?? ''}">${m.icono} ${m.usadas}/${m.max} <i><b data-pct="${pct(m.usadas, m.max)}" class="${m.usadas > m.max ? 'is-over' : ''}"></b></i></span>`)}
    ${aviso ? html`<small class="inv-slots__warn">${aviso}</small>` : ''}
  </div>`;
}

/**
 * Una casilla. `icono` puede ser un emoji o HTML (p. ej. la gema de un recurso).
 * Con `attrs` (atributos data-* ya escapados por el llamador) la casilla es un botón.
 */
export function casilla({ icono = '📦', cantidad = 1, nombre = '', titulo = '', sel = false, clase = '', marca = '', attrs = '', color = '' } = {}) {
  const dentro = html`<span class="inv-cell__icon" aria-hidden="true">${icono}</span>
    ${cantidad === '∞' ? html`<span class="inv-cell__qty is-inf" title="Infinito">∞</span>` : Number(cantidad) > 1 ? html`<span class="inv-cell__qty">${cantidad > 999 ? '999+' : cantidad}</span>` : ''}
    ${marca ? html`<span class="inv-cell__flag" aria-hidden="true">${marca}</span>` : ''}
    <span class="inv-cell__name">${nombre || '—'}</span>`;
  return html`<li class="inv-cell ${sel ? 'is-sel' : ''} ${clase}" ${color ? raw(`data-c="${color}"`) : ''}>
    ${attrs ? html`<button type="button" class="inv-cell__btn" ${raw(attrs)} aria-pressed="${sel}" title="${titulo || nombre}">${dentro}</button>`
      : html`<span class="inv-cell__btn" title="${titulo || nombre}">${dentro}</span>`}
  </li>`;
}

const vacia = () => html`<li class="inv-cell is-empty" aria-hidden="true"></li>`;

/**
 * Rejilla con huecos vacíos hasta la capacidad (como la ficha). Si la
 * capacidad es enorme, se muestran como mucho `maxVacias` huecos.
 */
export function rejillaCasillas({ titulo = '', celdas = [], cap = 0, usadas = celdas.length, clase = '', maxVacias = 24 }) {
  const vacias = Math.max(0, Math.min(maxVacias, cap - usadas));
  return html`<section class="inv-grid ${clase}">
    ${titulo ? html`<h4 class="inv-grid__title">${titulo} ${cap ? html`<small class="${usadas > cap ? 'is-over' : 'muted'}">${usadas}/${cap}</small>` : ''}</h4>` : ''}
    <ul class="inv-grid__cells" role="list">${celdas}${Array.from({ length: vacias }, vacia)}</ul>
  </section>`;
}

/** Ancho de las barras (sin estilos en línea en el HTML). */
export function pintarBarras(root) {
  for (const b of root.querySelectorAll('.inv-slots__meter b[data-pct]')) b.style.width = `${b.dataset.pct}%`;
}
