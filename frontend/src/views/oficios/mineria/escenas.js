// Ilustraciones de la mina (SVG, sin imágenes externas).
//   galeria(): la veta en curso. Los entibos son la Estabilidad, las pepitas
//   las reservas y el resplandor del fondo el núcleo.
//   bocamina(): la entrada de la mina sobre el pozo de estratos.
import { html } from '../../../ui/dom.js';
import { dados } from '../../../domain/oficios/core/dados.js';
import { estrato, mineral } from '../../../domain/oficios/mineria/datos.js';
import { nucleoVisible } from '../../../domain/oficios/mineria/veta.js';

// Marcos de entibo en perspectiva (del más cercano al fondo).
const MARCOS = [
  { x: 70, w: 340, top: 34, bot: 250 },
  { x: 108, w: 264, top: 58, bot: 226 },
  { x: 140, w: 200, top: 78, bot: 206 },
  { x: 166, w: 148, top: 94, bot: 190 },
  { x: 186, w: 108, top: 106, bot: 178 },
  { x: 201, w: 78, top: 115, bot: 169 },
];

function entibo(m, estado) {
  const g = Math.max(4, m.w / 22);
  const cls = `min-beam min-beam--${estado}`;
  if (estado === 'roto') {
    return html`<g class="${cls}">
      <rect x="${m.x}" y="${m.top + 18}" width="${g}" height="${m.bot - m.top - 18}" transform="rotate(-9 ${m.x} ${m.bot})" />
      <rect x="${m.x + m.w - g}" y="${m.top + 30}" width="${g}" height="${m.bot - m.top - 30}" transform="rotate(12 ${m.x + m.w} ${m.bot})" />
      <rect x="${m.x + m.w * 0.15}" y="${m.bot - g * 1.4}" width="${m.w * 0.5}" height="${g}" transform="rotate(6 ${m.x + m.w * 0.4} ${m.bot})" />
    </g>`;
  }
  return html`<g class="${cls}">
    <rect x="${m.x}" y="${m.top}" width="${g}" height="${m.bot - m.top}" />
    <rect x="${m.x + m.w - g}" y="${m.top}" width="${g}" height="${m.bot - m.top}" />
    <rect x="${m.x - g * 0.4}" y="${m.top - g * 0.3}" width="${m.w + g * 0.8}" height="${g * 1.2}" />
  </g>`;
}

/**
 * La galería de una veta en curso.
 * @param e    escena (fase «excavando»)
 * @param pj   perfil del minero
 * @param anim { tipo, ronda } de la última acción (para animarla una vez)
 */
export function galeria(e, pj, anim = null) {
  const f = e.frente;
  const est = estrato(f.estrato);
  const m = mineral(f.mineral) ?? { color: '#888', brillo: '#ccc', categoria: 'mena' };
  const max = f.estabilidadInicial + 1;
  const marcos = MARCOS.slice(0, Math.min(MARCOS.length, max));
  const r = dados(f.id, 'galeria');
  // Pepitas: proporcionales a las reservas (hasta 26), siempre en el mismo sitio.
  const pepitas = Array.from({ length: 26 }, (_, i) => ({
    x: 205 + r.d(70) + Math.sin(i) * 6,
    y: 120 + r.d(48),
    s: 2 + r.d(4),
    i,
  })).slice(0, Math.min(26, Math.max(0, Math.round((f.reservas / Math.max(1, f.reservasIniciales)) * 18 + (f.reservas > 0 ? 4 : 0)))));
  const visible = nucleoVisible(e, pj);
  const nucleo = f.nucleo > 0;
  const peligro = f.estabilidad <= 1 ? 'is-critical' : f.estabilidad <= 2 ? 'is-danger' : '';
  const golpe = anim && ['controlado', 'fuerte'].includes(anim.tipo);
  const ultimo = e.log[e.log.length - 1];
  const vuelan = golpe && ultimo?.lotes?.length ? Math.min(6, ultimo.lotes.reduce((t, l) => t + l.n, 0)) : 0;
  const malo = anim && ultimo?.malo;

  return html`<svg class="min-scene ${peligro} ${malo ? 'is-hit' : ''}" viewBox="0 0 480 260" role="img" aria-label="Galería: Estabilidad ${f.estabilidad} de ${max}, reservas ${f.reservas}${visible ? `, núcleo ${f.nucleo}` : ''}.">
    <defs>
      <radialGradient id="min-lamp" cx="0.22" cy="0.62" r="0.55">
        <stop offset="0" stop-color="#ffd27a" stop-opacity="0.38"/>
        <stop offset="1" stop-color="#ffd27a" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="min-core" cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stop-color="#fff6d0"/>
        <stop offset="0.35" stop-color="${m.brillo}"/>
        <stop offset="1" stop-color="${m.color}" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="min-rock" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${est.color}"/>
        <stop offset="1" stop-color="#14110e"/>
      </linearGradient>
    </defs>
    <rect width="480" height="260" fill="url(#min-rock)"/>
    <g class="min-rock-tex" aria-hidden="true">
      ${Array.from({ length: 22 }, (_, i) => html`<path d="M${(i * 53) % 480} ${(i * 37) % 260} l${8 + (i % 5) * 4} ${-4 + (i % 3) * 5} l${6 + (i % 4)} ${7}" />`)}
    </g>
    <path class="min-tunnel" d="M70 252 L70 60 Q240 -4 410 60 L410 252 Z"/>
    <path class="min-tunnel-back" d="M201 170 L201 118 Q240 104 279 118 L279 170 Z"/>
    <path class="min-ground" d="M70 252 L201 170 L279 170 L410 252 Z"/>

    <path class="min-vein" d="M206 160 C222 132, 236 150, 248 122 S270 120, 276 112" stroke="${m.color}"/>
    <g class="min-nuggets">
      ${pepitas.map((p) => html`<g class="min-nugget" data-i="${p.i}"><circle cx="${p.x}" cy="${p.y}" r="${p.s}" fill="${m.color}"/><circle cx="${p.x - p.s / 3}" cy="${p.y - p.s / 3}" r="${p.s / 3}" fill="${m.brillo}"/></g>`)}
    </g>
    ${nucleo ? (visible
      ? html`<g class="min-core"><circle cx="262" cy="132" r="22" fill="url(#min-core)"/><circle cx="262" cy="132" r="6" fill="#fff8dc"/><text x="262" y="164" text-anchor="middle" class="min-core__n">✦ ${f.nucleo}</text></g>`
      : html`<g class="min-core min-core--hidden"><circle cx="262" cy="132" r="9"/><text x="262" y="136" text-anchor="middle">?</text></g>`) : ''}

    <g class="min-beams">
      ${marcos.map((mc, i) => entibo(mc, i < f.estabilidad ? 'ok' : 'roto')).reverse()}
    </g>
    ${f.estabilidad <= 2 ? html`<g class="min-cracks"><path d="M150 40 l18 22 l-6 14 l20 18"/><path d="M330 44 l-14 20 l9 12 l-16 20"/>${f.estabilidad <= 1 ? html`<path d="M240 18 l-6 26 l12 10 l-8 22"/>` : ''}</g>` : ''}
    ${anim ? html`<g class="min-dust">${Array.from({ length: 7 }, (_, i) => html`<circle cx="${150 + i * 28}" cy="${40 + (i % 3) * 8}" r="${1.5 + (i % 3)}" data-i="${i}"/>`)}</g>` : ''}

    <rect width="480" height="260" fill="url(#min-lamp)" class="min-lampglow"/>
    <g class="min-miner ${golpe ? `is-swing ${anim.tipo === 'fuerte' ? 'is-strong' : ''}` : ''}" aria-hidden="true">
      <ellipse cx="112" cy="250" rx="34" ry="6" class="min-shadow"/>
      <path class="min-body" d="M100 248 L104 196 Q112 182 126 190 L132 248 Z"/>
      <circle class="min-head" cx="114" cy="176" r="12"/>
      <path class="min-helmet" d="M101 174 Q114 156 128 174 Z"/>
      <circle class="min-lamp" cx="124" cy="167" r="3"/>
      <g class="min-pick">
        <rect x="126" y="150" width="4" height="56" rx="2" class="min-pick__handle" transform="rotate(32 128 200)"/>
        <path d="M102 162 Q128 138 154 162 L150 163 Q128 150 106 163 Z" class="min-pick__head" transform="rotate(32 128 200)"/>
      </g>
    </g>
    ${vuelan ? html`<g class="min-fly">${Array.from({ length: vuelan }, (_, i) => html`<circle cx="${236 + (i % 3) * 8}" cy="${130 + (i % 2) * 10}" r="4" fill="${m.brillo}" data-i="${i}"/>`)}</g>` : ''}
  </svg>`;
}

/** Bocamina: castillete de madera sobre la entrada. */
export function bocamina() {
  return html`<svg class="min-headframe" viewBox="0 0 320 90" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <rect y="62" width="320" height="28" class="min-hf-ground"/>
    <path d="M120 64 L144 10 L176 10 L200 64" class="min-hf-frame"/>
    <path d="M132 40 L188 40 M128 52 L192 52" class="min-hf-frame"/>
    <circle cx="160" cy="12" r="9" class="min-hf-wheel"/>
    <path d="M160 12 L160 62" class="min-hf-rope"/>
    <path d="M140 64 Q160 50 180 64 Z" class="min-hf-mouth"/>
    <g class="min-hf-cart"><rect x="226" y="50" width="34" height="14" rx="2"/><circle cx="234" cy="66" r="4"/><circle cx="252" cy="66" r="4"/></g>
    <path d="M30 64 l10 -16 l10 16 Z M48 64 l8 -12 l8 12 Z" class="min-hf-rocks"/>
  </svg>`;
}
