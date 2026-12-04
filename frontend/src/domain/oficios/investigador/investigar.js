/**
 * Un día de investigación (AgSt 1.81). Una tirada de Investigación o
 * Percepción contra la CD del lugar:
 *   1 natural  → incidente (trampa, te pillan, pierdes el rastro)
 *   fallo      → nada
 *   éxito      → algo irrelevante: chatarra o curiosidad que se vende (1–3 en
 *                1d6) o un rumor (4–6)
 *   relevante  → 20 natural (o el «ojo» de la especialidad), o éxito por 5 o
 *                más y 5–6 en 1d6: un mapa, un material raro, una entrada o
 *                una pista. Va a la bandeja del DM, que decide qué es.
 * Determinista con la semilla.
 */
import CFG from '../../../data/oficios/investigador.json';
import { dados, pruebaPj } from '../core/dados.js';

const en = (v, [a, b]) => v >= a && v <= b;
// «de el camino» → «del camino», «a el» → «al».
const rellenar = (t, lugar) => t.replaceAll('{lugar}', lugar).replace(/\b([Dd]e|[Aa]) el /g, (_, p) => `${p}l `);

/**
 * → { tirada, banda, lotes, rumor, relevante, incidente, dano, xp, eventos, inspUsada }
 *   banda: 'incidente' | 'fallo' | 'exito' | 'relevante'
 */
export function investigar({ pj, habilidad, lugar, seed, practica = false }) {
  const h = pj.habilidades[habilidad] ?? pj.habilidades[pj.mejor];
  const r = dados(seed, 'investigar');
  const marca = {};
  const t = pruebaPj(r, practica ? { ...pj, inspiracion: false } : pj, marca, h.valor, lugar.cd, { ventaja: h.ventaja });
  const sitio = lugar.sitio ?? lugar.nombre;
  const out = { tirada: t, banda: 'fallo', lotes: [], rumor: null, relevante: null, incidente: null, dano: 0, xp: 0, eventos: [], inspUsada: Boolean(marca.inspUsada) };

  if (t.natural === 1) {
    const inc = r.pick(CFG.incidentes);
    out.banda = 'incidente';
    out.incidente = { id: inc.id, nombre: inc.nombre, texto: inc.texto };
    if (inc.dano && !pj.efectos.sinDano) out.dano = r.roll(inc.dano) * lugar.n;
    out.eventos.push({ tipo: 'incidente', texto: `⚠️ ${inc.nombre}: ${inc.texto}${out.dano ? ` (−${out.dano} PG)` : pj.efectos.sinDano && inc.dano ? ' Tu cautela te salva.' : ''}`, malo: true });
    out.xp = practica ? 0 : CFG.xp.fallo;
    return out;
  }
  if (!t.exito) {
    out.eventos.push({ tipo: 'nada', texto: 'No encuentras nada que valga la pena.' });
    out.xp = practica ? 0 : CFG.xp.fallo;
    return out;
  }

  out.banda = 'exito';
  // Lo irrelevante.
  const d6 = r.d(6);
  if (en(d6, CFG.tabla.chatarra)) {
    const id = pesado(r, lugar.lista);
    const n = r.d(2) + pj.efectos.extra;
    out.lotes.push({ recurso: id, calidad: 'comun', n });
  }
  if (en(d6, CFG.tabla.rumor) || pj.efectos.rumorSiempre) {
    out.rumor = rellenar(r.pick(CFG.rumores), sitio);
    out.eventos.push({ tipo: 'rumor', texto: `🗣️ Rumor (puede ser falso): ${out.rumor}` });
  }
  // Lo relevante.
  const rel = CFG.tabla.relevante;
  const natural = t.natural >= pj.efectos.ojo;
  if (natural || (t.margen >= rel.margen && r.d(6) >= rel.d6)) {
    const clase = r.pick(Object.keys(CFG.relevantes));
    const def = CFG.relevantes[clase];
    out.banda = 'relevante';
    out.relevante = { clase, nombre: def.nombre, icono: def.icono, texto: rellenar(r.pick(def.textos), sitio) };
    out.eventos.push({ tipo: 'relevante', texto: `${def.icono} ${def.nombre}: ${out.relevante.texto} El DM decidirá qué es en realidad.`, bueno: true });
  }
  out.xp = practica ? 0 : CFG.xp.exito + CFG.xp.porNivel * lugar.n + (out.relevante ? CFG.xp.relevante : 0);
  return out;
}

function pesado(r, lista) {
  const total = lista.reduce((t, [, p]) => t + p, 0);
  let x = r.d(total);
  for (const [id, p] of lista) { x -= p; if (x <= 0) return id; }
  return lista[0][0];
}

/** ¿Ya investigó hoy? */
export const yaInvestigo = (character, dia) => (character?.oficios?.estado?.investigador?.ultimoDia ?? 0) === dia;

/** Nueva entrada del diario a partir de un resultado. */
export function entradaDiario(res, { dia, lugar, id }) {
  if (res.relevante) return { id, dia, lugar, tipo: 'relevante', clase: res.relevante.clase, icono: res.relevante.icono, titulo: res.relevante.nombre, texto: res.relevante.texto, enviado: false };
  if (res.rumor) return { id, dia, lugar, tipo: 'rumor', icono: '🗣️', titulo: 'Rumor', texto: res.rumor };
  if (res.incidente) return { id, dia, lugar, tipo: 'incidente', icono: '⚠️', titulo: res.incidente.nombre, texto: res.incidente.texto };
  return null;
}
