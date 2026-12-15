// Biblioteca de habilidades (AgSt 2.42).
//
// Se deriva del Manual de monstruos: no hay un segundo archivo que mantener.
// Cada habilidad es una VARIANTE: mismo nombre base y misma mecánica (el texto
// sin nombres propios ni números). Dos «Regeneración» con reglas distintas son
// dos variantes distintas.
//
// Alcance (dato derivado, no oficial):
//   global    → la usan criaturas de 2 o más tipos (Resistencia mágica, Anfibio…).
//   linaje    → varias criaturas, todas del mismo tipo (Vista de diablo: infernales).
//   exclusiva → una sola criatura (el Rugido de la Androesfinge).
// Las de linaje y las exclusivas no se dan por reutilizables: al ponerlas en un
// enemigo de otro tipo la interfaz pide confirmación.
//
// Las habilidades nunca se editan en la biblioteca: el enemigo recibe una COPIA
// adaptada (nombre de la criatura, CD, ataque y modificador de daño), y el DM
// puede guardar sus propias versiones en la campaña.

import { competenciaDeVd } from './tablas.js';

export const SECCIONES = [
  { id: 'rasgos', label: 'Rasgo' },
  { id: 'acciones', label: 'Acción' },
  { id: 'reacciones', label: 'Reacción' },
  { id: 'legendarias', label: 'Acción legendaria' },
];
export const ALCANCES = [
  { id: 'global', label: 'Global', descripcion: 'La usan criaturas de varios tipos.' },
  { id: 'linaje', label: 'De linaje', descripcion: 'Propia de un tipo de criatura.' },
  { id: 'exclusiva', label: 'Exclusiva', descripcion: 'Sólo la tiene una criatura.' },
  { id: 'dm', label: 'Del DM', descripcion: 'Creada o copiada por el DM en esta campaña.' },
];
// Se arman según la criatura: no tiene sentido copiarlas sueltas.
const NO_REUTILIZABLES = new Set(['Multiataque']);

const sinTildes = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '');
const slug = (s) => sinTildes(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
const mod = (v) => Math.floor((Number(v) - 10) / 2);

/** Nombre sin la recarga, los usos o el costo: «Aliento de fuego (recarga 5-6)» → «Aliento de fuego». */
export function nombreBase(n) {
  return String(n ?? '').replace(/\s*\((recarga|\d+\/día|cuesta|solo|cuando|requiere)[^)]*\)/gi, '').trim();
}

/** Palabras con las que el texto nombra a la criatura («el xorn», «la rata»…). */
function nombresDe(c) {
  const n = String(c.nombre ?? '').split(/ \(|,/)[0].toLowerCase();
  const out = new Set([n]);
  const primera = n.split(/\s+/)[0];
  if (primera.length >= 3) out.add(primera);
  // También se nombra por su tipo o subtipo («el diablo», «el demonio», «el dragón»).
  for (const t of [c.subtipo, c.tipo]) {
    const w = String(t ?? '').toLowerCase().split(/\s+/)[0];
    if (w.length > 3) out.add(w);
  }
  return [...out].sort((a, b) => b.length - a.length);
}

/** Parecido entre dos textos ya neutralizados (Jaccard de palabras). */
function parecido(a, b) {
  const A = new Set(a.split(/[^a-zñáéíóúüxn]+/i).filter((w) => w.length > 2));
  const B = new Set(b.split(/[^a-zñáéíóúüxn]+/i).filter((w) => w.length > 2));
  let i = 0;
  for (const w of A) if (B.has(w)) i++;
  return i / Math.max(1, A.size + B.size - i);
}
const MISMA_MECANICA = 0.75;

/** Texto con la criatura y los números neutralizados, para comparar mecánicas. */
export function forma(c, texto) {
  let t = String(texto ?? '').toLowerCase();
  for (const n of nombresDe(c)) t = t.split(n).join('X');
  return t.replace(/\d+/g, 'N').replace(/\b(el|la|los|las)\s+X/g, 'X').replace(/\s+/g, ' ').trim();
}

const ETIQUETAS = [
  ['dano', /puntos de daño/i],
  ['control', /(derribad|agarrad|restringid|aturdid|paralizad|asustad|hechizad|cegad|petrific|empuj|atraíd)/i],
  ['defensa', /(resistencia|ventaja en las tiradas de salvación|inmune|reduce el daño|\bCA\b)/],
  ['movilidad', /(velocidad|teletransport|volar|vuela|excavar|trepar|salto|se mueve)/i],
  ['apoyo', /(aliad|recupera|cura)/i],
  ['sentidos', /(percepción|olfato|oído|vista|detecta)/i],
];

/**
 * Biblioteca a partir del bestiario. Devuelve una lista de variantes:
 * { id, nombre, nombreBase, seccion, alcance, tipos, linaje, criaturas: [{id,nombre,tipo}], texto, fuente, origen, etiquetas }
 */
export function bibliotecaDe(bestiario) {
  // Por nombre base y sección; dentro, se juntan los textos parecidos (misma mecánica).
  const porClave = new Map();
  for (const c of bestiario) {
    for (const s of SECCIONES) {
      for (const r of c[s.id] ?? []) {
        const nb = nombreBase(r.nombre);
        if (!nb || NO_REUTILIZABLES.has(nb)) continue;
        const k = `${s.id}|${nb.toLowerCase()}`;
        if (!porClave.has(k)) porClave.set(k, { seccion: s.id, nombreBase: nb, clusters: [] });
        const f = forma(c, r.texto);
        const g = porClave.get(k);
        const cl = g.clusters.find((x) => parecido(x.forma, f) >= MISMA_MECANICA);
        if (cl) cl.usos.push({ c, r });
        else g.clusters.push({ forma: f, usos: [{ c, r }] });
      }
    }
  }
  const grupos = [];
  for (const g of porClave.values()) for (const cl of g.clusters) grupos.push({ seccion: g.seccion, nombreBase: g.nombreBase, usos: cl.usos });
  const porNombre = new Map();
  const out = [];
  for (const g of grupos) {
    g.usos.sort((a, b) => a.c.nombre.localeCompare(b.c.nombre, 'es'));
    const ids = [...new Set(g.usos.map((u) => u.c.id))];
    const tipos = [...new Set(g.usos.map((u) => u.c.tipo))];
    const alcance = tipos.length >= 2 ? 'global' : ids.length >= 2 ? 'linaje' : 'exclusiva';
    const k = `${g.seccion}:${slug(g.nombreBase)}`;
    const n = (porNombre.get(k) ?? 0) + 1;
    porNombre.set(k, n);
    const { c, r } = g.usos[0];
    out.push({
      id: `${k}:${n}`,
      nombre: r.nombre,
      nombreBase: g.nombreBase,
      seccion: g.seccion,
      alcance,
      tipos,
      linaje: alcance === 'linaje' ? tipos[0] : null,
      criaturas: ids.map((id) => {
        const x = g.usos.find((u) => u.c.id === id).c;
        return { id, nombre: x.nombre, tipo: x.tipo };
      }),
      texto: r.texto,
      fuente: c.id,
      origen: c.origen,
      etiquetas: ETIQUETAS.filter(([, re]) => re.test(r.texto)).map(([e]) => e),
    });
  }
  // Varias variantes con el mismo nombre: se numeran para distinguirlas.
  const repetidos = new Map();
  for (const h of out) repetidos.set(`${h.seccion}|${h.nombreBase}`, (repetidos.get(`${h.seccion}|${h.nombreBase}`) ?? 0) + 1);
  for (const h of out) h.variantes = repetidos.get(`${h.seccion}|${h.nombreBase}`);
  return out.sort((a, b) => a.nombreBase.localeCompare(b.nombreBase, 'es') || b.criaturas.length - a.criaturas.length);
}

/** Filtra la biblioteca por texto, alcance, sección, tipo de criatura y origen. */
export function buscar(lista, f = {}) {
  const q = sinTildes(f.texto ?? '').toLowerCase().trim();
  return lista.filter((h) => (!q || sinTildes(`${h.nombre} ${h.texto} ${h.criaturas?.map((x) => x.nombre).join(' ') ?? ''}`).toLowerCase().includes(q))
    && (!f.alcance || f.alcance === 'todos' || h.alcance === f.alcance)
    && (!f.seccion || f.seccion === 'todas' || h.seccion === f.seccion)
    && (!f.tipo || f.tipo === 'todos' || h.tipos?.includes(f.tipo))
    && (!f.origen || f.origen === 'todos' || h.origen === f.origen));
}

/**
 * ¿Hace falta confirmar antes de dársela a este enemigo? Devuelve el motivo
 * (texto) o null. Las globales y las del DM no piden confirmación.
 */
export function advertencia(hab, enemigo) {
  if (hab.alcance === 'exclusiva') {
    const quien = hab.criaturas?.[0]?.nombre ?? 'otra criatura';
    if (hab.criaturas?.some((x) => x.id === enemigo.base?.id || x.id === enemigo.id)) return null;
    return `«${hab.nombre}» es exclusiva de ${quien}: puede depender de su cuerpo o de su historia.`;
  }
  if (hab.alcance === 'linaje' && !hab.tipos?.includes(enemigo.tipo)) {
    return `«${hab.nombre}» es propia de las criaturas de tipo ${hab.linaje}, y este enemigo es ${enemigo.tipo}.`;
  }
  return null;
}

/** Reemplaza las menciones a la criatura de origen por «la criatura». */
function generalizar(texto, fuente) {
  let t = String(texto);
  for (const n of nombresDe(fuente)) {
    const re = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    t = t.replace(new RegExp(`\\bdel ${re}\\b`, 'gi'), 'de la criatura')
      .replace(new RegExp(`\\bal ${re}\\b`, 'gi'), 'a la criatura')
      .replace(new RegExp(`\\b(el|la|los|las) ${re}\\b`, 'gi'), (m) => (m[0] === m[0].toUpperCase() ? 'La criatura' : 'la criatura'))
      .replace(new RegExp(`\\b${re}\\b`, 'gi'), 'la criatura');
  }
  return t;
}

const masAlto = (c, ks) => Math.max(...ks.map((k) => mod(c?.atributos?.[k] ?? 10)));

/**
 * Copia adaptada de una habilidad para un enemigo (ESTIMACIÓN PROPIA):
 * - las menciones a la criatura de origen pasan a «la criatura»;
 * - CD y bonos de ataque se mueven según la diferencia de competencia y de
 *   atributo entre la criatura de origen y el enemigo;
 * - en «Impacto: N (XdY+M)» se cambia M por el modificador del enemigo.
 * Los dados de daño no cambian. `fuente` es la criatura de origen (o null para
 * las del DM, que se copian tal cual).
 */
export function adaptar(hab, enemigo, fuente = null) {
  let texto = String(hab.texto ?? '');
  const notas = [];
  if (fuente) {
    texto = generalizar(texto, fuente);
    const general = texto;
    const dProf = competenciaDeVd(enemigo.vdNum ?? 0) - competenciaDeVd(fuente.vdNum ?? 0);
    const dAtq = dProf + masAlto(enemigo, ['fue', 'des']) - masAlto(fuente, ['fue', 'des']);
    const dCd = dProf + masAlto(enemigo, ['con', 'sab', 'car', 'int']) - masAlto(fuente, ['con', 'sab', 'car', 'int']);
    const mE = masAlto(enemigo, ['fue', 'des']);
    if (dAtq) texto = texto.replace(/\+(\d+) al ataque/g, (_, n) => `+${Math.max(0, Number(n) + dAtq)} al ataque`);
    if (dCd) texto = texto.replace(/CD (\d+)/g, (_, n) => `CD ${Math.max(8, Number(n) + dCd)}`);
    texto = texto.replace(/Impacto: (\d+) \((\d+)d(\d+)\s*([+-]\s*\d+)?\)/g, (_, _n, x, y) => {
      const prom = Math.max(1, Math.floor((Number(x) * (Number(y) + 1)) / 2) + mE);
      return `Impacto: ${prom} (${x}d${y}${mE ? (mE > 0 ? `+${mE}` : mE) : ''})`;
    });
    // Daño de áreas y extras («recibe 63 (18d6)», «más 7 (2d6)»): los dados se escalan
    // con la raíz de la proporción de desafío (estimación propia).
    const escala = Math.sqrt(((enemigo.vdNum ?? 0) + 1) / ((fuente.vdNum ?? 0) + 1));
    const dEsc = Math.abs(escala - 1) > 0.05;
    if (dEsc) {
      texto = texto.replace(/(recibe|más|sufre) (\d+) \((\d+)d(\d+)\)/g, (_, v, _n, x, y) => {
        const nx = Math.max(1, Math.round(Number(x) * escala));
        return `${v} ${Math.floor((nx * (Number(y) + 1)) / 2)} (${nx}d${y})`;
      });
    }
    if (texto !== general) notas.push('Números ajustados al enemigo (estimación).');
  }
  return {
    nombre: hab.nombre,
    texto,
    ajuste: true,
    habilidad: { id: hab.id, alcance: hab.alcance, desde: fuente?.id ?? null },
    ...(notas.length ? { nota: notas.join(' ') } : {}),
  };
}

/** Normaliza una habilidad propia del DM (para guardar). */
export function habilidadDm({ nombre, seccion, texto, basadaEn = null }) {
  const n = String(nombre ?? '').trim().slice(0, 80);
  const t = String(texto ?? '').trim().slice(0, 4000);
  const s = SECCIONES.some((x) => x.id === seccion) ? seccion : 'rasgos';
  if (!n || !t) return null;
  return {
    id: `dm:${slug(n) || 'habilidad'}`, nombre: n, nombreBase: nombreBase(n), seccion: s, texto: t,
    alcance: 'dm', tipos: [], criaturas: [], basadaEn,
    etiquetas: ETIQUETAS.filter(([, re]) => re.test(t)).map(([e]) => e),
  };
}
