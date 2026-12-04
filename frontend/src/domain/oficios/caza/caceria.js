/**
 * Una salida de caza (escena guardada en character.oficios.estado.caza.escena).
 *
 *  Cacería: rastrear (1 h) → encuentro con una presa → acechar (ventaja) y
 *           abatirla (muerta: carne, piel, trofeos) o capturarla viva (lazo,
 *           red o trampa: vale más) o dejarla ir. Los depredadores atacan si
 *           fallas. Se vuelve cuando quieras.
 *  Recompensas: un contrato del tablón → investigar (pistas: ¿es culpable?) →
 *           rastrear (1 h) → rendición, reducirlo, matarlo o dejarlo ir →
 *           cobrar (vivo o muerto, según el contrato).
 */
import { dados, pruebaPj } from '../core/dados.js';
import { HORAS_MAX, HORAS_DIA } from '../core/estado.js';
import nombres from '../../../data/oficios/compradores.json';
import { CAZA, zonaCaza, presa as presaDe, presasDePiso, nivelDePiso } from './datos.js';
import { botinBio } from '../alquimia/biomancia.js';

const R = CAZA.recompensas;
const clone = (o) => structuredClone(o);

/** Presas posibles de una zona (y las del piso de Lord 100 de ese nivel). */
export function presasDeZona(zonaId, piso = null) {
  const z = zonaCaza(zonaId);
  const delPiso = piso && nivelDePiso(piso) === z?.n ? presasDePiso(piso) : [];
  return [...(z?.presas ?? []).map((p) => ({ ...p, zona: z.id, cdExtra: 0 })), ...delPiso];
}

export function nuevaSalida({ modo, zonaId, seed, dia, horasBase = 0, practica = false, agotado = false, piso = null, contrato = null }) {
  const z = zonaCaza(contrato?.zona ?? zonaId);
  if (!z) return { error: 'Elige dónde cazar.' };
  return {
    escena: {
      modo, zona: z.id, seed, dia, horasBase, horas: 0, ronda: 0, practica, agotado, piso: piso ?? null,
      presa: null, ventaja: false, lotes: [], dano: 0, xp: 0, ganaCp: 0, log: [], fin: null,
      ...(contrato ? { contrato: { ...contrato, pistas: [], estado: 'buscar', resistio: false } } : {}),
    },
  };
}

const puedeHora = (e) => e.practica || e.horasBase + e.horas + 1 <= HORAS_MAX;

/** Pasa una hora; más allá de las 8, salvación de Constitución (CD 10 + horas de más) o quedas agotado. */
function pasarHora(e, pj) {
  e.horas += 1;
  const h = e.horasBase + e.horas;
  if (e.practica || e.agotado || h <= HORAS_DIA) return;
  const t = dados(e.seed, 'cansancio', h).prueba(pj.salvacion.constitucion, 10 + (h - HORAS_DIA));
  if (!t.exito) { e.agotado = true; log(e, 'cansancio', 'El cansancio te alcanza: desventaja hasta mañana.', { tirada: t, malo: true }); }
}
const log = (e, tipo, texto, extra = {}) => { e.log.push({ ronda: e.ronda, tipo, texto, ...extra }); e.log = e.log.slice(-60); };
const pj0 = (e, pj) => (e.practica ? null : pj);

/** Ataque de un depredador (o del objetivo) cuando fallas. */
function ataque(e, r, expr, quien) {
  const d = r.roll(expr);
  e.dano += d;
  log(e, 'peligro', `${quien} te ataca: ${d} de daño.`, { malo: true });
}

/** Acciones de la cacería. */
export function accionCaceria(escena, accion, pj) {
  const e = clone(escena);
  if (e.fin) return { escena: e };
  const z = zonaCaza(e.zona);
  e.ronda += 1;
  const r = dados(e.seed, 'caza', e.ronda, accion);
  const p = e.presa;
  const cd = z.cd + (p?.cdExtra ?? 0);
  switch (accion) {
    case 'rastrear': {
      if (!puedeHora(e)) return { error: 'Ya no te quedan horas hoy.' };
      pasarHora(e, pj);
      const t = pruebaPj(r, pj0(e, pj), e, pj.rastreo.valor, z.cd, { ventaja: pj.ventajaRastreo, desventaja: e.agotado });
      if (t.natural === 1) {
        const dep = presasDeZona(e.zona, e.piso).find((x) => x.tipo === 'depredador');
        log(e, 'rastreo', 'Pifia: el cazado eres tú.', { tirada: t, malo: true });
        if (dep?.dano) ataque(e, r, dep.dano, dep.nombre);
        break;
      }
      if (!t.exito) { log(e, 'rastreo', 'Una hora entre huellas viejas: nada.', { tirada: t }); break; }
      const lista = presasDeZona(e.zona, e.piso);
      const elegida = lista[r.d(lista.length) - 1];
      e.presa = { ...elegida };
      e.ventaja = t.margen >= 5;
      e.xp += CAZA.xp.rastreoPorZona * z.n;
      log(e, 'rastreo', `Encuentras el rastro: ${elegida.icono} ${elegida.nombre}${e.ventaja ? ' (y la sorprendes)' : ''}.`, { tirada: t, bueno: true });
      break;
    }
    case 'acechar': {
      if (!p) return { error: 'No hay presa.' };
      const t = pruebaPj(r, pj0(e, pj), e, pj.acecho.valor, cd, { ventaja: pj.ventajaAcecho });
      if (t.exito) { e.ventaja = true; log(e, 'acecho', `Te acercas sin que ${p.nombre.toLowerCase()} te note: ventaja.`, { tirada: t, bueno: true }); }
      else if (p.tipo === 'depredador' || p.tipo === 'jefe') { log(e, 'acecho', `${p.nombre} te descubre.`, { tirada: t, malo: true }); ataque(e, r, p.dano ?? '1d6', p.nombre); e.ventaja = false; }
      else { log(e, 'acecho', `${p.nombre} te huele y huye.`, { tirada: t, malo: true }); e.presa = null; }
      break;
    }
    case 'abatir':
    case 'capturar': {
      if (!p) return { error: 'No hay presa.' };
      const vivo = accion === 'capturar';
      if (vivo && (!p.vivo || !pj.trampas.tipos.has(p.tipo))) return { error: !p.vivo ? 'Esta presa no se puede capturar viva.' : `Para capturar ${p.tipo === 'menor' ? 'una presa menor necesitas un lazo, una red o una trampa' : p.tipo === 'mayor' ? 'una presa mayor necesitas una red o una trampa' : 'un depredador necesitas una trampa de caza'} en el inventario.` };
      const bono = vivo ? pj.captura.valor : pj.punteria.valor;
      const t = pruebaPj(r, pj0(e, pj), e, bono, vivo ? cd + 2 : cd, { ventaja: e.ventaja || (vivo && pj.ventajaCaptura) });
      e.ventaja = false;
      if (t.exito) {
        const cal = t.natural === 20 ? 'excepcional' : t.margen >= 5 ? 'fina' : 'comun';
        if (vivo) e.lotes.push({ recurso: `vivo-${p.id}`, calidad: cal, n: 1 });
        else {
          p.partes.forEach(([rec, n], i) => e.lotes.push({ recurso: rec, calidad: cal, n: n + (i === 0 && pj.esp.has('carnicero') ? 1 : 0) }));
          if (t.margen >= 5 && pj.esp.has('tirador')) e.lotes.push({ recurso: p.partes[0][0], calidad: cal, n: 1 });
          // Biomancia (1.87): la sangre de la presa y una de sus partes (cada vez otra).
          for (const rec of botinBio(p.id, e.cobradas ?? 0)) e.lotes.push({ recurso: rec, calidad: cal, n: 1 });
        }
        e.xp += CAZA.xp.presaBase + CAZA.xp.presaPorZona * z.n + (vivo ? CAZA.xp.vivoExtra : 0) + (p.tipo === 'jefe' ? 20 * z.n : 0);
        // Lord 100: lo cobrado cuenta para la explotación del piso.
        e.cobradas = (e.cobradas ?? 0) + 1;
        if (p.tipo === 'jefe' && p.piso) e.dominante = p.nombre;
        log(e, vivo ? 'captura' : 'abate', vivo ? `¡${p.nombre} capturado vivo!` : `Abates ${p.tipo === 'menor' ? 'a la presa' : `a ${p.nombre.toLowerCase()}`}${p.tipo === 'jefe' ? ': el dominante del piso cae' : ''}.`, { tirada: t, bueno: true });
        e.presa = null;
      } else if (p.tipo === 'depredador' || p.tipo === 'jefe') {
        log(e, 'fallo', vivo ? `${p.nombre} rompe el lazo.` : 'Fallas.', { tirada: t, malo: true });
        ataque(e, r, p.dano ?? '1d6', p.nombre);
        if (t.margen <= -5) { log(e, 'fallo', `${p.nombre} se pierde en la espesura.`); e.presa = null; }
      } else { log(e, 'fallo', `${vivo ? 'Se te escapa' : 'Fallas'}: ${p.nombre.toLowerCase()} huye.`, { tirada: t, malo: true }); e.presa = null; }
      break;
    }
    case 'soltar':
      if (p) log(e, 'soltar', `Dejas ir ${p.tipo === 'menor' ? 'a la presa' : `a ${p.nombre.toLowerCase()}`}.`);
      e.presa = null;
      break;
    default:
      return { error: 'Acción desconocida.' };
  }
  return { escena: e };
}

// ── Caza de recompensas ────────────────────────────────────────────────

const ROMANO = ['I', 'II', 'III', 'IV', 'V', 'VI'];
const elegirCulpa = (r, pesos) => { const x = r.d(100); return x <= pesos[0] ? 'culpable' : x <= pesos[0] + pesos[1] ? 'dudoso' : 'inocente'; };

/** Tablón del día: 3 contratos según el nivel del PJ (y del piso, en Lord 100). */
export function tablon({ pjId, dia, nivel = 1, piso = null }) {
  const r = dados('tablon', pjId ?? 'pj', dia);
  const t = piso ? nivelDePiso(piso) : Math.max(1, Math.min(6, Math.ceil(nivel / 3.5)));
  return [Math.max(1, t - 1), t, Math.min(6, t + 1)].map((n, i) => {
    const raza = r.pick(nombres.razas);
    const delito = r.pick(R.delitos);
    const pago = R.pagos[n - 1];
    return {
      id: `c${dia}-${i}`,
      objetivo: `${r.pick(raza.nombres)} ${r.pick(raza.apellidos)}`,
      raza: raza.nombre ?? raza.id ?? '',
      delito: delito.id, texto: delito.texto, gris: Boolean(delito.gris),
      culpa: elegirCulpa(r, delito.culpa),
      zona: ROMANO[n - 1],
      pagoVivo: pago,
      pagoMuerto: delito.soloVivo ? 0 : Math.round(pago / 2),
      soloVivo: Boolean(delito.soloVivo),
    };
  });
}

/** Lo que sabes de la culpa tras las pistas (null hasta tener 2). */
export function veredicto(c) {
  if ((c.pistas?.length ?? 0) < 2) return null;
  if (c.culpa === 'culpable') return c.gris ? 'Es culpable… de algo que quizá no merece castigo.' : 'Todo apunta a que es culpable.';
  if (c.culpa === 'dudoso') return 'Hay dudas serias: alguien podría estar culpándolo.';
  return 'Es inocente: lo están inculpando.';
}

export function accionContrato(escena, accion, pj) {
  const e = clone(escena);
  const c = e.contrato;
  if (e.fin || !c) return { escena: e };
  const z = zonaCaza(e.zona);
  e.ronda += 1;
  const r = dados(e.seed, 'contrato', e.ronda, accion);
  switch (accion) {
    case 'investigar': {
      if (c.estado !== 'buscar') return { error: 'Ya lo encontraste.' };
      if (!puedeHora(e)) return { error: 'Ya no te quedan horas hoy.' };
      pasarHora(e, pj);
      const t = pruebaPj(r, pj0(e, pj), e, pj.investigacion.valor, z.cd, { desventaja: e.agotado });
      if (!t.exito) { log(e, 'pista', 'Nadie quiere hablar contigo.', { tirada: t }); break; }
      const k = 1 + (pj.esp.has('sabueso') ? 1 : 0);
      for (let i = 0; i < k; i += 1) {
        const fuente = c.culpa === 'culpable' ? (c.gris && r.d(2) === 1 ? R.pistasGris : R.pistas) : R.pistasDuda;
        const texto = fuente[(c.pistas.length + r.d(fuente.length)) % fuente.length];
        c.pistas.push(texto);
        log(e, 'pista', `Pista: ${texto}`, { tirada: i ? null : t, bueno: true });
      }
      const v = veredicto(c);
      if (v && c.pistas.length - k < 2) log(e, 'pista', `🧭 ${v}`, { bueno: true });
      break;
    }
    case 'rastrear': {
      if (c.estado !== 'buscar') return { error: 'Ya lo encontraste.' };
      if (!puedeHora(e)) return { error: 'Ya no te quedan horas hoy.' };
      pasarHora(e, pj);
      const t = pruebaPj(r, pj0(e, pj), e, pj.rastreo.valor, z.cd, { ventaja: c.pistas.length >= 2 || pj.ventajaRastreo, desventaja: !c.pistas.length || e.agotado });
      if (t.natural === 1) { log(e, 'rastreo', 'Pifia: te tienden una emboscada.', { tirada: t, malo: true }); ataque(e, r, '1d6', 'Un compinche'); break; }
      if (!t.exito) { log(e, 'rastreo', 'Pierdes su pista.', { tirada: t }); break; }
      c.estado = 'encontrado';
      log(e, 'rastreo', `Encuentras a ${c.objetivo}.`, { tirada: t, bueno: true });
      break;
    }
    case 'rendicion':
    case 'reducir':
    case 'matar': {
      if (c.estado !== 'encontrado') return { error: 'Primero tienes que encontrarlo.' };
      if (accion === 'rendicion' && c.resistio) return { error: 'Ya no va a escucharte: tendrás que reducirlo.' };
      const tabla = { rendicion: [pj.labia.valor, z.cd + 2], reducir: [pj.fuerza.valor, z.cd], matar: [pj.punteria.valor, z.cd - 2] }[accion];
      const t = pruebaPj(r, pj0(e, pj), e, tabla[0], tabla[1], { ventaja: accion === 'rendicion' && c.culpa !== 'culpable' && c.pistas.length >= 2 });
      if (t.exito) {
        c.estado = accion === 'matar' ? 'muerto' : 'vivo';
        log(e, 'confronta', accion === 'rendicion' ? `${c.objetivo} se rinde.` : accion === 'reducir' ? `Reduces a ${c.objetivo} y lo atas.` : `${c.objetivo} cae muerto.`, { tirada: t, bueno: accion !== 'matar' });
      } else {
        if (accion === 'rendicion') { c.resistio = true; log(e, 'confronta', `${c.objetivo} no se rinde.`, { tirada: t, malo: true }); }
        else { log(e, 'confronta', 'Se resiste.', { tirada: t, malo: true }); ataque(e, r, ['1d4', '1d6', '1d8', '2d6', '2d8', '3d6'][z.n - 1], c.objetivo); }
        if (t.margen <= -8) { c.estado = 'buscar'; c.resistio = false; log(e, 'confronta', `${c.objetivo} se escapa: tendrás que volver a rastrearlo.`, { malo: true }); }
      }
      break;
    }
    case 'dejar': {
      c.estado = 'libre';
      const v = veredicto(c);
      if (v && c.culpa !== 'culpable') { e.xp += CAZA.xp.contratoBase; log(e, 'confronta', `Dejas ir a ${c.objetivo}. Sabías algo que el contrato no decía.`, { bueno: true }); }
      else log(e, 'confronta', `Dejas ir a ${c.objetivo}: no cobras.`);
      e.fin = 'libre';
      break;
    }
    case 'entregar': {
      if (c.estado !== 'vivo' && c.estado !== 'muerto') return { error: 'No tienes a quién entregar.' };
      const pago = c.estado === 'vivo' ? c.pagoVivo : c.pagoMuerto;
      e.ganaCp += Math.round(pago * 100);
      e.xp += CAZA.xp.contratoBase + CAZA.xp.contratoPorZona * z.n;
      const notas = [];
      if (c.estado === 'muerto' && c.soloVivo) notas.push('El contrato era «solo vivo»: no te pagan.');
      if (c.culpa === 'inocente') notas.push('Entregaste a un inocente.');
      log(e, 'cobro', `Entregas a ${c.objetivo} ${c.estado}: cobras ${pago} po.${notas.length ? ` ${notas.join(' ')}` : ''}`, { bueno: pago > 0, malo: c.culpa === 'inocente' });
      e.fin = 'entregado';
      break;
    }
    default:
      return { error: 'Acción desconocida.' };
  }
  return { escena: e };
}

/** Lo que deja la salida → { lotes, xp, dano, horas, ganaCp, notas } */
/** Caza por encima de la cuota del piso (más de 3 piezas en una salida). PROPUESTA */
export const CUOTA_CAZA = 3;

/**
 * Puntos de Presión de una salida en un piso de Lord 100: +1 por cazar por
 * encima de la cuota; +5 (una sola vez por piso) por abatir al dominante.
 */
export function presionCaza(e) {
  if (!e?.piso || e.practica) return [];
  const out = [];
  if ((e.cobradas ?? 0) > CUOTA_CAZA) out.push({ pp: 1, motivo: `caza por encima de la cuota (${e.cobradas} piezas)` });
  if (e.dominante) out.push({ pp: 5, motivo: `abatido el dominante: ${e.dominante}`, dominante: true });
  return out;
}

export function resultadoCaza(e) {
  const c = e.contrato;
  return {
    lotes: e.practica ? [] : e.lotes,
    xp: e.practica ? 0 : e.xp,
    dano: e.practica ? 0 : e.dano,
    horas: e.practica ? 0 : e.horas,
    ganaCp: e.practica ? 0 : e.ganaCp,
    presion: presionCaza(e),
    notas: c ? `${c.texto}: ${c.objetivo} (${{ vivo: 'vivo', muerto: 'muerto', libre: 'lo dejaste ir', buscar: 'no lo encontraste', encontrado: 'no lo trajiste' }[c.estado] ?? c.estado}).` : '',
  };
}

export { presaDe };
