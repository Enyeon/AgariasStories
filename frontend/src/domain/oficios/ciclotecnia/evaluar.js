/**
 * Ciclotecnia (AgSt 2.07): las reglas ocultas.
 *
 * Determinista: la misma hoja da siempre el mismo resultado (regla de
 * eficiencia). Se evalúan en orden y manda la primera que se rompe.
 * Las reglas están en claude/ciclotecnia-reglas-borrador.md (R1…R15).
 *
 * → { estado: 'estable'|'fallo'|'desconocido', tipo, regla, culpable (ruta|null),
 *     especial: 'bomba'|null, riesgos: { salvar: [ruta], respaldar: [ruta] },
 *     canon (trazo canon o null), firma, circulos, prof, anillos }
 */
import { CICLO, claseDe, esTema, recorrer, contarCirculos, profundidad, anillosBase, canonDe, firmaDe } from './hoja.js';

const CAP = CICLO.capacidad;
const CONECTORES = new Set(CICLO.conectores);
const EN_LINEA = new Set(CICLO.enLinea);
const FRENOS = new Set(['frenar', 'detener', 'limitar']);

const clave = (ruta) => (ruta ? ruta.join('.') : 'base');

/**
 * Objetivo de un auxiliar (R4): dentro de un círculo, ese círculo; dentro del
 * base, el anterior en su orden (o el base si es el primero); en el centro,
 * todos. → 'base' | 'todos' | clave de ruta | null (sin objetivo)
 */
function objetivoDe(x) {
  if (x.lugar === 'centro' && !x.padre) return 'todos';
  if (x.lugar === 'linea') return null;
  if (x.padre) return clave(x.lugar === 'dentro' ? x.ruta.slice(0, -2) : x.ruta.slice(0, -1));
  if (x.lugar === 'dentro') return x.i > 0 ? clave([...x.ruta.slice(0, -1), x.i - 1]) : 'base';
  return 'base';
}

function fallo(base, tipo, regla, culpable) {
  return { ...base, estado: 'fallo', tipo, regla, culpable };
}

export function evaluar(hoja) {
  const todos = recorrer(hoja);
  const circulos = contarCirculos(hoja);
  const prof = profundidad(hoja);
  const anillos = anillosBase(hoja);
  const base = { estado: 'estable', tipo: null, regla: null, culpable: null, especial: null, riesgos: { salvar: [], respaldar: [] }, canon: null, firma: firmaDe(hoja), circulos, prof, anillos };
  const des = (regla, culpable = null) => ({ ...base, estado: 'desconocido', tipo: 'desconocido', regla, culpable });

  // R14: tres o más Mejoras en el base (antes que todo).
  if (hoja.mejoras > CICLO.mejorasMax) return des('R14');
  // R15b: dos o más Mejoras en un mismo círculo.
  const dobleMejora = todos.find((x) => (x.nodo.mejoras ?? 0) >= 2);
  if (dobleMejora) return des('R15', dobleMejora.ruta);
  // R1: un Tema base.
  if (!hoja.base) return fallo(base, 'ejecucion', 'R1', null);

  // R3: un Externo que no está sobre la línea. Sobre la línea sólo van
  // Externos (y Maximizar, R6); un auxiliar ahí no tiene objetivo (R4).
  for (const x of todos) {
    const cl = claseDe(x.nodo.c);
    if (cl === 'externo' && !(x.lugar === 'linea' && !x.padre)) return fallo(base, 'estructural', 'R3', x.ruta);
    if (x.lugar === 'linea' && !x.padre && cl !== 'externo' && !EN_LINEA.has(x.nodo.c)) {
      return fallo(base, cl === 'auxiliar' ? 'ejecucion' : 'estructural', cl === 'auxiliar' ? 'R4' : 'R3', x.ruta);
    }
  }
  // R13: el base sostiene 5 círculos dentro por anillo (el suyo y sus Mejoras).
  const capBase = CAP.porAnilloBase * anillos;
  if (hoja.dentro.length > capBase) return fallo(base, 'estructural', 'R13', ['dentro', capBase]);
  // R15: capacidad de cada círculo (5; +2 con una Mejora si es Externo).
  for (const x of todos) {
    const n = x.nodo;
    const dentro = n.dentro?.length ?? 0;
    const total = dentro + (n.centro ? 1 : 0);
    const cap = CAP.circulo + (claseDe(n.c) === 'externo' && n.mejoras ? CAP.porMejoraExterno : 0);
    if (total > cap) return fallo(base, 'estructural', 'R15', [...x.ruta, 'dentro', Math.max(0, cap - (n.centro ? 1 : 0))]);
  }
  // R2: el Tema contrario sólo entra y sale por dos Conectar (ida y vuelta).
  for (const x of todos) {
    if (!esTema(x.nodo.c)) continue;
    const prev = x.hermanos[x.i - 1]?.c;
    const next = x.hermanos[x.i + 1]?.c;
    if (x.lugar === 'centro' || prev !== 'conectar' || next !== 'conectar') return fallo(base, 'estructural', 'R2', x.ruta);
  }
  // R4 y R12: los auxiliares necesitan un objetivo (los conectores no: unen vecinos).
  const objetivos = new Map();
  for (const x of todos) {
    if (claseDe(x.nodo.c) !== 'auxiliar' || CONECTORES.has(x.nodo.c)) continue;
    const obj = objetivoDe(x);
    if (obj === null && !(x.lugar === 'linea' && EN_LINEA.has(x.nodo.c))) return fallo(base, 'ejecucion', x.nodo.c === 'salvar' || x.nodo.c === 'respaldar' ? 'R12' : 'R4', x.ruta);
    objetivos.set(x, obj ?? clave(x.ruta));
  }
  // R11: Desconectar sin ningún Conectar.
  const hay = (c) => todos.some((x) => x.nodo.c === c);
  const desc = todos.find((x) => x.nodo.c === 'desconectar');
  if (desc && !hay('conectar')) return fallo(base, 'ejecucion', 'R11', desc.ruta);

  const limitarCentro = hoja.centro?.c === 'limitar';
  // ¿Hay un `c` en el alcance de x? (mismo contenedor, dentro de x, o en el centro del base)
  const enAlcance = (x, cs, { despues = false } = {}) => {
    if (cs.includes('limitar') && limitarCentro) return true;
    if ((x.nodo.dentro ?? []).some((y) => cs.includes(y.c)) || (x.nodo.centro && cs.includes(x.nodo.centro.c))) return true;
    return x.hermanos.some((y, k) => k !== x.i && cs.includes(y.c) && (!despues || k > x.i));
  };
  const objetivoKey = (x) => objetivos.get(x);

  // R6: Maximizar va como Externo (sobre la línea) o dentro de un Externo, y con un Limitar en su alcance.
  for (const x of todos) {
    if (x.nodo.c !== 'maximizar') continue;
    const enLinea = x.lugar === 'linea' && !x.padre;
    const enExterno = x.padre && claseDe(x.padre.c) === 'externo';
    if (!enLinea && !enExterno) return fallo(base, 'estructural', 'R6', x.ruta);
  }
  // R7: Maximizar + Minimizar sobre el mismo objetivo: con Defensa, Bomba de Agua; sin ella, colapso.
  let especial = null;
  for (const x of todos) {
    if (x.nodo.c !== 'maximizar') continue;
    const par = todos.find((y) => y.nodo.c === 'minimizar' && objetivoKey(y) === objetivoKey(x));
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
  // R9: un círculo con sub-anillo necesita un Canal en su centro o un Traspasar dentro.
  for (const x of todos) {
    const d = x.nodo.dentro ?? [];
    if (!d.length) continue;
    if (x.nodo.centro?.c !== 'canal' && !d.some((y) => y.c === 'traspasar')) return fallo(base, 'energetico', 'R9', x.ruta);
  }
  // R10: con más de 6 círculos, un Núcleo en el primer nivel o en el centro.
  if (circulos >= CAP.nucleoDesde) {
    const nucleo = hoja.centro?.c === 'nucleo' || hoja.dentro.some((y) => y.c === 'nucleo') || hoja.linea.some((y) => y.c === 'nucleo');
    if (!nucleo) return fallo(base, 'estructural', 'R10', todos[CAP.nucleoDesde - 1]?.ruta ?? null);
  }

  // Estable. Riesgos (sólo si el trazo sale muy mal): sin Salvar en el
  // objetivo de un Maximizar, sin Respaldar en el de un Acelerar.
  const protegido = (obj, c) => todos.some((y) => y.nodo.c === c && objetivoKey(y) === obj);
  for (const x of todos) {
    if (x.nodo.c === 'maximizar' && !protegido(objetivoKey(x), 'salvar')) base.riesgos.salvar.push(x.ruta);
    if (x.nodo.c === 'acelerar' && !protegido(objetivoKey(x), 'respaldar')) base.riesgos.respaldar.push(x.ruta);
  }
  return { ...base, especial, canon: canonDe(hoja) };
}

/** Nombre de un tipo de fallo para el jugador. */
export const falloDe = (tipo) => CICLO.fallos[tipo] ?? null;
