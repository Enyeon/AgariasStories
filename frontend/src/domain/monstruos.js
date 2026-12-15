// Manual de monstruos (AgSt 2.40): ordenar, filtrar y describir las criaturas
// de data/bestiario/monstruos.json. Funciones puras, sin DOM.
//
// El Valor de Desafío (VD) va de 0 a 40. Del 0 al 30 es la escala oficial de
// D&D 5e; del 31 al 40 son criaturas épicas, pensadas para personajes de nivel
// superior a 20 (decisión del DM). Las épicas no tienen PX oficiales.

export const VD_MAX = 40;
export const VD_EPICO = 30;

export const TAMANOS = ['Diminuto', 'Pequeño', 'Mediano', 'Grande', 'Enorme', 'Gargantuesco'];
export const CATEGORIAS = ['Monstruo', 'Bestia', 'PNJ'];

/** Valores de VD que se ofrecen en los filtros: 0, 1/8, 1/4, 1/2 y 1 a 40. */
export const VALORES_VD = [0, 0.125, 0.25, 0.5, ...Array.from({ length: VD_MAX }, (_, i) => i + 1)];

export const ORDENES = [
  { id: 'nombre', label: 'Nombre (A–Z)' },
  { id: 'nombre-desc', label: 'Nombre (Z–A)' },
  { id: 'vd', label: 'Desafío (0–40)' },
  { id: 'vd-desc', label: 'Desafío (40–0)' },
  { id: 'tipo', label: 'Tipo (A–Z)' },
  { id: 'tamano', label: 'Tamaño (de menor a mayor)' },
  { id: 'tamano-desc', label: 'Tamaño (de mayor a menor)' },
  { id: 'ca-desc', label: 'Clase de armadura (mayor primero)' },
  { id: 'pg-desc', label: 'Puntos de golpe (más primero)' },
];

const coll = new Intl.Collator('es', { sensitivity: 'base', numeric: true });
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** «1/4» → 0,25; «5» → 5. Devuelve null si no es un VD válido (0 a 40). */
export function vdDesdeTexto(t) {
  const s = String(t ?? '').trim();
  const m = /^(\d+)(?:\/(\d+))?$/.exec(s);
  if (!m) return null;
  const n = m[2] ? Number(m[1]) / Number(m[2]) : Number(m[1]);
  return Number.isFinite(n) && n >= 0 && n <= VD_MAX ? n : null;
}

/** 0,25 → «1/4»; 5 → «5». */
export function vdTexto(n) {
  if (n === 0.125) return '1/8';
  if (n === 0.25) return '1/4';
  if (n === 0.5) return '1/2';
  return String(n);
}

export const esEpica = (c) => (c.vdNum ?? 0) > VD_EPICO;

/** Texto del desafío para el bloque: «5 (1.800 PX)» o «32 (épica, sin PX oficiales)». */
export function desafioTexto(c) {
  const vd = c.vd ?? vdTexto(c.vdNum ?? 0);
  if (Number.isFinite(c.px)) return `${vd} (${c.px.toLocaleString('es-AR')} PX)`;
  return esEpica(c) ? `${vd} (épica, sin PX oficiales)` : vd;
}

export const modificador = (v) => Math.floor((Number(v) - 10) / 2);
export const conSigno = (n) => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);

/** Línea de tipo como en el texto original: «Infernal (demonio) Grande, Caótico malvado». */
export function lineaTipo(c) {
  const tipo = c.subtipo ? `${c.tipo} (${c.subtipo})` : c.tipo;
  return `${tipo} ${c.tamano}, ${c.alineamiento ?? ''}`;
}

const idxTam = (c) => {
  const i = TAMANOS.indexOf(c.tamano);
  return i < 0 ? TAMANOS.length : i;
};

/** Devuelve una copia ordenada. Desempata siempre por nombre. */
export function ordenar(lista, orden = 'nombre') {
  const porNombre = (a, b) => coll.compare(a.nombre, b.nombre);
  const cmp = {
    nombre: porNombre,
    'nombre-desc': (a, b) => -porNombre(a, b),
    vd: (a, b) => (a.vdNum - b.vdNum) || porNombre(a, b),
    'vd-desc': (a, b) => (b.vdNum - a.vdNum) || porNombre(a, b),
    tipo: (a, b) => coll.compare(a.tipo, b.tipo) || porNombre(a, b),
    tamano: (a, b) => (idxTam(a) - idxTam(b)) || porNombre(a, b),
    'tamano-desc': (a, b) => (idxTam(b) - idxTam(a)) || porNombre(a, b),
    'ca-desc': (a, b) => (b.ca - a.ca) || porNombre(a, b),
    'pg-desc': (a, b) => (b.pg - a.pg) || porNombre(a, b),
  }[orden] ?? porNombre;
  return [...lista].sort(cmp);
}

/** Clave de grupo para mostrar encabezados según el orden elegido (o null). */
export function grupoDe(c, orden) {
  if (orden === 'tipo') return c.tipo;
  if (orden === 'vd' || orden === 'vd-desc') return `Desafío ${vdTexto(c.vdNum)}${esEpica(c) ? ' · épica' : ''}`;
  if (orden === 'tamano' || orden === 'tamano-desc') return c.tamano;
  if (orden === 'nombre' || orden === 'nombre-desc') return norm(c.nombre).charAt(0).toUpperCase();
  return null;
}

function texto(c) {
  return norm([c.nombre, c.tipo, c.subtipo, c.tamano, c.alineamiento, c.descripcion, c.idiomas,
    ...(c.rasgos ?? []).map((r) => r.nombre), ...(c.acciones ?? []).map((r) => r.nombre)].join(' '));
}

/**
 * Filtra por texto, categoría, tipo, tamaño, origen y rango de VD.
 * Los filtros vacíos o «todos» no restringen.
 */
export function filtrar(lista, f = {}) {
  const q = norm(f.texto ?? '').trim();
  const min = Number.isFinite(f.vdMin) ? f.vdMin : 0;
  const max = Number.isFinite(f.vdMax) ? f.vdMax : VD_MAX;
  return lista.filter((c) => (!q || texto(c).includes(q))
    && (!f.categoria || f.categoria === 'todas' || c.categoria === f.categoria)
    && (!f.tipo || f.tipo === 'todos' || c.tipo === f.tipo)
    && (!f.tamano || f.tamano === 'todos' || c.tamano === f.tamano)
    && (!f.origen || f.origen === 'todos' || c.origen === f.origen)
    && c.vdNum >= min && c.vdNum <= max);
}

/** Tipos presentes con su cantidad, en orden alfabético. */
export function tiposCon(lista) {
  const m = new Map();
  for (const c of lista) m.set(c.tipo, (m.get(c.tipo) ?? 0) + 1);
  return [...m].sort((a, b) => coll.compare(a[0], b[0])).map(([tipo, n]) => ({ tipo, n }));
}
