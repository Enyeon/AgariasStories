/**
 * Forja (AgSt 1.60): datos y vocabulario.
 *
 * La Forja no tiene una lista cerrada de recetas: un objeto es una FORMA
 * (gafas, botas, espada…) con PARTES hechas de MATERIALES, COMPONENTES
 * (mecanismos, gemas…) y EFECTOS. Las formas salen de forja-formas.json y,
 * además, de las armas, la munición, las armaduras y los escudos del
 * catálogo de la Tienda (así «fabricar algo como una alabarda» funciona solo).
 */
import F from '../../../data/oficios/forja.json';
import V from '../../../data/oficios/forja-formas.json';
import M from '../../../data/oficios/forja-materiales.json';
import ITEMS from '../../../data/shop/items.json';
import { DEF as MINERIA } from '../mineria/datos.js';
import { DEF as CAZA } from '../caza/datos.js';
import { DEF as GANADERO } from '../ganadero/datos.js';
import { crearDef } from '../faena/datos.js';
import LENADOR from '../../../data/oficios/lenador.json';
import CANTERA from '../../../data/oficios/cantera.json';
import { todasLasArmas, familiaDe, textoMunicion, reglasDe } from '../../armas-fuego.js';

export const FORJA = F;
export const CATEGORIAS = V.categorias;
export const GENERICAS = V.genericas;
export const DANOS = V.danos;
export const CONDICIONES = V.condiciones;

/** Texto normalizado para comparar: minúsculas, sin tildes, sólo letras, números y «+». */
export const norm = (t) => String(t ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9+ ]+/g, ' ').replace(/\s+/g, ' ').trim();

// ── Materiales ─────────────────────────────────────────────────────────

/** Definiciones de los oficios que dan materiales (valor y nombre de cada recurso). */
export const FUENTES = Object.freeze({ mineria: MINERIA, caza: CAZA, lenador: crearDef(LENADOR), cantera: crearDef(CANTERA), ganadero: GANADERO });
export const CALIDADES_MAT = ['pobre', 'comun', 'fina', 'excepcional'];
export const NOMBRE_CALIDAD = { pobre: 'Pobre', comun: 'Común', fina: 'Fina', excepcional: 'Excepcional' };

export const MATERIALES = Object.freeze(M.materiales.map((m) => {
  const def = FUENTES[m.oficio];
  return Object.freeze({
    ...m,
    id: `${m.oficio}:${m.recurso}`,
    nombre: m.nombre ?? def?.nombreDe(m.recurso) ?? m.recurso,
    claves: (m.claves ?? []).map(norm),
    /** Valor de una unidad en pc según su calidad. */
    valorCp: (cal = 'comun') => def?.valorCp(m.recurso, cal) ?? 0,
  });
}));
const MAT = new Map(MATERIALES.map((m) => [m.id, m]));
export const materialDe = (id) => MAT.get(id) ?? null;

/** Qué tipos de material admite una parte. */
// 1.99: el cuerpo de un molde puede ser de arcilla, piedra o metal (de eso sale su durabilidad).
export const COMPAT = { metal: ['metal'], madera: ['madera', 'hueso'], cuero: ['cuero'], cristal: ['cristal'], gema: ['gema', 'cristal'], hueso: ['hueso', 'madera'], piedra: ['piedra', 'metal'], arcilla: ['arcilla'], molde: ['arcilla', 'piedra', 'metal'] };
// 2.47: las armas más fuertes piden metal duro (dureza 4 o más: cromita, cobalto, wolframita,
// hierro rúnico, adamantium) o metal raro (wolframita, hierro rúnico, mithril, adamantium).
const EXIGENTES = {
  'metal-duro': (m) => m.tipo === 'metal' && m.dureza >= 4,
  'metal-raro': (m) => m.tipo === 'metal' && m.pc >= 2,
  // El bol de la pólvora blanca: piedra que el ácido no come.
  'piedra-noble': (m) => m.tipo === 'piedra' && m.pc >= 1,
};
export const materialesPara = (tipo) => MATERIALES.filter((m) => (EXIGENTES[tipo] ? EXIGENTES[tipo](m) : (COMPAT[tipo] ?? [tipo]).includes(m.tipo)));
/** Nombre de lo que pide una parte («metal duro», «madera»…). */
export const nombreTipoParte = (tipo) => ({ 'metal-duro': 'metal duro (cromita, cobalto, wolframita, hierro rúnico o adamantium)', 'metal-raro': 'metal raro (wolframita, hierro rúnico, mithril o adamantium)', 'piedra-noble': 'piedra noble (mármol, alabastro, obsidiana, pórfido…)' }[tipo] ?? tipo);
/** El material por defecto de un tipo: el primero que se puede comprar. */
export const materialPorDefecto = (tipo) => materialesPara(tipo).find((m) => m.compra) ?? materialesPara(tipo)[0] ?? null;
export const COMBUSTIBLE = M.combustible;

// ── Formas ─────────────────────────────────────────────────────────────

const MUNICION = /^(flechas|virotes|balas|agujas|dardo)/;
const TALLA = new Set(['baston', 'clava', 'gran-clava', 'arco-corto', 'arco-largo', 'jabalina', 'escudo-madera']);
const MECANISMO = new Set(['ballesta-ligera', 'ballesta-de-mano', 'ballesta-pesada', 'pistola', 'mosquete']);
const CUERO = new Set(['honda', 'latigo', 'armadura-acolchada', 'armadura-cuero', 'armadura-cuero-tachonado', 'armadura-pieles']);
const SIN_FORJA = new Set(['red', 'cerbatana']);

function pcArma(it) {
  if (MECANISMO.has(it.id) && it.price >= 20000) return 9;
  const p = it.price;
  return p < 100 ? 3 : p <= 1000 ? 5 : p <= 2500 ? 6 : 7;
}
function pcArmadura(it) {
  if (it.id.startsWith('escudo')) return it.price <= 500 ? 4 : it.price <= 1000 ? 5 : 8;
  const p = it.price;
  return p <= 1000 ? 6 : p <= 5000 ? 8 : p <= 20000 ? 10 : p <= 75000 ? 12 : 14;
}

/** Formas sacadas del catálogo de la Tienda (armas, munición, armaduras, escudos). */
function formasDelCatalogo() {
  const out = [];
  for (const it of ITEMS.items) {
    if (it.category !== 'armas' && it.category !== 'armaduras') continue;
    if (SIN_FORJA.has(it.id)) continue;
    const nombre = it.name;
    const base = norm(nombre.replace(/\(.*?\)/g, ''));
    const peso = Number(it.weight) || 1;
    const sinonimos = [...new Set([norm(nombre), base])];
    if (it.category === 'armas' && (MUNICION.test(it.id) || !it.props)) {
      const cantidad = Number(/\((\d+)\)/.exec(nombre)?.[1]) || 1;
      out.push({ id: it.id, nombre, sinonimos, categoria: 'municion', pc: it.price > 1000 ? 3 : 1, proceso: 'forjado', cantidad, peso, base: it.id,
        partes: [{ id: 'puntas', nombre: 'Puntas', tipo: 'metal', n: 1 }, ...(it.id.includes('bala') ? [] : [{ id: 'astiles', nombre: 'Astiles', tipo: 'madera', n: 1 }])] });
      continue;
    }
    if (it.category === 'armas') {
      const proceso = TALLA.has(it.id) ? 'talla' : MECANISMO.has(it.id) ? 'mecanismo' : CUERO.has(it.id) ? 'cuero' : 'forjado';
      const n = Math.max(1, Math.ceil(peso / 3));
      const partes = proceso === 'talla' ? [{ id: 'cuerpo', nombre: 'Cuerpo', tipo: 'madera', n }, ...(it.id.startsWith('arco') ? [{ id: 'cuerda', nombre: 'Cuerda y empuñadura', tipo: 'cuero', n: 1 }] : [])]
        : proceso === 'cuero' ? [{ id: 'cuerpo', nombre: 'Cuerpo', tipo: 'cuero', n: 1 }]
        : proceso === 'mecanismo' ? [{ id: 'mecanismo', nombre: 'Mecanismo', tipo: 'metal', n }, { id: 'culata', nombre: 'Culata', tipo: 'madera', n: 1 }]
        : [{ id: 'hoja', nombre: 'Hoja o cabeza', tipo: 'metal', n }, { id: 'empunadura', nombre: 'Empuñadura o asta', tipo: 'madera', n: 1 }];
      out.push({ id: it.id, nombre, sinonimos, categoria: 'arma', pc: pcArma(it), proceso, peso, base: it.id, partes,
        arma: { damage: it.props?.['Daño'] ?? '', props: it.props?.Propiedades ?? '' } });
      continue;
    }
    const escudo = it.id.startsWith('escudo');
    const proceso = TALLA.has(it.id) ? 'talla' : CUERO.has(it.id) ? 'cuero' : 'armadura';
    const partes = proceso === 'talla' ? [{ id: 'tablas', nombre: 'Tablas', tipo: 'madera', n: 2 }, { id: 'refuerzo', nombre: 'Refuerzos', tipo: 'metal', n: 1 }]
      : proceso === 'cuero' ? [{ id: 'cuero', nombre: 'Cuero', tipo: 'cuero', n: Math.max(1, Math.ceil(peso / 5)) }]
      : [{ id: 'placas', nombre: escudo ? 'Cuerpo' : 'Placas o anillas', tipo: 'metal', n: Math.max(1, Math.ceil(peso / 10)) }, { id: 'correas', nombre: 'Correas', tipo: 'cuero', n: 1 }];
    out.push({ id: it.id, nombre, sinonimos, categoria: escudo ? 'escudo' : 'armadura', pc: pcArmadura(it), proceso, peso, base: it.id, partes,
      armadura: { ca: it.props?.CA ?? '', notas: [it.props?.['Fuerza mínima'] ? `Fuerza mínima ${it.props['Fuerza mínima']}` : '', it.props?.Sigilo ? `Sigilo: ${it.props.Sigilo.toLowerCase()}` : ''].filter(Boolean).join(' · ') } });
  }
  return out;
}

/**
 * 2.46: las armas de fuego de Agarias (cada familia con cada variante). Salen
 * con su referencia («af:…»): así la ficha sabe qué munición disparan.
 */
function formasDeFuego() {
  return todasLasArmas().map((a) => {
    const f = familiaDe(a.familia);
    const primera = !a.variante || f.variantes?.[0]?.id === a.variante;
    const v = f.variantes?.find((x) => x.id === a.variante);
    const sinonimos = [...new Set([norm(a.nombre), ...(primera ? [norm(f.nombre), ...(f.alias ?? []).map(norm)] : []), ...(v?.alias ?? []).map(norm)])];
    return {
      id: `af-${a.familia}${primera ? '' : `--${a.variante}`}`,
      nombre: a.nombre, sinonimos, categoria: 'arma', pc: a.pc, proceso: 'mecanismo', peso: a.peso,
      partes: a.forja ?? [
        { id: 'canon', nombre: 'Cañón', tipo: 'metal', n: Math.max(1, Math.ceil(a.peso / 6)) },
        { id: 'mecanismo', nombre: 'Mecanismo', tipo: 'metal', n: 1 },
        { id: 'culata', nombre: 'Culata y guardamanos', tipo: 'madera', n: 1 },
      ],
      arma: { damage: a.dano, props: a.props },
      propiedad: [`Munición: ${textoMunicion(a)}.`, ...reglasDe(a)].join(' '),
      fuego: a.ref,
    };
  });
}

const PRECIO_CATALOGO = new Map(ITEMS.items.map((i) => [i.id, i.price]));
export const precioCatalogo = (id) => PRECIO_CATALOGO.get(id) ?? null;

const DEL_CATALOGO = formasDelCatalogo();
/** 1.99: una receta especial puede copiar el arma o la armadura de otra forma (`copia`). */
function conCopia(f) {
  if (!f.copia) return f;
  const base = DEL_CATALOGO.find((x) => x.id === f.copia) ?? V.formas.find((x) => x.id === f.copia);
  return base ? { ...f, ...(base.arma && !f.arma ? { arma: base.arma } : {}), ...(base.armadura && !f.armadura ? { armadura: base.armadura } : {}), ...(base.base && !f.base ? { base: base.base } : {}) } : f;
}
export const FORMAS = Object.freeze([
  ...V.formas.map((f) => conCopia({ ...f, sinonimos: f.sinonimos.map(norm) })),
  ...DEL_CATALOGO,
  ...formasDeFuego(),
].map((f) => Object.freeze(f)));
const FORMA = new Map(FORMAS.map((f) => [f.id, f]));
/**
 * 2.51: los arcos y las ballestas se hacen en la Carpintería. Las formas
 * siguen existiendo (los diseños y proyectos que ya había siguen sirviendo),
 * pero la Forja ya no las ofrece para diseños nuevos.
 */
export const A_CARPINTERIA = Object.freeze(new Set(['arco-corto', 'arco-largo', 'arco-pequeno', 'arco-pesado', 'arco-gigante', 'ballesta-ligera', 'ballesta-de-mano', 'ballesta-pesada', 'gran-ballesta']));
export const FORMAS_FORJA = Object.freeze(FORMAS.filter((f) => !A_CARPINTERIA.has(f.id)));

/**
 * Una forma por id. «generica» se arma con lo que el jugador contestó
 * (tamaño, material principal y descripción).
 */
export function formaDe(id, generica = null) {
  if (id !== 'generica') return FORMA.get(id) ?? null;
  const g = GENERICAS[generica?.tamano] ?? GENERICAS.mediano;
  const tipo = COMPAT[generica?.tipo] ? generica.tipo : 'metal';
  return {
    id: 'generica', nombre: String(generica?.nombre || 'Objeto').slice(0, 60), categoria: 'otro', pc: g.pc, peso: g.peso,
    proceso: V.procesoPorTipo[tipo] ?? 'forjado', sinonimos: [],
    partes: [{ id: 'cuerpo', nombre: 'Cuerpo', tipo, n: g.n }],
  };
}

export const COMPONENTES = Object.freeze(V.componentes.map((c) => ({ ...c, claves: c.claves.map(norm) })));
const COMP = new Map(COMPONENTES.map((c) => [c.id, c]));
export const componenteDe = (id) => COMP.get(id) ?? null;

export const EFECTOS = Object.freeze(V.efectos.map((e) => ({ ...e, claves: e.claves.map(norm) })));
const EF = new Map(EFECTOS.map((e) => [e.id, e]));
export const efectoDe = (id) => EF.get(id) ?? null;
/** ¿Se puede poner este efecto en esta categoría de objeto? */
export const efectoAplica = (e, categoria) => !e.aplica || e.aplica.includes('*') || e.aplica.includes(categoria) || categoria === 'otro';

// ── Escalas ────────────────────────────────────────────────────────────

export const NIVELES = F.niveles;
export function nivelDe(pc) {
  let i = 0;
  while (i + 1 < NIVELES.length && pc >= NIVELES[i + 1].desde) i += 1;
  return { ...NIVELES[i], indice: i };
}

/** Horas de trabajo para unos PC (curva calibrada; interpolación logarítmica). */
export function horasDe(pc) {
  const c = F.curvaHoras;
  const x = Math.max(c[0][0], pc);
  for (let i = 1; i < c.length; i += 1) {
    if (x <= c[i][0]) {
      const [x0, y0] = c[i - 1];
      const [x1, y1] = c[i];
      return Math.exp(Math.log(y0) + ((x - x0) / (x1 - x0)) * (Math.log(y1) - Math.log(y0)));
    }
  }
  const [xa, ya] = c.at(-2);
  const [xb, yb] = c.at(-1);
  return Math.exp(Math.log(yb) + ((x - xb) / (xb - xa)) * (Math.log(yb) - Math.log(ya)));
}

export const RAREZAS = F.magia.rarezas;
export const ORDEN_RAREZA = Object.keys(RAREZAS);
export const FUENTES_MAGIA = F.magia.fuentes;
export const METODOS = F.metodos;
export const CALIDADES = F.calidades;
export const calidadDe = (id) => CALIDADES.find((c) => c.id === id) ?? CALIDADES[1];
export const PROCESOS = F.procesos;

/** Definición mínima para el núcleo de los Oficios (la Forja no tiene bolsa propia). */
export const DEF = Object.freeze({
  id: 'forja',
  bolsas: [{ id: 'banco', nombre: 'Banco de forja', casillas: 0 }],
  stackOf: () => 1,
  valorDe: () => 0,
  valorCp: () => 0,
  nombreDe: (r) => r,
  calidad: () => ({ id: 'comun', nombre: 'Común', mult: 1 }),
  categoriaDe: () => '',
  categorias: [],
  compradores: [],
  calidades: {},
});
