/**
 * El taller de la Artesanía (AgSt 2.63). Funciones puras: reciben la ficha,
 * el estado y el perfil, y devuelven lo que pasó (lo que se gasta, lo que
 * sale, la tirada…). La pantalla saca lo gastado de las bolsas y aplica la
 * recompensa.
 *
 *   Elaborar: una receta en su puesto. Tirada de Sabiduría (Despensa) o de
 *   Destreza (Banco de tallar) contra CD 10 + 2 × nivel; el minijuego suma a
 *   la tirada (de −1 a +3).
 *   Calidad = Común + calidad media de los ingredientes (los insumos del
 *   Mercado cuentan como comunes) + la tirada. Un 1 natural o fallar por 5 o
 *   más lo echa todo a perder.
 *   Lo que se cura o madura (quesos, encurtidos, salazones, ahumados, jabón)
 *   va a un estante de la cava y está listo a los días que pide; lo que
 *   admite añejado gana un punto de calidad si se deja los días de más.
 */
import { ART as A, CAL, OFICIOS_FUENTE, receta, producto, puesto, insumo, sirve, nombreIngrediente, cdReceta, xpReceta, tallerDe } from './datos.js';
import { dados, pruebaPj } from '../core/dados.js';
import { contenidoDe } from '../core/recompensas.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const P = A.puntos;

// ── Ingredientes ──────────────────────────────────────────────────────────

/** Todo lo que el artesano puede usar. → [{ key, oficio, recurso, calidad, n, nombre }] (key 'oficio:recurso|calidad' o 'insumo:<id>') */
export function ingredientesDe(character, estado) {
  const out = [];
  for (const oficio of OFICIOS_FUENTE) {
    for (const [k, n] of Object.entries(contenidoDe(character, oficio))) {
      if (!(n > 0)) continue;
      const [recurso, calidad] = k.split('|');
      out.push({ key: `${oficio}:${k}`, oficio, recurso, calidad, n, nombre: nombreIngrediente(oficio, recurso, calidad) });
    }
  }
  for (const [id, n] of Object.entries(estado?.insumos ?? {})) {
    if (n > 0 && insumo(id)) out.push({ key: `insumo:${id}`, oficio: 'insumo', recurso: id, calidad: 'comun', n, nombre: insumo(id).nombre });
  }
  return out;
}

const encaja = (ing, m) => ing.de.some((f) => (m.oficio === 'insumo' ? f === `insumo:${m.recurso}` : !f.startsWith('insumo:') && sirve(f, m.oficio, m.recurso)));

/** Lo que sirve para un hueco de la receta, de mejor a peor calidad. */
export function opcionesDe(ing, materiales) {
  return materiales.filter((m) => encaja(ing, m)).sort((a, b) => CAL.indexOf(b.calidad) - CAL.indexOf(a.calidad) || a.nombre.localeCompare(b.nombre));
}

/**
 * Reparte los ingredientes de una receta. `elegidos`: { [hueco]: key } para
 * preferir un montón concreto (si no alcanza, completa con los demás).
 * → { usados: [{ key, oficio, recurso, calidad, n, hueco }] } o { error, falta }
 */
export function elegirIngredientes(character, estado, rec, elegidos = {}) {
  const mats = ingredientesDe(character, estado).map((m) => ({ ...m }));
  const usados = [];
  for (const [h, ing] of rec.ingredientes.entries()) {
    let falta = ing.n;
    const ops = opcionesDe(ing, mats);
    const pref = ops.find((m) => m.key === elegidos[h]);
    for (const m of pref ? [pref, ...ops.filter((x) => x !== pref)] : ops) {
      if (falta <= 0) break;
      const n = Math.min(falta, m.n);
      if (n <= 0) continue;
      m.n -= n;
      falta -= n;
      usados.push({ key: m.key, oficio: m.oficio, recurso: m.recurso, calidad: m.calidad, n, hueco: h });
    }
    if (falta > 0) return { error: `Te falta ${ing.nombre}: necesitas ${ing.n}.`, falta: h };
  }
  return { usados };
}

/** Recetas que conoce (las de su rango de maestría; todas para el Personaje DM). */
export const recetasConocidas = (pj) => A.recetas.filter((r) => pj.dm || r.rango <= (pj.rango?.indice ?? 0));

/** Estantes de la cava libres. */
export const cavaLibre = (estado, pj) => Math.max(0, pj.estantes - (estado?.cava ?? []).length);

/** Por qué no se puede elaborar ahora (o ''). */
export function motivoReceta(character, estado, pj, rec, { horasLibres = 24 } = {}) {
  if (!rec) return 'Esa receta no existe.';
  if (!recetasConocidas(pj).includes(rec)) return 'Todavía no la conoces: sube tu maestría.';
  if (!pj.puestos.has(rec.puesto)) return `Necesitas ${puesto(rec.puesto).nombre.toLowerCase()} (se compra en 🛒 Mercado).`;
  if (rec.curado && cavaLibre(estado, pj) <= 0) return 'Tu cava está llena: saca algo primero.';
  if (rec.horas > horasLibres) return `Te quedan ${horasLibres} h hoy y hacen falta ${rec.horas}.`;
  const e = elegirIngredientes(character, estado, rec);
  return e.error ?? '';
}

const puntosIngredientes = (usados) => {
  const total = usados.reduce((t, u) => t + u.n, 0);
  return total ? Math.round(usados.reduce((t, u) => t + (P.calidad[u.calidad] ?? 0) * u.n, 0) / total) : 0;
};
const puntosTirada = (t) => {
  if (!t.exito) return P.fallo;
  if (t.natural === 20) return P.natural20;
  return t.margen >= 10 ? P.margen10 : t.margen >= 5 ? P.margen5 : 0;
};
const arruina = (t) => t.natural === 1 || t.margen <= -P.arruinaSiFallasPor;

/** Cuántas piezas salen (las especialidades suman una). */
export function piezasDe(rec, pj) {
  const cat = producto(rec.sale.recurso)?.categoria;
  const extra = (pj.esp.has('conservero') && ['conserva', 'curado'].includes(cat)) || (pj.esp.has('cerero') && cat === 'cereria') ? 1 : 0;
  return rec.sale.n + extra;
}
/** Días que tarda en estar lista (Maestro de cava: uno menos). */
export const diasCurado = (rec, pj) => (rec.curado ? Math.max(1, rec.curado - (pj.esp.has('bodeguero') ? 1 : 0)) : 0);

/**
 * Elabora una receta. → { gasta, tirada, horas, xp, inspUsada, calidad?, lotes, cava?, arruinado, log } o { error }
 */
export function elaborar({ character, estado, pj, recetaId, elegidos = {}, bono = 0, seed, dia = 0, horasLibres = 24 }) {
  const rec = receta(recetaId);
  const no = motivoReceta(character, estado, pj, rec, { horasLibres });
  if (no) return { error: no };
  const ing = elegirIngredientes(character, estado, rec, elegidos);
  if (ing.error) return { error: ing.error };
  const taller = puesto(rec.puesto).taller;
  const cat = producto(rec.sale.recurso).categoria;
  const ventaja = (pj.esp.has('tallista') && taller === 'banco') || (pj.esp.has('cerero') && cat === 'cereria');
  const marca = {};
  const tir = pruebaPj(dados(seed, 'artesania', rec.id), pj, marca, (pj.B[taller] ?? 0) + clamp(Math.trunc(bono) || 0, -1, 3), cdReceta(rec), { ventaja, desventaja: pj.agotado === true });
  const gasta = ing.usados.map(({ oficio, recurso, calidad, n }) => ({ oficio, recurso, calidad, n }));
  const base = { gasta, tirada: tir, horas: rec.horas, inspUsada: marca.inspUsada === true, usados: ing.usados, bono };
  const nombre = producto(rec.sale.recurso).nombre;
  if (arruina(tir)) {
    return { ...base, arruinado: true, lotes: [], xp: Math.ceil(xpReceta(rec) / 2), log: `${rec.icono} Se te echa a perder: ${nombre.toLowerCase()} no sirve para nada.` };
  }
  const extraQuesero = pj.esp.has('quesero') && cat === 'lacteo' && tir.exito ? 1 : 0;
  const idx = clamp(1 + puntosIngredientes(ing.usados.filter((u) => u.oficio !== 'insumo')) + puntosTirada(tir) + extraQuesero, 0, CAL.length - 1);
  const calidad = CAL[idx];
  const n = piezasDe(rec, pj);
  const nomCal = A.calidades[calidad].nombre.toLowerCase();
  if (rec.curado) {
    const dias = diasCurado(rec, pj);
    const cava = { id: `cava-${dia}-${String(seed).slice(-12)}-${rec.id}`.slice(0, 60), receta: rec.id, calidad, n, desde: dia, listo: dia + dias };
    return {
      ...base, arruinado: false, calidad, lotes: [], cava, xp: xpReceta(rec),
      log: `${rec.icono} ${n} × ${nombre.toLowerCase()} (${nomCal}) a la cava: ${dias === 1 ? 'listo mañana' : `listo en ${dias} días`}${rec.anejo ? `; si lo dejas ${rec.anejo} días más, gana calidad` : ''}.`,
    };
  }
  return { ...base, arruinado: false, calidad, lotes: [{ recurso: rec.sale.recurso, calidad, n }], xp: xpReceta(rec), log: `${rec.icono} Haces ${n} × ${nombre.toLowerCase()} (${nomCal}).` };
}

// ── La cava ───────────────────────────────────────────────────────────────

/** Cómo está un estante. → { listo, anejo, faltan, faltanAnejo, calidad } */
export function estadoEstante(x, dia) {
  const rec = receta(x.receta);
  const listo = dia >= x.listo;
  const anejo = Boolean(rec?.anejo) && dia >= x.listo + rec.anejo && x.calidad !== CAL.at(-1);
  return {
    listo, anejo,
    faltan: Math.max(0, x.listo - dia),
    faltanAnejo: rec?.anejo && x.calidad !== CAL.at(-1) ? Math.max(0, x.listo + rec.anejo - dia) : null,
    calidad: anejo ? CAL[Math.min(CAL.length - 1, CAL.indexOf(x.calidad) + 1)] : x.calidad,
  };
}

/** Saca un estante listo. → { estado, lotes, log } o { error } */
export function sacarDeCava(estado, id, dia) {
  const x = (estado.cava ?? []).find((c) => c.id === id);
  if (!x) return { error: 'Ese estante ya está vacío.' };
  const s = estadoEstante(x, dia);
  if (!s.listo) return { error: `Todavía no está: ${s.faltan === 1 ? 'falta 1 día' : `faltan ${s.faltan} días`}.` };
  const rec = receta(x.receta);
  const nombre = producto(rec.sale.recurso).nombre;
  return {
    estado: { ...estado, cava: estado.cava.filter((c) => c.id !== id) },
    lotes: [{ recurso: rec.sale.recurso, calidad: s.calidad, n: x.n }],
    log: `${rec.icono} Sacas de la cava ${x.n} × ${nombre.toLowerCase()} (${A.calidades[s.calidad].nombre.toLowerCase()})${s.anejo ? ': bien añejado, ganó calidad' : ''}.`,
  };
}

/** Tira lo de un estante (para hacer sitio). → { estado, log } */
export function tirarDeCava(estado, id) {
  const x = (estado.cava ?? []).find((c) => c.id === id);
  if (!x) return { error: 'Ese estante ya está vacío.' };
  const rec = receta(x.receta);
  return { estado: { ...estado, cava: estado.cava.filter((c) => c.id !== id) }, log: `🗑️ Tiras ${x.n} × ${producto(rec.sale.recurso).nombre.toLowerCase()} de la cava.` };
}

// ── El Mercado ────────────────────────────────────────────────────────────

/** Compra un puesto (para siempre). → { estado, gastoCp, texto } o { error } */
export function comprarPuesto(estado, id, { dineroCp }) {
  const p = puesto(id);
  if (!p || p.fija) return { error: 'Ese puesto no se vende.' };
  if (estado.puestos?.[id]) return { error: `Ya tienes ${p.nombre.toLowerCase()}.` };
  if (dineroCp < p.precioCp) return { error: 'No te alcanza el dinero.' };
  return { estado: { ...estado, puestos: { ...estado.puestos, [id]: true } }, gastoCp: p.precioCp, texto: `${p.icono} Compras ${p.nombre.toLowerCase()}.` };
}

/** Compra insumos. → { estado, gastoCp, texto } o { error } */
export function comprarInsumo(estado, id, n, { dineroCp }) {
  const x = insumo(id);
  const k = Math.trunc(n);
  if (!x || !(k > 0)) return { error: 'Eso no se vende.' };
  const tiene = estado.insumos?.[id] ?? 0;
  if (tiene + k > A.insumosMax) return { error: `No puedes guardar más de ${A.insumosMax}.` };
  const gastoCp = x.precioCp * k;
  if (dineroCp < gastoCp) return { error: 'No te alcanza el dinero.' };
  return { estado: { ...estado, insumos: { ...estado.insumos, [id]: tiene + k } }, gastoCp, texto: `${x.icono} Compras ${k} × ${x.nombre.toLowerCase()}.` };
}

/** Descuenta los insumos gastados del estado. */
export function gastarInsumos(estado, gasta) {
  const insumos = { ...(estado.insumos ?? {}) };
  for (const g of gasta) {
    if (g.oficio !== 'insumo') continue;
    const n = Math.max(0, (insumos[g.recurso] ?? 0) - g.n);
    if (n) insumos[g.recurso] = n;
    else delete insumos[g.recurso];
  }
  return { ...estado, insumos };
}

export { tallerDe };
