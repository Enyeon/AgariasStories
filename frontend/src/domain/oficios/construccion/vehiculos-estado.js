/**
 * Los vehículos guardados en el estado de la Construcción (AgSt 2.60): su
 * normalización, aparte de vehiculos.js para que el estado del oficio no
 * arrastre la Tienda (evita un ciclo de importaciones).
 */
import { CONS as C, CAL_OBRA } from './datos.js';
import { normalizarContenido } from '../../contenedor.js';
import { normalizarHbVehiculo } from '../../vehiculo-hb.js';

export const VEH = C.vehiculos;
const tipoDeDatos = (id) => VEH.tipos.find((t) => t.id === id) ?? null;

/**
 * AgSt 2.73: el tipo de un vehículo. Acepta el id («carreta») o el vehículo
 * entero; uno Homebrew (tipo «hb») trae su propia definición en `v.hb`.
 */
export function tipoVehiculo(x) {
  if (x && typeof x === 'object') {
    if (x.tipo === 'hb') return x.hb ? tipoHomebrew(x.hb) : null;
    return tipoDeDatos(x.tipo);
  }
  return tipoDeDatos(x);
}

/** Pseudo tipo de un vehículo Homebrew (las mismas claves que los de la Construcción). */
export function tipoHomebrew(hb) {
  return {
    id: 'hb', homebrew: true, nombre: hb.nombre, icono: hb.icono, medio: hb.medio,
    clase: hb.medio === 'agua' ? 'agua' : 'tierra', objetos: hb.objetos, armas: hb.armas, pesca: 0,
  };
}
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const int = (v, min, max, fb = min) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
};
const DIA = 100_000;

function normObra(o) {
  if (!isObj(o)) return null;
  const start = int(o.start, 0, DIA, 0);
  const ends = int(o.ends, start, DIA, start);
  const quality = CAL_OBRA.includes(o.quality) ? o.quality : 'comun';
  const ayuda = isObj(o.ayuda) ? {
    quitados: int(o.ayuda.quitados, 0, 999, 0), exitos: int(o.ayuda.exitos, 0, 999, 0),
    porPj: Object.fromEntries(Object.entries(isObj(o.ayuda.porPj) ? o.ayuda.porPj : {}).slice(0, 20)
      .filter(([, v]) => isObj(v)).map(([k, v]) => [String(k).slice(0, 80), { dia: int(v.dia, 0, DIA, 0), n: int(v.n, 0, 99, 0) }])),
  } : null;
  return { start, ends, quality, ...(o.dias0 ? { dias0: int(o.dias0, 1, 999, 1) } : {}), ...(ayuda ? { ayuda } : {}) };
}

/** Normaliza los vehículos del estado del oficio (nunca confía en lo que viene). */
export function normalizarVehiculos(v) {
  const vistos = new Set();
  return (Array.isArray(v) ? v : []).filter(isObj).map((x) => {
    const hb = x.tipo === 'hb' ? normalizarHbVehiculo(x.hb) : null;
    const t = hb ? tipoHomebrew(hb) : x.tipo === 'hb' ? null : tipoDeDatos(x.tipo);
    const uid = typeof x.uid === 'string' && /^[a-z0-9]{4,24}$/.test(x.uid) ? x.uid : null;
    if (!t || !uid || vistos.has(uid)) return null;
    vistos.add(uid);
    const obra = normObra(x.obra);
    return {
      uid, tipo: t.id, nombre: (typeof x.nombre === 'string' && x.nombre.trim() ? x.nombre.trim() : t.nombre).slice(0, 60),
      calidad: hb ? 'comun' : CAL_OBRA.includes(x.calidad) ? x.calidad : 'comun', ...(obra && !hb ? { obra } : {}), contents: normalizarContenido(x.contents),
      ...(hb ? { hb } : {}),
    };
  }).filter(Boolean).slice(0, VEH.max);
}
