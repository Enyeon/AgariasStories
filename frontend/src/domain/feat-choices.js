/**
 * Competencias a elección de las dotes (AgSt 2.28): «Habilidoso» (tres
 * habilidades o herramientas), «Prodigio», «Artesano», «Maestro de Armas»…
 *
 * La dote lo declara en sus datos (data/feats.json):
 *   "competenciasElegidas": [{ "cantidad": 3, "tipos": ["habilidad", "herramienta"], "opciones"?: […] }]
 * y lo elegido se guarda en la ficha, por dote:
 *   character.featChoices = { "<origen>:<nivel>:<dote>": ["habilidad:Atletismo", "herramienta:Laúd"] }
 *
 * Lo elegido cuenta como competencia otorgada por la dote (no se quita a mano
 * desde Habilidades: se cambia desde la dote, en Rasgos).
 *
 * AgSt 2.32: una raza también puede declarar "competenciasElegidas" (Rátugo
 * Plagueborn: Engaño o Sigilo). Se guarda con la clave «raza:<raza>».
 */
import { getFeat, getRace, raceName, listClasses } from '../data/index.js';
import { SKILL_NAMES } from './constants.js';
import { allFeats } from './rules.js';
import { catalogoArmas } from './armas.js';

export const TIPOS_ELECCION = Object.freeze({ habilidad: 'Habilidad', herramienta: 'Herramienta', arma: 'Arma' });
const MAX_POR_DOTE = 12;
const VALOR = /^(habilidad|herramienta|arma):(.{1,80})$/;

/** Clave de una dote del personaje (las dotes se repiten: depende de dónde viene). */
export const featKey = (f) => `${f.source}:${f.level}:${f.name}`;

/** Herramientas que aparecen en los datos de las clases (para elegir). */
let herramientas = null;
export function listaHerramientas() {
  if (!herramientas) {
    const set = new Set();
    for (const cls of listClasses()) {
      for (const m of JSON.stringify(cls).matchAll(/"kind":"herramienta","value":"([^"]+)"/g)) set.add(m[1]);
    }
    herramientas = [...set].sort((a, b) => a.localeCompare(b, 'es'));
  }
  return herramientas;
}
const listaArmas = () => [...new Set(catalogoArmas().filter((g) => !/fuego/i.test(g.grupo)).flatMap((g) => g.armas.map((a) => a.nombre)))].sort((a, b) => a.localeCompare(b, 'es'));

/** Bolsas de elección de una dote → [{ cantidad, tipos, opciones? }] */
export function featPools(name) {
  return poolsDe(getFeat(name)?.competenciasElegidas);
}

/** Bolsas de elección declaradas en unos datos (dote o raza). */
function poolsDe(raw) {
  return (Array.isArray(raw) ? raw : []).map((p) => ({
    cantidad: Math.max(1, Math.min(6, Math.trunc(Number(p?.cantidad)) || 1)),
    tipos: (Array.isArray(p?.tipos) ? p.tipos : []).filter((t) => Object.hasOwn(TIPOS_ELECCION, t)),
    ...(Array.isArray(p?.opciones) && p.opciones.length ? { opciones: p.opciones.map(String) } : {}),
  })).filter((p) => p.tipos.length);
}

/** Opciones de una bolsa → [{ value: 'habilidad:Atletismo', tipo, nombre }] */
export function opcionesDe(pool) {
  const de = (tipo, lista) => lista.map((nombre) => ({ value: `${tipo}:${nombre}`, tipo, nombre }));
  return pool.tipos.flatMap((t) => {
    const todas = t === 'habilidad' ? SKILL_NAMES : t === 'herramienta' ? listaHerramientas() : listaArmas();
    return de(t, pool.opciones ? todas.filter((x) => pool.opciones.includes(x)) : todas);
  });
}

/** ¿Cabe este valor en la bolsa? */
const encaja = (pool, value) => {
  const m = VALOR.exec(value);
  return Boolean(m) && pool.tipos.includes(m[1]) && (!pool.opciones || pool.opciones.includes(m[2]));
};

/** Reparte lo elegido entre las bolsas (cada valor, en la primera que tenga sitio). */
function repartir(pools, elegidas) {
  const out = pools.map((p) => ({ ...p, elegidas: [] }));
  for (const v of elegidas) {
    const p = out.find((x) => x.elegidas.length < x.cantidad && encaja(x, v));
    if (p) p.elegidas.push(v);
  }
  return out.map((p) => ({ ...p, quedan: p.cantidad - p.elegidas.length }));
}

/** Estado de las elecciones de cada dote del personaje → [{ feat, key, pools, elegidas, quedan }] */
export function featChoiceStatus(c) {
  const estado = (feat, key, pools) => {
    if (!pools.length) return null;
    const reparto = repartir(pools, c.featChoices?.[key] ?? []);
    return { feat, key, pools: reparto, elegidas: reparto.flatMap((p) => p.elegidas), quedan: reparto.reduce((s, p) => s + p.quedan, 0) };
  };
  const dotes = allFeats(c).map((f) => estado(f, featKey(f), featPools(f.name)));
  return [...dotes, raceChoiceStatus(c)].filter(Boolean);
}

/** Clave de las elecciones de la raza. */
export const raceChoiceKey = (raceKey) => `raza:${raceKey}`;

/** Elecciones de competencias de la raza del personaje (o null). `feat.raza` la distingue de una dote. */
export function raceChoiceStatus(c) {
  const key = c?.race?.key;
  const pools = key ? poolsDe(getRace(key)?.competenciasElegidas) : [];
  if (!pools.length) return null;
  const reparto = repartir(pools, c.featChoices?.[raceChoiceKey(key)] ?? []);
  return {
    feat: { name: raceName(key), source: 'raza', level: 0, raza: true }, key: raceChoiceKey(key), pools: reparto,
    elegidas: reparto.flatMap((p) => p.elegidas), quedan: reparto.reduce((s, p) => s + p.quedan, 0),
  };
}

/** Competencias que dan las dotes → [{ tipo, nombre, dote }] */
export function featChoiceGrants(c) {
  return featChoiceStatus(c).flatMap((s) => s.elegidas.map((v) => {
    const [, tipo, nombre] = VALOR.exec(v);
    return { tipo, nombre, dote: s.feat.name, raza: s.feat.raza === true };
  }));
}

/**
 * Marca o desmarca una elección (modifica `c`). → '' o el motivo si no se puede.
 */
export function toggleFeatChoice(c, key, value) {
  const s = featChoiceStatus(c).find((x) => x.key === key);
  if (!s) return 'Esa dote (o raza) ya no está en la ficha.';
  const actual = c.featChoices?.[key] ?? [];
  if (actual.includes(value)) {
    c.featChoices = { ...(c.featChoices ?? {}), [key]: actual.filter((v) => v !== value) };
    return '';
  }
  const pool = s.pools.find((p) => p.quedan > 0 && encaja(p, value));
  if (!pool) return s.quedan ? 'Esa opción no corresponde a esta dote.' : 'Ya elegiste todas: quita una para cambiarla.';
  c.featChoices = { ...(c.featChoices ?? {}), [key]: [...actual, value] };
  return '';
}

/** Normaliza lo guardado (de archivo o de otro dispositivo). */
export function normalizeFeatChoices(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw).slice(0, 40)) {
    if (typeof k !== 'string' || k.length > 160 || !Array.isArray(v)) continue;
    const vals = [...new Set(v.filter((x) => typeof x === 'string' && VALOR.test(x)))].slice(0, MAX_POR_DOTE);
    if (vals.length) out[k] = vals;
  }
  return out;
}
