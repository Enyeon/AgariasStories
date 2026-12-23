// Misiones de una campaña (AgSt 2.69): textos y reglas puras.
//
// Quién ve qué lo decide el servidor (missions_list en
// supabase/migrations/20261223000000_misiones_partes.sql). Aquí sólo se
// ordena y se valida lo que el DM escribe antes de enviarlo.

export const CATEGORIAS = {
  personal: { icon: '👤', label: 'Personales', uno: 'Personal', destino: 'pc', ayuda: 'Para uno o varios personajes concretos.' },
  grupal: { icon: '👥', label: 'Grupales', uno: 'Grupal', destino: 'grupo', ayuda: 'Para los grupos de Personajes: la ven quienes estén en el grupo en cada momento.' },
  gremial: { icon: '🛡️', label: 'Gremiales', uno: 'Gremial', destino: 'alianza', ayuda: 'Para Alianzas: la ven sus miembros actuales.' },
  general: { icon: '🌍', label: 'Generales', uno: 'General', destino: null, ayuda: 'Para toda la campaña.' },
};
export const ORDEN_CATEGORIAS = ['personal', 'grupal', 'gremial', 'general'];

export const TIPOS = {
  mision: { icon: '🧭', label: 'Misión' },
  objetivo: { icon: '🗝️', label: 'Objetivo secreto' },
  encargo: { icon: '📦', label: 'Encargo especial' },
  evento: { icon: '✨', label: 'Evento exclusivo' },
};

export const ESTADOS = {
  disponible: { icon: '📋', label: 'Disponible', badge: '' },
  en_curso: { icon: '⏳', label: 'En curso', badge: 'badge--accent' },
  completada: { icon: '✅', label: 'Completada', badge: 'badge--success' },
  fallida: { icon: '❌', label: 'Fallida', badge: 'badge--warning' },
};

export const LIMITES = { titulo: 120, resumen: 4000, recompensa: 1000, notas: 4000, objetivo: 200, objetivos: 30, destinos: 50 };

/** Las misiones repartidas por categoría, en el orden de la pestaña. */
export function porCategoria(misiones = []) {
  const out = Object.fromEntries(ORDEN_CATEGORIAS.map((c) => [c, []]));
  for (const m of misiones) (out[m.category] ?? out.general).push(m);
  return out;
}

/** ¿Está abierta (disponible o en curso)? */
export const abierta = (m) => m.status === 'disponible' || m.status === 'en_curso';

/** Progreso de los objetivos: { hechos, total }. */
export function progreso(m) {
  const objs = Array.isArray(m?.objectives) ? m.objectives : [];
  return { hechos: objs.filter((o) => o.done).length, total: objs.length };
}

/** Objetivos escritos uno por línea («[x] texto» = cumplido) → [{ id, text, done }]. */
export function objetivosDeTexto(texto = '', previos = []) {
  const lineas = String(texto).split('\n').map((l) => l.trim()).filter(Boolean).slice(0, LIMITES.objetivos);
  return lineas.map((l, i) => {
    const m = /^\[( |x|X)\]\s*(.*)$/.exec(l);
    const text = (m ? m[2] : l).slice(0, LIMITES.objetivo).trim() || 'Objetivo';
    const prev = previos.find((p) => p.text === text);
    return { id: prev?.id ?? `o${i + 1}`, text, done: m ? m[1].toLowerCase() === 'x' : Boolean(prev?.done) };
  });
}

/** Lo inverso: [{ text, done }] → texto para editar. */
export const textoDeObjetivos = (objs = []) => objs.map((o) => `[${o.done ? 'x' : ' '}] ${o.text}`).join('\n');

/**
 * Comprueba y limpia una misión antes de enviarla. → { ok, mision } | { ok: false, error }
 * Los destinatarios tienen que ser del tipo de la categoría (el servidor lo vuelve a comprobar).
 */
export function validarMision(m) {
  const cat = CATEGORIAS[m?.category];
  if (!cat) return { ok: false, error: 'Elige una categoría.' };
  const title = String(m.title ?? '').replace(/\s+/g, ' ').trim();
  if (!title) return { ok: false, error: 'La misión necesita un título.' };
  if (title.length > LIMITES.titulo) return { ok: false, error: `El título admite ${LIMITES.titulo} caracteres.` };
  const targets = cat.destino ? [...new Map((m.targets ?? []).filter((t) => t?.kind === cat.destino && t.id).map((t) => [t.id, { kind: t.kind, id: t.id }])).values()] : [];
  if (cat.destino && !targets.length) {
    return { ok: false, error: { pc: 'Elige al menos un personaje.', grupo: 'Elige al menos un grupo.', alianza: 'Elige al menos una Alianza.' }[cat.destino] };
  }
  if (targets.length > LIMITES.destinos) return { ok: false, error: 'Demasiados destinatarios.' };
  return {
    ok: true,
    mision: {
      missionId: m.missionId ?? null,
      category: m.category,
      kind: TIPOS[m.kind] ? m.kind : 'mision',
      title,
      summary: String(m.summary ?? '').slice(0, LIMITES.resumen),
      objectives: (m.objectives ?? []).slice(0, LIMITES.objetivos),
      reward: String(m.reward ?? '').slice(0, LIMITES.recompensa),
      status: ESTADOS[m.status] ? m.status : 'disponible',
      hidden: Boolean(m.hidden),
      dmNotes: String(m.dmNotes ?? '').slice(0, LIMITES.notas),
      targets,
    },
  };
}
