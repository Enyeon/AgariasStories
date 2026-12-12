/**
 * Estado del Cocinero guardado en la ficha (character.oficios.estado.cocinero):
 *
 *   recetas     ids de las recetas que descubrió experimentando
 *   recetarios  ids de los recetarios que compró
 *   utensilios  { horno: true, … } los que compró (para siempre)
 *   alquiler    { cocina: día, horno: día, … } lo alquilado y para qué día
 *   comida      la comida del día: { plato, nombre, efecto, desde{dia,hora}, hasta{dia,hora} }
 *   bebida      la bebida del día (2.33), igual que la comida
 *   jarras      jarras de barro compradas en el Mercado (recipientes para bebidas)
 *   agua        odres de agua comprados en el Mercado (ingrediente)
 *   diario      [{ dia, texto }] lo último que cocinó
 *   tiradas     cuántas tiradas hizo (entra en la semilla: nunca se repite una)
 *
 * Normaliza lo que venga de un archivo o de otro dispositivo: nunca confía en él.
 */
import { COCINA as C, receta } from './datos.js';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const int = (v, min, max, fb = min) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
};
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const DIA = 100_000;
export const DIARIO_MAX = 20;
const RECETARIOS = new Set(C.recetarios.map((r) => r.id));
const ALQUILABLES = new Set(['cocina', ...Object.keys(C.utensilios)]);

const momento = (v) => (isObj(v) ? { dia: int(v.dia, 0, DIA, 0), hora: int(v.hora, 0, 48, 0) } : null);

function normComida(v) {
  if (!isObj(v)) return null;
  const desde = momento(v.desde);
  const hasta = momento(v.hasta);
  const plato = str(v.plato, 80);
  if (!plato || !desde || !hasta) return null;
  return { plato, nombre: str(v.nombre, 80) || plato, efecto: str(v.efecto, 300), desde, hasta };
}

export function normalizarCocinero(raw) {
  const e = isObj(raw) ? raw : {};
  const recetas = [...new Set((Array.isArray(e.recetas) ? e.recetas : []).filter((id) => typeof id === 'string' && receta(id)?.fuente === 'descubrir'))];
  const recetarios = [...new Set((Array.isArray(e.recetarios) ? e.recetarios : []).filter((id) => RECETARIOS.has(id)))];
  const utensilios = {};
  if (isObj(e.utensilios)) for (const k of Object.keys(C.utensilios)) if (e.utensilios[k] === true) utensilios[k] = true;
  const alquiler = {};
  if (isObj(e.alquiler)) for (const [k, v] of Object.entries(e.alquiler)) if (ALQUILABLES.has(k)) alquiler[k] = int(v, 0, DIA, 0);
  const diario = (Array.isArray(e.diario) ? e.diario : []).slice(0, DIARIO_MAX).filter(isObj)
    .map((x) => ({ dia: int(x.dia, 0, DIA, 0), texto: str(x.texto, 300) })).filter((x) => x.texto);
  const tiradas = int(e.tiradas, 0, 1e9, 0);
  const comida = normComida(e.comida);
  const bebida = normComida(e.bebida);
  const jarras = int(e.jarras, 0, C.recipientes.jarras.max, 0);
  const agua = int(e.agua, 0, C.aguaTienda.max, 0);
  return {
    recetas, recetarios, utensilios, alquiler, diario,
    ...(comida ? { comida } : {}),
    ...(bebida ? { bebida } : {}),
    ...(jarras ? { jarras } : {}),
    ...(agua ? { agua } : {}),
    ...(tiradas ? { tiradas } : {}),
  };
}

export const cocineroVacio = () => normalizarCocinero({});
