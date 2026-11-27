// Ilustraciones del huerto (SVG, sin imágenes externas): cada parcela dibuja
// su planta según la fase (semilla, brote, creciendo, madura, marchita).
import { html } from '../../../ui/dom.js';
import { cultivo as cultivoDe } from '../../../domain/oficios/agricultura/datos.js';
import { faseDe } from '../../../domain/oficios/agricultura/huerto.js';

export function planta(p) {
  const f = faseDe(p);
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
