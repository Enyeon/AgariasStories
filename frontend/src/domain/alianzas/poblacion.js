// Población y acontecimientos de una Alianza (AgSt 1.72, Fase 6). Lógica pura:
// el servidor (migración 20261206000000) cobra, paga, limita y aplica; aquí se
// calcula lo que se muestra y se preparan los eventos que tira el DM.

import DATA from '../../data/alianzas/poblacion.json';
import EVENTOS from '../../data/alianzas/eventos.json';
import ALIANZAS from '../../data/alianzas/alianzas.json';
import ESTATE from '../../data/shop/estate.json';
import { nivelDe } from './alianza.js';

export const POBLACION = DATA;
export const OFICIOS = Object.freeze(Object.fromEntries(DATA.oficios.map((o) => [o.id, o])));
export const EXPERIENCIAS = DATA.experiencias;
export const REPUTACIONES = DATA.reputaciones;
export const REPUTACION_LABEL = DATA.reputacionLabel;
export const TABLA_EVENTOS = EVENTOS.tabla;
export const TIPOS = Object.freeze({
    habitante: { icon: '🏡', label: 'Habitantes', uno: 'Habitante' },
    recluta: { icon: '🧑‍🔧', label: 'Reclutas', uno: 'Recluta' },
    contratado: { icon: '🤝', label: 'Contratados', uno: 'Contratado' },
    pnj: { icon: '🧙', label: 'PNJ', uno: 'PNJ' },
});
export const RESULTADOS = Object.freeze({
    exito: { icon: '✅', label: 'Éxito' }, parcial: { icon: '➗', label: 'Parcial' }, fracaso: { icon: '❌', label: 'Fracaso' },
    aceptar: { icon: '👍', label: 'Aceptar' }, rechazar: { icon: '👎', label: 'Rechazar' },
});

/** Lo que el servidor necesita (la migración lleva una copia exacta). */
export function catalogoPoblacionServidor() {
    const { $comment, ...rest } = DATA; // eslint-disable-line no-unused-vars
    return {
        ...rest,
        impuestos: ALIANZAS.impuestos,
        niveles: { reclutas: ALIANZAS.niveles.map((n) => n.reclutas), guardianes: ALIANZAS.niveles.map((n) => n.guardianes) },
    };
}

/** Salario mensual (pc). */
export const salarioDe = (kind, exp) => Math.round((DATA.salarios[exp] ?? DATA.salarios.novato) * (kind === 'contratado' ? DATA.contratadoMult : 1));

/** Lo que puede producir al mes (pc): 0 si su oficio no produce. */
export function rangoProduccion(p) {
    if (!['recluta', 'contratado'].includes(p.kind) || !OFICIOS[p.oficio]?.produce) return { min: 0, max: 0 };
    return { min: Math.floor(p.salaryCp * DATA.produccion.min), max: Math.floor(p.salaryCp * DATA.produccion.max) };
}

/** Cuentas de un mes con la gente de ahora. */
export function balanceMes(info) {
    const activos = info?.people ?? [];
    let prodMin = 0;
    let prodMax = 0;
    let salarios = 0;
    for (const p of activos) {
        const r = rangoProduccion(p);
        prodMin += r.min;
        prodMax += r.max;
        salarios += p.salaryCp ?? 0;
    }
    const impuestos = info?.taxCp ?? 0;
    return { impuestos, prodMin, prodMax, salarios, netoMin: impuestos + prodMin - salarios, netoMax: impuestos + prodMax - salarios };
}

/** Límites del nivel y lo que hay. */
export function cupos(nivel, people = []) {
    const n = nivelDe(nivel);
    return {
        reclutas: { usados: people.filter((p) => p.kind === 'recluta').length, max: n.reclutas },
        guardianes: { usados: people.filter((p) => p.kind === 'pnj' && p.guardian).length, max: n.guardianes },
    };
}

/** Un candidato al azar (nombre, oficio, experiencia). `rng` devuelve [0, 1). */
export function candidato(rng = Math.random) {
    const pick = (list) => list[Math.floor(rng() * list.length) % list.length];
    const exp = rng() < 0.6 ? 'novato' : rng() < 0.8 ? 'oficial' : 'maestro';
    return { name: `${pick(ESTATE.names)} ${pick([...ESTATE.surnames, ...DATA.familias])}`, oficio: pick(DATA.oficios).id, exp };
}

/** Quién recluta o despide: 'directo' (DM, Líder o administradores en modo Líder), 'propuesta' (Mesa redonda) o null. */
export function modoPoblacion(alianza, pcId, { esDm = false } = {}) {
    if (esDm) return 'directo';
    const m = (alianza?.members ?? []).find((x) => x.pcId === pcId);
    if (!m) return null;
    if (alianza.government === 'mesa') return 'propuesta';
    return m.role === 'lider' || m.role === 'admin' ? 'directo' : null;
}

/** ¿Puede resolver este evento? El DM, todos; las decisiones de la Alianza, también el Líder o un administrador. */
export function puedeResolver(alianza, pcId, ev, { esDm = false } = {}) {
    if (ev.status === 'resuelto' || ev.status === 'descartado') return false;
    if (esDm) return true;
    if (ev.decide !== 'alianza' || ev.status !== 'abierto') return false;
    const m = (alianza?.members ?? []).find((x) => x.pcId === pcId);
    return Boolean(m && (m.role === 'lider' || m.role === 'admin'));
}

/** Entrada de la tabla d20 para una tirada. */
export const eventoDe = (d20) => TABLA_EVENTOS.find((e) => d20 >= e.min && d20 <= e.max) ?? TABLA_EVENTOS[0];

/** Efectos concretos (en pc) de una entrada de la tabla para una Alianza de este nivel. */
export function efectosDe(entry, nivel = 1) {
    const out = {};
    for (const [k, e] of Object.entries(entry.efectos ?? {})) {
        const o = {};
        if (e.tesoroPo) o.tesoroCp = Math.round(e.tesoroPo * (e.escala ? Math.max(1, nivel) : 1) * 100);
        if (e.habitantes) o.habitantes = e.habitantes;
        if (e.reputacion) o.reputacion = Math.sign(e.reputacion);
        if (e.nota) o.nota = e.nota;
        out[k] = o;
    }
    return out;
}

/** Un evento listo para crear a partir de una tirada. */
export function eventoTirado(d20, nivel) {
    const e = eventoDe(d20);
    return { d20, kind: e.id, icon: e.icon, title: e.titulo, body: e.texto, test: e.prueba ?? '', decide: 'dm', effects: efectosDe(e, nivel), tipo: e.tipo };
}

/** Texto corto de un efecto: «+300 po · +2 habitantes · reputación ↑». */
export function textoEfecto(e, money) {
    if (!e) return 'Sin efectos.';
    const parts = [];
    if (e.tesoroCp) parts.push(`${e.tesoroCp > 0 ? '+' : '−'}${money(Math.abs(e.tesoroCp))} ${e.tesoroCp > 0 ? 'al' : 'del'} Tesoro`);
    if (e.habitantes) parts.push(`${e.habitantes > 0 ? '+' : '−'}${Math.abs(e.habitantes)} habitante${Math.abs(e.habitantes) === 1 ? '' : 's'}`);
    if (e.reputacion) parts.push(`reputación ${e.reputacion > 0 ? '↑' : '↓'}`);
    if (e.nota) parts.push(e.nota);
    return parts.join(' · ') || 'Sin efectos.';
}
