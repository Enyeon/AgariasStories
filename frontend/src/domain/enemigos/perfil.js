// Analizador del grupo (AgSt 2.41): perfil de cada personaje y del grupo en
// seis dimensiones. Sólo lee las fichas: no cambia nada.
//
// Todo lo que no sale directo de la ficha es una ESTIMACIÓN PROPIA y se marca
// con su nivel de confianza:
//   alta  → calculado con datos estructurados (computeSheet).
//   media → interpretado de texto (armas, etiquetas de conjuros).
//   baja  → supuesto por falta de datos (p. ej. armas vacías).
// Las referencias «esperado para su nivel» son valores propios, no oficiales.

import { computeSheet } from '../rules.js';
import { data } from '../../data/index.js';
import { caCalculada } from '../armadura.js';
import { danoDetalle, faltaEnArma } from '../arma-detalle.js';

/** Dónde se completa cada dato en la ficha (para los avisos). */
export const DONDE = {
  armas: 'Personajes → Equipo → Armas y ataques',
  armadura: 'Personajes → Equipo → Inventario (marca la armadura como equipada)',
  conjuros: 'Personajes → Conjuros → tu grimorio (☆ Preparar)',
};

const ATRS = ['fuerza', 'destreza', 'constitucion', 'inteligencia', 'sabiduria', 'carisma'];
export const ATR_LABEL = { fuerza: 'Fuerza', destreza: 'Destreza', constitucion: 'Constitución', inteligencia: 'Inteligencia', sabiduria: 'Sabiduría', carisma: 'Carisma' };

export const DIMENSIONES = [
  { id: 'ofensiva', label: 'Ofensiva' },
  { id: 'defensiva', label: 'Defensiva' },
  { id: 'supervivencia', label: 'Supervivencia y recuperación' },
  { id: 'control', label: 'Control y utilidad' },
  { id: 'movilidad', label: 'Movilidad y versatilidad' },
  { id: 'sinergia', label: 'Sinergia del grupo' },
];

const clamp = (v, a = 0, b = 10) => Math.max(a, Math.min(b, v));
const round1 = (v) => Math.round(v * 10) / 10;

// ── Referencias por nivel (estimación propia) ──────────────────────────────
export const esperado = {
  ca: (n) => 13 + Math.floor(n / 4),
  pg: (n) => 8 * n,
  dano: (n) => 5 + 2 * n,
  cd: (n) => 8 + (2 + Math.floor((n - 1) / 4)) + 3,
  caEnemiga: (n) => 13 + Math.floor(n / 3),
};

/** «1d8+3», «2d6 + 4 cortante», «7» → daño medio (null si no se entiende). */
export function danoMedio(texto) {
  const s = String(texto ?? '').replace(/\s+/g, '');
  if (!s) return null;
  let total = 0;
  let algo = false;
  for (const m of s.matchAll(/(\d*)d(\d+)/gi)) {
    total += (Number(m[1] || 1) * (Number(m[2]) + 1)) / 2;
    algo = true;
  }
  const sinDados = s.replace(/(\d*)d(\d+)/gi, '');
  for (const m of sinDados.matchAll(/([+-]\d+)/g)) { total += Number(m[1]); algo = true; }
  if (!algo) {
    const n = /^(\d+)/.exec(sinDados);
    if (n) return Number(n[1]);
    return null;
  }
  return total;
}

/** «+5» → 5; «» → null. */
export function bonoDe(texto) {
  const m = /([+-−]?)\s*(\d+)/.exec(String(texto ?? ''));
  if (!m) return null;
  return (m[1] === '-' || m[1] === '−' ? -1 : 1) * Number(m[2]);
}

const RE_DISTANCIA = /arco|ballesta|honda|jabalina|dardo|pistola|rifle|mosquete|cerbatana|red\b|arrojadiz/i;
const DANO_TIPOS = ['cortante', 'perforante', 'contundente', 'fuego', 'frío', 'relámpago', 'trueno', 'ácido', 'veneno', 'necrótico', 'radiante', 'psíquico', 'fuerza', 'vacío'];

/** Ataques por acción de Atacar (Ataque extra), según clase y nivel. */
export function ataquesPorTurno(clases) {
  let n = 1;
  for (const [k, lvl] of Object.entries(clases)) {
    if (k === 'guerrero') n = Math.max(n, lvl >= 20 ? 4 : lvl >= 11 ? 3 : lvl >= 5 ? 2 : 1);
    else if (['barbaro', 'paladin', 'explorador', 'monje'].includes(k) && lvl >= 5) n = Math.max(n, 2);
  }
  return n;
}

const probImpacto = (bono, ca) => clamp((21 - (ca - bono)) / 20, 0.05, 0.95);

function etiquetasConjuros(nombres, spells) {
  const out = { control: 0, dano: 0, curacion: 0, proteccion: 0, movilidad: 0, apoyo: 0, nombres: [] };
  const tipos = new Set();
  let mejorTruco = null;
  let distancia = false;
  if (!spells) return { ...out, tipos, mejorTruco, distancia, conocidos: false };
  for (const n of nombres) {
    const sp = spells[n];
    if (!sp) continue;
    const t = new Set(sp.tipo ?? []);
    if (t.has('Control') || t.has('Desventaja')) out.control++;
    if (t.has('Daño')) out.dano++;
    if (t.has('Curación')) out.curacion++;
    if (t.has('Protección')) out.proteccion++;
    if (t.has('Movimiento') || t.has('Teletransporte')) out.movilidad++;
    if (t.has('Mejora') || t.has('Ayuda')) out.apoyo++;
    for (const d of DANO_TIPOS) if ([...t].some((x) => x.toLowerCase() === d)) tipos.add(d);
    if (t.has('Daño') && /(\d+)\s*pies/.test(String(sp.alcance ?? '')) && Number(/(\d+)\s*pies/.exec(sp.alcance)[1]) >= 30) distancia = true;
    if (sp.nivel === 'Truco' && t.has('Daño')) {
      const m = /(\d+)d(\d+)/.exec(String(sp.ataque ?? '') + ' ' + String(sp.descripcion ?? ''));
      if (m) {
        const prom = (Number(m[1]) * (Number(m[2]) + 1)) / 2;
        if (!mejorTruco || prom > mejorTruco.prom) mejorTruco = { nombre: n, prom, ataque: /ataque/i.test(String(sp.ataque ?? '')) || !sp.tiradaSalvación };
      }
    }
  }
  return { ...out, tipos, mejorTruco, distancia, conocidos: true };
}

/**
 * Qué conjuros cuentan de verdad (AgSt 2.69). Las reglas de cada clase las
 * pone su dato (rules.js → spellcasting): si tiene «Conjuros preparados» (tabla
 * de 2024 o «modificador + nivel» de 2014) es de las que preparan; si tiene
 * «Conjuros conocidos», de las que conocen; «puntos», lanzamiento especial.
 *   · Preparan: los preparados + los siempre preparados + los trucos.
 *   · Conocen: todos los que conoce + los siempre preparados.
 * → { sistema, activos, preparados, sinPreparar, siempre, avisos }
 */
export function conjurosActivos(character, sheet, spells = null) {
  const sc = sheet.spellcasting ?? {};
  const entries = sc.entries ?? [];
  const known = [...new Set([...(character.spells?.known ?? []), ...(sc.bookSpells ?? [])])];
  const prepared = [...new Set(character.spells?.prepared ?? [])];
  const siempre = (sc.alwaysPrepared ?? []).map((x) => x.name);
  const esTruco = (n) => spells?.[n]?.nivel === 'Truco';
  const preparan = entries.filter((e) => e.prepared != null);
  const conocen = entries.filter((e) => e.prepared == null && (e.known != null || e.points != null));
  const avisos = [];
  let sistema = null;
  if (preparan.length && conocen.length) sistema = 'mixto';
  else if (preparan.length) sistema = 'prepara';
  else if (entries.some((e) => e.points != null)) sistema = 'puntos';
  else if (conocen.length || entries.length) sistema = 'conoce';
  else if (sc.featGranted) sistema = 'dote';

  let activos;
  let sinPreparar = [];
  if (sistema === 'prepara') {
    activos = [...new Set([...prepared, ...siempre, ...known.filter(esTruco)])];
    sinPreparar = known.filter((n) => !esTruco(n) && !prepared.includes(n) && !siempre.includes(n));
    const propios = prepared.filter((n) => !esTruco(n) && !siempre.includes(n));
    const puede = preparan.reduce((a, e) => a + (e.prepared ?? 0), 0);
    if (!propios.length && puede > 0) {
      avisos.push(`No tiene conjuros preparados (puede preparar ${puede}). Sólo se contaron sus trucos${siempre.length ? ' y los que siempre tiene preparados' : ''}: ${DONDE.conjuros}.`);
    }
  } else {
    // Conocen, puntos, dote o mezcla (no se sabe de qué clase es cada uno): todo lo registrado.
    activos = [...new Set([...known, ...prepared, ...siempre])];
    if (sistema === 'mixto') avisos.push('Multiclase con clases que preparan y que conocen: se contaron todos sus conjuros registrados.');
  }
  // Espacios: con conjuros de nivel pero sin ningún espacio ni puntos, no los puede lanzar.
  const espacios = [...(sc.slots ?? []), ...(sc.pactSlots ?? [])].reduce((a, n) => a + (Number(n) || 0), 0);
  const deNivel = spells ? activos.filter((n) => spells[n] && !esTruco(n)) : [];
  if (deNivel.length && !espacios && sistema !== 'puntos' && sistema !== 'dote') avisos.push('Tiene conjuros de nivel pero ningún espacio de conjuro a este nivel: no se contaron como lanzables.');
  const lanzables = deNivel.length && !espacios && sistema !== 'puntos' && sistema !== 'dote' ? activos.filter(esTruco) : activos;
  return { sistema, activos: lanzables, preparados: prepared.filter((n) => !esTruco(n)).length, sinPreparar, siempre, espacios, avisos };
}

/**
 * Perfil de un personaje a partir de su documento ya normalizado (character).
 * `spells`: catálogo de conjuros (loadSpells) para leer las etiquetas.
 */
export function perfilPj(character, { spells = null } = {}) {
  const s = computeSheet(character);
  const nivel = Math.max(1, s.level || 1);
  const clases = s.classLevels ?? {};
  const avisos = [];
  const nombre = character.identity?.name || 'Personaje sin nombre';

  // Defensiva (2.69): la CA escrita y la calculada con lo equipado y los rasgos.
  // Manda la escrita (puede incluir cosas que la app no ve); si no hay, la calculada.
  // Nunca se supone «8 + DES»: sin armadura, 10 + DES o la Defensa sin armadura del rasgo.
  const calc = caCalculada(character, s);
  const caManual = Number(character.combat?.armorClass) || 0;
  const caBonos = Number(s.acBonus) || 0;
  const caEsp = esperado.ca(nivel);
  const sinCaEscrita = caManual <= 0 || (caManual === 10 && calc.valor !== 10);
  const ca = sinCaEscrita ? calc.valor : caManual;
  let caConf = 'alta';
  if (sinCaEscrita) {
    caConf = calc.confianza;
    avisos.push(`La ficha no tiene CA escrita: se usó la calculada, ${calc.valor} (${calc.formula}).`);
  } else if (caManual !== calc.valor) {
    caConf = 'media';
    avisos.push(`La CA de la ficha (${caManual}) no coincide con la calculada (${calc.valor}: ${calc.formula}). Se usó la de la ficha.`);
  }
  for (const a of calc.avisos) avisos.push(a);
  if (Math.abs(ca - caEsp) >= 5) avisos.push(`La CA (${ca}) está lejos de lo habitual para su nivel (≈${caEsp}).`);
  const salvComp = s.saves.filter((x) => x.proficient).map((x) => x.ability);
  const resist = [...(s.defenses?.resistencia ?? [])];
  const inmun = [...(s.defenses?.inmunidad ?? [])];

  // Supervivencia. La ficha guarda 1 cuando falta una tirada de PG (no se distingue
  // de un 1 real). Si la mitad o más de los niveles (desde el 2.º) tienen 1, se
  // toman como vacíos y se cuenta el promedio del dado. Estimación con aviso.
  let pg = Number(s.hp?.max);
  let pgConf = 'alta';
  const porNivel = s.hp?.perLevel ?? [];
  const unos = porNivel.filter((x, i) => i > 0 && x.roll === 1).length;
  const vacias = porNivel.length > 1 && unos >= Math.max(1, Math.ceil((porNivel.length - 1) / 2));
  if (vacias || !Number.isFinite(pg) || pg <= 0) {
    pg = porNivel.reduce((a, x, i) => a + Math.max(1, (i > 0 && x.roll === 1 ? x.die / 2 + 1 : x.roll) + x.conMod + (x.extra ?? 0)), 0)
      + (s.hp?.flatBonus ?? 0);
    if (!Number.isFinite(pg) || pg <= 0) pg = esperado.pg(nivel);
    pgConf = 'media';
    avisos.push(`Parecen faltar tiradas de PG (${unos} nivel${unos === 1 ? '' : 'es'} con 1): se contó el promedio del dado.`);
  }

  // Ofensiva: armas.
  // 2.69: si el arma tiene detalle, se usa SÓLO el detalle (sin sumar el texto);
  // los daños extra que no son de cada impacto quedan como potencial.
  const armas = (character.equipment?.weapons ?? []).filter((w) => w.name || w.damage || w.detalle);
  const ataques = ataquesPorTurno(clases);
  const caRef = esperado.caEnemiga(nivel);
  let mejorArma = null;
  let tiposDano = new Set();
  let distancia = false;
  const armasIncompletas = [];
  for (const w of armas) {
    const bono = bonoDe(w.attackBonus);
    const det = danoDetalle(w);
    const dano = det ? det.porImpacto : danoMedio(w.damage);
    if (bono == null || dano == null) {
      armasIncompletas.push({ nombre: w.name || 'sin nombre', falta: faltaEnArma(w) });
      continue;
    }
    if (det) for (const t of det.tipos) tiposDano.add(t);
    else for (const d of DANO_TIPOS) if (String(w.damage).toLowerCase().includes(d)) tiposDano.add(d);
    if (det ? det.distancia : RE_DISTANCIA.test(w.name)) distancia = true;
    const dpr = ataques * dano * probImpacto(bono, caRef);
    if (!mejorArma || dpr > mejorArma.dpr) {
      mejorArma = { nombre: w.name, bono, dano, dpr, detalle: Boolean(det), potencial: det?.potencial ? round1(det.potencial) : 0 };
    }
  }

  // Ofensiva y control: conjuros.
  const cj = conjurosActivos(character, s, spells);
  for (const a of cj.avisos) avisos.push(a);
  const nombresConj = cj.activos;
  const conj = etiquetasConjuros(nombresConj, spells);
  const cast = s.spellcasting?.entries?.[0] ?? s.spellcasting?.featGranted ?? null;
  const cd = cast?.dc ?? null;
  for (const t of conj.tipos) tiposDano.add(t);
  if (conj.distancia) distancia = true;
  let dprTruco = 0;
  if (conj.mejorTruco) {
    const escala = nivel >= 17 ? 4 : nivel >= 11 ? 3 : nivel >= 5 ? 2 : 1;
    const p = conj.mejorTruco.ataque ? probImpacto(cast?.attack ?? 0, caRef) : 0.6;
    dprTruco = conj.mejorTruco.prom * escala * p;
  }
  let dpr = Math.max(mejorArma?.dpr ?? 0, dprTruco);
  let ofConf = mejorArma?.detalle ? 'alta' : mejorArma || conj.mejorTruco ? 'media' : 'baja';
  // «Información incompleta» (2.69): sin armas, con armas a medio cargar, o sólo conjuros (que no es un fallo).
  const incompleto = [];
  if (armasIncompletas.length) {
    incompleto.push({
      tipo: 'datos',
      texto: `${armasIncompletas.map((a) => `«${a.nombre}»${a.falta.length ? ` (falta ${a.falta.join(' y ')})` : ''}`).join(', ')}: complétalas en ${DONDE.armas}.`,
    });
  }
  const atacaConConjuros = !armas.length && (conj.mejorTruco || conj.dano > 0);
  if (!armas.length && !atacaConConjuros) {
    incompleto.push({ tipo: 'sin_armas', texto: `No tiene armas registradas. Agrégalas en ${DONDE.armas}.` });
  }
  if (!dpr) {
    // Sin armas legibles ni trucos: ataque básico supuesto (1d8 + mejor de FUE/DES).
    const mod = Math.max(s.scores?.fuerza?.modifier ?? 0, s.scores?.destreza?.modifier ?? 0);
    dpr = ataques * (4.5 + mod) * probImpacto(mod + s.proficiency, caRef);
    avisos.push('El daño se supuso con un arma de 1d8 hasta que estén sus armas.');
  }

  const velocidades = Object.fromEntries((s.speeds ?? []).map((v) => [v.key, v.value]));
  const vuela = Boolean(velocidades.fly);

  const dims = {
    ofensiva: { valor: round1(clamp((5 * dpr) / esperado.dano(nivel))), confianza: ofConf },
    defensiva: {
      valor: round1(clamp(5 + 1.25 * (ca + caBonos - caEsp) + 0.5 * resist.length + inmun.length + 0.5 * Math.max(0, salvComp.length - 2))),
      confianza: caConf,
    },
    supervivencia: {
      valor: round1(clamp((5 * pg) / esperado.pg(nivel) + 0.75 * conj.curacion + 0.5 * conj.proteccion)),
      confianza: pgConf,
    },
    control: {
      valor: round1(clamp(conj.control * 1 + (cd ? (cd - esperado.cd(nivel)) * 0.75 : 0) + conj.apoyo * 0.5)),
      confianza: conj.conocidos ? 'media' : 'baja',
    },
    movilidad: {
      valor: round1(clamp(3 + ((velocidades.velocidad ?? 30) - 30) / 5 + (vuela ? 3 : 0) + (velocidades.swim ? 0.5 : 0)
        + (velocidades.climb ? 0.5 : 0) + conj.movilidad + (distancia ? 1.5 : 0))),
      confianza: 'media',
    },
  };

  const funciones = [];
  if (ca + caBonos >= caEsp + 2 && pg >= esperado.pg(nivel)) funciones.push('tanque');
  if (dims.ofensiva.valor >= 6) funciones.push('daño');
  if (distancia) funciones.push('distancia');
  if (conj.control >= 2) funciones.push('control');
  if (conj.curacion >= 1) funciones.push('curación');
  if (conj.apoyo >= 2) funciones.push('apoyo');

  return {
    nombre, nivel, ca, caBonos, caEsperada: caEsp, pg, pgConfianza: pgConf,
    caManual: sinCaEscrita ? null : caManual, caCalculada: { valor: calc.valor, formula: calc.formula, armadura: calc.armadura, escudo: calc.escudo },
    incompleto, atacaConConjuros: Boolean(atacaConConjuros),
    clases: Object.entries(clases).map(([k, n]) => ({ clave: k, nombre: data.classes?.[k]?.nombre ?? k, nivel: n })),
    ataques, mejorArma, truco: conj.mejorTruco, dpr: round1(dpr), cd,
    salvaciones: salvComp, resistencias: resist, inmunidades: inmun,
    velocidades, vuela, distancia, tiposDano: [...tiposDano],
    conjuros: {
      control: conj.control, dano: conj.dano, curacion: conj.curacion, proteccion: conj.proteccion, movilidad: conj.movilidad, apoyo: conj.apoyo,
      total: nombresConj.length, sistema: cj.sistema, preparados: cj.preparados, sinPreparar: cj.sinPreparar, siempre: cj.siempre, espacios: cj.espacios,
    },
    funciones, dimensiones: dims, avisos,
  };
}

/** Perfil del grupo: promedio de dimensiones, sinergia, huecos y «poder» estimado. */
export function perfilGrupo(perfiles) {
  const n = perfiles.length;
  if (!n) return null;
  const prom = (k) => round1(perfiles.reduce((a, p) => a + p.dimensiones[k].valor, 0) / n);
  const peor = (ks) => (ks.includes('baja') ? 'baja' : ks.includes('media') ? 'media' : 'alta');
  const dims = {};
  for (const d of DIMENSIONES.filter((x) => x.id !== 'sinergia')) {
    dims[d.id] = { valor: prom(d.id), confianza: peor(perfiles.map((p) => p.dimensiones[d.id].confianza)) };
  }

  const funciones = new Set(perfiles.flatMap((p) => p.funciones));
  const huecos = [];
  if (!funciones.has('curación')) huecos.push('Nadie tiene conjuros de curación.');
  if (!perfiles.some((p) => p.distancia)) huecos.push('Nadie ataca a distancia: los enemigos voladores o lejanos los complican.');
  if (!funciones.has('tanque')) huecos.push('No hay un personaje que aguante en primera línea.');
  if (!funciones.has('control')) huecos.push('Casi no tienen control (conjuros que frenan o anulan enemigos).');
  const salvDebiles = [];
  for (const a of ATRS) {
    const c = perfiles.filter((p) => p.salvaciones.includes(a)).length;
    if (c <= Math.floor(n / 4)) salvDebiles.push(a);
  }
  if (salvDebiles.length) huecos.push(`Pocas salvaciones competentes de ${salvDebiles.map((a) => ATR_LABEL[a]).join(', ')}.`);
  const tipos = new Set(perfiles.flatMap((p) => p.tiposDano));
  if (tipos.size <= 1) huecos.push('Casi todo su daño es de un solo tipo: una resistencia los frena mucho.');

  const cobertura = ['tanque', 'daño', 'distancia', 'control', 'curación', 'apoyo'].filter((f) => funciones.has(f)).length;
  dims.sinergia = { valor: round1(clamp(cobertura * 1.4 + Math.min(tipos.size, 4) * 0.4 + (n >= 4 ? 0.5 : 0))), confianza: 'media' };

  // Poder relativo al nivel (1 = como se espera). Estimación propia.
  const base = (dims.ofensiva.valor + dims.defensiva.valor + dims.supervivencia.valor) / 15;
  const extra = (dims.control.valor + dims.sinergia.valor - 10) / 40;
  const poder = Math.round(clamp(base + extra, 0.6, 1.5) * 100) / 100;

  const niveles = perfiles.map((p) => p.nivel);
  return {
    tamano: n, niveles, nivelMedio: round1(niveles.reduce((a, b) => a + b, 0) / n),
    dimensiones: dims, funciones: [...funciones], tiposDano: [...tipos], salvacionesDebiles: salvDebiles,
    huecos, poder, pgMinimo: Math.min(...perfiles.map((p) => p.pg)),
    vuelan: perfiles.filter((p) => p.vuela).length, aDistancia: perfiles.filter((p) => p.distancia).length,
  };
}
