// Ciclotecnia (AgSt 2.12): «📘 Tu Guía», la Guía del Ciclotecnista de cada PJ.
// Muestra lo que el PJ descubrió probando: para qué sirve cada círculo y cómo
// funciona, las lecciones de sus fallos y los diseños que encontró.
import { html } from '../../../ui/dom.js';
import { CICLO, circuloDe } from '../../../domain/oficios/ciclotecnia/hoja.js';
import { EN_GUIA, sabeDe, disenosDe } from '../../../domain/oficios/ciclotecnia/saberes.js';
import { normalizarHoja } from '../../../domain/oficios/ciclotecnia/hoja.js';
import { dibujarHoja } from './dibujo.js';
import { esPersonajeDm } from '../../../domain/oficios/core/dm.js';

export function guiaHtml(character, saberes) {
  const dm = esPersonajeDm(character);
  const sabidos = EN_GUIA.filter((x) => sabeDe(character, saberes, x.id) === 'exito').length;
  const disenos = disenosDe(character, saberes);
  const grupos = CICLO.grupos.filter((g) => !g.soloDm);
  return html`<section class="cc-miguia" aria-label="Guía del Ciclotecnista">
    <div class="cc-guia__cab">
      <h3>📘 Guía del Ciclotecnista</h3>
      <p class="muted"><small>${dm ? '👑 Personaje DM: lo sabes todo.' : `Descubriste ${sabidos} de ${EN_GUIA.length}. Un trazo bien hecho que funciona te enseña cada cosa que usaste; un fallo que entiendes te enseña por qué falló.`}</small></p>
      <div class="ofi-bar"><span class="ofi-bar__fill" data-i="${Math.round((sabidos / EN_GUIA.length) * 100)}"></span></div>
    </div>
    <details class="cc-guia__energia" ${sabidos ? '' : 'open'}>
      <summary>⚡ Cómo circula la energía</summary>
      <ol class="ofi-steps">
        <li>Entra por un único ᛚ Canal enchufado al base y va primero a su centro.</li>
        <li>Cada círculo que la recibe la pasa a su centro, al primero de su línea y a lo que tiene dentro. Sobre una línea pasa de uno al siguiente, y el último la devuelve a su círculo.</li>
        <li>Cada llegada es una carga. Un círculo se activa cuando junta las que necesita.</li>
        <li>El Tema base se activa último, cuando la energía vuelve a él. Si no vuelve, el circuito queda abierto.</li>
      </ol>
    </details>
    ${grupos.map((g) => {
      const lista = EN_GUIA.filter((x) => x.clase === g.id);
      if (!lista.length) return '';
      return html`<div class="cc-guia__grupo"><h4>${g.nombre}</h4><div class="cc-guia__lista">${lista.map((x) => entrada(character, saberes, x))}</div></div>`;
    })}
    <div class="cc-guia__grupo">
      <h4>🏠 Diseños cotidianos <small class="muted">· los conoce todo el mundo: sin poder, para el día a día</small></h4>
      <div class="cc-guia__lista">${disenos.filter((t) => t.tipo === 'cotidiano').map(diseno)}</div>
    </div>
    <div class="cc-guia__grupo">
      <h4>✨ Diseños descubiertos <small class="muted">· ${disenos.filter((t) => t.tipo !== 'cotidiano').length}</small></h4>
      ${disenos.some((t) => t.tipo !== 'cotidiano') ? html`<div class="cc-guia__lista">${disenos.filter((t) => t.tipo !== 'cotidiano').map(diseno)}</div>`
        : html`<p class="muted"><small>Todavía ninguno. Hay diseños esperando a ser descubiertos —algunos dan poder—: cuando trazas uno bien, aparece aquí.</small></p>`}
    </div>
  </section>`;
}

function diseno(t) {
  const dib = dibujarHoja(normalizarHoja(t.hoja), { mini: true });
  return html`<article class="cc-guia__item cc-guia__diseno">
    <div class="cc-guia__mini">${dib.svg}</div>
    <div>
      <b>${t.nombre}</b>${t.forma ? html` <small class="muted">· forma ${t.forma} de ${t.formas}</small>` : ''}${t.incompleto ? html` <small class="muted">(incompleto)</small>` : ''}
      ${t.complejidad ? html`<span class="badge">${t.complejidad}</span>` : ''}
      <p><small>${t.efecto ?? t.proposito ?? 'Efecto desconocido.'}</small></p>
      ${t.nota && (t.forma || t.pieza) ? html`<p class="muted"><small>${t.nota}</small></p>` : ''}
      ${t.hoja.diagrama?.length ? html`<p class="muted"><small>🔗 Se diagrama con ${t.hoja.diagrama.length} círculo${t.hoja.diagrama.length === 1 ? '' : 's'} más: ${t.hoja.diagrama.map((d) => d.nombre ?? 'sin nombre').join(', ')}.</small></p>` : ''}
      ${t.lore ? html`<p class="muted cc-lore"><small>📜 ${t.lore}</small></p>` : ''}
      <button type="button" class="btn btn--ghost btn--sm" data-cc-diseno="${t.id}">📐 Llevar a la Mesa</button>
    </div>
  </article>`;
}

function entrada(character, saberes, x) {
  const via = sabeDe(character, saberes, x.id);
  const lecciones = saberes.circulos[x.id]?.lecciones ?? [];
  return html`<article class="cc-guia__item ${via ? `is-${via}` : 'is-no'}">
    <span class="cc-guia__k" lang="und-Runr">${x.k}</span>
    <div>
      <b>${x.nombre}</b>
      ${via === 'exito' ? html`<p>${x.para}</p><p class="muted"><small>${x.como}</small></p>`
        : via === 'fallo' ? html`<p class="muted"><small>Aún no sabes para qué sirve: lo sabrás cuando un trazo con él funcione.</small></p>`
          : html`<p class="muted"><small>???</small></p>`}
      ${lecciones.length ? html`<ul class="cc-guia__lecc">${lecciones.map((t) => html`<li>⚠️ ${t}</li>`)}</ul>` : ''}
    </div>
  </article>`;
}

/** «📘 Nuevo en tu Guía: …» tras un intento. */
export function aprendidoHtml(ids) {
  if (!ids?.length) return '';
  const nombres = ids.map((id) => {
    if (id.startsWith('diseno:')) return `el diseño «${CICLO.canon.find((t) => `diseno:${t.id}` === id)?.nombre ?? '?'}»`;
    const c = circuloDe(id);
    return c ? `${c.k} ${c.nombre}` : id;
  });
  return html`<p class="cc-aprendido">📘 Nuevo en tu Guía: ${nombres.join(', ')}.</p>`;
}
