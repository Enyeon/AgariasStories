/**
 * Lo que la Forja guarda en la ficha (character.oficios.estado.forja):
 *
 *   taller     { montado }                       tu forja propia
 *   disenos    [diseño]                           hasta 30 planos (ver diseno.js)
 *   proyectos  [proyecto]                         hasta 5 obras en marcha
 *   obras      [{ nombre, calidad, dia, valorCp }] las últimas 20 terminadas
 *   planos     { planoId: { via: 'plano'|'descubrimiento'|'dm', dia } }   lo aprendido (1.99)
 *   descubrimientos [{ id, tipo, nombre, forma, material, calidad, dia, plano? }] (1.99)
 *
 * Un proyecto guarda una copia del diseño y de sus etapas: si después
 * cambias el plano, lo que ya está en el yunque no cambia.
 */
import { normalizarDiseno, DISENOS_MAX } from './diseno.js';
import { METODOS, FUENTES_MAGIA, CALIDADES } from './datos.js';
import { saberDe } from './saberes.js';
import { planoDef } from './moldes.js';

export const PROYECTOS_MAX = 5;
export const OBRAS_MAX = 20;
export const LOG_MAX = 30;
const ESTADOS = ['trabajando', 'esperando', 'reponer', 'terminado', 'inutil'];
const CAL_MAT = ['pobre', 'comun', 'fina', 'excepcional'];

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const int = (v, min, max, fb = min) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
};
const num = (v, min, max, fb = min) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
};
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const id = (v) => (typeof v === 'string' && /^[a-z0-9-]{1,40}$/i.test(v) ? v : null);

export const forjaVacia = () => ({ taller: { montado: false }, disenos: [], proyectos: [], obras: [], saberes: {}, practica: {}, planos: {}, descubrimientos: [], regateo: null });

function normEtapa(e) {
  if (!isObj(e) || !str(e.id, 60)) return null;
  return {
    id: str(e.id, 60), proceso: str(e.proceso, 30), nombre: str(e.nombre, 80), atributo: str(e.atributo, 20),
    clave: e.clave === true, horas: num(e.horas, 0.25, 5000, 1), cd: int(e.cd, 1, 40, 10),
    opciones: (Array.isArray(e.opciones) ? e.opciones : []).filter((o) => isObj(o) && Object.hasOwn(METODOS, o.metodo)).slice(0, 4).map((o) => ({ metodo: o.metodo, nombre: str(o.nombre, 60) })),
    ...(e.esperaDias ? { esperaDias: int(e.esperaDias, 0, 60, 0) } : {}),
  };
}

function normProyecto(p) {
  if (!isObj(p) || !id(p.id)) return null;
  const diseno = normalizarDiseno(p.diseno);
  const etapas = (Array.isArray(p.calc?.etapas) ? p.calc.etapas : []).map(normEtapa).filter(Boolean).slice(0, 24);
  if (!diseno || !etapas.length) return null;
  return {
    id: p.id,
    nombre: str(p.nombre, 80) || 'Obra',
    diseno,
    calc: {
      pc: int(p.calc.pc, 0, 999, 1), nivel: str(p.calc.nivel, 20), cd: int(p.calc.cd, 1, 40, 10), horas: num(p.calc.horas, 0, 100_000, 1),
      cantidad: int(p.calc.cantidad, 1, 999, 1), etapas, valorSugeridoCp: int(p.calc.valorSugeridoCp, 0, 1e9, 0),
      saberes: (Array.isArray(p.calc.saberes) ? p.calc.saberes : []).filter((x) => saberDe(x)).slice(0, 20),
      faltaban: (Array.isArray(p.calc.faltaban) ? p.calc.faltaban : []).filter((x) => saberDe(x)).slice(0, 20),
    },
    taller: p.taller === 'alquilado' ? 'alquilado' : 'propio',
    fuente: Object.hasOwn(FUENTES_MAGIA, p.fuente) ? p.fuente : null,
    matQ: num(p.matQ, -1, 2, 0),
    calidades: isObj(p.calidades) ? Object.fromEntries(Object.entries(p.calidades).slice(0, 20).filter(([, c]) => CAL_MAT.includes(c))) : {},
    consumidos: (Array.isArray(p.consumidos) ? p.consumidos : []).filter(isObj).slice(0, 30).map((c) => ({
      oficio: str(c.oficio, 20), recurso: str(c.recurso, 40), calidad: CAL_MAT.includes(c.calidad) ? c.calidad : 'comun', n: int(c.n, 0, 9999, 0),
    })).filter((c) => c.oficio && c.recurso && c.n > 0),
    pagadoCp: int(p.pagadoCp, 0, 1e9, 0),
    etapa: int(p.etapa, 0, etapas.length, 0),
    avance: num(p.avance, 0, 100_000, 0),
    extra: num(p.extra, 0, 100_000, 0),
    metodo: Object.hasOwn(METODOS, p.metodo) ? p.metodo : null,
    intento: int(p.intento, 0, 99, 0),
    q: (Array.isArray(p.q) ? p.q : []).slice(0, 24).map((x) => num(x, -5, 5, 0)),
    fallos: int(p.fallos, 0, 99, 0),
    pifias: int(p.pifias, 0, 9, 0),
    clave20: p.clave20 === true,
    inesperado: str(p.inesperado, 200),
    estado: ESTADOS.includes(p.estado) ? p.estado : 'trabajando',
    esperaHasta: int(p.esperaHasta, 0, 1_000_000, 0),
    deudaCp: int(p.deudaCp, 0, 1e9, 0),
    pagadoDia: int(p.pagadoDia, -1, 1_000_000, -1),
    combustibleHoras: num(p.combustibleHoras, 0, 100, 0),
    horasTotales: num(p.horasTotales, 0, 100_000, 0),
    iniciado: int(p.iniciado, 0, 1_000_000, 0),
    ...(Number.isFinite(Number(p.alquilerCp)) ? { alquilerCp: int(p.alquilerCp, 0, 1_000_000, 200) } : {}),
    // 1.99: el molde con que se funde (ya gastó su durabilidad al empezar).
    ...(isObj(p.molde) && id(p.molde.id) ? { molde: { id: p.molde.id, nombre: str(p.molde.nombre, 80), desgaste: int(p.molde.desgaste, 0, 10, 1) } } : {}),
    log: (Array.isArray(p.log) ? p.log : []).filter(isObj).slice(0, LOG_MAX).map((l) => ({ dia: int(l.dia, 0, 1_000_000, 0), texto: str(l.texto, 240) })),
  };
}

export function normalizarForja(raw) {
  const d = forjaVacia();
  if (!isObj(raw)) return d;
  d.taller.montado = raw.taller?.montado === true;
  d.disenos = (Array.isArray(raw.disenos) ? raw.disenos : []).map(normalizarDiseno).filter(Boolean).slice(0, DISENOS_MAX);
  d.proyectos = (Array.isArray(raw.proyectos) ? raw.proyectos : []).map(normProyecto).filter(Boolean).slice(0, PROYECTOS_MAX);
  d.obras = (Array.isArray(raw.obras) ? raw.obras : []).filter(isObj).slice(0, OBRAS_MAX).map((o) => ({
    nombre: str(o.nombre, 80), calidad: CALIDADES.some((c) => c.id === o.calidad) ? o.calidad : 'comun', dia: int(o.dia, 0, 1_000_000, 0), valorCp: int(o.valorCp, 0, 1e9, 0),
  })).filter((o) => o.nombre);
  if (isObj(raw.saberes)) {
    for (const [k, v] of Object.entries(raw.saberes)) {
      if (!saberDe(k) || !isObj(v)) continue;
      d.saberes[k] = { via: v.via === 'maestro' ? 'maestro' : 'practica', dia: int(v.dia, 0, 1_000_000, 0), ...(str(v.maestro, 60) ? { maestro: str(v.maestro, 60) } : {}) };
    }
  }
  if (isObj(raw.regateo)) d.regateo = { dia: int(raw.regateo.dia, 0, 1_000_000, 0), ajuste: num(raw.regateo.ajuste, -0.1, 0.1, 0) };
  if (isObj(raw.planos)) {
    for (const [k, v] of Object.entries(raw.planos).slice(0, 200)) {
      if (!planoDef(k)) continue;
      d.planos[k] = { via: ['plano', 'descubrimiento', 'dm'].includes(v?.via) ? v.via : 'plano', dia: int(v?.dia, 0, 1_000_000, 0) };
    }
  }
  d.descubrimientos = (Array.isArray(raw.descubrimientos) ? raw.descubrimientos : []).filter((x) => isObj(x) && /^[\w:.-]{1,80}$/.test(x.id ?? '')).slice(0, 150).map((x) => ({
    id: x.id, tipo: x.tipo === 'especial' ? 'especial' : 'variante', nombre: str(x.nombre, 100), forma: str(x.forma, 60), material: str(x.material, 60),
    calidad: CALIDADES.some((c) => c.id === x.calidad) ? x.calidad : 'comun', dia: int(x.dia, 0, 1_000_000, 0), ...(planoDef(x.plano) ? { plano: x.plano } : {}),
  }));
  if (isObj(raw.practica)) for (const [k, v] of Object.entries(raw.practica)) if (saberDe(k) && int(v, 0, 99, 0) > 0) d.practica[k] = int(v, 0, 99, 0);
  return d;
}

/** El estado de forja de una ficha (siempre normalizado). */
export const forjaDe = (character) => normalizarForja(character?.oficios?.estado?.forja);
