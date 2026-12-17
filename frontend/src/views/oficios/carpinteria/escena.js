// El taller de la Carpintería (SVG, AgSt 2.51): el secadero con la madera
// apilada, los caballetes con la sierra, el banco de carpintero con la
// garlopa y el torno. Cada puesto es un botón (data-estacion). Sin estilos en
// línea (CSP): los colores van por clase y el torno gira desde carpinteria.css.
import { html } from '../../../ui/dom.js';
import { CARP as C } from '../../../domain/oficios/carpinteria/datos.js';

const ancho = (nombre, motivo) => Math.round(nombre.length * 5.8 + (motivo ? 26 : 14));

/** Un puesto del taller. `motivo`: por qué no se puede usar ('' si se puede). */
function puesto(id, sel, motivos, contenido, { x, y, w, h }) {
  const e = C.estaciones[id];
  const motivo = motivos[id] ?? '';
  const a = ancho(e.nombre, motivo);
  const cx = Math.max(a / 2 + 4, Math.min(720 - a / 2 - 4, x + w / 2));
  return html`<g class="car-est ${sel === id ? 'is-sel' : ''} ${motivo ? 'is-off' : ''}" data-estacion="${id}" role="button" tabindex="0"
      aria-pressed="${sel === id}" aria-label="${e.nombre}${motivo ? `: ${motivo}` : ''}">
    <title>${e.icono} ${e.nombre}${motivo ? ` — ${motivo}` : ` — ${e.texto}`}</title>
    <rect class="car-est__hit" x="${x}" y="${y}" width="${w}" height="${h}" rx="8"/>
    ${contenido}
    <g class="car-est__label" transform="translate(${cx} ${y + h - 6})"><rect x="${-a / 2}" y="-11" width="${a}" height="15" rx="7"/><text y="0" text-anchor="middle">${motivo ? '🔒 ' : ''}${e.nombre}</text></g>
  </g>`;
}

/** Troncos apilados en el secadero: tantos como pilas haya secándose (o de muestra). */
function pila(n, listos) {
  const total = Math.max(3, Math.min(9, n));
  return Array.from({ length: total }, (_, i) => {
    const fila = i < 4 ? 0 : i < 7 ? 1 : 2;
    const col = i < 4 ? i : i < 7 ? i - 4 : i - 7;
    const cx = 52 + col * 30 + fila * 15;
    const cy = 218 - fila * 26;
    return html`<g class="car-tronco ${i < listos ? 'is-seco' : ''} ${i >= n && n ? 'is-vacio' : ''}"><circle cx="${cx}" cy="${cy}" r="13"/><circle class="car-anillo" cx="${cx}" cy="${cy}" r="7"/><circle class="car-anillo" cx="${cx}" cy="${cy}" r="2.5"/></g>`;
  });
}

/** El taller. `secando`: pilas en el secadero; `listos`: cuántas ya están secas. */
export function escenaTaller({ sel = '', motivos = {}, secando = 0, listos = 0, obra = '' } = {}) {
  return html`<svg class="car-escena" viewBox="0 0 720 300" role="group" aria-label="Taller de carpintería: toca un puesto">
    <defs>
      <pattern id="car-tablas" width="48" height="300" patternUnits="userSpaceOnUse">
        <rect width="48" height="300" class="car-pared"/><line x1="47" y1="0" x2="47" y2="300" class="car-junta"/>
      </pattern>
    </defs>
    <rect width="720" height="300" fill="url(#car-tablas)"/>
    <rect class="car-suelo" x="0" y="236" width="720" height="64"/>
    ${[...Array(14).keys()].map((i) => html`<circle class="car-viruta" cx="${180 + i * 37}" cy="${246 + (i % 3) * 9}" r="${2 + (i % 2)}"/>`)}
    <!-- Herramientas colgadas -->
    <rect class="car-tablero" x="330" y="34" width="250" height="44" rx="4"/>
    <path class="car-herr" d="M350 44 l0 26 M346 44 l8 0"/><path class="car-herr" d="M378 42 q10 14 0 28"/><rect class="car-herr-r" x="402" y="46" width="44" height="8" rx="2"/><path class="car-herr" d="M470 44 l20 26 M490 44 l-20 26"/><rect class="car-herr-r" x="512" y="50" width="30" height="6" rx="2"/><path class="car-herr" d="M556 42 l0 30 M552 72 l8 0"/>
    <!-- Secadero -->
    ${puesto('secadero', sel, motivos, html`
      <path class="car-tejado" d="M24 120 L104 86 L184 120 Z"/>
      <line class="car-viga" x1="34" y1="120" x2="34" y2="232"/><line class="car-viga" x1="174" y1="120" x2="174" y2="232"/>
      ${pila(secando, listos)}`, { x: 18, y: 80, w: 172, h: 166 })}
    <!-- Caballetes con la sierra -->
    ${puesto('caballetes', sel, motivos, html`
      <path class="car-madera" d="M214 232 L232 186 L250 232 M300 232 L318 186 L336 232"/>
      <rect class="car-tabla" x="206" y="176" width="138" height="12" rx="2"/>
      <g class="car-sierra"><path class="car-hoja" d="M262 140 L330 140 L330 152 L262 160 Z"/><rect class="car-mango" x="330" y="134" width="16" height="22" rx="4"/></g>`, { x: 198, y: 96, w: 154, h: 150 })}
    <!-- Banco de carpintero -->
    ${puesto('banco', sel, motivos, html`
      <rect class="car-madera-r" x="372" y="170" width="200" height="16" rx="3"/>
      <rect class="car-madera-r" x="382" y="186" width="12" height="46"/><rect class="car-madera-r" x="550" y="186" width="12" height="46"/>
      <rect class="car-madera-r" x="382" y="214" width="180" height="8"/>
      <g class="car-garlopa" transform="translate(420 156)"><rect class="car-mango" x="0" y="4" width="46" height="12" rx="3"/><path class="car-hoja" d="M14 4 l8 -10 l6 0 l-4 10 Z"/></g>
      ${obra ? html`<text class="car-obra" x="512" y="164" text-anchor="middle">${obra}</text>` : html`<path class="car-tabla" d="M486 160 l56 0 l0 10 l-56 0 Z"/>`}`, { x: 364, y: 96, w: 216, h: 150 })}
    <!-- Torno -->
    ${puesto('torno', sel, motivos, html`
      <rect class="car-madera-r" x="598" y="196" width="104" height="10" rx="2"/>
      <rect class="car-madera-r" x="604" y="206" width="10" height="26"/><rect class="car-madera-r" x="686" y="206" width="10" height="26"/>
      <rect class="car-madera-r" x="604" y="160" width="14" height="36" rx="2"/><rect class="car-madera-r" x="684" y="166" width="12" height="30" rx="2"/>
      <g class="car-pieza"><rect x="618" y="172" width="66" height="14" rx="7"/><line x1="634" y1="172" x2="634" y2="186"/><line x1="652" y1="172" x2="652" y2="186"/><line x1="668" y1="172" x2="668" y2="186"/></g>
      <g transform="translate(611 140)"><g class="car-rueda"><circle r="16"/><line x1="-16" y1="0" x2="16" y2="0"/><line x1="0" y1="-16" x2="0" y2="16"/></g></g>`, { x: 590, y: 96, w: 120, h: 150 })}
  </svg>`;
}
