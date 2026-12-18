// La obra de la Construcción (AgSt 2.55): un muro a medio levantar, el
// banco de cantero, la artesa y el andamio. Lo que no tiene sale apagado.
// Sólo decorado: las acciones están en las secciones de abajo.
import { html, raw } from '../../../ui/dom.js';

/** → SVG. `tiene`: Set de estaciones; `sillares`, `vigas`, `baldes`: lo que hay en el Acopio. */
export function escenaObra({ tiene = new Set(), sillares = 0, vigas = 0, baldes = 0 } = {}) {
  const hiladas = [];
  // Un muro que crece con lo labrado (hasta 4 hiladas de 6).
  const n = Math.min(24, 6 + sillares);
  for (let i = 0; i < n; i += 1) {
    const fila = Math.floor(i / 6);
    const col = i % 6;
    const x = 238 + col * 44 + (fila % 2 ? 22 : 0);
    if (x > 238 + 5 * 44 + 1) continue;
    hiladas.push(`<rect class="con-e-sillar" x="${x}" y="${168 - fila * 24}" width="42" height="22" rx="2"/>`);
  }
  const pila = Math.min(5, vigas);
  const vigasSvg = Array.from({ length: pila }, (_, i) => `<rect class="con-e-viga" x="${70 + (i % 2) * 6}" y="${178 - i * 9}" width="120" height="8" rx="2"/>`).join('');
  return html`<svg class="con-escena" viewBox="0 0 640 210" role="img" aria-label="Tu obra: muro, banco de cantero, artesa y andamio">
    <rect class="con-e-cielo" x="0" y="0" width="640" height="190"/>
    <rect class="con-e-suelo" x="0" y="190" width="640" height="20"/>
    <g class="${tiene.has('andamio') ? '' : 'is-off'}">
      <line class="con-e-palo" x1="226" y1="40" x2="226" y2="190"/><line class="con-e-palo" x1="512" y1="40" x2="512" y2="190"/>
      <line class="con-e-tabla" x1="220" y1="96" x2="518" y2="96"/><line class="con-e-tabla" x1="220" y1="44" x2="518" y2="44"/>
      <line class="con-e-palo is-fino" x1="226" y1="96" x2="512" y2="44"/>
      <title>Andamio${tiene.has('andamio') ? '' : ' (no lo tienes)'}</title>
    </g>
    ${raw(hiladas.join(''))}
    <g class="${tiene.has('banco-cantero') ? '' : 'is-off'}" transform="translate(560 150)">
      <rect class="con-e-banco" x="0" y="0" width="64" height="14" rx="2"/><rect class="con-e-banco" x="6" y="14" width="8" height="26"/><rect class="con-e-banco" x="50" y="14" width="8" height="26"/>
      <rect class="con-e-sillar" x="16" y="-16" width="32" height="16" rx="2"/>
      <title>Banco de cantero${tiene.has('banco-cantero') ? '' : ' (no lo tienes)'}</title>
    </g>
    <g transform="translate(24 160)">
      <path class="con-e-artesa" d="M0 0 h46 l-6 30 h-34 z"/>
      <ellipse class="con-e-mezcla" cx="23" cy="3" rx="21" ry="4"/>
      <text class="con-e-txt" x="23" y="-8" text-anchor="middle">${baldes ? `🪣 ${baldes}` : ''}</text>
      <title>Artesa</title>
    </g>
    ${raw(vigasSvg)}
  </svg>`;
}
