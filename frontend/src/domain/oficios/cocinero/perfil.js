/**
 * El PJ como cocinero: todo sale de su ficha real.
 *
 *   B          Sabiduría + BC (si es competente: oficio de origen o
 *              «Utensilios de cocinero») + la maestría + los cuchillos.
 *   cocinas    las que puede usar hoy: la fogata siempre, los fogones de la
 *              taberna si los alquiló hoy y su cocina si tiene una Posada.
 *   utensilios los comprados, los alquilados hoy y los de la Tienda que lleva
 *              (sartén, olla, cuchillos).
 *   recetas    el recetario inicial hasta su rango, las descubiertas y las de
 *              los recetarios comprados.
 */
import { COCINA as C } from './datos.js';
import { basePerfil } from '../core/perfil.js';
import { coinsInCp } from '../../money.js';

const RE_COMPETENCIA = /utensilios de cociner|cook'?s utensils/i;

/** Recetas que conoce. → [receta] */
export function recetasConocidas(estado, rangoIndice = 0) {
  const descubiertas = new Set(estado?.recetas ?? []);
  const compradas = new Set(C.recetarios.filter((r) => (estado?.recetarios ?? []).includes(r.id)).flatMap((r) => r.recetas));
  return C.recetas.filter((r) => (r.fuente === 'inicial' && (r.maestria ?? 0) <= rangoIndice) || descubiertas.has(r.id) || compradas.has(r.id));
}

/** Utensilios que tiene hoy (comprados, alquilados hoy o de la Tienda). → Set */
export function utensiliosHoy(estado, dia, items = []) {
  const out = new Set(Object.keys(estado?.utensilios ?? {}).filter((k) => estado.utensilios[k]));
  for (const [k, d] of Object.entries(estado?.alquiler ?? {})) if (k !== 'cocina' && d === dia) out.add(k);
  for (const [k, ref] of Object.entries(C.utensiliosTienda)) {
    if (k.startsWith('$')) continue;
    if (items.some((it) => it?.ref === ref && (Number(it.quantity) || 0) > 0)) out.add(k);
  }
  return out;
}

/** Cocinas que puede usar hoy. → ['fogata', 'alquilada'?, 'propia'?] */
export function cocinasHoy(estado, dia, { posada = false } = {}) {
  return ['fogata', ...(estado?.alquiler?.cocina === dia ? ['alquilada'] : []), ...(posada ? ['propia'] : [])];
}

export function perfilCocinero(character, sheet, estado, { dia = 0, posada = false } = {}) {
  const base = basePerfil(character, sheet, 'cocinero');
  const { maestria, rango } = base;
  const prof = sheet.proficiencies?.herramientas ?? sheet.proficiencies?.tools ?? [];
  const lista = Array.isArray(prof) ? prof : [];
  const competente = base.competente || lista.some((t) => RE_COMPETENCIA.test(typeof t === 'string' ? t : t?.name ?? ''));
  const sab = sheet.scores?.sabiduria?.modifier ?? 0;
  const utensilios = utensiliosHoy(estado, dia, character?.equipment?.items ?? []);
  const cuchillos = utensilios.has('cuchillos') ? C.utensilios.cuchillos.bono : 0;
  const competencia = competente ? sheet.proficiency ?? 0 : 0;
  const hpMax = sheet.hp?.max ?? 0;
  return {
    ...base,
    nombre: String(character?.identity?.name ?? '').trim() || 'Tu PJ',
    B: sab + competencia + rango.bono + cuchillos + base.bonoMueble,
    desglose: { sabiduria: sab, competencia, maestria: rango.bono, cuchillos },
    competente,
    especialidades: maestria.especialidades,
    esp: new Set(maestria.especialidades),
    utensilios,
    cocinas: cocinasHoy(estado, dia, { posada }),
    recetas: recetasConocidas(estado, rango.indice),
    hp: { actual: Math.max(0, character?.combat?.currentHp ?? hpMax), max: hpMax },
    salvacion: { constitucion: (sheet.saves ?? []).find((x) => x.ability === 'constitucion')?.bonus ?? 0 },
    dineroCp: coinsInCp(character?.equipment?.coins ?? {}),
  };
}
