/**
 * Forja · 🛠️ Modificar (AgSt 2.23): trabajar un arma que ya tienes.
 *   · Subir su calidad un escalón (defectuoso → común → bueno → excelente → obra maestra).
 *   · Cambiarle el material (la hoja de hierro por una de acero, mithril…).
 *   · Agregarle mejoras (afilado, contrapeso, mira…), con un límite según la calidad.
 *   · Repararla (quita las muescas y arregla lo defectuoso).
 *
 * El arma guarda lo que tenía la primera vez que se modificó (`item.mod.base`)
 * y todo se recalcula desde ahí, así el daño o el ataque nunca se suman dos veces:
 *   item.mod = { base: { damage, attackBonus, props, weight, valueCp, calidad }, calidad?, material?, mejoras: [] }
 * Si se modifica sólo una de varias apiladas, se separa (la modificada queda sola).
 * Números en data/oficios/forja.json → modificar (PROPUESTA).
 */
import F from '../../../data/oficios/forja.json';
import { materialDe, materialesPara } from './datos.js';
import { rasgosDe } from './diseno.js';
import { analizarObjeto } from './desguace.js';
import { esArma } from '../../inventory.js';
import { armaDelCatalogo } from '../../armas.js';
import { refMaterial } from '../core/recompensas.js';
import { sacar, keyOf } from '../core/bolsas.js';
import { dados, pruebaPj } from '../core/dados.js';
import { payCoins, formatCp } from '../../money.js';

export const MODIFICAR = F.modificar;
const CALIDADES = F.calidades;
const ORDEN = CALIDADES.map((q) => q.id);
const calidadDe = (id) => CALIDADES.find((q) => q.id === id) ?? CALIDADES[1];
const ORDEN_GASTO = ['comun', 'pobre', 'fina', 'excepcional'];
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const txt = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

/** Para guardar (validación de la ficha). */
export function normalizarMod(raw) {
  if (!isObj(raw) || !isObj(raw.base)) return null;
  const b = raw.base;
  const num = (v, max) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.min(max, Math.round(Number(v) * 100) / 100) : 0);
  return {
    base: {
      damage: txt(b.damage, 120), attackBonus: txt(b.attackBonus, 40), props: txt(b.props, 200), notes: txt(b.notes, 2000),
      weight: num(b.weight, 9999), valueCp: Math.round(num(b.valueCp, 1e9)), calidad: ORDEN.includes(b.calidad) ? b.calidad : 'comun',
      ...(typeof b.material === 'string' && materialDe(b.material) ? { material: b.material } : {}),
    },
    ...(ORDEN.includes(raw.calidad) ? { calidad: raw.calidad } : {}),
    ...(typeof raw.material === 'string' && materialDe(raw.material) ? { material: raw.material } : {}),
    mejoras: [...new Set((Array.isArray(raw.mejoras) ? raw.mejoras : []).filter((id) => MODIFICAR.mejoras.some((m) => m.id === id)))],
  };
}

/** Calidad actual de un arma. */
export const calidadArma = (it) => it?.mod?.calidad ?? it?.forja?.calidad ?? 'comun';
const aDistancia = (it) => /munici[oó]n|alcance|distancia|arco|ballesta|honda|pistola|rifle|mosquete|fusil|escopeta|rev[oó]lver/i.test(`${it?.arma?.props ?? ''} ${it?.name ?? ''} ${it?.tipo ?? ''}`);

/** Material principal del arma (el de su primera parte de metal, o el de siempre). */
function materialPrincipal(character, it) {
  if (it?.mod?.material) return materialDe(it.mod.material);
  const a = analizarObjeto(character, it);
  const metal = a?.partes.find((p) => p.material?.tipo === 'metal') ?? a?.partes[0];
  return metal?.material ?? materialDe(MODIFICAR.porDefecto.metal);
}
const materialPara = (character, it, tipo) => (tipo === 'metal' ? materialPrincipal(character, it) : materialDe(MODIFICAR.porDefecto[tipo]));

/** Cuánto hay de un material en bolsas e inventario (cualquier calidad). */
export function hayDe(character, material) {
  if (!material) return 0;
  const contenido = character?.oficios?.bolsas?.[material.oficio]?.contenido ?? {};
  let n = 0;
  for (const cal of ORDEN_GASTO) {
    n += Number(contenido[keyOf(material.recurso, cal)]) || 0;
    const ref = refMaterial(material.oficio, material.recurso, cal);
    for (const it of character?.equipment?.items ?? []) if (it.ref === ref) n += Number(it.quantity) || 0;
  }
  return n;
}

/** Gasta `n` de un material (muta `c`): primero lo común. → true si alcanzó */
function gastar(c, material, n) {
  if (!n) return true;
  if (hayDe(c, material) < n) return false;
  let falta = n;
  for (const cal of ORDEN_GASTO) {
    const b = c.oficios?.bolsas?.[material.oficio];
    if (b?.contenido && falta) {
      const s = sacar(b.contenido, material.recurso, cal, falta);
      b.contenido = s.contenido;
      falta -= s.sacado;
    }
    const ref = refMaterial(material.oficio, material.recurso, cal);
    for (let i = c.equipment.items.length - 1; i >= 0 && falta > 0; i -= 1) {
      const it = c.equipment.items[i];
      if (it.ref !== ref) continue;
      const q = Number(it.quantity) || 0;
      const quita = Math.min(q, falta);
      falta -= quita;
      if (q - quita > 0) it.quantity = q - quita;
      else c.equipment.items.splice(i, 1);
    }
  }
  return falta === 0;
}

/** Armas del inventario que se pueden modificar → [{ index, item, calidad, material, mejoras, limite, danada }] */
export function modificables(character) {
  return (character?.equipment?.items ?? []).map((item, index) => {
    if (!esArma(item) || (Number(item.quantity) || 0) <= 0 || item.equipped || item.attuned) return null;
    const calidad = calidadArma(item);
    return {
      index, item, calidad: calidadDe(calidad), material: materialPrincipal(character, item),
      mejoras: item.mod?.mejoras ?? [], limite: MODIFICAR.limiteMejoras[calidad] ?? 0,
      danada: (Number(item.wear) || 0) > 0 || calidad === 'defectuoso',
    };
  }).filter(Boolean);
}

/**
 * Lo que se le puede hacer a un arma → [{ id, tipo, nombre, texto, cd, horas, material, n, cp, ok, motivo }]
 * tipo: 'subir' | 'material' | 'mejora' | 'reparar'
 */
export function opcionesModificar(character, index) {
  const it = character?.equipment?.items?.[index];
  const m = modificables(character).find((x) => x.index === index);
  if (!it || !m) return [];
  const out = [];
  const con = (o) => {
    const mat = o.material;
    const tiene = mat ? hayDe(character, mat) : 0;
    const motivo = o.motivo || (mat && tiene < o.n ? `Te faltan ${o.n - tiene} de ${mat.nombre.toLowerCase()} (bolsas o inventario).` : '');
    out.push({ ...o, ok: !motivo, motivo });
  };
  // Reparar.
  if (m.danada) {
    const R = MODIFICAR.reparar;
    con({ id: 'reparar', tipo: 'reparar', nombre: '🔧 Reparar', texto: `${it.wear ? `Quita ${it.wear} muesca${it.wear === 1 ? '' : 's'}` : 'Arregla lo que estaba mal'}${m.calidad.id === 'defectuoso' ? ' y deja de ser defectuosa (pasa a Común)' : ''}.`, cd: R.cd, horas: R.horas, material: m.material, n: R.metal, cp: 0 });
  }
  // Subir la calidad.
  const i = ORDEN.indexOf(m.calidad.id);
  if (i >= 0 && i < ORDEN.length - 1 && m.calidad.id !== 'defectuoso') {
    const S = MODIFICAR.subir;
    const destino = calidadDe(ORDEN[i + 1]);
    con({ id: 'subir', tipo: 'subir', nombre: `⬆️ Subir a ${destino.nombre}`, texto: `${destino.texto} Vale ×${destino.mult} la tabla.`, cd: S.cdBase + S.cdPorPaso * (i + 1), horas: S.horasPorPaso * (i + 1), material: m.material, n: S.metalPorPaso * (i + 1), cp: 0, destino: destino.id });
  } else if (m.calidad.id === 'defectuoso') {
    out.push({ id: 'subir', tipo: 'subir', nombre: '⬆️ Subir la calidad', texto: 'Primero repárala.', ok: false, motivo: 'Una pieza defectuosa primero se repara.' });
  }
  // Cambiar el material (metales).
  const M = MODIFICAR.material;
  for (const mat of materialesPara('metal').filter((x) => x.id !== m.material?.id)) {
    con({ id: `material:${mat.id}`, tipo: 'material', nombre: `🔁 Rehacerla en ${mat.nombre.toLowerCase()}`, texto: `${mat.texto ?? ''} Peso ×${mat.peso}.`, cd: M.cd + M.cdPorPc * (mat.pc ?? 0), horas: M.horas, material: mat, n: M.unidades, cp: 0, nuevo: mat.id });
  }
  // Mejoras.
  for (const mj of MODIFICAR.mejoras) {
    if (m.mejoras.includes(mj.id)) continue;
    if (mj.solo === 'distancia' && !aDistancia(it)) continue;
    if (mj.solo === 'cc' && aDistancia(it)) continue;
    const lleno = m.mejoras.length >= m.limite;
    con({
      id: `mejora:${mj.id}`, tipo: 'mejora', nombre: `✨ ${mj.nombre}`, texto: `${mj.texto}${mj.cp ? ` Piezas: ${formatCp(mj.cp)}.` : ''}`, cd: mj.cd, horas: mj.horas,
      material: mj.n ? materialPara(character, it, mj.material) : null, n: mj.n, cp: mj.cp ?? 0, mejora: mj.id,
      motivo: lleno ? `Una pieza ${m.calidad.nombre.toLowerCase()} admite ${m.limite} mejora${m.limite === 1 ? '' : 's'}: sube su calidad para agregar más.` : '',
    });
  }
  return out;
}

/** Vuelve a escribir el arma desde su base y sus modificaciones (muta `it`). */
function recalcular(it) {
  const b = it.mod.base;
  const q = calidadDe(calidadArma(it));
  const q0 = calidadDe(b.calidad);
  const mejoras = it.mod.mejoras.map((id) => MODIFICAR.mejoras.find((x) => x.id === id)).filter(Boolean);
  const mat = it.mod.material ? materialDe(it.mod.material) : null;
  const mat0 = b.material ? materialDe(b.material) : null;
  const rasgos = mat ? rasgosDe('arma', [{ material: mat }]) : [];
  const dano = [b.damage, ...(q.id === 'obra-maestra' && q0.id !== 'obra-maestra' ? ['+1'] : []), ...mejoras.filter((x) => x.dano).map((x) => x.dano), ...rasgos.filter((r) => r.dano).map((r) => r.dano)].filter(Boolean).join(' ');
  // 2.24: subirla a Obra Maestra modificándola da +1 (ataque y daño); +2 y +3 sólo salen al forjarla.
  const ataque = mejoras.reduce((s, x) => s + (x.ataque ?? 0), 0) + rasgos.reduce((s, r) => s + (r.ataque ?? 0), 0) + (q.id === 'obra-maestra' && q0.id !== 'obra-maestra' ? 1 : 0);
  const atk = [b.attackBonus, ataque ? `${ataque > 0 ? '+' : '−'}${Math.abs(ataque)} (modificada)` : ''].filter(Boolean).join(' ');
  it.arma = { ...(it.arma ?? {}), damage: dano, attackBonus: atk, ...(b.props ? { props: b.props } : {}) };
  if (b.weight) it.weight = Math.round(b.weight * (mat ? mat.peso / (mat0?.peso || 1) : 1) * 100) / 100;
  if (b.valueCp) it.valueCp = Math.round(b.valueCp * (q.mult / (q0.mult || 1)) * (1 + mejoras.reduce((s, x) => s + (x.valor ?? 0), 0)));
  if (it.forja) it.forja = { ...it.forja, calidad: q.id };
  const partes = [
    `Calidad ${q.nombre.toLowerCase()}`,
    mat ? `rehecha en ${mat.nombre.toLowerCase()}` : '',
    mejoras.length ? `mejoras: ${mejoras.map((x) => `${x.nombre.toLowerCase()} (${x.texto.replace(/\.$/, '')})`).join(', ')}` : '',
    ...rasgos.map((r) => `${r.tipo === 'defecto' ? '⚠️' : '✦'} ${r.nombre}: ${r.texto}`),
  ].filter(Boolean);
  it.notes = [b.notes, `🛠️ Modificada · ${partes.join(' · ')}.`].filter(Boolean).join(' · ').slice(0, 2000);
}

/** La base del arma, tal como estaba antes de modificarla por primera vez. */
function baseDe(character, it) {
  const cat = it.ref ? armaDelCatalogo(it.ref) : null;
  return {
    damage: it.arma?.damage || cat?.dano || (/Daño:\s*([^·]+)/.exec(it.notes ?? '')?.[1] ?? '').trim(),
    attackBonus: it.arma?.attackBonus ?? '',
    props: it.arma?.props || cat?.props || (/Propiedades:\s*([^·]+)/.exec(it.notes ?? '')?.[1] ?? '').trim(),
    notes: String(it.notes ?? ''),
    weight: Number(it.weight) || Number(cat?.peso) || 0,
    valueCp: Number(it.valueCp) || 0,
    calidad: calidadArma(it),
    material: materialPrincipal(character, it)?.id,
  };
}

/**
 * Hace una modificación sobre el arma `index`. Atómico (trabaja sobre una copia).
 * → { character, tirada, texto, horas, exito, inspUsada } o { error }
 */
export function modificar(character, { index, opcion, bono = 0, seed = '', pj = null }) {
  const it0 = character?.equipment?.items?.[index];
  const o = opcionesModificar(character, index).find((x) => x.id === opcion);
  if (!it0 || !o) return { error: 'Esa modificación ya no está disponible.' };
  if (!o.ok) return { error: o.motivo };
  const c = structuredClone(character);
  if (o.cp) {
    const pago = payCoins(c.equipment.coins, o.cp);
    if (!pago) return { error: `Las piezas cuestan ${formatCp(o.cp)}.` };
    c.equipment.coins = pago;
  }
  // Si hay varias apiladas, se trabaja una (queda sola en el inventario).
  let idx = index;
  if ((Number(c.equipment.items[index].quantity) || 1) > 1) {
    c.equipment.items[index].quantity -= 1;
    c.equipment.items.splice(index + 1, 0, { ...structuredClone(c.equipment.items[index]), quantity: 1 });
    idx = index + 1;
  }
  const it = c.equipment.items[idx];
  if (o.material && !gastar(c, o.material, o.n)) return { error: o.motivo || 'Te falta material.' };
  const marca = {};
  const r = dados(seed || `modificar:${index}:${opcion}`, 'forja-modificar', it.name);
  const t = pruebaPj(r, pj ?? { inspiracion: false }, marca, bono, o.cd);
  const mal = t.natural === 1 || (!t.exito && t.margen <= -5);
  let texto;
  if (t.exito) {
    it.mod ??= { base: baseDe(c, it), mejoras: [] };
    if (o.tipo === 'reparar') {
      delete it.wear;
      if (calidadArma(it) === 'defectuoso') it.mod.calidad = 'comun';
      texto = `🔧 ${it.name} queda como nueva.`;
    } else if (o.tipo === 'subir') {
      it.mod.calidad = o.destino;
      texto = `⬆️ ${it.name} ahora es ${calidadDe(o.destino).nombre.toLowerCase()}.`;
    } else if (o.tipo === 'material') {
      it.mod.material = o.nuevo;
      texto = `🔁 Rehaces ${it.name} en ${materialDe(o.nuevo).nombre.toLowerCase()}.`;
    } else {
      it.mod.mejoras = [...it.mod.mejoras, o.mejora];
      texto = `✨ ${it.name}: ${MODIFICAR.mejoras.find((x) => x.id === o.mejora).nombre.toLowerCase()}.`;
    }
    recalcular(it);
  } else {
    texto = `❌ No sale: pierdes ${o.n ? `${o.n} de ${o.material.nombre.toLowerCase()}` : 'el trabajo'}${o.cp ? ' y las piezas' : ''}.`;
    if (mal && o.tipo !== 'reparar') {
      it.wear = Math.min(5, (Number(it.wear) || 0) + 1);
      texto += ` Además, ${it.name} se mella (1 muesca): tendrás que repararla.`;
    }
  }
  return { character: c, tirada: t, texto, horas: o.horas, exito: t.exito, inspUsada: Boolean(marca.inspUsada), opcion: o };
}
