/**
 * Ciclotecnia (AgSt 2.22): lo que pasa al abrir el oficio.
 *   · El Grimorio I, si no tiene ninguno (grimorio.js).
 *   · El Grimorio de lo cotidiano, de regalo, una sola vez: trae escritos los
 *     diseños cotidianos (si lo vende o lo pierde, no vuelve).
 *   · Cada diseño descubierto (los secretos que aprendió en su Guía) se
 *     escribe como página de Éxitos en un grimorio con lugar, una sola vez
 *     (si arranca la página, no vuelve). Si no hay lugar, espera a que lo haya.
 */
import { CICLO, normalizarHoja } from './hoja.js';
import { asegurarGrimorios, grimoriosDe, grimorioN, libres, esGrimorio, anotar, nombreGrimorio } from './grimorio.js';
import { cicloDe } from './estado.js';
import { createItem } from '../../schema.js';

/** La página de un diseño canon. */
export function paginaDiseno(t, dia = 0) {
  const efecto = t.efecto ?? (t.incompleto ? 'Se sostiene, pero nadie sabe si funciona.' : 'Su efecto aún es un misterio.');
  return {
    tipo: 'exito',
    nombre: t.nombre,
    nota: `${t.tipo === 'cotidiano' ? 'Diseño cotidiano' : 'Diseño descubierto'}${t.forma ? ` · forma ${t.forma} de ${t.formas}` : ''}${t.complejidad ? ` · ${t.complejidad}` : ''}.${t.lore ? ` ${t.lore}` : ''}`.slice(0, 400),
    dia,
    hoja: normalizarHoja(t.hoja),
    res: { tipo: 'exito', regla: '', culpable: null, texto: `Funciona: ${t.nombre}. ${efecto}`.slice(0, 300) },
    gasto: '',
  };
}

/** Modifica `c`. → { cambio, eventos: [texto] } */
export function asegurarCiclo(c, { dia = 0 } = {}) {
  const eventos = [];
  let cambio = asegurarGrimorios(c);
  if (cambio && grimoriosDe(c).length === 1) eventos.push('📖 Abre su primer grimorio de Ciclotecnia.');
  c.oficios ??= {};
  c.oficios.estado ??= {};
  const est = cicloDe(c);

  if (!est.regaloCotidiano) {
    const n = Math.max(0, ...c.equipment.items.filter(esGrimorio).map((it) => it.grimorio?.n ?? 0)) + 1;
    const paginas = CICLO.canon.filter((t) => t.tipo === 'cotidiano').map((t, i) => ({ ...paginaDiseno(t, dia), id: `cot${i + 1}` }));
    c.equipment.items.push(createItem({ name: nombreGrimorio(n, true), quantity: 1, ref: CICLO.grimorio.ref, grimorio: { n, paginas, cotidiano: true } }));
    est.regaloCotidiano = true;
    eventos.push('🎁 Recibe el Grimorio de lo cotidiano, con los diseños que conoce todo el mundo.');
    cambio = true;
  }

  const pendientes = est.saberes.disenos.filter((id) => !est.escritos.includes(id)).map((id) => CICLO.canon.find((t) => t.id === id)).filter((t) => t && t.tipo !== 'cotidiano');
  for (const t of pendientes) {
    const gs = grimoriosDe(c);
    const activo = grimorioN(c, est.activo);
    const g = [activo?.cotidiano ? null : activo, ...gs.filter((x) => !x.cotidiano), ...gs].find((x) => x && libres(x) > 0);
    if (!g) break;
    if (anotar(c, g.n, paginaDiseno(t, dia)).error) break;
    est.escritos.push(t.id);
    eventos.push(`📖 Escribe el diseño «${t.nombre}» en su ${g.nombre}.`);
    cambio = true;
  }
  if (cambio) c.oficios.estado.ciclotecnia = est;
  return { cambio, eventos };
}
