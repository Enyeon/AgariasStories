// Ciclotecnia (AgSt 2.07): la hoja dibujada en SVG.
//
// El Tema base es el círculo grande; cada Mejora le pone un anillo alrededor.
// Los Externos van montados sobre la línea más exterior; dentro del base,
// los círculos en su orden; en el centro, el que alcanza a todos (con sus
// dos líneas y las runas que dicen qué hace). En la hoja sólo se ve el
// carácter de cada círculo. Con `energia`, cada trazo lleva una copia celeste
// que se dibuja en orden (lo anima pantalla.js con variables CSS).
import { html, raw } from '../../../ui/dom.js';
import { circuloDe, recorrer, enRuta } from '../../../domain/oficios/ciclotecnia/hoja.js';

const VB = 500;
const C = VB / 2;
const RB = 140;
const STEP = 22;
const RUN = { a: 'ᚨ', b: 'ᛒ', c: 'ᚲ', d: 'ᛞ', e: 'ᛖ', f: 'ᚠ', g: 'ᚷ', h: 'ᚺ', i: 'ᛁ', j: 'ᛃ', k: 'ᚲ', l: 'ᛚ', m: 'ᛗ', n: 'ᚾ', o: 'ᛟ', p: 'ᛈ', q: 'ᚲ', r: 'ᚱ', s: 'ᛊ', t: 'ᛏ', u: 'ᚢ', v: 'ᚹ', w: 'ᚹ', x: 'ᚲᛊ', y: 'ᛃ', z: 'ᛉ', ' ': '᛫' };
/** Texto en futhark (se lee: es la transliteración del castellano). */
export const runas = (t) => String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split('').map((ch) => RUN[ch] ?? '').join('');

const f1 = (n) => Math.round(n * 10) / 10;
const pos = (r, i, n, cx = C, cy = C, desde = -Math.PI / 2) => {
  const a = desde + (2 * Math.PI * i) / Math.max(1, n);
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
};
const k = (ruta) => JSON.stringify(ruta);

/**
 * Dibujo de la hoja.
 * opts = { sel (círculo elegido en la lista), foco (ruta), culpable (ruta), interactivo, energia, mini }
 */
export function dibujarHoja(hoja, opts = {}) {
  const { sel = null, foco = null, culpable = null, interactivo = false, energia = false, mini = false } = opts;
  const out = [];
  const nodos = [];
  let nodoN = 0;
  const idN = () => { nodoN += 1; return nodoN; };
  const ov = (n, el) => (energia ? el.replace(/^<(\w+)/, `<$1 class="cc-ov" pathLength="100" data-n="${n}"`) : '');
  const mejoras = Math.min(3, hoja.mejoras ?? 0);
  const rOut = RB + STEP * mejoras;

  // El base (y sus anillos de Mejora).
  const baseN = 0;
  const baseClass = hoja.base ? 'cc-base' : 'cc-base is-empty';
  for (let m = mejoras; m >= 1; m -= 1) {
    const r = RB + STEP * m;
    out.push(`<circle cx="${C}" cy="${C}" r="${r}" class="cc-trazo" stroke-width="2"></circle>`);
    out.push(ov(baseN, `<circle cx="${C}" cy="${C}" r="${r}" stroke-width="3"></circle>`));
  }
  out.push(`<circle cx="${C}" cy="${C}" r="${RB}" class="${baseClass}" stroke-width="2.6"></circle>`);
  out.push(`<circle cx="${C}" cy="${C}" r="${RB - 7}" class="cc-trazo" stroke-width="1"></circle>`);
  out.push(ov(baseN, `<circle cx="${C}" cy="${C}" r="${RB}" stroke-width="3.4"></circle>`));
  out.push(ov(baseN, `<circle cx="${C}" cy="${C}" r="${RB - 7}" stroke-width="1.8"></circle>`));
  out.push(`<circle cx="${C}" cy="${C}" r="${f1(RB * 0.62)}" class="cc-guia"></circle>`);
  if (hoja.base) {
    const ch = circuloDe(hoja.base)?.k ?? '?';
    out.push(`<rect x="${C - 15}" y="${C + RB - 12}" width="30" height="24" rx="4" class="cc-papel"></rect>`);
    out.push(`<text x="${C}" y="${C + RB + 7}" class="cc-k" font-size="18" data-n="${baseN}">${ch}</text>`);
    if (mejoras) out.push(`<text x="${C}" y="${f1(C + rOut + 7)}" class="cc-k cc-k--mini" font-size="13" data-n="${baseN}">${'拡'.repeat(mejoras)}</text>`);
  }

  // Un círculo y lo que tenga dentro.
  const nodo = (n, ruta, cx, cy, r, prof) => {
    const id = idN();
    nodos.push({ id, ruta, cx, cy, r, c: n.c });
    const esFoco = foco && k(foco) === k(ruta);
    const esCulpa = culpable && k(culpable) === k(ruta);
    const cls = `cc-nodo${esFoco ? ' is-foco' : ''}${esCulpa ? ' is-culpa' : ''}`;
    const data = interactivo ? ` data-cc-nodo='${k(ruta)}' tabindex="0" role="button" aria-label="${circuloDe(n.c)?.nombre ?? n.c}"` : '';
    out.push(`<g class="${cls}"${data}>`);
    for (let m = Math.min(2, n.mejoras ?? 0); m >= 1; m -= 1) {
      out.push(`<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(r + 5 * m)}" class="cc-trazo" stroke-width="1.2"></circle>`);
    }
    out.push(`<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(r)}" class="cc-circ" stroke-width="${r > 16 ? 2 : 1.4}"></circle>`);
    out.push(ov(id, `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(r)}" stroke-width="${r > 16 ? 2.8 : 2}"></circle>`));
    const hijos = n.dentro ?? [];
    const lleno = hijos.length || n.centro;
    const ch = circuloDe(n.c)?.k ?? '?';
    if (!lleno) out.push(`<text x="${f1(cx)}" y="${f1(cy + r * 0.32)}" class="cc-k" font-size="${f1(r * 0.9)}" data-n="${id}">${ch}</text>`);
    else out.push(`<text x="${f1(cx)}" y="${f1(cy - r * 0.62)}" class="cc-k" font-size="${f1(Math.max(8, r * 0.34))}" data-n="${id}">${ch}</text>`);
    out.push('</g>');
    if (prof >= 4) return;
    if (n.centro) nodo(n.centro, [...ruta, 'centro'], cx, cy + (hijos.length ? 0 : 0), f1(r * (hijos.length ? 0.26 : 0.34)), prof + 1);
    hijos.forEach((h, i) => {
      const orb = r * 0.6;
      const rr = Math.min(r * 0.28, (Math.PI * orb) / Math.max(1, hijos.length) * 0.75);
      const [x, y] = pos(orb, i, hijos.length, cx, cy);
      nodo(h, [...ruta, 'dentro', i], x, y, rr, prof + 1);
    });
  };

  // Dentro del base, en su orden.
  const orb = RB * 0.62;
  const nd = hoja.dentro.length;
  const rDentro = Math.min(30, (Math.PI * orb) / Math.max(1, nd) * 0.72);
  const posDentro = hoja.dentro.map((_, i) => pos(orb, i, nd));
  // Centro.
  const rCentro = 30;
  // Línea.
  const nl = hoja.linea.length;
  const rLinea = Math.min(26, (Math.PI * rOut) / Math.max(1, nl) * 0.7);
  const LINEA0 = -Math.PI / 4; // la línea empieza arriba a la derecha (dentro empieza arriba)
  const posLinea = hoja.linea.map((_, i) => pos(rOut, i, nl, C, C, LINEA0));

  // Conexiones del centro: dos líneas que no llegan a tocar y runas entre ellas.
  const lanes = [];
  if (hoja.centro) {
    const verbo = circuloDe(hoja.centro.c)?.verbo ?? '';
    const destinos = [
      ...hoja.dentro.map((n, i) => ({ n, x: posDentro[i][0], y: posDentro[i][1], r: rDentro })),
      ...hoja.linea.map((n, i) => ({ n, x: posLinea[i][0], y: posLinea[i][1], r: rLinea })),
    ];
    destinos.forEach((d) => {
      const dx = d.x - C;
      const dy = d.y - C;
      const L = Math.hypot(dx, dy);
      if (L < rCentro + d.r + 24) return;
      const ux = dx / L;
      const uy = dy / L;
      const px = -uy;
      const py = ux;
      const sx = C + ux * (rCentro + 7);
      const sy = C + uy * (rCentro + 7);
      const ex = d.x - ux * (d.r + 7);
      const ey = d.y - uy * (d.r + 7);
      const id = idN();
      lanes.push(id);
      for (const o of [-6, 6]) {
        const ln = `x1="${f1(sx + px * o)}" y1="${f1(sy + py * o)}" x2="${f1(ex + px * o)}" y2="${f1(ey + py * o)}"`;
        out.push(`<line ${ln} class="cc-trazo" stroke-width="1.1"></line>`);
        out.push(ov(id, `<line ${ln} stroke-width="1.8"></line>`));
      }
      let ang = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (ang > 90 || ang < -90) ang += 180;
      const mx = (sx + ex) / 2;
      const my = (sy + ey) / 2;
      const largo = Math.max(10, Math.hypot(ex - sx, ey - sy) - 8);
      out.push(`<text x="${f1(mx)}" y="${f1(my + 3)}" class="cc-runas" font-size="8.5" textLength="${f1(largo)}" lengthAdjust="spacingAndGlyphs" transform="rotate(${f1(ang)} ${f1(mx)} ${f1(my)})" data-n="${id}">${runas(`${verbo} ${circuloDe(d.n.c)?.nombre ?? ''}`)}</text>`);
    });
  }

  if (hoja.centro) nodo(hoja.centro, ['centro'], C, C, rCentro, 1);
  hoja.dentro.forEach((n, i) => nodo(n, ['dentro', i], posDentro[i][0], posDentro[i][1], rDentro, 1));
  hoja.linea.forEach((n, i) => nodo(n, ['linea', i], posLinea[i][0], posLinea[i][1], rLinea, 1));

  // Huecos donde poner el círculo elegido.
  if (interactivo && sel) {
    const hueco = (x, y, r, donde, etiqueta) => out.push(`<g class="cc-hueco" data-cc-hueco='${JSON.stringify(donde)}' tabindex="0" role="button" aria-label="${etiqueta}"><circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}"></circle><text x="${f1(x)}" y="${f1(y + r * 0.35)}" font-size="${f1(r)}">+</text></g>`);
    const clase = circuloDe(sel)?.clase;
    if (!hoja.base || (clase === 'tema' && !hoja.base)) {
      out.push(`<g class="cc-hueco cc-hueco--base" data-cc-hueco='${JSON.stringify({ ruta: [], lugar: 'base' })}' tabindex="0" role="button" aria-label="Poner como Tema base"><circle cx="${C}" cy="${C}" r="${RB - 14}"></circle><text x="${C}" y="${C + 8}" font-size="22">${clase === 'tema' ? 'Tema base' : 'Primero, un Tema base'}</text></g>`);
    } else if (sel === 'mejora') {
      out.push(`<g class="cc-hueco cc-hueco--anillo" data-cc-hueco='${JSON.stringify({ ruta: [], lugar: 'mejora' })}' tabindex="0" role="button" aria-label="Ampliar el círculo base"><circle cx="${C}" cy="${C}" r="${f1(rOut + STEP)}" fill="none"></circle></g>`);
    } else {
      if (!hoja.centro) hueco(C, C, 22, { ruta: [], lugar: 'centro' }, 'Poner en el centro');
      const [x1, y1] = pos(orb, nd, nd + 1);
      hueco(x1, y1, Math.min(22, rDentro), { ruta: [], lugar: 'dentro' }, `Poner dentro, posición ${nd + 1}`);
      const [x2, y2] = pos(rOut, nl, nl + 1, C, C, LINEA0);
      hueco(x2, y2, Math.min(20, rLinea), { ruta: [], lugar: 'linea' }, `Poner sobre la línea, posición ${nl + 1}`);
    }
  }

  const label = hoja.base ? `Hoja: base ${circuloDe(hoja.base)?.nombre}, ${recorrer(hoja).length} círculos` : 'Hoja en blanco';
  return { svg: html`<svg viewBox="0 0 ${VB} ${VB}" class="cc-svg${mini ? ' cc-svg--mini' : ''}${energia ? ' cc-svg--energia' : ''}" role="img" aria-label="${label}">${raw(out.join(''))}</svg>`, nodos, lanes };
}

/** Orden del energizado: centro → conectores → resto → base. → Map(id → paso) */
export function ordenEnergia(hoja, nodos, lanes) {
  const conector = new Set(['conectar', 'desconectar', 'traspasar']);
  const paso = new Map();
  const centro = nodos.find((n) => n.ruta.length === 1 && n.ruta[0] === 'centro');
  // Sin centro: empieza por el más simple (el que no tiene nada dentro), al azar entre ellos.
  let inicio = centro;
  if (!inicio && nodos.length) {
    const simples = nodos.filter((n) => { const x = enRuta(hoja, n.ruta); return !x?.dentro?.length && !x?.centro; });
    const lista = simples.length ? simples : nodos;
    inicio = lista[Math.floor(Math.random() * lista.length)];
  }
  if (inicio) paso.set(inicio.id, 0);
  lanes.forEach((id) => paso.set(id, 1));
  nodos.filter((n) => conector.has(n.c) && !paso.has(n.id)).forEach((n) => paso.set(n.id, 2));
  nodos.filter((n) => !paso.has(n.id)).forEach((n) => paso.set(n.id, 3 + (n.ruta.length > 2 ? 1 : 0)));
  paso.set(0, 6);
  return paso;
}

