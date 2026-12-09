/**
 * Ciclotecnia: las reglas ocultas (AgSt 2.07; 2.08 carreteras, líneas propias y niveles).
 *
 * Determinista: la misma hoja da siempre el mismo resultado (regla de
 * eficiencia). Se evalúan en orden y manda la primera que se rompe.
 * Las reglas están en claude/ciclotecnia-reglas-borrador.md.
 *
 * → { estado: 'estable'|'fallo'|'desconocido'|'indeterminado', tipo, regla, culpable (ruta|null),
 *     especial: 'bomba'|null, riesgos: { salvar: [ruta], respaldar: [ruta] },
 *     canon (trazo canon o null), firma, circulos, prof, anillos,
 *     desconocidos: [ruta], dependencias: [{ regla, ruta, texto }] }
 *
 * 2.10: los círculos de función desconocida (謎 秘) y las «conexiones
 * desconocidas» no se inventan. Las reglas de clase y lugar (R3, R13, R15,
 * R16) se les aplican igual; las que dependen de su función o de una
 * carretera (R2, R9, R10, R11) no pueden confirmarse ni negarse: quedan como
 * dependencias. Si ninguna regla conocida se rompe pero hay algo desconocido,
 * el estado es «indeterminado»: se sostiene, pero no se puede afirmar que
 * funcione.
 */
import { CICLO, claseDe, esTema, esDesconocido, etiquetaDe, recorrer, contarCirculos, profundidad, anillosBase, canonDe, firmaDe, ocupados, capacidadDe } from './hoja.js';

const CAP = CICLO.capacidad;
const EN_LINEA = new Set(CICLO.enLinea);
const FRENOS = new Set(['frenar', 'detener', 'limitar']);

/**
 * Objetivo de un auxiliar (R4): dentro de un círculo, ese círculo; dentro del
 * base, el anterior en su orden (o el base si es el primero); en el centro
 * del base, todos; Maximizar sobre una línea, el círculo de esa línea.
 * → id | 'base' | 'todos' | null (sin objetivo)
 */
function objetivoDe(x) {
  if (x.lugar === 'centro' && !x.padre) return 'todos';
  if (x.lugar === 'linea') return EN_LINEA.has(x.nodo.c) ? (x.padre?.id ?? 'base') : null;
  if (x.padre) return x.padre.id;
  if (x.lugar === 'dentro') return x.i > 0 ? x.hermanos[x.i - 1].id : 'base';
  return 'base';
}

function fallo(base, tipo, regla, culpable) {
  return { ...base, estado: 'fallo', tipo, regla, culpable };
}

export function evaluar(hoja) {
  const todos = recorrer(hoja);
  const enlaces = hoja.enlaces ?? [];
  const circulos = contarCirculos(hoja);
  const prof = profundidad(hoja);
  const anillos = anillosBase(hoja);
  const desconocidos = todos.filter((x) => esDesconocido(x.nodo.c)).map((x) => x.ruta);
  const base = { estado: 'estable', tipo: null, regla: null, culpable: null, especial: null, riesgos: { salvar: [], respaldar: [] }, canon: null, firma: firmaDe(hoja), circulos, prof, anillos, desconocidos, dependencias: [] };
  const cxDesc = hoja.conexionesDesconocidas === true;
  const depende = (regla, ruta, texto) => base.dependencias.push({ regla, ruta, texto });
  const des = (regla, culpable = null) => ({ ...base, estado: 'desconocido', tipo: 'desconocido', regla, culpable });
  const llega = (id, tipos) => enlaces.some((e) => e.a === id && tipos.includes(e.tipo));
  const sale = (id, tipos) => enlaces.some((e) => e.de === id && tipos.includes(e.tipo));

  // R14: tres o más Mejoras en el base (antes que todo).
  if (hoja.mejoras > CICLO.mejorasMax) return des('R14');
  // R15b: dos o más Mejoras en un mismo círculo.
  const dobleMejora = todos.find((x) => (x.nodo.mejoras ?? 0) >= 2);
  if (dobleMejora) return des('R15', dobleMejora.ruta);
  // R1: un Tema base.
  if (!hoja.base) return fallo(base, 'ejecucion', 'R1', null);

  // R16: base → círculo → círculo 2. Al círculo 2 sólo se le montan Externos en la línea, sin nada más.
  for (const x of todos) {
    if (x.prof <= CAP.niveles) continue;
    if (x.prof > CAP.niveles + 1 || x.lugar !== 'linea' || ocupados(x.nodo) > 0) return fallo(base, 'estructural', 'R16', x.ruta);
  }
  // R3: los Externos van siempre montados sobre una línea (la del base o la de otro círculo),
  // y sobre una línea sólo van Externos (y Maximizar, R6). Un auxiliar ahí no tiene objetivo (R4).
  for (const x of todos) {
    const cl = claseDe(x.nodo.c);
    if (cl === 'externo' && x.lugar !== 'linea') return fallo(base, 'estructural', 'R3', x.ruta);
    if (x.lugar === 'linea' && cl !== 'externo' && !EN_LINEA.has(x.nodo.c)) {
      return fallo(base, cl === 'auxiliar' ? 'ejecucion' : 'estructural', cl === 'auxiliar' ? 'R4' : 'R3', x.ruta);
    }
  }
  // R13: el base sostiene 5 círculos dentro por anillo (el suyo y sus Mejoras).
  const capBase = CAP.porAnilloBase * anillos;
  if (hoja.dentro.length > capBase) return fallo(base, 'estructural', 'R13', ['dentro', capBase]);
  // R15: capacidad de cada círculo: línea + centro + dentro, 5 (7 si es un Externo con Mejora).
  for (const x of todos) {
    const cap = capacidadDe(x.nodo);
    if (ocupados(x.nodo) > cap) {
      const l = x.nodo.linea?.length ?? 0;
      const sobra = l > cap ? [...x.ruta, 'linea', cap] : [...x.ruta, 'dentro', Math.max(0, cap - l - (x.nodo.centro ? 1 : 0))];
      return fallo(base, 'estructural', 'R15', sobra);
    }
  }
  // R2: un Tema dentro de la hoja sólo funciona con una carretera de ida y otra de vuelta.
  for (const x of todos) {
    if (!esTema(x.nodo.c)) continue;
    if (x.lugar === 'centro') return fallo(base, 'estructural', 'R2', x.ruta);
    if (llega(x.nodo.id, ['conectar']) && sale(x.nodo.id, ['conectar'])) continue;
    if (cxDesc) { depende('R2', x.ruta, `${etiquetaDe(x.nodo)} necesita una carretera de ida y otra de vuelta; las conexiones se desconocen.`); continue; }
    return fallo(base, 'estructural', 'R2', x.ruta);
  }
  // R4 y R12: los auxiliares necesitan un objetivo.
  const objetivos = new Map();
  for (const x of todos) {
    if (claseDe(x.nodo.c) !== 'auxiliar') continue;
    const obj = objetivoDe(x);
    if (obj === null) return fallo(base, 'ejecucion', x.nodo.c === 'salvar' || x.nodo.c === 'respaldar' ? 'R12' : 'R4', x.ruta);
    objetivos.set(x, obj);
  }
  // R11: una carretera cortada (Desconectar) sin ninguna Conectar.
  const corte = enlaces.findIndex((e) => e.tipo === 'desconectar');
  if (corte >= 0 && !enlaces.some((e) => e.tipo === 'conectar')) {
    if (!cxDesc) return fallo(base, 'ejecucion', 'R11', ['enlace', corte]);
    depende('R11', ['enlace', corte], 'Una carretera cortada necesita alguna Conectar; las conexiones se desconocen.');
  }

  const limitarCentro = hoja.centro?.c === 'limitar';
  // ¿Hay un `c` en el alcance de x? (mismo contenedor, dentro de x, o en el centro del base)
  const enAlcance = (x, cs, { despues = false } = {}) => {
    if (cs.includes('limitar') && limitarCentro) return true;
    if ((x.nodo.dentro ?? []).some((y) => cs.includes(y.c)) || (x.nodo.centro && cs.includes(x.nodo.centro.c))) return true;
    return x.hermanos.some((y, k) => k !== x.i && cs.includes(y.c) && (!despues || k > x.i));
  };
  const hay = (c) => todos.some((x) => x.nodo.c === c);

  // R6: Maximizar va sobre una línea (como Externo) o dentro de un Externo, y con un Limitar en su alcance.
  for (const x of todos) {
    if (x.nodo.c !== 'maximizar') continue;
    const enExterno = x.padre && claseDe(x.padre.c) === 'externo';
    if (x.lugar !== 'linea' && !enExterno) return fallo(base, 'estructural', 'R6', x.ruta);
  }
  // R7: Maximizar + Minimizar sobre el mismo objetivo: con Defensa, Bomba de Agua; sin ella, colapso.
  let especial = null;
  for (const x of todos) {
    if (x.nodo.c !== 'maximizar') continue;
    const par = todos.find((y) => y.nodo.c === 'minimizar' && objetivos.get(y) === objetivos.get(x));
    if (!par) continue;
    if (!hay('defensa')) return fallo(base, 'catastrofico', 'R7', par.ruta);
    especial = 'bomba';
  }
  for (const x of todos) {
    if (x.nodo.c !== 'maximizar') continue;
    if (!enAlcance(x, ['limitar'])) return fallo(base, circulos >= CICLO.cd.catastroficoDesde ? 'catastrofico' : 'energetico', 'R6', x.ruta);
  }
  // R8: Acelerar y Frenar contiguos se anulan.
  for (const x of todos) {
    if (x.nodo.c !== 'acelerar') continue;
    const vecinos = [x.hermanos[x.i - 1]?.c, x.hermanos[x.i + 1]?.c];
    if (x.lugar !== 'centro' && vecinos.includes('frenar')) return fallo(base, 'funcional', 'R8', x.ruta);
  }
  // R5: Acelerar necesita después un Frenar, Detener o Limitar (o un Limitar en el centro).
  for (const x of todos) {
    if (x.nodo.c !== 'acelerar') continue;
    if (!enAlcance(x, [...FRENOS], { despues: true })) return fallo(base, x.hermanos.length >= 5 ? 'estructural' : 'energetico', 'R5', x.ruta);
  }
  // R9: un círculo con otros dentro necesita que le llegue la energía: un Canal en su
  // centro o una carretera (Conectar o Traspasar) que llegue hasta él.
  for (const x of todos) {
    if (!(x.nodo.dentro ?? []).length) continue;
    if (x.nodo.centro?.c === 'canal' || llega(x.nodo.id, ['conectar', 'traspasar'])) continue;
    const quien = etiquetaDe(x.nodo);
    if (x.nodo.centro && esDesconocido(x.nodo.centro.c)) depende('R9', x.ruta, `A ${quien} le llega la energía sólo si su centro (${etiquetaDe(x.nodo.centro)}, desconocido) hace de Canal.`);
    else if (cxDesc) depende('R9', x.ruta, `${quien} tiene círculos dentro: necesita que le llegue la energía por una carretera; las conexiones se desconocen.`);
    else return fallo(base, 'energetico', 'R9', x.ruta);
  }
  // R10: con más de 6 círculos, un Núcleo en el primer nivel.
  if (circulos >= CAP.nucleoDesde && !todos.some((x) => x.prof === 1 && x.nodo.c === 'nucleo')) {
    const posibles = todos.filter((x) => x.prof === 1 && claseDe(x.nodo.c) === 'interno' && esDesconocido(x.nodo.c));
    if (!posibles.length) return fallo(base, 'estructural', 'R10', todos[CAP.nucleoDesde - 1]?.ruta ?? null);
    depende('R10', posibles[0].ruta, `Con ${circulos} círculos hace falta un Núcleo en el primer nivel: sólo lo sería ${posibles.map((x) => etiquetaDe(x.nodo)).join(' o ')} (desconocido).`);
  }

  // Estable. Riesgos (sólo si el trazo sale muy mal): sin Salvar en el
  // objetivo de un Maximizar, sin Respaldar en el de un Acelerar.
  const protegido = (obj, c) => todos.some((y) => y.nodo.c === c && objetivos.get(y) === obj);
  for (const x of todos) {
    if (x.nodo.c === 'maximizar' && !protegido(objetivos.get(x), 'salvar')) base.riesgos.salvar.push(x.ruta);
    if (x.nodo.c === 'acelerar' && !protegido(objetivos.get(x), 'respaldar')) base.riesgos.respaldar.push(x.ruta);
  }
  const canon = canonDe(hoja);
  if (desconocidos.length || base.dependencias.length || cxDesc) return { ...base, estado: 'indeterminado', tipo: 'indeterminado', especial, canon };
  return { ...base, especial, canon };
}

/** Nombre de un tipo de fallo para el jugador. */
export const falloDe = (tipo) => CICLO.fallos[tipo] ?? null;
