// Cómo se ven los bloques de un libro (AgSt 2.70). Lo usan el lector, la vista
// previa del editor y la versión para imprimir, así que se ven igual en todos.

import { html, raw, escapeHtml } from '../../ui/dom.js';
import { normalizarBloques, aRomano, VARIANTES_SISTEMA } from '../../domain/libros/bloques.js';

/** *cursiva* y **negrita** sobre texto ya escapado. */
export function inline(text) {
  const safe = escapeHtml(text ?? '')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>')
    .replace(/~~([^~\n]+)~~/g, '<s>$1</s>')
    .replace(/\n/g, '<br>');
  return raw(safe);
}

/** Color estable para el nombre de quien habla (sin depender del orden). */
export function colorHablante(nombre) {
  let h = 0;
  for (const ch of String(nombre)) h = (h * 31 + ch.codePointAt(0)) % 360;
  return `hsl(${h} 55% 68%)`;
}

/**
 * Una línea de un aviso del sistema:
 *   «[x] …» cumplido (✓) · «[-] …» fallido o cancelado (✗, tachado) · «[ ] …» pendiente
 *   termina en punto → objetivo (◆) · si no → rótulo («Objetivo actualizado»)
 */
function lineaSistema(l) {
  const marca = /^\[([ x-])\]\s*/i.exec(l)?.[1]?.toLowerCase();
  const txt = l.replace(/^\[[ x-]\]\s*/i, '');
  if (marca === 'x') return html`<li class="lib-sys__obj is-done"><span aria-hidden="true">✓</span> ${inline(txt)}<span class="visually-hidden"> (cumplido)</span></li>`;
  if (marca === '-') return html`<li class="lib-sys__obj is-failed"><span aria-hidden="true">✗</span> <s>${inline(txt)}</s><span class="visually-hidden"> (fallido)</span></li>`;
  if (marca === ' ') return html`<li class="lib-sys__obj"><span aria-hidden="true">◆</span> ${inline(txt)}</li>`;
  if (/[.!?…]$/.test(txt) || /^~~/.test(txt)) return html`<li class="lib-sys__obj"><span aria-hidden="true">◆</span> ${inline(txt)}</li>`;
  return html`<li class="lib-sys__label">${inline(txt)}</li>`;
}

/** Un bloque. `opts.editor`: muestra las notas (si el servidor las mandó, quien mira puede verlas). */
export function bloqueHtml(b, { editor = false } = {}) {
  switch (b.type) {
    case 'parrafo': return html`<p class="lib-p ${b.text.length <= 48 ? 'lib-p--corto' : ''}">${inline(b.text)}</p>`;
    case 'dialogo': return html`<p class="lib-dialogo" ${b.speaker ? raw(`style="--hablante:${colorHablante(b.speaker)}"`) : ''}>${b.speaker ? html`<span class="lib-dialogo__quien">${b.speaker}</span>` : ''}—${inline(b.text)}</p>`;
    case 'escena': return html`<h3 class="lib-escena">${inline(b.title)}</h3>`;
    case 'cita': return html`<blockquote class="lib-cita"><p>${inline(b.text)}</p>${b.author ? html`<footer>— ${b.author}</footer>` : ''}</blockquote>`;
    case 'separador': return b.espacio ? html`<div class="lib-espacio" aria-hidden="true"></div>` : html`<p class="lib-sep" aria-hidden="true">❦</p>`;
    case 'ritmo': return html`<div class="lib-ritmo">${b.lines.map((l) => html`<p>${inline(l)}</p>`)}</div>`;
    case 'sistema': {
      const v = VARIANTES_SISTEMA[b.variant ?? 1] ?? VARIANTES_SISTEMA[1];
      return html`<aside class="lib-sys lib-sys--v${b.variant ?? 1}" aria-label="${b.kicker || v.label}">
        ${b.kicker ? html`<p class="lib-sys__kicker">${(b.variant ?? 1) > 1 ? html`<span class="lib-sys__icon" aria-hidden="true">${v.icon}</span> ` : ''}${b.kicker}</p>` : ''}
        ${b.title ? html`<p class="lib-sys__title">${inline(b.title)}</p>` : ''}
        ${b.lines.length ? html`<ul class="lib-sys__lines">${b.lines.map(lineaSistema)}</ul>` : ''}
      </aside>`;
    }
    case 'revelacion': return html`<aside class="lib-rev" aria-label="${b.kicker || 'Revelación'}">
        ${b.kicker ? html`<p class="lib-rev__kicker">${b.kicker}</p>` : ''}
        ${b.title ? html`<p class="lib-rev__title">${inline(b.title)}</p>` : ''}
        ${b.lines.map((l) => html`<p class="lib-rev__line">${inline(l)}</p>`)}
      </aside>`;
    case 'imagen': return html`<figure class="lib-fig">
        ${b.imageId ? html`<div class="lib-fig__img is-loading" data-lib-img="${b.imageId}" role="img" aria-label="${b.caption || 'Ilustración'}"></div>`
          : html`<img class="lib-fig__img" src="${b.url}" alt="${b.caption || 'Ilustración'}" loading="lazy" referrerpolicy="no-referrer">`}
        ${b.caption || b.credit ? html`<figcaption>${b.caption ? inline(b.caption) : ''}${b.credit ? html` <span class="lib-fig__credit">${b.credit}</span>` : ''}</figcaption>` : ''}
      </figure>`;
    case 'nota': return editor ? html`<aside class="lib-nota"><span class="lib-nota__tag">🎲 Nota (sólo escritores)</span>${inline(b.text)}</aside>` : '';
    default: return '';
  }
}

export const bloquesHtml = (bloques, opts) => normalizarBloques(bloques).map((b) => bloqueHtml(b, opts));

export const numCapitulo = (c) => (c?.number ? `Capítulo ${aRomano(c.number)}` : 'Prólogo');
export const numParte = (p) => (p?.number ? `Parte ${aRomano(p.number)}` : '');

/** Encabezado de capítulo (y de parte) al empezar una sección que abre capítulo o parte. */
export function encabezadoHtml({ chapter, part, abreCapitulo, abreParte }) {
  if (!abreCapitulo && !abreParte) return '';
  return html`<header class="lib-cab">
    ${abreCapitulo ? html`<p class="lib-cab__num">${numCapitulo(chapter)}</p><h1 class="lib-cab__title">${chapter.title}</h1>${chapter.subtitle ? html`<p class="lib-cab__sub">${chapter.subtitle}</p>` : ''}` : ''}
    ${part && abreParte ? html`<p class="lib-cab__parte">${numParte(part)}</p><h2 class="lib-cab__ptitle">${part.title}</h2>${part.subtitle ? html`<p class="lib-cab__sub">${part.subtitle}</p>` : ''}` : ''}
    <p class="lib-sep" aria-hidden="true">❦</p>
  </header>`;
}

/** Carga las ilustraciones subidas (data-lib-img) de `root`. */
export async function cargarImagenes(root, libros, ref) {
  for (const el of root.querySelectorAll('[data-lib-img]')) {
    const id = el.dataset.libImg;
    libros.image(ref, id).then((img) => {
      if (!el.isConnected) return;
      el.classList.remove('is-loading');
      if (!img?.data) { el.classList.add('is-missing'); el.textContent = 'Ilustración no disponible'; return; }
      const im = document.createElement('img');
      im.src = img.data;
      im.alt = el.getAttribute('aria-label') ?? '';
      if (img.width && img.height) { im.width = img.width; im.height = img.height; }
      im.className = [...el.classList].filter((c) => c !== 'is-loading').join(' ');
      el.replaceWith(im);
    });
  }
}

/** Portada de un libro (o capítulo): imagen si hay, si no un diseño con color y ornamento. */
export const COLORES_PORTADA = { cuero: '#5b2b1f', bosque: '#1f3d2b', noche: '#1b2340', vino: '#4a1730', piedra: '#3a3a40', arena: '#6b5434' };

export function portadaHtml(book, { small = false } = {}) {
  const c = book.cover ?? {};
  const color = COLORES_PORTADA[c.color] ?? COLORES_PORTADA.cuero;
  return html`<div class="lib-cover ${small ? 'lib-cover--sm' : ''} ${c.imageId ? 'has-img' : ''}" style="--cover:${color}">
    ${c.imageId ? html`<div class="lib-cover__img" data-lib-img="${c.imageId}" role="img" aria-label="Portada"></div>` : ''}
    <div class="lib-cover__text">
      <span class="lib-cover__orn" aria-hidden="true">${c.ornament || '❦'}</span>
      <strong class="lib-cover__title">${book.title}</strong>
      ${book.subtitle ? html`<span class="lib-cover__sub">${book.subtitle}</span>` : ''}
    </div>
  </div>`;
}
