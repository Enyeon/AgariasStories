/**
 * Estado del Ganadero guardado en la ficha (character.oficios.estado.ganadero):
 *
 *   region   'valle' | 'montes' | 'marca' | 'costa'  (dónde está la granja en Agarias)
 *   corral   { dia, forraje, animales[], log[], sig }
 *     dia       último día procesado (los animales viven con los días del mercado)
 *     forraje   raciones guardadas
 *     sig       número para el id del próximo animal
 *     animales  [{ id, especie, nombre, sexo ('h'|'m'), desde, gordura, descuido, enfermo,
 *                  comido, cuidado, trato, suelto, prod{recurso:n}, pendiente{recurso:n},
 *                  nace? (día en que nació: es cría hasta crecer), prenada? (día del parto),
 *                  origen? ('caza' | 'robo'), raza? (true: de raza), asustada? (días que
 *                  le faltan para calmarse: si una noche no come o no está atendida, muere) }]
 *   tiradas  cuántas tiradas hizo (entra en la semilla: nunca se repite una)
 *   remordimiento  true tras robar una cría sin Inspiración que perder:
 *                  desventaja en la próxima vez que cuide (2.28)
 *
 * Normaliza lo que venga de un archivo o de otro dispositivo: nunca confía en él.
 */
import { GANADERO as G, especie } from './datos.js';
import { normAtributos } from './atributos.js';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const int = (v, min, max, fb = min) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
};
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const DIA = 100_000;
const CALIDADES = ['pobre', 'comun', 'fina', 'excepcional'];
export const ANIMALES_MAX = 40;
export const LOG_MAX = 30;

/** { leche: 2, … } sólo con productos que da esa especie. */
function contador(v, esp, max) {
  const ok = new Set(esp.productos.map((p) => p.recurso));
  const out = {};
  if (!isObj(v)) return out;
  for (const [k, n] of Object.entries(v)) {
    const q = int(n, 0, max, 0);
    if (ok.has(k) && q > 0) out[k] = q;
  }
  return out;
}

function normAnimal(a, i) {
  if (!isObj(a)) return null;
  const esp = especie(a.especie);
  if (!esp) return null;
  const id = /^a\d{1,6}$/.test(a.id) ? a.id : `a${i + 1}`;
  // Los animales de la 2.26 no tenían sexo: se reparte fijo por su número (no cambia al recargar).
  const sexo = a.sexo === 'h' || a.sexo === 'm' ? a.sexo : Number(id.slice(1)) % 2 ? 'h' : 'm';
  return {
    id,
    especie: esp.id,
    nombre: str(a.nombre, 40) || esp.nombre,
    sexo,
    desde: int(a.desde, 0, DIA, 0),
    gordura: int(a.gordura, 0, G.gordura.max, 1),
    descuido: int(a.descuido, 0, 30, 0),
    enfermo: a.enfermo === true,
    comido: a.comido == null ? null : int(a.comido, 0, DIA, 0),
    cuidado: a.cuidado == null ? null : int(a.cuidado, 0, DIA, 0),
    trato: CALIDADES.includes(a.trato) ? a.trato : 'comun',
    suelto: a.suelto === true,
    prod: contador(a.prod, esp, 365),
    pendiente: contador(a.pendiente, esp, 99),
    ...(a.nace != null ? { nace: int(a.nace, 0, DIA, 0) } : {}),
    ...(a.prenada != null && esp.cria && sexo === 'h' ? { prenada: int(a.prenada, 0, DIA, 0) } : {}),
    ...(a.espera === true ? { espera: true } : {}),
    ...(a.origen === 'caza' || a.origen === 'robo' ? { origen: a.origen } : {}),
    ...(a.raza === true ? { raza: true } : {}),
    ...(a.asustada != null && a.nace != null ? { asustada: int(a.asustada, 0, 30, 0) } : {}),
    ...normAtributos(a),
    ...(['pobre', 'comun', 'fina', 'excepcional'].includes(a.cal) && especie(a.especie)?.calidades ? { cal: a.cal } : {}),
  };
}

export function normCorral(c) {
  if (!isObj(c)) return null;
  const animales = (Array.isArray(c.animales) ? c.animales : []).slice(0, ANIMALES_MAX).map(normAnimal).filter(Boolean);
  const vistos = new Set();
  animales.forEach((a, i) => { if (vistos.has(a.id)) a.id = `a${i + 1}`; vistos.add(a.id); });
  const maxId = animales.reduce((m, a) => Math.max(m, Number(a.id.slice(1))), 0);
  return {
    dia: c.dia == null ? null : int(c.dia, 0, DIA, 0),
    forraje: int(c.forraje, 0, G.forraje.max, 0),
    sig: Math.max(int(c.sig, 1, 1e6, 1), maxId + 1),
    animales,
    log: (Array.isArray(c.log) ? c.log : []).slice(0, LOG_MAX).filter(isObj).map((x) => ({
      dia: int(x.dia, 0, DIA, 0), texto: str(x.texto, 300),
      ...(x.bueno === true ? { bueno: true } : {}), ...(x.malo === true ? { malo: true } : {}),
    })).filter((x) => x.texto),
  };
}

export function normalizarGanadero(raw) {
  const e = isObj(raw) ? raw : {};
  const tiradas = int(e.tiradas, 0, 1e9, 0);
  return {
    region: G.regiones.some((r) => r.id === e.region) ? e.region : 'valle',
    corral: normCorral(e.corral),
    ...(tiradas ? { tiradas } : {}),
    ...(e.remordimiento === true ? { remordimiento: true } : {}),
  };
}

export const ganaderoVacio = () => ({ region: 'valle', corral: null });
