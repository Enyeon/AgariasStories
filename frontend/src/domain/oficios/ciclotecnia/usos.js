/**
 * Ciclotecnia (AgSt 2.13): usar lo trazado.
 *
 * Un círculo que funciona queda en su soporte como un objeto del inventario:
 *   · Hoja de papel   1 uso; necesita un energizador.          PROPUESTA
 *   · Pergamino       3 usos; necesita un energizador.          PROPUESTA
 *   · Tatuaje         3 usos por día (el DM puede cambiarlo); usa la energía del
 *                     cuerpo: cada uso, 1 nivel de cansancio.  PROPUESTA
 *   · Lugar fijo      permanente; necesita un energizador cada vez.
 * Energizador: cualquier fuente de energía de siempre (espacio de conjuro,
 * Energía del Taller, Canalizar) o un Cristal energizador con cargas, que se
 * recarga con esas mismas fuentes.
 * Un tatuaje o un lugar fijo no se dan ni se venden.
 */
import { CICLO } from './hoja.js';
import { pagarEnergia } from './energia.js';
import { efectoDeCirculo } from './descripcion.js';
import { esEnergizador, maxCargas, cargasDe } from './energizador.js';

export { esEnergizador, energizadoresDe, normalizarEnergizador, cargasDe, maxCargas } from './energizador.js';
import { createItem } from '../../schema.js';

const U = CICLO.usos;
export const soporteDe = (id) => CICLO.soportes.find((s) => s.id === id) ?? null;

/** El objeto que deja un círculo que funciona. */
export function crearObjeto({ firma, nombre, efecto, sop, lugar = '', unidades = 1, dia = 0 }) {
  const circulo = { firma, nombre, efecto: efecto ?? '', soporte: sop.id, unidades };
  if (sop.usos) circulo.usos = sop.usos;
  if (sop.porDia) { circulo.porDia = sop.porDia; circulo.usos = sop.porDia; circulo.dia = dia; }
  if (sop.permanente) circulo.lugar = lugar.trim().slice(0, 80);
  const donde = sop.id === 'lugar' ? `en ${circulo.lugar}` : sop.nombre.toLowerCase();
  return createItem({
    // 2.22: en papel o pergamino lleva el ícono de papel.
    name: `${nombre} (${donde})`, quantity: 1, icon: sop.id === 'tatuaje' ? '🖋️' : sop.id === 'lugar' ? '⭕' : '📜',
    circulo,
    notes: efecto || 'Efecto desconocido: pregúntale al DM.',
  });
}

/** Un tatuaje o un lugar fijo no se pueden dar ni vender. */
export const intransferible = (it) => ['tatuaje', 'lugar'].includes(it?.circulo?.soporte);

/** Usos de un círculo trazado. → { quedan, max, texto, energizador (necesita), permanente } */
export function usosDe(circ, dia = 0) {
  const sop = soporteDe(circ?.soporte) ?? soporteDe('papel');
  if (sop.permanente) return { quedan: Infinity, max: Infinity, texto: 'permanente', energizador: true, permanente: true, sop };
  if (sop.porDia) {
    const max = circ.porDia ?? sop.porDia;
    const quedan = circ.dia === dia ? Math.max(0, circ.usos ?? max) : max;
    return { quedan, max, texto: `${quedan}/${max} hoy`, energizador: false, permanente: false, sop };
  }
  const max = sop.usos ?? 1;
  const quedan = Math.max(0, Math.min(max, circ.usos ?? max));
  return { quedan, max, texto: `${quedan}/${max} usos`, energizador: true, permanente: false, sop };
}

/**
 * Usa el círculo del objeto `index`. → { character, texto, eventos } o { error }
 * `energia`: id de la fuente (como en Probar); no hace falta para un tatuaje.
 */
export function usar(character, sheet, index, { energia, dia = 0 } = {}) {
  const it = character?.equipment?.items?.[index];
  if (!it?.circulo) return { error: 'Ese objeto no tiene un círculo trazado.' };
  const circ = it.circulo;
  const u = usosDe(circ, dia);
  if (u.quedan <= 0) return { error: u.sop.porDia ? 'Ya usaste todos los usos de hoy: mañana se recuperan.' : 'Ya no le quedan usos.' };
  let c;
  let gasto;
  if (u.sop.cuerpo) {
    const cans = Math.max(0, Number(character.combat?.exhaustion) || 0);
    if (cans + 1 >= U.cansancioMax) return { error: `Tienes ${cans} niveles de cansancio: un uso más te mataría. Descansa primero.` };
    c = structuredClone(character);
    c.combat.exhaustion = cans + 1;
    gasto = `tu propia energía (cansancio ${cans + 1})`;
  } else {
    const pago = pagarEnergia(character, sheet, energia, circ.unidades ?? 1);
    if (pago.error) return pago;
    c = pago.character;
    gasto = pago.texto;
  }
  const obj = c.equipment.items[index];
  const quedan = u.permanente ? Infinity : u.quedan - 1;
  if (u.sop.porDia) { obj.circulo.usos = quedan; obj.circulo.dia = dia; }
  else if (!u.permanente) {
    if (quedan <= 0) c.equipment.items.splice(index, 1);
    else obj.circulo.usos = quedan;
  }
  const resto = u.permanente ? '' : u.sop.porDia ? ` Le quedan ${quedan} por hoy.` : quedan > 0 ? ` Le quedan ${quedan} usos.` : ` Se gastó: el ${u.sop.nombre.toLowerCase()} ya no sirve.`;
  const efecto = efectoDeCirculo(circ);
  const texto = `Usas «${circ.nombre}»${efecto ? `: ${efecto}` : '. Efecto desconocido: el DM dirá qué pasa.'}${resto}`;
  return { character: c, texto, gasto, eventos: [{ kind: 'oficio', text: `⭕ Usa «${circ.nombre}» (${u.sop.nombre.toLowerCase()}, con ${gasto}).${efecto ? '' : ' Efecto desconocido: el DM decide.'}`, visibility: 'privado' }] };
}

// ── Cristal energizador ─────────────────────────────────────────────────

/** Recarga un cristal con otra fuente. → { character, texto } o { error } */
export function recargar(character, sheet, index, { energia } = {}) {
  const it = character?.equipment?.items?.[index];
  if (!esEnergizador(it)) return { error: 'Eso no es un energizador.' };
  const falta = maxCargas(it) - cargasDe(it);
  if (falta <= 0) return { error: 'Ya está lleno.' };
  if (String(energia ?? '').startsWith('energizador:')) return { error: 'Un cristal no se recarga con otro: usa un espacio de conjuro, la Energía del Taller o Canalizar.' };
  const pago = pagarEnergia(character, sheet, energia, falta);
  if (pago.error) return pago;
  const c = pago.character;
  c.equipment.items[index].energizador = { cargas: maxCargas(it) };
  return { character: c, texto: `Recargas ${it.name} (+${falta}) con ${pago.texto}.` };
}
