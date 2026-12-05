/**
 * Caducidad de las esencias vitales (AgSt 1.93). Funciones puras.
 *
 * Las esencias vitales se echan a perder a los N días de extraerlas
 * (alquimia.json → biomancia.caducidad, PROPUESTA 7). Las bolsas guardan
 * sólo «recurso|calidad» y cantidad, así que la fecha va aparte, en lotes
 * (estado.alquimia.vitales) que se ajustan a la bolsa:
 *   - si hay en la bolsa más de lo que dicen los lotes (recién extraídas,
 *     compradas o de antes de esta versión), lo de más se fecha hoy;
 *   - si hay menos (se usaron, vendieron o guardaron en otro sitio), se
 *     quitan primero los lotes más viejos.
 * Los lotes vencidos no desaparecen: se vuelven «Frasco de esencia caducada»
 * («caducada-<presa>», misma pureza), que servirá para otros experimentos.
 */
import CFG from '../../../data/oficios/alquimia.json';

export const DIAS_VITAL = CFG.biomancia.caducidad;

const clave = (l) => `${l.recurso}|${l.calidad}`;

/** Ajusta los lotes a lo que hay en la Estantería. → lotes nuevos (los más viejos primero). */
export function ajustarLotes(contenido = {}, lotes = [], dia = 0) {
  const quedan = {};
  for (const [k, n] of Object.entries(contenido)) if (/^vital-/.test(k) && n > 0) quedan[k] = n;
  const out = [];
  // Se recorren de la más nueva a la más vieja: lo que falta en la bolsa son las más viejas (se gastan primero).
  for (const l of [...lotes].sort((a, b) => b.dia - a.dia)) {
    const k = clave(l);
    const n = Math.min(l.n, quedan[k] ?? 0);
    if (!n) continue;
    out.push({ ...l, n });
    quedan[k] -= n;
  }
  // Lo de más (se gastaron los más viejos; lo nuevo, de hoy).
  for (const [k, n] of Object.entries(quedan)) {
    if (n <= 0) continue;
    const [recurso, calidad] = k.split('|');
    out.push({ recurso, calidad, n, dia });
  }
  return out.sort((a, b) => a.dia - b.dia);
}

/** ¿Cuántos días le quedan a un lote? (0 = se echa a perder hoy) */
export const diasRestantes = (lote, dia) => lote.dia + DIAS_VITAL - dia;

/**
 * Aplica la caducidad a la ficha. → { character, vencidos: [{ recurso, calidad, n }], cambio }
 * `cambio` = hay que guardar (lotes nuevos o vencidos). No toca el original.
 */
export function aplicarCaducidad(character, dia) {
  const contenido = character?.oficios?.bolsas?.alquimia?.contenido ?? {};
  const previos = character?.oficios?.estado?.alquimia?.vitales ?? [];
  const lotes = ajustarLotes(contenido, previos, dia);
  const vencidos = lotes.filter((l) => diasRestantes(l, dia) <= 0);
  const vigentes = lotes.filter((l) => diasRestantes(l, dia) > 0);
  const cambio = vencidos.length > 0 || JSON.stringify(vigentes) !== JSON.stringify(previos);
  if (!cambio) return { character, vencidos: [], cambio: false };
  const c = structuredClone(character);
  c.oficios ??= {};
  c.oficios.estado ??= {};
  c.oficios.estado.alquimia = { ...(c.oficios.estado.alquimia ?? {}), vitales: vigentes };
  if (vencidos.length) {
    const cont = c.oficios.bolsas.alquimia.contenido;
    for (const v of vencidos) {
      const k = clave(v);
      cont[k] = (cont[k] ?? 0) - v.n;
      if (cont[k] <= 0) delete cont[k];
      const kc = `${v.recurso.replace(/^vital-/, 'caducada-')}|${v.calidad}`;
      cont[kc] = (cont[kc] ?? 0) + v.n;
    }
  }
  return { character: c, vencidos: vencidos.map(({ recurso, calidad, n }) => ({ recurso, calidad, n })), cambio: true };
}

/** Lo que vence antes para un recurso (para avisar en la Estantería). → días o null */
export function proximoVencimiento(lotes, recurso, calidad, dia) {
  const l = (lotes ?? []).filter((x) => x.recurso === recurso && x.calidad === calidad).sort((a, b) => a.dia - b.dia)[0];
  return l ? diasRestantes(l, dia) : null;
}
