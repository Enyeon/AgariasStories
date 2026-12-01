/**
 * Mesa redonda (AgSt 1.67): cómo se resuelve una votación. Mismas reglas que
 * public.proposal_close en el servidor.
 *
 *   Votan los miembros activos con voto (PJ y PNJ; por los PNJ vota el DM).
 *   Se cierra cuando votaron todos, cuando vence el plazo (día de juego) o
 *   cuando el DM la cierra.
 *   Quórum: emitió voto al menos la mitad de los votantes (las abstenciones
 *   cuentan para el quórum, no para el resultado).
 *   Se aprueba si hay más «a favor» que «en contra»; el empate rechaza.
 */

export const VOTOS = Object.freeze({
    favor: { label: 'A favor', icon: '👍' },
    contra: { label: 'En contra', icon: '👎' },
    abstencion: { label: 'Abstención', icon: '✋' },
});

/** Recuento de una propuesta. votantes: [memberKey], votos: { memberKey: voto } */
export function recuento(votantes, votos = {}) {
    const validos = votantes.filter((k) => votos[k]);
    const favor = validos.filter((k) => votos[k] === 'favor').length;
    const contra = validos.filter((k) => votos[k] === 'contra').length;
    const emitidos = validos.length;
    return { votantes: votantes.length, emitidos, favor, contra, abstencion: emitidos - favor - contra, faltan: votantes.filter((k) => !votos[k]) };
}

/**
 * ¿Se puede cerrar y con qué resultado?
 * → { cerrada, aprobada, motivo }
 */
export function resolver(votantes, votos, { dia = null, plazo = null, forzar = false } = {}) {
    const r = recuento(votantes, votos);
    const vencio = plazo !== null && dia !== null && dia >= plazo;
    if (!(r.emitidos >= r.votantes || vencio || forzar)) return { cerrada: false, aprobada: false, ...r, motivo: `Faltan ${r.faltan.length} voto${r.faltan.length === 1 ? '' : 's'}.` };
    const quorum = r.emitidos * 2 >= r.votantes;
    const aprobada = quorum && r.favor > r.contra;
    const motivo = !quorum ? 'Sin quórum: votó menos de la mitad.' : aprobada ? 'Aprobada.' : r.favor === r.contra ? 'Empate: se rechaza.' : 'Rechazada.';
    return { cerrada: true, aprobada, ...r, motivo };
}

/** Votantes de una Alianza (memberKey de los miembros activos con voto). */
export const votantesDe = (alianza) => (alianza?.members ?? []).filter((m) => m.votes !== false && !m.leftAt).map((m) => m.memberKey);
