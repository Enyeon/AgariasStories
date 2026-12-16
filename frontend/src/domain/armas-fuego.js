/**
 * Armas de fuego de Agarias (AgSt 2.46).
 *
 * Datos en data/armas-fuego.json. Un arma es una familia con una variante
 * (`ref` «af:<familia>» o «af:<familia>:<variante>»); una munición es calibre +
 * bala + pólvora (+ punta en las metálicas que no son de escopeta), con `ref`
 * «mun:<calibre>:<bala>:<pólvora>[:<punta>]». Las dos referencias viajan con el
 * objeto (inventario ⇄ armas), así que la ficha sabe qué dispara cada arma.
 *
 * Reglas: un arma sólo dispara la munición de su calibre, de una bala que
 * admite y de una pólvora que aguanta; las autocargables sólo aguantan pólvora
 * blanca; la munición sin casquillo sólo la disparan las armas hechas para ella.
 */
import D from '../data/armas-fuego.json';
import { createItem } from './schema.js';

export const POLVORAS = Object.freeze(D.polvoras);
export const BALAS = Object.freeze(D.balas);
export const PUNTAS = Object.freeze(D.puntas);
export const CALIBRES = Object.freeze(D.calibres);
export const GRUPOS = Object.freeze(D.grupos);
export const CARGAS = Object.freeze(D.cargas);
export const REGLAS = Object.freeze(D.reglas);
export const FAMILIAS = Object.freeze(D.familias);
/** 2.47: clases de calibre según el peso del arma (ligera, media, pesada, muy pesada). */
export const CLASES = Object.freeze(D.clases);

const porId = (lista) => new Map(lista.map((x) => [x.id, x]));
const POLVORA = porId(POLVORAS);
const BALA = porId(BALAS);
const PUNTA = porId(PUNTAS);
const CALIBRE = porId(CALIBRES);
const FAMILIA = porId(FAMILIAS);
const GRUPO = porId(GRUPOS);

export const polvoraDe = (id) => POLVORA.get(id) ?? null;
export const balaDe = (id) => BALA.get(id) ?? null;
export const puntaDe = (id) => PUNTA.get(id) ?? null;
export const calibreDe = (id) => CALIBRE.get(id) ?? null;
export const familiaDe = (id) => FAMILIA.get(id) ?? null;
export const grupoDe = (id) => GRUPO.get(id) ?? null;

/** Texto de una regla, con su CD si es la ráfaga. */
export const textoRegla = (id, { cd = 15 } = {}) => String(REGLAS[id] ?? '').replace('{cd}', cd);

// ── Armas ──────────────────────────────────────────────────────────────

const REF_ARMA = /^af:([a-z0-9-]{1,40})(?::([a-z0-9-]{1,40}))?$/;

/** «af:cerrojo» o «af:cerrojo:lineal» (la primera variante no se escribe). */
export function refArma(familia, variante = null) {
  const f = familiaDe(familia);
  if (!f) return null;
  const primera = f.variantes?.[0]?.id ?? null;
  return variante && variante !== primera && f.variantes?.some((v) => v.id === variante) ? `af:${f.id}:${variante}` : `af:${f.id}`;
}

const disparos = (n) => `${n} disparo${n === 1 ? '' : 's'}`;

/**
 * Un arma de fuego resuelta (familia + variante) o null.
 * → { ref, familia, variante, nombre, grupo, carga, autocarga, recargar, calibres, balas, polvoras,
 *     dano, alcance, recarga, rafaga, rafagaCd, manos, peso, complejidad, pc, reglas[], descripcion, props }
 */
export function armaFuego(familia, variante = null) {
  const f = familiaDe(familia);
  if (!f) return null;
  const v = (variante && f.variantes?.find((x) => x.id === variante)) || f.variantes?.[0] || null;
  if (variante && v?.id !== variante) return null;
  const c = v?.cambia ?? {};
  const carga = c.carga ?? f.carga;
  const autocarga = carga === 'autocarga';
  const balas = c.balas ?? f.balas;
  // Las autocargables sólo aguantan pólvora blanca; y cada bala, las suyas.
  const polvoras = POLVORAS.map((p) => p.id).filter((p) => (!autocarga || p === 'blanca') && balas.some((b) => balaDe(b)?.polvoras.includes(p)));
  const rafaga = Boolean(c.rafaga ?? f.rafaga);
  const reglas = [...(c.reglas ?? f.reglas ?? [])];
  const recarga = c.recarga ?? f.recarga;
  const alcance = c.alcance ?? f.alcance;
  const manos = c.manos ?? f.manos;
  const out = {
    ref: refArma(f.id, v?.id),
    familia: f.id,
    variante: v?.id ?? null,
    nombre: v?.nombre ? `${f.nombre} ${v.nombre}` : f.nombre,
    grupo: f.grupo,
    carga,
    autocarga,
    recargar: c.recargar ?? CARGAS[carga]?.recargar ?? 'adicional',
    calibres: c.calibres ?? f.calibres,
    balas,
    polvoras,
    dano: c.dano ?? f.dano,
    alcance,
    recarga,
    rafaga,
    rafagaCd: c.rafagaCd ?? f.rafagaCd ?? 15,
    rafagaBalas: c.rafagaBalas ?? f.rafagaBalas ?? 10,
    manos,
    peso: c.peso ?? f.peso,
    complejidad: c.complejidad ?? f.complejidad,
    pc: c.pc ?? f.pc,
    reglas,
    descripcion: [f.descripcion, v?.descripcion].filter(Boolean).join(' '),
    // 2.47: las más fuertes piden partes de metal duro o raro en la Forja y materiales caros en el Taller.
    forja: f.forja ?? null,
    taller: f.taller ?? null,
  };
  out.props = `Munición (${alcance}), recarga (${disparos(recarga)}), ${manos}${rafaga ? ', ráfaga' : ''}`;
  return Object.freeze(out);
}

/** El arma de fuego de una referencia «af:…» o null. */
export function armaDeRef(ref) {
  const m = REF_ARMA.exec(String(ref ?? ''));
  return m ? armaFuego(m[1], m[2] ?? null) : null;
}

/** Todas las armas (cada familia con cada variante), en orden. */
export function todasLasArmas() {
  return FAMILIAS.flatMap((f) => (f.variantes?.length ? f.variantes.map((v) => armaFuego(f.id, v.id)) : [armaFuego(f.id)]));
}

/** Las reglas de un arma, en texto (incluida la ráfaga y la de su carga). */
export function reglasDe(a) {
  if (!a) return [];
  return [
    CARGAS[a.carga]?.texto,
    a.recargar === 'adicional' && a.carga === 'revolver' ? 'Con el cargador rápido, recargar es una acción o una acción adicional.' : '',
    ...(a.rafaga ? [textoRegla('rafaga', { cd: a.rafagaCd })] : []),
    ...a.reglas.map((r) => textoRegla(r)),
  ].filter(Boolean);
}

// ── Munición ───────────────────────────────────────────────────────────

const REF_MUN = /^mun:([a-z-]{1,20}):([a-z-]{1,20}):([a-z]{1,20})(?::([a-z]{1,20}))?$/;

/** ¿Esta bala lleva punta en este calibre? (las de escopeta son perdigones). */
const llevaPunta = (bala, calibre) => Boolean(balaDe(bala)?.puntas) && calibre !== 'escopeta';

/** Munición válida → { calibre, bala, polvora, punta } normalizada, o null. La punta sólo cuenta si la bala la lleva. */
export function municionValida({ calibre, bala, polvora, punta = null } = {}) {
  const b = balaDe(bala);
  if (!b || !calibreDe(calibre) || !polvoraDe(polvora)) return null;
  if (!b.calibres.includes(calibre) || !b.polvoras.includes(polvora)) return null;
  if (llevaPunta(bala, calibre)) {
    const p = punta ?? 'redonda';
    if (!puntaDe(p)) return null;
    return { calibre, bala, polvora, punta: p };
  }
  // Las que no llevan punta (sin casquillo, de papel, de escopeta…) ignoran la que se elija.
  return { calibre, bala, polvora, punta: null };
}

export function refMunicion(m) {
  const v = municionValida(m);
  return v ? `mun:${v.calibre}:${v.bala}:${v.polvora}${v.punta ? `:${v.punta}` : ''}` : null;
}

/** La munición de una referencia «mun:…» o null. */
export function municionDeRef(ref) {
  const m = REF_MUN.exec(String(ref ?? ''));
  return m ? municionValida({ calibre: m[1], bala: m[2], polvora: m[3], punta: m[4] ?? null }) : null;
}

/** «Cartuchos metálicos de fusil (pólvora blanca, punta puntiaguda)». */
export function nombreMunicion(m) {
  const v = municionValida(m);
  if (!v) return '';
  const extra = [polvoraDe(v.polvora).nombre.toLowerCase(), v.punta ? puntaDe(v.punta).nombre : ''].filter(Boolean).join(', ');
  return `${balaDe(v.bala).plural} ${calibreDe(v.calibre).de} (${extra})`;
}

/** Todas las municiones posibles. */
export function todasLasMuniciones() {
  const out = [];
  for (const b of BALAS) {
    for (const c of b.calibres) {
      for (const p of b.polvoras) {
        if (llevaPunta(b.id, c)) for (const t of PUNTAS) out.push(municionValida({ calibre: c, bala: b.id, polvora: p, punta: t.id }));
        else out.push(municionValida({ calibre: c, bala: b.id, polvora: p }));
      }
    }
  }
  return out;
}

/** ¿Puede esta arma disparar esta munición? → { ok, motivo } */
export function compatible(arma, mun) {
  if (!arma || !mun) return { ok: false, motivo: 'No es munición de armas de fuego.' };
  if (!arma.calibres.includes(mun.calibre)) return { ok: false, motivo: `${arma.nombre} usa calibre ${arma.calibres.map((c) => calibreDe(c).nombre).join(' o ')}.` };
  if (!arma.balas.includes(mun.bala)) return { ok: false, motivo: `${arma.nombre} no dispara ${balaDe(mun.bala).plural.toLowerCase()}.` };
  if (!arma.polvoras.includes(mun.polvora)) return { ok: false, motivo: `${arma.nombre} es autocargable: sólo aguanta pólvora blanca.` };
  return { ok: true, motivo: '' };
}

/** Las municiones que dispara un arma. */
export const municionesPara = (arma) => todasLasMuniciones().filter((m) => compatible(arma, m).ok);

/** Lo que dispara un arma, en una línea: «Cartuchos metálicos de fusil · pólvora negra o blanca». */
export function textoMunicion(arma) {
  if (!arma) return '';
  const balas = arma.balas.map((b) => balaDe(b).plural.toLowerCase()).join(' o ');
  const cal = arma.calibres.map((c) => calibreDe(c).de).join(' o ');
  const pol = arma.polvoras.length === POLVORAS.length ? 'pólvora negra o blanca' : `sólo ${polvoraDe(arma.polvoras[0]).nombre.toLowerCase()}`;
  return `${balas[0].toUpperCase()}${balas.slice(1)} ${cal} · ${pol}`;
}

const PESO = { pesado: 0.5, escopeta: 0.15, mosquete: 0.1, magnum: 0.15, granada: 0.5, cohete: 5 };

/** Objeto de inventario con munición. */
export function crearMunicion(m, cantidad = 1) {
  const v = municionValida(m);
  if (!v) return null;
  const b = balaDe(v.bala);
  const notas = [
    `Munición de armas de fuego: ${b.nombre.toLowerCase()} ${calibreDe(v.calibre).de}, ${polvoraDe(v.polvora).nombre.toLowerCase()}${v.punta ? `, ${puntaDe(v.punta).nombre}` : ''}.`,
    polvoraDe(v.polvora).regla,
    b.regla ?? '',
    v.punta ? puntaDe(v.punta).regla ?? '' : '',
    'Se destruye al dispararla.',
  ].filter(Boolean).join(' ');
  return createItem({
    name: nombreMunicion(v), quantity: Math.max(1, Math.min(99999, Math.trunc(Number(cantidad) || 1))), ref: refMunicion(v),
    cat: 'municion', weight: PESO[v.calibre] ?? 0.1, notes: notas,
  });
}

/** ¿Este objeto es munición de armas de fuego de Agarias? → la munición o null. */
export const municionDeItem = (it) => municionDeRef(it?.ref);
