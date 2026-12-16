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
import { CICLO, normalizarHoja, circulosTotales, circuloDe, enRuta, hojasDe, contarCirculos, profundidad } from './hoja.js';
import { evaluar } from './evaluar.js';
import { unidadesDe, pagarEnergia } from './energia.js';
import { cicloDe } from './estado.js';
import { leccionDe, aprender, bloqueadosDe } from './saberes.js';
import { crearObjeto, soporteDe } from './usos.js';
import { textoFenomeno } from './sentido.js';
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

/**
 * CD de Trazar un círculo (2.22): 8 + 1 por cada 4 círculos + sus niveles, y
 * +3 por cada pieza sin sentido (2.11: poner cualquier cosa al azar es un lío).
 */
export function cdTrazarDe(h) {
  const incoherentes = h?.base ? evaluar(h).incoherentes.length : 0;
  return CICLO.cd.trazar + Math.floor(contarCirculos(h) / CICLO.cd.circulosPorPunto) + profundidad(h) + incoherentes * CICLO.motor.incoherente;
}

/**
 * Lo que cuesta probar una hoja. Un diagrama (2.22) se traza por partes: cada
 * círculo con su propia tirada y su CD, y al final una tirada fácil para las uniones.
 */
export function costosDe(hoja) {
  const n = circulosTotales(hoja);
  const ev = hoja?.base ? evaluar(hoja) : null;
  const incoherentes = ev ? ev.incoherentes.length : 0;
  const prof = ev?.prof ?? 0;
  const diagramados = hoja?.diagrama?.length ?? 0;
  const partes = hoja?.base ? hojasDe(hoja).map((h, i) => ({ nombre: i ? hoja.diagrama[i - 1].nombre ?? `Diagramado ${i}` : 'Principal', cd: cdTrazarDe(h) })) : [];
  return {
    diagramados,
    incoherentes,
    circulos: n,
    horas: Math.max(1, Math.ceil(n / K.circulosPorHora)),
    tinta: Math.max(1, Math.ceil(n / K.circulosPorTinta)),
    unidades: unidadesDe(hoja),
    cdTrazar: partes[0]?.cd ?? CICLO.cd.trazar,
    partes,
    cdUnir: diagramados ? CICLO.diagramar.cdUnir + diagramados * CICLO.diagramar.cdUnirPorDiagramado : 0,
    cdEntender: CICLO.cd.entender + prof,
  };
}

export { soporteDe };

/**
 * Pasar una página de Éxitos a un soporte (2.22): se copia sin tirada (el
 * diseño ya está probado). Gasta el soporte y la tinta que pide la hoja, y el
 * círculo va al inventario. Sólo lo que funciona sin dudas.
 * → { character, item } o { error }
 */
export function pasarASoporte(character, { pagina, soporte, lugar = '', dia = 0 }) {
  if (!pagina || pagina.tipo !== 'exito') return { error: 'Sólo se pasan a un soporte las páginas de Éxitos.' };
  const hoja = normalizarHoja(pagina.hoja);
  const ev = hoja.base ? evaluar(hoja) : null;
  if (ev?.estado !== 'estable') return { error: 'Ese círculo no funciona sin dudas: no se puede pasar a un soporte.' };
  const sop = soporteDe(soporte);
  if (!sop) return { error: 'Elige el soporte.' };
  if (!sop.sinObjeto && objetoDe(character, sop) < 0) return { error: `No tienes ${sop.nombre.toLowerCase()} en el inventario (se compra en la Tienda).` };
  if (sop.permanente && !String(lugar).trim()) return { error: 'Escribe dónde lo trazas (una pared, el suelo de…).' };
  const cost = costosDe(hoja);
  if (cantidadDe(character, K.tinta) < cost.tinta) return { error: `Necesitas ${cost.tinta} de ${K.tinta.nombre.toLowerCase()} (se compra en la Tienda).` };
  const c = structuredClone(character);
  consumir(c, K.tinta, cost.tinta);
  if (!sop.sinObjeto) consumir(c, sop, 1);
  const item = crearObjeto({ firma: ev.firma, nombre: ev.canon?.nombre ?? (pagina.nombre || 'Círculo estable'), efecto: ev.canon?.efecto || pagina.efecto || '', sop, lugar, unidades: cost.unidades, dia });
  c.equipment.items.push(item);
  return { character: c, item, tinta: cost.tinta, sop };
}

/** Nombre de la posición de una ruta para el jugador: «ᚱ (dentro, posición 2)». */
export function lugarTexto(hoja, ruta) {
  if (!ruta) return '';
  // 2.21: algo de un círculo diagramado.
  if (ruta[0] === 'diagrama') {
    const sub = hoja.diagrama?.[ruta[1]]?.hoja;
    const resto = ruta.slice(3);
    return `${sub && resto.length ? lugarTexto(sub, resto) : 'el Tema base'} del diagramado ${ruta[1] + 1}`;
  }
  if (ruta[0] === 'enlace') {
    const e = hoja.enlaces?.[ruta[1]];
    return e ? `la carretera ${circuloDe(e.tipo)?.k ?? ''} (${e.tipo})` : 'una carretera';
  }
  const n = enRuta(hoja, ruta);
  const k = `${n?.et ? `${n.et} ` : ''}${circuloDe(n?.c)?.k ?? '?'}`;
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
 * Dónde se detiene la energía al probar (2.16), para pintarlo en rojo:
 * rutas de círculos, 'base' (cierra el circuito o no vuelve) o 'canal' (no entra).
 *   · Trazo defectuoso: no llega a entrar → el Canal.
 *   · Funciona o se sostiene: termina en el Tema base.
 *   · Falla: donde fallan sus causas.
 */
export function paradasDe(hoja, ev, { trazoOk, culpable = null } = {}) {
  if (!trazoOk) return culpable ? [culpable] : ['canal'];
  if (ev.estado === 'estable' || ev.estado === 'indeterminado') return ['base'];
  const out = [];
  const k = new Set();
  const poner = (x) => { const s = JSON.stringify(x); if (!k.has(s)) { k.add(s); out.push(x); } };
  for (const c of ev.causas ?? []) {
    if (Array.isArray(c.ruta) && c.ruta[0] !== 'enlace') poner(c.ruta);
    else if (c.ruta === null || c.ruta === undefined) poner(c.regla === 'R17' ? 'canal' : 'base');
  }
  if (!out.length && Array.isArray(ev.culpable) && ev.culpable[0] !== 'enlace') poner(ev.culpable);
  return out.length ? out.slice(0, 12) : ['base'];
}

/** El «por qué» de un fallo: la causa principal y cuántas más hay. */
function porQue(ev, regla, culpable, hoja) {
  const riesgo = { 'R12-salvar': 'se sobrecargó y nada lo salvó.', 'R12-respaldar': 'se quedó sin energía y nada lo respaldó.', 'R12-repetir': 'se repitió sin tope.' }[regla];
  if (riesgo) return `${lugarTexto(hoja, culpable)} ${riesgo}`;
  const [c0, ...resto] = ev.causas ?? [];
  if (!c0) return culpable ? `Culpable: ${lugarTexto(hoja, culpable)}.` : '';
  return `${c0.texto}${resto.length ? ` (y ${resto.length} causa${resto.length === 1 ? '' : 's'} más)` : ''}`;
}

/**
 * Probar. → { character, res, estado, xp, dano, horas, eventos } o { error }
 * `character` sale con todo pagado; falta pasarlo por aplicarRecompensa (horas, xp, PG, historial).
 */
export function probar(character, sheet, { hoja: hojaRaw, soporte, energia, perfil, seed, dia = 0, lugar = '' }) {
  const hoja = normalizarHoja(hojaRaw);
  if (!hoja.base) return { error: 'Primero coloca un Tema base.' };
  const cost = costosDe(hoja);
  if (!cost.circulos) return { error: 'La hoja sólo tiene el Tema base: añade algún círculo.' };
  // 2.36: los círculos que se revelan con los diseños descubiertos.
  const bloq = bloqueadosDe(character, cicloDe(character).saberes, hoja);
  if (bloq.length) return { error: `Todavía no sabes trazar ${bloq.map((id) => circuloDe(id)?.nombre).join(', ')}: se revela cuando descubres más diseños.` };
  const sop = soporteDe(soporte);
  if (!sop) return { error: 'Elige el soporte.' };
  if (!sop.sinObjeto && objetoDe(character, sop) < 0) return { error: `No tienes ${sop.nombre.toLowerCase()} en el inventario (se compra en la Tienda).` };
  if (sop.permanente && !String(lugar).trim()) return { error: 'Escribe dónde lo trazas (una pared, el suelo de…).' };
  if (cantidadDe(character, K.tinta) < cost.tinta) return { error: `Necesitas ${cost.tinta} de ${K.tinta.nombre.toLowerCase()} (se compra en la Tienda).` };

  const pago = pagarEnergia(character, sheet, energia, cost.unidades);
  if (pago.error) return pago;
  const c = pago.character;
  consumir(c, K.tinta, cost.tinta);
  if (!sop.sinObjeto) consumir(c, sop, 1);

  const ev = evaluar(hoja);
  const r = dados(seed, 'ciclotecnia', ev.firma);
  // 2.22: cada parte del diagrama se traza con su tirada; luego, las uniones.
  const partes = cost.partes.map((p) => ({ ...p, ...r.prueba(perfil.bono, p.cd) }));
  const union = cost.diagramados ? r.prueba(perfil.bono, cost.cdUnir) : null;
  const falla = partes.findIndex((p) => !p.exito);
  const trazo = falla >= 0 ? partes[falla] : union && !union.exito ? union : partes[0];
  const dondeFalla = !cost.diagramados || trazo.exito ? '' : falla === 0 ? ' (en el principal)' : falla > 0 ? ` (en el diagramado ${falla})` : ' (en las uniones)';
  let estado = ev.estado;
  let tipo = ev.tipo;
  let culpable = ev.culpable;
  let regla = ev.regla;
  if (ev.especial === 'bomba' && trazo.natural === 1) {
    estado = 'fallo'; tipo = 'catastrofico'; regla = 'R7';
  } else if (!trazo.exito) {
    const R = ev.riesgos ?? {};
    const clave = ['salvar', 'respaldar', 'repetir'].find((k) => R[k]?.length);
    const riesgo = -trazo.margen >= CICLO.cd.riesgoMargen && clave ? R[clave][0] : null;
    estado = 'fallo';
    tipo = riesgo ? 'energetico' : 'trazo';
    culpable = riesgo;
    regla = riesgo ? `R12-${clave}` : null;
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
    // 2.20: turbinas y tornados se notan al probarlo.
    if (ev.fenomenos?.length) texto += ` ${ev.fenomenos.map((f) => textoFenomeno(f, f.ruta.length ? lugarTexto(hoja, f.ruta) : 'el base')).join(' ')}`;
  } else if (estado === 'desconocido') {
    texto = F.desconocido.texto;
  } else if (estado === 'indeterminado') {
    // 2.10: nunca se afirma que funcione si depende de algo desconocido.
    texto = `${ev.canon ? `${ev.canon.nombre}. ` : ''}${F.indeterminado.texto}`;
  } else if (tipo === 'trazo') {
    texto = `${F.trazo.texto}${dondeFalla}`;
  } else if (tipo === 'catastrofico') {
    texto = `${F.catastrofico.texto} ${sabe ? porQue(ev, regla, culpable, hoja) : ''}`.trim();
  } else if (sabe) {
    // 2.11: quien entiende el fallo sabe por qué (las causas del motor de energía).
    texto = `${F[tipo]?.nombre ?? 'Fallo'}: ${porQue(ev, regla, culpable, hoja)}`;
  } else {
    texto = 'No funciona.';
  }

  // Lo que el PJ llega a saber (eso es lo que se anota en el grimorio).
  const res = {
    tipo: exito ? 'exito' : estado === 'desconocido' || estado === 'indeterminado' ? estado : tipo === 'trazo' ? 'trazo' : tipo === 'catastrofico' ? 'catastrofico' : sabe ? tipo : 'oculto',
    regla: '',
    culpable: (sabe || exito) ? culpable : null,
    texto: texto.slice(0, 300),
  };

  // Un éxito deja el círculo en su soporte (el diseño no viaja con él).
  if (exito) {
    const nombre = ev.canon?.nombre ?? 'Círculo estable';
    c.equipment.items.push(crearObjeto({ firma: ev.firma, nombre, efecto: ev.canon?.efecto ?? '', sop, lugar, unidades: cost.unidades, dia }));
  }

  const gasto = `${cost.horas} h · ${cost.tinta} ${K.tinta.nombre.toLowerCase()} · ${sop.nombre.toLowerCase()} · ${pago.texto}`;
  const est = cicloDe(c);
  est.intentos += 1;
  // La Guía del Ciclotecnista (2.12): lo que este intento enseña.
  const leccion = leccionDe(hoja, ev, { trazoOk: trazo.exito, sabe });
  const aprendido = aprender(est.saberes, leccion, dia);
  // Un trazo que falla por mucho con un riesgo estalla en ese círculo; si no, no llega a entrar.
  const paradas = paradasDe(hoja, ev, { trazoOk: trazo.exito, culpable: !trazo.exito && tipo === 'energetico' ? culpable : null });
  est.ultimo = { id: `i${est.intentos}`, hoja, res, gasto, dia, exito, anotado: false, aprendido, paradas };
  const xp = exito ? CICLO.xp.exito : CICLO.xp.intento;

  const eventos = [];
  if (estado === 'desconocido') eventos.push({ kind: 'oficio', text: `⭕❓ Una hoja de Ciclotecnia reaccionó de forma extraña (${regla}). El DM decide qué pasó.`, visibility: 'privado' });
  if (estado === 'indeterminado') eventos.push({ kind: 'oficio', text: `⭕❔ Una hoja de Ciclotecnia se sostiene pero depende de lo desconocido (${ev.desconocidos.length} círculos de función desconocida${ev.dependencias.length ? `, ${ev.dependencias.length} condiciones sin confirmar` : ''})${ev.canon ? `: ${ev.canon.nombre}` : ''}. El DM decide qué hace.`, visibility: 'privado' });
  if (exito && !ev.canon?.efecto) eventos.push({ kind: 'oficio', text: `⭕ Traza un círculo estable de efecto desconocido (${ev.firma}). El DM decide qué hace.`, visibility: 'privado' });
  if (aprendido.length) {
    const nombres = aprendido.map((id) => (id.startsWith('diseno:') ? `el diseño «${CICLO.canon.find((t) => `diseno:${t.id}` === id)?.nombre}»` : `${circuloDe(id)?.k} ${circuloDe(id)?.nombre}`));
    eventos.push({ kind: 'oficio', text: `📘 Aprende en su Guía del Ciclotecnista: ${nombres.join(', ')}.`, visibility: 'privado' });
  }
  if (tipo === 'catastrofico') eventos.push({ kind: 'oficio', text: `⭕💥 Fallo catastrófico en la Ciclotecnia: −${dano} PG.`, visibility: 'privado' });

  return { character: c, res, estado: est, aprendido, xp, dano, horas: cost.horas, gasto, exito, evaluacion: ev, tiradas: { trazo, entender, ...(cost.diagramados ? { partes, union } : {}) }, eventos, sop };
}
