// «Inicio» de una Alianza (AgSt 1.76, Fase 10): el resumen de un vistazo y lo que
// espera algo de quien mira. Lógica pura: recibe lo que ya cargó el panel.

import { nivelDe } from './alianza.js';
import { puedeAprobar, puedeEditarMapa } from './permisos.js';
import { puedeResolver } from './poblacion.js';
import { accesos, estadoDe, EDIFICIOS } from './mapa.js';

/**
 * Cifras para las tarjetas del Inicio.
 * `people`: lo de alliance_people para esta Alianza (o null). `sites`: sus terrenos con mapa.
 */
export function cifras(a, { people = null, sites = [], day = 0 } = {}) {
    const obras = sites.flatMap((s) => (s.layout?.buildings ?? []).filter((b) => b.state === 'obra').map((b) => ({ ...b, plotId: s.plotId })));
    const proxima = obras.map((b) => estadoDe(b, day).left).sort((x, y) => x - y)[0] ?? null;
    return {
        tesoroCp: a.treasuryCp ?? 0,
        deudaCp: people?.debtCp ?? 0,
        terrenos: { n: (a.lands ?? []).length, max: nivelDe(a.level).terrenos },
        obras: { n: obras.length, proxima },
        poblacion: people ? { n: people.occupants, max: people.capacity } : null,
        propuestas: (a.proposals ?? []).filter((p) => p.status === 'abierta').length,
        enJuego: (people?.events ?? []).filter((e) => e.status === 'abierto').length,
    };
}

/**
 * Lo que espera algo de quien mira, por orden de urgencia.
 * → [{ tipo, icon, texto, seccion, id? }]
 *   tipo: 'votar' | 'aprobar' | 'decidir' | 'resolver' | 'deuda' | 'camino' | 'vivienda'
 */
export function pendientes(a, { pcId = null, myPcs = [], esDm = false, people = null, sites = [] } = {}) {
    const out = [];
    const abiertas = (a.proposals ?? []).filter((p) => p.status === 'abierta');
    const mios = (a.members ?? []).filter((m) => m.pcId && myPcs.includes(m.pcId) && m.votes !== false);
    const pnj = (a.members ?? []).filter((m) => m.npcName && m.votes !== false);
    for (const p of abiertas) {
        if (a.government === 'mesa') {
            const faltan = (esDm ? pnj : mios).filter((m) => !p.votes?.[m.memberKey]);
            if (faltan.length) out.push({ tipo: 'votar', icon: '🗳️', texto: esDm ? `Votar por ${faltan.length} PNJ: ${p.title}` : `Votar: ${p.title}`, seccion: 'props', id: p.proposalId });
        } else if (esDm || (puedeAprobar(a, pcId) && p.authorKey !== `pc:${pcId}`)) {
            out.push({ tipo: 'aprobar', icon: '✅', texto: `Aprobar o rechazar: ${p.title}`, seccion: 'props', id: p.proposalId });
        }
    }
    for (const e of people?.events ?? []) {
        if (e.status === 'resuelto' || e.status === 'descartado') continue;
        if (e.decide === 'alianza' && puedeResolver(a, pcId, e, { esDm })) out.push({ tipo: 'decidir', icon: e.icon ?? '🏡', texto: `Decidir: ${e.title}`, seccion: 'ev', id: e.eventId });
        else if (esDm && e.decide === 'dm') out.push({ tipo: 'resolver', icon: e.icon ?? '📣', texto: `${e.status === 'oculto' ? 'En tu bandeja' : 'Resolver'}: ${e.title}`, seccion: 'ev', id: e.eventId });
    }
    if (people?.debtCp > 0) out.push({ tipo: 'deuda', icon: '💸', texto: 'La Alianza tiene deudas: se pagan primero con lo que entra cada mes.', seccion: 'pop' });
    if (puedeEditarMapa(a, pcId, { esDm })) {
        for (const s of sites) {
            const acc = accesos(s.layout ?? {});
            const sin = (s.layout?.buildings ?? []).filter((b) => b.state !== 'ruina' && acc.get(b.uid) === false);
            if (sin.length) out.push({ tipo: 'camino', icon: '🛣️', texto: `${sin.length} ${sin.length === 1 ? 'construcción' : 'construcciones'} sin camino en «${s.plot?.name ?? s.plotId}»`, seccion: 'lands', id: s.plotId });
        }
    }
    if (people && people.capacity === 0 && (a.lands ?? []).length) {
        out.push({ tipo: 'vivienda', icon: '🛏️', texto: 'Sin viviendas: construye una Casa, una Vivienda o la Sede para que llegue gente.', seccion: 'lands' });
    }
    return out;
}

/** Obras en curso, la que termina antes primero. → [{ label, icon, left, plotName }] */
export function obrasEnCurso(sites = [], day = 0) {
    return sites.flatMap((s) => (s.layout?.buildings ?? [])
        .filter((b) => b.state === 'obra')
        .map((b) => ({ label: EDIFICIOS[b.id]?.label ?? b.id, icon: EDIFICIOS[b.id]?.icon ?? '🏗️', left: estadoDe(b, day).left, plotName: s.plot?.name ?? s.plotId, repair: Boolean(b.repair) })))
        .sort((x, y) => x.left - y.left);
}

/**
 * Qué mostrar primero en la vista enfocada: de mis Alianzas, la que más espera de mí
 * (`peso(a)`: cuántos pendientes); si no tengo, la primera; si no hay, el grupo.
 */
export function enfoqueInicial({ alliances = [], groups = [], myPcs = [], esDm = false, peso = () => 0 }) {
    const mine = alliances.filter((a) => (a.members ?? []).some((m) => myPcs.includes(m.pcId)));
    const best = [...(esDm ? alliances : mine)].sort((x, y) => peso(y) - peso(x))[0];
    if (best && (!esDm || peso(best) > 0)) return `a:${best.allianceId}`;
    if (alliances[0]) return `a:${alliances[0].allianceId}`;
    if (groups[0]) return `g:${groups[0].groupId}`;
    return null;
}
