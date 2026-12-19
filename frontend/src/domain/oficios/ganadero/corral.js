/**
 * El corral del ganadero. Los animales viven con los DÍAS del mercado (los
 * mismos de la Tienda): cada noche se mira si ese día comieron y si están
 * atendidos (el cuidado dura unos días). Si les falta algo, crece su descuido:
 *   1 noche  → no producen;
 *   3 noches → enferman (sólo los cura cuidarlos con éxito);
 *   5 noches → cada noche pueden morir o escaparse.
 * Bien atendidos, cada especie produce cada tantos días (leche, huevos…) y lo
 * producido espera a que lo recojas. Los sueltos pastan por el terreno: los
 * que pastan comen la mitad, pero si pasan una noche con hambre o sin atender
 * y no hay un guardián (perro, lobo…), pueden escaparse.
 *
 * Crías (2.27): una hembra y un macho de la misma especie, adultos, sanos,
 * atendidos y lustrosos pueden criar. La cría ocupa y come la mitad, no
 * produce y crece en unos días; si al parir no hay lugar, la madre espera.
 *
 * Acciones con hora (1 h): alimentar · cuidar (tirada) · recoger · sacrificar.
 * Sin hora: comprar animales o forraje al Tratante, traer presas vivas de la
 * Caza, vender, soltar, renombrar y pasar un animal a «Criaturas» de la ficha.
 * Todo es puro y con semilla: recargar no cambia nada.
 */
import { dados, pruebaPj } from '../core/dados.js';
import { GANADERO as G, especie, cdDe } from './datos.js';
import { ANIMALES_MAX, LOG_MAX } from './estado.js';
import { nacimiento, porteDeCaza, porteDeRobo, porteDeCria, porteDe, atributosDe, atributosFicha, PORTES } from './atributos.js';

const ORDEN_CAL = ['pobre', 'comun', 'fina', 'excepcional'];

export const corralVacio = (dia) => ({ dia, forraje: 0, sig: 1, animales: [], log: [] });
export const corralDe = (estado, dia) => (estado ? structuredClone(estado) : corralVacio(dia));

/** ¿Es todavía una cría? (`nace` se borra al crecer) */
export const esCria = (a) => a.nace != null;
export const lugaresDe = (a) => {
  const l = especie(a.especie)?.lugares ?? 1;
  return esCria(a) ? Math.max(1, Math.floor(l / 2)) : l;
};
export const lugaresUsados = (c) => c.animales.reduce((s, a) => s + lugaresDe(a), 0);
export const hayGuardian = (c) => c.animales.some((a) => especie(a.especie)?.uso === 'guardian');

/** Raciones que come un animal al día (sueltos que pastan: la mitad). */
export function racionesDe(a) {
  const e = especie(a.especie);
  if (!e?.comida) return 0;
  const base = esCria(a) ? Math.ceil(e.comida / 2) : e.comida;
  return a.suelto && e.pasta ? Math.ceil(base / 2) : base;
}
/** Animales que todavía no comieron hoy y cuánto piden. */
export function porAlimentar(c, dia) {
  const lista = c.animales.filter((a) => racionesDe(a) > 0 && a.comido !== dia);
  return { lista, raciones: lista.reduce((s, a) => s + racionesDe(a), 0) };
}
/** Raciones por día de todo el corral. */
export const consumoDiario = (c) => c.animales.reduce((s, a) => s + racionesDe(a), 0);

/** ¿Sigue atendido la noche del día d? (el cuidado dura G.cuidado.dura días) */
export const atendido = (a, d) => a.cuidado != null && d >= a.cuidado && d - a.cuidado < G.cuidado.dura;

/** Estado de un animal para mostrar: sano | descuidado | enfermo | grave */
export function estadoDe(a) {
  if (a.descuido >= G.descuido.perdida) return 'grave';
  if (a.enfermo) return 'enfermo';
  if (a.descuido >= G.descuido.sinProducir) return 'descuidado';
  return 'sano';
}
/** ¿Puede criar? Adulto, sano, sin descuido y lustroso. */
export function fertil(a) {
  const e = especie(a.especie);
  return Boolean(e?.cria) && !esCria(a) && a.descuido === 0 && !a.enfermo && a.gordura >= G.crias.gordura;
}
/** Días que faltan para el parto (o null). */
export const diasParto = (a, dia) => (a.prenada != null ? Math.max(0, a.prenada - dia) : null);
/** Días que le faltan a una cría para ser adulta (o null). */
export const diasCrecer = (a, dia) => (esCria(a) ? Math.max(0, a.nace + (especie(a.especie)?.cria?.crece ?? 0) - dia) : null);

export const piezasPendientes = (c) => c.animales.reduce((s, a) => s + Object.values(a.pendiente).reduce((x, n) => x + n, 0), 0);

const anotar = (c, entradas) => { c.log = [...entradas, ...c.log].slice(0, LOG_MAX); };

/**
 * Hace pasar los días que faltan hasta `dia` → { corral, novedades: [{dia, texto, bueno?, malo?}] }.
 * opts.pastor: los sueltos nunca se escapan (especialidad).
 * opts.lugares: lugares del corral (para saber si caben las crías).
 */
/**
 * Opciones (2.62, para el Campo del Domesticador; el Ganadero no las usa salvo `guardianExtra`):
 *   guardianExtra  hay un guardián fuera de este corral (un perro domado del Domesticador)
 *   criable(a)     quién puede criar (por defecto, todos)
 *   alNacer(cria)  lo que se le agrega a cada cría al nacer
 */
export function avanzar(corral, dia, { pastor = false, lugares = Infinity, guardianExtra = false, criable = () => true, alNacer = null } = {}) {
  const c = structuredClone(corral);
  const novedades = [];
  const desde = c.dia ?? dia;
  const hasta = Math.min(dia, desde + 30); // como mucho un mes de golpe
  for (let d = desde; d < hasta; d += 1) {
    const guardian = guardianExtra || hayGuardian(c);
    const vivos = [];
    for (const a of c.animales) {
      const e = especie(a.especie);
      const q = { ...a, prod: { ...a.prod }, pendiente: { ...a.pendiente } };
      const r = dados('ganadero', a.id, a.desde, d);
      const comio = !e.comida || a.comido === d;
      // Cría robada (2.28): asustada, necesita comer y estar atendida cada noche hasta calmarse.
      if (q.asustada != null) {
        if (!(comio && atendido(a, d))) {
          novedades.push({ dia: d + 1, texto: `💔 ${q.nombre} no soportó el miedo y el abandono: murió.`, malo: true });
          continue;
        }
        q.asustada -= 1;
        if (q.asustada <= 0) {
          delete q.asustada;
          novedades.push({ dia: d + 1, texto: `🫶 ${q.nombre} ya no tiene miedo: se queda contigo.`, bueno: true });
        }
      }
      if (comio && atendido(a, d)) q.descuido = 0;
      else q.descuido += 1;
      if (!comio) q.gordura = Math.max(0, q.gordura - 1);
      if (q.descuido >= G.descuido.enfermo && !q.enfermo) {
        q.enfermo = true;
        novedades.push({ dia: d + 1, texto: `🤒 ${q.nombre} enfermó: necesita que lo cuides.`, malo: true });
      }
      if (q.descuido >= G.descuido.perdida && r.d(2) === 1) {
        novedades.push({ dia: d + 1, texto: r.d(2) === 1 ? `💀 ${q.nombre} murió por el abandono.` : `💨 ${q.nombre} se escapó: nadie lo cuidaba.`, malo: true });
        continue;
      }
      // Un suelto bien atendido no se va; uno con hambre o sin atender, quizá.
      if (q.suelto && q.descuido > 0 && !guardian && !pastor && r.d(G.descuido.escapeSuelto) === 1) {
        novedades.push({ dia: d + 1, texto: `💨 ${q.nombre} se alejó del terreno por la noche y no volvió.`, malo: true });
        continue;
      }
      if (esCria(q) && d + 1 >= q.nace + (e.cria?.crece ?? 0)) {
        delete q.nace;
        novedades.push({ dia: d + 1, texto: `🐣 ${q.nombre} ya es adulto.`, bueno: true });
      }
      if (q.descuido === 0 && !q.enfermo && !esCria(q)) {
        for (const p of e.productos) {
          q.prod[p.recurso] = (q.prod[p.recurso] ?? 0) + 1;
          if (q.prod[p.recurso] >= p.cada) {
            q.pendiente[p.recurso] = Math.min(p.n * G.pendienteMax, (q.pendiente[p.recurso] ?? 0) + p.n);
            delete q.prod[p.recurso];
          }
        }
      }
      vivos.push(q);
    }
    c.animales = vivos;
    partos(c, d, lugares, novedades, alNacer);
    concebir(c, d, novedades, criable);
  }
  c.dia = Math.max(desde, dia);
  if (novedades.length) anotar(c, [...novedades].reverse());
  return { corral: c, novedades };
}

/** Las preñadas que salen de cuentas esta noche paren (si hay lugar). */
function partos(c, d, lugares, novedades, alNacer = null) {
  for (const madre of [...c.animales]) {
    if (madre.prenada == null || d + 1 < madre.prenada) continue;
    const e = especie(madre.especie);
    const r = dados('ganadero-parto', madre.id, madre.prenada);
    const [min, max] = e.cria.camada;
    const camada = min + r.d(max - min + 1) - 1;
    const mitad = Math.max(1, Math.floor(e.lugares / 2));
    // De raza: si la madre y algún macho de su especie lo son, siempre; si sólo uno, 1 en G.raza.herencia.
    const machoRaza = c.animales.some((x) => x.especie === e.id && x.sexo === 'm' && x.raza);
    const raza = (madre.raza && machoRaza) || ((madre.raza || machoRaza) && r.d(G.raza.herencia) === 1);
    // 2.32: si la madre o algún macho de su especie es Élite o Alfa, es más fácil que la cría salga Élite.
    const destacados = porteDe(madre) !== 'comun' || c.animales.some((x) => x.especie === e.id && x.sexo === 'm' && porteDe(x) !== 'comun');
    let nacen = 0;
    for (let k = 0; k < camada; k += 1) {
      if (lugaresUsados(c) + mitad > lugares || c.animales.length >= ANIMALES_MAX) break;
      c.animales.push({
        id: `a${c.sig}`, especie: e.id, nombre: `Cría de ${madre.nombre}`.slice(0, 40), sexo: r.d(2) === 1 ? 'h' : 'm',
        desde: d + 1, nace: d + 1, gordura: 1, descuido: 0, enfermo: false, comido: null, cuidado: madre.cuidado,
        trato: 'comun', suelto: madre.suelto, prod: {}, pendiente: {}, ...(raza ? { raza: true } : {}),
        ...(calidadAnimal(madre) ? { cal: calidadAnimal(madre) } : {}),
        ...nacimiento(e.id, porteDeCria(r, destacados), `a${c.sig}`, d + 1),
      });
      if (alNacer) Object.assign(c.animales.at(-1), alNacer(c.animales.at(-1)));
      c.sig += 1;
      nacen += 1;
    }
    const m = c.animales.find((a) => a.id === madre.id);
    if (!nacen) {
      if (!m.espera) novedades.push({ dia: d + 1, texto: `⚠️ ${madre.nombre} está por parir, pero no hay lugar en el corral.`, malo: true });
      m.espera = true;
      continue;
    }
    delete m.prenada;
    delete m.espera;
    novedades.push({ dia: d + 1, texto: `🐣 ${madre.nombre} tuvo ${nacen === 1 ? 'una cría' : `${nacen} crías`}${nacen < camada ? ` (${camada - nacen} no cupieron y no sobrevivieron)` : ''}.`, bueno: true });
  }
}

/** Hembras fértiles con un macho fértil de su especie: pueden quedar preñadas. */
function concebir(c, d, novedades, criable = () => true) {
  const machos = new Set(c.animales.filter((a) => a.sexo === 'm' && fertil(a) && criable(a)).map((a) => a.especie));
  for (const a of c.animales) {
    if (a.sexo !== 'h' || a.prenada != null || !machos.has(a.especie) || !fertil(a) || !criable(a)) continue;
    if (dados('ganadero-cria', a.id, d).d(G.crias.probabilidad) !== 1) continue;
    a.prenada = d + 1 + especie(a.especie).cria.gestacion;
    novedades.push({ dia: d + 1, texto: `🤰 ${a.nombre} espera crías (en ${especie(a.especie).cria.gestacion} días).`, bueno: true });
  }
}

/** Acciones con hora → { accion: { ok, razon, horas } } */
export function accionesDe(c, pj, { dia, horasLibres, sel = -1 }) {
  const sin = horasLibres < 1 ? 'No te quedan horas hoy.' : '';
  const a = c.animales[sel] ?? null;
  const pa = porAlimentar(c, dia);
  const porCuidar = c.animales.filter((x) => x.cuidado !== dia);
  const pend = piezasPendientes(c);
  const sacrificable = a && especie(a.especie)?.sacrificio.length > 0;
  return {
    alimentar: { ok: pa.lista.length > 0 && c.forraje > 0 && !sin, horas: 1,
      razon: !pa.lista.length ? 'Todos comieron hoy (o nadie necesita forraje).' : !c.forraje ? 'No tienes forraje: cómpralo al Tratante.' : sin },
    cuidar: { ok: porCuidar.length > 0 && !sin, horas: 1, razon: !c.animales.length ? 'No tienes animales.' : !porCuidar.length ? 'Ya los cuidaste a todos hoy.' : sin },
    recoger: { ok: pend > 0 && !sin, horas: 1, razon: !pend ? 'No hay nada para recoger.' : sin },
    sacrificar: { ok: Boolean(sacrificable) && !sin, horas: 1, razon: !a ? 'Elige un animal.' : !sacrificable ? 'Este animal no se sacrifica.' : sin },
  };
}

/** Calidad de lo que dé el animal según cómo se lo cuidó. */
function tratoDe(t, margen, gordura) {
  if (t.natural === 20 || margen >= 10) return gordura >= G.gordura.max ? 'excepcional' : 'fina';
  if (margen >= 5) return 'fina';
  return 'comun';
}
/** Un punto de calidad más (los de raza). */
export const mejor = (cal) => ORDEN_CAL[Math.min(ORDEN_CAL.length - 1, ORDEN_CAL.indexOf(cal) + 1)] ?? cal;
const peor = (cal) => ORDEN_CAL[Math.max(0, ORDEN_CAL.indexOf(cal) - 1)] ?? cal;

/**
 * 2.35: calidad propia del animal (sólo las especies con «calidades»: los cerdos).
 * Las demás especies no tienen: devuelve null.
 */
export const calidadAnimal = (a) => (especie(a?.especie)?.calidades ? (ORDEN_CAL.includes(a.cal) ? a.cal : 'comun') : null);
/** Multiplicador de precio por la calidad del animal (1 si no tiene). */
const multCal = (a) => (calidadAnimal(a) ? G.calidades[calidadAnimal(a)].mult : 1);
/** ¿El Tratante tiene hoy un ejemplar «De concurso» de esta especie? (fijo por día) */
export const hayDeConcurso = (especieId, dia) => Boolean(especie(especieId)?.calidades) && dados('ganadero-concurso', especieId, dia).d(G.calidadAnimal.concurso) === 1;
/** Calidades que ofrece hoy el Tratante de una especie (vacío si no tiene calidades). */
export const calidadesEnVenta = (especieId, dia) => (especie(especieId)?.calidades ? [...G.calidadAnimal.oferta, ...(hayDeConcurso(especieId, dia) ? ['excepcional'] : [])] : []);
const calidadProducto = (a) => (a.enfermo ? 'pobre' : a.trato);

/** Lo pendiente de un animal como lotes. */
const lotesDe = (a) => Object.entries(a.pendiente).filter(([, n]) => n > 0).map(([recurso, n]) => ({ recurso, calidad: calidadProducto(a), n }));

/**
 * Una acción con hora → { corral, horas, log, tirada?, lotes?, xp?, dano?, inspUsada? } o { error }.
 */
export function trabajar(corral, accion, pj, { dia, horasLibres, agotado = false, seed = '', sel = -1 }) {
  const acc = accionesDe(corral, pj, { dia, horasLibres, sel })[accion];
  if (!acc?.ok) return { error: acc?.razon || 'No se puede.' };
  const c = structuredClone(corral);
  const out = { corral: c, horas: acc.horas, log: '', lotes: [], xp: 0, dano: 0 };
  const r = dados(seed, 'ganadero', accion, dia, sel);
  switch (accion) {
    case 'alimentar': {
      let comen = 0;
      let gasto = 0;
      c.animales = c.animales.map((a) => {
        const n = racionesDe(a);
        if (!n || a.comido === dia || c.forraje - gasto < n) return a;
        gasto += n;
        comen += 1;
        return { ...a, comido: dia };
      });
      c.forraje -= gasto;
      const faltan = porAlimentar(c, dia).lista.length;
      out.log = `🌾 Das de comer a ${comen} ${comen === 1 ? 'animal' : 'animales'} (${gasto} raciones).${faltan ? ` ⚠️ El forraje no alcanzó para ${faltan}.` : ''}`;
      if (!comen) return { error: 'El forraje no alcanza para ninguno: compra más.' };
      break;
    }
    case 'cuidar': {
      const objetivo = c.animales.filter((a) => a.cuidado !== dia);
      const cd = Math.max(...objetivo.map((a) => cdDe(especie(a.especie))));
      const t = pruebaPj(r, pj, out, pj.B, cd, { ventaja: pj.esp.has('mano-firme'), desventaja: agotado || pj.remordimiento === true });
      out.tirada = t;
      const engorde = (e) => (e.engorde ?? 1) + (pj.esp.has('engordador') ? 1 : 0);
      let bien = 0;
      let curados = 0;
      c.animales = c.animales.map((a) => {
        if (a.cuidado === dia) return a;
        const e = especie(a.especie);
        const margen = t.total - cdDe(e);
        const q = { ...a, cuidado: dia };
        if (margen >= 0) {
          bien += 1;
          if (q.enfermo) curados += 1;
          q.enfermo = false;
          q.gordura = Math.min(G.gordura.max, q.gordura + engorde(e));
          q.trato = tratoDe(t, margen, q.gordura);
          if (q.raza) q.trato = mejor(q.trato);
        } else if (ORDEN_CAL.indexOf(q.trato) > 1) q.trato = 'comun';
        return q;
      });
      const n = objetivo.length;
      out.xp = Math.min(G.xp.cuidarMax, G.xp.cuidarBase + G.xp.cuidarPorAnimal * n) * (bien ? 1 : 0.5);
      out.xp = Math.round(out.xp);
      if (t.natural === 1) {
        const peor = Math.max(...objetivo.map((a) => especie(a.especie).nivel));
        out.dano = r.roll(`${peor}${G.cuidado.danoPifia}`);
        out.golpe = true;
      }
      out.log = `🤲 Cuidas a ${n} ${n === 1 ? 'animal' : 'animales'}: ${bien === n ? 'todos quedan contentos' : bien ? `${bien} bien atendidos` : 'no te hacen caso'}${curados ? `, ${curados} ${curados === 1 ? 'se cura' : 'se curan'}` : ''}${out.dano ? ` · 🦶 te llevas un golpe (${out.dano} de daño)` : ''}.`;
      break;
    }
    case 'recoger': {
      let piezas = 0;
      let puntos = 0;
      c.animales = c.animales.map((a) => {
        const l = lotesDe(a);
        if (!l.length) return a;
        const nivel = especie(a.especie).nivel;
        for (const x of l) { out.lotes.push(x); piezas += x.n; puntos += x.n * nivel; }
        return { ...a, pendiente: {} };
      });
      out.xp = Math.min(G.xp.recogerMax, puntos * G.xp.recogerPorPieza);
      out.log = `🧺 Recoges ${piezas} ${piezas === 1 ? 'pieza' : 'piezas'} del corral.`;
      break;
    }
    case 'sacrificar': {
      const a = c.animales[sel];
      const e = especie(a.especie);
      // Con calidad propia (cerdos): se parte de ella; flaco o enfermo, un punto peor; bien gordo, uno mejor.
      const propia = calidadAnimal(a);
      const cal0 = propia
        ? (a.enfermo || a.gordura === 0 ? peor(propia) : a.gordura >= G.gordura.max ? mejor(propia) : propia)
        : a.enfermo || a.gordura === 0 ? 'pobre' : a.gordura >= G.gordura.max ? 'fina' : 'comun';
      const cal = a.raza && !a.enfermo ? mejor(cal0) : cal0;
      const extra = pj.esp.has('matarife') ? 1 : 0;
      for (const [recurso, n] of e.sacrificio) {
        const gordo = G.recursos[recurso]?.categoria === 'carne' ? a.gordura : 0;
        const total = n + gordo + extra;
        out.lotes.push({ recurso, calidad: cal, n: esCria(a) ? Math.ceil(total / 2) : total });
      }
      out.lotes.push(...lotesDe(a));
      c.animales.splice(sel, 1);
      out.xp = G.xp.sacrificarBase + G.xp.sacrificarPorNivel * e.nivel;
      out.log = `🔪 Sacrificas a ${a.nombre} (${e.nombre.toLowerCase()}).`;
      break;
    }
    default: return { error: 'Acción desconocida.' };
  }
  anotar(c, [{ dia, texto: out.log, ...(accion === 'recoger' ? { bueno: true } : {}) }]);
  return out;
}

// ── Sin hora: el Tratante, soltar y renombrar ──────────────────────────────

/** Compra un animal de los que ofrece el Tratante → { corral, gastoCp, log } o { error } */
export function comprarAnimal(corral, especieId, pj, { dia, oferta, sexo = 'h', raza = false, cal = 'comun' }) {
  const e = especie(especieId);
  if (!e || !oferta.some((x) => x.id === especieId)) return { error: 'El Tratante no tiene ese animal aquí.' };
  if (corral.animales.length >= ANIMALES_MAX) return { error: 'No puedes tener más animales.' };
  if (lugaresUsados(corral) + e.lugares > pj.lugares) return { error: `No cabe: ocupa ${e.lugares} ${e.lugares === 1 ? 'lugar' : 'lugares'} y tu corral está lleno.` };
  if (raza && !hayDeRaza(especieId, dia)) return { error: 'Hoy el Tratante no tiene ese animal de raza.' };
  const calidad = e.calidades ? cal : null;
  if (calidad && !calidadesEnVenta(e.id, dia).includes(calidad)) return { error: 'Hoy el Tratante no tiene ese animal de esa calidad.' };
  const precio = Math.round(e.precio * 100 * (raza ? G.raza.precioCompra : 1) * (calidad ? G.calidades[calidad].mult : 1));
  if (pj.dineroCp < precio) return { error: 'No te alcanza el dinero.' };
  const c = structuredClone(corral);
  const iguales = c.animales.filter((a) => a.especie === e.id).length;
  c.animales.push({
    id: `a${c.sig}`, especie: e.id, nombre: `${e.nombre} ${iguales + 1}`, sexo: sexo === 'm' ? 'm' : 'h', desde: dia, gordura: 1, descuido: 0, enfermo: false,
    comido: dia, cuidado: dia, trato: 'comun', suelto: false, prod: {}, pendiente: {}, ...(raza ? { raza: true } : {}),
    ...(calidad ? { cal: calidad } : {}),
    ...nacimiento(e.id, raza ? 'elite' : 'comun', `a${c.sig}`, dia),
  });
  c.sig += 1;
  const log = `🤝 Compras ${e.nombre.toLowerCase()}${calidad ? ` (${G.calidades[calidad].nombre.toLowerCase()})` : ''}${raza ? ' de raza 🏅' : ''} al Tratante.`;
  anotar(c, [{ dia, texto: log }]);
  return { corral: c, gastoCp: precio, log };
}

/** ¿El Tratante tiene hoy un ejemplar de raza de esta especie? (fijo por día) */
export const hayDeRaza = (especieId, dia) => dados('ganadero-raza', especieId, dia).d(G.raza.oferta) === 1;

/** Raciones de forraje → { corral, gastoCp } o { error } */
export function comprarForraje(corral, n, pj) {
  const q = Math.max(0, Math.min(G.forraje.max - corral.forraje, Math.trunc(Number(n) || 0)));
  if (!q) return { error: 'No cabe más forraje en el pajar.' };
  const precio = q * G.forraje.precioCp;
  if (pj.dineroCp < precio) return { error: 'No te alcanza el dinero.' };
  return { corral: { ...structuredClone(corral), forraje: corral.forraje + q }, gastoCp: precio, n: q };
}

/** Lo que paga el Tratante por un animal vivo (pc): más si está gordo, la mitad si está enfermo. */
export function precioVenta(a) {
  const e = especie(a.especie);
  return Math.round(e.precio * 100 * G.gordura.venta[a.gordura] * (a.enfermo ? 0.5 : 1) * (esCria(a) ? 0.5 : 1) * (a.raza ? G.raza.venta : 1) * multCal(a));
}

export function venderAnimal(corral, i, { dia }) {
  const a = corral.animales[i];
  if (!a) return { error: 'Elige un animal.' };
  const c = structuredClone(corral);
  c.animales.splice(i, 1);
  const ganaCp = precioVenta(a);
  const log = `💰 Vendes a ${a.nombre} al Tratante.`;
  anotar(c, [{ dia, texto: log }]);
  return { corral: c, ganaCp, log, lotes: lotesDe(a), animal: a };
}

export function soltar(corral, i, suelto) {
  const c = structuredClone(corral);
  const lista = i === 'todos' ? c.animales : [c.animales[i]].filter(Boolean);
  for (const a of lista) a.suelto = Boolean(suelto);
  return c;
}

export function renombrar(corral, i, nombre) {
  const t = String(nombre ?? '').trim().slice(0, 40);
  if (!t || !corral.animales[i]) return corral;
  const c = structuredClone(corral);
  c.animales[i].nombre = t;
  return c;
}

/**
 * Una presa viva de la Caza entra al corral (sin hora). Llega flaca, sin comer
 * y sin atender: hay que ocuparse de ella ese mismo día.
 * → { corral, log } o { error }
 */
export function traerDeCaza(corral, especieId, pj, { dia, sexo = 'h', nombre = '', calidad = 'comun' }) {
  const e = especie(especieId);
  if (!e) return { error: 'Ese animal no se puede criar.' };
  if (corral.animales.length >= ANIMALES_MAX) return { error: 'No puedes tener más animales.' };
  if (lugaresUsados(corral) + e.lugares > pj.lugares) return { error: `No cabe: ocupa ${e.lugares} ${e.lugares === 1 ? 'lugar' : 'lugares'} y tu corral está lleno.` };
  const c = structuredClone(corral);
  c.animales.push({
    id: `a${c.sig}`, especie: e.id, nombre: (nombre || `${e.nombre} de la Caza`).slice(0, 40), sexo: sexo === 'm' ? 'm' : 'h', desde: dia,
    gordura: 0, descuido: 0, enfermo: false, comido: null, cuidado: null, trato: 'comun', suelto: false, prod: {}, pendiente: {}, origen: 'caza',
    ...(e.calidades && ORDEN_CAL.includes(calidad) ? { cal: calidad } : {}),
    ...nacimiento(e.id, porteDeCaza(calidad), `a${c.sig}`, dia, 'caza'),
  });
  c.sig += 1;
  const porte = PORTES[porteDeCaza(calidad)];
  const log = `🪤 Tu presa viva (${e.nombre.toLowerCase()}${porte.icono ? `, ${porte.icono} ${porte.nombre}` : ''}) entra al corral. Llega flaca, asustada y sin comer: aliméntala y cuídala hoy.`;
  anotar(c, [{ dia, texto: log }]);
  return { corral: c, log };
}

const BOND = { montura: 'montura', guardian: 'companero', companero: 'companero' };

/**
 * Pasa un animal a «Criaturas» de la ficha (montura, compañero o mascota).
 * → { corral, companion, log } o { error }. `companion` es para addCompanion().
 */
export function pasarACriatura(corral, i, { dia }) {
  const a = corral.animales[i];
  if (!a) return { error: 'Elige un animal.' };
  const e = especie(a.especie);
  if (!e.bloque) return { error: `${e.nombre}: no se lleva contigo.` };
  if (esCria(a)) return { error: 'Todavía es una cría: espera a que crezca.' };
  const bond = BOND[e.uso] ?? 'mascota';
  const c = structuredClone(corral);
  c.animales.splice(i, 1);
  const log = `🐾 ${a.nombre} se va contigo: ahora está en tus Criaturas.`;
  anotar(c, [{ dia, texto: log }]);
  // 2.32: sus propios atributos, y más PG si es Élite o Alfa.
  const porte = PORTES[porteDe(a)];
  const atr = atributosDe(a);
  const bloque = { ...e.bloque };
  delete bloque.atributos;
  return {
    corral: c, log,
    companion: {
      bond, name: a.nombre, origin: 'otro', originDetail: 'Criado en tu granja (Ganadero)',
      custom: {
        ...bloque,
        ...(atr ? { abilities: atributosFicha(atr) } : {}),
        hpMax: Math.max(1, Math.round(bloque.hpMax * porte.pg)),
        text: `${e.nombre} ${a.sexo === 'm' ? '(macho)' : '(hembra)'}${porte.icono ? `, ${porte.icono} ${porte.nombre}` : ''}.${e.texto ? ` ${e.texto}` : ''}`,
      },
      notes: `${e.icono} ${e.nombre} de tu granja (día ${dia}).`,
    },
  };
}

/**
 * Robar una cría a una criatura salvaje (2 h). Sigilo o Supervivencia contra
 * la CD del animal + 2. Si fallas, la madre ataca (nivel × d6); si fallas por
 * 5 o más, además te quedas sin la cría. La cría llega asustada.
 * El coste moral (Inspiración o remordimiento) lo aplica quien llama.
 * → { corral, horas, tirada, dano, cria (bool), xp, log, inspUsada? } o { error }
 */
export function robarCria(corral, especieId, pj, { dia, horasLibres, agotado = false, seed = '', objetivos }) {
  const e = especie(especieId);
  if (!e?.cria || !objetivos.some((x) => x.id === especieId)) return { error: 'Aquí no hay crías de ese animal.' };
  if (horasLibres < G.robo.horas) return { error: 'No te quedan horas hoy.' };
  const mitad = Math.max(1, Math.floor(e.lugares / 2));
  if (lugaresUsados(corral) + mitad > pj.lugares) return { error: 'No tienes lugar en el corral para una cría.' };
  const c = structuredClone(corral);
  const out = { corral: c, horas: G.robo.horas, dano: 0, cria: false, xp: 0 };
  const r = dados(seed, 'ganadero-robo', especieId, dia);
  const t = pruebaPj(r, pj, out, pj.robo.valor, cdDe(e) + G.robo.cdExtra, { desventaja: agotado });
  out.tirada = t;
  if (!t.exito) out.dano = r.roll(`${e.nivel}${G.robo.dano}`);
  out.cria = t.exito || -t.margen < G.robo.perderSiFallasPor;
  if (out.cria) {
    c.animales.push({
      id: `a${c.sig}`, especie: e.id, nombre: `Cría robada (${e.nombre.toLowerCase()})`.slice(0, 40), sexo: r.d(2) === 1 ? 'h' : 'm',
      desde: dia, nace: dia, asustada: G.robo.asustada, gordura: 0, descuido: 0, enfermo: false, comido: null, cuidado: null,
      trato: 'comun', suelto: false, prod: {}, pendiente: {}, origen: 'robo',
      ...nacimiento(e.id, porteDeRobo(t), `a${c.sig}`, dia, 'robo'),
    });
    c.sig += 1;
    out.xp = 2 + 2 * e.nivel;
  }
  const porteRobo = PORTES[porteDeRobo(t)];
  out.log = t.exito ? `🌲 Le robas una cría a ${e.nombre.toLowerCase()} sin que la madre se dé cuenta${porteRobo.icono ? `: ¡es ${porteRobo.icono} ${porteRobo.nombre}!` : ''}. Llega asustada.`
    : out.cria ? `🌲 La madre te descubre y te ataca (${out.dano} de daño), pero escapas con la cría. Llega asustada.`
      : `🌲 La madre te descubre y te ataca (${out.dano} de daño). Huyes sin la cría.`;
  anotar(c, [{ dia, texto: out.log, ...(out.cria ? {} : { malo: true }) }]);
  return out;
}
