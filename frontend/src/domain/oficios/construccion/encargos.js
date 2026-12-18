/**
 * Encargos de obra para clientes (AgSt 2.55). Cada día llegan unas ofertas:
 * un trabajo (arreglar una cerca, reparar un tejado, abrir un pozo…) de
 * varios días, con un plazo. Se hace por jornadas de 4 h: cada jornada que
 * sale bien avanza un día de trabajo (dos si se acierta por 5 o más). La
 * primera jornada pide llevar los materiales preparados (sillares, vigas,
 * argamasa) del Acopio de obra.
 *
 * Al terminar, el cliente paga el jornal × días × 1,5 más los materiales, y
 * un extra según cómo quedó: sin ninguna jornada mala, Excelente (+30 %); con
 * una, Buena (+15 %). Si vence el plazo, se va sin pagar.
 */
import { CONS as C, recursosDeTipo, textoMateriales } from './datos.js';
import { trabajo } from './estado.js';
import { createRng } from '../../shop/rng.js';
import { dados, pruebaPj } from '../core/dados.js';
import { contenidoDe } from '../core/recompensas.js';

const E = C.encargos;

/** Valor común de los materiales de un trabajo (en pc), con el preparado más barato de cada tipo. */
function valorMateriales(t) {
  return Object.entries(t.materiales ?? {}).reduce((tot, [tipo, n]) => {
    const precio = Math.min(...recursosDeTipo(tipo).map((r) => C.recursos[r].precio));
    return tot + Math.round(precio * 100) * n;
  }, 0);
}

/** Lo que paga el cliente por un trabajo de `dias` días (sin extras). */
export const pagoDe = (t, dias) => Math.round(E.jornalCp * dias * E.pago + valorMateriales(t) * 1.2);

/** Trabajos que puede aceptar con su rango. */
export const trabajosDe = (nivel) => E.trabajos.filter((t) => t.maestria <= nivel);

/** Las ofertas de hoy (las mismas todo el día). → [{ id, cliente, trabajo, dias, hasta, pagoCp }] */
export function ofertasDelDia({ seed, dia, nivel, estado }) {
  const lista = trabajosDe(nivel);
  if (!lista.length) return [];
  const rng = createRng(String(seed), 'encargos-cons', String(dia));
  const tomadas = new Set(estado?.ofertas?.dia === dia ? estado.ofertas.tomadas : []);
  const out = [];
  for (let i = 0; i < E.ofertas; i += 1) {
    const t = rng.pick(lista);
    const dias = rng.int(t.dias[0], t.dias[1]);
    const id = `cons-${dia}-${i}`;
    const hasta = dia + dias + rng.int(E.plazoExtra[0], E.plazoExtra[1]);
    const cliente = rng.pick(E.clientes);
    if (tomadas.has(id)) continue;
    out.push({ id, cliente, trabajo: t.id, dias, hasta, pagoCp: pagoDe(t, dias) });
  }
  return out;
}

const marcarTomada = (estado, dia, id) => {
  const prev = estado.ofertas?.dia === dia ? estado.ofertas.tomadas : [];
  return { ...estado, ofertas: { dia, tomadas: [...new Set([...prev, id])] } };
};

export function aceptar(estado, oferta, dia) {
  if ((estado.encargos ?? []).length >= E.max) return { error: `Ya tienes ${E.max} encargos: termina alguno primero.` };
  if (!oferta || !trabajo(oferta.trabajo)) return { error: 'Esa oferta ya no está.' };
  const e = marcarTomada(estado, dia, oferta.id);
  return { estado: { ...e, encargos: [...(estado.encargos ?? []), { ...oferta, avance: 0, exitos: 0, fallos: 0 }] }, texto: `📜 Aceptas el encargo de ${oferta.cliente}: ${textoEncargo(oferta)}.` };
}

export const rechazar = (estado, id, dia) => ({ estado: marcarTomada(estado, dia, id), texto: 'Rechazas la oferta.' });

/** «Reparar un tejado (3 días de trabajo)» */
export function textoEncargo(e) {
  const t = trabajo(e.trabajo);
  return `${t?.nombre ?? e.trabajo} (${e.dias} día${e.dias === 1 ? '' : 's'} de trabajo)`;
}

export function vencidos(estado, dia) {
  const lista = estado.encargos ?? [];
  return { vigentes: lista.filter((e) => e.hasta >= dia), vencidos: lista.filter((e) => e.hasta < dia) };
}

/**
 * Qué materiales del Acopio se llevarían (lo común primero; si no alcanza,
 * lo demás). → { gasta: [{ oficio, recurso, calidad, n }], faltan: texto }
 */
export function materialesPara(character, e) {
  const t = trabajo(e.trabajo);
  const acopio = Object.entries(contenidoDe(character, 'construccion')).filter(([, n]) => n > 0).map(([k, n]) => ({ recurso: k.split('|')[0], calidad: k.split('|')[1], n }));
  const orden = ['comun', 'pobre', 'fina', 'excepcional'];
  const gasta = [];
  const faltan = {};
  for (const [tipo, n] of Object.entries(t?.materiales ?? {})) {
    let resta = n;
    const lista = acopio.filter((x) => recursosDeTipo(tipo).includes(x.recurso)).sort((a, b) => orden.indexOf(a.calidad) - orden.indexOf(b.calidad) || C.recursos[a.recurso].precio - C.recursos[b.recurso].precio);
    for (const x of lista) {
      if (!resta) break;
      const k = Math.min(resta, x.n);
      gasta.push({ oficio: 'construccion', recurso: x.recurso, calidad: x.calidad, n: k });
      resta -= k;
    }
    if (resta) faltan[tipo] = resta;
  }
  return { gasta, faltan: Object.keys(faltan).length ? textoMateriales(faltan) : '' };
}

/** ¿Por qué no se puede trabajar hoy en este encargo? ('' si se puede) */
export function motivoEncargo(character, pj, e, dia) {
  if (!e) return 'Ese encargo ya no está.';
  if (e.hasta < dia) return `El plazo venció: ${e.cliente} ya no lo quiere.`;
  const t = trabajo(e.trabajo);
  if (t?.andamio && !pj.estaciones.has('andamio')) return 'Este trabajo es en altura: necesitas un andamio (Mercado).';
  if (!e.puestos) {
    const m = materialesPara(character, e);
    if (m.faltan) return `Para empezar te faltan en el Acopio: ${m.faltan}.`;
  }
  return '';
}

/** Calidad con la que queda un encargo según sus jornadas malas. */
export const calidadEncargo = (e) => (e.fallos === 0 ? 'excelente' : e.fallos === 1 ? 'buena' : 'comun');

/**
 * Una jornada en un encargo. → { estado, gasta, tirada, horas, xp, pagoCp?, dano, herramienta?, log } o { error }
 */
export function trabajarEncargo({ character, pj, estado, id, dia, seed, bono = 0 }) {
  const e = (estado.encargos ?? []).find((x) => x.id === id);
  const motivo = motivoEncargo(character, pj, e, dia);
  if (motivo) return { error: motivo };
  const t = trabajo(e.trabajo);
  const gasta = e.puestos ? [] : materialesPara(character, e).gasta;
  const r = dados(seed, 'encargo', id);
  const marca = {};
  const h = pj.herramienta;
  const tir = pruebaPj(r, pj, marca, pj.B + (h?.bono ?? 0) + bono, t.cd, { desventaja: pj.agotado === true });
  const golpe = tir.natural === 1;
  const dano = golpe ? r.d(C.obras.golpe) : 0;
  const avanza = tir.exito ? (tir.margen >= C.obras.margenDoble ? 2 : 1) : 0;
  const nuevo = { ...e, puestos: true, avance: Math.min(e.dias, e.avance + avanza), exitos: e.exitos + (tir.exito ? 1 : 0), fallos: e.fallos + (tir.exito ? 0 : 1) };
  const base = {
    tirada: tir, inspUsada: marca.inspUsada === true, gasta, horas: C.obras.horas, dano,
    ...(golpe && h?.index >= 0 ? { herramienta: { index: h.index, muescas: 1 } } : {}),
  };
  if (nuevo.avance < e.dias) {
    return {
      ...base, xp: C.xp.jornadaEncargo,
      estado: { ...estado, encargos: estado.encargos.map((x) => (x.id === id ? nuevo : x)) },
      log: tir.exito ? `🏗️ Avanzas en el encargo de ${e.cliente}: ${nuevo.avance} de ${e.dias} días.` : `🏗️ Mala jornada en el encargo de ${e.cliente}: hay que rehacer lo de hoy.${golpe ? ` Te llevas un golpe (−${dano} PG).` : ''}`,
    };
  }
  const calidad = calidadEncargo(nuevo);
  const extra = (E.extra[calidad] ?? 0) + (pj.esp.has('contratista') ? E.contratista : 0);
  const pagoCp = Math.round(e.pagoCp * (1 + extra));
  return {
    ...base, xp: C.xp.jornadaEncargo + C.xp.encargo + (calidad === 'excelente' ? 4 : calidad === 'buena' ? 2 : 0), pagoCp,
    estado: { ...estado, encargos: estado.encargos.filter((x) => x.id !== id) },
    log: `📜 Terminas el encargo de ${e.cliente} (${t.nombre.toLowerCase()}): queda ${calidad === 'comun' ? 'bien' : calidad === 'buena' ? 'bueno' : 'excelente'} y te paga${extra ? ' de más' : ''}.`,
  };
}
