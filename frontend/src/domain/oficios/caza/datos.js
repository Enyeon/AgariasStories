/**
 * Tablas de Caza (data/oficios/caza.json) y presas del piso de Lord 100.
 *
 * Ids de recursos: los de la tabla («carne», «piel»…), los animales vivos
 * («vivo-<presa>») y el trofeo del dominante de un piso («trofeo-p<piso>»).
 * Las presas del Atlas («p<piso>-<nombre>») salen de las criaturas del piso:
 * fauna común → menor, presa principal → mayor, depredadores → depredador y
 * el dominante → jefe. Las «criaturas especiales» (gente, guardianes) no se cazan.
 */
import C from '../../../data/oficios/caza.json';
import { pisoDe, slugAtlas } from '../../lord100/atlas.js';
// Biomancia (1.87): sangre y partes de cada presa. Referencia circular segura (sólo funciones).
import { recursoBio } from '../alquimia/biomancia.js';

export const CAZA = C;
export const ZONAS = C.zonas;
export const zonaCaza = (id) => C.zonas.find((z) => z.id === id) ?? null;
const ROMANO = ['I', 'II', 'III', 'IV', 'V', 'VI'];

/** Nivel (1–6) de un piso de Lord 100 para la caza. PROPUESTA: un nivel cada ~17 pisos. */
export const nivelDePiso = (piso) => Math.max(1, Math.min(6, Math.ceil(Number(piso) / 16.5)));

function tipoAtlas(c) {
  if (c.dominante) return 'jefe';
  const f = c.funcion.toLowerCase();
  if (/criatura especial|habitantes|guardi[áa]n|aliad/.test(f)) return null;
  if (/depredador|plaga|carro[ñn]er|caza/.test(f)) return 'depredador';
  if (/presa principal|presa mayor|ganado|transporte|domestica/.test(f)) return 'mayor';
  if (/fauna|presa|com[úu]n/.test(f)) return 'menor';
  return null;
}
const PARTES = { menor: [['carne', 1], ['piel-menor', 1]], mayor: [['carne', 3], ['piel', 1]], depredador: [['piel', 1], ['colmillos', 1]] };
const DANO = ['1d6', '2d6', '2d8', '3d8', '3d10', '4d10'];

/** Presas de un piso de Lord 100 (las que se pueden cazar). */
export function presasDePiso(piso) {
  const p = pisoDe(piso);
  if (!p) return [];
  const n = nivelDePiso(piso);
  return p.criaturas.map((c) => {
    const tipo = tipoAtlas(c);
    if (!tipo) return null;
    const id = `p${p.piso}-${slugAtlas(c.nombre)}`;
    return {
      id, nombre: c.nombre, tipo, funcion: c.funcion, icono: tipo === 'jefe' ? '👑' : tipo === 'depredador' ? '🐾' : '🦌', piso: p.piso,
      partes: tipo === 'jefe' ? [[`trofeo-p${p.piso}`, 1], ['cuero-raro', 1]] : PARTES[tipo],
      ...(tipo === 'jefe' || tipo === 'depredador' ? { dano: tipo === 'jefe' ? DANO[Math.min(5, n)] : DANO[n - 1] } : {}),
      ...(tipo !== 'jefe' ? { vivo: { menor: 1, mayor: 5, depredador: 15 }[tipo] * n } : {}),
      cdExtra: tipo === 'jefe' ? 4 : 0,
      zona: ROMANO[n - 1],
    };
  }).filter(Boolean);
}

/** Presa por id (de la tabla o del Atlas). */
export function presa(id) {
  for (const z of C.zonas) { const p = z.presas.find((x) => x.id === id); if (p) return { ...p, zona: z.id, cdExtra: 0 }; }
  const m = /^p(\d{1,2})-/.exec(String(id ?? ''));
  return m ? presasDePiso(Number(m[1])).find((x) => x.id === id) ?? null : null;
}

function recurso(id) {
  if (Object.hasOwn(C.recursos, id ?? '')) return C.recursos[id];
  const v = /^vivo-(.+)$/.exec(String(id ?? ''));
  if (v) {
    const p = presa(v[1]);
    return p?.vivo ? { nombre: `${p.nombre} (vivo)`, precio: p.vivo, categoria: 'vivo', color: '#7fa83a', brillo: '#c0e080' } : null;
  }
  const t = /^trofeo-p(\d{1,2})$/.exec(String(id ?? ''));
  if (t) {
    const piso = pisoDe(Number(t[1]));
    const dom = piso?.criaturas.find((c) => c.dominante);
    return dom ? { nombre: `Trofeo: ${dom.nombre}`, precio: 60 * nivelDePiso(piso.piso), categoria: 'unico', color: '#e8c060', brillo: '#fff0b0' } : null;
  }
  return recursoBio(id);
}

const calidad = (id) => C.calidades[id] ?? C.calidades.comun;
const valorPo = (r, cal = 'comun') => (recurso(r)?.precio ?? 0) * calidad(cal).mult;

export const DEF = Object.freeze({
  id: 'caza',
  cfg: C,
  unidad: C.unidad,
  pesoLb: C.unidad.pesoLb,
  stackOf: (r) => C.apilado[recurso(r)?.categoria] ?? 5,
  valorDe: valorPo,
  valorCp: (r, cal = 'comun') => Math.round(valorPo(r, cal) * 100),
  nombreDe: (r) => recurso(r)?.nombre ?? r,
  categoriaDe: (r) => recurso(r)?.categoria ?? 'carne',
  calidad,
  recurso,
  recursos: C.recursos,
  apilado: C.apilado,
  categorias: Object.fromEntries(Object.entries(C.categorias).map(([k, v]) => [k, v.nombre.toLowerCase()])),
  calidades: C.calidades,
  bolsas: C.bolsas,
});
