// La cocina medieval del Cocinero (SVG): muro de piedra, vigas con ristras,
// el hogar con su caldero, la olla y el espetón, el brasero de fuego alto,
// la sartén, la plancha, el horno de barro, el ahumadero y la mesa de
// trabajo, la prensa, el barril y el alambique (2.33), con los montones de carbón y leña. Cada puesto es un botón
// (data-tecnica): tocarlo filtra las recetas de esa técnica.
// La fogata es otra escena: un campamento de noche.
// Sin estilos en línea (CSP): las llamas se animan desde oficios.css.
import { html } from '../../../ui/dom.js';
import { COCINA as C } from '../../../domain/oficios/cocinero/datos.js';

/** Llamas animadas en (x, y) con un ancho. */
const llamas = (x, y, w = 40, n = 3) => html`<g class="coc-llamas" transform="translate(${x} ${y})" aria-hidden="true">
  ${Array.from({ length: n }, (_, i) => {
    const dx = (i - (n - 1) / 2) * (w / n);
    const h = 18 + ((i * 7) % 10);
    return html`<path class="coc-llama" d="M${dx - 7} 0 Q${dx - 6} ${-h * 0.6} ${dx} ${-h} Q${dx + 6} ${-h * 0.6} ${dx + 7} 0 Z"/>`;
  })}
  ${Array.from({ length: n }, (_, i) => {
    const dx = (i - (n - 1) / 2) * (w / n);
    return html`<path class="coc-llama coc-llama--in" d="M${dx - 3} 0 Q${dx - 3} -6 ${dx} -10 Q${dx + 3} -6 ${dx + 3} 0 Z"/>`;
  })}
</g>`;

const humo = (x, y) => html`<g class="coc-humo" transform="translate(${x} ${y})" aria-hidden="true">
  <circle cx="0" cy="0" r="6"/><circle cx="4" cy="-8" r="8"/><circle cx="-2" cy="-18" r="9"/>
</g>`;

/** Ancho de la etiqueta de un puesto según su texto. */
const ancho = (nombre, motivo) => Math.round(nombre.length * 5.6 + (motivo ? 26 : 14));

/**
 * Un puesto de la cocina. `motivo`: por qué no se puede ('' si se puede).
 * `sel`: la técnica elegida.
 */
function puesto(id, sel, motivos, contenido, { x, y, w, h }) {
  const t = C.tecnicas[id];
  const motivo = motivos[id] ?? '';
  return html`<g class="coc-est ${sel === id ? 'is-sel' : ''} ${motivo ? 'is-off' : ''}" data-tecnica="${id}" role="button" tabindex="0"
      aria-pressed="${sel === id}" aria-label="${t.nombre}${motivo ? `: ${motivo}` : ''}">
    <title>${t.icono} ${t.nombre}${motivo ? ` — ${motivo}` : ` — ${t.texto}`}</title>
    <rect class="coc-est__hit" x="${x}" y="${y}" width="${w}" height="${h}" rx="8"/>
    ${contenido}
    <g class="coc-est__label" transform="translate(${x + w / 2} ${y + h - 6})"><rect x="${-ancho(t.nombre, motivo) / 2}" y="-11" width="${ancho(t.nombre, motivo)}" height="15" rx="7"/><text y="0" text-anchor="middle">${motivo ? '🔒 ' : ''}${t.nombre}</text></g>
  </g>`;
}

/** Montón de combustible con su número. */
const monton = (x, y, tipo, n) => html`<g class="coc-monton coc-monton--${tipo}" transform="translate(${x} ${y})">
  <title>${C.combustible[tipo].nombre}: ${n}</title>
  ${tipo === 'carbon'
    ? html`<circle cx="-10" cy="0" r="7"/><circle cx="2" cy="1" r="8"/><circle cx="12" cy="-1" r="6"/><circle cx="-3" cy="-8" r="7"/><circle cx="8" cy="-10" r="5"/>`
    : html`<rect x="-20" y="-6" width="40" height="7" rx="3"/><rect x="-18" y="-13" width="38" height="7" rx="3"/><rect x="-14" y="-20" width="30" height="7" rx="3"/><circle cx="20" cy="-2" r="3" class="coc-veta"/><circle cx="20" cy="-9" r="3" class="coc-veta"/><circle cx="16" cy="-16" r="3" class="coc-veta"/>`}
  <text class="coc-monton__n" x="0" y="18" text-anchor="middle">${C.combustible[tipo].icono} ${n}</text>
</g>`;

/** La cocina (fogones de la taberna o la tuya). */
export function escenaCocina({ sel = '', motivos = {}, combustible = { carbon: 0, lena: 0 }, cocina = 'alquilada' } = {}) {
  return html`<svg class="coc-escena" viewBox="0 0 720 330" role="group" aria-label="${C.cocinas[cocina].nombre}: toca un puesto para ver sus recetas">
    <defs>
      <pattern id="coc-piedra" width="60" height="30" patternUnits="userSpaceOnUse">
        <rect width="60" height="30" class="coc-muro"/>
        <path d="M0 15 H60 M30 0 V15 M0 15 V30 M60 15 V30 M15 15 V30 M45 15 V30" class="coc-junta"/>
      </pattern>
      <radialGradient id="coc-resplandor"><stop offset="0" stop-color="#ffb347" stop-opacity="0.55"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></radialGradient>
    </defs>
    <!-- Muro, suelo y vigas -->
    <rect width="720" height="260" fill="url(#coc-piedra)"/>
    <rect y="252" width="720" height="78" class="coc-suelo"/>
    <path d="M0 262 H720 M0 290 H720" class="coc-tabla"/>
    <rect y="0" width="720" height="16" class="coc-viga"/>
    <rect x="40" y="16" width="10" height="40" class="coc-viga"/><rect x="670" y="16" width="10" height="40" class="coc-viga"/>
    <!-- Ristras de ajos y hierbas colgando -->
    <g class="coc-ristras" aria-hidden="true">
      ${[90, 130, 600, 640].map((x, i) => html`<g transform="translate(${x} 16)">
        <path d="M0 0 V46" class="coc-cuerda"/>
        ${i % 2 ? html`<path d="M-6 14 Q0 30 6 14 Z M-6 28 Q0 44 6 28 Z" class="coc-hierbas"/>`
          : html`<circle cx="0" cy="18" r="5" class="coc-ajo"/><circle cx="0" cy="30" r="5" class="coc-ajo"/><circle cx="0" cy="42" r="5" class="coc-ajo"/>`}
      </g>`)}
    </g>
    <!-- Estantería con cacharros -->
    <g aria-hidden="true">
      <rect x="560" y="70" width="140" height="6" class="coc-madera"/>
      <rect x="565" y="50" width="16" height="20" rx="3" class="coc-jarra"/><rect x="588" y="56" width="22" height="14" rx="6" class="coc-cuenco"/>
      <rect x="616" y="46" width="14" height="24" rx="4" class="coc-jarra coc-jarra--b"/><circle cx="650" cy="62" r="9" class="coc-cuenco"/><rect x="668" y="52" width="18" height="18" rx="2" class="coc-jarra"/>
    </g>
    <!-- El hogar (chimenea) -->
    <g aria-hidden="true">
      <path d="M150 40 H390 L380 250 H160 Z" class="coc-chimenea"/>
      <rect x="140" y="30" width="260" height="16" rx="3" class="coc-repisa"/>
      <path d="M185 250 V140 Q270 90 355 140 V250 Z" class="coc-boca"/>
      <ellipse cx="270" cy="235" rx="90" ry="40" fill="url(#coc-resplandor)"/>
      <path d="M200 244 H340" class="coc-brasas"/>
    </g>
    ${llamas(270, 244, 90, 5)}
    ${puesto('hervir', sel, motivos, html`<g aria-hidden="true">
      <path d="M210 150 V170" class="coc-cadena"/>
      <path d="M190 172 H230 Q232 206 210 210 Q188 206 190 172 Z" class="coc-caldero"/>
      <ellipse cx="210" cy="172" rx="20" ry="5" class="coc-caldo"/>
      ${humo(210, 160)}
    </g>`, { x: 182, y: 140, w: 58, h: 92 })}
    ${puesto('lento', sel, motivos, html`<g aria-hidden="true">
      <path d="M262 190 H298 Q300 222 280 224 Q260 222 262 190 Z" class="coc-olla"/>
      <rect x="258" y="184" width="44" height="8" rx="3" class="coc-tapa"/><circle cx="280" cy="182" r="3" class="coc-tapa"/>
      <path d="M266 226 L262 240 M294 226 L298 240" class="coc-hierro"/>
    </g>`, { x: 244, y: 150, w: 60, h: 98 })}
    ${puesto('brasa', sel, motivos, html`<g aria-hidden="true">
      <path d="M318 168 V236 M370 168 V236" class="coc-hierro"/>
      <path d="M312 176 H376" class="coc-espeton"/>
      <ellipse cx="344" cy="176" rx="22" ry="10" class="coc-asado"/>
      <circle cx="372" cy="176" r="4" class="coc-hierro"/>
    </g>`, { x: 314, y: 150, w: 72, h: 98 })}
    <!-- Brasero de fuego alto (carbón) -->
    ${puesto('alto', sel, motivos, html`<g aria-hidden="true">
      <path d="M418 214 H470 L462 240 H426 Z" class="coc-brasero"/>
      <path d="M422 210 Q444 196 466 210" class="coc-wok"/>
      <path d="M466 208 L486 200" class="coc-hierro"/>
      ${llamas(444, 214, 40, 3)}
    </g>`, { x: 408, y: 186, w: 88, h: 66 })}
    ${puesto('freir', sel, motivos, html`<g aria-hidden="true">
      <path d="M426 160 L436 180 M462 160 L452 180" class="coc-hierro"/>
      <ellipse cx="444" cy="158" rx="22" ry="6" class="coc-sarten"/>
      <path d="M466 157 L494 150" class="coc-mango"/>
      <ellipse cx="440" cy="156" rx="6" ry="3" class="coc-huevo"/><circle cx="440" cy="156" r="2" class="coc-yema"/>
    </g>`, { x: 410, y: 128, w: 92, h: 56 })}
    <!-- Plancha de hierro -->
    ${puesto('plancha', sel, motivos, html`<g aria-hidden="true">
      <rect x="512" y="204" width="64" height="30" rx="3" class="coc-base-plancha"/>
      <rect x="506" y="196" width="76" height="9" rx="2" class="coc-plancha"/>
      <rect x="524" y="190" width="18" height="7" rx="3" class="coc-asado"/><rect x="548" y="190" width="16" height="7" rx="3" class="coc-asado"/>
    </g>`, { x: 500, y: 176, w: 88, h: 76 })}
    <!-- Horno de barro -->
    ${puesto('horno', sel, motivos, html`<g aria-hidden="true">
      <path d="M598 240 V170 Q640 120 682 170 V240 Z" class="coc-horno"/>
      <path d="M622 240 V200 Q640 182 658 200 V240 Z" class="coc-horno-boca"/>
      <path d="M626 236 H654" class="coc-brasas"/>
      <ellipse cx="640" cy="226" rx="12" ry="5" class="coc-pan"/>
    </g>`, { x: 592, y: 128, w: 96, h: 124 })}
    <!-- Ahumadero -->
    ${puesto('ahumar', sel, motivos, html`<g aria-hidden="true">
      <rect x="40" y="110" width="80" height="128" rx="4" class="coc-ahumadero"/>
      <path d="M36 112 L80 86 L124 112 Z" class="coc-tejado"/>
      <path d="M54 130 V170 M80 130 V176 M106 130 V168" class="coc-cuerda"/>
      <ellipse cx="54" cy="176" rx="7" ry="11" class="coc-jamon"/><ellipse cx="80" cy="182" rx="7" ry="11" class="coc-jamon"/><path d="M100 168 Q106 186 112 168 Z" class="coc-pescado"/>
      ${humo(80, 84)}
    </g>`, { x: 30, y: 74, w: 100, h: 174 })}
    <!-- Mesa de trabajo (en frío) -->
    ${puesto('frio', sel, motivos, html`<g aria-hidden="true">
      <rect x="140" y="272" width="200" height="12" rx="3" class="coc-madera"/>
      <path d="M152 284 V318 M328 284 V318" class="coc-pata"/>
      <rect x="170" y="262" width="54" height="10" rx="2" class="coc-tabla-cortar"/>
      <path d="M232 266 L262 258" class="coc-cuchillo"/>
      <circle cx="286" cy="264" r="8" class="coc-col"/><circle cx="306" cy="266" r="6" class="coc-tomate"/>
    </g>`, { x: 134, y: 252, w: 212, h: 74 })}
    <!-- Prensa (exprimir), barril (fermentar) y alambique (destilar), 2.33 -->
    ${puesto('exprimir', sel, motivos, html`<g aria-hidden="true">
      <rect x="360" y="296" width="36" height="14" rx="3" class="coc-madera"/>
      <path d="M366 296 V272 H390 V296" class="coc-prensa"/><path d="M378 272 V258 M368 258 H388" class="coc-hierro"/>
      <circle cx="372" cy="290" r="4" class="coc-tomate"/><circle cx="384" cy="290" r="4" class="coc-limon"/>
    </g>`, { x: 352, y: 252, w: 52, h: 74 })}
    ${puesto('fermentar', sel, motivos, html`<g aria-hidden="true">
      <ellipse cx="578" cy="300" rx="24" ry="8" class="coc-barril-tapa"/>
      <path d="M554 300 Q550 272 556 250 H600 Q606 272 602 300 Z" class="coc-barril"/>
      <ellipse cx="578" cy="250" rx="22" ry="7" class="coc-barril-tapa"/>
      <path d="M553 264 H603 M553 288 H603" class="coc-aro"/><path d="M574 286 h8 v6 h-8 z" class="coc-hierro"/>
    </g>`, { x: 546, y: 236, w: 66, h: 90 })}
    ${puesto('destilar', sel, motivos, html`<g aria-hidden="true">
      <path d="M626 304 Q622 270 646 262 Q670 270 666 304 Z" class="coc-cobre"/>
      <path d="M646 262 V246 Q646 238 656 238 H684 L690 262" class="coc-tubo"/>
      <path d="M682 262 h16 v40 h-16 z" class="coc-cobre"/><path d="M690 302 v10" class="coc-tubo"/>
      ${llamas(646, 318, 24, 2)}
    </g>`, { x: 618, y: 230, w: 96, h: 96 })}
    <!-- Combustible -->
    ${monton(440, 288, 'carbon', combustible.carbon ?? 0)}
    ${monton(510, 288, 'lena', combustible.lena ?? 0)}
  </svg>`;
}

/** La fogata de campamento, de noche. */
export function escenaFogata({ sel = '', motivos = {} } = {}) {
  return html`<svg class="coc-escena coc-escena--noche" viewBox="0 0 720 330" role="group" aria-label="Fogata de campamento: toca un puesto para ver sus recetas">
    <defs><radialGradient id="coc-fogata-luz"><stop offset="0" stop-color="#ffb347" stop-opacity="0.6"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></radialGradient></defs>
    <rect width="720" height="330" class="coc-cielo"/>
    <g class="coc-estrellas" aria-hidden="true">${[[60, 40], [140, 70], [230, 30], [330, 60], [420, 26], [520, 58], [610, 36], [680, 80], [90, 110], [470, 100]].map(([x, y]) => html`<circle cx="${x}" cy="${y}" r="1.6"/>`)}</g>
    <circle cx="620" cy="70" r="22" class="coc-luna" aria-hidden="true"/>
    <path d="M0 200 L80 130 L150 190 L240 110 L330 200 L420 140 L520 200 L610 120 L720 190 V330 H0 Z" class="coc-montes" aria-hidden="true"/>
    <rect y="240" width="720" height="90" class="coc-hierba-noche"/>
    <g aria-hidden="true"><path d="M70 250 L110 180 L150 250 Z" class="coc-tienda"/><path d="M110 180 V250" class="coc-cuerda"/></g>
    <ellipse cx="360" cy="270" rx="140" ry="50" fill="url(#coc-fogata-luz)" aria-hidden="true"/>
    <g aria-hidden="true">${[0, 1, 2, 3, 4, 5, 6].map((i) => html`<circle cx="${360 + Math.cos(i * 0.9) * 36}" cy="${276 + Math.sin(i * 0.9) * 10}" r="7" class="coc-piedra"/>`)}
      <path d="M330 274 L390 262 M332 262 L388 276" class="coc-tronco"/></g>
    ${llamas(360, 268, 46, 4)}
    ${puesto('hervir', sel, motivos, html`<g aria-hidden="true">
      <path d="M318 236 L360 170 L402 236" class="coc-tripode"/><path d="M360 170 V204" class="coc-cadena"/>
      <path d="M342 206 H378 Q380 236 360 238 Q340 236 342 206 Z" class="coc-caldero"/>${humo(360, 196)}
    </g>`, { x: 316, y: 160, w: 88, h: 96 })}
    ${puesto('brasa', sel, motivos, html`<g aria-hidden="true">
      <path d="M440 300 L470 240 M520 300 L490 240" class="coc-palo"/><path d="M450 246 H514" class="coc-espeton"/>
      <ellipse cx="482" cy="246" rx="16" ry="7" class="coc-asado"/>
    </g>`, { x: 430, y: 224, w: 100, h: 90 })}
    ${puesto('freir', sel, motivos, html`<g aria-hidden="true">
      <ellipse cx="250" cy="282" rx="22" ry="6" class="coc-sarten"/><path d="M228 281 L198 274" class="coc-mango"/>
    </g>`, { x: 194, y: 250, w: 84, h: 66 })}
    ${puesto('lento', sel, motivos, html`<g aria-hidden="true">
      <path d="M560 266 H596 Q598 296 578 298 Q558 296 560 266 Z" class="coc-olla"/><rect x="556" y="260" width="44" height="8" rx="3" class="coc-tapa"/>
    </g>`, { x: 546, y: 240, w: 64, h: 80 })}
    ${puesto('exprimir', sel, motivos, html`<g aria-hidden="true">
      <circle cx="650" cy="280" r="7" class="coc-tomate"/><circle cx="666" cy="284" r="6" class="coc-limon"/><path d="M640 292 h36" class="coc-tronco-mesa"/>
    </g>`, { x: 626, y: 258, w: 72, h: 60 })}
    ${puesto('frio', sel, motivos, html`<g aria-hidden="true">
      <rect x="600" y="186" width="70" height="14" rx="4" class="coc-tronco-mesa"/><circle cx="620" cy="182" r="6" class="coc-col"/><path d="M640 186 L662 178" class="coc-cuchillo"/>
    </g>`, { x: 594, y: 160, w: 84, h: 62 })}
  </svg>`;
}
