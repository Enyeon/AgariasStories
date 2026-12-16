// Ciclotecnia (AgSt 2.12): «📘 Tu Guía», la Guía del Ciclotecnista de cada PJ.
// Muestra lo que el PJ descubrió probando: para qué sirve cada círculo y cómo
// funciona, las lecciones de sus fallos y los diseños que encontró.
import { FALTA_DIAGRAMAR } from '../../../domain/oficios/ciclotecnia/descripcion.js';
import { html } from '../../../ui/dom.js';
import { CICLO, circuloDe } from '../../../domain/oficios/ciclotecnia/hoja.js';
import { EN_GUIA, sabeDe, disenosDe, desbloqueado, descubiertos, guiasDe } from '../../../domain/oficios/ciclotecnia/saberes.js';
import { formatCp } from '../../../domain/money.js';
import { normalizarHoja } from '../../../domain/oficios/ciclotecnia/hoja.js';
import { dibujarHoja } from './dibujo.js';
import { esPersonajeDm } from '../../../domain/oficios/core/dm.js';

// 2.36: los diseños por complejidad (catálogo incluido).
const NIVELES = [['cotidiano', '🎁 Cotidianos'], ['simple', 'Simples'], ['semi-simple', 'Semi-simples'], ['media', 'Medios'], ['compleja', 'Complejos'], ['de genio', 'De genio'], ['', 'Otros secretos']];
const nivelDe = (t) => (t.tipo === 'cotidiano' ? 'cotidiano' : NIVELES.some(([k]) => k && k === t.complejidad) ? t.complejidad : '');
/** [[título, diseños]] por complejidad, sin grupos vacíos. */
export function gruposCanon(lista = CICLO.canon) {
  return NIVELES.map(([k, titulo]) => [titulo, lista.filter((t) => nivelDe(t) === k)]).filter(([, l]) => l.length);
}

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
    ${dm ? '' : maestroHtml(character, saberes)}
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
    ${dm ? html`<div class="cc-guia__grupo">
      <h4>✨ Todos los diseños <small class="muted">· ${disenos.length} · 👑 sólo el Personaje DM los ve aquí</small></h4>
      ${gruposCanon(disenos).map(([titulo, lista]) => html`<details class="cc-guia__nivel"><summary>${titulo} <small class="muted">(${lista.length})</small></summary>
        <div class="cc-guia__lista">${lista.map(diseno)}</div></details>`)}
    </div>` : html`<div class="cc-guia__grupo">
      <h4>✨ Diseños</h4>
      <p class="muted"><small>Los diseños están en tus grimorios: los cotidianos, en el 🎁 Grimorio de lo cotidiano; y cada diseño que descubres (${disenos.filter((t) => t.tipo !== 'cotidiano').length} de ${CICLO.canon.filter((t) => t.tipo !== 'cotidiano').length} hasta ahora) se escribe solo como página de Éxitos en tu grimorio. Hay diseños esperando a ser descubiertos —algunos dan poder—.</small></p>
    </div>`}
  </section>`;
}

// Los dibujos de los diseños no cambian: se hacen una vez (son cientos).
const MINIS = new Map();
function diseno(t) {
  if (!MINIS.has(t.id)) MINIS.set(t.id, dibujarHoja(normalizarHoja(t.hoja), { mini: true }));
  const dib = MINIS.get(t.id);
  return html`<article class="cc-guia__item cc-guia__diseno">
    <div class="cc-guia__mini">${dib.svg}</div>
    <div>
      <b>${t.nombre}</b>${t.forma ? html` <small class="muted">· forma ${t.forma} de ${t.formas}</small>` : ''}${t.incompleto ? html` <small class="muted">(incompleto)</small>` : ''}
      ${t.complejidad ? html`<span class="badge">${t.complejidad}</span>` : ''}
      <p><small>${t.efecto ?? t.proposito ?? 'Efecto desconocido.'}</small></p>
      ${t.faltaDiagramar ? html`<p class="cl-pendiente"><small>⏳ ${FALTA_DIAGRAMAR}</small></p>` : ''}
      ${t.nota && (t.forma || t.pieza) ? html`<p class="muted"><small>${t.nota}</small></p>` : ''}
      ${t.hoja.diagrama?.length ? html`<p class="muted"><small>🔗 Se diagrama con ${t.hoja.diagrama.length} círculo${t.hoja.diagrama.length === 1 ? '' : 's'} más: ${t.hoja.diagrama.map((d) => d.nombre ?? 'sin nombre').join(', ')}.</small></p>` : ''}
      ${t.lore ? html`<p class="muted cc-lore"><small>📜 ${t.lore}</small></p>` : ''}
      <button type="button" class="btn btn--ghost btn--sm" data-cc-diseno="${t.id}">📐 Llevar a la Mesa</button>
    </div>
  </article>`;
}

function entrada(character, saberes, x) {
  if (!desbloqueado(character, saberes, x.id)) {
    return html`<article class="cc-guia__item is-no is-oculto">
      <span class="cc-guia__k">🔒</span>
      <div><b>???</b><p class="muted"><small>Un círculo que todavía no ves: se revela cuando hayas descubierto ${x.requiere} diseños (llevas ${descubiertos(saberes)}).</small></p></div>
    </article>`;
  }
  const via = sabeDe(character, saberes, x.id);
  const deGuia = saberes.circulos[x.id]?.via === 'guia';
  const lecciones = saberes.circulos[x.id]?.lecciones ?? [];
  return html`<article class="cc-guia__item ${via ? `is-${via}` : 'is-no'}">
    <span class="cc-guia__k" lang="und-Runr">${x.k}</span>
    <div>
      <b>${x.nombre}</b>${deGuia ? html` <small class="badge" title="Lo aprendiste de una guía del Maestro">📗 guía</small>` : ''}${x.requiere ? html` <small class="badge" title="Se reveló al descubrir ${x.requiere} diseños">✨ revelado</small>` : ''}
      ${via === 'exito' ? html`<p>${x.para}</p><p class="muted"><small>${x.como}</small></p>`
        : via === 'fallo' ? html`<p class="muted"><small>Aún no sabes para qué sirve: lo sabrás cuando un trazo con él funcione.</small></p>`
          : html`<p class="muted"><small>???</small></p>`}
      ${lecciones.length ? html`<ul class="cc-guia__lecc">${lecciones.map((t) => html`<li>⚠️ ${t}</li>`)}</ul>` : ''}
    </div>
  </article>`;
}

/** 2.36: el Maestro que vende guías. */
function maestroHtml(character, saberes) {
  const M = CICLO.maestro;
  if (!M?.guias?.length) return '';
  const guias = guiasDe(character, saberes);
  const pendientes = guias.filter((g) => !g.comprada).length;
  return html`<details class="cc-maestro" ${saberes.guias.length ? '' : 'open'}>
    <summary>🧙 ${M.nombre} vende guías <small class="muted">· ${pendientes ? `${pendientes} por comprar` : 'las tienes todas'}</small></summary>
    <p class="muted"><small>${M.texto}</small></p>
    <div class="cc-maestro__lista">${guias.map((g) => html`<article class="cc-maestro__guia ${g.comprada ? 'is-comprada' : ''}">
      <div class="cc-maestro__cab"><b>📗 ${g.nombre}</b> <span class="badge">${g.comprada ? 'Comprada' : formatCp(g.precioCp)}</span></div>
      <p><small>${g.texto}</small></p>
      <p class="cc-maestro__runas" lang="und-Runr">${g.falta ? '🔒' : g.circulos.map((id) => circuloDe(id)?.k).join(' ')}</p>
      ${g.comprada ? '' : g.falta ? html`<p class="muted"><small>Habla de círculos que aún no ves: descubre ${g.falta} diseño${g.falta === 1 ? '' : 's'} más.</small></p>`
        : html`<button type="button" class="btn btn--gold btn--sm" data-cc-guia-comprar="${g.id}">Comprar${g.nuevos.length ? ` · enseña ${g.nuevos.length}` : ' · ya lo sabes todo'}</button>`}
    </article>`)}</div>
  </details>`;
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
