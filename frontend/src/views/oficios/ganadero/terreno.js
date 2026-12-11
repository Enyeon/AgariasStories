// El terreno del ganadero: un mapa chico con la cerca por los bordes, el
// corral (con su propia cerca y el establo) y un puntito de color por animal.
// Los del corral se mueven dentro de su cerca; los sueltos pastan por todo el
// terreno. El movimiento es sólo visual (no se guarda): cada puntito elige un
// sitio, camina hasta él, se queda pastando un rato y vuelve a empezar.
import { html } from '../../../ui/dom.js';
import { especie } from '../../../domain/oficios/ganadero/datos.js';
import { estadoDe, esCria } from '../../../domain/oficios/ganadero/corral.js';

const W = 400;
const H = 220;
const CAMPO = { x0: 18, y0: 18, x1: W - 18, y1: H - 18 };
const CORRAL = { x0: 284, y0: 24, x1: 382, y1: 116 };
const DENTRO = { x0: CORRAL.x0 + 8, y0: CORRAL.y0 + 10, x1: CORRAL.x1 - 8, y1: CORRAL.y1 - 8 };
const ESTANQUE = { cx: 70, cy: 168, rx: 34, ry: 16 };

/** Posiciones vivas por id de animal (sobreviven a los repintados). */
const POS = new Map();

const radio = (a) => (esCria(a) ? 2.5 : 4) + Math.min(5, especie(a.especie)?.lugares ?? 1) * (esCria(a) ? 0.5 : 1);
const quieto = (a) => !especie(a.especie)?.comida; // colmenas: no se mueven

function hash(t) {
  let h = 2166136261;
  for (const ch of String(t)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (h >>> 0) / 4294967296;
}
const enCorral = (x, y, m = 6) => x > CORRAL.x0 - m && x < CORRAL.x1 + m && y > CORRAL.y0 - m && y < CORRAL.y1 + m;
const enEstanque = (x, y) => ((x - ESTANQUE.cx) / (ESTANQUE.rx + 4)) ** 2 + ((y - ESTANQUE.cy) / (ESTANQUE.ry + 4)) ** 2 < 1;

/** Un sitio al azar donde puede estar el animal (rnd: 0–1). */
function sitio(a, rnd = Math.random) {
  if (!a.suelto) return { x: DENTRO.x0 + rnd() * (DENTRO.x1 - DENTRO.x0), y: DENTRO.y0 + 14 + rnd() * (DENTRO.y1 - DENTRO.y0 - 14) };
  for (let i = 0; i < 20; i += 1) {
    const x = CAMPO.x0 + 8 + rnd() * (CAMPO.x1 - CAMPO.x0 - 16);
    const y = CAMPO.y0 + 8 + rnd() * (CAMPO.y1 - CAMPO.y0 - 16);
    if (!enCorral(x, y) && !enEstanque(x, y)) return { x, y };
  }
  return { x: 160, y: 110 };
}

/** Dónde aparece la primera vez (fijo por animal, para que no salte al repintar). */
function inicial(a) {
  const prev = POS.get(a.id);
  if (prev && prev.suelto === a.suelto) return prev;
  let k = 0;
  const p = sitio(a, () => hash(`${a.id}:${a.suelto}:${k++}`));
  const pos = { ...p, tx: p.x, ty: p.y, pausa: 0, suelto: a.suelto };
  POS.set(a.id, pos);
  return pos;
}

function cerca(x0, y0, x1, y1, paso = 16) {
  const postes = [];
  for (let x = x0; x <= x1; x += paso) postes.push([x, y0], [x, y1]);
  for (let y = y0 + paso; y < y1; y += paso) postes.push([x0, y], [x1, y]);
  return html`<g class="gan-cerca">
    <rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" class="gan-cerca__riel"/>
    <rect x="${x0 + 2}" y="${y0 + 2}" width="${x1 - x0 - 4}" height="${y1 - y0 - 4}" class="gan-cerca__riel gan-cerca__riel--b"/>
    ${postes.map(([x, y]) => html`<rect x="${x - 1.5}" y="${y - 3}" width="3" height="6" rx="0.8" class="gan-cerca__poste"/>`)}
  </g>`;
}

/** El mapa (SVG). `sel` = id del animal elegido. */
export function terrenoSvg(corral, sel = null) {
  const animales = corral.animales;
  return html`<svg class="gan-mapa" viewBox="0 0 ${W} ${H}" role="group" aria-label="Mapa del terreno: ${animales.length} ${animales.length === 1 ? 'animal' : 'animales'}, ${animales.filter((a) => a.suelto).length} sueltos">
    <rect width="${W}" height="${H}" rx="10" class="gan-mapa__pasto"/>
    ${Array.from({ length: 46 }, (_, i) => html`<path d="M${(hash(`m${i}`) * 360 + 20).toFixed(1)} ${(hash(`n${i}`) * 180 + 22).toFixed(1)} l2 -4 l2 4" class="gan-mapa__mata"/>`)}
    <ellipse cx="${ESTANQUE.cx}" cy="${ESTANQUE.cy}" rx="${ESTANQUE.rx}" ry="${ESTANQUE.ry}" class="gan-mapa__agua"/>
    <g class="gan-mapa__arbol"><circle cx="40" cy="44" r="13"/><circle cx="58" cy="36" r="10"/><circle cx="196" cy="196" r="9"/></g>
    ${cerca(CAMPO.x0 - 8, CAMPO.y0 - 8, CAMPO.x1 + 8, CAMPO.y1 + 8, 18)}
    <rect x="${CORRAL.x0}" y="${CORRAL.y0}" width="${CORRAL.x1 - CORRAL.x0}" height="${CORRAL.y1 - CORRAL.y0}" class="gan-mapa__tierra"/>
    ${cerca(CORRAL.x0, CORRAL.y0, CORRAL.x1, CORRAL.y1, 14)}
    <g class="gan-mapa__establo" transform="translate(${CORRAL.x1 - 30} ${CORRAL.y0 + 2})">
      <rect x="0" y="8" width="26" height="16"/><path d="M-3 9 L13 -2 L29 9 Z"/><rect x="9" y="14" width="8" height="10" class="gan-mapa__puerta"/>
    </g>
    <g class="gan-mapa__heno" transform="translate(${CORRAL.x0 - 26} ${CORRAL.y1 - 14})"><ellipse cx="10" cy="8" rx="11" ry="7"/><path d="M2 7 h16 M4 10 h12"/></g>
    <text x="${(CORRAL.x0 + CORRAL.x1) / 2 - 14}" y="${CORRAL.y1 + 14}" class="gan-mapa__rotulo">Corral</text>
    ${animales.map((a, i) => {
      const p = inicial(a);
      const e = especie(a.especie);
      const est = estadoDe(a);
      return html`<g class="gan-punto gan-punto--${est} ${esCria(a) ? 'gan-punto--cria' : ''} ${a.id === sel ? 'is-sel' : ''}" data-animal="${i}" data-id="${a.id}" transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})">
        <title>${a.nombre} · ${e.nombre}${esCria(a) ? ' (cría)' : ''}${a.suelto ? ' · suelto' : ' · en el corral'}${est !== 'sano' ? ` · ${est}` : ''}</title>
        <circle r="${radio(a) + 6}" class="gan-punto__hit"/>
        ${a.id === sel ? html`<circle r="${radio(a) + 3.5}" class="gan-punto__sel"/>` : ''}
        <circle r="${radio(a)}" class="gan-punto__cuerpo" data-c="${e.color}"/>
      </g>`;
    })}
  </svg>`;
}

/**
 * Pone a caminar a los puntitos. Se para solo cuando el mapa sale del DOM.
 * → función para pararlo.
 */
export function animarTerreno(svg, corral) {
  if (!svg) return () => {};
  const reducido = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const puntos = [...svg.querySelectorAll('.gan-punto')].map((g) => {
    const a = corral.animales[Number(g.dataset.animal)];
    return a ? { g, a, p: inicial(a), vel: (a.enfermo ? 3 : 7 + 6 * hash(a.id)) / (1 + 0.15 * (especie(a.especie)?.lugares ?? 1)) } : null;
  }).filter(Boolean);
  if (reducido || !puntos.length) return () => {};
  let ultimo = performance.now();
  let id = 0;
  const paso = (ahora) => {
    if (!svg.isConnected) return;
    const dt = Math.min(0.1, (ahora - ultimo) / 1000);
    ultimo = ahora;
    for (const { g, a, p, vel } of puntos) {
      if (quieto(a)) continue;
      if (p.pausa > 0) { p.pausa -= dt; continue; }
      const dx = p.tx - p.x;
      const dy = p.ty - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 1) {
        const n = sitio(a);
        // Pasos cortos (pastar) casi siempre; de vez en cuando cruza el terreno.
        const lejos = Math.random() < 0.2;
        p.tx = lejos ? n.x : p.x + (n.x - p.x) * 0.25;
        p.ty = lejos ? n.y : p.y + (n.y - p.y) * 0.25;
        p.pausa = 0.6 + Math.random() * 2.8;
        continue;
      }
      const d = Math.min(dist, vel * dt);
      p.x += (dx / dist) * d;
      p.y += (dy / dist) * d;
      g.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
    }
    id = requestAnimationFrame(paso);
  };
  id = requestAnimationFrame(paso);
  return () => cancelAnimationFrame(id);
}

/** Leyenda: cada especie del terreno con su color y cuántos hay. */
export function leyenda(corral) {
  const cuenta = new Map();
  for (const a of corral.animales) cuenta.set(a.especie, (cuenta.get(a.especie) ?? 0) + 1);
  if (!cuenta.size) return '';
  return html`<ul class="gan-leyenda" aria-label="Leyenda del mapa">${[...cuenta].map(([id, n]) => {
    const e = especie(id);
    return html`<li><i class="gan-leyenda__punto" data-c="${e.color}" aria-hidden="true"></i>${e.icono} ${e.nombre} <b>×${n}</b></li>`;
  })}<li class="gan-leyenda__nota"><i class="gan-leyenda__punto gan-leyenda__punto--enfermo" aria-hidden="true"></i>enfermo · <i class="gan-leyenda__punto gan-leyenda__punto--descuidado" aria-hidden="true"></i>descuidado</li></ul>`;
}
