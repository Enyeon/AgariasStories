/**
 * Vendedores de materiales (AgSt 2.23): el revés del comprador. Cada oficio
 * tiene un vendedor del día que vende sus materiales directo a la bolsa, más
 * caros que la tabla: × 1,3 a 1,4 según la calidad y la rareza (el precio).
 * Números en data/oficios/compradores.json → vendedor (PROPUESTA).
 */
import data from '../../../data/oficios/compradores.json';
import { compradorDelDia } from './compradores.js';
import { guardar, cabe } from './bolsas.js';
import { bolsaDe, contenidoDe, ICONOS } from './recompensas.js';
import { payCoins, coinsInCp, formatCp } from '../../money.js';

const V = data.vendedor;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Recargo del vendedor para un material (1,3 a 1,4). */
export function recargo(def, recurso, calidad) {
  const po = def.recurso(recurso)?.precio ?? 0;
  const raro = po >= V.muyRaroDesdePo ? 1 : po >= V.raroDesdePo ? 0.5 : 0;
  const cal = V.calidades[calidad] ?? 0;
  return Math.round((V.base + V.extra * Math.min(1, (raro + cal) / 2)) * 100) / 100;
}

/** Precio de una unidad (pc). */
export const precioVenta = (def, recurso, calidad) => Math.max(1, Math.round(def.valorCp(recurso, calidad) * recargo(def, recurso, calidad)));

/** Lo que vende → [{ categoria, nombre, recursos: [{ id, nombre }] }] y las calidades a la venta. */
export function catalogoVendedor(def) {
  const entradas = Object.entries(isObj(def.recursos) ? def.recursos : {})
    .filter(([, r]) => isObj(r) && !V.sinVenta.includes(r.categoria) && !r.soloDm && Number(r.precio) > 0);
  const grupos = new Map();
  for (const [id, r] of entradas) {
    if (!grupos.has(r.categoria)) grupos.set(r.categoria, []);
    grupos.get(r.categoria).push({ id, nombre: r.nombre });
  }
  const calidades = Object.keys(def.calidades ?? {}).filter((c) => c !== 'pobre');
  return { grupos: [...grupos].map(([categoria, recursos]) => ({ categoria, nombre: def.categorias?.[categoria] ?? categoria, recursos })), calidades };
}

/** El vendedor de hoy: otra persona que el comprador (misma tabla de razas). */
export const vendedorDelDia = (oficio, pjId, dia) => compradorDelDia(`${oficio}:vende`, pjId, dia);

/** Compra `n` de un material directo a la bolsa. → { character, totalCp, n, events } o { error } */
export function comprarMaterial(character, { oficio, def, recurso, calidad, n, vendedor = null }) {
  const r = def.recurso(recurso);
  const cant = Math.max(0, Math.trunc(Number(n) || 0));
  if (!r || V.sinVenta.includes(r.categoria) || !(Number(r.precio) > 0)) return { error: 'Eso no se vende.' };
  if (!def.calidades?.[calidad] || calidad === 'pobre') return { error: 'Elige la calidad.' };
  if (!cant) return { error: 'Elige cuánto.' };
  const c = structuredClone(character);
  c.oficios ??= {};
  c.oficios.bolsas ??= {};
  const contenido = contenidoDe(c, oficio);
  const capacidad = bolsaDe(c, def).casillas;
  const entra = Math.min(cant, cabe(contenido, def, capacidad, recurso, calidad));
  if (!entra) return { error: 'No te cabe en la bolsa: haz sitio o consigue una más grande.' };
  const totalCp = precioVenta(def, recurso, calidad) * entra;
  const pago = payCoins(c.equipment.coins, totalCp);
  if (!pago) return { error: `Cuesta ${formatCp(totalCp)} y tienes ${formatCp(coinsInCp(c.equipment.coins))}.` };
  c.equipment.coins = pago;
  c.oficios.bolsas[oficio] = { ...(c.oficios.bolsas[oficio] ?? {}), contenido: guardar(contenido, [{ recurso, calidad, n: entra }], def, capacidad).contenido };
  const nombre = `${entra} × ${def.nombreDe(recurso)} (${def.calidad(calidad).nombre.toLowerCase()})`;
  return {
    character: c, totalCp, n: entra, falto: cant - entra,
    events: [{ kind: 'compra', text: `${ICONOS[oficio] ?? '⚒️'} Compra ${nombre}${vendedor ? ` a ${vendedor.nombre}` : ''} por ${formatCp(totalCp)}.`, visibility: 'privado' }],
  };
}
