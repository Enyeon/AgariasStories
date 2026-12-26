// Misiones principales por piso (AgSt 2.77). Mientras las misiones
// principales del piso actual no estén cumplidas, no se puede subir al
// siguiente (el DM puede forzarlo).
//
// Dónde vive cada cosa en el mundo de la Tienda:
//   world.progress.misiones = { [piso]: [Mision] }   lo define el DM (sólo él cambia `progress`)
//   world.entregas = { [misionId]: { [pasoId]: { [clave]: n } } }   lo que el grupo dejó en una puerta
//
//   Mision = { id, titulo, descripcion, pasos: [Paso] }
//   Paso   = { id, tipo, texto, npc?, criatura?, cantidad?, materiales?, hecho? }
//     tipo 'derrotar'   derrotar a una criatura del Bestiario (para un PNJ, si se dice); lo marca el DM
//     tipo 'jefe'       derrotar al jefe del piso; lo marca el DM
//     tipo 'materiales' una puerta (o un altar…) que pide materiales: el grupo los entrega
//                       desde su inventario y se gastan; se cumple solo al estar completo
//     tipo 'otro'       cualquier otra cosa; lo marca el DM
//   Material = { clave, nombre, n, ref? }   `ref` de un material de Oficio («oficio-mineria-hierro-comun»);
//                                           sin ref, cuenta cualquier objeto con ese nombre (el botín).
//
// Los pasos van en orden: uno no cuenta (ni se puede entregar) hasta que se
// cumplan los anteriores.

import { cloneWorld } from './state.js';

export const TIPOS_PASO = Object.freeze({
    derrotar: { icon: '⚔️', label: 'Derrotar a una criatura' },
    jefe: { icon: '👑', label: 'Derrotar al jefe del piso' },
    materiales: { icon: '🚪', label: 'Entregar materiales (puerta, altar…)' },
    otro: { icon: '📜', label: 'Otra cosa (la marca el DM)' },
});
const MAX_MISIONES = 12;
const MAX_PASOS = 12;
const MAX_MATERIALES = 12;

const str = (v, max) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\s+/g, ' ').trim().slice(0, max) : '');
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const idOk = (v) => (typeof v === 'string' && /^[a-z0-9-]{3,40}$/.test(v) ? v : null);
const nuevoId = (pref) => `${pref}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
/** Clave de un material: su ref, o su nombre en minúsculas. */
export const claveMaterial = (m) => (m.ref ? `ref:${m.ref}` : `n:${str(m.nombre, 80).toLowerCase()}`);

function normalizarMaterial(m) {
    if (!isObj(m)) return null;
    const nombre = str(m.nombre, 80);
    const ref = typeof m.ref === 'string' && /^oficio-[a-z]+-[a-z0-9-]+$/.test(m.ref) ? m.ref : null;
    if (!nombre) return null;
    const out = { nombre, n: Math.max(1, Math.min(999, Math.trunc(Number(m.n)) || 1)), ...(ref ? { ref } : {}) };
    return { ...out, clave: claveMaterial(out), ...(str(m.origen, 120) ? { origen: str(m.origen, 120) } : {}) };
}

function normalizarPaso(p) {
    if (!isObj(p)) return null;
    const tipo = Object.hasOwn(TIPOS_PASO, p.tipo) ? p.tipo : 'otro';
    const texto = str(p.texto, 200);
    const out = { id: idOk(p.id) ?? nuevoId('p'), tipo, texto, hecho: p.hecho === true };
    if (str(p.npc, 60)) out.npc = str(p.npc, 60);
    if (tipo === 'derrotar' || tipo === 'jefe') {
        if (str(p.criatura, 60)) out.criatura = str(p.criatura, 60);
        out.cantidad = Math.max(1, Math.min(99, Math.trunc(Number(p.cantidad)) || 1));
    }
    if (tipo === 'materiales') {
        const vistos = new Set();
        out.materiales = (Array.isArray(p.materiales) ? p.materiales : []).map(normalizarMaterial).filter((m) => m && !vistos.has(m.clave) && vistos.add(m.clave)).slice(0, MAX_MATERIALES);
        delete out.hecho; // se cumple sólo cuando está completo
    }
    if (!texto && !out.criatura && !(out.materiales?.length)) return null;
    return out;
}

/** Una misión limpia (los errores van a `errors`). */
export function normalizarMision(m, errors = []) {
    if (!isObj(m)) { errors.push('Misión no válida.'); return null; }
    const titulo = str(m.titulo, 100);
    if (!titulo) errors.push('Ponle un título a la misión.');
    const pasos = (Array.isArray(m.pasos) ? m.pasos : []).map(normalizarPaso).filter(Boolean).slice(0, MAX_PASOS);
    if (!pasos.length) errors.push('La misión necesita al menos un paso.');
    for (const p of pasos) if (p.tipo === 'materiales' && !p.materiales.length) errors.push(`El paso «${p.texto || 'Entregar materiales'}» no pide ningún material.`);
    return { id: idOk(m.id) ?? nuevoId('m'), titulo, descripcion: str(m.descripcion, 600), pasos };
}

/** Misiones principales de un piso (limpias). */
export function misionesDePiso(world, piso) {
    const lista = world?.progress?.misiones?.[piso];
    return (Array.isArray(lista) ? lista : []).map((m) => normalizarMision(m)).filter((m) => m?.titulo);
}

/** Lo entregado en un paso. → { [clave]: n } */
export const entregado = (world, misionId, pasoId) => ({ ...(world?.entregas?.[misionId]?.[pasoId] ?? {}) });

/** ¿Está cumplido este paso (sin mirar el orden)? */
export function pasoCumplido(world, mision, paso) {
    if (paso.tipo !== 'materiales') return paso.hecho === true;
    const e = entregado(world, mision.id, paso.id);
    return paso.materiales.every((m) => (e[m.clave] ?? 0) >= m.n);
}

/**
 * Estado de una misión: cada paso con 'hecho' | 'actual' | 'bloqueado'.
 * → { mision, pasos: [{ paso, estado, entregado }], cumplida, actual }
 */
export function estadoMision(world, mision) {
    let abierta = true;
    const pasos = mision.pasos.map((paso) => {
        const hecho = pasoCumplido(world, mision, paso);
        const estado = hecho && abierta ? 'hecho' : abierta ? 'actual' : 'bloqueado';
        if (!hecho) abierta = false;
        return { paso, estado, entregado: paso.tipo === 'materiales' ? entregado(world, mision.id, paso.id) : null };
    });
    const actual = pasos.find((p) => p.estado === 'actual') ?? null;
    return { mision, pasos, cumplida: !actual, actual };
}

/** ¿Están cumplidas todas las misiones principales del piso? → { ok, faltan: [titulos] } */
export function pisoSuperado(world, piso) {
    const faltan = misionesDePiso(world, piso).map((m) => estadoMision(world, m)).filter((e) => !e.cumplida).map((e) => e.mision.titulo);
    return { ok: !faltan.length, faltan };
}

// ───────────────────────────── DM ─────────────────────────────

function mutarMisiones(world, piso, fn) {
    const w = cloneWorld(world);
    w.progress = { ...(w.progress ?? {}) };
    const todas = { ...(w.progress.misiones ?? {}) };
    const lista = misionesDePiso(world, piso);
    const res = fn(lista);
    if (res?.error) return res;
    if (res.lista.length) todas[piso] = res.lista;
    else delete todas[piso];
    w.progress.misiones = todas;
    return { world: w, result: res.result ?? {} };
}

/** DM: crea o reemplaza una misión de un piso. */
export function guardarMision(world, { piso, mision }) {
    const p = Math.max(1, Math.min(999, Math.trunc(Number(piso)) || 1));
    const errors = [];
    const m = normalizarMision(mision, errors);
    if (errors.length) return { error: errors[0] };
    return mutarMisiones(world, p, (lista) => {
        const i = lista.findIndex((x) => x.id === m.id);
        if (i < 0 && lista.length >= MAX_MISIONES) return { error: `Como mucho ${MAX_MISIONES} misiones principales por piso.` };
        const next = [...lista];
        if (i >= 0) next[i] = m; else next.push(m);
        return { lista: next, result: { mision: m } };
    });
}

/** DM: borra una misión (y lo entregado en ella). */
export function borrarMision(world, { piso, misionId }) {
    const res = mutarMisiones(world, piso, (lista) => ({ lista: lista.filter((m) => m.id !== misionId) }));
    if (res.error) return res;
    if (res.world.entregas?.[misionId]) {
        res.world.entregas = { ...res.world.entregas };
        delete res.world.entregas[misionId];
    }
    return res;
}

/** DM: marca (o desmarca) un paso que no es de materiales. */
export function marcarPaso(world, { piso, misionId, pasoId, hecho = true }) {
    return mutarMisiones(world, piso, (lista) => {
        const m = lista.find((x) => x.id === misionId);
        const p = m?.pasos.find((x) => x.id === pasoId);
        if (!p) return { error: 'Ese paso ya no existe.' };
        if (p.tipo === 'materiales') return { error: 'Ese paso se cumple entregando los materiales.' };
        p.hecho = Boolean(hecho);
        return { lista, result: { paso: p } };
    });
}

// ───────────────────────────── jugadores ─────────────────────────────

/** Unidades de un material que hay en el inventario: [{ index, n }]. */
export function enInventario(character, material) {
    const out = [];
    (character?.equipment?.items ?? []).forEach((it, index) => {
        const n = Math.trunc(Number(it.quantity) || 0);
        if (n < 1) return;
        const coincide = material.ref ? it.ref === material.ref : str(it.name, 80).toLowerCase() === material.nombre.toLowerCase();
        if (coincide) out.push({ index, n });
    });
    return out;
}

/**
 * Un PJ deja en la puerta lo que tenga de lo que pide (sin pasarse). Se gasta
 * de su inventario. → { world, character, result: { lineas, completo } } o { error }
 */
export function entregarMateriales(world, { piso, misionId, pasoId, character, quien = 'Alguien' }) {
    const m = misionesDePiso(world, piso).find((x) => x.id === misionId);
    if (!m) return { error: 'Esa misión ya no existe.' };
    const est = estadoMision(world, m);
    const fila = est.pasos.find((x) => x.paso.id === pasoId);
    if (!fila || fila.paso.tipo !== 'materiales') return { error: 'Ese paso no pide materiales.' };
    if (fila.estado === 'bloqueado') return { error: 'Antes hay que cumplir los pasos anteriores.' };
    if (fila.estado === 'hecho') return { error: 'Ya está todo entregado.' };
    const c = structuredClone(character);
    const ya = entregado(world, m.id, pasoId);
    const lineas = [];
    for (const mat of fila.paso.materiales) {
        let falta = Math.max(0, mat.n - (ya[mat.clave] ?? 0));
        if (!falta) continue;
        let dado = 0;
        for (const { index } of enInventario(c, mat)) {
            if (!falta) break;
            const it = c.equipment.items[index];
            const q = Math.min(falta, Math.trunc(Number(it.quantity) || 0));
            it.quantity -= q;
            falta -= q;
            dado += q;
        }
        if (dado) { ya[mat.clave] = (ya[mat.clave] ?? 0) + dado; lineas.push({ nombre: mat.nombre, n: dado }); }
    }
    if (!lineas.length) return { error: 'No llevas nada de lo que pide.' };
    c.equipment.items = c.equipment.items.filter((it) => Math.trunc(Number(it.quantity) || 0) > 0);
    const w = cloneWorld(world);
    w.entregas = { ...(w.entregas ?? {}), [m.id]: { ...(w.entregas?.[m.id] ?? {}), [pasoId]: ya } };
    w.entregasLog = [{ dia: w.day ?? 0, misionId: m.id, pasoId, quien: str(quien, 60), lineas }, ...(w.entregasLog ?? [])].slice(0, 50);
    const completo = fila.paso.materiales.every((x) => (ya[x.clave] ?? 0) >= x.n);
    return {
        world: w, character: c,
        result: { lineas, completo, text: `🚪 Entregas ${lineas.map((l) => `${l.n} × ${l.nombre}`).join(', ')}${completo ? '. ¡La puerta está completa!' : '.'}` },
        events: [{ kind: 'objeto', text: `Entrega en «${m.titulo}»: ${lineas.map((l) => `${l.n} × ${l.nombre}`).join(', ')}.`.slice(0, 300), visibility: 'publico', data: { misionId: m.id } }],
    };
}
