/**
 * Estado propio del Investigador (AgSt 1.81) dentro de character.oficios.estado.investigador:
 *   ultimoDia  día del mercado en que investigó por última vez (una vez al día)
 *   diario     [{ id, dia, lugar, tipo, icono, titulo, texto, solicitud?, enviado? }]
 *              rumores, incidentes y hallazgos relevantes (las últimas 40 entradas).
 *              `solicitud`: id del hallazgo en la bandeja del DM; `enviado`: si llegó.
 */
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const int = (v, min, max, fb = min) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
};
export const DIARIO_MAX = 40;
export const TIPOS_DIARIO = Object.freeze(['rumor', 'relevante', 'incidente', 'nada']);

function entrada(e) {
  if (!isObj(e) || !TIPOS_DIARIO.includes(e.tipo)) return null;
  const out = {
    id: str(e.id, 60) || `d${Math.random().toString(36).slice(2, 10)}`,
    dia: int(e.dia, 0, 100_000, 0),
    lugar: str(e.lugar, 120),
    tipo: e.tipo,
    icono: str(e.icono, 8),
    titulo: str(e.titulo, 80),
    texto: str(e.texto, 300),
  };
  if (e.tipo === 'relevante') {
    if (typeof e.solicitud === 'string' && /^[\w:.-]{1,120}$/.test(e.solicitud)) out.solicitud = e.solicitud;
    out.enviado = e.enviado === true;
    if (typeof e.clase === 'string' && /^[a-z]{1,20}$/.test(e.clase)) out.clase = e.clase;
  }
  return out;
}

export function normalizarInvestigador(raw) {
  const e = isObj(raw) ? raw : {};
  return {
    ultimoDia: int(e.ultimoDia, 0, 100_000, 0),
    diario: (Array.isArray(e.diario) ? e.diario : []).map(entrada).filter(Boolean).slice(0, DIARIO_MAX),
  };
}
