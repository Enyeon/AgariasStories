/**
 * El Mercado del Cocinero: alquilar los fogones de la taberna, comprar o
 * alquilar utensilios y comprar recetarios. Funciones puras sobre el estado:
 * → { estado, gastoCp, texto } o { error }. La pantalla cobra y guarda.
 */
import { COCINA as C } from './datos.js';
import { DIARIO_MAX } from './estado.js';

const sinDinero = (precio, dineroCp) => (dineroCp < precio ? { error: 'No te alcanza el dinero.' } : null);

/** Anota una línea en el diario de la cocina. */
export function anotar(estado, dia, texto) {
  return { ...estado, diario: [{ dia, texto }, ...(estado.diario ?? [])].slice(0, DIARIO_MAX) };
}

export function alquilarCocina(estado, { dia, dineroCp }) {
  if (estado.alquiler?.cocina === dia) return { error: 'Ya tienes los fogones alquilados hoy.' };
  const precio = C.cocinas.alquilada.cpPorDia;
  return sinDinero(precio, dineroCp) ?? {
    estado: { ...estado, alquiler: { ...estado.alquiler, cocina: dia } }, gastoCp: precio,
    texto: `🍻 Alquilas los ${C.cocinas.alquilada.nombre.toLowerCase()} por hoy.`,
  };
}

export function comprarUtensilio(estado, id, { dineroCp }) {
  const u = C.utensilios[id];
  if (!u || !Object.hasOwn(C.utensilios, id)) return { error: 'Ese utensilio no existe.' };
  if (estado.utensilios?.[id]) return { error: `Ya tienes ${u.el}.` };
  return sinDinero(u.precioCp, dineroCp) ?? {
    estado: { ...estado, utensilios: { ...estado.utensilios, [id]: true } }, gastoCp: u.precioCp,
    texto: `${u.icono} Compras ${u.el}: es tuyo para siempre.`,
  };
}

export function alquilarUtensilio(estado, id, { dia, dineroCp }) {
  const u = C.utensilios[id];
  if (!u || !Object.hasOwn(C.utensilios, id)) return { error: 'Ese utensilio no existe.' };
  if (estado.utensilios?.[id]) return { error: `Ya tienes ${u.el}.` };
  if (estado.alquiler?.[id] === dia) return { error: `Ya alquilaste ${u.el} hoy.` };
  return sinDinero(u.alquilerCp, dineroCp) ?? {
    estado: { ...estado, alquiler: { ...estado.alquiler, [id]: dia } }, gastoCp: u.alquilerCp,
    texto: `${u.icono} Alquilas ${u.el} por hoy.`,
  };
}

export function comprarRecetario(estado, id, { dineroCp, rangoIndice = 0 }) {
  const r = C.recetarios.find((x) => x.id === id);
  if (!r) return { error: 'Ese recetario no existe.' };
  if (estado.recetarios?.includes(id)) return { error: 'Ya tienes ese recetario.' };
  if (rangoIndice < r.maestria) return { error: 'Te falta maestría para entender ese recetario.' };
  return sinDinero(r.precioCp, dineroCp) ?? {
    estado: { ...estado, recetarios: [...(estado.recetarios ?? []), id] }, gastoCp: r.precioCp,
    texto: `${r.icono} Compras «${r.nombre}»: ${r.recetas.length} recetas nuevas.`,
  };
}

/** Jarras de barro (recipientes) o agua del Mercado, por lotes. */
export function comprarLote(estado, que, { dineroCp }) {
  const cfg = que === 'jarras' ? C.recipientes.jarras : que === 'agua' ? C.aguaTienda : null;
  if (!cfg) return { error: 'Eso no se vende aquí.' };
  if ((estado[que] ?? 0) + cfg.n > cfg.max) return { error: `No puedes guardar más de ${cfg.max}.` };
  return sinDinero(cfg.precioCp, dineroCp) ?? {
    estado: { ...estado, [que]: (estado[que] ?? 0) + cfg.n }, gastoCp: cfg.precioCp,
    texto: `🛒 Compras ${cfg.n} ${cfg.nombre.toLowerCase()}.`,
  };
}
