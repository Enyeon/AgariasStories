/**
 * Ciclotecnia (AgSt 2.07): la energía para Probar. Cada fuente conserva su
 * propia unidad (no hay equivalencias universales). La hoja pide 1 unidad por
 * anillo del base (el base y cada Mejora).
 *   Espacio de conjuro   uno de nivel ≥ unidades (el más bajo que alcance)
 *   Energía (Ingeniero)  un punto por unidad
 *   Canalizar Divinidad  un uso cada 3 unidades (o fracción)
 * El maná oscuro no sirve: es Corrupción.
 */
import { CICLO, recorrer, hojasDe } from './hoja.js';
import { demandaDe } from './motor.js';
import { energizadoresDe } from './energizador.js';
import { espaciosDe, gastarEspacio } from '../../spell-slots.js';
import { energyNow, energyMax, changeEnergy } from '../../workshop.js';
import { spendResource } from '../../resources.js';
import { esPersonajeDm } from '../core/dm.js';

const F = Object.fromEntries(CICLO.energia.fuentes.map((f) => [f.id, f]));
const intMod = (sheet) => sheet?.scores?.inteligencia?.modifier ?? 0;
const canalizarDe = (sheet) => (sheet?.resources ?? []).find((r) => new RegExp(F.canalizar.patron, 'i').test(r.nombre)) ?? null;

/** Unidades que pide la hoja. */
/**
 * Unidades de energía que pide una hoja (2.11): lo que necesitan todos sus
 * círculos para activarse (sus cargas), de a 5 cargas por unidad, más una por
 * cada Mejora del base. PROPUESTA
 */
export function unidadesDe(hoja) {
  if (!hoja) return CICLO.energia.porAnillo;
  // 2.21: un diagrama pide lo de todas sus partes (cada una con su Tema y sus Mejoras).
  return hojasDe(hoja).reduce((s, h) => {
    const cargas = 1 + recorrer(h).reduce((t, x) => t + demandaDe(x.nodo), 0);
    return s + Math.max(1, Math.ceil(cargas / CICLO.motor.cargasPorUnidad)) + (h.mejoras ?? 0);
  }, 0);
}

/**
 * Fuentes del PJ para esta hoja → [{ id, fuente, nombre, detalle, ok, motivo }]
 * Sólo aparecen las que el PJ tiene (aunque no le alcancen).
 */
export function opcionesEnergia(character, sheet, unidades, { sinCristal = false } = {}) {
  const out = [];
  // Personaje DM (2.09): energía sin límite.
  if (esPersonajeDm(character)) out.push({ id: 'dm', fuente: 'dm', nombre: '👑 Energía del DM', detalle: 'sin límite', ok: true, motivo: '' });
  for (const tipo of ['n', 'pacto']) {
    const esp = espaciosDe(character, sheet).filter((e) => e.tipo === tipo);
    if (!esp.length) continue;
    const e = esp.find((x) => x.nivel >= unidades && x.libres > 0);
    const etiqueta = tipo === 'pacto' ? 'Espacio de pacto' : 'Espacio de conjuro';
    out.push(e
      ? { id: `conjuro:${tipo}:${e.nivel}`, fuente: 'conjuro', nombre: `${etiqueta} de nivel ${e.nivel}`, detalle: `te quedan ${e.libres - 1} de nivel ${e.nivel}`, ok: true, motivo: '' }
      : { id: `conjuro:${tipo}:0`, fuente: 'conjuro', nombre: etiqueta, detalle: '', ok: false, motivo: `No te queda ninguno de nivel ${unidades} o más.` });
  }
  if (energyMax(character, intMod(sheet)) > 0) {
    const now = energyNow(character, intMod(sheet));
    out.push({ id: 'ingeniero', fuente: 'ingeniero', nombre: `Energía del Taller (${unidades})`, detalle: `tienes ${now}`, ok: now >= unidades, motivo: now >= unidades ? '' : `Te quedan ${now} de Energía.` });
  }
  // Cristales energizadores (2.13).
  if (!sinCristal) {
    for (const e of energizadoresDe(character)) {
      out.push({ id: `energizador:${e.index}`, fuente: 'energizador', nombre: `🔋 ${e.it.name}`, detalle: `${e.cargas}/${e.max} cargas`, ok: e.cargas >= unidades, motivo: e.cargas >= unidades ? '' : `Le quedan ${e.cargas} cargas.` });
    }
  }
  const can = canalizarDe(sheet);
  if (can) {
    const usos = Math.ceil(unidades / F.canalizar.porUso);
    out.push({ id: 'canalizar', fuente: 'canalizar', nombre: `${can.nombre} (${usos} ${usos === 1 ? 'uso' : 'usos'})`, detalle: `te quedan ${can.left}`, ok: can.left >= usos, motivo: can.left >= usos ? '' : `Te quedan ${can.left} usos.` });
  }
  return out;
}

/** Paga la energía. → { character } o { error }. No modifica `character`. */
export function pagarEnergia(character, sheet, opcionId, unidades) {
  const op = opcionesEnergia(character, sheet, unidades).find((o) => o.id === opcionId);
  if (op?.fuente === 'energizador' && op.ok) {
    const c = structuredClone(character);
    const it = c.equipment.items[Number(opcionId.split(':')[1])];
    const quedan = energizadoresDe(character).find((e) => e.index === Number(opcionId.split(':')[1])).cargas - unidades;
    it.energizador = { cargas: quedan };
    return { character: c, texto: `${it.name} (${unidades} carga${unidades === 1 ? '' : 's'})` };
  }
  if (!op) return { error: 'Elige de dónde sale la energía.' };
  if (!op.ok) return { error: op.motivo };
  if (op.fuente === 'dm') return { character: structuredClone(character), texto: 'energía del DM' };
  if (op.fuente === 'conjuro') {
    const [, tipo, nivel] = opcionId.split(':');
    const c = structuredClone(character);
    gastarEspacio(c, sheet, Number(nivel), { tipo, delta: 1 });
    return { character: c, texto: op.nombre };
  }
  if (op.fuente === 'ingeniero') return { character: changeEnergy(character, { delta: unidades, intMod: intMod(sheet) }), texto: `${unidades} de Energía` };
  const c = structuredClone(character);
  const can = canalizarDe(sheet);
  spendResource(c, sheet.resources, can.id, Math.ceil(unidades / F.canalizar.porUso));
  return { character: c, texto: op.nombre };
}
