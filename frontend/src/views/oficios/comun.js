// Piezas de interfaz compartidas por todos los Oficios: gemas, estrellas,
// lotes y tiradas. Ningún estilo en línea: los colores de los datos se pasan
// como variables CSS con aplicarColores() (CSSOM, compatible con la CSP).
import { html } from '../../ui/dom.js';
import { formatCp } from '../../domain/money.js';

/** Aplica `data-c` / `data-c2` como variables CSS --c / --c2 (y `data-i` como --i). */
export function aplicarColores(root) {
  for (const el of root.querySelectorAll('[data-c], [data-c2], [data-i]')) {
    if (el.dataset.c) el.style.setProperty('--c', el.dataset.c);
    if (el.dataset.c2) el.style.setProperty('--c2', el.dataset.c2);
    if (el.dataset.i) el.style.setProperty('--i', el.dataset.i);
  }
}

/** Gema / pepita de un recurso (SVG decorativo). */
export function gema(color = '#999', brillo = '#ddd', { size = 28, forma = 'mena' } = {}) {
  if (forma === 'pez') {
    return html`<svg class="ofi-gema" viewBox="0 0 32 32" width="${size}" height="${size}" aria-hidden="true">
      <path d="M4 16 Q12 6 22 11 L29 6 L27 16 L29 26 L22 21 Q12 26 4 16 Z" fill="${color}" stroke="${brillo}" stroke-width="1.2"/>
      <path d="M9 14 Q14 10 20 12" fill="none" stroke="${brillo}" stroke-width="1" opacity="0.6"/>
      <circle cx="9" cy="15" r="1.6" fill="#111"/><circle cx="8.6" cy="14.6" r="0.5" fill="#fff"/>
    </svg>`;
  }
  if (['hortaliza', 'cereal', 'fruta', 'hierba'].includes(forma)) {
    return html`<svg class="ofi-gema" viewBox="0 0 32 32" width="${size}" height="${size}" aria-hidden="true">
      <path d="M16 30 L16 14" stroke="#4a9a3a" stroke-width="2"/>
      <path d="M16 18 Q7 14 6 20 Q12 22 16 18 Z M16 15 Q25 9 26 15 Q20 18 16 15 Z" fill="#5aae3a"/>
      ${forma === 'cereal' ? html`<path d="M16 14 L16 3" stroke="${color}" stroke-width="2"/><path d="M13 6 l3 -2 l3 2 M13 9 l3 -2 l3 2 M13 12 l3 -2 l3 2" stroke="${color}" stroke-width="1.6" fill="none"/>`
        : forma === 'hierba' ? html`<path d="M16 13 Q10 6 13 2 Q17 6 16 13 Z M16 13 Q22 7 20 2 Q15 7 16 13 Z" fill="${color}" stroke="${brillo}" stroke-width="0.8"/>`
          : html`<circle cx="16" cy="10" r="7" fill="${color}" stroke="${brillo}" stroke-width="1"/><circle cx="13.5" cy="7.5" r="1.8" fill="${brillo}" opacity="0.8"/>`}
    </svg>`;
  }
  if (forma === 'marisco') {
    return html`<svg class="ofi-gema" viewBox="0 0 32 32" width="${size}" height="${size}" aria-hidden="true">
      <path d="M16 27 C6 27 3 18 6 11 C9 5 23 5 26 11 C29 18 26 27 16 27 Z" fill="${color}" stroke="${brillo}" stroke-width="1.2"/>
      <path d="M16 26 L16 8 M16 26 L10 9 M16 26 L22 9 M16 26 L6 14 M16 26 L26 14" stroke="${brillo}" stroke-width="0.9" opacity="0.7"/>
    </svg>`;
  }
  if (forma === 'gema' || forma === 'rareza' || forma === 'unico') {
    return html`<svg class="ofi-gema" viewBox="0 0 32 32" width="${size}" height="${size}" aria-hidden="true">
      <polygon points="16,2 28,11 23,29 9,29 4,11" fill="${color}" stroke="${brillo}" stroke-width="1.5"/>
      <polygon points="16,2 21,11 16,29 11,11" fill="${brillo}" opacity="0.35"/>
      <polygon points="4,11 28,11 16,15" fill="#fff" opacity="0.18"/>
    </svg>`;
  }
  return html`<svg class="ofi-gema" viewBox="0 0 32 32" width="${size}" height="${size}" aria-hidden="true">
    <path d="M6 20 L9 9 L19 5 L27 12 L26 23 L16 28 Z" fill="#4a4038" stroke="#2a221c" stroke-width="1"/>
    <path d="M10 12 L16 9 L18 14 L13 17 Z" fill="${color}"/>
    <path d="M18 18 L23 15 L24 21 L19 23 Z" fill="${color}"/>
    <path d="M11 20 L14 19 L14 23 Z" fill="${brillo}" opacity="0.8"/>
    <circle cx="15" cy="11" r="1.3" fill="${brillo}"/>
  </svg>`;
}

/** Estrellas de calidad (1–5). */
export function estrellas(n, { max = 5 } = {}) {
  const full = Math.max(0, Math.min(max, n));
  return html`<span class="ofi-stars" aria-label="${full} de ${max} estrellas">${'★'.repeat(full)}<span class="ofi-stars__off">${'★'.repeat(max - full)}</span></span>`;
}

/** Ficha de un lote: gema + cantidad + nombre + calidad. */
export function lote(l, def, { conValor = false } = {}) {
  const m = def.recurso?.(l.recurso);
  const cal = def.calidad(l.calidad);
  return html`<span class="ofi-lote ofi-q-${l.calidad}" data-c="${cal.color}">
    ${gema(m?.color, m?.brillo, { size: 22, forma: def.categoriaDe(l.recurso) })}
    <b>${l.n}×</b> ${def.nombreDe(l.recurso)} <small>${cal.nombre}</small>
    ${conValor ? html`<small class="ofi-lote__valor">${formatCp(def.valorCp(l.recurso, l.calidad) * l.n)}</small>` : ''}
  </span>`;
}

/** Tirada de d20 legible: dados, bono, total y CD. */
export function tirada(t, { titulo = '' } = {}) {
  if (!t) return '';
  const dadosTxt = t.dados.length > 1 ? html`<span class="ofi-roll__pair">${t.dados.join(' · ')}</span>` : '';
  const modo = t.modo === 'ventaja' ? 'Ventaja' : t.modo === 'desventaja' ? 'Desventaja' : '';
  const crit = t.natural === 20 ? ' is-crit' : t.natural === 1 ? ' is-fumble' : '';
  return html`<div class="ofi-roll ${t.exito ? 'is-ok' : 'is-ko'}${crit}">
    <span class="ofi-roll__die" aria-hidden="true"><svg viewBox="0 0 40 40" width="40" height="40"><polygon points="20,2 37,11 37,29 20,38 3,29 3,11" /><text x="20" y="25" text-anchor="middle">${t.natural}</text></svg></span>
    <span class="ofi-roll__txt">
      ${titulo ? html`<small>${titulo}</small>` : ''}
      <span>d20 <b>${t.natural}</b> ${t.bono >= 0 ? '+' : '−'} ${Math.abs(t.bono)} = <b>${t.total}</b> contra CD ${t.cd} ${dadosTxt}</span>
      ${modo ? html`<small class="ofi-roll__modo">${modo}</small>` : ''}
      ${t.inspirada ? html`<small class="ofi-roll__insp">✨ Inspiración: sacaste ${t.inspirada.natural} (${t.inspirada.total}) y repetiste</small>` : ''}
    </span>
    <span class="ofi-roll__res">${t.exito ? '✔' : '✘'}</span>
  </div>`;
}

export const signo = (n) => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);
export const horasTxt = (h) => `${h} ${h === 1 ? 'hora' : 'horas'}`;
