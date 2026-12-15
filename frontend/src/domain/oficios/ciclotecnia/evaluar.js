/**
 * Ciclotecnia: las reglas ocultas (AgSt 2.11, modelo de energía).
 * Modelo: claude/ciclotecnia-modelo-energia.md.
 *
 * Determinista: la misma hoja da siempre el mismo resultado.
 *   1. Estructura (se corta en la primera que se rompe): R14, R15b, R1, R16, R13, R15,
 *      el Canal (R17: uno solo; R18: no es hijo de nadie).
 *   2. Simulación de la energía (motor.js).
 *   3. Reglas de energía, orden y conexión: se juntan TODAS las causas, cada una
 *      con su «por qué» en palabras. Manda la primera.
 *
 * → { estado: 'estable'|'fallo'|'desconocido'|'indeterminado', tipo, regla, culpable (ruta|null),
 *     causas: [{ regla, tipo, ruta, texto }], especial: 'bomba'|null,
 *     riesgos: { salvar: [ruta], respaldar: [ruta], repetir: [ruta] },
 *     canon, firma, circulos, prof, anillos, desconocidos: [ruta], dependencias: [{ regla, ruta, texto }],
 *     incoherentes: [{ ruta, texto }], sim: { activo: {id: pulso}, cargas, demanda, vuelve, entrada } }
 *
 * Lo desconocido no se inventa (2.10): los círculos de función desconocida
 * cumplen las reglas de lugar y capacidad; lo que depende de su función, o de
 * carreteras desconocidas, queda como dependencia. Sin fallos pero con algo
 * desconocido → «indeterminado»: se sostiene, sin afirmar que funcione.
 */
import { CICLO, claseDe, esTema, esDesconocido, esPosicion, esVacio, etiquetaDe, kDe, recorrer, contarCirculos, profundidad, anillosBase, canonDe, firmaDe, ocupados, capacidadDe, dirDe, hojasDe, parteDe, prefijoParte, rutaDe, enRuta } from './hoja.js';
import { simular } from './motor.js';
import { sentidos, fenomenos } from './sentido.js';

const CAP = CICLO.capacidad;
const M = CICLO.motor;
const CAR = CICLO.carreteras;
const FRENOS = new Set(['frenar', 'detener', 'limitar']);
const CON_POSICION = new Set(M.conPosicion);
const OPUESTOS = CICLO.opuestos;

/** «EX-03 (ᚱ Acelerar)» */
const quien = (n) => (n ? `${etiquetaDe(n)} (${kDe(n)} ${CICLO.circulos.find((c) => c.id === n.c)?.nombre ?? n.c})` : 'el Tema base');

/**
 * Objetivo de una función: su contenedor. En el base: desde el centro, todos;
 * dentro, el anterior en su orden (o el base si es el primero); sobre la línea, el base.
 * → id | 'base' | 'todos'
 */
function objetivoDe(x) {
  if (x.padre) return x.padre.id;
  if (x.lugar === 'centro') return 'todos';
  if (x.lugar === 'dentro') return x.i > 0 ? x.hermanos[x.i - 1].id : 'base';
  return 'base';
}

function fallo(base, tipo, regla, culpable, texto) {
  const causa = { regla, tipo, ruta: culpable, texto };
  return { ...base, estado: 'fallo', tipo, regla, culpable, causas: [causa] };
}

function evaluarHoja(hoja) {
  const todos = recorrer(hoja);
  const enlaces = hoja.enlaces ?? [];
  const circulos = contarCirculos(hoja);
  const prof = profundidad(hoja);
  const anillos = anillosBase(hoja);
  const desconocidos = todos.filter((x) => esDesconocido(x.nodo.c)).map((x) => x.ruta);
  const base = {
    estado: 'estable', tipo: null, regla: null, culpable: null, causas: [], especial: null,
    riesgos: { salvar: [], respaldar: [], repetir: [] }, canon: null, firma: firmaDe(hoja), circulos, prof, anillos,
    desconocidos, dependencias: [], incoherentes: [], sim: null, sentidos: {}, fenomenos: [],
  };
  const cxDesc = hoja.conexionesDesconocidas === true;
  const des = (regla, culpable, texto) => ({ ...base, estado: 'desconocido', tipo: 'desconocido', regla, culpable, causas: [{ regla, tipo: 'desconocido', ruta: culpable, texto }] });

  // ── 1. Estructura ─────────────────────────────────────────────────────
  if (hoja.mejoras > CICLO.mejorasMax) return des('R14', null, `El base tiene ${hoja.mejoras} Mejoras: con más de ${CICLO.mejorasMax}, el anillo reacciona de forma imprevisible.`);
  const doble = todos.find((x) => (x.nodo.mejoras ?? 0) >= 2);
  if (doble) return des('R15', doble.ruta, `${quien(doble.nodo)} tiene dos Mejoras: un círculo sólo admite una.`);
  if (!hoja.base) return fallo(base, 'ejecucion', 'R1', null, 'No hay Tema base: la hoja no tiene propósito.');
  for (const x of todos) {
    if (x.prof <= CAP.niveles || esPosicion(x.nodo.c)) continue;
    if (x.prof > CAP.niveles + 1 || x.lugar !== 'linea' || ocupados(x.nodo) > 0) {
      return fallo(base, 'estructural', 'R16', x.ruta, `${quien(x.nodo)} está demasiado adentro: a un círculo del segundo nivel sólo se le montan círculos sobre su línea, y nada más.`);
    }
  }
  const capBase = CAP.porAnilloBase * anillos;
  const dentroBase = hoja.dentro.filter((x) => !esPosicion(x.c)).length;
  if (dentroBase > capBase) return fallo(base, 'estructural', 'R13', ['dentro', capBase], `Dentro del base caben ${capBase} círculos (5 por anillo) y hay ${dentroBase}.`);
  for (const x of todos) {
    const cap = capacidadDe(x.nodo);
    if (ocupados(x.nodo) > cap) {
      const l = x.nodo.linea?.length ?? 0;
      const sobra = l > cap ? [...x.ruta, 'linea', cap] : [...x.ruta, 'dentro', Math.max(0, cap - l - (x.nodo.centro ? 1 : 0))];
      return fallo(base, 'estructural', 'R15', sobra, `${quien(x.nodo)} sostiene ${ocupados(x.nodo)} círculos y sólo le caben ${cap}${x.nodo.mejoras ? '' : ' (7 con una Mejora)'}.`);
    }
  }
  // 2.19: el Vacío, sólo en el círculo del base (ni en un anillo de Mejora ni dentro de otro), y sin carreteras.
  const vacioMal = todos.find((x) => esVacio(x.nodo.c) && !(x.prof === 1 && x.lugar === 'dentro' && x.i < CAP.porAnilloBase));
  if (vacioMal) return fallo(base, 'estructural', 'R25', vacioMal.ruta, `${quien(vacioMal.nodo)} está fuera del círculo del base: el Vacío sólo va dentro del base, nunca en un anillo de Mejora ni dentro de otro círculo.`);
  const vacioEnl = enlaces.findIndex((e) => [e.de, e.a].some((id) => esVacio(todos.find((x) => x.nodo.id === id)?.nodo.c)));
  if (vacioEnl >= 0) return fallo(base, 'estructural', 'R25', ['enlace', vacioEnl], 'El Vacío no se conecta con nada: ninguna carretera puede llegar a él ni salir de él.');
  // 2.19: la primera Mejora sólo es un piso con un Detallador y dos Mejoras.
  const piso = hoja.piso ?? [];
  if (piso.length && !(hoja.detallador && hoja.mejoras >= 2)) return fallo(base, 'estructural', 'R26', ['piso', 0], `Hay círculos sobre la primera Mejora, pero sólo es un piso con un Detallador por fuera y dos Mejoras en el base${hoja.detallador ? '' : ' (no hay Detallador)'}.`);
  if (piso.filter((x) => !esPosicion(x.c)).length > CAP.piso) return fallo(base, 'estructural', 'R26', ['piso', CAP.piso], `Sobre el piso caben ${CAP.piso} círculos.`);
  const canalHijo = todos.find((x) => x.nodo.c === 'canal');
  if (canalHijo) return fallo(base, 'estructural', 'R18', canalHijo.ruta, `${quien(canalHijo.nodo)} es hijo de otro círculo: el Canal no puede serlo, sólo se enchufa al base.`);
  const canales = hoja.canales ?? 0;
  if (canales === 0 && !cxDesc) return fallo(base, 'energetico', 'R17', null, 'No hay ningún ᛚ Canal enchufado al base: la energía no tiene por dónde entrar.');
  if (canales > 1) return fallo(base, 'energetico', 'R17', null, `Hay ${canales} Canales: la energía entra por varios lados a la vez y el Tema base no la sostiene.`);

  // ── 2. Simulación ─────────────────────────────────────────────────────
  const sim = simular(hoja);
  const { activo, llega, cargas, demanda } = sim;
  base.sim = {
    entrada: sim.entrada, vuelve: sim.vuelve, guardado: sim.guardado,
    activo: Object.fromEntries(activo), llega: Object.fromEntries(llega), cargas: Object.fromEntries(cargas), demanda: Object.fromEntries(demanda),
    repartido: sim.repartido,
  };
  const causas = [];
  const causa = (regla, tipo, ruta, texto) => causas.push({ regla, tipo, ruta, texto });
  const depende = (regla, ruta, texto) => base.dependencias.push({ regla, ruta, texto });
  const incoherente = (ruta, texto) => base.incoherentes.push({ ruta, texto });
  const porId = new Map(todos.map((x) => [x.nodo.id, x]));
  const nodoDe = (id) => (id === 'base' ? null : porId.get(id)?.nodo);
  const p = (id) => activo.get(id);
  const desconocidoEn = (x) => esDesconocido(x.nodo.c);

  // Energía que no llega.
  for (const x of todos) {
    const id = x.nodo.id;
    if (llega.has(id) || esVacio(x.nodo.c)) continue;
    incoherente(x.ruta, `${quien(x.nodo)} nunca recibe energía.`);
    if (x.padre && !llega.has(x.padre.id)) continue; // se informa sólo el de más arriba
    const corte = sim.cortes.find((c) => c.a === id);
    let porque;
    if (corte) porque = `la carretera cortada (ᛡ) entre ${quien(nodoDe(corte.de))} y ${etiquetaDe(x.nodo)} se lo impide`;
    else if (!x.padre && x.lugar === 'dentro' && !hoja.centro) porque = 'el base no tiene centro que se la reparta y ninguna carretera llega hasta él';
    else porque = 'ni su contenedor ni ninguna carretera se la llevan';
    const texto = `${quien(x.nodo)} no recibe energía: ${porque}.`;
    if (cxDesc) depende('R9', x.ruta, `${texto} Las conexiones se desconocen.`);
    else causa('R9', 'energetico', x.ruta, texto);
  }
  // Energía que no alcanza.
  const hayNucleo = todos.some((x) => x.nodo.c === 'nucleo' && activo.has(x.nodo.id));
  const hayDeposito = todos.some((x) => x.nodo.c === 'deposito' && activo.has(x.nodo.id));
  for (const x of todos) {
    const id = x.nodo.id;
    if (!llega.has(id) || activo.has(id)) continue;
    const pista = !hayNucleo ? 'nadie le reparte lo que falta (eso lo hace un Núcleo con lo que guarda un Depósito)'
      : !hayDeposito ? 'el Núcleo no tiene energía guardada que repartir: falta un Depósito'
        : 'lo guardado no alcanza';
    const texto = `${quien(x.nodo)} necesita ${demanda.get(id)} cargas y recibió ${cargas.get(id) ?? 0}: ${pista}. Otra carretera que le lleve energía también sirve.`;
    if (cxDesc) depende('R19', x.ruta, texto);
    else causa('R19', 'energetico', x.ruta, texto);
  }
  if (hayDeposito && !hayNucleo && sim.guardado > 0) incoherente(todos.find((x) => x.nodo.c === 'deposito').ruta, `El Depósito guardó ${sim.guardado} cargas, pero no hay Núcleo que las reparta.`);
  // El circuito se cierra en el base.
  if (sim.vuelve === null && (hoja.canales ?? 0) === 1) {
    const texto = 'La energía no vuelve al Tema base: el circuito queda abierto. Lo cierra un anillo completo sobre su línea, o una carretera que llegue al base.';
    if (cxDesc) depende('R20', null, texto);
    else causa('R20', 'energetico', null, texto);
  }
  if (cxDesc && (hoja.canales ?? 0) === 0) depende('R17', null, 'No se sabe por dónde entra la energía: no hay Canal y las conexiones se desconocen.');
  // R10: con muchos círculos en el base, un Núcleo que coordine.
  // 2.19: muchos círculos piden Protección (cortocircuito) y Vacío (el base se desestabiliza).
  const cuantos = todos.filter((x) => !esVacio(x.nodo.c)).length;
  const posibleDesc = desconocidos.length > 0;
  if (cuantos >= CAP.proteccionDesde && !hoja.proteccion) {
    const texto = `Con ${cuantos} círculos, la energía de los Externos se dispara hacia los Internos y la hoja hace cortocircuito: falta una Protección por fuera de todo.`;
    if (posibleDesc) depende('R23', null, `${texto} No se sabe si alguno de sus círculos desconocidos cumple esa función.`);
    else causa('R23', 'energetico', null, texto);
  }
  if (cuantos >= CAP.vacioDesde && !todos.some((x) => esVacio(x.nodo.c))) {
    const texto = `Con ${cuantos} círculos, la energía de rebote no tiene adónde ir y el base se desestabiliza: falta un Vacío en el círculo del base.`;
    if (posibleDesc) depende('R24', null, `${texto} No se sabe si alguno de sus círculos desconocidos cumple esa función.`);
    else causa('R24', 'catastrofico', null, texto);
  }
  if (hoja.detallador && !piso.length) incoherente(null, 'El Detallador no tiene ningún piso que sostener: no hace nada.');
  const enBase = todos.filter((x) => x.prof === 1 && !esPosicion(x.nodo.c));
  if (enBase.length >= CAP.nucleoDesde && !enBase.some((x) => x.nodo.c === 'nucleo' && activo.has(x.nodo.id))) {
    const posibles = enBase.filter(desconocidoEn);
    const texto = `Hay ${enBase.length} círculos en el base y ningún Núcleo activo en el primer nivel que coordine la energía: llega desordenada.`;
    if (posibles.length) depende('R10', posibles[0].ruta, `${texto} Sólo podría serlo ${posibles.length <= 2 ? posibles.map((x) => etiquetaDe(x.nodo)).join(' o ') : `alguno de sus ${posibles.length} círculos desconocidos`}.`);
    else causa('R10', 'ejecucion', enBase[CAP.nucleoDesde - 1].ruta, texto);
  }
  // R2: un Tema dentro de la hoja tiene que devolver la energía por una carretera.
  for (const x of todos) {
    if (!esTema(x.nodo.c)) continue;
    if (x.lugar === 'centro') { causa('R2', 'estructural', x.ruta, `${quien(x.nodo)} está en un centro: un Tema no puede repartir la energía de otro círculo.`); continue; }
    if (!llega.has(x.nodo.id)) continue;
    const devuelve = enlaces.some((e, i) => CAR[e.tipo]?.energia !== 'corta' && (e.de === x.nodo.id || (CAR[e.tipo]?.energia === 'ambos' && e.a === x.nodo.id)) && [...sim.disparadas].some((k) => k.endsWith(`#e${i}`) && k.startsWith(`${x.nodo.id}>`)));
    if (devuelve) continue;
    const texto = `${quien(x.nodo)} recibe energía pero no la devuelve: un Tema dentro de la hoja necesita una carretera de salida.`;
    if (cxDesc) depende('R2', x.ruta, texto);
    else causa('R2', 'estructural', x.ruta, texto);
  }

  // ── 3. Funciones: orden y conexión ────────────────────────────────────
  const objetivos = new Map(todos.filter((x) => ['funcion', 'auxiliar'].includes(claseDe(x.nodo.c))).map((x) => [x.nodo.id, objetivoDe(x)]));
  const obj = (x) => objetivos.get(x.nodo.id);
  const limitarCentro = hoja.centro?.c === 'limitar' ? porId.get(hoja.centro.id) : null;
  const alcance = (x, cs) => [
    ...(x.nodo.dentro ?? []), ...(x.nodo.linea ?? []), ...(x.nodo.centro ? [x.nodo.centro] : []),
    ...x.hermanos.filter((_, k) => k !== x.i),
    ...(limitarCentro && limitarCentro.nodo !== x.nodo ? [limitarCentro.nodo] : []),
  ].filter((y) => cs.includes(y.c)).map((y) => porId.get(y.id));
  // ¿La función de A llega a B? Mismo objetivo, A en el centro del base, o una carretera que lleve funciones (no el Puente).
  const funcionLlega = (a, b) => {
    if (obj(a) && obj(a) === obj(b)) return { ok: true };
    if (obj(a) === 'todos') return { ok: true };
    const camino = enlaces.filter((e) => (e.de === a.nodo.id && e.a === b.nodo.id) || (e.a === a.nodo.id && e.de === b.nodo.id && CAR[e.tipo]?.energia === 'ambos'));
    if (camino.some((e) => CAR[e.tipo]?.funcion)) return { ok: true };
    return { ok: false, puente: camino.some((e) => e.tipo === 'traspasar') };
  };
  const activos = (c) => todos.filter((x) => x.nodo.c === c && activo.has(x.nodo.id));

  let especial = null;
  // R7: Maximizar + Minimizar sobre el mismo objetivo: con Defensa, Bomba de Agua; sin ella, estalla.
  for (const x of activos('maximizar')) {
    const pareja = activos('minimizar').find((y) => obj(y) === obj(x));
    if (!pareja) continue;
    if (!activos('defensa').length) causa('R7', 'catastrofico', pareja.ruta, `${quien(pareja.nodo)} y ${quien(x.nodo)} tiran del mismo objetivo hacia los dos extremos y no hay ninguna Defensa que lo contenga.`);
    else especial = 'bomba';
  }
  // R6: Maximizar necesita un Limitar conectado que se active antes.
  for (const x of activos('maximizar')) {
    const lims = activos('limitar');
    const conectados = lims.map((l) => ({ l, f: funcionLlega(l, x) })).filter((y) => y.f.ok);
    const tipo = circulos >= CICLO.cd.catastroficoDesde ? 'catastrofico' : 'energetico';
    if (!conectados.length) {
      const puente = lims.find((l) => funcionLlega(l, x).puente);
      const porque = puente ? `el Puente entre ${etiquetaDe(puente.nodo)} y ${etiquetaDe(x.nodo)} lleva energía, pero no la función del Limitar`
        : lims.length ? 'hay un Limitar, pero no está conectado con él (ni comparten objetivo ni los une una carretera que lleve funciones)'
          : 'no hay ningún Limitar activo';
      causa('R6', tipo, x.ruta, `${quien(x.nodo)} no tiene tope: ${porque}.`);
      continue;
    }
    const antes = conectados.filter((y) => p(y.l.nodo.id) < p(x.nodo.id));
    if (!antes.length) causa('R6', tipo, x.ruta, `${quien(x.nodo)} se activa en el pulso ${p(x.nodo.id)} y su Limitar (${etiquetaDe(conectados[0].l.nodo)}) en el ${p(conectados[0].l.nodo.id)}: llega al máximo antes de tener tope.`);
  }
  // R8 y R5: Acelerar necesita un freno que se active DESPUÉS; con Frenar en el mismo pulso, se anulan.
  for (const x of activos('acelerar')) {
    const frenos = alcance(x, [...FRENOS]).filter((y) => y && activo.has(y.nodo.id));
    const mismo = frenos.find((y) => y.nodo.c === 'frenar' && p(y.nodo.id) === p(x.nodo.id));
    if (mismo) { causa('R8', 'funcional', x.ruta, `${quien(x.nodo)} y ${quien(mismo.nodo)} se activan en el mismo pulso (${p(x.nodo.id)}): uno acelera lo que el otro frena y se anulan.`); continue; }
    if (frenos.some((y) => p(y.nodo.id) > p(x.nodo.id))) continue;
    if (frenos.length) {
      const f = frenos[0];
      causa('R5', 'funcional', x.ruta, `${quien(f.nodo)} se activa en el pulso ${p(f.nodo.id)} y ${quien(x.nodo)} en el ${p(x.nodo.id)}: frena antes de que haya algo que frenar.`);
    } else {
      causa('R5', x.hermanos.length >= 5 ? 'estructural' : 'energetico', x.ruta, `${quien(x.nodo)} no tiene ningún freno a su alcance (Frenar, Detener o Limitar): acelera y nunca para.`);
    }
  }
  // R21: Posiciones opuestas sobre el mismo círculo se anulan; una Posición sin sentido no hace nada.
  for (const x of todos) {
    if (!esPosicion(x.nodo.c)) continue;
    const padreC = x.padre ? x.padre.c : hoja.base;
    if (!CON_POSICION.has(padreC)) incoherente(x.ruta, `${quien(x.nodo)} está sobre algo que no tiene efecto que orientar: no hace nada.`);
  }
  const contenedores = [{ nodo: null, hijos: [hoja.centro, ...hoja.linea, ...hoja.dentro] }, ...todos.map((x) => ({ nodo: x.nodo, hijos: [x.nodo.centro, ...(x.nodo.linea ?? []), ...(x.nodo.dentro ?? [])] }))];
  for (const { nodo, hijos } of contenedores) {
    const dirs = hijos.filter((y) => y && esPosicion(y.c));
    for (const [a, b] of OPUESTOS) {
      const ya = dirs.find((y) => y.dir === a);
      const yb = dirs.find((y) => y.dir === b);
      if (ya && yb) causa('R21', 'funcional', porId.get(yb.id).ruta, `${quien(ya)} y ${quien(yb)} sobre ${nodo ? etiquetaDe(nodo) : 'el base'} apuntan ${dirDe(a).nombre} y ${dirDe(b).nombre} a la vez: se anulan.`);
    }
  }
  // R22: Concentrar y Dispersar sobre el mismo objetivo.
  for (const x of activos('concentrar')) {
    const y = activos('dispersar').find((z) => obj(z) === obj(x));
    if (y) causa('R22', 'funcional', y.ruta, `${quien(x.nodo)} lleva el efecto a un punto y ${quien(y.nodo)} lo esparce: se anulan.`);
  }
  // R27: dos Invertir sobre el mismo objetivo se anulan.
  for (const x of activos('invertir')) {
    const y = activos('invertir').find((z) => z !== x && obj(z) === obj(x));
    if (y && x.nodo.id < y.nodo.id) causa('R27', 'funcional', y.ruta, `${quien(x.nodo)} y ${quien(y.nodo)} dan vuelta el mismo efecto dos veces: se anulan.`);
  }
  // Carreteras que no llevan nada.
  enlaces.forEach((e, i) => {
    if (e.tipo === 'desconectar') return;
    if (![...sim.disparadas].some((k) => k.endsWith(`#e${i}`))) incoherente(['enlace', i], `La carretera ${CICLO.circulos.find((c) => c.id === e.tipo)?.k} de ${etiquetaDe(nodoDe(e.de))} a ${etiquetaDe(nodoDe(e.a))} no lleva nada.`);
  });

  // Riesgos (sólo si el trazo sale muy mal): protección que no llegó antes.
  const protegido = (x, c) => activos(c).some((y) => obj(y) === obj(x) && p(y.nodo.id) <= p(x.nodo.id));
  for (const x of activos('maximizar')) if (!protegido(x, 'salvar')) base.riesgos.salvar.push(x.ruta);
  for (const x of activos('acelerar')) if (!protegido(x, 'respaldar')) base.riesgos.respaldar.push(x.ruta);
  for (const x of [...activos('repetir'), ...activos('eco')]) if (!activos('limitar').some((y) => obj(y) === obj(x) || obj(y) === 'todos')) base.riesgos.repetir.push(x.ruta);

  // 2.20: hacia dónde va cada función (Invertir la da vuelta) y lo que forman: turbinas y tornados.
  const sent = sentidos(todos, { objetivoDe, activo: (id) => activo.has(id) });
  base.sentidos = Object.fromEntries(sent);
  base.fenomenos = fenomenos(hoja, todos, sent, (id) => activo.has(id));
  const canon = canonDe(hoja);
  if (causas.length) {
    const [c0] = causas;
    return { ...base, estado: 'fallo', tipo: c0.tipo, regla: c0.regla, culpable: c0.ruta, causas, especial, canon };
  }
  if (desconocidos.length || base.dependencias.length || cxDesc) return { ...base, estado: 'indeterminado', tipo: 'indeterminado', especial, canon };
  return { ...base, especial, canon };
}

/**
 * Evalúa una hoja; con círculos diagramados (2.21), el diagrama entero.
 * Cada parte se evalúa como siempre; además:
 *   R28  un diagramado recibe la energía por su ancla: suelto o con el ancla
 *        apagada, no le llega.
 *   R29  Creación y Destrucción unidas por algo que lleva funciones chocan
 *        (un ᛠ Puente las separa): catastrófico.
 *   R30  con muchos círculos en total, la Protección del principal envuelve el diagrama.
 *   R31  y el Vacío del principal absorbe el rebote de todo.
 *   R32  diagramar mal no tiene techo: en un diagrama grande, cualquier fallo
 *        corre por las uniones y se vuelve catastrófico (el daño crece con los círculos).
 * Las rutas de un diagramado llevan el prefijo ['diagrama', k, 'hoja'].
 * → lo de siempre (del diagrama entero; `sim` y `sentidos` son del principal)
 *   + diagrama: [{ estado, tipo, sim, circulos, llega }]
 */
export function evaluar(hoja) {
  return conocido(hoja, evaluarTodo(hoja));
}

/**
 * 2.44: un diseño oculto con `resuelve` es la decisión del DM sobre una hoja que
 * las reglas dejan «imprevisible» (p. ej. R14, tres Mejoras en el base): esa hoja
 * exacta funciona. Sólo cambia lo desconocido; un fallo sigue siendo un fallo.
 */
function conocido(hoja, ev) {
  if (ev.estado !== 'desconocido') return ev;
  const canon = ev.canon ?? canonDe(hoja);
  if (!canon?.resuelve) return ev;
  return { ...ev, estado: 'estable', tipo: null, regla: null, culpable: null, causas: [], canon, resuelto: ev.regla };
}

function evaluarTodo(hoja) {
  const dg = hoja.diagrama ?? [];
  if (!dg.length) return evaluarHoja(hoja);
  const hojas = hojasDe(hoja);
  const evs = hojas.map(evaluarHoja);
  const [ev0] = evs;
  const cap = CICLO.capacidad;
  const pre = (en, ruta) => (Array.isArray(ruta) ? [...prefijoParte(en), ...ruta] : en ? prefijoParte(en) : ruta ?? null);
  const causas = [];
  const dependencias = [];
  const incoherentes = [];
  const desconocidos = [];
  const fenomenos = [];
  const riesgos = { salvar: [], respaldar: [], repetir: [] };
  const deParte = (en) => {
    const ev = evs[en];
    const rutas = (l) => l.map((c) => ({ ...c, ruta: pre(en, c.ruta), ...(en ? { texto: `En ${parteDe(en)}: ${c.texto}` } : {}) }));
    return {
      causas: ev.estado === 'fallo' ? rutas(ev.causas) : [],
      dependencias: rutas(ev.dependencias), incoherentes: rutas(ev.incoherentes),
      desconocidos: ev.desconocidos.map((r) => pre(en, r)), fenomenos: ev.fenomenos.map((f) => ({ ...f, ruta: pre(en, f.ruta) })),
    };
  };
  const juntar = (p) => {
    causas.push(...p.causas); dependencias.push(...p.dependencias); incoherentes.push(...p.incoherentes);
    desconocidos.push(...p.desconocidos); fenomenos.push(...p.fenomenos);
  };
  hojas.forEach((_, en) => { for (const k of Object.keys(riesgos)) riesgos[k].push(...(evs[en].riesgos?.[k] ?? []).map((r) => pre(en, r))); });
  juntar(deParte(0));
  const cxAlguna = hojas.some((h) => h.conexionesDesconocidas);
  const conDesc = (en) => hojas[en].conexionesDesconocidas || evs[en].desconocidos.length > 0;
  const nombreDe = (en, id) => { const n = enRuta(hojas[en], rutaDe(hojas[en], id) ?? []); return n ? `${etiquetaDe(n)} (${kDe(n)})` : '?'; };
  const llega = [];
  dg.forEach((d, k) => {
    const en = k + 1;
    const quien = parteDe(en);
    const a = d.ancla && rutaDe(hojas[d.ancla.en], d.ancla.id) ? d.ancla : null;
    let ok = false;
    if (!a) {
      const texto = `${quien[0].toUpperCase()}${quien.slice(1)} no se apoya en ningún círculo: la energía no tiene por dónde llegarle.`;
      if (cxAlguna) dependencias.push({ regla: 'R28', ruta: pre(en, []), texto: `${texto} No se sabe dónde se une.` });
      else causas.push({ regla: 'R28', tipo: 'energetico', ruta: pre(en, []), texto });
    } else {
      const host = evs[a.en];
      const ruta = pre(a.en, rutaDe(hojas[a.en], a.id));
      if (host.sim && host.sim.activo[a.id] !== undefined) ok = true;
      else if (host.sim || host.estado !== 'fallo') {
        const texto = `${quien[0].toUpperCase()}${quien.slice(1)} no recibe energía: ${nombreDe(a.en, a.id)}, en ${parteDe(a.en)}, nunca se activa.`;
        if (conDesc(a.en)) dependencias.push({ regla: 'R28', ruta, texto });
        else causas.push({ regla: 'R28', tipo: 'energetico', ruta, texto });
      }
      const t1 = hojas[a.en].base;
      const t2 = d.hoja.base;
      if (t1 && t2 && t1 !== t2 && CICLO.carreteras[d.union]?.funcion) {
        causas.push({ regla: 'R29', tipo: 'catastrofico', ruta, texto: `${parteDe(a.en)[0].toUpperCase()}${parteDe(a.en).slice(1)} (${kDe({ c: t1 })}) y ${quien} (${kDe({ c: t2 })}) tienen Temas opuestos y la unión ${kDe({ c: d.union })} les mezcla las funciones: Creación y Destrucción chocan. Un ᛠ Puente sólo pasa la energía.` });
      }
    }
    llega.push(ok);
  });
  // Lo de todo el diagrama.
  const cuantos = hojas.reduce((s, h) => s + recorrer(h).filter((x) => !esVacio(x.nodo.c)).length, 0);
  const algunDesc = desconocidos.length > 0 || evs.some((e) => e.desconocidos.length);
  const principal = hojas[0];
  const propios = recorrer(principal).filter((x) => !esVacio(x.nodo.c)).length;
  if (cuantos >= cap.proteccionDesde && !principal.proteccion && propios < cap.proteccionDesde) {
    const texto = `El diagrama suma ${cuantos} círculos: la energía de los Externos se dispara hacia los Internos y todo hace cortocircuito. La Protección del principal tiene que envolver el diagrama entero.`;
    if (algunDesc) dependencias.push({ regla: 'R30', ruta: null, texto: `${texto} No se sabe si alguno de sus círculos desconocidos cumple esa función.` });
    else causas.push({ regla: 'R30', tipo: 'energetico', ruta: null, texto });
  }
  if (cuantos >= cap.vacioDesde && !recorrer(principal).some((x) => esVacio(x.nodo.c)) && propios < cap.vacioDesde) {
    const texto = `El diagrama suma ${cuantos} círculos y la energía de rebote no tiene adónde ir: hace falta un Vacío en el círculo del base del principal.`;
    if (algunDesc) dependencias.push({ regla: 'R31', ruta: null, texto: `${texto} No se sabe si alguno de sus círculos desconocidos cumple esa función.` });
    else causas.push({ regla: 'R31', tipo: 'catastrofico', ruta: null, texto });
  }
  for (let en = 1; en < hojas.length; en += 1) juntar(deParte(en));

  const circulos = hojas.reduce((s, h) => s + contarCirculos(h), 0);
  const base = {
    ...ev0, firma: firmaDe(hoja), canon: canonDe(hoja), circulos, prof: Math.max(...evs.map((e) => e.prof)),
    causas: [], dependencias, incoherentes, desconocidos, fenomenos, riesgos,
    especial: evs.find((e) => e.especial)?.especial ?? null,
    diagrama: dg.map((_, k) => ({ estado: evs[k + 1].estado, tipo: evs[k + 1].tipo, sim: evs[k + 1].sim, circulos: evs[k + 1].circulos, llega: llega[k] })),
  };
  const raro = evs.findIndex((e) => e.estado === 'desconocido');
  if (raro >= 0) {
    const e = evs[raro];
    return { ...base, estado: 'desconocido', tipo: 'desconocido', regla: e.regla, culpable: pre(raro, e.culpable), causas: deParte(raro).causas.length ? deParte(raro).causas : e.causas.map((c) => ({ ...c, ruta: pre(raro, c.ruta) })) };
  }
  if (causas.length) {
    if (circulos >= CICLO.diagramar.arrastreDesde) causas.push({ regla: 'R32', tipo: 'catastrofico', ruta: null, texto: `El fallo corre por las ${dg.length} unión${dg.length === 1 ? '' : 'es'} del diagrama y arrastra a sus ${circulos} círculos.` });
    const [c0] = causas;
    const tipo = causas.some((c) => c.regla === 'R32') ? 'catastrofico' : c0.tipo;
    return { ...base, estado: 'fallo', tipo, regla: c0.regla, culpable: c0.ruta, causas };
  }
  if (desconocidos.length || dependencias.length || cxAlguna) return { ...base, estado: 'indeterminado', tipo: 'indeterminado', regla: null, culpable: null };
  return { ...base, estado: 'estable', tipo: null, regla: null, culpable: null };
}

/** Nombre de un tipo de fallo para el jugador. */
export const falloDe = (tipo) => CICLO.fallos[tipo] ?? null;
