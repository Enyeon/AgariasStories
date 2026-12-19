/**
 * Cultivar Yo: el huerto del PJ. Las parcelas crecen con los DÍAS del mercado
 * (los mismos de la Tienda): al pasar el día, cada planta sembrada crece un
 * día, pierde salud si nadie la regó y puede sufrir (o disfrutar) un evento.
 *
 * Cada acción del jugador gasta 1 hora de su jornada:
 *   sembrar · regar (todo el huerto) · desbrozar · abonar · tratar plaga ·
 *   cosechar · limpiar (una planta marchita)
 *
 * Todo es puro y con semilla (parcela + día): recargar no cambia nada.
 *
 * 2.64: COLUMNAS DE GOTEO (desde el rango Oficial). Se instalan en una
 * parcela libre y se quedan: multiplican la cosecha de las plantas pequeñas
 * (×2; la triple, ×3), el cántaro riega solo 2 días y no sale maleza.
 */
import { dados, pruebaPj } from '../core/dados.js';
import { AGRICULTURA as A, tierra as tierraDe, cultivo as cultivoDe } from './datos.js';
import { necesitaRiego, tieneMaleza, MEDIOS } from './semillas.js';
import { RANGOS } from '../core/maestria.js';

const SALUD_MAX = A.salud.max;
const FACTOR_SALUD = [0, 0.4, 0.6, 0.8, 1, 1];
const LOG_MAX = 30;

export const parcelaVacia = (id) => ({
  id, cultivo: null, plantado: null, crecimiento: 0, salud: SALUD_MAX, maleza: 0, plaga: false,
  abonada: false, regado: null, bonoRend: 0, bonoCosecha: 0, evento: null, medio: 'tierra', riego: true, torre: 0,
});
/** La parcela vacía, pero con su columna de goteo (si tenía). */
const vaciar = (p) => ({ ...parcelaVacia(p.id), torre: p.torre ?? 0 });

// ── Columnas de goteo ─────────────────────────────────────────────────────
const T = A.torre;
/** Datos del nivel de columna (1 o 2), o null. */
export const torreDe = (nivel) => T.niveles.find((x) => x.nivel === nivel) ?? null;
/** ¿Se puede sembrar este cultivo en una columna? */
export function aptoTorre(cultivoId) {
  const c = cultivoDe(cultivoId);
  if (!c) return false;
  return T.aptos.includes(cultivoId) || (Boolean(c.propio) && T.tiposPropios.includes(c.categoria));
}
/** ¿Está regada para el día `dia`? (el cántaro de una columna aguanta `riegoDias`) */
export const regadaEl = (p, dia) => p.regado != null && (p.torre ? dia - p.regado < T.riegoDias && dia >= p.regado : p.regado === dia);
/** Multiplicador de la cosecha. */
export const multTorre = (p) => (p?.torre && aptoTorre(p.cultivo) ? torreDe(p.torre)?.mult ?? 1 : 1);

/** El huerto con tantas parcelas como permita el PJ (nunca borra las sembradas). */
export function huertoDe(estado, pj, dia) {
  const h = { dia: estado?.dia ?? dia, parcelas: [...(estado?.parcelas ?? [])], log: [...(estado?.log ?? [])] };
  for (let i = h.parcelas.length; i < pj.parcelas; i += 1) h.parcelas.push(parcelaVacia(`p${i + 1}`));
  return h;
}

/** Fase de una parcela: vacia | semilla | brote | creciendo | madura | marchita */
export function faseDe(p) {
  if (!p.cultivo) return 'vacia';
  if (p.salud <= 0) return 'marchita';
  const c = cultivoDe(p.cultivo);
  const r = c ? p.crecimiento / c.dias : 0;
  return r >= 1 ? 'madura' : r >= 0.5 ? 'creciendo' : p.crecimiento > 0 ? 'brote' : 'semilla';
}

/**
 * Hace pasar los días que faltan hasta `dia` → { huerto, novedades: [texto] }.
 * Al cruzar la noche de d a d+1 cuenta si la parcela se regó el día d.
 */
export function avanzar(huerto, dia) {
  const h = structuredClone(huerto);
  const novedades = [];
  const desde = h.dia ?? dia;
  const hasta = Math.min(dia, desde + 30); // como mucho un mes de golpe
  for (let d = desde; d < hasta; d += 1) {
    h.parcelas = h.parcelas.map((p) => {
      if (!p.cultivo || p.salud <= 0) return p;
      const c = cultivoDe(p.cultivo);
      const t = tierraDe(c?.tierra);
      if (!c || !t) return p;
      if ((p.crecimiento ?? 0) >= c.dias) return p; // madura: espera la cosecha
      const q = { ...p, evento: null };
      const r = dados('huerto', p.id, p.plantado ?? 0, d);
      const ev = r.d(6) <= t.riesgo + 1 ? A.eventos[r.d(8) - 1] : null;
      let regada = regadaEl(q, d) || !necesitaRiego(q);
      if (ev?.id === 'lluvia') regada = true;
      if (!regada) q.salud -= ev?.id === 'sequia' ? 2 : 1;
      if (q.plaga) q.salud -= 1;
      if (ev) {
        q.evento = ev.id;
        if (ev.id === 'plaga') q.plaga = true;
        if (ev.id === 'maleza' && tieneMaleza(q) && !q.torre) q.maleza = Math.min(3, q.maleza + 1);
        if (ev.id === 'helada' && !t.invernadero) q.salud -= 1;
        if (ev.id === 'bichos') q.bonoRend -= 1;
        if (ev.id === 'polinizadores') q.bonoRend += 1;
        if (ev.id === 'sol') q.bonoCosecha += 1;
      }
      q.salud = Math.max(0, Math.min(SALUD_MAX, q.salud));
      if (q.salud > 0) q.crecimiento += 1;
      const nombre = c.nombre;
      if (q.salud <= 0) novedades.push({ dia: d + 1, texto: `🥀 ${nombre} (${p.id.slice(1)}) se marchitó.`, malo: true });
      else if (ev && ev.id !== 'lluvia') novedades.push({ dia: d + 1, texto: `${ev.bueno ? '🌼' : '⚠️'} ${nombre} (${p.id.slice(1)}): ${ev.nombre.toLowerCase()}.`, malo: !ev.bueno, bueno: ev.bueno });
      if (q.crecimiento >= c.dias && q.salud > 0) novedades.push({ dia: d + 1, texto: `🌾 ${nombre} (${p.id.slice(1)}) está lista para cosechar.`, bueno: true });
      return q;
    });
  }
  h.dia = Math.max(desde, dia);
  if (novedades.length) h.log = [...novedades.reverse(), ...h.log].slice(0, LOG_MAX);
  return { huerto: h, novedades };
}

/** Acciones posibles sobre una parcela (o el huerto) → { accion: { ok, razon, horas } } */
export function accionesDe(h, i, pj, { dia, horasLibres }) {
  const p = h.parcelas[i];
  const f = p ? faseDe(p) : null;
  const horaRegar = pj.esp.has('riego') ? 0 : 1;
  const sin = (n) => (horasLibres < n ? 'No te quedan horas hoy.' : '');
  const plantadas = h.parcelas.filter((x) => x.cultivo && x.salud > 0 && x.crecimiento < (cultivoDe(x.cultivo)?.dias ?? 0));
  const porRegar = plantadas.filter((x) => x.regado !== dia && necesitaRiego(x));
  const sig = torreDe((p?.torre ?? 0) + 1);
  const motivoTorre = f !== 'vacia' ? 'Sólo en una parcela libre.' : !sig ? 'Ya tiene la mejor columna.' : (pj.rango?.indice ?? 0) < sig.rango ? `Desde el rango ${RANGOS[sig.rango]?.nombre ?? sig.rango}.` : pj.dineroCp < sig.precioCp ? 'No te alcanza el dinero.' : sin(1);
  return {
    regar: { ok: porRegar.length > 0 && !sin(horaRegar), razon: !porRegar.length ? 'Todo regado (o nada que regar).' : sin(horaRegar), horas: horaRegar },
    sembrar: { ok: f === 'vacia' && !sin(1), razon: f !== 'vacia' ? 'La parcela no está libre.' : sin(1), horas: 1 },
    desbrozar: { ok: Boolean(p?.cultivo) && p.maleza > 0 && f !== 'marchita' && !sin(1), razon: !p?.maleza ? 'Sin maleza.' : sin(1), horas: 1 },
    abonar: { ok: Boolean(p?.cultivo) && !p.abonada && !['marchita', 'madura'].includes(f) && !sin(1), razon: p?.abonada ? 'Ya está abonada.' : sin(1), horas: 1 },
    tratar: { ok: Boolean(p?.plaga) && f !== 'marchita' && !sin(1), razon: !p?.plaga ? 'Sin plaga.' : sin(1), horas: 1 },
    cosechar: { ok: f === 'madura' && !sin(1), razon: f !== 'madura' ? 'Aún no está madura.' : sin(1), horas: 1 },
    limpiar: { ok: f === 'marchita' && !sin(1), razon: f !== 'marchita' ? '' : sin(1), horas: 1 },
    torre: { ok: !motivoTorre, razon: motivoTorre, horas: 1, siguiente: sig },
    quitarTorre: { ok: f === 'vacia' && Boolean(p?.torre) && !sin(1), razon: !p?.torre ? 'No tiene columna.' : f !== 'vacia' ? 'Sólo en una parcela libre.' : sin(1), horas: 1 },
  };
}

/** Precio de abonar una parcela (pc). */
export const precioAbono = (p) => A.abono.precioCpPorTierra * (tierraDe(cultivoDe(p?.cultivo)?.tierra)?.n ?? 1);

/**
 * Una acción → { huerto, horas, gastoCp, log, tirada?, cosecha? } o { error }.
 * `cosecha` = { lotes, xp, calidad, tirada } cuando se cosecha.
 */
export function trabajar(huerto, accion, i, pj, { dia, horasLibres, agotado = false, cultivoId = null, cuidado = null, seed = '' }) {
  const acc = accionesDe(huerto, i, pj, { dia, horasLibres })[accion];
  if (!acc?.ok) return { error: acc?.razon || 'No se puede.' };
  const h = structuredClone(huerto);
  const p = h.parcelas[i];
  const out = { huerto: h, horas: acc.horas, gastoCp: 0, log: '' };
  const r = dados(seed, 'huerto', accion, p?.id ?? 'todo', dia, p?.plantado ?? 0);
  switch (accion) {
    case 'regar': {
      let n = 0;
      h.parcelas = h.parcelas.map((x) => {
        if (!x.cultivo || x.salud <= 0 || x.regado === dia || !necesitaRiego(x)) return x;
        n += 1;
        return { ...x, regado: dia };
      });
      out.log = `💧 Riegas ${n} ${n === 1 ? 'parcela' : 'parcelas'}.`;
      break;
    }
    case 'sembrar': {
      const c = cultivoDe(cultivoId);
      if (!c) return { error: 'Elige qué sembrar.' };
      if (p.torre && !aptoTorre(cultivoId)) return { error: `${c.nombre} no cabe en la columna de goteo: sólo plantas pequeñas (lechuga, cebolla, fresas, hierbas…).` };
      // Las semillas propias salen del inventario (no se pagan) y traen su cuidado.
      if (!c.propio && pj.dineroCp < c.semillaCp) return { error: 'No te alcanza para las semillas.' };
      const medio = c.propio && Object.hasOwn(MEDIOS, cuidado?.medio) ? cuidado.medio : 'tierra';
      const riego = !c.propio || cuidado?.riego !== false;
      h.parcelas[i] = { ...vaciar(p), cultivo: cultivoId, plantado: dia, regado: dia, medio, riego };
      out.gastoCp = c.propio ? 0 : c.semillaCp;
      out.semillaPropia = Boolean(c.propio);
      out.log = `🌱 Siembras ${c.nombre.toLowerCase()} en la parcela ${p.id.slice(1)}${necesitaRiego(h.parcelas[i]) ? ' (y la riegas)' : ''}.`;
      break;
    }
    case 'desbrozar':
      h.parcelas[i] = { ...p, maleza: 0 };
      out.log = `🌿 Quitas la maleza de la parcela ${p.id.slice(1)}.`;
      break;
    case 'abonar': {
      const precio = precioAbono(p);
      if (pj.dineroCp < precio) return { error: 'No te alcanza para el abono.' };
      h.parcelas[i] = { ...p, abonada: true };
      out.gastoCp = precio;
      out.log = `🪣 Abonas la parcela ${p.id.slice(1)}: más cosecha y mejor calidad.`;
      break;
    }
    case 'tratar': {
      const t = pruebaPj(r, pj, out, pj.cuidado.valor, tierraDe(cultivoDe(p.cultivo).tierra).cd, { ventaja: pj.ventajaPlagas, desventaja: agotado });
      out.tirada = t;
      if (t.exito) { h.parcelas[i] = { ...p, plaga: false }; out.log = `🐛 Acabas con la plaga de la parcela ${p.id.slice(1)} (${pj.cuidado.fuente}).`; }
      else out.log = `🐛 La plaga resiste en la parcela ${p.id.slice(1)}: vuelve a intentarlo.`;
      break;
    }
    case 'limpiar':
      h.parcelas[i] = vaciar(p);
      out.log = `🧹 Arrancas la planta marchita de la parcela ${p.id.slice(1)}.`;
      break;
    case 'cosechar': {
      const c = cultivoDe(p.cultivo);
      const t0 = tierraDe(c.tierra);
      const t = pruebaPj(r, pj, out, pj.B + pj.herramienta.bono + p.bonoCosecha + (p.abonada ? 1 : 0), t0.cd, {
        ventaja: pj.ventajaCosecha || (pj.esp.has('herbolario') && c.categoria === 'hierba'), desventaja: agotado,
      });
      const cal = (t.natural === 20 && p.salud >= 4) || (t.margen >= 10 && p.salud >= SALUD_MAX && p.abonada) ? 'excepcional'
        : t.margen >= 5 ? 'fina' : t.exito ? 'comun' : 'pobre';
      const extra = (p.abonada ? 1 : 0) + (pj.esp.has('injertador') ? 1 : 0) + (pj.afinidades.some((a) => (a.rendimientoTierras ?? []).includes(t0.id)) ? 1 : 0);
      const flojo = t0.n > pj.nivel ? 0.5 : 1;
      const n = Math.max(1, Math.round((c.rendimiento + p.bonoRend + extra - p.maleza) * FACTOR_SALUD[p.salud] * flojo * multTorre(p)));
      const xp = A.xp.cosechaBase + A.xp.cosechaPorTierra * t0.n + (cal === 'excepcional' ? A.xp.premiada : 0);
      h.parcelas[i] = vaciar(p);
      out.tirada = t;
      // Pifia al cosechar: los aperos ganan una muesca.
      if (t.natural === 1 && pj.herramienta.id !== 'improvisada') out.muescas = 1;
      out.cosecha = { lotes: [{ recurso: p.cultivo, calidad: cal, n }], xp, calidad: cal, tierra: t0.id, flojo: flojo < 1 };
      out.log = `🧺 Cosechas ${n} ${n === 1 ? 'medida' : 'medidas'} de ${c.nombre.toLowerCase()} (${A.calidades[cal].nombre})${multTorre(p) > 1 ? ` gracias a la ${torreDe(p.torre).nombre.toLowerCase()}` : ''}.`;
      break;
    }
    case 'torre': {
      const sig = acc.siguiente;
      h.parcelas[i] = { ...p, torre: sig.nivel };
      out.gastoCp = sig.precioCp;
      out.log = `🪴 ${p.torre ? 'Mejoras' : 'Instalas'} la ${sig.nombre.toLowerCase()} en la parcela ${p.id.slice(1)}.`;
      break;
    }
    case 'quitarTorre':
      h.parcelas[i] = { ...p, torre: 0 };
      out.log = `🧱 Desmontas la columna de goteo de la parcela ${p.id.slice(1)}.`;
      break;
    default: return { error: 'Acción desconocida.' };
  }
  h.log = [{ dia, texto: out.log, bueno: accion === 'cosechar' }, ...h.log].slice(0, LOG_MAX);
  return out;
}

/** Cuántos días le faltan a una parcela. */
export const diasParaCosecha = (p) => Math.max(0, (cultivoDe(p?.cultivo)?.dias ?? 0) - (p?.crecimiento ?? 0));
