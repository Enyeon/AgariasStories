/**
 * Permisos de las Alianzas y de los grupos (AgSt 1.67). Mismas reglas que el
 * servidor (agarias.can_use / agarias.can_approve); aquí deciden qué botones
 * se muestran. Quien manda es el servidor.
 *
 *   Roles: lider · admin · miembro. Permisos: ver, depositar, retirar, dinero,
 *   organizar, administrar. El Líder los tiene todos.
 *   Gobierno: 'lider' (decide el Líder, o sus administradores) o 'mesa'
 *   (Mesa redonda: se vota).
 *   Inventario de una Alianza: sus miembros (de cualquier grupo). De un grupo:
 *   los PJ de ese grupo. El DM, todo. Nunca se cruzan.
 */

import DATA from '../../data/alianzas/alianzas.json';

export const PERMISOS = Object.freeze(DATA.permisos.lista);
export const PERMISOS_POR_ROL = Object.freeze(DATA.permisos.porRol);
export const ROLES = Object.freeze({
    lider: { label: 'Líder', icon: '👑' },
    admin: { label: 'Administrador', icon: '🛡️' },
    miembro: { label: 'Miembro', icon: '🙂' },
});
export const PERMISO_LABEL = Object.freeze({
    ver: 'Ver', depositar: 'Depositar', retirar: 'Retirar', dinero: 'Dinero', organizar: 'Organizar', administrar: 'Administrar',
});
export const GOBIERNOS = Object.freeze({
    lider: { label: 'Líder', icon: '👑', texto: 'Decide el Líder (y sus administradores). Sólo el Líder edita el mapa.' },
    mesa: { label: 'Mesa redonda', icon: '⭕', texto: 'Las decisiones importantes se votan: a favor, en contra o abstención. El DM vota por los PNJ. El mapa lo edita quien la mesa elija.' },
});

const activo = (m) => m && !m.leftAt;

/** Miembro de la Alianza que es este PJ (o null). */
export const miembroDe = (alianza, pcId) => (alianza?.members ?? []).find((m) => m.pcId === pcId && activo(m)) ?? null;

/** ¿Tiene el miembro este permiso? */
export function tienePermiso(miembro, perm) {
    if (!activo(miembro)) return false;
    return miembro.role === 'lider' || (miembro.perms ?? PERMISOS_POR_ROL[miembro.role] ?? []).includes(perm);
}

/**
 * ¿Puede el PJ hacer `perm` en este inventario?
 *   ctx: { esDm, alianzas, grupos } (como los devuelve shared_overview)
 */
export function puedeUsar(inv, pcId, perm, { esDm = false, alianzas = [], grupos = [] } = {}) {
    if (esDm) return true;
    if (inv.groupId) {
        const g = grupos.find((x) => x.groupId === inv.groupId);
        return Boolean(g?.pcs?.includes(pcId)) && perm !== 'administrar';
    }
    const a = alianzas.find((x) => x.allianceId === inv.allianceId);
    return tienePermiso(miembroDe(a, pcId), perm);
}

/** ¿Decide sin pedir aprobación? DM; o Líder/administrador en modo Líder. */
export function puedeAprobar(alianza, pcId, { esDm = false } = {}) {
    if (esDm) return true;
    if (alianza?.government !== 'lider') return false;
    return ['lider', 'admin'].includes(miembroDe(alianza, pcId)?.role);
}

/**
 * ¿Puede agregar, quitar o cambiar el rol de los miembros? (AgSt 1.74)
 * DM: siempre. Modo Líder: Líder o quien tenga «administrar». Mesa redonda: sólo el DM
 * (si no, un administrador podría decidir las votaciones quitando miembros o votos).
 */
export function puedeGestionarMiembros(alianza, pcId, { esDm = false } = {}) {
    if (esDm) return true;
    if (alianza?.government === 'mesa') return false;
    return tienePermiso(miembroDe(alianza, pcId), 'administrar');
}

/** ¿Este retiro (valor total en pc) necesita aprobación? (El servidor suma también lo retirado en las últimas 24 h.) */
export function necesitaAprobacion(alianza, valorCp, pcId, opts = {}) {
    const limite = Number(alianza?.approvalCp) || 0;
    return limite > 0 && valorCp > limite && !puedeAprobar(alianza, pcId, opts);
}

/**
 * ¿Puede editar el mapa de los terrenos de la Alianza?
 *   Modo Líder: sólo el Líder. Mesa redonda: el editor que eligió la mesa. El DM, siempre.
 */
export function puedeEditarMapa(alianza, pcId, { esDm = false } = {}) {
    if (esDm) return true;
    const m = miembroDe(alianza, pcId);
    if (!m) return false;
    if (alianza.government === 'mesa') return alianza.editorKey === `pc:${pcId}`;
    return m.role === 'lider';
}

/** Inventarios que este PJ ve (los de sus grupos y sus Alianzas). El DM, todos. */
export function visiblesPara(pcId, { esDm = false, alianzas = [], grupos = [], containers = [] } = {}) {
    if (esDm) return containers;
    return containers.filter((c) => puedeUsar(c, pcId, 'ver', { alianzas, grupos }));
}
