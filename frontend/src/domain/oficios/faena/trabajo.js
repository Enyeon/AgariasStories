/**
 * Una faena (Leñador, Cantera, Alfarería): N horas en una zona. Igual que las
 * jornadas de los otros oficios: una tirada de d20 + B contra la CD decide la
 * banda (incidente, grave, fallo, éxito, fina, hallazgo) y la banda, las
 * horas, la herramienta y la técnica deciden cuánto y de qué calidad.
 *
 * → { error } o { tirada, banda, horas, lotes, eventos, dano, muescas, agotado, xp, practica, inspUsada? }
 */
import { dados, pruebaPj } from '../core/dados.js';
import { cansancio } from '../core/cansancio.js';
import { HORAS_DIA, HORAS_MAX } from '../core/estado.js';
import { recursosDePiso } from '../../lord100/atlas.js';
import { tirarTronco, pctTexto } from './troncos.js';

const CALIDADES = ['pobre', 'comun', 'fina', 'excepcional'];
const subir = (cal, pasos) => CALIDADES[Math.max(0, Math.min(CALIDADES.length - 1, CALIDADES.indexOf(cal) + pasos))];

export const eficiencia = (pj, zona) => Math.max(0.1, 0.5 + 0.1 * pj.B + 0.1 * pj.herramienta.bono) * (zona && zona.n > pj.herramienta.dureza ? 0.5 : 1);

/** Estimación de unidades para la vista. */
export function estimacion(def, pj, zonaId, horas, tecnica = 'normal') {
  const z = def.zona(zonaId);
  const t = def.cfg.tecnicas[tecnica] ?? def.cfg.tecnicas.normal;
  return Math.max(0, Math.round(horas * eficiencia(pj, z) * t.ef * (1 + pj.efectos.rendimiento)));
}

/** Elige un recurso de la lista ponderada de la zona. */
function elegir(r, lista) {
  const total = lista.reduce((s, [, p]) => s + p, 0);
  let x = r.d(total);
  for (const [id, p] of lista) { x -= p; if (x <= 0) return id; }
  return lista[0][0];
}

export function trabajar({ def, pj, zonaId, horas, seed, horasHoy = 0, agotado = false, practica = false, tecnica = 'normal', piso = null, ventajaExtra = false, explotacion = null, troncos = [] }) {
  const cfg = def.cfg;
  const z = def.zona(zonaId);
  if (!z) return { error: `Elige ${cfg.verbo.zona === 'obra' ? 'una obra' : `un ${cfg.verbo.zona}`}.` };
  const h = Math.max(1, Math.min(HORAS_MAX, Math.trunc(Number(horas) || 1)));
  if (!practica && horasHoy + h > HORAS_MAX) return { error: `Hoy sólo te quedan ${Math.max(0, HORAS_MAX - horasHoy)} horas.` };
  const tec = cfg.tecnicas[tecnica] ?? cfg.tecnicas.normal;
  const r = dados(seed, cfg.id, zonaId, h, tecnica);
  const eventos = [];
  const presion = [];

  let cansado = agotado;
  if (!practica && horasHoy + h > HORAS_DIA) {
    const c = cansancio({ pj, seed, desde: horasHoy, hasta: horasHoy + h, agotado });
    if (c.agotado && !agotado) eventos.push({ tipo: 'cansancio', texto: 'El cansancio te alcanza (desventaja hasta mañana).', tirada: c.tirada, malo: true });
    cansado = c.agotado;
  }

  const ventaja = pj.efectos.ventaja || ventajaExtra;
  const t = pruebaPj(r, practica ? null : pj, null, pj.B, z.cd, { ventaja, desventaja: cansado || Boolean(tec.desventaja) });
  const hallazgo = t.natural >= pj.efectos.ojo;
  const banda = t.natural === 1 ? 'incidente' : hallazgo ? 'hallazgo' : t.margen <= -5 ? 'grave' : t.margen < 0 ? 'fallo' : t.margen >= 5 ? 'fina' : 'exito';
  const B = cfg.bandas[banda];
  let mult = B.mult;
  let dano = 0;
  let muescas = 0;
  const conHerr = pj.herramienta.id !== 'improvisada';

  if (banda === 'incidente') {
    // Pifia: la herramienta gana una muesca (y además pasa un incidente).
    if (conHerr && !pj.efectos.pifiaSinMuesca) muescas += 1;
    const inc = cfg.incidentes[r.d(cfg.incidentes.length) - 1];
    const x = dados(seed, cfg.id, 'incidente');
    let texto = inc.texto;
    let malo = true;
    let tirada = null;
    if (inc.tipo === 'mella') { if (conHerr && pj.efectos.pifiaSinMuesca) muescas += 1; texto = `${inc.nombre}: ${inc.texto}`; }
    else if (inc.tipo === 'salvacion') {
      tirada = x.prueba(pj.salvacion[inc.salvacion] ?? 0, z.cd, { ventaja: pj.efectos.salvVentaja });
      if (!tirada.exito) dano += x.roll(inc.dano) * z.n;
      texto = tirada.exito ? `${inc.nombre}: te apartas a tiempo.` : `${inc.nombre}: ${dano} de daño.`;
      malo = !tirada.exito;
    } else if (inc.tipo === 'dano') { dano += x.roll(inc.dano) * z.n; texto = `${inc.nombre}: ${dano} de daño.`; }
    else if (inc.tipo === 'criatura') {
      tirada = x.prueba(pj.evasion.valor, z.cd);
      if (!tirada.exito) dano += x.roll(inc.dano) * z.n;
      texto = tirada.exito ? `${inc.nombre}: la esquivas (${pj.evasion.fuente}).` : `${inc.nombre}: ${dano} de daño.`;
      malo = !tirada.exito;
    } else if (inc.tipo === 'mitad') { mult *= 0.5; texto = `${inc.nombre}: ${inc.texto}`; }
    eventos.push({ tipo: 'incidente', texto, tirada, malo });
    if (muescas && conHerr) eventos.push({ tipo: 'herramienta', texto: `Pifia: tu ${pj.herramienta.nombre.toLowerCase()} gana ${muescas === 1 ? 'una muesca' : `${muescas} muescas`}.`, malo: true });
  }

  // Cantidad y calidad.
  const n = practica && banda === 'incidente' ? 0 : Math.max(banda === 'incidente' ? 0 : 1, Math.round(h * eficiencia(pj, z) * mult * tec.ef * (1 + pj.efectos.rendimiento)));
  const lotes = [];
  for (let i = 0; i < n; i += 1) {
    const cal0 = B.calidades[r.d(B.calidades.length) - 1];
    lotes.push({ recurso: elegir(r, z.lista), calidad: subir(cal0, tec.calidad ?? 0), n: 1 });
  }
  if (t.margen >= 5 && t.exito && pj.efectos.extra > 0) {
    for (let i = 0; i < pj.efectos.extra; i += 1) lotes.push({ recurso: elegir(r, z.lista), calidad: 'comun', n: 1 });
  }
  if (z.n > pj.herramienta.dureza && n > 0) eventos.push({ tipo: 'herramienta', texto: `Tu ${pj.herramienta.nombre.toLowerCase()} no da para ${cfg.verbo.zona === 'obra' ? 'esta obra' : `este ${cfg.verbo.zona}`}: rinde la mitad.`, malo: true });

  // Hallazgo (20 natural, o 19 con «Buen ojo»).
  if (banda === 'hallazgo') {
    const d6 = r.d(6);
    const hz = cfg.hallazgos.find((x) => d6 >= x.d6[0] && d6 <= x.d6[1]) ?? cfg.hallazgos[0];
    if (hz.id === 'rico') {
      const k = r.d(4);
      for (let i = 0; i < k; i += 1) lotes.push({ recurso: elegir(r, z.lista), calidad: 'fina', n: 1 });
      eventos.push({ tipo: 'hallazgo', texto: `${hz.nombre}: +${k} ${k === 1 ? cfg.unidad.singular : cfg.unidad.plural} Fin${k === 1 ? 'o' : 'os'}.`, bueno: true });
    } else {
      const sig = def.siguienteZona(zonaId) ?? z;
      lotes.push({ recurso: elegir(r, sig.lista), calidad: 'fina', n: 1 });
      eventos.push({ tipo: 'hallazgo', texto: `${hz.nombre}: ${hz.texto}`, bueno: true });
    }
  }

  // Troncos especiales (Leñador, AgSt 1.78): una tirada por tala con éxito.
  if (!practica && t.exito && troncos.length) {
    const tr = tirarTronco(dados(seed, cfg.id, zonaId, 'troncos'), troncos, { hallazgo });
    if (tr) {
      lotes.push({ recurso: tr.recurso, calidad: 'fina', n: tr.n });
      const nombre = cfg.recursos[tr.recurso]?.nombre ?? tr.recurso;
      eventos.push({ tipo: 'hallazgo', texto: `🌲 ¡Tronco especial! ${nombre}${tr.n > 1 ? ` (${tr.n} haces)` : ''} · sale en el ${pctTexto(tr.tronco.pct)} de las talas.`, bueno: true });
    }
  }

  // Lord 100: lo que da el piso donde estás (si encaja con el oficio).
  if (piso && t.exito) {
    const delPiso = recursosDePiso(piso, cfg.lord100);
    const comunes = delPiso.filter((x) => x.nivel === 'abundante' || x.nivel === 'comun');
    const escasos = delPiso.filter((x) => x.nivel === 'escaso');
    const unico = delPiso.find((x) => x.nivel === 'unico');
    // Explotación del piso: la producción local escala con el IE; con IE 3+ el
    // recurso único no aparece, y lo perdido en un Colapso ya no vuelve.
    const prod = explotacion?.produccion ?? 1;
    const perdidos = new Set(explotacion?.perdidos ?? []);
    if (comunes.length && prod > 0) {
      const k = Math.max(prod >= 0.5 ? 1 : 0, Math.round(Math.floor(h / 2) * prod));
      for (let i = 0; i < k; i += 1) lotes.push({ recurso: comunes[r.d(comunes.length) - 1].id, calidad: t.margen >= 5 ? 'fina' : 'comun', n: 1 });
    }
    if (escasos.length && (banda === 'hallazgo' || t.margen >= 10)) {
      const e = escasos[r.d(escasos.length) - 1];
      lotes.push({ recurso: e.id, calidad: 'comun', n: 1 });
      eventos.push({ tipo: 'hallazgo', texto: `Del piso ${piso}: ${e.nombre}.`, bueno: true });
    }
    if (unico && banda === 'hallazgo' && (explotacion?.ie ?? 1) < 3 && !perdidos.has(unico.nombre)) {
      lotes.push({ recurso: unico.id, calidad: 'fina', n: 1 });
      eventos.push({ tipo: 'hallazgo', texto: `✨ El recurso único del piso ${piso}: ${unico.nombre}.`, bueno: true });
      presion.push({ pp: 3, motivo: `${unico.nombre} (recurso único)` });
    }
    if (explotacion && prod < 1) eventos.push({ tipo: 'piso', texto: `El piso ${piso} está ${explotacion.nombre?.toLowerCase() ?? 'presionado'}: da menos de lo habitual (${Math.round(prod * 100)} %).`, malo: true });
  }
  // A destajo se tala/extrae por encima de lo sostenible: +1 Punto de Presión. PROPUESTA
  if (piso && !practica && tecnica === 'destajo' && lotes.length) presion.push({ pp: 1, motivo: `${cfg.nombre ?? cfg.id} a destajo` });

  const xp = practica ? 0 : cfg.xp.jornadaPorHoraYZona * h * z.n;
  return {
    ...(t.inspirada ? { inspUsada: true } : {}),
    tirada: t, banda, horas: practica ? 0 : h, lotes: practica && banda === 'incidente' ? [] : lotes, eventos,
    dano: practica ? 0 : dano, muescas: practica ? 0 : muescas, agotado: cansado, xp, practica,
    ...(presion.length && !practica ? { presion } : {}),
  };
}
