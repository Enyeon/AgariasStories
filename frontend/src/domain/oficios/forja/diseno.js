/**
 * Diseños de la Forja (AgSt 1.60): el plano de un objeto y todo lo que se
 * deduce de él (complejidad, CD, horas, etapas, riesgos y valor).
 *
 * Un diseño:
 *   { id, nombre, texto, version, forma, generica?, componentes[], efectos[{ id, x }],
 *     otros[{ texto, rareza, via }], materiales{ parte: materialId }, opcionales[parte],
 *     funcion (para qué sirve el mecanismo), fuente (de la magia), valorCp (a mano), creado, editado }
 *
 * calcular(diseno, { rango }) no depende de la ficha: la misma respuesta en la
 * pantalla, en el proyecto y en los tests. `rango` = índice del rango de forja
 * (−1 «Sin formación», 0 Novato … 6 Leyenda).
 */
import {
  FORJA, formaDe, componenteDe, efectoDe, materialDe, materialPorDefecto, materialesPara, nivelDe, horasDe, NIVELES,
  RAREZAS, ORDEN_RAREZA, FUENTES_MAGIA, PROCESOS, precioCatalogo, efectoAplica, CATEGORIAS, DANOS, CONDICIONES,
} from './datos.js';
import { normalizeEffect, DAMAGE_LABEL } from '../../effects.js';
import { saberesNecesarios, penalizacionSaberes, saberDe } from './saberes.js';
import RASGOS from '../../../data/oficios/forja-rasgos.json';
import FORMAS_DATA from '../../../data/oficios/forja-formas.json';

const V_ENERGIA = FORMAS_DATA.energia;
import { MOLDES, MOLDES_CFG, moldesPara, moldeSirve, desgasteDe, planoDef } from './moldes.js';

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const cuarto = (h) => Math.max(0.25, Math.round(h * 4) / 4);

export const DISENOS_MAX = 30;

/** Un diseño vacío (o a partir de lo que entendió el intérprete). */
export function nuevoDiseno(base = {}) {
  return normalizarDiseno({ id: `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, version: 1, ...base });
}

/** Normaliza un diseño guardado (entrada de usuario o de la ficha). */
export function normalizarDiseno(raw) {
  if (!isObj(raw)) return null;
  const id = /^[a-z0-9-]{1,40}$/i.test(raw.id ?? '') ? raw.id : null;
  if (!id) return null;
  const forma = raw.forma === 'generica' || formaDe(raw.forma) ? raw.forma : null;
  const generica = forma === 'generica' && isObj(raw.generica)
    ? { tamano: ['pequeno', 'mediano', 'grande', 'enorme'].includes(raw.generica.tamano) ? raw.generica.tamano : 'mediano', tipo: ['metal', 'madera', 'cuero', 'cristal', 'gema', 'hueso', 'piedra'].includes(raw.generica.tipo) ? raw.generica.tipo : 'metal', nombre: str(raw.generica.nombre, 60) }
    : undefined;
  const materiales = {};
  if (isObj(raw.materiales)) for (const [k, v] of Object.entries(raw.materiales).slice(0, 20)) if (/^[a-z0-9-]{1,30}$/.test(k) && materialDe(v)) materiales[k] = v;
  return {
    id,
    nombre: str(raw.nombre, 80),
    texto: str(raw.texto, 300),
    version: Math.max(1, Math.min(999, Math.trunc(Number(raw.version) || 1))),
    forma,
    ...(generica ? { generica } : {}),
    componentes: [...new Set((Array.isArray(raw.componentes) ? raw.componentes : []).filter((c) => componenteDe(c)))].slice(0, 8),
    efectos: (Array.isArray(raw.efectos) ? raw.efectos : []).filter((e) => isObj(e) && efectoDe(e.id)).slice(0, 6).map((e) => {
      const def = efectoDe(e.id);
      const okX = def.parametro === 'dano' ? Object.hasOwn(DANOS, e.x) : def.parametro === 'condicion' ? Object.hasOwn(CONDICIONES, e.x) : false;
      return okX ? { id: e.id, x: e.x } : { id: e.id };
    }),
    otros: (Array.isArray(raw.otros) ? raw.otros : []).filter((o) => isObj(o) && str(o.texto, 200)).slice(0, 3).map((o) => ({
      texto: str(o.texto, 200), rareza: Object.hasOwn(RAREZAS, o.rareza) ? o.rareza : 'poco-comun', via: o.via === 'mecanismo' ? 'mecanismo' : 'magia',
    })),
    materiales,
    opcionales: [...new Set((Array.isArray(raw.opcionales) ? raw.opcionales : []).filter((x) => /^[a-z0-9-]{1,30}$/.test(x)))].slice(0, 6),
    funcion: str(raw.funcion, 200),
    // 1.99: fundir las piezas de metal con un molde en vez de forjarlas a mano.
    ...(raw.fundir === true ? { fundir: true } : {}),
    fuente: Object.hasOwn(FUENTES_MAGIA, raw.fuente) ? raw.fuente : null,
    ...(Number.isFinite(Number(raw.valorCp)) && Number(raw.valorCp) > 0 ? { valorCp: Math.min(1e9, Math.round(Number(raw.valorCp))) } : {}),
    creado: Math.max(0, Math.trunc(Number(raw.creado) || 0)),
    editado: Math.max(0, Math.trunc(Number(raw.editado) || 0)),
  };
}

/** Nombre que se propone si el jugador no puso ninguno. */
export function nombreSugerido(d) {
  const forma = formaDe(d.forma, d.generica);
  if (!forma) return 'Objeto sin forma';
  const mec = d.componentes.some((c) => componenteDe(c)?.mecanico);
  const ef = d.efectos.map((e) => efectoDe(e.id)).filter(Boolean)[0];
  const mat = Object.values(d.materiales).map(materialDe).find((m) => m && m.pc >= 1);
  let n = forma.nombre;
  if (mat) n += ` de ${mat.nombre.toLowerCase()}`;
  if (mec) n += ' con mecanismo';
  if (ef) n += ` (${ef.nombre.replace('{x}', d.efectos[0].x ? (DAMAGE_LABEL[d.efectos[0].x] ?? d.efectos[0].x).toLowerCase() : '…').toLowerCase()})`;
  return n.slice(0, 80);
}

const textoX = (e) => (e.x ? (DAMAGE_LABEL[e.x] ?? e.x).toLowerCase() : '…');

/** Las partes del objeto con el material elegido (o el de por defecto). */
export function partesDe(d) {
  const forma = formaDe(d.forma, d.generica);
  if (!forma) return [];
  const partes = [...forma.partes];
  for (const id of d.componentes) for (const p of componenteDe(id)?.partes ?? []) partes.push({ ...p, componente: id });
  return partes.map((p) => {
    const elegido = materialDe(d.materiales[p.id]);
    const valido = elegido && materialesPara(p.tipo).includes(elegido);
    return { ...p, activa: !p.opcional || d.opcionales.includes(p.id), material: valido ? elegido : materialPorDefecto(p.tipo) };
  });
}

/**
 * ¿Cómo se consigue cada efecto? 'magia' necesita impregnar; 'mecanismo' y
 * 'oficio' salen del propio trabajo. «ambos» es mecánico si el diseño lleva
 * un mecanismo y mágico si no.
 */
export function viaDe(def, d) {
  if (def.via === 'ambos') return d.componentes.some((c) => componenteDe(c)?.mecanico) ? 'mecanismo' : 'magia';
  return def.via;
}

/** Efecto del motor de reglas (normalizado) de un efecto de la Forja, o null. */
export function efectoMotor(def, x) {
  if (!def.efecto) return null;
  const raw = JSON.parse(JSON.stringify(def.efecto).replaceAll('{x}', x ?? ''));
  return normalizeEffect(raw);
}

const GRUPO_RASGOS = { arma: 'arma', municion: 'arma', armadura: 'armadura', escudo: 'armadura', 'pieza-armadura': 'armadura' };
/**
 * Rasgos del material principal (la primera parte con material) para esta
 * categoría, más los «todo» de cualquier material usado (una vez cada uno).
 */
export function rasgosDe(categoria, partes) {
  const grupo = GRUPO_RASGOS[categoria] ?? null;
  const conMat = partes.filter((p) => p.material);
  const principal = conMat[0]?.material?.id ?? null;
  const out = [];
  if (principal && grupo) out.push(...(RASGOS.materiales[principal] ?? []).filter((r) => r.aplica === grupo));
  const vistos = new Set();
  for (const p of conMat) {
    if (vistos.has(p.material.id)) continue;
    vistos.add(p.material.id);
    out.push(...(RASGOS.materiales[p.material.id] ?? []).filter((r) => r.aplica === 'todo'));
  }
  return out;
}

function rarezaMax(lista) {
  return lista.reduce((m, r) => (ORDEN_RAREZA.indexOf(r) > ORDEN_RAREZA.indexOf(m) ? r : m), lista[0]);
}

/**
 * Un arma de energía (2.24): dados = los de la forma + los de sus emisores,
 * con el tope de su clase (el de la Guía del DM: pistola 3d6, rifle 3d8, pesada 4d8).
 * → { damage, props, dados, pedidos, topado, cargas, tipo, notas[] }
 */
export function energiaArma(forma, componentes = []) {
  const e = forma?.energia;
  if (!e) return null;
  const cs = componentes.map(componenteDe).filter((c) => c?.energia).map((c) => c.energia);
  const tope = V_ENERGIA.topes[e.clase] ?? e.dados;
  const pedidos = e.dados + cs.reduce((t, c) => t + (c.dados ?? 0), 0);
  const dados = Math.min(tope, pedidos);
  const cargas = e.cargas + cs.reduce((t, c) => t + (c.cargas ?? 0), 0);
  const tipo = cs.filter((c) => c.tipo).at(-1)?.tipo ?? V_ENERGIA.tipo;
  const fAlc = cs.reduce((t, c) => t * (c.alcance ?? 1), 1);
  const alcance = String(e.alcance).split('/').map((x) => Math.round(Number(x) * fAlc / 5) * 5).join('/');
  const recarga = Math.floor(e.recarga * cs.reduce((t, c) => t * (c.recarga ?? 1), 1));
  return {
    damage: `${dados}d${e.caras} ${tipo}`,
    props: `Munición: celdas de energía (${alcance}), recarga (${recarga} disparos), ${e.manos}, ${cargas} carga${cargas === 1 ? '' : 's'} por disparo`,
    dados, pedidos, topado: pedidos > tope, cargas, tipo, notas: cs.map((c) => c.nota).filter(Boolean),
  };
}

/**
 * Todo lo que sale de un diseño. → {
 *   ok, faltan[], forma, categoria, partes[], desglose[{ concepto, pc }], pc, nivel, gap, cd, horas,
 *   magia { rareza, efectos[], pc, fuente? } | null, mecanico, etapas[], riesgos[], efectosTexto[],
 *   efectosMotor[], arma?, armadura?, valor { materialesCp, manoObraCp, magiaCp, catalogoCp, sugeridoCp, cp }
 * }
 */
export function calcular(d, { rango = 0, saberes = null, tiempo = 1, moldes = null, planos = null } = {}) {
  const forma = formaDe(d?.forma, d?.generica);
  const faltan = [];
  if (!forma) return { ok: false, faltan: ['Elige qué quieres fabricar.'] };
  const categoria = forma.categoria;
  const partes = partesDe(d).filter((p) => p.activa);
  const desglose = [{ concepto: forma.nombre, pc: forma.pc }];

  // Planos y moldes (1.99). Sin `planos`/`moldes` (p. ej. al entregar la obra) no se comprueban.
  const req = forma.requiere ?? {};
  if (req.plano && planos && !planos.has(req.plano)) faltan.push(`Necesitas aprender el «${planoDef(req.plano)?.nombre ?? req.plano}» (📚 Biblioteca).`);
  const sirven = MOLDES.filter((m) => moldeSirve(m, forma.id) && (!req.molde || m.id === req.molde));
  const fundir = Boolean(sirven.length && (d.fundir || req.molde));
  let molde = null;
  if (fundir) {
    const opciones = moldes ? moldesPara(moldes, forma.id).filter((m) => !req.molde || m.id === req.molde) : [];
    const bueno = opciones.find((m) => m.dur >= desgasteDe(m.def)) ?? null;
    const def = bueno?.def ?? sirven[0];
    molde = { id: def.id, nombre: def.nombre, desgaste: desgasteDe(def), ...(bueno ? { index: bueno.index, dur: bueno.dur, max: bueno.max } : {}) };
    if (moldes && !bueno) faltan.push(opciones.length ? `Tu ${def.nombre.toLowerCase()} no tiene durabilidad: repáralo en la 📚 Biblioteca.` : `Necesitas un ${req.molde ? `«${def.nombre}»` : `molde que sirva (${sirven.map((m) => m.nombre.replace(/^Molde (de )?/, '').toLowerCase()).join(', ')})`}${req.molde ? '' : ', o fórjala a mano'}.`);
  }

  // Componentes.
  let pcMec = 0;
  for (const id of d.componentes) {
    const c = componenteDe(id);
    desglose.push({ concepto: c.nombre, pc: c.pc });
    if (c.mecanico) pcMec += c.pc;
  }
  const mecanico = d.componentes.some((c) => componenteDe(c)?.mecanico) || forma.proceso === 'mecanismo';

  // Materiales: cuenta el más exigente; los durísimos alargan el trabajo.
  const pcMat = Math.max(0, ...partes.map((p) => p.material?.pc ?? 0));
  if (pcMat) desglose.push({ concepto: `Material: ${partes.find((p) => p.material?.pc === pcMat).material.nombre}`, pc: pcMat });
  const dureza = Math.max(0, ...partes.map((p) => p.material?.dureza ?? 0));
  const arcano = Math.max(0, ...partes.map((p) => p.material?.arcano ?? 0));

  // Efectos.
  const magicos = [];
  const efectosTexto = [];
  const efectosMotor = [];
  // 2.24: las armas de energía arman su daño con sus emisores, con el tope de la Guía del DM.
  const energia = forma.energia ? energiaArma(forma, d.componentes) : null;
  const arma = energia ? { damage: energia.damage, props: energia.props, ataque: 0, extra: [] }
    : forma.arma ? { damage: forma.arma.damage, props: forma.arma.props, ataque: 0, extra: [] } : null;
  for (const id of d.componentes) if (componenteDe(id)?.soloEnergia && !energia) faltan.push(`«${componenteDe(id).nombre}» sólo va en un arma de energía.`);

  let mecValorCp = 0;
  let mecanicoRaro = false;
  for (const e of d.efectos) {
    const def = efectoDe(e.id);
    if (!efectoAplica(def, categoria)) { faltan.push(`«${def.nombre.replace('{x}', textoX(e))}» no se puede poner en ${forma.nombre.toLowerCase()}.`); continue; }
    if (def.parametro && !e.x) faltan.push(`Elige el ${def.parametro === 'dano' ? 'tipo de daño' : 'estado'} de «${def.nombre.replace('{x}', '…')}».`);
    const via = viaDe(def, d);
    const nombre = def.nombre.replace('{x}', textoX(e));
    efectosTexto.push(def.texto.replaceAll('{x}', textoX(e)));
    const motor = efectoMotor(def, e.x);
    if (motor) efectosMotor.push(motor);
    if (arma && def.arma) {
      arma.ataque += def.arma.ataque ?? 0;
      if (def.arma.dano) arma.extra.push(def.arma.dano.replace('{x}', textoX(e)));
    }
    if (via === 'oficio') { desglose.push({ concepto: nombre, pc: def.pc ?? 2 }); continue; }
    const r = RAREZAS[def.rareza];
    if (via === 'mecanismo') { pcMec += r.pc; mecValorCp += r.valorCp / 2; if (r.pc >= 16) mecanicoRaro = true; desglose.push({ concepto: `${nombre} (mecánico)`, pc: r.pc }); continue; }
    magicos.push({ nombre, rareza: def.rareza });
  }
  for (const o of d.otros) {
    efectosTexto.push(o.texto);
    const r = RAREZAS[o.rareza];
    if (o.via === 'mecanismo') { pcMec += r.pc; mecValorCp += r.valorCp / 2; desglose.push({ concepto: `${o.texto.slice(0, 40)} (mecánico)`, pc: r.pc }); } else magicos.push({ nombre: o.texto.slice(0, 40), rareza: o.rareza, otro: true });
  }
  // Propiedades de los materiales (AgSt 1.78: troncos especiales). Una vez por material.
  const propiedades = [];
  for (const p of partes) {
    const pr = p.material?.propiedad;
    if (!pr || propiedades.includes(p.material.id)) continue;
    propiedades.push(p.material.id);
    efectosTexto.push(pr.texto);
    if (arma && pr.arma?.dano) arma.extra.push(pr.arma.dano);
  }
  if (forma.propiedad) efectosTexto.push(forma.propiedad);
  if (energia) {
    efectosTexto.push(`Gasta ${energia.cargas} carga${energia.cargas === 1 ? '' : 's'} de celda por disparo.`);
    for (const n of energia.notas) efectosTexto.push(n);
  }
  // Rasgos del material principal (2.04): virtudes y defectos que la ficha aplica sola.
  const rasgos = rasgosDe(categoria, partes);
  for (const r of rasgos) {
    efectosTexto.push(`${r.tipo === 'defecto' ? '⚠️' : '✦'} ${r.nombre}: ${r.texto}`);
    if (arma && r.dano) arma.extra.push(r.dano);
    if (arma && r.ataque) arma.ataqueMaterial = (arma.ataqueMaterial ?? 0) + r.ataque;
    for (const ef of r.efectos ?? []) { const n = normalizeEffect(ef); if (n) efectosMotor.push(n); }
  }
  if (mecanico && d.efectos.some((e) => viaDe(efectoDe(e.id), d) === 'mecanismo') && !d.funcion) faltan.push('Cuenta para qué sirve el mecanismo (su función).');

  let magia = null;
  if (magicos.length) {
    const rareza = rarezaMax(magicos.map((m) => m.rareza));
    const pc = Math.round(RAREZAS[rareza].pc * (magicos.length > 1 ? FORJA.magia.variosEfectos : 1));
    desglose.push({ concepto: `Magia ${RAREZAS[rareza].nombre.toLowerCase()}${magicos.length > 1 ? ` (${magicos.length} efectos)` : ''}`, pc });
    magia = { rareza, efectos: magicos, pc, fuente: d.fuente ?? null, otros: magicos.some((m) => m.otro) };
    if (!d.fuente) faltan.push('Elige de dónde sale la magia (tu magia, un grimorio, un pergamino o un encantador).');
  }

  // Complejidad, nivel y CD.
  const pc = desglose.reduce((t, x) => t + x.pc, 0);
  const nivel = nivelDe(pc);
  let comodo = -1;
  NIVELES.forEach((n, i) => { if (n.comodo <= rango) comodo = i; });
  const gap = Math.max(0, nivel.indice - comodo);
  // Saberes (fase 2): cada uno que falta, +3 a la CD (máx. +6). Sin `saberes`, no se comprueban.
  const necesarios = saberesNecesarios({ forma, partes, componentes: d.componentes, magia, mecanicoRaro, fundir });
  const pen = penalizacionSaberes(necesarios, saberes, { fuente: d.fuente });
  const cdFundir = fundir ? MOLDES_CFG.fundicion.cd : 0;
  const cd = nivel.cd + Math.floor((pc - nivel.desde) / FORJA.cdCadaPc) + gap * FORJA.penalizacionNivel.cd + pen.cd + cdFundir;

  // Horas.
  const fRango = FORJA.rangoPorTiempo[Math.max(0, Math.min(FORJA.rangoPorTiempo.length - 1, rango + 1))];
  const fDureza = dureza >= 5 ? 1.5 : dureza >= 4 ? 1.25 : 1;
  // `tiempo`: el multiplicador que fija el DM para su mundo (1 = normal).
  const horas = horasDe(pc) * fRango * fDureza * (1 + gap * FORJA.penalizacionNivel.tiempo) * Math.max(0.25, Math.min(4, Number(tiempo) || 1))
    * (fundir ? MOLDES_CFG.fundicion.tiempo : 1);
  // Con molde, el metal se funde en vez de forjarse a mano (forjado y armaduras).
  const procesoBase = fundir && ['forjado', 'armadura'].includes(forma.proceso) ? 'fundicion' : forma.proceso;

  // Etapas: magia y mecanismo se llevan su parte de las horas.
  const etapas = [];
  const fMagia = magia ? magia.pc / pc : 0;
  const fMec = forma.proceso !== 'mecanismo' && pcMec ? pcMec / pc : 0;
  const fBase = 1 - fMagia - fMec;
  const anadir = (proceso, fraccion, extra = {}) => {
    for (const e of PROCESOS[proceso].etapas) {
      etapas.push({ id: `${proceso}:${e.id}`, proceso, nombre: e.nombre, atributo: e.atributo, clave: Boolean(e.clave), opciones: e.opciones,
        horas: cuarto(horas * fraccion * e.peso * (extra.tiempo ?? 1)), cd: Math.max(5, cd - (extra.arcano ?? 0)),
        ...(e.espera === 'rareza' && magia && RAREZAS[magia.rareza].esperaDias ? { esperaDias: RAREZAS[magia.rareza].esperaDias } : {}) });
    }
  };
  // Una pieza de minutos no tiene cinco etapas: se resuelve en la etapa clave.
  if (horas * fBase < 2) {
    const e = PROCESOS[procesoBase].etapas.find((x) => x.clave) ?? PROCESOS[procesoBase].etapas[0];
    etapas.push({ id: `${procesoBase}:${e.id}`, proceso: procesoBase, nombre: e.nombre, atributo: e.atributo, clave: true, opciones: e.opciones, horas: cuarto(horas * fBase), cd });
  } else anadir(procesoBase, fBase);
  if (fMec) anadir('mecanismoExtra', fMec);
  if (magia) anadir('encantamiento', fMagia, { tiempo: FUENTES_MAGIA[magia.fuente]?.tiempo ?? 1, arcano });

  // Riesgos que se ven en la ficha del diseño.
  const riesgos = [];
  if (pen.faltan.length) riesgos.push(`Te falta${pen.faltan.length > 1 ? 'n' : ''} ${pen.faltan.map((id) => `«${saberDe(id).nombre}»`).join(', ')}: +${pen.cd} a la CD. Apréndelo con un Maestro o practicando.`);
  if (gap) riesgos.push(`Está ${gap} nivel${gap > 1 ? 'es' : ''} por encima de tu rango: +${gap * FORJA.penalizacionNivel.cd} a la CD y más tiempo.`);
  if (dureza >= 4) riesgos.push('Material muy duro: el trabajo se alarga.');
  if (magia) riesgos.push('Fallar al canalizar la magia baja la calidad; una pifia puede dar un resultado inesperado.');
  if (mecanico) riesgos.push('Un mal calibrado desequilibra la pieza hasta que se repare.');
  if (energia?.topado) riesgos.push(`Los emisores piden ${energia.pedidos}d${forma.energia.caras}, pero ${forma.nombre.toLowerCase()} no aguanta más de ${energia.dados}d${forma.energia.caras}: el resto se pierde en calor.`);
  if (arcano && magia) riesgos.push(`Material afín a la magia: −${arcano} a la CD del encantamiento.`);
  if (molde) riesgos.push(`Fundes con el ${molde.nombre.toLowerCase()}: ${cdFundir} a la CD y menos horas; el molde pierde ${molde.desgaste} de durabilidad al empezar.`);

  // Valor: materiales + mano de obra (+ margen) + magia; nunca menos que en la Tienda.
  const materialesCp = Math.round(partes.reduce((t, p) => t + (p.material?.valorCp('comun') ?? 0) * p.n, 0));
  const salario = FORJA.salarioHoraCp[Math.max(0, Math.min(FORJA.salarioHoraCp.length - 1, rango + 1))];
  const manoObraCp = Math.round(horas * salario);
  // Los efectos mágicos valen lo de su rareza; los mecánicos, la mitad. PROPUESTA
  const magiaCp = Math.round((magia ? RAREZAS[magia.rareza].valorCp * (magia.efectos.length > 1 ? FORJA.magia.variosEfectos : 1) : 0) + mecValorCp);
  const catalogoCp = forma.base ? precioCatalogo(forma.base) ?? 0 : 0;
  const sugeridoCp = Math.max(catalogoCp, Math.round((materialesCp + manoObraCp) * 1.5)) + magiaCp;

  return {
    ok: !faltan.length, faltan, forma, categoria, categoriaInfo: CATEGORIAS[categoria] ?? CATEGORIAS.otro, partes,
    desglose, pc, nivel, gap, cd, horas: cuarto(etapas.reduce((t, e) => t + e.horas, 0)), magia, mecanico, etapas, riesgos, efectosTexto, efectosMotor, rasgos,
    fundicion: { posible: sirven.length > 0, obligatoria: Boolean(req.molde), activa: fundir, molde, sirven: sirven.map((m) => m.id) },
    requiere: { plano: req.plano ?? null, molde: req.molde ?? null, planoOk: !req.plano || !planos || planos.has(req.plano) },
    arma, energia, armadura: forma.armadura ?? null, cantidad: forma.cantidad ?? 1, peso: Math.round(forma.peso * (partes[0]?.material?.peso ?? 1) * 10) / 10,
    arcano, dureza, materialesCp, manoObraCp,
    saberes: necesarios.map((n) => ({ ...n, ...saberDe(n.id), sabe: saberes ? !pen.faltan.includes(n.id) : null })), faltanSaberes: pen.faltan, penSaberes: pen.cd,
    valor: { materialesCp, manoObraCp, magiaCp, catalogoCp, sugeridoCp, cp: d.valorCp ?? sugeridoCp, manual: Boolean(d.valorCp) },
  };
}
