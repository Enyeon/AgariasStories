/**
 * Ciclotecnia (AgSt 2.36): el Maestro que vende guías. Cada guía explica un
 * grupo de círculos: quedan en «📘 Tu Guía» como aprendidos (via 'guia').
 */
import { pay, formatCp } from '../../money.js';
import { CICLO, circuloDe } from './hoja.js';
import { cicloDe } from './estado.js';
import { guiasDe, aprenderDeGuia } from './saberes.js';

/** Comprar una guía. → { character, estado, aprendido, texto, eventos } o { error } */
export function comprarGuia(character, guiaId, { dia = 0 } = {}) {
  const c = structuredClone(character);
  const est = cicloDe(c);
  const g = guiasDe(c, est.saberes).find((x) => x.id === guiaId);
  if (!g) return { error: 'El Maestro no tiene esa guía.' };
  if (g.comprada) return { error: `Ya tienes «${g.nombre}».` };
  if (g.falta) return { error: `«${g.nombre}» habla de círculos que aún no ves: descubre ${g.falta} diseño${g.falta === 1 ? '' : 's'} más.` };
  c.equipment ??= {};
  const p = pay(c.equipment.coins ?? {}, g.precioCp);
  if (!p.ok) return { error: `«${g.nombre}» cuesta ${formatCp(g.precioCp)}.` };
  c.equipment.coins = p.coins;
  const aprendido = aprenderDeGuia(est.saberes, g.id, dia);
  c.oficios ??= {};
  c.oficios.estado ??= {};
  c.oficios.estado.ciclotecnia = est;
  const lista = aprendido.map((id) => `${circuloDe(id)?.k} ${circuloDe(id)?.nombre}`).join(', ');
  const texto = aprendido.length ? `📗 ${CICLO.maestro.nombre} te vende «${g.nombre}». Aprendes: ${lista}.` : `📗 Compras «${g.nombre}»: ya sabías todo lo que explica.`;
  return { character: c, estado: est, aprendido, texto, eventos: [{ kind: 'oficio', text: `${texto} (${formatCp(g.precioCp)})`, visibility: 'privado' }] };
}
