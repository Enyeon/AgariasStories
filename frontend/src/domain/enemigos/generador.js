// Generador de enemigos (AgSt 2.41): modelo híbrido.
//
// 1. Presupuesto OFICIAL (SRD 5.2) según el nivel de cada PJ y la dificultad.
// 2. Ajuste por el perfil del grupo (ESTIMACIÓN PROPIA, ±20 % como máximo).
// 3. Reparto del presupuesto entre los enemigos según su categoría.
// 4. Base: una criatura del Manual de monstruos cuyo VD encaje en su parte.
// 5. Ajustes de categoría y de función (ESTIMACIÓN PROPIA), marcados en el bloque.
//
// Funciones puras: misma entrada y misma semilla → mismo resultado.

import { xpDeVd, competenciaDeVd, presupuestoGrupo, dificultadDe } from './tablas.js';

export const CATEGORIAS = [
  { id: 'debil', label: 'Débil', peso: 1, factor: 1 },
  { id: 'comun', label: 'Común', peso: 2, factor: 1 },
  { id: 'fuerte', label: 'Fuerte', peso: 3, factor: 1.15 },
  { id: 'alfa', label: 'Alfa / Élite', peso: 5, factor: 1.3 },
  { id: 'minijefe', label: 'Mini-Jefe', peso: 8, factor: 1.6 },
  { id: 'jefe', label: 'Jefe', peso: 12, factor: 2.2 },
  { id: 'jefefinal', label: 'Jefe final', peso: 18, factor: 2.8 },
];
export const FUNCIONES = [
  { id: 'hibrido', label: 'Híbrido' },
  { id: 'tanque', label: 'Tanque' },
  { id: 'dano', label: 'Daño' },
  { id: 'distancia', label: 'Distancia' },
  { id: 'controlador', label: 'Controlador' },
  { id: 'apoyo', label: 'Apoyo' },
  { id: 'asesino', label: 'Asesino' },
];
const CAT = Object.fromEntries(CATEGORIAS.map((c) => [c.id, c]));
const FUN = Object.fromEntries(FUNCIONES.map((f) => [f.id, f]));

// ── Azar con semilla ────────────────────────────────────────────────────────
export function rng(semilla) {
  let a = (Number(semilla) >>> 0) || 1;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mod = (v) => Math.floor((Number(v) - 10) / 2);
const textoDe = (c) => [...(c.rasgos ?? []), ...(c.acciones ?? []), ...(c.reacciones ?? []), ...(c.legendarias ?? [])].map((r) => `${r.nombre}. ${r.texto}`).join('\n');
const clone = (o) => JSON.parse(JSON.stringify(o));
const NUM = ['', 'un', 'dos', 'tres', 'cuatro', 'cinco', 'seis'];

/** PX de una criatura del bestiario (los épicos, estimados). */
export function xpCriatura(c) {
  if (Number.isFinite(c.px)) return c.px;
  return xpDeVd(c.vdNum).xp;
}

// ── Afinidad de una criatura con una función (para elegir la base) ──────────
export function afinidad(c, funcion) {
  const t = textoDe(c);
  switch (funcion) {
    case 'tanque': return (c.ca >= 15 ? 1 : 0) + (c.pg / Math.max(1, xpCriatura(c)) > 0.05 ? 0.5 : 0) + (/Reacciones/.test(t) || c.reacciones?.length ? 0.5 : 0);
    case 'dano': return /Multiataque/.test(t) ? 1.5 : 0;
    case 'distancia': return /a distancia/i.test(t) ? 2 : 0;
    case 'controlador': return (/(derribad|agarrad|restringid|aturdid|paralizad|asustad|hechizad|cegad)/i.test(t) ? 1.5 : 0) + (/salvación/i.test(t) ? 0.5 : 0);
    case 'apoyo': return (/Lanzamiento de conjuros/i.test(t) ? 1 : 0) + (/(curar|recupera|aliad)/i.test(t) ? 1 : 0);
    case 'asesino': return (/Sigilo/.test(c.habilidades ?? '') ? 1 : 0) + (/(sorpresa|emboscad|furtiv|invisib)/i.test(t) ? 1 : 0);
    default: return 0;
  }
}

/** Afinidad extra si se eligió «aprovechar los huecos del grupo» (opcional). */
function afinidadHuecos(c, grupo) {
  if (!grupo) return 0;
  let a = 0;
  if (grupo.aDistancia === 0 && /volando/.test(c.velocidad ?? '')) a += 1;
  for (const s of grupo.salvacionesDebiles ?? []) {
    const label = { fuerza: 'Fuerza', destreza: 'Destreza', constitucion: 'Constitución', inteligencia: 'Inteligencia', sabiduria: 'Sabiduría', carisma: 'Carisma' }[s];
    if (new RegExp(`salvación de ${label}`, 'i').test(textoDe(c))) a += 0.5;
  }
  return a;
}

/** Elige la base: VD en el rango de su parte del presupuesto, con afinidad y azar. */
export function elegirBase(bestiario, { xpObjetivo, funcion, filtros = {}, grupo = null, huecos = false, azar = Math.random, usados = new Set() }) {
  const pool = bestiario.filter((c) => (!filtros.tipo || filtros.tipo === 'todos' || c.tipo === filtros.tipo)
    && (!filtros.origen || filtros.origen === 'todos' || c.origen === filtros.origen)
    && !c.unico && xpCriatura(c) > 0);
  if (!pool.length) return null;
  let cands = pool.filter((c) => xpCriatura(c) <= xpObjetivo && xpCriatura(c) >= xpObjetivo * 0.35);
  if (!cands.length) {
    const debajo = pool.filter((c) => xpCriatura(c) <= xpObjetivo);
    if (debajo.length) {
      const max = Math.max(...debajo.map(xpCriatura));
      cands = debajo.filter((c) => xpCriatura(c) === max);
    } else {
      const min = Math.min(...pool.map(xpCriatura));
      cands = pool.filter((c) => xpCriatura(c) === min);
    }
  }
  const puntaje = (c) => (xpCriatura(c) / xpObjetivo) * 2 + afinidad(c, funcion) + (huecos ? afinidadHuecos(c, grupo) : 0)
    - (usados.has(c.id) ? 1.5 : 0) + azar() * 1.5;
  return cands.map((c) => ({ c, p: puntaje(c) })).sort((a, b) => b.p - a.p)[0].c;
}

// ── Ajustes del bloque ──────────────────────────────────────────────────────
function subirNumeros(c, { ataque = 0, cd = 0 }) {
  const f = (s) => String(s)
    .replace(/\+(\d+) al ataque/g, (_, n) => `+${Number(n) + ataque} al ataque`)
    .replace(/CD (\d+)/g, (_, n) => `CD ${Number(n) + cd}`);
  for (const k of ['rasgos', 'acciones', 'reacciones', 'legendarias']) {
    if (c[k]) c[k] = c[k].map((r) => ({ ...r, texto: f(r.texto) }));
  }
}

function mejorAtaque(c) {
  let mejor = null;
  for (const a of c.acciones ?? []) {
    const m = /\+(\d+) al ataque/.exec(a.texto);
    const d = /Impacto: (\d+)/.exec(a.texto);
    if (m && (!mejor || Number(m[1]) > mejor.bono)) mejor = { nombre: a.nombre, bono: Number(m[1]), dano: d ? Number(d[1]) : 0 };
  }
  return mejor;
}

const mejorMod = (c, ks) => Math.max(...ks.map((k) => mod(c.atributos[k])));

/**
 * Aplica categoría y función a una copia de la criatura. Devuelve el bloque
 * con `ajustes` (qué se cambió) para mostrarlo.
 */
export function ajustar(base, { categoria = 'comun', funcion = 'hibrido' } = {}) {
  const c = clone(base);
  const vd = base.vdNum;
  const prof = competenciaDeVd(vd);
  const pgBase = c.pg;
  const tieneRL = (c.rasgos ?? []).some((r) => /Resistencia legendaria/.test(r.nombre));
  const tieneLeg = Boolean(c.legendarias?.length);
  const distanciaBase = /a distancia/i.test(textoDe(c));
  const ataqueNombre = mejorAtaque(c)?.nombre ?? 'su ataque';

  // 1. Números (estimación propia): multiplicador de PG, +ataque y +CD.
  const NUMS = {
    fuerte: [1.15, 1, 1], alfa: [1.3, 1, 1], minijefe: [1.5, 1, 1], jefe: [2, 2, 2], jefefinal: [2.5, 2, 2],
  };
  let [mult, ataque, cd] = NUMS[categoria] ?? [1, 0, 0];
  let ca = 0;
  if (funcion === 'tanque') { ca += 2; mult *= 1.2; }
  if (funcion === 'dano') ataque += 1;
  if (funcion === 'distancia') { mult *= 0.9; if (distanciaBase) ataque += 1; }
  if (funcion === 'controlador') cd += 1;
  if (funcion === 'asesino') mult *= 0.9;
  if (funcion === 'hibrido') { ca += 1; ataque += 1; }
  if (ataque || cd) subirNumeros(c, { ataque, cd });
  c.ca += ca;
  if (mult !== 1) {
    c.pg = Math.max(1, Math.round(pgBase * mult));
    delete c.dadosPg;
  }

  // 2. Habilidades nuevas, ya con sus números finales. `ajuste: true` las marca en el bloque.
  const rasgo = (nombre, texto) => { c.rasgos = [...(c.rasgos ?? []), { nombre, texto, ajuste: true }]; };
  const accion = (nombre, texto) => { c.acciones = [...(c.acciones ?? []), { nombre, texto, ajuste: true }]; };
  const reaccion = (nombre, texto) => { c.reacciones = [...(c.reacciones ?? []), { nombre, texto, ajuste: true }]; };
  const ajustes = [];

  if (categoria === 'alfa') {
    rasgo('Alfa', 'Los aliados que puedan verlo a 30 pies (6 casillas) o menos tienen ventaja en las tiradas de salvación para no quedar asustados.');
  }
  if (categoria === 'minijefe') {
    if (!tieneRL) rasgo('Resistencia legendaria (1/día)', 'Si falla una tirada de salvación, puede decidir tener éxito en su lugar.');
    reaccion('Contraataque', `Cuando una criatura falla un ataque cuerpo a cuerpo contra él, hace un ataque con ${ataqueNombre} contra ella.`);
  }
  if (categoria === 'jefe' || categoria === 'jefefinal') {
    const final = categoria === 'jefefinal';
    if (!tieneRL) rasgo(`Resistencia legendaria (${final ? 3 : 2}/día)`, 'Si falla una tirada de salvación, puede decidir tener éxito en su lugar.');
    if (!tieneLeg) {
      c.legendariasIntro = `Puede realizar ${final ? 3 : 2} acciones legendarias, solo una a la vez y al final del turno de otra criatura. Recupera las acciones legendarias gastadas al principio de su turno.`;
      c.legendarias = [
        { nombre: 'Ataque', texto: `Hace un ataque con ${ataqueNombre}.`, ajuste: true },
        { nombre: 'Moverse', texto: 'Se mueve hasta la mitad de su velocidad sin provocar ataques de oportunidad.', ajuste: true },
        ...(final ? [{ nombre: 'Golpe devastador (cuesta 2 acciones)', texto: `Hace dos ataques con ${ataqueNombre}.`, ajuste: true }] : []),
      ];
    }
    if (final) rasgo('Segunda fase', 'La primera vez que sus puntos de golpe bajan a la mitad o menos, termina todos los efectos que lo afectan y recupera los usos de sus habilidades con recarga.');
  }

  switch (funcion) {
    case 'tanque':
      reaccion('Proteger', 'Cuando una criatura que puede ver ataca a un aliado que está a 5 pies (1 casilla) o menos de él, impone desventaja en esa tirada.');
      ajustes.push('Tanque: +2 CA, más PG y la reacción Proteger.');
      break;
    case 'dano': {
      const n = Math.max(1, Math.ceil(vd / 4));
      rasgo('Golpe salvaje', `Una vez por turno, cuando impacta con un ataque, el objetivo recibe ${n}d6 puntos de daño extra del mismo tipo.`);
      ajustes.push('Daño: +1 al ataque y daño extra una vez por turno.');
      break;
    }
    case 'distancia': {
      if (!distanciaBase) {
        const m = mejorMod(c, ['des', 'fue']);
        const b = Math.max(prof + m, mejorAtaque(c)?.bono ?? 0);
        const dados = Math.max(1, Math.ceil(vd / 3));
        const prom = Math.max(1, Math.floor(dados * 4.5) + m);
        accion('Proyectil', `Ataque de arma a distancia: +${b} al ataque, alcance 80/320 pies (16/64 casillas), un objetivo. Impacto: ${prom} (${dados}d8${m ? (m > 0 ? `+${m}` : m) : ''}) puntos de daño perforante.`);
        ajustes.push('Distancia: suma un ataque a distancia y tiene algo menos de PG.');
      } else ajustes.push('Distancia: +1 al ataque y algo menos de PG.');
      break;
    }
    case 'controlador': {
      const cdTraba = 8 + prof + mejorMod(c, ['fue', 'sab', 'car']) + (NUMS[categoria]?.[2] ?? 0) + 1;
      accion('Traba (recarga 5-6)', `Una criatura que pueda ver a 30 pies (6 casillas) o menos debe superar una tirada de salvación de Fuerza o Sabiduría (a elección del objetivo) CD ${cdTraba} o queda restringida hasta el final del siguiente turno de la criatura.`);
      ajustes.push('Controlador: +1 a las CD y la acción Traba.');
      break;
    }
    case 'apoyo':
      accion('Arenga (recarga 5-6)', `Hasta tres aliados que puedan oírlo a 30 pies (6 casillas) o menos recuperan ${Math.max(5, Math.round(vd * 3 + 5))} puntos de golpe y tienen ventaja en su próxima tirada de ataque.`);
      ajustes.push('Apoyo: la acción Arenga cura y potencia a sus aliados.');
      break;
    case 'asesino': {
      c.iniciativa = (Number.isFinite(c.iniciativa) ? c.iniciativa : mod(c.atributos.des)) + 5;
      const n = Math.max(1, Math.ceil(vd / 3));
      rasgo('Emboscada', `En la primera ronda del combate tiene ventaja en las tiradas de ataque contra las criaturas que todavía no actuaron, y sus impactos contra ellas hacen ${n}d6 puntos de daño extra.`);
      ajustes.push('Asesino: +5 a la iniciativa, algo menos de PG y Emboscada.');
      break;
    }
    default:
      ajustes.push('Híbrido: +1 CA y +1 al ataque.');
  }

  const cat = CAT[categoria];
  if (NUMS[categoria]) ajustes.unshift(`${cat.label}: más PG${NUMS[categoria][1] ? ', ataque y CD' : ''}${['minijefe', 'jefe', 'jefefinal', 'alfa'].includes(categoria) ? ' y rasgos propios' : ''}.`);
  if (ataque) ajustes.push(`+${ataque} a los ataques de la base.`);
  if (cd) ajustes.push(`+${cd} a las CD de la base.`);
  if (c.pg !== pgBase) ajustes.push(`PG de ${pgBase} a ${c.pg}.`);

  const etiqueta = [categoria !== 'comun' ? cat?.label : null, FUN[funcion]?.label].filter(Boolean).join(', ');
  c.nombre = `${base.nombre}${etiqueta ? ` (${etiqueta})` : ''}`;
  c.base = { id: base.id, nombre: base.nombre, vd: base.vd, px: xpCriatura(base), origen: base.origen };
  c.categoria = categoria;
  c.funcion = funcion;
  c.ajustes = ajustes;
  c.xpBase = xpCriatura(base);
  c.xpEfectiva = Math.round(xpCriatura(base) * (cat?.factor ?? 1));
  delete c.lore;
  delete c.unico;
  return c;
}

// ── Daño máximo en un turno (para avisos) ───────────────────────────────────
export function danoMaximoTurno(c) {
  const acciones = c.acciones ?? [];
  const valor = (a) => {
    let total = 0;
    const imp = /Impacto: (\d+)/.exec(a.texto);
    if (imp) total += Number(imp[1]);
    for (const m of a.texto.matchAll(/más (\d+) \(/g)) total += Number(m[1]);
    if (!imp) {
      const r = /recibe (\d+) \(/.exec(a.texto);
      if (r) total += Number(r[1]);
    }
    return total;
  };
  let mejor = Math.max(0, ...acciones.map(valor));
  const multi = acciones.find((a) => /^Multiataque/.test(a.nombre));
  if (multi) {
    const n = NUM.findIndex((w, i) => i > 0 && new RegExp(`\\b${w}\\b`).test(multi.texto.split('.')[0]));
    const ataques = acciones.filter((a) => /al ataque/.test(a.texto)).map(valor).sort((a, b) => b - a);
    if (n > 0 && ataques.length) mejor = Math.max(mejor, ataques[0] * n);
  }
  return mejor;
}

/**
 * Evalúa un encuentro: dificultad oficial (PX de las bases vs presupuesto del
 * SRD 5.2) y estimación propia (PX con ajustes vs presupuesto × poder del grupo).
 */
export function evaluar(enemigos, grupo) {
  const presupuesto = presupuestoGrupo(grupo.niveles);
  const xpBase = enemigos.reduce((a, e) => a + (e.xpBase ?? 0), 0);
  const xpEfectiva = enemigos.reduce((a, e) => a + (e.xpEfectiva ?? e.xpBase ?? 0), 0);
  const poder = grupo.poder ?? 1;
  const ajustado = { baja: presupuesto.baja * poder, moderada: presupuesto.moderada * poder, alta: presupuesto.alta * poder };
  const avisos = [];
  const n = enemigos.length;
  if (n === 1 && !enemigos[0].legendarias?.length) avisos.push('Un solo enemigo sin acciones legendarias pierde por cantidad de acciones: considera subirlo a Jefe o sumar aliados.');
  if (n > grupo.niveles.length * 2) avisos.push(`Son ${n} enemigos contra ${grupo.niveles.length} personajes: el combate puede hacerse largo.`);
  for (const e of enemigos) {
    const d = danoMaximoTurno(e);
    if (grupo.pgMinimo && d >= grupo.pgMinimo) avisos.push(`${e.nombre} puede hacer ~${d} de daño en un turno: alcanza para tumbar desde PG completos al PJ más frágil (${grupo.pgMinimo} PG).`);
    if (grupo.aDistancia === 0 && /volando/.test(e.velocidad ?? '')) avisos.push(`${e.nombre} vuela y nadie del grupo ataca a distancia: puede ser injusto.`);
  }
  return {
    presupuesto, xpBase, xpEfectiva, poder,
    oficial: dificultadDe(xpBase, presupuesto),
    estimada: dificultadDe(xpEfectiva, ajustado),
    avisos,
  };
}

/**
 * Genera un encuentro.
 * pedido: { dificultad, enemigos: [{ categoria, funcion }], filtros, semilla, ajustarAlGrupo, huecos }
 * grupo: perfilGrupo(...) (o { niveles, poder: 1 } sin análisis).
 */
export function generar(bestiario, grupo, pedido) {
  const azar = rng(pedido.semilla ?? 1);
  const presupuesto = presupuestoGrupo(grupo.niveles);
  const poder = pedido.ajustarAlGrupo === false ? 1 : Math.max(0.8, Math.min(1.2, grupo.poder ?? 1));
  const total = presupuesto[pedido.dificultad ?? 'moderada'] * poder;
  const lista = (pedido.enemigos ?? []).filter((e) => CAT[e.categoria]);
  const pesos = lista.reduce((a, e) => a + CAT[e.categoria].peso, 0) || 1;
  const usados = new Set();
  const enemigos = [];
  for (const e of lista) {
    const parte = (total * CAT[e.categoria].peso) / pesos;
    const xpObjetivo = parte / CAT[e.categoria].factor;
    const base = elegirBase(bestiario, { xpObjetivo, funcion: e.funcion, filtros: pedido.filtros, grupo, huecos: pedido.huecos, azar, usados });
    if (!base) continue;
    usados.add(base.id);
    enemigos.push(ajustar(base, e));
  }
  return { enemigos, objetivo: Math.round(total), evaluacion: evaluar(enemigos, grupo) };
}
