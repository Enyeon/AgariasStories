// Ciclotecnia: la hoja dibujada en SVG (AgSt 2.07; 2.08 líneas propias, carreteras y lupa).
//
// El Tema base es el círculo grande; cada Mejora le pone un anillo alrededor.
// Los Externos van montados sobre una línea: la más exterior del base o la de
// otro círculo. Dentro del base, los círculos en su orden; en el centro, el que
// alcanza a todos (con sus dos líneas y las runas que dicen qué hace). Las
// carreteras (Conectar, Desconectar, Traspasar) unen dos círculos. En la hoja
// sólo se ve el carácter de cada círculo. Con `energia`, cada trazo lleva una
// copia celeste que se dibuja en orden (lo anima pantalla.js con variables CSS).
import { html, raw } from '../../../ui/dom.js';
import { circuloDe, recorrer, enRuta, lugarPermitido, kDe, esPosicion, esVacio, ANILLOS } from '../../../domain/oficios/ciclotecnia/hoja.js';
import { simular } from '../../../domain/oficios/ciclotecnia/motor.js';

const VB = 560;
const C = VB / 2;
const RB = 150;
const STEP = 22;
const LINEA0 = -Math.PI / 4; // las líneas empiezan arriba a la derecha (dentro empieza arriba)
const RUN = { a: 'ᚨ', b: 'ᛒ', c: 'ᚲ', d: 'ᛞ', e: 'ᛖ', f: 'ᚠ', g: 'ᚷ', h: 'ᚺ', i: 'ᛁ', j: 'ᛃ', k: 'ᚲ', l: 'ᛚ', m: 'ᛗ', n: 'ᚾ', o: 'ᛰ', p: 'ᛈ', q: 'ᚲ', r: 'ᚱ', s: 'ᛊ', t: 'ᛏ', u: 'ᚢ', v: 'ᚹ', w: 'ᚹ', x: 'ᚲᛊ', y: 'ᛃ', z: 'ᛉ', ' ': '᛫' };
/** Texto en futhark (se lee: es la transliteración del castellano). */
export const runas = (t) => String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split('').map((ch) => RUN[ch] ?? '').join('');

const f1 = (n) => Math.round(n * 10) / 10;
const pos = (r, i, n, cx = C, cy = C, desde = -Math.PI / 2) => {
  const a = desde + (2 * Math.PI * i) / Math.max(1, n);
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
};
const k = (ruta) => JSON.stringify(ruta);
const tieneHijos = (n) => Boolean(n?.centro || n?.dentro?.length || n?.linea?.length);
const nombre = (c) => circuloDe(c)?.nombre ?? c;

/**
 * Coloca un círculo y lo que tenga dentro o encima. → [{ nodo, ruta, x, y, r, nivel }]
 * `nivel` es relativo al dibujo (en la lupa, el círculo ampliado es el 0).
 */
function maquetar(n, ruta, x, y, r, nivel, out) {
  out.push({ nodo: n, ruta, x, y, r, nivel });
  if (nivel >= 3) return;
  const dentro = n.dentro ?? [];
  const linea = n.linea ?? [];
  if (n.centro) {
    const rc = r * (dentro.length ? 0.3 : 0.42) * (tieneHijos(n.centro) ? 1.15 : 1);
    maquetar(n.centro, [...ruta, 'centro'], x, y, rc, nivel + 1, out);
  }
  if (dentro.length) {
    const orb = r * (n.centro ? 0.64 : 0.5);
    const rr = Math.min(r * (dentro.length === 1 ? 0.36 : 0.3), (Math.PI * orb) / dentro.length * 0.75);
    dentro.forEach((h, i) => {
      const [hx, hy] = pos(orb, i, dentro.length, x, y);
      maquetar(h, [...ruta, 'dentro', i], hx, hy, rr * (tieneHijos(h) ? 1.2 : 1), nivel + 1, out);
    });
  }
  if (linea.length) {
    const rr = Math.min(r * 0.3, (Math.PI * r) / linea.length * 0.55);
    linea.forEach((h, i) => {
      const [hx, hy] = pos(r, i, linea.length, x, y, LINEA0);
      maquetar(h, [...ruta, 'linea', i], hx, hy, rr, nivel + 1, out);
    });
  }
}

/** Ángulo libre sobre un círculo para su carácter (el hueco más grande entre lo montado en su línea). */
function anguloLibre(n) {
  const l = n?.linea?.length ?? 0;
  if (!l) return Math.PI / 2;
  return LINEA0 + Math.PI / l + (Math.floor(l / 2) * 2 * Math.PI) / l;
}

/** Las dos líneas de una conexión y sus runas (rectas, o en arco para un puente). */
function conexion(out, a, b, { id, texto, tipo = 'conectar', ov }) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L = Math.hypot(dx, dy);
  if (L < a.r + b.r + 18) return false;
  const ux = dx / L;
  const uy = dy / L;
  const px = -uy;
  const py = ux;
  const sx = a.x + ux * (a.r + 6);
  const sy = a.y + uy * (a.r + 6);
  const ex = b.x - ux * (b.r + 6);
  const ey = b.y - uy * (b.r + 6);
  const mx = (sx + ex) / 2;
  const my = (sy + ey) / 2;
  let ang = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (ang > 90 || ang < -90) ang += 180;
  const largo = Math.max(10, Math.hypot(ex - sx, ey - sy) - 10);
  const cls = `cc-via cc-via--${tipo}`;
  if (tipo === 'traspasar') {
    // Puente: un arco que pasa por encima de lo que haya en medio.
    const alto = Math.min(60, L * 0.28);
    const cx = mx + px * alto;
    const cy = my + py * alto;
    for (const o of [-5, 5]) {
      const d = `M${f1(sx + px * o)} ${f1(sy + py * o)} Q${f1(cx + px * o)} ${f1(cy + py * o)} ${f1(ex + px * o)} ${f1(ey + py * o)}`;
      out.push(`<path d="${d}" class="${cls}" stroke-width="1.2" fill="none"></path>`);
      out.push(ov(id, `<path d="${d}" stroke-width="1.8"></path>`));
    }
    const tx = (mx + cx) / 2 + px * (alto / 4);
    const ty = (my + cy) / 2 + py * (alto / 4);
    out.push(`<text x="${f1(tx)}" y="${f1(ty + 3)}" class="cc-runas" font-size="8" transform="rotate(${f1(ang)} ${f1(tx)} ${f1(ty)})" data-n="${id}">${runas(texto)}</text>`);
    return true;
  }
  for (const o of [-6, 6]) {
    if (tipo === 'desconectar') {
      // Carretera cortada: se interrumpe en el medio.
      const cut = 9;
      const ln1 = `x1="${f1(sx + px * o)}" y1="${f1(sy + py * o)}" x2="${f1(mx - ux * cut + px * o)}" y2="${f1(my - uy * cut + py * o)}"`;
      const ln2 = `x1="${f1(mx + ux * cut + px * o)}" y1="${f1(my + uy * cut + py * o)}" x2="${f1(ex + px * o)}" y2="${f1(ey + py * o)}"`;
      out.push(`<line ${ln1} class="${cls}" stroke-width="1.1"></line><line ${ln2} class="${cls}" stroke-width="1.1"></line>`);
      out.push(ov(id, `<line ${ln1} stroke-width="1.8"></line>`));
    } else {
      const ln = `x1="${f1(sx + px * o)}" y1="${f1(sy + py * o)}" x2="${f1(ex + px * o)}" y2="${f1(ey + py * o)}"`;
      out.push(`<line ${ln} class="${cls}" stroke-width="1.1"></line>`);
      out.push(ov(id, `<line ${ln} stroke-width="1.8"></line>`));
    }
  }
  if (tipo === 'desconectar') {
    out.push(`<text x="${f1(mx)}" y="${f1(my + 4)}" class="cc-corte" font-size="12">✕</text>`);
  } else {
    out.push(`<text x="${f1(mx)}" y="${f1(my + 3)}" class="cc-runas" font-size="8.5" textLength="${f1(largo)}" lengthAdjust="spacingAndGlyphs" transform="rotate(${f1(ang)} ${f1(mx)} ${f1(my)})" data-n="${id}">${runas(texto)}</text>`);
  }
  return true;
}

/**
 * Dibujo de la hoja (o, con `lupa`, de un círculo de la hoja ampliado).
 * opts = { sel (círculo elegido en la lista), foco (ruta), culpable (ruta), interactivo, energia, mini, lupa (ruta), desde (id: carretera a medio trazar) }
 * → { svg, nodos: [{ id, ruta, c }], lanes: [id] }
 */
export function dibujarHoja(hoja, opts = {}) {
  const { sel = null, foco = null, culpable = null, interactivo = false, energia = false, mini = false, lupa = null, desde = null, etiquetas = false, paradas = [] } = opts;
  // Dónde se detuvo la energía al probar (2.16): se pinta en rojo, como si estallara.
  const parada = new Set(paradas.map((x) => (typeof x === 'string' ? x : k(x))));
  if (parada.has('canal') && !(hoja.canales > 0)) parada.add('base'); // sin Canal, estalla en el base
  const boom = (x, y, r) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" class="cc-boom"></circle>`;
  const out = [];
  const nodos = [];
  const lanes = [];
  let nodoN = 0;
  const idN = () => { nodoN += 1; return nodoN; };
  const ov = (n, el) => (energia ? el.replace(/^<(\w+)/, `<$1 class="cc-ov" pathLength="100" data-n="${n}"`) : '');
  const selCarretera = circuloDe(sel)?.clase === 'carretera';

  // ── Maqueta ──
  const lay = [];
  const geo = new Map(); // id → { x, y, r }
  let rOut = RB;
  if (lupa) {
    const n = enRuta(hoja, lupa);
    if (n) maquetar(n, lupa, C, C, 165, 0, lay);
  } else {
    const mejoras = Math.min(3, hoja.mejoras ?? 0);
    rOut = RB + STEP * mejoras;
    const orb = RB * 0.62;
    const nd = hoja.dentro.length;
    const rd = Math.min(32, (Math.PI * orb) / Math.max(1, nd) * 0.72);
    hoja.dentro.forEach((n, i) => { const [x, y] = pos(orb, i, nd); maquetar(n, ['dentro', i], x, y, tieneHijos(n) ? Math.min(42, rd * 1.3) : rd, 1, lay); });
    const nl = hoja.linea.length;
    const rl = Math.min(30, (Math.PI * rOut) / Math.max(1, nl) * 0.7);
    hoja.linea.forEach((n, i) => { const [x, y] = pos(rOut, i, nl, C, C, LINEA0); maquetar(n, ['linea', i], x, y, tieneHijos(n) ? Math.min(44, (Math.PI * rOut) / Math.max(1, nl) * 0.7) : rl, 1, lay); });
    if (hoja.centro) maquetar(hoja.centro, ['centro'], C, C, tieneHijos(hoja.centro) ? 50 : 30, 1, lay);
    // El piso (2.19): sobre la primera Mejora, desfasado para no chocar con la línea.
    const np = (hoja.piso ?? []).length;
    if (np) {
      const rp = RB + STEP;
      const rr = Math.min(17, (Math.PI * rp) / np * 0.45);
      hoja.piso.forEach((n, i) => { const [x, y] = pos(rp, i, np, C, C, LINEA0 + Math.PI / Math.max(2, np)); maquetar(n, ['piso', i], x, y, rr, 1, lay); });
    }
    // Las carreteras del base salen de su carácter (sobre su línea, en el hueco libre).
    const a = anguloLibre(hoja);
    geo.set('base', { x: C + rOut * Math.cos(a), y: C + rOut * Math.sin(a), r: 15 });
  }
  lay.forEach((g) => geo.set(g.nodo.id, g));

  // ── El base ──
  if (!lupa) {
    const baseN = 0;
    const mejoras = Math.min(3, hoja.mejoras ?? 0);
    for (let m = mejoras; m >= 1; m -= 1) {
      const r = RB + STEP * m;
      out.push(`<circle cx="${C}" cy="${C}" r="${r}" class="cc-trazo" stroke-width="2"></circle>`);
      out.push(ov(baseN, `<circle cx="${C}" cy="${C}" r="${r}" stroke-width="3"></circle>`));
    }
    out.push(`<circle cx="${C}" cy="${C}" r="${RB}" class="${hoja.base ? 'cc-base' : 'cc-base is-empty'}" stroke-width="2.6"></circle>`);
    out.push(`<circle cx="${C}" cy="${C}" r="${RB - 7}" class="cc-trazo" stroke-width="1"></circle>`);
    out.push(ov(baseN, `<circle cx="${C}" cy="${C}" r="${RB}" stroke-width="3.4"></circle>`));
    out.push(ov(baseN, `<circle cx="${C}" cy="${C}" r="${RB - 7}" stroke-width="1.8"></circle>`));
    out.push(`<circle cx="${C}" cy="${C}" r="${f1(RB * 0.62)}" class="cc-guia"></circle>`);
    // Anillos exteriores (2.19): el Detallador (runas) por fuera de las Mejoras y la Protección por fuera de todo.
    const rDet = rOut + 15;
    if (hoja.detallador) {
      const texto = 'ᛞᛖᛏᚨᛚᛚᛖ'.repeat(12);
      const nRun = Math.floor((2 * Math.PI * rDet) / 11);
      for (let i = 0; i < nRun; i += 1) {
        const a = (i / nRun) * 2 * Math.PI;
        const x = C + rDet * Math.cos(a);
        const y = C + rDet * Math.sin(a);
        out.push(`<text x="${f1(x)}" y="${f1(y + 3)}" class="cc-runas cc-detallador" font-size="9" transform="rotate(${f1((a * 180) / Math.PI + 90)} ${f1(x)} ${f1(y)})" data-n="${baseN}">${texto[i % texto.length]}</text>`);
      }
    }
    if (hoja.proteccion) {
      const rPro = rOut + (hoja.detallador ? 30 : 16);
      out.push(`<circle cx="${C}" cy="${C}" r="${f1(rPro)}" class="cc-trazo cc-proteccion" stroke-width="2.4"></circle><circle cx="${C}" cy="${C}" r="${f1(rPro + 5)}" class="cc-trazo cc-proteccion" stroke-width="1"></circle>`);
      out.push(ov(baseN, `<circle cx="${C}" cy="${C}" r="${f1(rPro)}" stroke-width="3"></circle>`));
    }
    if (hoja.base) {
      // El carácter del base, en el hueco más grande de su línea (no lo tapa nada).
      const a = anguloLibre(hoja);
      const bx = C + rOut * Math.cos(a);
      const by = C + rOut * Math.sin(a);
      const data = interactivo ? ` data-cc-nodo='[]' tabindex="0" role="button" aria-label="Base: ${nombre(hoja.base)}"` : '';
      if (parada.has('base')) out.push(`<g class="cc-parada">${boom(bx, by, 26)}</g>`);
      out.push(`<g class="cc-nodo cc-nodo--base${desde === 'base' ? ' is-foco' : ''}${parada.has('base') ? ' is-parada' : ''}"${data}><rect x="${f1(bx - 15)}" y="${f1(by - 12)}" width="30" height="24" rx="4" class="cc-papel"></rect>`);
      out.push(`<text x="${f1(bx)}" y="${f1(by + 7)}" class="cc-k" font-size="18" data-n="${baseN}">${circuloDe(hoja.base)?.k ?? '?'}${mejoras ? `<tspan font-size="11">${'ᛰ'.repeat(mejoras)}</tspan>` : ''}</text></g>`);
      // Los Canales: enchufados al base, por fuera del anillo (2.11).
      for (let i = 0; i < (hoja.canales ?? 0); i += 1) {
        const ac = a + 0.32 * (i + 1);
        const px = C + (rOut + 30) * Math.cos(ac);
        const py = C + (rOut + 30) * Math.sin(ac);
        out.push(`<line x1="${f1(C + rOut * Math.cos(ac))}" y1="${f1(C + rOut * Math.sin(ac))}" x2="${f1(px)}" y2="${f1(py)}" class="cc-trazo" stroke-width="1.4"></line>`);
        if (parada.has('canal') && i === 0) out.push(`<g class="cc-parada">${boom(px, py, 22)}</g>`);
        out.push(`<g class="cc-canal${(hoja.canales ?? 0) > 1 ? ' is-culpa' : ''}${parada.has('canal') ? ' is-parada' : ''}"><title>Canal: la entrada de la energía</title><rect x="${f1(px - 12)}" y="${f1(py - 11)}" width="24" height="22" rx="4" class="cc-papel"></rect><text x="${f1(px)}" y="${f1(py + 6)}" class="cc-k" font-size="15" data-n="${baseN}">ᛚ</text></g>`);
      }
    }
  }

  // ── Carreteras (debajo de los círculos, salvo los puentes). Desde 2.16 el centro
  // ya no dibuja líneas propias hacia los demás: las conexiones son sólo las carreteras.
  const conexiones = [];
  (hoja.enlaces ?? []).forEach((e, i) => {
    const a = geo.get(e.de);
    const b = geo.get(e.a);
    if (a && b) conexiones.push({ a, b, texto: `${e.tipo} ${e.de === 'base' ? nombre(hoja.base) : nombre(a.nodo?.c)} ${e.a === 'base' ? nombre(hoja.base) : nombre(b.nodo?.c)}`, tipo: e.tipo, enlace: i });
  });
  const dibujarConexion = (cx) => {
    const id = idN();
    const sel2 = interactivo && cx.enlace !== undefined;
    if (sel2) out.push(`<g class="cc-carretera${foco && foco[0] === 'enlace' && foco[1] === cx.enlace ? ' is-foco' : ''}" data-cc-enlace="${cx.enlace}" tabindex="0" role="button" aria-label="Carretera: ${cx.tipo}">`);
    if (conexion(out, cx.a, cx.b, { id, texto: cx.texto, tipo: cx.tipo, ov })) lanes.push({ id, tipo: cx.tipo });
    if (sel2) out.push('</g>');
  };
  conexiones.filter((x) => x.tipo !== 'traspasar').forEach(dibujarConexion);

  // ── Los círculos ──
  for (const g of lay) {
    const { nodo: n, ruta, x, y, r } = g;
    const id = idN();
    nodos.push({ id, ruta, c: n.c, nid: n.id });
    const esFoco = foco && k(foco) === k(ruta);
    const esCulpa = culpable && k(culpable) === k(ruta);
    const esDesde = desde && desde === n.id;
    const desc = circuloDe(n.c)?.desconocido;
    const esParada = parada.has(k(ruta));
    if (esParada) out.push(`<g class="cc-parada">${boom(x, y, r * 1.6)}</g>`);
    const cls = `cc-nodo${esParada ? ' is-parada' : ''}${esFoco || esDesde ? ' is-foco' : ''}${esCulpa ? ' is-culpa' : ''}${g.nivel === 0 ? ' is-lupa' : ''}${desc ? ' is-desc' : ''}${esVacio(n.c) ? ' is-vacio' : ''}`;
    const quien = `${n.et ? `${n.et} · ` : ''}${nombre(n.c)}`;
    const data = interactivo ? ` data-cc-nodo='${k(ruta)}' tabindex="0" role="button" aria-label="${quien}"` : '';
    out.push(`<g class="${cls}"${data}><title>${quien}</title>`);
    for (let m = Math.min(2, n.mejoras ?? 0); m >= 1; m -= 1) out.push(`<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r + 4 * m)}" class="cc-trazo" stroke-width="1.2"></circle>`);
    out.push(`<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" class="cc-circ" stroke-width="${r > 16 ? 2 : 1.3}"></circle>`);
    out.push(ov(id, `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" stroke-width="${r > 16 ? 2.8 : 2}"></circle>`));
    const ch = kDe(n);
    // Vista ampliada (2.14): la identidad de cada círculo bajo él.
    if (etiquetas && n.et && r >= 5) out.push(`<text x="${f1(x)}" y="${f1(y + r + 9)}" class="cc-et">${n.et}</text>`);
    if (!tieneHijos(n)) {
      out.push(`<text x="${f1(x)}" y="${f1(y + r * 0.32)}" class="cc-k" font-size="${f1(r * (esPosicion(n.c) ? 0.5 : 0.9))}" data-n="${id}">${ch}</text>`);
    } else {
      // Con algo dentro o encima, su carácter va sobre su borde, en un hueco libre.
      const a = anguloLibre(n);
      const fs = Math.max(8, r * 0.3);
      const bx = x + r * Math.cos(a);
      const by = y + r * Math.sin(a);
      out.push(`<rect x="${f1(bx - fs * 0.62)}" y="${f1(by - fs * 0.62)}" width="${f1(fs * 1.24)}" height="${f1(fs * 1.24)}" rx="2" class="cc-papel"></rect>`);
      out.push(`<text x="${f1(bx)}" y="${f1(by + fs * 0.36)}" class="cc-k" font-size="${f1(fs)}" data-n="${id}">${ch}</text>`);
    }
    out.push('</g>');
  }
  conexiones.filter((x) => x.tipo === 'traspasar').forEach(dibujarConexion);

  // ── Huecos donde poner el círculo elegido ──
  const hueco = (x, y, r, donde, etiqueta) => out.push(`<g class="cc-hueco" data-cc-hueco='${JSON.stringify(donde)}' tabindex="0" role="button" aria-label="${etiqueta}"><circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}"></circle><text x="${f1(x)}" y="${f1(y + r * 0.35)}" font-size="${f1(r)}">+</text></g>`);
  if (interactivo && sel && !selCarretera) {
    const clase = circuloDe(sel)?.clase;
    if (lupa) {
      const g = lay[0];
      const n = g?.nodo;
      if (n && sel === 'mejora') {
        out.push(`<g class="cc-hueco cc-hueco--anillo" data-cc-hueco='${JSON.stringify({ ruta: lupa, lugar: 'mejora' })}' tabindex="0" role="button" aria-label="Ampliar este círculo"><circle cx="${C}" cy="${C}" r="${f1(g.r + 14)}" fill="none"></circle></g>`);
      } else if (n) {
        const permitido = (lugar) => lugarPermitido(hoja, { ruta: lupa, lugar });
        if (!n.centro && permitido('centro')) hueco(C, C, 22, { ruta: lupa, lugar: 'centro' }, 'Poner en su centro');
        if (permitido('dentro')) {
          const nd = n.dentro?.length ?? 0;
          const [x1, y1] = pos(g.r * (n.centro ? 0.64 : 0.5), nd, nd + 1);
          hueco(x1, y1, 18, { ruta: lupa, lugar: 'dentro' }, `Poner dentro, posición ${nd + 1}`);
        }
        if (permitido('linea')) {
          const nl = n.linea?.length ?? 0;
          const [x2, y2] = pos(g.r, nl, nl + 1, C, C, LINEA0);
          hueco(x2, y2, 18, { ruta: lupa, lugar: 'linea' }, `Montar sobre su línea, posición ${nl + 1}`);
        }
      }
    } else if (!hoja.base) {
      out.push(`<g class="cc-hueco cc-hueco--base" data-cc-hueco='${JSON.stringify({ ruta: [], lugar: 'base' })}' tabindex="0" role="button" aria-label="Poner como Tema base"><circle cx="${C}" cy="${C}" r="${RB - 14}"></circle><text x="${C}" y="${C + 8}" font-size="22">${clase === 'tema' ? 'Tema base' : 'Primero, un Tema base'}</text></g>`);
    } else if (ANILLOS.includes(sel)) {
      const r = rOut + (sel === 'proteccion' ? 34 : 15);
      out.push(`<g class="cc-hueco cc-hueco--anillo" data-cc-hueco='${JSON.stringify({ ruta: [], lugar: sel })}' tabindex="0" role="button" aria-label="${sel === 'proteccion' ? 'Rodear todo con la Protección' : 'Trazar el Detallador por fuera de las Mejoras'}"><circle cx="${C}" cy="${C}" r="${f1(r)}" fill="none"></circle></g>`);
    } else if (sel === 'canal') {
      out.push(`<g class="cc-hueco cc-hueco--anillo" data-cc-hueco='${JSON.stringify({ ruta: [], lugar: 'canal' })}' tabindex="0" role="button" aria-label="Enchufar un Canal al base"><circle cx="${C}" cy="${C}" r="${f1(rOut + STEP)}" fill="none"></circle></g>`);
    } else if (sel === 'mejora') {
      out.push(`<g class="cc-hueco cc-hueco--anillo" data-cc-hueco='${JSON.stringify({ ruta: [], lugar: 'mejora' })}' tabindex="0" role="button" aria-label="Ampliar el círculo base"><circle cx="${C}" cy="${C}" r="${f1(rOut + STEP)}" fill="none"></circle></g>`);
    } else {
      const orb = RB * 0.62;
      const nd = hoja.dentro.length;
      const nl = hoja.linea.length;
      if (!hoja.centro) hueco(C, C, 22, { ruta: [], lugar: 'centro' }, 'Poner en el centro');
      const [x1, y1] = pos(orb, nd, nd + 1);
      hueco(x1, y1, 20, { ruta: [], lugar: 'dentro' }, `Poner dentro, posición ${nd + 1}`);
      const [x2, y2] = pos(rOut, nl, nl + 1, C, C, LINEA0);
      hueco(x2, y2, 20, { ruta: [], lugar: 'linea' }, `Montar sobre la línea, posición ${nl + 1}`);
      // El piso (2.19): con un Detallador y dos Mejoras, la primera Mejora admite círculos.
      if (hoja.detallador && hoja.mejoras >= 2 && !esVacio(sel)) {
        const np = (hoja.piso ?? []).length;
        const [x3, y3] = pos(RB + STEP, np, np + 1, C, C, LINEA0 + Math.PI / Math.max(2, np + 1));
        hueco(x3, y3, 16, { ruta: [], lugar: 'piso' }, `Montar sobre el piso (la primera Mejora), posición ${np + 1}`);
      }
    }
  }

  const label = lupa ? `Lupa: ${nombre(enRuta(hoja, lupa)?.c)}` : hoja.base ? `Hoja: base ${nombre(hoja.base)}, ${recorrer(hoja).length} círculos` : 'Hoja en blanco';
  return { svg: html`<svg viewBox="0 0 ${VB} ${VB}" class="cc-svg${mini ? ' cc-svg--mini' : ''}${lupa ? ' cc-svg--lupa' : ''}${energia ? ' cc-svg--energia' : ''}" role="img" aria-label="${label}">${raw(out.join(''))}</svg>`, nodos, lanes };
}

/**
 * Orden del energizado (2.11): el pulso en que la energía llega a cada círculo
 * según el motor; lo que nunca la recibe no se enciende. → Map(id de dibujo → paso)
 */
export function ordenEnergia(hoja, nodos, lanes) {
  const sim = simular(hoja);
  const paso = new Map();
  for (const n of nodos) paso.set(n.id, sim.llega.get(n.nid) ?? 99);
  lanes.forEach((l) => paso.set(l.id, l.tipo === 'desconectar' ? 99 : 1));
  paso.set(0, sim.activo.get('base') ?? 99);
  return paso;
}
