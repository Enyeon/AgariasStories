// Trabajo automático de los empleados con oficio (AgSt 2.76): cuando pasa un
// día del mundo, cada Constructor y cada Granjero contratado hace su jornada
// solo, con las mismas reglas que un jugador.
//
// Jornada: 8 h (por defecto) o 12 h, a elegir por empleado. Con 12 h rinde
// más, pero al terminar puede quedar cansado (chance `cansancio`) y al día
// siguiente sólo trabaja 4 h. Un empleado enfermo no trabaja.
//
// Constructor asignado a un terreno con una obra (o una mejora) en marcha:
// cada bloque de 4 h es una jornada de obra (domain/oficios/construccion/
// obras.js): acierta según su habilidad y la dificultad de la obra, y si
// acierta la obra termina 1 día antes (2 si acierta de sobra). Los límites
// son los de los jugadores: entre todos, como mucho la mitad de los días que
// duraba; cada uno, 2 días por día del mundo; y la obra termina, como pronto,
// al amanecer siguiente. Cada 3 aciertos sube la calidad.
//
// Granjero: su jornada multiplica lo que da la granja (estate.js lo usa).

import { aplicarTrabajo, cdObra } from '../oficios/construccion/obras.js';
import { CONS } from '../oficios/construccion/datos.js';

export const JORNADAS = Object.freeze({ 8: '8 h', 12: '12 h (rinde más; puede cansarse)' });
export const ROLES_CON_JORNADA = Object.freeze(['constructor', 'granjero']);
const H = CONS.obras.horas; // 4 h por jornada de obra
const CANSANCIO = 0.35;

/** Horas que trabaja hoy (0 si está enfermo). */
export function horasHoy(e, dia) {
    if (e.sickUntil > 0 && e.sickUntil >= dia) return 0;
    if (e.cansadoHasta > 0 && e.cansadoHasta >= dia) return H;
    return e.jornada === 12 ? 12 : 8;
}

/** Bono de un empleado a la tirada (habilidad 0–1 → +0…+8). */
const bonoDe = (e) => Math.round((Number(e.skill) || 0) * 8);

/**
 * Un día de trabajo de los constructores de una propiedad. Cambia `prop.works`
 * y los empleados (cansancio, registro). → [{ staffId, quitados, subio, jornadas }]
 */
export function trabajarObrasDelDia(prop, empleados, { dia, rng }) {
    const out = [];
    if (!prop?.works || prop.works.ends <= dia + 1) return out;
    for (const e of empleados) {
        const horas = horasHoy(e, dia);
        if (!horas) continue;
        const jornadas = Math.floor(horas / H);
        let quitados = 0;
        let subio = false;
        for (let j = 0; j < jornadas && prop.works; j += 1) {
            const tirada = rng.int(1, 20) + bonoDe(e);
            const cd = cdObra(prop.works);
            const exito = tirada >= cd;
            const quitar = exito ? (tirada >= cd + CONS.obras.margenDoble ? 2 : 1) : 0;
            const r = aplicarTrabajo(prop.works, { quitar, exito, dia, pjId: `staff:${e.id}` });
            prop.works = r.works;
            quitados += r.quitados;
            subio ||= r.subio;
        }
        if (horas === 12 && rng.next() < CANSANCIO) e.cansadoHasta = dia + 1;
        out.push({ staffId: e.id, quitados, subio, jornadas });
    }
    return out;
}

/** Cuánto rinde la mano de obra de la granja con estos granjeros (sustituye a 0,8 + habilidad × 0,4). */
export function manosGranja(granjeros, dia, rng = null) {
    const activos = granjeros.filter((s) => horasHoy(s, dia) > 0);
    if (!activos.length) return 0.5;
    const mejor = activos.reduce((a, s) => ((Number(s.skill) || 0) > (Number(a.skill) || 0) ? s : a));
    const horas = horasHoy(mejor, dia);
    const base = 0.8 + (Number(mejor.skill) || 0) * 0.4;
    if (rng) for (const s of activos) if (horasHoy(s, dia) === 12 && rng.next() < CANSANCIO) s.cansadoHasta = dia + 1;
    return base * (horas / 8) ** 0.75;
}
