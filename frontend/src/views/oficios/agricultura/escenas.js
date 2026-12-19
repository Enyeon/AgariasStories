// Ilustraciones del huerto (SVG, sin imágenes externas): cada parcela dibuja
// su planta según la fase (semilla, brote, creciendo, madura, marchita).
import { html } from '../../../ui/dom.js';
import { cultivo as cultivoDe } from '../../../domain/oficios/agricultura/datos.js';
import { faseDe } from '../../../domain/oficios/agricultura/huerto.js';

/**
 * Parcela con columna de goteo (2.64): la cerca, el caño inclinado con su
 * cántaro y las matas asomando por los agujeros (más grandes cuanto más
 * crecen; con fruto o color cuando están maduras).
 */
function columna(p, f, c) {
  const triple = p.torre > 1;
  const hoja = f === 'marchita' ? '#7a5a2a' : '#4a9a3a';
  const r = { vacia: 0, semilla: 1.6, brote: 3, creciendo: 4.5, madura: 5.5, marchita: 4 }[f] ?? 0;
  const huecos = [0, 1, 2, 3, 4];
  const filas = triple ? [-5, 0, 5] : [0];
  return html`<svg class="agr-plant agr-plant--${f} agr-plant--torre" viewBox="0 0 80 70" aria-hidden="true">
    <rect x="0" y="0" width="80" height="58" class="agr-torre__cerca"/>
    <path d="M0 14 H80 M0 36 H80" class="agr-torre__liston"/>
    <path d="M4 58 Q40 52 76 58 L76 70 L4 70 Z" class="agr-soil"/>
    <line x1="18" y1="64" x2="56" y2="12" stroke-width="${triple ? 15 : 10}" class="agr-torre__cano"/>
    <path d="M50 12 h12 l-2 -11 q-4 -4 -8 0 z" class="agr-torre__cantaro"/>
    ${r ? huecos.flatMap((k) => filas.map((o) => {
      const cx = 22 + k * 7.6 + o * 0.8;
      const cy = 58 - k * 10.4 + o * 0.6;
      return html`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(triple ? r * 0.8 : r).toFixed(1)}" fill="${f === 'madura' ? c?.color ?? hoja : hoja}"/>`;
    })) : ''}
    ${p.plaga ? html`<g class="agr-bug"><circle cx="54" cy="44" r="2.5"/><circle cx="25" cy="34" r="2"/></g>` : ''}
  </svg>`;
}

export function planta(p) {
  const f = faseDe(p);
  if (p.torre) return columna(p, f, cultivoDe(p.cultivo));
  const c = cultivoDe(p.cultivo);
  const fruto = c?.color ?? '#c0d060';
  const brillo = c?.brillo ?? '#fff';
  const hoja = f === 'marchita' ? '#7a5a2a' : '#4a9a3a';
  return html`<svg class="agr-plant agr-plant--${f}" viewBox="0 0 80 70" aria-hidden="true">
    <path d="M4 58 Q40 50 76 58 L76 70 L4 70 Z" class="agr-soil"/>
    <path d="M10 60 Q20 57 30 60 M44 61 Q54 58 64 61" class="agr-furrow"/>
    ${p.maleza ? html`<g class="agr-weed">${Array.from({ length: p.maleza }, (_, i) => html`<path d="M${14 + i * 22} 58 l-3 -8 M${14 + i * 22} 58 l2 -10 M${14 + i * 22} 58 l5 -7"/>`)}</g>` : ''}
    ${f === 'vacia' ? html`<path d="M28 57 Q40 52 52 57" class="agr-mound"/>` : ''}
    ${f === 'semilla' ? html`<path d="M28 57 Q40 50 52 57" class="agr-mound"/><circle cx="40" cy="54" r="2" fill="${fruto}"/>` : ''}
    ${f === 'brote' ? html`<path d="M40 57 L40 46" stroke="${hoja}" stroke-width="2.5"/><path d="M40 48 Q33 42 31 47 Q36 49 40 48 Z M40 47 Q47 41 49 46 Q44 48 40 47 Z" fill="${hoja}"/>` : ''}
    ${f === 'creciendo' ? html`<path d="M40 57 L40 30" stroke="${hoja}" stroke-width="3"/>
      <path d="M40 48 Q28 40 26 47 Q34 50 40 48 Z M40 40 Q52 32 54 39 Q46 42 40 40 Z M40 33 Q31 26 29 31 Q35 34 40 33 Z" fill="${hoja}"/>` : ''}
    ${f === 'madura' ? html`<path d="M40 57 L40 22" stroke="${hoja}" stroke-width="3"/>
      <path d="M40 48 Q26 40 24 47 Q33 50 40 48 Z M40 40 Q54 32 56 39 Q47 42 40 40 Z M40 32 Q29 24 27 29 Q34 33 40 32 Z" fill="${hoja}"/>
      <g class="agr-fruit"><circle cx="31" cy="38" r="4.5" fill="${fruto}"/><circle cx="50" cy="30" r="4.5" fill="${fruto}"/><circle cx="40" cy="20" r="5" fill="${fruto}"/>
      <circle cx="39" cy="18.5" r="1.5" fill="${brillo}"/><circle cx="49" cy="28.5" r="1.2" fill="${brillo}"/></g>` : ''}
    ${f === 'marchita' ? html`<path d="M40 57 Q40 44 30 40" stroke="${hoja}" stroke-width="3" fill="none"/><path d="M31 41 Q24 44 26 50 Q30 46 31 41 Z" fill="${hoja}"/>` : ''}
    ${p.plaga ? html`<g class="agr-bug"><circle cx="54" cy="44" r="2.5"/><circle cx="25" cy="34" r="2"/></g>` : ''}
  </svg>`;
}
