/**
 * Biomancia · crear vida (AgSt 1.87, fase E3). Funciones puras.
 *
 *   Criatura = ESENCIAS VITALES (frascos «vital-<presa>», extraídos de la
 *   sangre de una presa) + CUERPO FÍSICO (partes de presas, una por hueco:
 *   cabeza, torso y patas obligatorios; alas y cola opcionales).
 *
 *   - Características: media ponderada de las especies de las partes (el torso
 *     pesa el doble; alas y cola, la mitad) + 1d4 − 2, entre 1 y 22.
 *   - PG y CA del torso (con la CON y la DES nuevas); velocidad de las patas;
 *     vuelo de las alas; rasgos físicos de cada parte.
 *   - Habilidades: tantas como la POTENCIA (1–5, 6 si sale perfecta), al azar
 *     del repertorio de las esencias vitales.
 *   - Inestabilidad: especies distintas, partes exóticas, esencias mezcladas,
 *     desfase de tamaño… menos el rango. Sube la CD.
 *   - VD: el mayor de las especies usadas; por encima del tope del rango, la
 *     tirada va con desventaja.
 *   - Resultado: éxito → nace (mansa con su creador; con poco margen, con un
 *     defecto); fallo por menos de 5 → no nace; fallo por 5+ o 1 natural →
 *     ABOMINACIÓN (hostil: borrador de enemigo para el DM).
 *
 * Todo número es PROPUESTA (data/oficios/alquimia.json → biomancia).
 */
import CFG from '../../../data/oficios/alquimia.json';
import { presa as presaCaza } from '../caza/datos.js';
import { dados, pruebaPj } from '../core/dados.js';
import { RANGOS } from '../core/maestria.js';

export const BIO = CFG.biomancia;
export const HUECOS = BIO.huecos;
export const HUECO_IDS = Object.freeze(Object.keys(BIO.huecos));
const CAR = ['fuerza', 'destreza', 'constitucion', 'inteligencia', 'sabiduria', 'carisma'];
const ROMANO = ['I', 'II', 'III', 'IV', 'V', 'VI'];
const CRS = Object.freeze(['0', '1/8', '1/4', '1/2', ...Array.from({ length: 30 }, (_, i) => String(i + 1))]);
const mod = (v) => Math.floor((v - 10) / 2);
const vdIndice = (vd) => Math.max(0, CRS.indexOf(String(vd)));

/**
 * Ficha biológica de una presa: la de la tabla de Biomancia o, para las
 * presas del Atlas de la Torre, la plantilla de su tipo escalada por nivel.
 * → { id, nombre, tam, car, ca, pg, vel, vuelo?, vd, exotico, partes, vital } o null
 */
export function especieBio(presaId) {
  const p = presaCaza(presaId);
  const propia = BIO.especies[presaId];
  if (propia) return { id: presaId, nombre: p?.nombre ?? presaId, exotico: false, ...propia };
  if (!p) return null;
  const base = BIO.plantilla[p.tipo];
  if (!base) return null;
  const n = Math.max(1, ROMANO.indexOf(p.zona) + 1);
  const car = base.car.map((v, i) => Math.min(22, v + (i === 0 || i === 2 ? n - 1 : 0)));
  const vd = CRS[Math.min(CRS.length - 1, vdIndice(base.vd) + (n - 1))];
  return { id: presaId, nombre: p.nombre, exotico: false, ...base, car, pg: base.pg * n, vd };
}

/* ── Materiales (Caza y Estantería) ─────────────────────────────────── */

/** Precio (po) según el VD de la presa. AgSt 1.94: rebajado para no duplicar lo que da la Caza. */
const precioBio = (base, e) => Math.round(base * (1 + vdIndice(e.vd) / 2) * 100) / 100;

/** Frasco de esencia vital caducada: «caducada-<presa>» (1.94; para experimentos futuros). */
export function recursoCaducada(id) {
  const m = /^caducada-(.+)$/.exec(String(id ?? ''));
  const e = m ? especieBio(m[1]) : null;
  return e ? { nombre: `Esencia caducada de ${e.nombre.toLowerCase()}`, precio: 0.05, categoria: 'caducada', color: '#5a4a50', brillo: '#8a7a80', presa: e.id } : null;
}

/** Frascos de esencia caducada de la bolsa (1.94): sirven para experimentos futuros. */
export function caducadasDe(character) {
  const out = [];
  for (const [k, n] of Object.entries(character?.oficios?.bolsas?.alquimia?.contenido ?? {})) {
    const [id, calidad] = k.split('|');
    const r = recursoCaducada(id);
    if (n > 0 && r) out.push({ recurso: id, presa: r.presa, calidad, n, nombre: r.nombre });
  }
  return out.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

/** Recurso de Caza de sangre o de una parte: «sangre-<presa>», «parte-<hueco>-<presa>». */
export function recursoBio(id) {
  const s = /^sangre-(.+)$/.exec(String(id ?? ''));
  if (s) {
    const e = especieBio(s[1]);
    return e ? { nombre: `Sangre de ${e.nombre.toLowerCase()}`, precio: precioBio(BIO.precios.sangre, e), categoria: 'biomasa', color: '#a02838', brillo: '#e06070', presa: e.id } : null;
  }
  const m = /^parte-(cabeza|torso|patas|alas|cola)-(.+)$/.exec(String(id ?? ''));
  if (m) {
    const e = especieBio(m[2]);
    if (!e || !Object.hasOwn(e.partes, m[1])) return null;
    return { nombre: `${HUECOS[m[1]].nombre} de ${e.nombre.toLowerCase()}`, precio: precioBio(BIO.precios.parte, e), categoria: 'biomasa', color: '#8a6a50', brillo: '#d0b090', presa: e.id, hueco: m[1] };
  }
  return null;
}

/** Lo que deja una presa abatida para la Biomancia: su sangre y una parte (por turnos). */
export function botinBio(presaId, cobradas = 0) {
  const e = especieBio(presaId);
  if (!e) return [];
  const huecos = Object.keys(e.partes);
  return [`sangre-${presaId}`, `parte-${huecos[cobradas % huecos.length]}-${presaId}`];
}

/** Frasco de esencia vital: «vital-<presa>». */
export function recursoVital(id) {
  const m = /^vital-(.+)$/.exec(String(id ?? ''));
  const e = m ? especieBio(m[1]) : null;
  return e ? { nombre: `Esencia de ${e.nombre.toLowerCase()}`, precio: precioBio(BIO.precios.vital, e), categoria: 'vital', color: '#c03050', brillo: '#ff90a8', presa: e.id } : null;
}

/** Partes de presa en la bolsa de Caza. → [{ recurso, presa, hueco, calidad, n, nombre }] */
export function partesDe(character) {
  const out = [];
  for (const [k, n] of Object.entries(character?.oficios?.bolsas?.caza?.contenido ?? {})) {
    const [id, calidad] = k.split('|');
    const r = recursoBio(id);
    if (n > 0 && r?.hueco) out.push({ recurso: id, presa: r.presa, hueco: r.hueco, calidad, n, nombre: r.nombre });
  }
  return out.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

/** Frascos de esencia vital en la Estantería. → [{ recurso, presa, calidad, n, nombre }] */
export function vitalesDe(character) {
  const out = [];
  for (const [k, n] of Object.entries(character?.oficios?.bolsas?.alquimia?.contenido ?? {})) {
    const [id, calidad] = k.split('|');
    const r = recursoVital(id);
    if (n > 0 && r) out.push({ recurso: id, presa: r.presa, calidad, n, nombre: r.nombre });
  }
  return out.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

/* ── Diseño ─────────────────────────────────────────────────────────── */

/**
 * Lo que saldría con estas piezas (sin tirar dados).
 * partes  { cabeza: presaId, torso, patas, alas?, cola? }
 * vitales [presaId]
 * → { especies, tam, base (car sin el d4), ca, pg, vel, rasgos, repertorio, vd, vdTope, sobreTope,
 *     inestabilidad, cd, gestacion, errores }
 */
export function disenar({ partes = {}, vitales = [] }, rangoIndice = 0) {
  const errores = [];
  const usadas = {};
  for (const h of HUECO_IDS) {
    if (!partes[h]) { if (HUECOS[h].obligatorio) errores.push(`Falta: ${HUECOS[h].nombre.toLowerCase()}.`); continue; }
    const e = especieBio(partes[h]);
    if (!e || !Object.hasOwn(e.partes, h)) { errores.push(`${HUECOS[h].nombre}: esa parte no sirve.`); continue; }
    usadas[h] = e;
  }
  const vs = vitales.map(especieBio).filter(Boolean);
  if (!vs.length) errores.push('Falta al menos una esencia vital.');
  const maxV = BIO.vitalesMax[rangoIndice] ?? 0;
  if (vs.length > Math.max(1, maxV)) errores.push(`Con tu rango, hasta ${Math.max(1, maxV)} esencia${maxV === 1 ? '' : 's'} vital${maxV === 1 ? '' : 'es'}.`);
  const torso = usadas.torso ?? null;
  if (!torso) return { errores, especies: [], rasgos: [], repertorio: [] };

  // Características: media ponderada por hueco.
  let peso = 0;
  const suma = [0, 0, 0, 0, 0, 0];
  for (const [h, e] of Object.entries(usadas)) {
    peso += HUECOS[h].peso;
    e.car.forEach((v, i) => { suma[i] += v * HUECOS[h].peso; });
  }
  const base = suma.map((v) => Math.round(v / peso));
  const tam = torso.tam;
  const rasgos = Object.entries(usadas).filter(([h, e]) => e.partes[h]).map(([h, e]) => ({ n: `${HUECOS[h].nombre} de ${e.nombre.toLowerCase()}`, t: e.partes[h] }));
  const patas = usadas.patas ?? torso;
  const vuelo = usadas.alas?.vuelo ?? 0;
  const pies = (n) => `${n} pies (${n / 5} casilla${n === 5 ? '' : 's'})`;
  const extra = [patas.trepar ? `trepar ${pies(patas.trepar)}` : '', patas.excavar ? `excavar ${pies(patas.excavar)}` : '', vuelo ? `volar ${pies(vuelo)}` : ''].filter(Boolean);
  // Patas rápidas («+10 pies») suben la velocidad de verdad.
  const andar = patas.vel + (/\+10 pies/.test(usadas.patas?.partes?.patas ?? '') ? 10 : 0);
  const vel = `${pies(andar)}${extra.length ? `, ${extra.join(', ')}` : ''}`;

  const especies = [...new Set([...Object.values(usadas).map((e) => e.id), ...vs.map((e) => e.id)])];
  const exoticas = Object.values(usadas).filter((e) => e.exotico).length + vs.filter((e) => e.exotico).length;
  const desfase = Object.entries(usadas).filter(([h, e]) => h !== 'torso' && Math.abs(e.tam - tam) >= 2).length;
  const inestabilidad = Math.max(0, (especies.length - 1) + 2 * exoticas + 2 * Math.max(0, vs.length - 1) + desfase - Math.max(0, rangoIndice - 3));
  const vd = [torso, ...vs].reduce((m, e) => (vdIndice(e.vd) > vdIndice(m) ? e.vd : m), '0');
  const vdTope = BIO.vdTope[rangoIndice] ?? '0';
  // Repertorio: habilidades de las esencias vitales (sin repetir nombre).
  const repertorio = [];
  for (const e of vs) for (const hab of e.vital) if (!repertorio.some((x) => x.n === hab.n)) repertorio.push({ ...hab, de: e.nombre });
  const g = BIO.gestacion;
  return {
    errores, especies, tam, tamNombre: BIO.tamanos[tam], base, torso: torso.id,
    ca: torso.ca, pg: torso.pg, vel, rasgos, repertorio,
    vd, vdTope, sobreTope: vdIndice(vd) > vdIndice(vdTope),
    inestabilidad, cd: BIO.cdBase + inestabilidad,
    gestacion: Math.min(g.max, g.base + g.porEspecie * (especies.length - 1) + inestabilidad),
    horas: BIO.horas,
  };
}

/* ── Crear ──────────────────────────────────────────────────────────── */

/**
 * Tira el proyecto. → { tirada, resultado: 'nacida'|'fallida'|'abominacion', potencia, defecto, bloque, xp }
 * `nivelVital` = pureza media de los frascos vitales (0 Turbia … 3 Perfecta).
 */
export function crear({ pj, diseno, nombre, nivelVital = 1, seed, practica = false }) {
  if (diseno.errores?.length) return { error: diseno.errores[0] };
  if (pj.rango.indice < BIO.rangoMinimo) return { error: `La Biomancia se abre en ${RANGOS[BIO.rangoMinimo].nombre}.` };
  const r = dados(seed, 'biomancia');
  const marca = {};
  // Biomante: ventaja (se anula con la desventaja de pasarse del tope de VD).
  const t = pruebaPj(r, practica ? { ...pj, inspiracion: false } : pj, marca, pj.B, diseno.cd, { ventaja: Boolean(pj.efectos?.biomancia), desventaja: diseno.sobreTope });
  const car = diseno.base.map((v) => Math.max(1, Math.min(22, v + r.d(4) - 2)));
  const out = { tirada: t, inspUsada: Boolean(marca.inspUsada), xp: practica ? 0 : 20 + 5 * diseno.inestabilidad };
  if (t.natural === 1 || t.margen <= -5) {
    // Abominación: más fuerte y más hostil; habilidades de más, al azar.
    const fea = car.map((v, i) => Math.max(1, Math.min(22, v + (i === 0 || i === 2 ? 2 : i === 3 || i === 5 ? -2 : 0))));
    const potencia = Math.min(diseno.repertorio.length, 1 + Math.max(1, Math.round(nivelVital)));
    out.resultado = 'abominacion';
    out.potencia = potencia;
    out.bloque = bloque({ diseno, car: fea, nombre, habilidades: elegir(r, diseno.repertorio, potencia), defecto: null, hostil: true });
    return out;
  }
  if (!t.exito) { out.resultado = 'fallida'; out.xp = Math.ceil(out.xp / 2); return out; }
  const perfecta = t.natural === 20 || (nivelVital >= 3 && t.margen >= 10);
  let potencia = Math.max(1, Math.min(5, 1 + Math.floor(t.margen / 3) + Math.round(nivelVital - 1)));
  if (perfecta) potencia += 1;
  potencia = Math.min(potencia, diseno.repertorio.length);
  const defecto = t.margen < 3 && !perfecta ? r.pick(BIO.defectos) : null;
  out.resultado = 'nacida';
  out.potencia = potencia;
  out.perfecta = perfecta;
  out.defecto = defecto;
  out.bloque = bloque({ diseno, car, nombre, habilidades: elegir(r, diseno.repertorio, potencia), defecto, hostil: false });
  return out;
}

function elegir(r, lista, n) {
  const resto = [...lista];
  const out = [];
  while (out.length < n && resto.length) out.push(resto.splice(r.d(resto.length) - 1, 1)[0]);
  return out;
}

/** Bloque de la criatura (el que se guarda en el mundo y luego como Homebrew). */
function bloque({ diseno, car, nombre, habilidades, defecto, hostil }) {
  const abilities = Object.fromEntries(CAR.map((k, i) => [k, car[i]]));
  const torso = especieBio(diseno.torso);
  const pg = Math.max(1, Math.round((diseno.pg + 2 * (mod(car[2]) - mod(torso.car[2]))) * (defecto?.n === 'Costuras abiertas' ? 0.8 : 1)));
  const piel = diseno.rasgos.filter((x) => /\+1 a la CA/.test(x.t)).length + habilidades.filter((x) => /\+1 a la CA/.test(x.t)).length;
  const ca = Math.max(diseno.ca, 10 + mod(car[1])) + Math.min(2, piel);
  const sentidos = [...diseno.rasgos, ...habilidades].some((x) => /oscuridad/i.test(x.t) || /oscuridad/i.test(x.n)) ? 'Visión en la oscuridad 60 pies (12 casillas)' : '';
  return {
    nombre: String(nombre ?? '').trim().slice(0, 60) || 'Criatura sin nombre',
    tam: diseno.tamNombre, ca, pg, vel: diseno.vel, vd: diseno.vd, abilities, sentidos,
    especies: diseno.especies,
    rasgos: [...diseno.rasgos.map((x) => ({ n: x.n, t: x.t })), ...habilidades.filter((x) => !x.a).map((x) => ({ n: x.n, t: x.t })), ...(defecto ? [{ n: `Defecto: ${defecto.n}`, t: defecto.t }] : [])],
    acciones: habilidades.filter((x) => x.a).map((x) => ({ n: x.n, t: x.t })),
    hostil,
  };
}

/** Datos de criatura Homebrew (content/schema.js → criatura) de un bloque. */
export function criaturaHomebrew(b, { creador = '', enemigo = false } = {}) {
  return {
    name: b.nombre,
    description: `${enemigo ? 'Abominación nacida de un experimento fallido' : 'Criatura creada por Biomancia'}${creador ? ` de ${creador}` : ''}. Hecha con: ${b.especies.join(', ')}.${enemigo ? ' Hostil: ataca a su creador y a cualquiera que se le acerque.' : ' Mansa con su creador.'}`,
    source: enemigo ? 'Biomancia · Enemigo' : 'Biomancia',
    size: b.tam, creatureType: 'Monstruosidad', alignment: enemigo ? 'Caótico malvado' : 'Sin alineamiento',
    ac: b.ca, hp: b.pg, speed: b.vel, abilities: b.abilities, senses: b.sentidos, challenge: b.vd,
    traits: b.rasgos.map((x) => ({ name: x.n, text: x.t })),
    actions: b.acciones.map((x) => ({ name: x.n, text: x.t })),
  };
}

/** Vínculo para la ficha del creador (con copia del bloque por si falta el Homebrew). */
export function vinculoDe(b, { ref = null, nombre = null } = {}) {
  return {
    bond: 'companero',
    name: nombre ?? b.nombre,
    creatureRef: ref,
    origin: 'otro',
    originDetail: 'Biomancia: la creaste tú.',
    custom: {
      size: b.tam, type: 'Monstruosidad', ac: b.ca, hpMax: b.pg, speed: b.vel, abilities: b.abilities, senses: b.sentidos, challenge: b.vd,
      text: `Creada por Biomancia con: ${b.especies.join(', ')}.`,
      traits: b.rasgos.map((x) => ({ name: x.n, text: x.t })),
      actions: b.acciones.map((x) => ({ name: x.n, text: x.t })),
    },
  };
}
