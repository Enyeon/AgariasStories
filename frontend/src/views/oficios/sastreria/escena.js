// El taller de la Sastrería (SVG, AgSt 2.37): pared de tablas con estantes de
// rollos de tela, la rueca, el telar, la tina de tinte, la mesa de corte con
// su maniquí y el bastidor de costura. Cada puesto es un botón
// (data-estacion). Sin estilos en línea (CSP): los colores de las telas van
// por clase y la rueca gira desde sastreria.css.
import { html } from '../../../ui/dom.js';
import { SASTRE as S } from '../../../domain/oficios/sastreria/datos.js';

const ancho = (nombre, motivo) => Math.round(nombre.length * 5.8 + (motivo ? 26 : 14));

/** Un puesto del taller. `motivo`: por qué no se puede usar ('' si se puede). */
function puesto(id, sel, motivos, contenido, { x, y, w, h }) {
  const e = S.estaciones[id];
  const motivo = motivos[id] ?? '';
  // La etiqueta no se sale del dibujo.
  const a = ancho(e.nombre, motivo);
  const cx = Math.max(a / 2 + 4, Math.min(720 - a / 2 - 4, x + w / 2));
  return html`<g class="sas-est ${sel === id ? 'is-sel' : ''} ${motivo ? 'is-off' : ''}" data-estacion="${id}" role="button" tabindex="0"
      aria-pressed="${sel === id}" aria-label="${e.nombre}${motivo ? `: ${motivo}` : ''}">
    <title>${e.icono} ${e.nombre}${motivo ? ` — ${motivo}` : ` — ${e.texto}`}</title>
    <rect class="sas-est__hit" x="${x}" y="${y}" width="${w}" height="${h}" rx="8"/>
    ${contenido}
    <g class="sas-est__label" transform="translate(${cx} ${y + h - 6})"><rect x="${-a / 2}" y="-11" width="${a}" height="15" rx="7"/><text y="0" text-anchor="middle">${motivo ? '🔒 ' : ''}${e.nombre}</text></g>
  </g>`;
}

/** Rollos de tela en el estante: los colores de lo que hay en el Costurero (o de muestra). */
function rollos(colores) {
  const lista = (colores.length ? colores : ['natural', 'natural', 'natural']).slice(0, 9);
  return lista.map((c, i) => html`<g transform="translate(${44 + i * 70} 40)"><rect class="sas-rollo sas-c-${c}" x="0" y="0" width="54" height="18" rx="9"/><ellipse class="sas-rollo__punta" cx="54" cy="9" rx="4" ry="9"/></g>`);
}

/** El taller. `colores`: colores de las telas del Costurero (para los estantes). */
export function escenaTaller({ sel = '', motivos = {}, colores = [], prenda = null, tinte = null } = {}) {
  return html`<svg class="sas-escena" viewBox="0 0 720 300" role="group" aria-label="Taller de sastrería: toca un puesto">
    <defs>
      <pattern id="sas-tablas" width="40" height="300" patternUnits="userSpaceOnUse">
        <rect width="40" height="300" class="sas-tabla"/><line x1="39" y1="0" x2="39" y2="300" class="sas-junta"/>
      </pattern>
    </defs>
    <rect width="720" height="300" fill="url(#sas-tablas)"/>
    <rect class="sas-suelo" x="0" y="236" width="720" height="64"/>
    <rect class="sas-estante" x="30" y="58" width="660" height="6" rx="2"/>
    ${rollos(colores)}
    <!-- Rueca -->
    ${puesto('rueca', sel, motivos, html`
      <line class="sas-madera" x1="40" y1="232" x2="70" y2="150" /><line class="sas-madera" x1="120" y1="232" x2="90" y2="150"/>
      <g transform="translate(80 150)"><g class="sas-rueda">
        <circle class="sas-aro" r="40"/>${[0, 45, 90, 135].map((a) => html`<line class="sas-radio" x1="0" y1="-40" x2="0" y2="40" transform="rotate(${a})"/>`)}<circle class="sas-eje" r="5"/>
      </g></g>
      <line class="sas-hilo-l" x1="120" y1="150" x2="140" y2="118"/><circle class="sas-huso" cx="140" cy="116" r="5"/>`, { x: 26, y: 96, w: 130, h: 150 })}
    <!-- Telar -->
    ${puesto('telar', sel, motivos, html`
      <rect class="sas-madera-r" x="176" y="104" width="130" height="10" rx="2"/><rect class="sas-madera-r" x="176" y="200" width="130" height="10" rx="2"/>
      <rect class="sas-madera-r" x="176" y="104" width="10" height="128" rx="2"/><rect class="sas-madera-r" x="296" y="104" width="10" height="128" rx="2"/>
      ${Array.from({ length: 11 }, (_, i) => html`<line class="sas-urdimbre" x1="${192 + i * 10}" y1="114" x2="${192 + i * 10}" y2="200"/>`)}
      <rect class="sas-tejido" x="188" y="160" width="106" height="40"/>
      <path class="sas-lanzadera" d="M214 152 Q240 144 266 152 Q240 160 214 152 Z"/>`, { x: 166, y: 90, w: 150, h: 156 })}
    <!-- Tina de tinte -->
    ${puesto('tina', sel, motivos, html`
      <path class="sas-tina" d="M336 178 L346 232 L424 232 L434 178 Z"/>
      <ellipse class="sas-tinte ${tinte ? `sas-c-${tinte}` : ''}" cx="385" cy="178" rx="49" ry="10"/>
      <line class="sas-madera" x1="410" y1="120" x2="390" y2="182"/>
      <rect class="sas-tela-colgada ${tinte ? `sas-c-${tinte}` : ''}" x="352" y="112" width="26" height="46" rx="2"/>`, { x: 326, y: 96, w: 118, h: 150 })}
    <!-- Mesa de corte, con el maniquí -->
    ${puesto('mesa', sel, motivos, html`
      <rect class="sas-madera-r" x="458" y="190" width="120" height="10" rx="2"/>
      <rect class="sas-madera-r" x="466" y="200" width="8" height="34"/><rect class="sas-madera-r" x="562" y="200" width="8" height="34"/>
      <path class="sas-patron" d="M470 188 L500 172 L540 176 L566 188 Z"/>
      <g class="sas-tijeras" transform="translate(520 182) rotate(-20)"><circle cx="-10" cy="-4" r="4"/><circle cx="-10" cy="4" r="4"/><line x1="-6" y1="-3" x2="14" y2="3"/><line x1="-6" y1="3" x2="14" y2="-3"/></g>
      <g class="sas-maniqui ${prenda ? `sas-c-${prenda}` : ''}" transform="translate(596 112)">
        <circle cx="0" cy="0" r="9" class="sas-maniqui__cab"/><path class="sas-maniqui__cuerpo" d="M-18 12 Q0 4 18 12 L14 60 L-14 60 Z"/><line class="sas-madera" x1="0" y1="60" x2="0" y2="120"/>
      </g>`, { x: 450, y: 96, w: 162, h: 150 })}
    <!-- Bastidor de costura -->
    ${puesto('bastidor', sel, motivos, html`
      <line class="sas-madera" x1="666" y1="232" x2="666" y2="170"/>
      <circle class="sas-bastidor" cx="666" cy="148" r="30"/><circle class="sas-bastidor-tela" cx="666" cy="148" r="26"/>
      <path class="sas-puntadas" d="M646 148 l6 0 m4 0 l6 0 m4 0 l6 0 m4 0 l6 0"/>
      <line class="sas-aguja" x1="678" y1="128" x2="694" y2="112"/>`, { x: 616, y: 96, w: 98, h: 150 })}
  </svg>`;
}
