/**
 * Saberes de la Forja (AgSt 1.62, fase 2).
 *
 * Un saber es lo que sabes hacer (armas, óptica, metales exóticos…). Se
 * deducen de cada diseño: si te falta alguno, puedes intentarlo igual con
 * +3 a la CD por saber (máximo +6). Se aprenden:
 *   - con un Maestro de forja del Gremio (Lord 100), de ese rango o más;
 *   - a fuerza de práctica: tras terminar 3 obras que lo pedían, si tu rango
 *     ya llega al del saber;
 *   - los de Novato los sabe cualquiera que ya sea Novato.
 *
 * Dónde se guardan:
 *   ficha   character.oficios.estado.forja.saberes { id: { via, dia, maestro? } }
 *           character.oficios.estado.forja.practica { id: n }
 *   mundo   world.maestros.saberes[charId][id] = { maestro, nombre, dia }  (aprobados por el DM)
 */
import S from '../../../data/oficios/forja-saberes.json';
import { RANGOS } from '../core/maestria.js';

export const SABERES = Object.freeze(S.saberes.map((s) => Object.freeze({ ...s, rangoNombre: RANGOS[s.rango]?.nombre ?? '' })));
const MAP = new Map(SABERES.map((s) => [s.id, s]));
export const saberDe = (id) => MAP.get(id) ?? null;
export const PENALIZACION = S.penalizacion;
export const PRACTICA = S.practica;
/** Precio de enseñar un saber (en pc), por rango del saber. PROPUESTA */
export const precioSaber = (id, piso = 0) => Math.round((S.precioCp[saberDe(id)?.rango ?? 0] ?? 0) * (1 + piso / 100));

const ALEACIONES = new Set(['estano', 'zinc', 'niquel', 'cromita', 'cobalto', 'wolframita']);

/**
 * Saberes que pide un diseño. → [{ id, motivo }]
 * datos = { forma, partes, componentes, magia, efectosMecanicosRaros }
 */
export function saberesNecesarios({ forma, partes = [], componentes = [], magia = null, mecanicoRaro = false, fundir = false }) {
  const out = new Map();
  const pide = (id, motivo) => { if (saberDe(id) && !out.has(id)) out.set(id, motivo); };
  if (!forma) return [];
  const n = forma.nombre.toLowerCase();
  switch (forma.categoria) {
    case 'herraje': pide('herrajes', n); break;
    case 'herramienta': pide('utensilios', n); break;
    case 'municion': pide('municion', n); break;
    case 'arma':
      if (forma.proceso === 'talla') pide('tallado', n);
      else if (forma.proceso === 'mecanismo') pide('mecanismos-precision', n);
      else if (forma.proceso === 'cuero') pide('cuero', n);
      else pide('armas', n);
      break;
    case 'armadura':
      if (forma.proceso === 'cuero') { pide('cuero', n); pide('armaduras-ligeras', n); } else pide(forma.pc <= 8 ? 'armaduras-medias' : 'armaduras-pesadas', n);
      break;
    case 'escudo':
      if (forma.proceso === 'talla') pide('tallado', n);
      pide(forma.pc <= 5 ? 'armaduras-ligeras' : 'armaduras-pesadas', n);
      break;
    case 'pieza-armadura': pide('armaduras-medias', n); break;
    case 'accesorio': pide('joyeria', n); break;
    case 'optica': pide('optica', n); break;
    case 'calzado': pide('cuero', n); break;
    case 'molde': pide('moldes', n); break;
    case 'mecanismo':
      if (['maquina', 'automata'].includes(forma.id)) pide('maquinas', n);
      else pide(forma.pc >= 6 ? 'mecanismos-precision' : 'mecanismos-simples', n);
      break;
    default:
      pide({ forjado: 'utensilios', talla: 'tallado', cuero: 'cuero', optica: 'optica', joyeria: 'joyeria', mecanismo: 'mecanismos-simples', armadura: 'armaduras-medias' }[forma.proceso] ?? 'utensilios', n);
  }
  for (const c of componentes) {
    if (c === 'mecanismo-simple') pide('mecanismos-simples', 'mecanismo');
    if (c === 'mecanismo-precision') pide('mecanismos-precision', 'mecanismo de precisión');
    if (c === 'gema' || c === 'grabado') pide('grabado', c === 'gema' ? 'gema engastada' : 'grabado');
    if (c === 'lentes') pide('optica', 'lentes');
  }
  if (mecanicoRaro) pide('mecanismos-precision', 'efecto mecánico potente');
  if (fundir) pide('moldes', 'fundir con molde');
  for (const p of partes) {
    const m = p.material;
    if (!m) continue;
    if (m.tipo === 'metal' && m.pc >= 3) pide('metales-exoticos', m.nombre.toLowerCase());
    else if (m.pc >= 3) pide('materiales-arcanos', m.nombre.toLowerCase());
    else if (m.tipo === 'metal' && ALEACIONES.has(m.recurso)) pide('aleaciones', m.nombre.toLowerCase());
  }
  if (magia) {
    pide('encantamiento', 'magia');
    if (magia.efectos.length > 1) pide('efectos-multiples', `${magia.efectos.length} efectos`);
    if (['muy-raro', 'legendario'].includes(magia.rareza)) pide('artefactos', 'magia muy rara o legendaria');
  }
  return [...out].map(([id, motivo]) => ({ id, motivo }));
}

/**
 * Saberes que conoce el PJ. → Set de ids
 * opts = { rangoIndice, maestros (world.maestros), charId }
 */
export function saberesConocidos(character, { rangoIndice = -1, maestros = null, charId = null } = {}) {
  const out = new Set();
  if (rangoIndice >= 0) for (const s of SABERES) if (s.rango === 0) out.add(s.id);
  const f = character?.oficios?.estado?.forja;
  for (const id of Object.keys(f?.saberes ?? {})) if (saberDe(id)) out.add(id);
  for (const id of Object.keys((charId && maestros?.saberes?.[charId]) || {})) if (saberDe(id)) out.add(id);
  return out;
}

/**
 * Penalización por los saberes que faltan. → { faltan[], cd, cdMagia }
 * Con un encantador, el saber de encantamiento no hace falta.
 */
export function penalizacionSaberes(necesarios, conocidos, { fuente = null } = {}) {
  if (!conocidos) return { faltan: [], cd: 0 };
  const faltan = necesarios.filter((n) => !conocidos.has(n.id) && !(n.id === 'encantamiento' && fuente === 'tercero')).map((n) => n.id);
  return { faltan, cd: Math.min(PENALIZACION.max, faltan.length * PENALIZACION.cd) };
}

/**
 * Práctica al terminar una obra (muta `f`, el estado de forja): suma 1 a
 * cada saber que faltaba; con PRACTICA obras, y si tu rango llega, lo aprendes.
 * → [ids aprendidos]
 */
export function practicar(f, faltaban, { rangoIndice = -1, dia = 0 } = {}) {
  const aprendidos = [];
  f.saberes ??= {};
  f.practica ??= {};
  for (const id of faltaban) {
    const s = saberDe(id);
    if (!s || f.saberes[id]) continue;
    f.practica[id] = (f.practica[id] ?? 0) + 1;
    if (f.practica[id] >= PRACTICA && rangoIndice >= s.rango) {
      f.saberes[id] = { via: 'practica', dia };
      delete f.practica[id];
      aprendidos.push(id);
    }
  }
  return aprendidos;
}
