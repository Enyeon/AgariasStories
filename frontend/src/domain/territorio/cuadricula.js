// Cuadrícula de los Territorios (AgSt 2.74): dónde va cada estructura y cada
// vehículo dentro de un terreno.
//
// Tamaño unificado (data/oficios/construccion.json › tamanos): toda estructura
// y todo vehículo es pequeño (1×1), mediano (2×2), grande (3×3), enorme (4×4)
// o gigante (5×5) en casillas del Territorio (un solar de unos 10 m). Un
// terreno tiene una rejilla cuadrada según su tamaño (› territorio.rejilla).
//
// Reglas al colocar algo:
//   · no se sale del terreno;
//   · no pisa nada;
//   · deja al menos `separacion` casillas libres alrededor (también en
//     diagonal) respecto de lo demás que hay colocado;
//   · un vehículo guardado dentro de un edificio no cuenta como elemento
//     del terreno: la separación se mide desde el edificio.
//
// Vehículos dentro de un edificio:
//   · edificio para vehículos (cochera, hangar, establo… `vehiculos: [clases]`):
//     cada vehículo cabe si su lado no es mayor que el del edificio y la suma
//     de superficies no pasa la del edificio; sólo las clases que admite;
//   · cualquier otro edificio con tamaño: sólo vehículos de tierra, y su
//     superficie debe ser al menos `proporcion` (3) veces la de los vehículos
//     que guarda;
//   · un anexo (sin tamaño: empalizada, camino…) no guarda nada.
//
// Lógica pura: domain/shop/estate.js la usa para validar antes de guardar.

import C from '../../data/oficios/construccion.json';

export const TAMANOS = Object.freeze(Object.fromEntries(Object.entries(C.tamanos).filter(([k]) => !k.startsWith('$'))));
export const TAMANO_IDS = Object.freeze(Object.keys(TAMANOS));
export const TERR = C.territorio;
export const SEPARACION = TERR.separacion;
export const PROPORCION = TERR.proporcion;

export const ladoDe = (tamano) => TAMANOS[tamano]?.lado ?? 0;
export const superficieDe = (tamano) => ladoDe(tamano) ** 2;
export const nombreTamano = (tamano) => TAMANOS[tamano]?.nombre ?? 'Anexo';
/** «Mediana · 2×2» */
export const textoTamano = (tamano) => (TAMANOS[tamano] ? `${TAMANOS[tamano].nombre} · ${ladoDe(tamano)}×${ladoDe(tamano)}` : 'Anexo (no ocupa casillas)');

/** Lado de la rejilla de un terreno («mediano» → 8). */
export const rejillaDe = (sizeTerreno) => TERR.rejilla[sizeTerreno] ?? TERR.rejilla.mediano;

/** Tamaño de un vehículo de la Construcción o Homebrew (D&D: Grande → pequeña, Enorme → mediana…). */
const DND = { Grande: 'pequena', Enorme: 'mediana', Gargantuesco: 'grande', Colosal: 'enorme' };
export function tamanoVehiculo(tipo, hb = null) {
  if (hb) return DND[hb.stats?.tamano] ?? 'pequena';
  return TAMANOS[tipo?.tamano] ? tipo.tamano : 'pequena';
}

/** Clase de un vehículo para guardarlo: 'tierra', 'agua' o 'aire'. */
export function claseVehiculo(tipo, hb = null) {
  if (hb) return hb.medio === 'agua' ? 'agua' : hb.medio === 'aire' ? 'aire' : 'tierra';
  return tipo?.clase === 'agua' ? 'agua' : 'tierra';
}

const solapan = (a, b) => a.x < b.x + b.lado && b.x < a.x + a.lado && a.y < b.y + b.lado && b.y < a.y + a.lado;

/**
 * ¿Se puede poner `cand` ({ x, y, lado }) en una rejilla de `lado` × `lado`
 * con `otros` ([{ id, x, y, lado, nombre }]) ya colocados? → { ok, motivo }
 */
export function validarSitio(cand, otros, ladoRejilla, { ignorar = null, separacion = SEPARACION } = {}) {
  const { x, y, lado } = cand;
  if (![x, y, lado].every(Number.isInteger) || lado < 1) return { ok: false, motivo: 'Posición no válida.' };
  if (x < 0 || y < 0 || x + lado > ladoRejilla || y + lado > ladoRejilla) return { ok: false, motivo: 'Se sale del terreno.' };
  const halo = { x: x - separacion, y: y - separacion, lado: lado + 2 * separacion };
  for (const o of otros) {
    if (o.id === ignorar) continue;
    if (solapan(cand, o)) return { ok: false, motivo: `Choca con ${o.nombre ?? 'otra cosa'}.` };
    if (solapan(halo, o)) return { ok: false, motivo: `Queda pegado a ${o.nombre ?? 'otra cosa'}: deja ${separacion} casilla${separacion === 1 ? '' : 's'} libre${separacion === 1 ? '' : 's'} alrededor.` };
  }
  return { ok: true, motivo: null };
}

/** Primer sitio válido (de arriba a la izquierda) o null. */
export function primerSitio(lado, otros, ladoRejilla, opts = {}) {
  for (let y = 0; y + lado <= ladoRejilla; y += 1) {
    for (let x = 0; x + lado <= ladoRejilla; x += 1) {
      if (validarSitio({ x, y, lado }, otros, ladoRejilla, opts).ok) return { x, y };
    }
  }
  return null;
}

/** Casillas libres en las que se puede poner algo de `lado` (para pintarlas). → Set «x,y» de esquinas válidas */
export function sitiosValidos(lado, otros, ladoRejilla, opts = {}) {
  const out = new Set();
  for (let y = 0; y + lado <= ladoRejilla; y += 1) for (let x = 0; x + lado <= ladoRejilla; x += 1) {
    if (validarSitio({ x, y, lado }, otros, ladoRejilla, opts).ok) out.add(`${x},${y}`);
  }
  return out;
}

/** Casillas ocupadas y libres. → { total, ocupadas, libres } */
export function ocupacion(otros, ladoRejilla) {
  const set = new Set();
  for (const o of otros) for (let dy = 0; dy < o.lado; dy += 1) for (let dx = 0; dx < o.lado; dx += 1) set.add(`${o.x + dx},${o.y + dy}`);
  const total = ladoRejilla * ladoRejilla;
  return { total, ocupadas: set.size, libres: total - set.size };
}

/**
 * ¿Puede este edificio guardar este vehículo además de los que ya tiene?
 * `edificio`: { tamano, vehiculos?: [clases] } · `dentro`: [{ tamano, clase }]
 * → { ok, motivo }
 */
export function puedeGuardar(edificio, vehiculo, dentro = []) {
  const lado = ladoDe(edificio?.tamano);
  if (!lado) return { ok: false, motivo: 'Un anexo no guarda vehículos.' };
  const supE = lado * lado;
  const supV = superficieDe(vehiculo.tamano);
  const ocupado = dentro.reduce((t, v) => t + superficieDe(v.tamano), 0);
  if (Array.isArray(edificio.vehiculos) && edificio.vehiculos.length) {
    if (!edificio.vehiculos.includes(vehiculo.clase)) return { ok: false, motivo: `No es para vehículos de ${({ tierra: 'tierra', agua: 'agua', aire: 'aire' })[vehiculo.clase]}.` };
    if (ladoDe(vehiculo.tamano) > lado) return { ok: false, motivo: 'El vehículo es más grande que el edificio.' };
    if (ocupado + supV > supE) return { ok: false, motivo: `Ya no cabe: quedan ${supE - ocupado} de ${supE} casillas.` };
    return { ok: true, motivo: null };
  }
  if (vehiculo.clase !== 'tierra') return { ok: false, motivo: 'Sólo un edificio para barcos o para vehículos que vuelan los puede guardar.' };
  const necesita = (ocupado + supV) * PROPORCION;
  if (supE < necesita) return { ok: false, motivo: `El edificio debe tener al menos ${PROPORCION} veces la superficie de los vehículos que guarda (${necesita} casillas; tiene ${supE}).` };
  return { ok: true, motivo: null };
}
