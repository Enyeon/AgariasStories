/**
 * Ciclotecnia (AgSt 2.07): Probar una hoja.
 *
 * 1. Se paga todo: horas, tinta arcana, el soporte y la energía.
 * 2. Tirada de Trazar (CD 8 + mitad de los círculos + anidamiento). Si falla,
 *    «trazo defectuoso»: no se sabe si el diseño era bueno. Si falla por 5 o
 *    más y a la hoja le falta un Salvar o un Respaldar donde hacía falta,
 *    ese círculo sufre un fallo energético.
 * 3. Si trazó bien, mandan las reglas ocultas (evaluar.js).
 * 4. Si falló, tirada de Entender (CD 10 + anidamiento): con éxito se ve el
 *    tipo de fallo y el círculo culpable; si no, sólo «no funciona».
 * Catastrófico: el soporte se pierde, la energía también y el PJ recibe
 * 1d6 por cada 5 círculos (o fracción). PROPUESTA
 */
import { CICLO, normalizarHoja, contarCirculos, profundidad, circuloDe, enRuta } from './hoja.js';
import { evaluar } from './evaluar.js';
import { unidadesDe, pagarEnergia } from './energia.js';
import { cicloDe } from './estado.js';
import { createItem } from '../../schema.js';
import { dados } from '../core/dados.js';

const K = CICLO.costos;

/** Índice del primer objeto que encaja (por referencia o por nombre) con cantidad. */
export function objetoDe(character, { ref, patron }) {
  const re = new RegExp(patron, 'i');
  return (character?.equipment?.items ?? []).findIndex((it) => (Number(it.quantity) || 0) > 0 && !it.circulo && (it.ref === ref || re.test(it.name ?? '')));
}
export const cantidadDe = (character, def) => (character?.equipment?.items ?? [])
  .filter((it) => (Number(it.quantity) || 0) > 0 && !it.circulo && (it.ref === def.ref || new RegExp(def.patron, 'i').test(it.name ?? '')))
  .reduce((s, it) => s + (Number(it.quantity) || 0), 0);

/** Quita `n` unidades de lo que encaje con `def`. Modifica `c`. */
function consumir(c, def, n) {
  let falta = n;
  const items = c.equipment.items;
  for (let i = items.length - 1; i >= 0 && falta > 0; i -= 1) {
    const it = items[i];
    if ((Number(it.quantity) || 0) <= 0 || it.circulo || !(it.ref === def.ref || new RegExp(def.patron, 'i').test(it.name ?? ''))) continue;
    const q = Number(it.quantity) || 0;
    const usa = Math.min(q, falta);
    falta -= usa;
    if (q - usa > 0) it.quantity = q - usa;
    else items.splice(i, 1);
  }
  return falta === 0;
}

/** Lo que cuesta probar una hoja. */
export function costosDe(hoja) {
  const n = contarCirculos(hoja);
  return {
    circulos: n,
    horas: Math.max(1, Math.ceil(n / K.circulosPorHora)),
    tinta: Math.max(1, Math.ceil(n / K.circulosPorTinta)),
    unidades: unidadesDe(hoja),
    cdTrazar: CICLO.cd.trazar + Math.floor(n / 2) + profundidad(hoja),
    cdEntender: CICLO.cd.entender + profundidad(hoja),
  };
}

export const soporteDe = (id) => CICLO.soportes.find((s) => s.id === id) ?? null;

/** Nombre de la posición de una ruta para el jugador: «速 (dentro, posición 2)». */
export function lugarTexto(hoja, ruta) {
  if (!ruta) return '';
  if (ruta[0] === 'enlace') {
    const e = hoja.enlaces?.[ruta[1]];
    return e ? `la carretera ${circuloDe(e.tipo)?.k ?? ''} (${e.tipo})` : 'una carretera';
  }
  const n = enRuta(hoja, ruta);
  const k = circuloDe(n?.c)?.k ?? '?';
  const NOMBRE = { centro: 'centro', linea: 'línea', dentro: 'dentro' };
  const partes = [];
  for (let i = 0; i < ruta.length; i += 1) {
    const p = ruta[i];
    if (p === 'centro') partes.push('centro');
    else if (NOMBRE[p]) { partes.push(`${NOMBRE[p]}, posición ${ruta[i + 1] + 1}`); i += 1; }
  }
  return `${k} (${partes.join(' › ')})`;
}

/**
 * Probar. → { character, res, estado, xp, dano, horas, eventos } o { error }
 * `character` sale con todo pagado; falta pasarlo por aplicarRecompensa (horas, xp, PG, historial).
 */
export function probar(character, sheet, { hoja: hojaRaw, soporte, energia, perfil, seed }) {
  const hoja = normalizarHoja(hojaRaw);
  if (!hoja.base) return { error: 'Primero coloca un Tema base.' };
  const cost = costosDe(hoja);
  if (!cost.circulos) return { error: 'La hoja sólo tiene el Tema base: añade algún círculo.' };
  const sop = soporteDe(soporte);
  if (!sop) return { error: 'Elige el soporte.' };
  if (objetoDe(character, sop) < 0) return { error: `No tienes ${sop.nombre.toLowerCase()} en el inventario (se compra en la Tienda).` };
  if (cantidadDe(character, K.tinta) < cost.tinta) return { error: `Necesitas ${cost.tinta} de ${K.tinta.nombre.toLowerCase()} (se compra en la Tienda).` };

  const pago = pagarEnergia(character, sheet, energia, cost.unidades);
  if (pago.error) return pago;
  const c = pago.character;
  consumir(c, K.tinta, cost.tinta);
  consumir(c, sop, 1);

  const ev = evaluar(hoja);
  const r = dados(seed, 'ciclotecnia', ev.firma);
  const trazo = r.prueba(perfil.bono, cost.cdTrazar);
  let estado = ev.estado;
  let tipo = ev.tipo;
  let culpable = ev.culpable;
  let regla = ev.regla;
  if (ev.especial === 'bomba' && trazo.natural === 1) {
    estado = 'fallo'; tipo = 'catastrofico'; regla = 'R7';
  } else if (!trazo.exito) {
    const riesgo = -trazo.margen >= CICLO.cd.riesgoMargen ? (ev.riesgos?.salvar?.[0] ?? ev.riesgos?.respaldar?.[0] ?? null) : null;
    estado = 'fallo';
    tipo = riesgo ? 'energetico' : 'trazo';
    culpable = riesgo;
    regla = riesgo ? (ev.riesgos.salvar?.[0] ? 'R12-salvar' : 'R12-respaldar') : null;
  }

  // ¿Entiende el fallo? (el trazo defectuoso y lo desconocido no se entienden)
  let entender = null;
  if (estado === 'fallo' && tipo !== 'trazo') entender = r.prueba(perfil.bono, cost.cdEntender);
  const sabe = Boolean(entender?.exito);

  const exito = estado === 'estable';
  let dano = 0;
  if (tipo === 'catastrofico') {
    const veces = Math.max(1, Math.ceil(cost.circulos / CICLO.catastrofico.porCirculos));
    for (let i = 0; i < veces; i += 1) dano += r.d(CICLO.catastrofico.dado);
  }

  const F = CICLO.fallos;
  let texto;
  if (exito) {
    texto = ev.canon ? `Funciona: ${ev.canon.nombre}.${ev.canon.efecto ? ` ${ev.canon.efecto}` : ' Su efecto aún es un misterio: el DM dirá qué hace.'}` : 'Funciona: la estructura es estable. Nadie sabe todavía qué hace: el DM dirá su efecto.';
  } else if (estado === 'desconocido') {
    texto = F.desconocido.texto;
  } else if (estado === 'indeterminado') {
    // 2.10: nunca se afirma que funcione si depende de algo desconocido.
    texto = `${ev.canon ? `${ev.canon.nombre}. ` : ''}${F.indeterminado.texto}`;
  } else if (tipo === 'trazo') {
    texto = F.trazo.texto;
  } else if (tipo === 'catastrofico') {
    texto = `${F.catastrofico.texto} ${sabe && culpable ? `Culpable: ${lugarTexto(hoja, culpable)}.` : ''}`.trim();
  } else if (sabe) {
    texto = `${F[tipo]?.nombre ?? 'Fallo'}${culpable ? `. Culpable: ${lugarTexto(hoja, culpable)}` : ''}.`;
  } else {
    texto = 'No funciona.';
  }

  // Lo que el PJ llega a saber (eso es lo que se anota en el grimorio).
  const res = {
    tipo: exito ? 'exito' : estado === 'desconocido' || estado === 'indeterminado' ? estado : tipo === 'trazo' ? 'trazo' : tipo === 'catastrofico' ? 'catastrofico' : sabe ? tipo : 'oculto',
    regla: '',
    culpable: (sabe || exito) ? culpable : null,
    texto,
  };

  // Un éxito deja el círculo en su soporte (el diseño no viaja con él).
  if (exito) {
    const nombre = ev.canon?.nombre ?? 'Círculo estable';
    c.equipment.items.push(createItem({
      name: `${nombre} (${sop.nombre.toLowerCase()})`, quantity: 1, icon: '⭕',
      circulo: { firma: ev.firma, nombre, efecto: ev.canon?.efecto ?? '' },
      notes: ev.canon?.efecto ?? 'Efecto desconocido: pregúntale al DM.',
    }));
  }

  const gasto = `${cost.horas} h · ${cost.tinta} ${K.tinta.nombre.toLowerCase()} · ${sop.nombre.toLowerCase()} · ${pago.texto}`;
  const est = cicloDe(c);
  est.intentos += 1;
  est.ultimo = { id: `i${est.intentos}`, hoja, res, gasto, dia: 0, exito, anotado: false };
  const xp = exito ? CICLO.xp.exito : CICLO.xp.intento;

  const eventos = [];
  if (estado === 'desconocido') eventos.push({ kind: 'oficio', text: `⭕❓ Una hoja de Ciclotecnia reaccionó de forma extraña (${regla}). El DM decide qué pasó.`, visibility: 'privado' });
  if (estado === 'indeterminado') eventos.push({ kind: 'oficio', text: `⭕❔ Una hoja de Ciclotecnia se sostiene pero depende de lo desconocido (${ev.desconocidos.length} círculos de función desconocida${ev.dependencias.length ? `, ${ev.dependencias.length} condiciones sin confirmar` : ''})${ev.canon ? `: ${ev.canon.nombre}` : ''}. El DM decide qué hace.`, visibility: 'privado' });
  if (exito && !ev.canon?.efecto) eventos.push({ kind: 'oficio', text: `⭕ Traza un círculo estable de efecto desconocido (${ev.firma}). El DM decide qué hace.`, visibility: 'privado' });
  if (tipo === 'catastrofico') eventos.push({ kind: 'oficio', text: `⭕💥 Fallo catastrófico en la Ciclotecnia: −${dano} PG.`, visibility: 'privado' });

  return { character: c, res, estado: est, xp, dano, horas: cost.horas, gasto, exito, evaluacion: ev, tiradas: { trazo, entender }, eventos, sop };
}
