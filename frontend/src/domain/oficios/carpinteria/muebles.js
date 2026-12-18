/**
 * Los muebles de la Carpintería (AgSt 2.52).
 *
 * Un mueble se puede vender, decorar y, en una campaña, COLOCAR en la base de
 * una Alianza: el servidor lo saca de la ficha y lo convierte en un
 * inventario aparte (kind «mueble»), al lado del de la Alianza. Los de guardar
 * (cofre, estantería, baúl, armario) tienen casillas propias, más con más
 * calidad; los demás muestran su efecto. Recogerlo (vacío) lo devuelve a la ficha.
 *
 * El banco de trabajo y el escritorio dan +1 a las tiradas de unos oficios a
 * quien los tiene en el inventario o los colocó en su Alianza o en su Casa (la
 * ficha guarda cuáles colocó: oficios.muebles; los de la Casa llevan `casa`).
 *
 * Las casillas las calcula también el servidor (migración 20261218000000):
 * si se cambian aquí, hay que cambiarlas allí.
 */
import { CARP as C, patron, calidadObra } from './datos.js';

const M = C.muebles;

/** ¿Es un mueble? → el patrón o null */
export const patronMueble = (id) => {
  const p = patron(id);
  return p?.mueble ? p : null;
};

/** Casillas de un mueble de guardar con su calidad. → { objetos, armas } (0 y 0 si no guarda) */
export function casillasMueble(patronId, calidad = 'comun') {
  const p = patronMueble(patronId);
  if (!p?.cap) return { objetos: 0, armas: 0 };
  return { objetos: p.cap + (M.extra[calidad] ?? 0), armas: p.armas ?? 0 };
}

/** Lo que hace un mueble (texto). */
export function efectoMueble(patronId, calidad = 'comun') {
  const p = patronMueble(patronId);
  if (!p) return '';
  const t = M.tipos[p.mueble];
  if (!t) return '';
  const cas = casillasMueble(patronId, calidad);
  return t.texto.replace('{objetos}', cas.objetos).replace('{armas}', cas.armas ? ` y ${cas.armas} arma${cas.armas === 1 ? '' : 's'}` : '');
}

/** Muebles que el PJ tiene a mano: los de su inventario y los que colocó en su Alianza. → [{ patron, calidad }] */
export function mueblesDe(character) {
  const out = [];
  for (const it of character?.equipment?.items ?? []) {
    if ((Number(it?.quantity) || 0) > 0 && patronMueble(it?.carpinteria?.patron)) out.push({ patron: it.carpinteria.patron, calidad: it.carpinteria.calidad ?? 'comun' });
  }
  for (const m of character?.oficios?.muebles ?? []) if (patronMueble(m.patron)) out.push({ patron: m.patron, calidad: m.calidad ?? 'comun' });
  return out;
}

/** +1 (o 0) a las tiradas de un oficio por un banco de trabajo o un escritorio. */
export function bonoMueble(character, oficio) {
  const tipos = new Set(mueblesDe(character).map((m) => patron(m.patron).mueble));
  let b = 0;
  for (const [id, t] of Object.entries(M.tipos)) if (t.bono && tipos.has(id) && t.oficios.includes(oficio)) b = Math.max(b, t.bono);
  return b;
}

/** Los muebles colocados que guarda la ficha (normaliza lo que venga del servidor). */
export function normalizarMueblesColocados(v) {
  if (!Array.isArray(v)) return [];
  return v.filter((m) => m && typeof m === 'object' && patronMueble(m.patron))
    .map((m) => ({
      patron: m.patron,
      ...(calidadObra(m.calidad) ? { calidad: m.calidad } : {}),
      ...(typeof m.containerId === 'string' && /^[a-z0-9]{6,24}$/.test(m.containerId) ? { containerId: m.containerId } : {}),
      ...(typeof m.allianceId === 'string' && /^[a-z0-9-]{1,40}$/.test(m.allianceId) ? { allianceId: m.allianceId } : {}),
      // 2.58: colocado en la Casa de un terreno (domain/shop/furniture.js).
      ...(typeof m.casa === 'string' && /^[\p{L}\p{N}_-]{1,60}$/u.test(m.casa) ? { casa: m.casa } : {}),
      ...(typeof m.uid === 'string' && /^[a-z0-9]{4,24}$/.test(m.uid) ? { uid: m.uid } : {}),
    })).slice(0, 70);
}
