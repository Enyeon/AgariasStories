// Vehículos Homebrew (AgSt 2.73). Un vehículo que el DM da llega a la lista
// de vehículos de la Construcción con tipo «hb» y una copia de su definición
// (casillas, medio, estadísticas): guarda y saca cosas igual que una carreta,
// y se puede entregar al grupo o a la Alianza. Sin dependencias pesadas: lo
// importa el estado de la Construcción.

import { VEHICULO_MEDIOS, VEHICULO_TOPE } from '../content/armas-schema.js';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Copia de la definición que viaja con el vehículo del PJ. */
export function hbDeVehiculo(entry) {
  const v = entry.item;
  const stats = {
    tamano: v.tamano, ca: v.ca, pg: v.pg, umbral: v.umbral, velocidad: { ...v.velocidad }, viaje: v.viaje,
    tripulacion: v.tripulacion, pasajeros: v.pasajeros, carga: v.carga,
    armasMontadas: structuredClone(v.armasMontadas ?? []), estancias: [...(v.estancias ?? [])], rasgos: structuredClone(v.rasgos ?? []),
  };
  return {
    ref: entry.ref, nombre: String(v.name ?? 'Vehículo').slice(0, 80), icono: VEHICULO_MEDIOS[v.medio]?.icon ?? '🛞', medio: v.medio,
    objetos: v.inventario === false ? 0 : Math.min(VEHICULO_TOPE.objetos, Math.max(0, Math.trunc(Number(v.objetos) || 0))),
    armas: v.inventario === false ? 0 : Math.min(VEHICULO_TOPE.armas, Math.max(0, Math.trunc(Number(v.armas) || 0))),
    descripcion: String(v.description ?? '').slice(0, 2000),
    stats,
  };
}

/** Limpia el `hb` guardado en un vehículo (ficha vieja, archivo o servidor). null si no sirve. */
export function normalizarHbVehiculo(hb) {
  if (!isObj(hb)) return null;
  const int = (x, max) => Math.min(max, Math.max(0, Math.trunc(Number(x) || 0)));
  const s = isObj(hb.stats) ? hb.stats : {};
  const txt = (x, max = 120) => (typeof x === 'string' ? x.trim().slice(0, max) : '');
  const vel = isObj(s.velocidad) ? s.velocidad : {};
  return {
    ref: /^hb:[\w.-]+:[a-z]{3,10}:[\w.-]+$/.test(hb.ref ?? '') ? hb.ref : null,
    nombre: txt(hb.nombre, 80) || 'Vehículo',
    icono: typeof hb.icono === 'string' && hb.icono.length <= 8 ? hb.icono : '🛞',
    medio: Object.hasOwn(VEHICULO_MEDIOS, hb.medio) ? hb.medio : 'otro',
    objetos: int(hb.objetos, VEHICULO_TOPE.objetos),
    armas: int(hb.armas, VEHICULO_TOPE.armas),
    descripcion: txt(hb.descripcion, 2000),
    stats: {
      tamano: txt(s.tamano, 20), ca: int(s.ca, 30), pg: int(s.pg, 5000), umbral: int(s.umbral, 100),
      velocidad: { tierra: int(vel.tierra, 1000), agua: int(vel.agua, 1000), aire: int(vel.aire, 1000), excavar: int(vel.excavar, 1000) },
      viaje: txt(s.viaje, 80), tripulacion: int(s.tripulacion, 500), pasajeros: int(s.pasajeros, 1000), carga: txt(s.carga, 60),
      armasMontadas: (Array.isArray(s.armasMontadas) ? s.armasMontadas : []).slice(0, 12).filter(isObj).map((a) => ({
        nombre: txt(a.nombre, 80), ataque: txt(a.ataque, 20), dano: txt(a.dano, 80), alcance: txt(a.alcance, 60), tripulantes: int(a.tripulantes, 50),
      })).filter((a) => a.nombre),
      estancias: (Array.isArray(s.estancias) ? s.estancias : []).slice(0, 20).map((e) => txt(e, 80)).filter(Boolean),
      rasgos: (Array.isArray(s.rasgos) ? s.rasgos : []).slice(0, 20).filter(isObj).map((r) => ({ name: txt(r.name), text: txt(r.text, 2000) })).filter((r) => r.name || r.text),
    },
  };
}

/** Velocidades legibles («🛞 30 pies · ⛵ 40 pies»). */
export function velocidadesTexto(stats) {
  const v = stats?.velocidad ?? {};
  return [['🛞', v.tierra], ['⛵', v.agua], ['🪽', v.aire], ['⛏️', v.excavar]].filter(([, n]) => n > 0).map(([i, n]) => `${i} ${n} pies`).join(' · ');
}
