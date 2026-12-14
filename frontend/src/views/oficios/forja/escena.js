// La herrería de la Forja (SVG, AgSt 2.38): muro de piedra con la campana de
// la fragua, el armero con las obras, la fragua con su fuelle y la pila de
// temple, el yunque, el horno de fundición con sus moldes, la mesa de planos,
// el banco del joyero, la muela de afilar y el montón de chatarra.
// Cada puesto es un botón (data-fg-puesto) que lleva a su pestaña: así se
// entiende de un vistazo qué hace cada parte del oficio.
// Lo que se ve cambia con lo que pasa: la fragua arde si hay una pieza en el
// yunque, y el armero muestra tus obras. Sin estilos en línea (CSP).
import { html } from '../../../ui/dom.js';
import './escena.css';

/** Puestos: a qué pestaña llevan (y a qué rama, los de diseñar). */
export const PUESTOS = Object.freeze({
  armero: { nombre: 'Armero', icono: '🏆', tab: 'obras', texto: 'Tus obras terminadas.' },
  fragua: { nombre: 'Fragua', icono: '🔥', tab: 'taller', texto: 'Las piezas en las que trabajas, etapa por etapa.' },
  yunque: { nombre: 'Yunque', icono: '⚒️', tab: 'disenar', rama: 'pesada', texto: 'Diseñar armas, armaduras, escudos, herramientas y herrajes.' },
  horno: { nombre: 'Fundición', icono: '🫕', tab: 'biblioteca', texto: 'Moldes y planos: tu biblioteca.' },
  planos: { nombre: 'Planos', icono: '📜', tab: 'disenos', texto: 'Los diseños que guardaste.' },
  joyero: { nombre: 'Joyero', icono: '💍', tab: 'disenar', rama: 'delicada', texto: 'Diseñar joyas, óptica, mecanismos y calzado.' },
  muela: { nombre: 'Muela', icono: '🛠️', tab: 'modificar', texto: 'Modificar y mejorar armas que ya tienes.' },
  chatarra: { nombre: 'Chatarra', icono: '♻️', tab: 'deshuesadero', texto: 'Desguazar lo que no usas para recuperar material.' },
});

const W = 800;
const ancho = (t) => Math.round(t.length * 6 + 16);

/** El puesto que corresponde a la pestaña (y rama) abierta. */
export function puestoActivo(tab, rama) {
  if (tab === 'disenar') return rama === 'delicada' ? 'joyero' : 'yunque';
  return Object.keys(PUESTOS).find((k) => PUESTOS[k].tab === tab) ?? '';
}

function puesto(id, sel, contenido, { x, y, w, h }) {
  const p = PUESTOS[id];
  const a = ancho(p.nombre);
  const cx = Math.max(a / 2 + 4, Math.min(W - a / 2 - 4, x + w / 2));
  return html`<g class="fg-est ${sel === id ? 'is-sel' : ''}" data-fg-puesto="${id}" role="button" tabindex="0" aria-pressed="${sel === id}" aria-label="${p.nombre}: ${p.texto}">
    <title>${p.icono} ${p.nombre} — ${p.texto}</title>
    <rect class="fg-est__hit" x="${x}" y="${y}" width="${w}" height="${h}" rx="8"/>
    ${contenido}
    <g class="fg-est__label" transform="translate(${cx} ${y + h - 6})"><rect x="${-a / 2}" y="-11" width="${a}" height="15" rx="7"/><text y="0" text-anchor="middle">${p.nombre}</text></g>
  </g>`;
}

const llamas = (x, y, n = 4, w = 56) => html`<g transform="translate(${x} ${y})" aria-hidden="true">
  ${Array.from({ length: n }, (_, i) => {
    const dx = (i - (n - 1) / 2) * (w / n);
    const h = 20 + ((i * 7) % 12);
    return html`<path class="coc-llama" d="M${dx - 8} 0 Q${dx - 7} ${-h * 0.6} ${dx} ${-h} Q${dx + 7} ${-h * 0.6} ${dx + 8} 0 Z"/>`;
  })}
  ${Array.from({ length: n }, (_, i) => {
    const dx = (i - (n - 1) / 2) * (w / n);
    return html`<path class="coc-llama coc-llama--in" d="M${dx - 4} 0 Q${dx - 4} -7 ${dx} -12 Q${dx + 4} -7 ${dx + 4} 0 Z"/>`;
  })}
</g>`;

/** Brasas (fragua apagada). */
const brasas = (x, y) => html`<g class="fg-brasas" transform="translate(${x} ${y})" aria-hidden="true">
  ${[-20, -8, 4, 16, -14, 10].map((dx, i) => html`<circle cx="${dx}" cy="${i > 3 ? -5 : 0}" r="${4 + (i % 2)}"/>`)}
</g>`;

/** Las armas y escudos del armero (según tus obras, hasta 5). */
function armero(n) {
  const piezas = Math.min(5, n);
  return html`<rect class="fg-madera" x="16" y="96" width="72" height="8" rx="2"/><rect class="fg-madera" x="16" y="176" width="72" height="8" rx="2"/>
    ${Array.from({ length: piezas }, (_, i) => (i % 2 === 0
      ? html`<g transform="translate(${26 + i * 13} 100)"><rect class="fg-hoja" x="-2" y="0" width="4" height="62" rx="1"/><rect class="fg-guarda" x="-7" y="62" width="14" height="4" rx="1"/><rect class="fg-empunadura" x="-2" y="66" width="4" height="12"/></g>`
      : html`<g transform="translate(${26 + i * 13} 140)"><path class="fg-escudo" d="M-9 0 L9 0 L9 16 Q0 28 -9 16 Z"/></g>`))}
    ${piezas ? '' : html`<text class="fg-vacio" x="52" y="146" text-anchor="middle">vacío</text>`}`;
}

/**
 * La herrería. `sel`: el puesto activo · `encendida`: hay una pieza en el
 * yunque · `obras`: cuántas obras terminaste · `propia`: si es tu forja.
 */
export function escenaForja({ sel = '', encendida = false, obras = 0, propia = false, proyectos = 0 } = {}) {
  return html`<svg class="fg-escena ${encendida ? 'is-encendida' : ''}" viewBox="0 0 ${W} 262" role="group" aria-label="${propia ? 'Tu forja' : 'Herrería'}: toca un puesto">
    <defs>
      <pattern id="fg-piedra" width="64" height="32" patternUnits="userSpaceOnUse">
        <rect width="64" height="32" class="fg-muro"/><path class="fg-junta" d="M0 0 H64 M0 16 H64 M32 0 V16 M0 16 V32 M64 16 V32"/>
      </pattern>
      <radialGradient id="fg-resplandor"><stop offset="0" class="fg-resplandor__c"/><stop offset="1" class="fg-resplandor__b"/></radialGradient>
    </defs>
    <rect width="${W}" height="262" fill="url(#fg-piedra)"/>
    <rect class="fg-suelo" x="0" y="238" width="${W}" height="24"/>
    ${encendida ? html`<ellipse cx="170" cy="200" rx="170" ry="120" fill="url(#fg-resplandor)" class="fg-resplandor"/>` : ''}
    <g class="fg-cartel" transform="translate(400 24)"><rect x="-74" y="-13" width="148" height="22" rx="4"/><text y="3" text-anchor="middle">${propia ? '🔨 Tu forja' : '🔨 Herrería'}</text></g>
    ${puesto('armero', sel, armero(obras), { x: 8, y: 84, w: 88, h: 166 })}
    ${puesto('fragua', sel, html`
      <path class="fg-campana" d="M112 40 L228 40 L212 110 L128 110 Z"/><rect class="fg-campana" x="150" y="0" width="40" height="42"/>
      <rect class="fg-ladrillo" x="110" y="150" width="120" height="84" rx="4"/>
      <rect class="fg-hogar" x="122" y="150" width="96" height="20" rx="3"/>
      ${encendida ? llamas(170, 160) : brasas(170, 162)}
      <g class="fg-fuelle"><path d="M232 168 L262 152 L262 196 Z"/><line x1="262" y1="152" x2="276" y2="144"/></g>
      <rect class="fg-pila" x="114" y="206" width="40" height="26" rx="3"/><ellipse class="fg-agua" cx="134" cy="208" rx="18" ry="4"/>
      ${proyectos ? html`<g class="fg-contador" transform="translate(212 136)"><circle r="11"/><text y="4" text-anchor="middle">${proyectos}</text></g>` : ''}`, { x: 104, y: 4, w: 176, h: 246 })}
    ${puesto('yunque', sel, html`
      <rect class="fg-tocon" x="306" y="196" width="40" height="40" rx="4"/>
      <path class="fg-yunque" d="M288 172 L360 172 L352 186 L338 186 L338 198 L310 198 L310 186 L296 186 Q282 180 288 172 Z"/>
      ${encendida ? html`<rect class="fg-barra" x="300" y="166" width="40" height="5" rx="2"/>` : ''}
      <g class="fg-martillo" transform="translate(354 150) rotate(25)"><rect x="-2" y="0" width="4" height="30" class="fg-mango"/><rect x="-9" y="-6" width="18" height="9" rx="2" class="fg-metal"/></g>`, { x: 284, y: 120, w: 84, h: 130 })}
    ${puesto('horno', sel, html`
      <path class="fg-ladrillo" d="M378 236 L384 120 Q404 96 424 120 L430 236 Z"/>
      <rect class="fg-boca ${encendida ? 'is-on' : ''}" x="392" y="190" width="24" height="20" rx="10"/>
      <path class="fg-crisol" d="M394 168 L414 168 L410 182 L398 182 Z"/>
      <rect class="fg-madera" x="374" y="98" width="62" height="5"/>
      <rect class="fg-molde" x="380" y="84" width="16" height="14" rx="2"/><rect class="fg-molde" x="402" y="86" width="12" height="12" rx="2"/><rect class="fg-molde" x="418" y="82" width="14" height="16" rx="2"/>`, { x: 370, y: 74, w: 70, h: 176 })}
    ${puesto('planos', sel, html`
      <rect class="fg-madera" x="450" y="186" width="96" height="8" rx="2"/><rect class="fg-madera" x="458" y="194" width="6" height="40"/><rect class="fg-madera" x="532" y="194" width="6" height="40"/>
      <path class="fg-papel" d="M456 184 L470 166 L538 170 L540 184 Z"/>
      <path class="fg-trazo" d="M478 176 h20 m-16 4 h28 m-24 -8 l8 0"/>
      <g class="fg-rollo"><rect x="510" y="150" width="34" height="9" rx="4"/><rect x="514" y="140" width="30" height="9" rx="4"/></g>`, { x: 446, y: 120, w: 104, h: 130 })}
    ${puesto('joyero', sel, html`
      <rect class="fg-madera" x="560" y="190" width="72" height="8" rx="2"/><rect class="fg-madera" x="566" y="198" width="6" height="36"/><rect class="fg-madera" x="620" y="198" width="6" height="36"/>
      <line class="fg-brazo" x1="616" y1="188" x2="606" y2="150"/><circle class="fg-lupa" cx="600" cy="146" r="11"/>
      <g class="fg-engranaje" transform="translate(576 182)"><circle r="6"/><circle r="2" class="fg-eje"/></g>
      <circle class="fg-anillo" cx="596" cy="185" r="4"/><circle class="fg-gema" cx="596" cy="181" r="2"/>`, { x: 554, y: 120, w: 84, h: 130 })}
    ${puesto('muela', sel, html`
      <line class="fg-mango" x1="660" y1="234" x2="672" y2="182"/><line class="fg-mango" x1="700" y1="234" x2="688" y2="182"/>
      <g class="fg-piedra-afilar" transform="translate(680 176)"><circle r="24"/><circle r="4" class="fg-eje"/></g>
      ${encendida ? html`<g class="fg-chispas" transform="translate(656 168)"><circle cx="0" cy="0" r="1.6"/><circle cx="-6" cy="-6" r="1.2"/><circle cx="-10" cy="2" r="1.4"/></g>` : ''}`, { x: 644, y: 140, w: 72, h: 110 })}
    ${puesto('chatarra', sel, html`
      <path class="fg-chatarra" d="M724 236 L736 210 L748 218 L756 198 L770 214 L782 204 L792 236 Z"/>
      <rect class="fg-metal" x="740" y="204" width="20" height="4" rx="1" transform="rotate(-25 750 206)"/>
      <circle class="fg-tuerca" cx="772" cy="224" r="4"/>`, { x: 720, y: 170, w: 76, h: 80 })}
  </svg>`;
}
