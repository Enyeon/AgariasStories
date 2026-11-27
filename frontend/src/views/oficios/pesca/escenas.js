// Ilustraciones de la pesca (SVG, sin imágenes externas).
//   agua(): la salida en curso. El flotador espera; en la pelea, la sombra del
//   pez se acerca o se aleja y el sedal cambia de color con la tensión.
//   muelle(): cabecera decorativa del mapa de aguas.
import { html } from '../../../ui/dom.js';
import { zona as zonaDe } from '../../../domain/oficios/pesca/datos.js';

const ORILLA_X = 92; // punta de la caña
const LEJOS_X = 430;

/** Color del sedal según la tensión (verde → ámbar → rojo). */
export function colorTension(t, max) {
  const r = max ? t / max : 0;
  return r >= 0.85 ? '#f05a4a' : r >= 0.6 ? '#f0b43a' : '#9fe3bf';
}

export function agua(e, anim = null) {
  const z = zonaDe(e.zona);
  const p = e.pez;
  const pelea = e.fase === 'pelea' && p;
  // Posición del pez: más cerca de la orilla cuanto menor la distancia.
  const ratio = pelea ? Math.max(0, Math.min(1, p.distancia / (p.distanciaInicial + 2))) : 0.7;
  const fx = 150 + ratio * (LEJOS_X - 150);
  const fy = pelea ? 196 : 150;
  const tam = pelea ? 14 + p.fuerza * 6 : 0;
  const sedal = pelea ? colorTension(p.tension, p.tensionMax) : '#e8e8e8';
  const tiron = anim && pelea && /Tirón|tira/.test(e.log[e.log.length - 1]?.texto ?? '');
  const capturado = anim && e.log[e.log.length - 1]?.tipo === 'captura';
  const roto = anim && /sedal se rompe/.test(e.log[e.log.length - 1]?.texto ?? '');
  return html`<svg class="fish-scene ${pelea ? 'is-fight' : ''} ${tiron ? 'is-tug' : ''}" viewBox="0 0 480 260" role="img"
      aria-label="${pelea ? `Pelea: el pez a ${p.distancia} de distancia, tensión ${p.tension} de ${p.tensionMax}.` : 'El flotador espera en el agua.'}">
    <defs>
      <linearGradient id="fish-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${z.cielo}"/><stop offset="1" stop-color="#e8e2d0" stop-opacity="0.6"/></linearGradient>
      <linearGradient id="fish-water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${z.agua}"/><stop offset="1" stop-color="#05070d"/></linearGradient>
    </defs>
    <rect width="480" height="130" fill="url(#fish-sky)"/>
    ${z.n >= 6 ? html`<circle cx="400" cy="40" r="14" fill="#e8ecf8" opacity="0.8"/>` : html`<circle cx="400" cy="42" r="18" fill="#fff3c4" opacity="0.85"/>`}
    <path d="M0 112 Q60 96 120 108 T240 104 T360 110 T480 100 L480 130 L0 130 Z" fill="${z.color}" opacity="0.55"/>
    <rect y="124" width="480" height="136" fill="url(#fish-water)"/>
    <g class="fish-waves">
      <path d="M0 128 Q20 122 40 128 T80 128 T120 128 T160 128 T200 128 T240 128 T280 128 T320 128 T360 128 T400 128 T440 128 T480 128" />
      <path d="M0 150 Q30 145 60 150 T120 150 T180 150 T240 150 T300 150 T360 150 T420 150 T480 150" />
    </g>
    ${z.barca
      ? html`<g class="fish-boat"><path d="M10 132 L130 132 L114 152 L26 152 Z" fill="#6b4a2b" stroke="#3d2a18" stroke-width="2"/><rect x="60" y="92" width="4" height="40" fill="#8a6236"/><path d="M64 94 L64 128 L98 128 Z" fill="#e8dcc0" opacity="0.9"/></g>`
      : html`<g class="fish-dock"><rect x="0" y="118" width="110" height="10" fill="#7a5530"/><rect x="20" y="128" width="6" height="40" fill="#5a3d20"/><rect x="80" y="128" width="6" height="40" fill="#5a3d20"/></g>`}
    <g class="fish-angler" aria-hidden="true">
      <path d="M36 ${z.barca ? 132 : 118} L40 ${z.barca ? 104 : 90} Q46 ${z.barca ? 94 : 80} 56 ${z.barca ? 100 : 86} L60 ${z.barca ? 132 : 118} Z" fill="#3a4a5a"/>
      <circle cx="47" cy="${z.barca ? 88 : 74}" r="8" fill="#c49a76"/>
      <path d="M37 ${z.barca ? 86 : 72} Q47 ${z.barca ? 74 : 60} 58 ${z.barca ? 86 : 72} Z" fill="#a8823a"/>
      <path class="fish-rod" d="M54 ${z.barca ? 104 : 90} L${ORILLA_X} ${z.barca ? 58 : 44}" stroke="#8a6236" stroke-width="3" stroke-linecap="round"/>
    </g>
    <path class="fish-line" d="M${ORILLA_X} ${z.barca ? 58 : 44} Q${(ORILLA_X + fx) / 2} ${pelea ? 90 + p.tension * 6 : 140} ${fx} ${pelea ? fy - 10 : 128}" stroke="${sedal}"/>
    ${pelea
      ? html`<g class="fish-shadow"><ellipse cx="${fx}" cy="${fy}" rx="${tam}" ry="${tam / 2.6}"/><path d="M${fx + tam} ${fy} l${tam / 2} ${-tam / 3} l0 ${(tam / 3) * 2} Z"/></g>
        ${tiron ? html`<g class="fish-splash"><circle cx="${fx}" cy="130" r="6"/><circle cx="${fx - 10}" cy="126" r="3"/><circle cx="${fx + 12}" cy="124" r="4"/></g>` : ''}`
      : html`<g class="fish-bobber"><circle cx="${fx}" cy="128" r="6" fill="#f05a4a"/><path d="M${fx - 6} 128 A6 6 0 0 0 ${fx + 6} 128 Z" fill="#fff"/></g>`}
    ${capturado ? html`<g class="fish-catch"><circle cx="${ORILLA_X + 30}" cy="110" r="10"/><circle cx="${ORILLA_X + 46}" cy="100" r="5"/></g>` : ''}
    ${roto ? html`<g class="fish-snap"><path d="M${fx - 20} 100 l10 8 l-6 4 l12 10"/></g>` : ''}
  </svg>`;
}

export function muelle() {
  return html`<svg class="fish-header" viewBox="0 0 320 90" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <rect width="320" height="60" fill="#8fb4cc"/>
    <circle cx="260" cy="24" r="12" fill="#fff3c4" opacity="0.9"/>
    <path d="M0 56 Q40 46 80 54 T160 52 T240 56 T320 50 L320 62 L0 62 Z" fill="#4f7f6a" opacity="0.7"/>
    <rect y="60" width="320" height="30" fill="#2f5f7a"/>
    <path class="fish-hdr-wave" d="M0 64 Q16 60 32 64 T64 64 T96 64 T128 64 T160 64 T192 64 T224 64 T256 64 T288 64 T320 64" fill="none" stroke="#9cc7d9" stroke-width="1.5" opacity="0.7"/>
    <rect x="20" y="56" width="90" height="6" fill="#7a5530"/><rect x="30" y="62" width="4" height="22" fill="#5a3d20"/><rect x="96" y="62" width="4" height="22" fill="#5a3d20"/>
    <path d="M190 66 L250 66 L240 78 L200 78 Z" fill="#6b4a2b"/><rect x="218" y="40" width="3" height="26" fill="#8a6236"/><path d="M221 42 L221 64 L242 64 Z" fill="#e8dcc0"/>
  </svg>`;
}
