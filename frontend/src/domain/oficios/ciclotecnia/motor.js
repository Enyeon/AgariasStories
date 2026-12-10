/**
 * Ciclotecnia: el motor de energía (AgSt 2.11). Modelo completo en
 * claude/ciclotecnia-modelo-energia.md.
 *
 * Simula la energía pulso a pulso. Determinista: la misma hoja da siempre lo mismo.
 *
 *   Entrada   el único ᛚ Canal enchufado al base entrega la energía al centro
 *             del base (o, sin centro, al primero de su línea; o al primero de dentro).
 *   Vínculos  (cada uno pasa la energía UNA vez, la primera vez que su origen se energiza)
 *     · un círculo → su centro, el primero de su línea y los de dentro (en orden)
 *     · el centro de P → el primero de la línea de P y los de dentro de P (su alcance)
 *     · sobre una línea: cada uno → el siguiente; el último → vuelve a P (cierra el anillo)
 *     · carreteras: Conectar y Puente en los dos sentidos; Direccional de A a B;
 *       Condicional de A a B cuando se cumple su condición; Desconectar corta todo
 *       paso entre A y B.
 *   Cargas    cada llegada da 1 carga. Un círculo se energiza con la primera (y
 *             reparte entonces lo suyo) y se ACTIVA cuando junta su demanda.
 *   Depósito  guarda lo que sobra en su contenedor; el Núcleo lo reparte a quien
 *             se energizó pero no juntó su demanda.
 *   Base      el Tema base se activa último, cuando la energía vuelve a él.
 */
import { CICLO, circuloDe, recorrer, esPosicion, esVacio } from './hoja.js';

const M = CICLO.motor;
const CAR = CICLO.carreteras;
const par = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Lo que necesita un círculo para activarse: su demanda, +1 por Mejora, −1 por cada Soporte que lo sostiene. */
export function demandaDe(nodo) {
  if (esVacio(nodo.c)) return 0;
  const def = circuloDe(nodo.c);
  if (!def || def.desconocido) return 1;
  const base = def.demanda ?? 1;
  if (base <= 0) return 0;
  const hijos = [nodo.centro, ...(nodo.linea ?? []), ...(nodo.dentro ?? [])].filter(Boolean);
  const soportes = hijos.filter((x) => x.c === 'soporte').length;
  return Math.max(1, base + (nodo.mejoras ?? 0) - soportes);
}

/**
 * → { entrada, llega: Map(id→pulso), activo: Map(id→pulso), cargas: Map, demanda: Map,
 *     vuelve (pulso en que la energía volvió al base | null), ultimo,
 *     disparadas: Set(clave de vínculo), cortes: [{ de, a, i }], guardado, repartido: [{ id, n, nucleo }],
 *     condiciones: [{ i, motivo }] }
 * `x` de cada id está en `info` (lo de recorrer).
 */
export function simular(hoja) {
  const todos = recorrer(hoja);
  const info = new Map(todos.map((x) => [x.nodo.id, x]));
  const demanda = new Map(todos.map((x) => [x.nodo.id, demandaDe(x.nodo)]));
  const llega = new Map();
  const activo = new Map();
  const cargas = new Map();
  const disparadas = new Set();
  const enlaces = hoja.enlaces ?? [];
  const cortados = new Set(enlaces.filter((e) => e.tipo === 'desconectar').map((e) => par(e.de, e.a)));
  const out = { info, entrada: null, llega, activo, cargas, demanda, vuelve: null, ultimo: 0, disparadas, cortes: [], guardado: 0, repartido: [], condiciones: [] };

  // Vínculos que salen de un círculo (sin las Condicionales).
  const contenedorDe = (x) => (x.padre ? x.padre : hoja);
  const idDe = (n) => (n === hoja ? 'base' : n.id);
  function salidas(id) {
    const v = [];
    const x = info.get(id);
    if (!x) return v;
    const n = x.nodo;
    if (n.centro) v.push({ a: n.centro.id, d: 1, k: 'j' });
    if (n.linea?.length) v.push({ a: n.linea[0].id, d: 1, k: 'j' });
    (n.dentro ?? []).forEach((y, i) => v.push({ a: y.id, d: 1 + i, k: 'j' }));
    const P = contenedorDe(x);
    if (x.lugar === 'centro') {
      if (P.linea?.length) v.push({ a: P.linea[0].id, d: 1, k: 'c' });
      if (P === hoja && P.piso?.length) v.push({ a: P.piso[0].id, d: 1, k: 'c' }); // el piso (2.19), como otra línea del base
      (P.dentro ?? []).forEach((y, i) => v.push({ a: y.id, d: 1 + i, k: 'c' }));
    }
    if (x.lugar === 'linea' || x.lugar === 'piso') v.push(x.i < x.hermanos.length - 1 ? { a: x.hermanos[x.i + 1].id, d: 1, k: 'r' } : { a: idDe(P), d: 1, k: 'v' });
    enlaces.forEach((e, i) => {
      const dir = CAR[e.tipo]?.energia;
      if (dir === 'ambos' && (e.de === id || e.a === id)) v.push({ a: e.de === id ? e.a : e.de, d: 1, k: `e${i}` });
      if (dir === 'ida' && e.tipo !== 'condicional' && e.de === id) v.push({ a: e.a, d: 1, k: `e${i}` });
    });
    // El Vacío no se conecta con nada (2.19).
    return v.filter((w) => !esVacio(info.get(w.a)?.nodo.c));
  }

  const cola = [];
  const programar = (de, v, t) => {
    const clave = `${de}>${v.a}#${v.k}`;
    if (disparadas.has(clave)) return;
    if (cortados.has(par(de, v.a))) {
      if (!out.cortes.some((c) => c.de === de && c.a === v.a)) out.cortes.push({ de, a: v.a });
      return;
    }
    disparadas.add(clave);
    cola.push({ t: t + v.d, id: v.a, de });
  };
  const pendientes = enlaces.map((e, i) => ({ e, i, desde: null, hecho: false })).filter((p) => p.e.tipo === 'condicional');

  function llegar(id, t) {
    if (id === 'base') {
      cargas.set('base', (cargas.get('base') ?? 0) + 1);
      if (out.vuelve === null) out.vuelve = t;
      return;
    }
    cargas.set(id, (cargas.get(id) ?? 0) + 1);
    if (!llega.has(id)) {
      llega.set(id, t);
      for (const v of salidas(id)) programar(id, v, t);
      for (const p of pendientes) if (p.e.de === id && p.desde === null) p.desde = t;
    }
    if (!activo.has(id) && cargas.get(id) >= demanda.get(id)) activo.set(id, t);
  }

  function condicionCumple(p, t) {
    const { si } = p.e;
    if (si.tipo === 'activo') return activo.has(si.ref) && activo.get(si.ref) <= t;
    if (si.tipo === 'cargas') return (cargas.get(si.ref) ?? 0) >= si.n;
    return !activo.has(si.ref) || activo.get(si.ref) > p.desde; // 'inactivo': se mira cuando sale la energía
  }
  function revisarCondicionales(t) {
    for (const p of pendientes) {
      if (p.hecho || p.desde === null) continue;
      if (p.e.si.tipo === 'inactivo') {
        p.hecho = true;
        if (condicionCumple(p, p.desde)) programar(p.e.de, { a: p.e.a, d: 1, k: `e${p.i}` }, p.desde);
        else out.condiciones.push({ i: p.i, motivo: 'activo' });
      } else if (condicionCumple(p, t)) {
        p.hecho = true;
        programar(p.e.de, { a: p.e.a, d: 1, k: `e${p.i}` }, Math.max(t, p.desde));
      }
    }
  }

  function correr() {
    let t = 0;
    for (let guarda = 0; guarda < 5000; guarda += 1) {
      revisarCondicionales(t);
      if (!cola.length) break;
      cola.sort((a, b) => a.t - b.t);
      t = cola[0].t;
      while (cola.length && cola[0].t === t) { const ev = cola.shift(); llegar(ev.id, ev.t); }
      out.ultimo = Math.max(out.ultimo, t);
    }
  }

  // Entrada: sólo con un Canal (sin Canal no entra; con más, el evaluador falla antes).
  if ((hoja.canales ?? 0) === 1) {
    const primero = hoja.centro ?? hoja.linea[0] ?? hoja.piso?.[0] ?? hoja.dentro.find((x) => !esVacio(x.c)) ?? null;
    out.entrada = primero ? primero.id : 'base';
    if (primero) cola.push({ t: 1, id: primero.id, de: 'canal' });
    else out.vuelve = 1;
  }
  correr();

  // Depósitos y Núcleos: lo que sobra se guarda y se reparte a quien no juntó su demanda.
  const enAmbito = (cont, id) => {
    if (!cont) return true; // contenedor = el base: toda la hoja
    let x = info.get(id);
    while (x) { if (x.padre === cont) return true; x = x.padre ? info.get(x.padre.id) : null; }
    return false;
  };
  for (let vuelta = 0; vuelta < 4; vuelta += 1) {
    const depositos = todos.filter((x) => x.nodo.c === 'deposito' && activo.has(x.nodo.id));
    const nucleos = todos.filter((x) => x.nodo.c === 'nucleo' && activo.has(x.nodo.id));
    if (!depositos.length) break;
    const contados = new Set();
    let pozo = 0;
    for (const d of depositos) {
      let cabe = M.deposito * (1 + (d.nodo.mejoras ?? 0));
      for (const x of todos) {
        const id = x.nodo.id;
        if (contados.has(id) || !activo.has(id) || !enAmbito(d.padre, id)) continue;
        const sobra = Math.min(cabe, (cargas.get(id) ?? 0) - demanda.get(id));
        if (sobra <= 0) continue;
        contados.add(id);
        pozo += sobra;
        cabe -= sobra;
      }
    }
    if (vuelta === 0) out.guardado = pozo;
    if (!nucleos.length || !pozo) break;
    let t = out.ultimo;
    let algo = false;
    for (const nu of nucleos) {
      for (const x of todos) {
        const id = x.nodo.id;
        if (activo.has(id) || !llega.has(id) || !enAmbito(nu.padre, id)) continue;
        const falta = demanda.get(id) - (cargas.get(id) ?? 0);
        if (falta <= 0 || falta > pozo) continue;
        pozo -= falta;
        t += 1;
        cargas.set(id, demanda.get(id));
        activo.set(id, t);
        out.repartido.push({ id, n: falta, nucleo: nu.nodo.id });
        algo = true;
      }
    }
    out.ultimo = Math.max(out.ultimo, t);
    if (!algo) break;
  }

  // Retardar: su objetivo se activa más tarde.
  for (const x of todos) {
    if (x.nodo.c !== 'retardar' || !activo.has(x.nodo.id) || !x.padre) continue;
    const obj = x.padre.id;
    if (activo.has(obj)) { activo.set(obj, activo.get(obj) + M.retardo); out.ultimo = Math.max(out.ultimo, activo.get(obj)); }
  }
  // Las Posiciones se activan con su contenedor.
  for (const x of todos) {
    if (!esPosicion(x.nodo.c) || !activo.has(x.nodo.id) || !x.padre || !activo.has(x.padre.id)) continue;
    activo.set(x.nodo.id, activo.get(x.padre.id));
  }
  // El Tema base, último: cuando la energía volvió y todo lo demás ya se activó.
  if (out.vuelve !== null) activo.set('base', Math.max(out.vuelve, out.ultimo + 1, 1));
  return out;
}
