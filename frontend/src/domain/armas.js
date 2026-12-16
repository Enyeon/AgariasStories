/**
 * Armas y munición (AgSt 1.56).
 *
 *  - Catálogo para «＋ Añadir arma»: las armas de la Tienda (SRD) y las armas
 *    de fuego de la Guía del DM (Renacimiento, modernas y futuristas).
 *  - Munición: qué munición usa cada arma, cuánta tiene el PJ en el inventario,
 *    gastarla al disparar, y los disparos cargados de las armas con «Recarga».
 *
 * Reglas de las armas de fuego (Guía del DM): la munición se destruye al
 * usarla; «Recarga N»: N disparos y luego hay que recargar con una acción o
 * una acción adicional; «Ráfaga»: 10 disparos en un cubo de 10 pies, salvación
 * de Destreza CD 15 o daño normal. La competencia la decide el DM.
 */
import shopItems from '../data/shop/items.json';
import { esCelda, cargasTotales, cargasPorDisparo, gastarCargas, NIVELES as NIVELES_CELDA } from './celdas.js';
import { armaDeRef, todasLasArmas, GRUPOS, compatible, municionDeItem, textoMunicion } from './armas-fuego.js';

/** Tipos de munición: nombre en el inventario y cómo se reconoce. */
export const MUNICIONES = Object.freeze({
  flechas: { nombre: 'Flechas', patron: /^\s*flechas?\b/i, tienda: 'flechas' },
  virotes: { nombre: 'Virotes', patron: /^\s*virotes?\b/i, tienda: 'virotes' },
  'balas-honda': { nombre: 'Balas de honda', patron: /^\s*balas?\s+de\s+honda/i, tienda: 'balas-honda' },
  agujas: { nombre: 'Agujas de cerbatana', patron: /^\s*agujas?\b/i, tienda: 'agujas-cerbatana' },
  balas: { nombre: 'Balas de plomo', patron: /^\s*balas?\b(?!\s+de\s+honda)(?!.*modern)/i, tienda: 'balas-plomo' },
  'balas-modernas': { nombre: 'Balas modernas', patron: /^\s*(balas?\b.*modern|cartuchos?)/i },
  celdas: { nombre: 'Celdas de energía', patron: /^\s*celdas?\s+de\s+energ/i },
  // 2.46: armas de fuego de Agarias: la munición se reconoce por su referencia (calibre, bala y pólvora).
  agarias: { nombre: 'Munición de armas de fuego', patron: /(?!)/ },
});

/** Tipos que se sugieren en el campo «Tipo» del inventario (2.23). */
export const TIPOS_SUGERIDOS = Object.freeze([...Object.entries(MUNICIONES).filter(([k]) => k !== 'agarias').map(([, m]) => m.nombre), ...NIVELES_CELDA.map((n) => n.nombre)]);

/**
 * Armas de fuego de la Guía del DM. Las del Renacimiento están en la Tienda;
 * las modernas y futuristas no tienen precio: las da el DM (o se fabrican).
 */
export const ARMAS_FUEGO = Object.freeze([
  { id: 'pistola', nombre: 'Pistola', epoca: 'Renacimiento', dano: '1d10 perforante', peso: 3, props: 'Munición (30/90), carga', municion: 'balas', precio: '250 po' },
  { id: 'mosquete', nombre: 'Mosquete', epoca: 'Renacimiento', dano: '1d12 perforante', peso: 10, props: 'Munición (40/120), carga, a dos manos', municion: 'balas', precio: '500 po' },
  { id: 'fuego-pistola-automatica', nombre: 'Pistola automática', epoca: 'Moderna', dano: '2d6 perforante', peso: 3, props: 'Munición (50/150), recarga (15 disparos)', municion: 'balas-modernas' },
  { id: 'fuego-revolver', nombre: 'Revólver', epoca: 'Moderna', dano: '2d8 perforante', peso: 3, props: 'Munición (40/120), recarga (6 disparos)', municion: 'balas-modernas' },
  { id: 'fuego-rifle-caza', nombre: 'Rifle de caza', epoca: 'Moderna', dano: '2d10 perforante', peso: 8, props: 'Munición (80/240), recarga (5 disparos), a dos manos', municion: 'balas-modernas' },
  { id: 'fuego-fusil-automatico', nombre: 'Fusil automático', epoca: 'Moderna', dano: '2d8 perforante', peso: 8, props: 'Munición (80/240), ráfaga, recarga (30 disparos), a dos manos', municion: 'balas-modernas' },
  { id: 'fuego-escopeta', nombre: 'Escopeta', epoca: 'Moderna', dano: '2d8 perforante', peso: 7, props: 'Munición (30/90), recarga (2 disparos), a dos manos', municion: 'balas-modernas' },
  { id: 'fuego-pistola-laser', nombre: 'Pistola láser', epoca: 'Futurista', dano: '3d6 radiante', peso: 2, props: 'Munición (40/120), recarga (50 disparos)', municion: 'celdas' },
  { id: 'fuego-rifle-antimateria', nombre: 'Rifle de antimateria', epoca: 'Futurista', dano: '6d8 necrótico', peso: 10, props: 'Munición (120/360), recarga (2 disparos), a dos manos', municion: 'celdas' },
  { id: 'fuego-rifle-laser', nombre: 'Rifle láser', epoca: 'Futurista', dano: '3d8 radiante', peso: 7, props: 'Munición (100/300), recarga (30 disparos), a dos manos', municion: 'celdas' },
]);

/** Munición sin precio (la da el DM o se fabrica): para el diálogo «Dar objeto». */
export const MUNICION_DM = Object.freeze([
  { id: 'fuego-balas-modernas', nombre: 'Balas modernas', cantidad: 10, peso: 0.1, nota: 'Munición de armas modernas. Se destruye al dispararla.' },
  { id: 'fuego-celda-energia', nombre: 'Celda de energía', cantidad: 1, peso: 0.31, nota: 'Munición de armas futuristas (5 oz). Se destruye al usarla.' },
  // 2.23: celdas con cargas (domain/celdas.js).
  ...NIVELES_CELDA.map((n) => ({ id: `celda-${n.id}`, nombre: n.nombre, cantidad: 1, peso: n.peso, nota: `${n.texto} ${n.cargas} cargas.`, celda: n.id })),
]);

const SUB_LABEL = { 'sencilla-cc': 'Sencillas cuerpo a cuerpo', 'sencilla-dist': 'Sencillas a distancia', 'marcial-cc': 'Marciales cuerpo a cuerpo', 'marcial-dist': 'Marciales a distancia' };

/** Armas para el selector de «＋ Añadir arma»: [{ grupo, armas: [{ id, nombre, dano, props, peso, tipo }] }]. */
export function catalogoArmas() {
  const tienda = shopItems.items.filter((i) => i.category === 'armas' && SUB_LABEL[i.sub]);
  const grupos = Object.entries(SUB_LABEL).map(([sub, grupo]) => ({
    grupo,
    armas: tienda.filter((i) => i.sub === sub).map((i) => ({
      id: i.id, nombre: i.name, dano: i.props?.['Daño'] ?? '', props: i.props?.Propiedades ?? '', peso: i.weight ?? null, tipo: sub,
    })),
  }));
  const fuego = (epoca) => ARMAS_FUEGO.filter((a) => a.epoca === epoca).map((a) => ({ id: a.id, nombre: a.nombre, dano: a.dano, props: a.props, peso: a.peso, tipo: 'fuego' }));
  // 2.46: las de Agarias, por grupo (las da el DM o se fabrican en el Taller o la Forja).
  const agarias = GRUPOS.map((g) => ({
    grupo: `Armas de fuego de Agarias · ${g.nombre}`,
    armas: todasLasArmas().filter((a) => a.grupo === g.id).map((a) => ({ id: a.ref, nombre: a.nombre, dano: a.dano, props: a.props, peso: a.peso, tipo: 'fuego' })),
  }));
  return [
    ...grupos,
    { grupo: 'Armas de fuego del Renacimiento (Tienda)', armas: fuego('Renacimiento') },
    { grupo: 'Armas de fuego modernas (las da el DM)', armas: fuego('Moderna') },
    { grupo: 'Armas de fuego futuristas (las da el DM)', armas: fuego('Futurista') },
    ...agarias,
  ].filter((g) => g.armas.length);
}

export const armaDelCatalogo = (id) => catalogoArmas().flatMap((g) => g.armas).find((a) => a.id === id) ?? null;

const fuegoDe = (w) => ARMAS_FUEGO.find((a) => a.id === w?.ref || a.nombre.toLowerCase() === String(w?.name ?? '').trim().toLowerCase()) ?? null;

/** 2.46: el arma de fuego de Agarias de un arma de la ficha (por su referencia) o null. */
export const agariasDe = (w) => armaDeRef(w?.ref);

/** Tipo de munición que usa un arma (o null si no usa). */
export function municionDe(w) {
  if (agariasDe(w)) return 'agarias';
  const f = fuegoDe(w);
  if (f) return f.municion;
  const n = String(w?.name ?? '');
  // 2.24: las armas de energía de la Forja dicen en sus propiedades que usan celdas (aunque se llamen «Mack blaster»).
  if (/celdas? de energ/i.test(String(w?.props ?? '')) || /l[áa]ser|antimateria|pl[áa]sma|de energ[íi]a/i.test(n)) return 'celdas';
  if (/rev[óo]lver|rifle|fusil|escopeta|autom[áa]tica/i.test(n)) return 'balas-modernas';
  if (/pistola|mosquete|arcabuz|trabuco/i.test(n)) return 'balas';
  if (/\bhonda\b/i.test(n)) return 'balas-honda';
  if (/cerbatana/i.test(n)) return 'agujas';
  if (/ballesta/i.test(n)) return 'virotes';
  if (/\barco\b/i.test(n)) return 'flechas';
  return null;
}

/** Disparos por recarga («Recarga (15 disparos)», «recarga 6») o null. */
export function recargaDe(w) {
  const props = String(w?.props ?? fuegoDe(w)?.props ?? agariasDe(w)?.props ?? '');
  const m = /recarga\s*\(?\s*(\d+)/i.exec(props);
  return m ? Number(m[1]) : null;
}
export const tieneRafaga = (w) => /r[áa]faga/i.test(String(w?.props ?? fuegoDe(w)?.props ?? agariasDe(w)?.props ?? ''));
/** CD de la ráfaga (2.46: las de Agarias cambian según su cadencia). */
export const cdRafaga = (w) => agariasDe(w)?.rafagaCd ?? 15;
/** Balas que gasta una ráfaga (2.47: la ametralladora rotativa, 30). */
export const balasRafaga = (w) => agariasDe(w)?.rafagaBalas ?? 10;
/** Qué lleva recargar: 'accion' (avancarga, tambor bala a bala) o 'adicional' (acción o acción adicional). */
export const recargarCon = (w) => agariasDe(w)?.recargar ?? 'adicional';

/** Nombre de la munición de un arma, para la ficha. */
export function etiquetaMunicion(w) {
  const a = agariasDe(w);
  if (a) return textoMunicion(a);
  return MUNICIONES[municionDe(w)]?.nombre ?? '';
}

/**
 * ¿Este objeto es munición de este tipo? Por su Tipo (2.23: «Mack bullet» de
 * tipo «Balas de plomo»), por su nombre o por su referencia de la Tienda.
 */
export const esMunicionDe = (it, tipo) => {
  const def = MUNICIONES[tipo];
  if (!def) return false;
  return def.patron.test(String(it?.tipo ?? '')) || def.patron.test(String(it?.name ?? '')) || (Boolean(def.tienda) && it?.ref === def.tienda);
};

/** Munición de un tipo en el inventario → { total, indices }. */
export function municionEnInventario(character, tipo, w = null) {
  const def = MUNICIONES[tipo];
  if (!def) return { total: 0, indices: [] };
  const indices = [];
  let total = 0;
  // 2.46: para un arma de Agarias, sólo la munición que dispara (calibre, bala y pólvora).
  const arma = tipo === 'agarias' ? agariasDe(w) : null;
  if (tipo === 'agarias') {
    (character?.equipment?.items ?? []).forEach((it, i) => {
      const q = Math.trunc(Number(it?.quantity) || 0);
      if (q > 0 && arma && compatible(arma, municionDeItem(it)).ok) { indices.push(i); total += q; }
    });
    return { total, indices };
  }
  (character?.equipment?.items ?? []).forEach((it, i) => {
    const q = Math.trunc(Number(it?.quantity) || 0);
    // 2.23: las celdas con cargas se cuentan aparte (disponiblesPara).
    if (q > 0 && esMunicionDe(it, tipo) && !esCelda(it)) { indices.push(i); total += q; }
  });
  return { total, indices };
}

/**
 * Disparos que le quedan a un arma con lo que llevas (2.23): para las de
 * celdas, las cargas de las celdas entre lo que gasta por disparo, más las
 * celdas de antes (una por disparo).
 */
export function disponiblesPara(character, w) {
  const tipo = municionDe(w);
  if (!tipo) return 0;
  const { total } = municionEnInventario(character, tipo, w);
  return tipo === 'celdas' ? total + Math.floor(cargasTotales(character) / cargasPorDisparo(w)) : total;
}

/**
 * Dispara `n` veces con el arma `index` (muta `character`): gasta munición
 * del inventario y, si tiene recarga, disparos cargados.
 * → { ok, gastadas, quedan, cargados } o { error }.
 */
export function disparar(character, index, n = 1) {
  const w = character?.equipment?.weapons?.[index];
  if (!w) return { error: 'Esa arma ya no está.' };
  const tipo = municionDe(w);
  if (!tipo) return { error: 'Esta arma no usa munición.' };
  const { indices } = municionEnInventario(character, tipo, w);
  const total = disponiblesPara(character, w);
  if (total < n) return { error: tipo === 'agarias' ? `No te queda munición que dispare esta arma (${etiquetaMunicion(w).toLowerCase()}): tienes ${total}.` : `No te queda ${MUNICIONES[tipo].nombre.toLowerCase()} suficiente (tienes ${total}).` };
  const rec = recargaDe(w);
  if (rec) {
    const cargados = Number.isInteger(w.loaded) ? w.loaded : rec;
    if (cargados < n) return { error: cargados ? `Sólo te quedan ${cargados} disparos cargados: recarga (acción o acción adicional).` : 'El arma está descargada: recarga (acción o acción adicional).' };
    w.loaded = cargados - n;
  }
  let falta = n;
  // 2.23: un arma de celdas gasta primero cargas de las celdas nuevas.
  if (tipo === 'celdas') {
    const costo = cargasPorDisparo(w);
    while (falta > 0 && gastarCargas(character, costo)) falta -= 1;
  }
  const items = character.equipment.items;
  for (const i of indices) {
    if (!falta) break;
    const q = Math.trunc(Number(items[i].quantity) || 0);
    const usa = Math.min(q, falta);
    items[i].quantity = q - usa;
    falta -= usa;
    if (!falta) break;
  }
  // Las líneas que se quedan a cero se quitan (de atrás adelante para no mover índices).
  for (const i of [...indices].reverse()) if ((Number(items[i]?.quantity) || 0) <= 0) items.splice(i, 1);
  return { ok: true, gastadas: n, quedan: total - n, cargados: rec ? w.loaded : null };
}

/** Recarga un arma con «Recarga N» (muta). Carga lo que permita la munición que llevas. */
export function recargar(character, index) {
  const w = character?.equipment?.weapons?.[index];
  const rec = recargaDe(w);
  if (!w || !rec) return { error: 'Esta arma no se recarga.' };
  const total = disponiblesPara(character, w);
  w.loaded = Math.min(rec, total);
  return { ok: true, cargados: w.loaded, max: rec };
}

/**
 * Bonificador de ataque sugerido: Destreza para armas a distancia o sutiles
 * (o la mejor de Fuerza/Destreza si es sutil) y Fuerza para el resto, más la
 * competencia si la tiene (sencillas, marciales o el arma por su nombre; en
 * las armas de fuego, sólo si la ficha dice «armas de fuego»).
 */
export function ataqueSugerido(sheet, arma) {
  const fue = sheet?.scores?.fuerza?.modifier ?? 0;
  const des = sheet?.scores?.destreza?.modifier ?? 0;
  const props = String(arma?.props ?? '');
  const distancia = arma?.tipo === 'fuego' || /dist/.test(arma?.tipo ?? '');
  const mod = distancia ? des : /sutil/i.test(props) ? Math.max(fue, des) : fue;
  const nombres = (sheet?.proficiencies?.armas ?? []).map((t) => String(t.name ?? '').toLowerCase());
  const tiene = (re) => nombres.some((n) => re.test(n));
  const comp = arma?.tipo === 'fuego' ? tiene(/armas? de fuego/)
    : tiene(new RegExp(`\\b${String(arma?.nombre ?? '').toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`))
      || (/^sencilla/.test(arma?.tipo ?? '') && tiene(/sencillas?/)) || (/^marcial/.test(arma?.tipo ?? '') && tiene(/marcial/));
  const total = mod + (comp ? sheet?.proficiency ?? 0 : 0);
  return { texto: total >= 0 ? `+${total}` : `${total}`, competente: comp };
}
