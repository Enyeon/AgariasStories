/**
 * Proyectos de la Forja (AgSt 1.60): del diseño a la obra.
 *
 *   iniciarProyecto   reserva los materiales (bolsas → inventario → compra),
 *                     paga lo que haga falta y copia el diseño con sus etapas.
 *   trabajarProyecto  invierte horas de la jornada. Al completar una etapa se
 *                     tira con el método elegido: éxito (calidad), fallo por
 *                     poco (más horas), fallo (−calidad), pifia (herramienta
 *                     mellada, material que reponer, y con dos pifias la pieza
 *                     queda inutilizable). Algunas etapas esperan días.
 *   reponerMaterial   paga lo perdido en una pifia para seguir.
 *   entregarObra      la obra al inventario, con su calidad, valor y efectos.
 *   recogerChatarra   de una pieza inutilizable vuelve la mitad del material.
 *   montarTaller      tu forja propia.
 *
 * Todas son puras: reciben la ficha y devuelven una copia nueva.
 */
import { FORJA, METODOS, CALIDADES, FUENTES_MAGIA, RAREZAS, COMBUSTIBLE, materialDe, FUENTES, calidadDe, CATEGORIAS, formaDe } from './datos.js';
import { calcular, partesDe, normalizarDiseno, DISENOS_MAX } from './diseno.js';
import { forjaDe, PROYECTOS_MAX, OBRAS_MAX, LOG_MAX } from './estado.js';
import { herramientaPara, objetoPara } from './perfil.js';
import { practicar } from './saberes.js';
import { juegoDe } from './juegos.js';
import { sacar, keyOf } from '../core/bolsas.js';
import { refMaterial } from '../core/recompensas.js';
import { dados, pruebaPj, textoTirada } from '../core/dados.js';
import { HORAS_DIA, HORAS_MAX } from '../core/estado.js';
import { cansancio } from '../core/cansancio.js';
import { pay, coinsInCp, formatCp } from '../../money.js';
import { createItem } from '../../schema.js';
import { moldesDe, gastarMolde, itemMolde, registrarDescubrimientos, durabilidadMaterial as durabilidadDe } from './moldes.js';

const clone = (v) => structuredClone(v);
const ORDEN_CAL = ['pobre', 'comun', 'fina', 'excepcional'];
const idProy = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
/** Precio de comprar en la forja una unidad básica que te falta: 1,5 × su valor. PROPUESTA */
const RECARGO_COMPRA = 1.5;

function estadoEn(c) {
  c.oficios ??= {};
  c.oficios.estado = { ...(c.oficios.estado ?? {}) };
  const f = forjaDe(c);
  c.oficios.estado.forja = f;
  return f;
}
/** Planos aprendidos (Set) de una ficha. */
export const planosDe = (character) => new Set(Object.keys(forjaDe(character).planos ?? {}));
const log = (p, dia, texto) => { p.log = [{ dia, texto }, ...p.log].slice(0, LOG_MAX); };

// ── Materiales ─────────────────────────────────────────────────────────

/** Cuánto tiene el PJ de un material, por calidad (bolsa + inventario). */
export function existenciasMaterial(character, material) {
  const out = { pobre: 0, comun: 0, fina: 0, excepcional: 0 };
  const contenido = character?.oficios?.bolsas?.[material.oficio]?.contenido ?? {};
  for (const cal of ORDEN_CAL) {
    out[cal] += Number(contenido[keyOf(material.recurso, cal)]) || 0;
    const ref = refMaterial(material.oficio, material.recurso, cal);
    for (const it of character?.equipment?.items ?? []) if (it.ref === ref) out[cal] += Number(it.quantity) || 0;
  }
  return out;
}

/**
 * Plan de materiales para un diseño con las calidades elegidas por parte.
 * → { usos: [{ parte, material, calidad, n, desde }], faltan: [{ parte, nombre, n }], comprarCp, matQ, materialesCp }
 */
export function planMateriales(character, diseno, calidades = {}) {
  const partes = partesDe(diseno).filter((p) => p.activa);
  const usos = [];
  const faltan = [];
  let comprarCp = 0;
  let qTotal = 0;
  let nTotal = 0;
  let materialesCp = 0;
  // Las existencias se van gastando parte a parte (dos partes de acero).
  const quedan = new Map();
  for (const p of partes) {
    const m = p.material;
    if (!m) { faltan.push({ parte: p.nombre, nombre: '—', n: p.n }); continue; }
    if (!quedan.has(m.id)) quedan.set(m.id, existenciasMaterial(character, m));
    const stock = quedan.get(m.id);
    const cal = ORDEN_CAL.includes(calidades[p.id]) ? calidades[p.id] : 'comun';
    let falta = p.n;
    const tengo = Math.min(falta, stock[cal]);
    if (tengo) { usos.push({ parte: p.id, material: m.id, calidad: cal, n: tengo, desde: 'propio' }); stock[cal] -= tengo; falta -= tengo; }
    if (falta && m.compra && cal === 'comun') {
      const cp = Math.round(m.valorCp('comun') * RECARGO_COMPRA * falta);
      usos.push({ parte: p.id, material: m.id, calidad: 'comun', n: falta, desde: 'compra', cp });
      comprarCp += cp;
      falta = 0;
    }
    if (falta) faltan.push({ parte: p.nombre, nombre: `${m.nombre} (${cal === 'comun' ? 'común' : cal})`, n: falta, compra: m.compra });
    qTotal += (FORJA.calidadMaterial[cal] ?? 0) * p.n;
    nTotal += p.n;
    materialesCp += m.valorCp(cal) * p.n;
  }
  return { usos, faltan, comprarCp, matQ: nTotal ? qTotal / nTotal : 0, materialesCp: Math.round(materialesCp) };
}

/** Saca de bolsas e inventario lo que dice el plan (muta `c`). → consumidos */
function gastarMateriales(c, plan) {
  const consumidos = [];
  for (const u of plan.usos) {
    if (u.desde !== 'propio') continue;
    const m = materialDe(u.material);
    let falta = u.n;
    const b = c.oficios?.bolsas?.[m.oficio];
    if (b?.contenido) {
      const s = sacar(b.contenido, m.recurso, u.calidad, falta);
      b.contenido = s.contenido;
      falta -= s.sacado;
    }
    const ref = refMaterial(m.oficio, m.recurso, u.calidad);
    for (let i = c.equipment.items.length - 1; i >= 0 && falta > 0; i -= 1) {
      const it = c.equipment.items[i];
      if (it.ref !== ref) continue;
      const q = Number(it.quantity) || 0;
      const quita = Math.min(q, falta);
      falta -= quita;
      if (q - quita > 0) it.quantity = q - quita;
      else c.equipment.items.splice(i, 1);
    }
    consumidos.push({ oficio: m.oficio, recurso: m.recurso, calidad: u.calidad, n: u.n });
  }
  for (const u of plan.usos) {
    if (u.desde !== 'compra') continue;
    const m = materialDe(u.material);
    consumidos.push({ oficio: m.oficio, recurso: m.recurso, calidad: 'comun', n: u.n });
  }
  return consumidos;
}

// ── Taller ─────────────────────────────────────────────────────────────

/** Monta tu forja: con los materiales de tus bolsas o pagando. → { character } o { error } */
export function montarTaller(character, { pagando = false } = {}) {
  const c = clone(character);
  const f = estadoEn(c);
  if (f.taller.montado) return { error: 'Ya tienes tu forja montada.' };
  const cfg = FORJA.taller.montar;
  if (pagando) {
    const p = pay(c.equipment.coins, cfg.costoCp);
    if (!p.ok) return { error: `Montar la forja cuesta ${formatCp(cfg.costoCp)}.` };
    c.equipment.coins = p.coins;
  } else {
    for (const r of cfg.requisitos) {
      const tiene = Object.entries(c.oficios?.bolsas?.[r.oficio]?.contenido ?? {}).filter(([k]) => k.split('|')[0] === r.recurso).reduce((t, [, n]) => t + n, 0);
      if (tiene < r.n) return { error: `Te falta ${FUENTES[r.oficio].nombreDe(r.recurso).toLowerCase()} (${tiene}/${r.n}).` };
    }
    for (const r of cfg.requisitos) {
      let falta = r.n;
      const b = c.oficios.bolsas[r.oficio];
      for (const cal of ORDEN_CAL) {
        if (!falta) break;
        const s = sacar(b.contenido, r.recurso, cal, falta);
        b.contenido = s.contenido;
        falta -= s.sacado;
      }
    }
  }
  f.taller.montado = true;
  return { character: c };
}

/**
 * ¿Dónde puedes trabajar este diseño? → { propio: { ok, motivo }, alquilado: { ok, cpPorDia } }
 * Tu forja necesita estar montada y tus herramientas de cada proceso.
 */
export function talleres(character, calc, ajustes = null) {
  const f = forjaDe(character);
  const procesos = [...new Set(calc.etapas.map((e) => e.proceso))];
  const sinHerr = procesos.filter((p) => !herramientaPara(character, p));
  const propio = !f.taller.montado ? { ok: false, motivo: 'Todavía no montaste tu forja.' }
    : sinHerr.length ? { ok: false, motivo: `Te faltan herramientas: ${[...new Set(sinHerr.map((p) => FORJA.herramientas[p === 'mecanismoExtra' ? 'mecanismo' : p]?.nombre))].join(', ')}.` }
    : { ok: true };
  return { propio, alquilado: { ok: true, cpPorDia: ajustes?.alquilerCp ?? FORJA.taller.alquilado.cpPorDia } };
}

// ── Iniciar ────────────────────────────────────────────────────────────

/**
 * Empieza un proyecto. → { character, proyecto, gastoCp } o { error }
 * opts = { diseno, taller, calidades, fuente, dia, rango, lanzador }
 */
export function iniciarProyecto(character, { diseno, taller = 'propio', calidades = {}, fuente = null, dia = 0, rango = 0, lanzador = null, saberes = null, aprobacion = null, ajustes = null }) {
  const f0 = forjaDe(character);
  if (f0.proyectos.length >= PROYECTOS_MAX) return { error: `Ya tienes ${PROYECTOS_MAX} obras en marcha. Termina alguna antes.` };
  const d = { ...diseno, fuente: fuente ?? diseno.fuente ?? null };
  // Efectos inventados: sólo con la aprobación del DM, y con la rareza que él fijó.
  if (d.otros?.length) {
    if (!aprobacion) return { error: 'El DM tiene que aprobar tus efectos inventados antes de forjar.' };
    d.otros = d.otros.map((o, i) => ({ ...o, rareza: aprobacion.rarezas?.[i] ?? o.rareza }));
  }
  // 1.99: los planos y los moldes se comprueban con la propia ficha (no con lo que diga la pantalla).
  const calc = calcular(d, { rango, saberes, tiempo: ajustes?.tiempo ?? 1, moldes: moldesDe(character), planos: planosDe(character) });
  if (!calc.ok) return { error: calc.faltan[0] };
  const t = talleres(character, calc, ajustes);
  if (!t[taller]?.ok) return { error: t[taller]?.motivo ?? 'Ese taller no está disponible.' };

  const plan = planMateriales(character, d, calidades);
  if (plan.faltan.length) return { error: `Te faltan materiales: ${plan.faltan.map((x) => `${x.n}× ${x.nombre}`).join(', ')}.` };

  let gastoCp = plan.comprarCp;
  const c = clone(character);
  // El molde se toma antes de tocar el inventario (sacar materiales o un pergamino mueve las posiciones).
  const molde = calc.fundicion?.molde ?? null;
  const moldeObj = molde && Number.isInteger(molde.index) ? c.equipment.items[molde.index] : null;
  if (molde && !moldeObj) return { error: 'No tienes un molde con durabilidad para fundir esta pieza.' };
  let pergamino = -1;
  if (calc.magia) {
    const fm = FUENTES_MAGIA[d.fuente];
    if (d.fuente === 'propia' && !lanzador) return { error: 'No lanzas conjuros: usa un grimorio, un pergamino o un encantador.' };
    if (d.fuente === 'grimorio' && objetoPara(c, fm.patron) < 0) return { error: 'No llevas ningún grimorio en el inventario.' };
    if (d.fuente === 'pergamino') {
      pergamino = objetoPara(c, fm.patron);
      if (pergamino < 0) return { error: 'No llevas ningún pergamino de conjuro en el inventario.' };
    }
    // Los componentes de la magia (polvos, tintas, focos) se pagan siempre; un encantador cobra además su parte.
    gastoCp += RAREZAS[calc.magia.rareza].costoCp * (d.fuente === 'tercero' ? 1 + fm.costoMult : 1);
  }
  gastoCp = Math.round(gastoCp);
  if (gastoCp > 0) {
    const p = pay(c.equipment.coins, gastoCp);
    if (!p.ok) return { error: `Necesitas ${formatCp(gastoCp)} (materiales que comprar y componentes de la magia). Tienes ${formatCp(coinsInCp(c.equipment.coins))}.` };
    c.equipment.coins = p.coins;
  }
  if (pergamino >= 0) {
    const it = c.equipment.items[pergamino];
    const q = (Number(it.quantity) || 0) - 1;
    if (q > 0) it.quantity = q;
    else c.equipment.items.splice(pergamino, 1);
  }
  const consumidos = gastarMateriales(c, plan);
  // El molde pierde su durabilidad al empezar (en la misma operación que los materiales).
  if (moldeObj) gastarMolde(moldeObj, molde.desgaste);
  const f = estadoEn(c);
  const proyecto = {
    id: idProy(),
    nombre: d.nombre || calc.forma.nombre,
    diseno: d,
    calc: { pc: calc.pc, nivel: calc.nivel.id, cd: calc.cd, horas: calc.horas, cantidad: calc.cantidad, etapas: calc.etapas, valorSugeridoCp: calc.valor.sugeridoCp, saberes: calc.saberes.map((x) => x.id), faltaban: calc.faltanSaberes },
    taller, fuente: d.fuente, matQ: plan.matQ, calidades, consumidos, pagadoCp: gastoCp,
    etapa: 0, avance: 0, extra: 0, metodo: null, intento: 0, q: [], fallos: 0, pifias: 0, clave20: false, inesperado: '',
    estado: 'trabajando', esperaHasta: 0, deudaCp: 0, pagadoDia: -1, combustibleHoras: 0, horasTotales: 0, iniciado: dia, alquilerCp: t.alquilado.cpPorDia,
    log: [{ dia, texto: `Empiezas «${d.nombre || calc.forma.nombre}»: ${calc.etapas.length} etapa${calc.etapas.length === 1 ? '' : 's'}, unas ${calc.horas} horas.${molde ? ` Fundes con el ${molde.nombre.toLowerCase()} (−${molde.desgaste} de durabilidad).` : ''}` }],
    ...(molde ? { molde: { id: molde.id, nombre: molde.nombre, desgaste: molde.desgaste } } : {}),
  };
  f.proyectos = [...f.proyectos, proyecto];
  return { character: c, proyecto, gastoCp };
}

// ── Trabajar ───────────────────────────────────────────────────────────

/** Horas que pide la etapa actual con el método elegido (y lo que se alargó). */
export function horasEtapa(p, metodo = p.metodo ?? 'normal') {
  const e = p.calc.etapas[p.etapa];
  if (!e) return 0;
  // La fuente de la magia ya va en las horas de las etapas de encantamiento.
  return Math.round((e.horas * (METODOS[metodo]?.tiempo ?? 1) + p.extra) * 4) / 4;
}

/**
 * Trabaja `horas` en un proyecto. → {
 *   character, proyecto, horasUsadas, gastoCp, herramienta?, tiradas[], textos[], inspUsada, agotado, terminado
 * } o { error }
 * opts = { proyectoId, horas, metodo, dia, horasHoy, agotado, seed, perfil, salvacionCon, juegos?, bonoJuego? { bono, texto, icono } }
 * Con `juegos`, al cerrar una etapa con minijuego se para (esperaJuego = tipo) sin tirar;
 * luego se llama otra vez con `bonoJuego` (y horas 0 o las que sobraron).
 */
export function trabajarProyecto(character, opts) {
  const { proyectoId, metodo = 'normal', dia = 0, horasHoy = 0, seed = 'forja', perfil, salvacionCon = 0 } = opts;
  const c = clone(character);
  const f = estadoEn(c);
  const p = f.proyectos.find((x) => x.id === proyectoId);
  if (!p) return { error: 'Ese proyecto ya no existe.' };
  if (p.estado === 'esperando' && dia < p.esperaHasta) return { error: `Hay que esperar hasta el día ${p.esperaHasta}.` };
  if (p.estado === 'esperando') { p.estado = 'trabajando'; p.esperaHasta = 0; }
  if (p.estado === 'reponer') return { error: `Primero repón el material perdido (${formatCp(p.deudaCp)}).` };
  if (p.estado !== 'trabajando') return { error: 'Este proyecto ya no admite trabajo.' };
  if (!Object.hasOwn(METODOS, metodo)) return { error: 'Método desconocido.' };
  // Con 0 horas sólo se resuelve una etapa ya trabajada que esperaba su minijuego.
  const listaParaTirar = p.etapa < p.calc.etapas.length && p.avance + 1e-9 >= horasEtapa(p);
  const horas = Math.max(listaParaTirar ? 0 : 0.25, Math.min(HORAS_MAX - horasHoy, Math.round(Number(opts.horas) * 4) / 4 || 0));
  if (!listaParaTirar && (!(horas > 0) || horasHoy >= HORAS_MAX)) return { error: 'Hoy ya no puedes trabajar más.' };

  // Alquiler (una vez por día) y combustible (en tu forja).
  let gastoCp = 0;
  const textos = [];
  const alquiler = p.alquilerCp ?? FORJA.taller.alquilado.cpPorDia;
  if (p.taller === 'alquilado' && p.pagadoDia !== dia && alquiler > 0) {
    gastoCp += alquiler;
    p.pagadoDia = dia;
    textos.push(`Pagas el día de forja alquilada (${formatCp(alquiler)}).`);
  }
  if (p.taller === 'propio' && COMBUSTIBLE.procesos.includes(p.calc.etapas[p.etapa]?.proceso)) {
    p.combustibleHoras += horas;
    while (p.combustibleHoras >= COMBUSTIBLE.porHoras) {
      p.combustibleHoras -= COMBUSTIBLE.porHoras;
      const op = COMBUSTIBLE.opciones.find((o) => {
        const cont = c.oficios?.bolsas?.[o.oficio]?.contenido ?? {};
        return ORDEN_CAL.some((cal) => (cont[keyOf(o.recurso, cal)] ?? 0) >= o.n);
      });
      if (op) {
        const b = c.oficios.bolsas[op.oficio];
        const cal = ORDEN_CAL.find((x) => (b.contenido[keyOf(op.recurso, x)] ?? 0) >= op.n);
        b.contenido = sacar(b.contenido, op.recurso, cal, op.n).contenido;
        textos.push(`La fragua gasta ${op.n} de ${FUENTES[op.oficio].nombreDe(op.recurso).toLowerCase()}.`);
      } else {
        gastoCp += COMBUSTIBLE.precioCp;
        textos.push(`Compras combustible para la fragua (${formatCp(COMBUSTIBLE.precioCp)}).`);
      }
    }
  }
  if (gastoCp > coinsInCp(c.equipment.coins)) return { error: `Necesitas ${formatCp(gastoCp)} para trabajar hoy.` };

  // Cansancio pasadas las 8 horas.
  const cans = cansancio({ pj: { salvacion: { constitucion: salvacionCon } }, seed: `${seed}|${p.id}|${dia}`, desde: horasHoy, hasta: horasHoy + horas, agotado: opts.agotado === true });
  if (cans.tirada) textos.push(`Pasadas las ${HORAS_DIA} horas: ${textoTirada(cans.tirada)}. Quedas agotado (desventaja hasta mañana).`);

  let resto = horas;
  let usadas = 0;
  const tiradas = [];
  let herramienta = null;
  let inspUsada = false;
  const pjTirada = { inspiracion: perfil?.inspiracion === true };
  let juegoPendiente = opts.bonoJuego && Number.isFinite(Number(opts.bonoJuego.bono)) ? { ...opts.bonoJuego, bono: Math.max(-1, Math.min(3, Math.trunc(opts.bonoJuego.bono))) } : null;
  let esperaJuego = null;
  while (p.estado === 'trabajando' && p.etapa < p.calc.etapas.length) {
    const e = p.calc.etapas[p.etapa];
    if (p.avance === 0 && p.extra === 0) p.metodo = metodo;
    const necesita = horasEtapa(p);
    const pone = Math.max(0, Math.min(resto, necesita - p.avance));
    p.avance += pone;
    resto -= pone;
    usadas += pone;
    if (p.avance + 1e-9 < necesita) break;
    // Fase 3: con minijuegos, la etapa que tiene uno se para aquí hasta jugarlo.
    const formaP = formaDe(p.diseno?.forma, p.diseno?.generica);
    if (opts.juegos && !juegoPendiente && juegoDe(e, formaP)) { esperaJuego = juegoDe(e, formaP); break; }

    // Momento clave de la etapa: la tirada.
    const met = METODOS[p.metodo ?? 'normal'];
    const b = perfil.bono(e, { fuente: p.fuente, taller: p.taller });
    // Minijuego (fase 3): su bono vale sólo para la primera tirada de esta sesión.
    const juego = juegoPendiente;
    juegoPendiente = null;
    if (juego?.bono) b.texto = `${b.texto}, minijuego ${juego.bono > 0 ? '+' : ''}${juego.bono}`;
    const r = dados(seed, p.id, p.etapa, p.intento);
    const t = pruebaPj(r, pjTirada, null, b.total + (juego?.bono ?? 0), e.cd + met.cd, { desventaja: cans.agotado || opts.agotado === true });
    if (juego) textos.push(`${juego.icono ?? '🎮'} ${juego.texto}${juego.bono ? ` (${juego.bono > 0 ? '+' : ''}${juego.bono} a la tirada)` : ''}.`);
    if (t.inspirada) inspUsada = true;
    const nombreMet = e.opciones.find((o) => o.metodo === p.metodo)?.nombre ?? met.nombre;
    const base = `${e.nombre} (${nombreMet}): ${textoTirada(t)}`;
    tiradas.push({ etapa: e.nombre, ...t, bonoTexto: b.texto });
    const pifia = t.natural === 1 && !met.seguro;
    if (t.exito && !pifia) {
      let q = met.q + (t.margen >= 10 ? 2 : t.margen >= 5 ? 1 : 0) + (met.bonoExito ?? 0);
      if (t.natural === 20) { q += 1; if (e.clave) p.clave20 = true; }
      p.q.push(q);
      textos.push(`✅ ${base}. ${q > 0 ? `La pieza mejora (+${q}).` : q < 0 ? `Sale, pero con prisa se nota (${q}).` : 'Sale como debe.'}`);
    } else if (!pifia && (t.margen >= -3 || (t.natural === 1 && met.seguro))) {
      // Fallo por poco: repetir parte del trabajo.
      const mas = Math.round(e.horas * FORJA.errores.repetir * 4) / 4 || 0.25;
      p.extra += mas;
      p.intento += 1;
      textos.push(`🔁 ${base}. Casi: hay que repetir parte del trabajo (+${mas} h).`);
      continue;
    } else if (!pifia) {
      p.q.push(met.q - 1);
      p.fallos += 1;
      textos.push(`⚠️ ${base}. Sale mal: la calidad de la pieza baja.`);
    } else {
      p.q.push(-1);
      p.fallos += 1;
      p.pifias += 1;
      if (p.taller === 'propio') {
        const h = herramientaPara(c, e.proceso);
        if (h) herramienta = { index: h.index, muescas: 1 };
      }
      if (met.inesperado) {
        p.inesperado = r.pick(FORJA.inesperados);
        textos.push(`✨ Algo inesperado: ${p.inesperado}`);
      }
      if (p.pifias >= FORJA.errores.pifiasInutil) {
        p.estado = 'inutil';
        textos.push(`💥 ${base}. ¡Pifia! Es la segunda: la pieza queda inutilizable. Puedes recoger la chatarra.`);
        log(p, dia, `Segunda pifia en «${e.nombre}»: pieza inutilizable.`);
        break;
      }
      const valorMat = p.consumidos.reduce((tot, x) => tot + (FUENTES[x.oficio]?.valorCp(x.recurso, x.calidad) ?? 0) * x.n, 0);
      p.deudaCp = Math.max(10, Math.round(valorMat * FORJA.errores.reponer));
      p.estado = 'reponer';
      textos.push(`💥 ${base}. ¡Pifia! ${herramienta ? 'Una muesca en la herramienta; ' : ''}se echa a perder parte del material: repónlo (${formatCp(p.deudaCp)}) para seguir.`);
    }
    // Etapa terminada.
    log(p, dia, textos.at(-1).slice(0, 240));
    p.etapa += 1;
    p.avance = 0;
    p.extra = 0;
    p.intento = 0;
    p.metodo = null;
    if (e.esperaDias && p.etapa < p.calc.etapas.length) {
      p.estado = p.estado === 'reponer' ? 'reponer' : 'esperando';
      p.esperaHasta = dia + e.esperaDias;
      textos.push(`⏳ Ahora hay que dejarla reposar ${e.esperaDias} día${e.esperaDias === 1 ? '' : 's'} (hasta el día ${p.esperaHasta}).`);
    }
    if (p.etapa >= p.calc.etapas.length && p.estado !== 'inutil') {
      if (p.estado !== 'reponer') p.estado = 'terminado';
      textos.push(`🏁 ¡«${p.nombre}» está terminada! Revisa su calidad y su valor.`);
    }
  }
  p.horasTotales += usadas;
  if (!tiradas.length && usadas && !esperaJuego) textos.push(`Avanzas ${usadas} h en «${p.calc.etapas[p.etapa]?.nombre ?? p.nombre}» (${p.avance}/${horasEtapa(p)} h).`);
  return { character: c, proyecto: p, horasUsadas: usadas, horasSobran: Math.max(0, resto), esperaJuego, gastoCp, herramienta, tiradas, textos, inspUsada, agotado: cans.agotado, terminado: p.estado === 'terminado' };
}

/** Paga lo perdido en una pifia para seguir. → { character } o { error } */
export function reponerMaterial(character, proyectoId) {
  const c = clone(character);
  const f = estadoEn(c);
  const p = f.proyectos.find((x) => x.id === proyectoId);
  if (!p || p.estado !== 'reponer') return { error: 'No hay nada que reponer.' };
  const pg = pay(c.equipment.coins, p.deudaCp);
  if (!pg.ok) return { error: `Reponer cuesta ${formatCp(p.deudaCp)}.` };
  c.equipment.coins = pg.coins;
  p.pagadoCp += p.deudaCp;
  p.deudaCp = 0;
  p.estado = p.etapa >= p.calc.etapas.length ? 'terminado' : p.esperaHasta > 0 ? 'esperando' : 'trabajando';
  return { character: c };
}

// ── Resultado ──────────────────────────────────────────────────────────

/** Calidad final de un proyecto terminado → { calidad, media, tope? } */
export function calidadFinal(p, rangoIndice = 0) {
  const n = Math.max(1, p.q.length);
  const media = p.q.reduce((t, x) => t + x, 0) / n + p.matQ * 0.5;
  let cal = CALIDADES.find((c) => media <= c.hasta) ?? CALIDADES.at(-1);
  let tope = null;
  if (cal.id === 'obra-maestra' && (p.fallos > 0 || (rangoIndice < FORJA.obraMaestra.rangoMinimo && !p.clave20))) {
    cal = calidadDe('excelente');
    tope = FORJA.obraMaestra.texto;
  }
  return { calidad: cal, media: Math.round(media * 100) / 100, tope };
}

/** Bono de un arma Obra Maestra (2.24): d100 con la semilla del proyecto (no se puede repetir). */
export function bonoObraMaestra(proyectoId) {
  const t = dados(String(proyectoId), 'obra-maestra', 'bono').d(100);
  return (FORJA.obraMaestra.bonoArma.find((x) => t <= x.hasta) ?? FORJA.obraMaestra.bonoArma[0]).bono;
}

/** Valor de la obra según su calidad (el jugador puede cambiarlo). */
export const valorObra = (p, calidad) => Math.round((p.diseno.valorCp ?? p.calc.valorSugeridoCp) * calidad.mult);

/** Experiencia de una obra terminada o fallida. */
export function xpObra(p, calidad = null) {
  const base = p.calc.pc * FORJA.xp.porPc;
  return Math.max(1, Math.round(calidad ? base * (FORJA.xp.calidad[calidad.id] ?? 1) : base * FORJA.xp.fracaso));
}

/**
 * La obra al inventario. → { character, item, calidad, valorCp, xp } o { error }
 * opts = { proyectoId, valorCp (a mano, opcional), dia, rangoIndice, autor }
 */
export function entregarObra(character, { proyectoId, valorCp = null, dia = 0, rangoIndice = 0, autor = '' }) {
  const c = clone(character);
  const f = estadoEn(c);
  const p = f.proyectos.find((x) => x.id === proyectoId);
  if (!p || p.estado !== 'terminado') return { error: 'Esa obra todavía no está terminada.' };
  const { calidad } = calidadFinal(p, rangoIndice);
  const calc = calcular(p.diseno, { rango: Math.max(-1, rangoIndice) });
  const valor = Number.isFinite(Number(valorCp)) && Number(valorCp) >= 0 ? Math.round(Number(valorCp)) : valorObra(p, calidad);
  const unidad = calc.cantidad > 1 ? Math.max(1, Math.round(valor / calc.cantidad)) : valor;
  // Lo que pagan los compradores sale del valor sugerido, no del que escribiste.
  const sugerido = Math.round(p.calc.valorSugeridoCp * calidad.mult / Math.max(1, calc.cantidad));
  const efectos = [...calc.efectosMotor];
  // 2.24: una Obra Maestra tira su bono (+1 casi siempre; +2 y +3, muy raros), al ataque y al daño.
  const bonoObra = calidad.id === 'obra-maestra' && calc.arma ? bonoObraMaestra(p.id) : 0;
  if (calidad.id === 'obra-maestra' && ['armadura', 'escudo', 'pieza-armadura'].includes(calc.categoria)) efectos.push({ type: 'bono', target: 'ca', value: 1 });

  // Efectos que la ficha aplica sola cuando el objeto está equipado (o sintonizado si es mágico).
  const magico = Boolean(calc.magia);
  const sintonia = magico && calc.magia.rareza !== 'comun';
  const notas = [
    `Forjado por ${autor || 'ti'} · calidad ${calidad.nombre}${calc.cantidad > 1 ? ` · lote de ${calc.cantidad}` : ''}.`,
    calc.partes.filter((x) => x.material).map((x) => `${x.nombre}: ${x.material.nombre.toLowerCase()} (${p.calidades[x.id] === 'fina' ? 'fina' : p.calidades[x.id] === 'excepcional' ? 'excepcional' : p.calidades[x.id] === 'pobre' ? 'pobre' : 'común'})`).join(', '),
    ...calc.efectosTexto,
    magico ? `Mágico (${RAREZAS[calc.magia.rareza].nombre.toLowerCase()})${sintonia ? ', requiere sintonía' : ''}.` : '',
    p.diseno.funcion ? `Mecanismo: ${p.diseno.funcion}` : '',
    bonoObra ? `Obra maestra: +${bonoObra} al ataque y al daño` : '',
    calc.armadura?.ca ? `CA ${calc.armadura.ca}${calidad.id === 'obra-maestra' ? ' (+1 por obra maestra)' : ''}${calc.armadura.notas ? ` · ${calc.armadura.notas}` : ''}` : '',
    calidad.id === 'defectuoso' ? calidad.texto : '',
    p.inesperado ? `Rareza: ${p.inesperado}` : '',
    `Valor: ${formatCp(unidad)}${calc.cantidad > 1 ? ' cada uno' : ''}.`,
  ].filter(Boolean).join(' · ');
  const arma = calc.arma ? (() => {
    const atk = calc.arma.ataque;
    const extra = [...calc.arma.extra, ...(bonoObra ? [`+${bonoObra}`] : [])];
    const mat = calc.arma.ataqueMaterial ?? 0;
    const sig = (n) => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);
    const atkTxt = [atk ? `${sig(atk)} (mágico)` : '', mat ? `${sig(mat)} (material)` : '', bonoObra ? `+${bonoObra} (obra maestra)` : ''].filter(Boolean).join(' ');
    return { damage: [calc.arma.damage, ...extra].filter(Boolean).join(' '), props: calc.arma.props, ...(atkTxt ? { attackBonus: atkTxt } : {}) };
  })() : null;
  // 1.99: un molde forjado sale como molde (con la durabilidad de su material y su calidad).
  const moldeId = calc.forma.molde ?? null;
  const matMolde = moldeId ? (calc.partes.find((x) => x.material)?.material?.id ?? '') : '';
  const item = moldeId ? itemMolde(moldeId, {
    mat: matMolde, autor, calidad: calidad.nombre.toLowerCase(),
    max: Math.max(1, Math.round(durabilidadDe(matMolde) * ({ defectuoso: 0.5, comun: 1, bueno: 1.1, excelente: 1.25, 'obra-maestra': 1.5 }[calidad.id] ?? 1))),
  }) : createItem({
    name: (p.nombre || calc.forma.nombre).slice(0, 80),
    // 2.23: aunque se llame distinto («Mack bullet»), sigue siendo lo que es («Balas de plomo»).
    tipo: calc.forma.nombre.slice(0, 60),
    quantity: calc.cantidad,
    notes: notas.slice(0, 1000),
    // 2.46: un arma de fuego de Agarias lleva su referencia (así la ficha sabe qué munición dispara).
    // 2.47: y el bol de la Armamentística, la suya («armeria:bol-…»).
    ref: calc.forma.fuego ?? calc.forma.refObra ?? `forja-${p.id}`,
    weight: calc.cantidad > 1 ? Math.round((calc.peso / calc.cantidad) * 100) / 100 : calc.peso,
    cat: magico ? 'magico' : CATEGORIAS[calc.categoria]?.inventario ?? 'equipo',
    valueCp: unidad,
    forja: { calidad: calidad.id, autor: String(autor ?? '').slice(0, 60), dia, diseno: p.diseno.id, version: p.diseno.version, sugeridoCp: sugerido, ...(magico ? { rareza: calc.magia.rareza } : {}) },
    ...(efectos.length ? { effects: efectos.slice(0, 6) } : {}),
    ...(sintonia ? { requiresAttunement: true } : {}),
    ...(arma ? { arma } : {}),
    // 2.24: una celda de energía hecha en la Forja sale llena.
    ...(calc.forma.celda ? { celda: { nivel: calc.forma.celda, gastadas: 0 }, icon: '🔋', cat: 'municion' } : {}),
  });
  if (moldeId) item.forja = { calidad: calidad.id, autor: String(autor ?? '').slice(0, 60), dia, diseno: p.diseno.id, version: p.diseno.version, sugeridoCp: sugerido };
  c.equipment.items.push(item);
  f.proyectos = f.proyectos.filter((x) => x.id !== p.id);
  f.obras = [{ nombre: item.name, calidad: calidad.id, dia, valorCp: unidad }, ...f.obras].slice(0, OBRAS_MAX);
  // Lo que faltaba saber se aprende a fuerza de práctica.
  const aprendidos = practicar(f, p.calc.faltaban ?? [], { rangoIndice, dia });
  // Descubrimientos (1.99): variantes nuevas y combinaciones ocultas que enseñan un plano.
  const descubiertos = registrarDescubrimientos(f, { forma: calc.forma, partes: calc.partes.map((x) => ({ ...x, material: x.material })), calidad: calidad.id, dia });
  return { character: c, item, calidad, valorCp: unidad, xp: xpObra(p, calidad), proyecto: p, aprendidos, descubiertos };
}

/** De una pieza inutilizable vuelve la mitad del material a las bolsas. → { character, devuelto[], xp } */
export function recogerChatarra(character, proyectoId) {
  const c = clone(character);
  const f = estadoEn(c);
  const p = f.proyectos.find((x) => x.id === proyectoId);
  if (!p || p.estado !== 'inutil') return { error: 'Esa pieza no está inutilizada.' };
  const devuelto = [];
  for (const x of p.consumidos) {
    const n = Math.floor(x.n * FORJA.errores.chatarra);
    if (!n) continue;
    c.oficios.bolsas = { ...(c.oficios.bolsas ?? {}) };
    const b = c.oficios.bolsas[x.oficio] ?? { contenido: {} };
    const k = keyOf(x.recurso, 'pobre');
    b.contenido = { ...b.contenido, [k]: (b.contenido[k] ?? 0) + n };
    c.oficios.bolsas[x.oficio] = b;
    devuelto.push({ ...x, calidad: 'pobre', n });
  }
  f.proyectos = f.proyectos.filter((y) => y.id !== p.id);
  return { character: c, devuelto, xp: xpObra(p, null), proyecto: p };
}

/** Abandonar un proyecto (no devuelve nada). */
export function abandonarProyecto(character, proyectoId) {
  const c = clone(character);
  const f = estadoEn(c);
  if (!f.proyectos.some((x) => x.id === proyectoId)) return { error: 'Ese proyecto ya no existe.' };
  f.proyectos = f.proyectos.filter((x) => x.id !== proyectoId);
  return { character: c };
}

/** Guarda (o actualiza, con una versión nueva) un diseño. */
export function guardarDiseno(character, diseno, { dia = 0 } = {}) {
  const c = clone(character);
  const f = estadoEn(c);
  const prev = f.disenos.find((x) => x.id === diseno.id);
  const d = normalizarDiseno({ ...diseno, version: prev ? prev.version + 1 : diseno.version ?? 1, creado: prev?.creado ?? dia, editado: dia });
  if (!d) return { error: 'El diseño no es válido.' };
  if (!prev && f.disenos.length >= DISENOS_MAX) return { error: `Ya tienes ${DISENOS_MAX} diseños guardados: borra alguno.` };
  f.disenos = prev ? f.disenos.map((x) => (x.id === d.id ? d : x)) : [d, ...f.disenos];
  return { character: c, diseno: d };
}

export function borrarDiseno(character, id) {
  const c = clone(character);
  const f = estadoEn(c);
  f.disenos = f.disenos.filter((x) => x.id !== id);
  return { character: c };
}
