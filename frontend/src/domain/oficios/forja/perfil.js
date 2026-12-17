/**
 * El PJ en la Forja (AgSt 1.60): rango, bonos por etapa, herramientas y taller.
 *
 * Rango inicial (decisión del usuario):
 *   - Enano (o duergar), Artífice, trasfondo o herramientas de herrero, o
 *     haberlo aprendido con un Maestro → empieza en Novato;
 *   - cualquier otro empieza «Sin formación» y llega a Novato practicando
 *     (FORJA.sinFormacion.xpNovato de experiencia).
 */
import { bonoMueble } from '../carpinteria/muebles.js';
import { FORJA } from './datos.js';
import { RANGOS, rangoDe, maestriaDe } from '../core/maestria.js';
import { origenDe } from '../core/origen.js';
import { accesoInnato } from '../core/maestros.js';
import { muescasUsables } from '../core/herramienta.js';

const SF = FORJA.sinFormacion;

/** Rango de forja → { …rango, indice (−1 Sin formación), motivo } */
export function rangoForja(character, sheet, { maestros = null, charId = null } = {}) {
  const xp = maestriaDe(character, 'forja').xp;
  const innato = accesoInnato(character, 'forja');
  const origen = origenDe(character, sheet, 'forja');
  const aprendido = charId ? maestros?.aprendidos?.[charId]?.forja : null;
  const motivo = innato?.texto ?? (origen ? `Tu historia: ${origen.fuente}.` : aprendido ? `Te enseñó ${aprendido.nombre}.` : null);
  if (motivo) return { ...rangoDe(xp), motivo };
  if (xp < SF.xpNovato) {
    return {
      id: SF.id, nombre: SF.nombre, bono: 0, especialidades: 0, texto: SF.texto, indice: -1, extra: 0, xp,
      siguiente: { ...RANGOS[0], xp: SF.xpNovato }, progreso: xp / SF.xpNovato, motivo: null,
    };
  }
  const r = rangoDe(xp - SF.xpNovato);
  return { ...r, xp, siguiente: r.siguiente ? { ...r.siguiente, xp: r.siguiente.xp + SF.xpNovato } : null, motivo: 'Aprendiste practicando.' };
}

/** ¿Lleva herramientas para este proceso? → { index, nombre, bono, muescas } o null */
export function herramientaPara(character, proceso) {
  const h = FORJA.herramientas[proceso === 'mecanismoExtra' ? 'mecanismo' : proceso];
  if (!h) return null;
  const re = new RegExp(h.patron, 'i');
  const mejor = new RegExp(h.mejor, 'i');
  let best = null;
  (character?.equipment?.items ?? []).forEach((it, index) => {
    const texto = `${it.ref ?? ''} ${it.name ?? ''}`;
    if (!re.test(texto)) return;
    const muescas = muescasUsables(it);
    if (muescas === null) return;
    const bono = mejor.test(texto) ? 1 : 0;
    if (!best || bono > best.bono || (bono === best.bono && muescas < best.muescas)) best = { index, nombre: it.name, bono, muescas };
  });
  return best;
}

/** ¿Es competente con las herramientas de este proceso? */
export function competentePara(character, sheet, proceso) {
  const h = FORJA.herramientas[proceso === 'mecanismoExtra' ? 'mecanismo' : proceso];
  if (!h) return false;
  const re = new RegExp(h.patron, 'i');
  return (sheet?.proficiencies?.herramientas ?? []).some((t) => re.test(t.name)) || re.test(String(character?.notes?.proficiencies ?? ''));
}

/** Atributo de conjuro del PJ (si lanza conjuros) o null. */
export function atributoMagia(sheet) {
  const e = sheet?.spellcasting?.entries?.[0];
  if (e) return e.ability;
  return sheet?.spellcasting?.featGranted?.ability ?? null;
}

/** Objeto del inventario que encaja con un patrón (grimorio, pergamino…) → índice o −1. */
export function objetoPara(character, patron) {
  const re = new RegExp(patron, 'i');
  return (character?.equipment?.items ?? []).findIndex((it) => (Number(it.quantity) || 0) > 0 && re.test(`${it.name ?? ''} ${it.ref ?? ''}`));
}

/** Bono encargado de un encantador contratado (no depende del PJ). PROPUESTA */
export const BONO_ENCANTADOR = 5;

/**
 * Perfil de forja. → { rango, bono(etapa, { fuente, taller }), lanzador, inspiracion }
 *   bono = atributo de la etapa + competencia con las herramientas del proceso
 *          + bono del rango + 1 si llevas las mejores herramientas.
 */
/** Bono de Juego de Manos de la ficha (o −∞ si no hay ficha). */
const juegoDeManos = (sheet) => sheet?.skills?.find((x) => x.name === 'Juego de Manos')?.bonus ?? -Infinity;

export function perfilForja(character, sheet, opts = {}) {
  const rango = rangoForja(character, sheet, opts);
  const prof = sheet?.proficiency ?? 2;
  const mod = (k) => sheet?.scores?.[k]?.modifier ?? 0;
  const lanzador = atributoMagia(sheet);
  return {
    rango,
    lanzador,
    inspiracion: character?.combat?.inspiration === true && character?.oficios?.inspiracion === true,
    /** Bono y explicación para una etapa. */
    bono(etapa, { fuente = null, taller = 'propio' } = {}) {
      const partes = [];
      let total = 0;
      if (etapa.atributo === 'magia') {
        if (fuente === 'tercero') return { total: BONO_ENCANTADOR, texto: `encantador +${BONO_ENCANTADOR}` };
        const k = fuente === 'propia' && lanzador ? lanzador : 'inteligencia';
        total += mod(k);
        partes.push(`${k.slice(0, 3).toUpperCase()} ${mod(k) >= 0 ? '+' : ''}${mod(k)}`);
      } else {
        // 2.02: Juego de Manos si es mejor que atributo + competencia con las herramientas.
        const comp = competentePara(character, sheet, etapa.proceso) ? prof : 0;
        const porOficio = mod(etapa.atributo) + comp;
        const jdm = juegoDeManos(sheet);
        if (jdm > porOficio) {
          total += jdm;
          partes.push(`Juego de Manos ${jdm >= 0 ? '+' : ''}${jdm}`);
        } else {
          total += porOficio;
          partes.push(`${etapa.atributo.slice(0, 3).toUpperCase()} ${mod(etapa.atributo) >= 0 ? '+' : ''}${mod(etapa.atributo)}`);
          if (comp) partes.push(`competencia +${prof}`);
        }
      }
      if (etapa.atributo === 'magia' && competentePara(character, sheet, etapa.proceso)) { total += prof; partes.push(`competencia +${prof}`); }
      if (rango.bono) { total += rango.bono; partes.push(`${rango.nombre} +${rango.bono}`); }
      const h = taller === 'propio' ? herramientaPara(character, etapa.proceso) : null;
      if (h?.bono) { total += h.bono; partes.push(`${h.nombre} +${h.bono}`); }
      // 2.52: banco de trabajo (no en lo mágico).
      const mueble = etapa.atributo === 'magia' ? 0 : bonoMueble(character, 'forja');
      if (mueble) { total += mueble; partes.push(`banco de trabajo +${mueble}`); }
      return { total, texto: partes.join(', ') };
    },
  };
}
