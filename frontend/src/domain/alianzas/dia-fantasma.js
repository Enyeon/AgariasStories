// Día Fantasma (AgSt 2.43): el DM pone a trabajar a un trabajador autónomo en
// un oficio durante N días y los recursos van al inventario de una Alianza.
//
// No hay tablas propias: cada día es UNA jornada rápida del oficio, la misma
// función que usa el modo «Rápido» de los Oficios (minarRapido, pescarRapido,
// cultivarRapido y trabajar de las faenas), con sus tiradas, bandas,
// incidentes, hallazgos, calidades y desgaste de herramienta.
//
// El trabajador es una ficha real (createCharacter → computeSheet → perfil del
// oficio): competente en el oficio (oficio de origen), con su herramienta en el
// inventario y su rango de maestría. Sólo se elige su experiencia; los valores
// de cada experiencia son una ESTIMACIÓN PROPIA (ver TRABAJADORES).
//
// Oficios: sólo los de recolección con jornada automática. Caza (escenas),
// Investigador (no da materiales) y los de fabricación (consumen insumos) no.
//
// Funciones puras: misma semilla → mismo resultado.

import { createCharacter } from '../schema.js';
import { computeSheet } from '../rules.js';
import { desgastar } from '../oficios/core/herramienta.js';
import { HORAS_DIA } from '../oficios/core/estado.js';
import { RANGOS, rangoDe } from '../oficios/core/maestria.js';
import { minarRapido } from '../oficios/mineria/jornada.js';
import { pescarRapido } from '../oficios/pesca/jornada.js';
import { cultivarRapido } from '../oficios/agricultura/jornada.js';
import { trabajar } from '../oficios/faena/trabajo.js';
import { perfilMinero } from '../oficios/mineria/perfil.js';
import { perfilPescador } from '../oficios/pesca/perfil.js';
import { perfilAgricultor } from '../oficios/agricultura/perfil.js';
import { perfilFaena } from '../oficios/faena/perfil.js';
import { DEF as MINERIA, MINERIA as M } from '../oficios/mineria/datos.js';
import { DEF as PESCA, PESCA as P } from '../oficios/pesca/datos.js';
import { DEF as AGRICULTURA, AGRICULTURA as A } from '../oficios/agricultura/datos.js';
import { crearDef } from '../oficios/faena/datos.js';
import { refMaterial, nombreMaterial } from '../oficios/core/recompensas.js';
import INDICE from '../../data/oficios/index.json';
import LENADOR from '../../data/oficios/lenador.json';
import CANTERA from '../../data/oficios/cantera.json';
import RECOLECTOR from '../../data/oficios/recolector.json';

export const DIAS_MAX = 60;

/** Experiencia del trabajador (ESTIMACIÓN PROPIA): nivel, atributos, maestría y herramienta. */
export const TRABAJADORES = Object.freeze([
  { id: 'novato', label: 'Novato', nivel: 1, atributo: 12, xp: 0, herramienta: 1, texto: 'Herramienta básica, poca práctica.' },
  { id: 'oficial', label: 'Oficial', nivel: 5, atributo: 14, xp: RANGOS.find((r) => r.id === 'oficial').xp, herramienta: 2, texto: 'Herramienta de calidad y oficio.' },
  { id: 'maestro', label: 'Maestro', nivel: 9, atributo: 16, xp: RANGOS.find((r) => r.id === 'maestro').xp, herramienta: 3, texto: 'Herramienta de maestro y años de experiencia.' },
]);

const faena = (cfg) => {
  const def = crearDef(cfg);
  return {
    def,
    herramientas: cfg.herramientas,
    actividades: cfg.zonas.map((z) => ({ id: z.id, nombre: z.nombre ?? `Zona ${z.id}`, n: z.n })),
    perfil: (c, s) => perfilFaena(c, s, cfg),
    jornada: ({ pj, actividad, horas, seed }) => trabajar({ def, pj, zonaId: actividad, horas, seed }),
  };
};

const MOTORES = {
  mineria: {
    def: MINERIA, herramientas: M.herramientas,
    actividades: M.estratos.map((e) => ({ id: e.id, nombre: e.nombre ?? `Estrato ${e.id}`, n: e.n })),
    perfil: perfilMinero,
    jornada: ({ pj, actividad, horas, seed }) => minarRapido({ pj, estratoId: actividad, horas, seed }),
  },
  pesca: {
    def: PESCA, herramientas: P.herramientas,
    actividades: P.zonas.map((z) => ({ id: z.id, nombre: z.nombre ?? `Zona ${z.id}`, n: z.n })),
    perfil: perfilPescador,
    jornada: ({ pj, actividad, horas, seed }) => pescarRapido({ pj, zonaId: actividad, horas, seed }),
  },
  agricultura: {
    def: AGRICULTURA, herramientas: A.herramientas,
    actividades: A.tierras.map((t) => ({ id: t.id, nombre: t.nombre ?? `Tierra ${t.id}`, n: t.n })),
    perfil: perfilAgricultor,
    jornada: ({ pj, actividad, horas, seed }) => cultivarRapido({ pj, tierraId: actividad, horas, seed }),
  },
  lenador: faena(LENADOR),
  cantera: faena(CANTERA),
  recolector: faena(RECOLECTOR),
};

const meta = (id) => INDICE.oficios.find((o) => o.id === id) ?? null;

/** Oficios disponibles para el Día Fantasma, con sus actividades. */
export function oficiosFantasma() {
  return Object.keys(MOTORES).filter((id) => meta(id)?.estado === 'disponible').map((id) => ({
    id, nombre: meta(id).nombre, icono: meta(id).icono, actividades: MOTORES[id].actividades,
  }));
}

/** Un texto de competencia que reconoce el «oficio de origen» (sale del patrón de index.json). */
function competenciaDe(oficio) {
  const patron = meta(oficio)?.origen?.patron ?? oficio;
  const primero = patron.split('|')[0].replace(/\[(.)[^\]]*\]/g, '$1');
  return `Herramientas de ${primero}`;
}

/** La ficha del trabajador para un oficio y una experiencia. */
export function trabajador(oficio, experiencia = 'oficial') {
  const m = MOTORES[oficio];
  const t = TRABAJADORES.find((x) => x.id === experiencia) ?? TRABAJADORES[1];
  const c = createCharacter();
  c.identity.name = `Trabajador ${t.label.toLowerCase()}`;
  c.levels = Array.from({ length: t.nivel }, () => ({ classKey: 'guerrero' }));
  for (const k of Object.keys(c.abilities)) c.abilities[k] = t.atributo;
  c.notes.proficiencies = competenciaDe(oficio);
  const herr = m.herramientas[Math.min(t.herramienta, m.herramientas.length - 1)];
  c.equipment.items = herr && herr.id !== 'improvisada' ? [{ name: herr.nombre ?? herr.id, ref: herr.id, quantity: 1 }] : [];
  c.oficios = { maestria: { [oficio]: { xp: t.xp, especialidades: [] } }, bolsas: {}, estado: {} };
  return c;
}

/**
 * Simula `dias` jornadas. → { error } o
 * { oficio, actividad, dias, horas, experiencia, semilla, lotes: [{ recurso, calidad, n, nombre, ref, unitCp }],
 *   unidades, valorCp, porDia: [{ dia, banda, unidades }], incidentes, hallazgos, roturas, herramienta,
 *   xp (2.50: la experiencia del oficio que darían esas jornadas a un PJ) }
 */
export function simular({ oficio, actividad, dias, horas = HORAS_DIA, experiencia = 'oficial', semilla = 1 }) {
  const m = MOTORES[oficio];
  if (!m) return { error: 'Ese oficio no tiene jornadas automáticas.' };
  if (!m.actividades.some((a) => a.id === actividad)) return { error: 'Elige dónde trabaja.' };
  const d = Math.trunc(Number(dias));
  if (!(d >= 1 && d <= DIAS_MAX)) return { error: `Entre 1 y ${DIAS_MAX} días.` };
  const h = Math.max(1, Math.min(HORAS_DIA, Math.trunc(Number(horas) || HORAS_DIA)));
  const c = trabajador(oficio, experiencia);
  const total = new Map();
  const porDia = [];
  let incidentes = 0;
  let hallazgos = 0;
  let roturas = 0;
  let xp = 0;
  let herramienta = null;
  for (let dia = 1; dia <= d; dia += 1) {
    const sheet = computeSheet(c);
    const pj = m.perfil(c, sheet);
    herramienta ??= pj.herramienta?.nombre ?? pj.herramienta?.id ?? null;
    const r = m.jornada({ pj, actividad, horas: h, seed: `fantasma:${semilla}:${oficio}:${actividad}:${dia}` });
    if (r.error) return { error: r.error };
    let unidades = 0;
    for (const l of r.lotes ?? []) {
      const k = `${l.recurso}|${l.calidad}`;
      total.set(k, (total.get(k) ?? 0) + l.n);
      unidades += l.n;
    }
    xp += Number(r.xp) || 0;
    if (r.banda === 'incidente') incidentes += 1;
    if (r.banda === 'hallazgo') hallazgos += 1;
    // La herramienta se desgasta como la de un PJ; rota, sigue con la improvisada.
    if (r.muescas > 0 && pj.herramienta?.index >= 0) {
      desgastar(c.equipment.items, pj.herramienta.index, r.muescas);
      if (r.rota) roturas += 1;
    }
    porDia.push({ dia, banda: r.banda, unidades });
  }
  const lotes = [...total].map(([k, n]) => {
    const [recurso, calidad] = k.split('|');
    return {
      recurso, calidad, n,
      nombre: nombreMaterial(m.def, recurso, calidad),
      ref: refMaterial(oficio, recurso, calidad),
      unitCp: Math.max(0, Math.round(m.def.valorCp(recurso, calidad))),
    };
  }).sort((a, b) => b.n - a.n || a.nombre.localeCompare(b.nombre, 'es'));
  return {
    oficio, actividad, dias: d, horas: h, experiencia, semilla, lotes,
    unidades: lotes.reduce((s, l) => s + l.n, 0),
    valorCp: lotes.reduce((s, l) => s + l.n * l.unitCp, 0),
    porDia, incidentes, hallazgos, roturas, herramienta,
    xp: Math.round(xp),
  };
}

/**
 * Calculadora de experiencia (2.50): cuánta experiencia del oficio daría
 * trabajar `dias` jornadas de `horas` en esa actividad (la de las jornadas
 * rápidas, que no depende de la suerte), y el rango antes y después de sumarla
 * a `xpInicial`. → { error } o { xp, porDia, antes, despues, sube }
 */
export function calcularXp({ oficio, actividad, dias, horas = HORAS_DIA, xpInicial = 0 }) {
  const r = simular({ oficio, actividad, dias, horas, experiencia: 'oficial', semilla: 1 });
  if (r.error) return r;
  const base = Math.max(0, Math.trunc(Number(xpInicial) || 0));
  const antes = rangoDe(base);
  const despues = rangoDe(base + r.xp);
  return { xp: r.xp, porDia: Math.round((r.xp / r.dias) * 10) / 10, dias: r.dias, horas: r.horas, antes, despues, sube: despues.indice > antes.indice };
}

/** Líneas para el servidor (alliance_ghost_deliver). */
export function lineasEntrega(sim) {
  return sim.lotes.map((l) => ({ recurso: l.recurso, calidad: l.calidad, name: l.nombre, qty: l.n, unitCp: l.unitCp }));
}
