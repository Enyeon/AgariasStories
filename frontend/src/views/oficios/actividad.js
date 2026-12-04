// La actividad «a medias» de los oficios (AgSt 1.82): una veta, una salida de
// pesca o de caza. La fuente de verdad es app.actividadEnCurso() (la escena
// guardada en la ficha); aquí sólo se explica al jugador qué la ocupa, cómo
// terminarla y se le ofrece ir a ella.
import { html } from '../../ui/dom.js';
import { oficioMeta } from './registro.js';

const COMO = {
  mineria: { que: 'una veta a medias', fin: 'vuelve a la superficie' },
  pesca: { que: 'una salida de pesca a medias', fin: 'vuelve a tierra' },
  caza: { que: 'una salida de caza a medias', fin: 'vuelve o abandona la cacería' },
};

/** Datos de la actividad en curso para mostrarla, o null. */
export function actividadDe(app) {
  const act = app.actividadEnCurso?.();
  if (!act) return null;
  const meta = oficioMeta(act.oficio);
  const c = COMO[act.oficio] ?? { que: 'una actividad a medias', fin: 'termínala' };
  return { oficio: act.oficio, nombre: meta?.nombre ?? act.oficio, icono: meta?.icono ?? '⚒️', color: meta?.color, ...c };
}

/** «Estás trabajando en Minería (una veta a medias). Termínala o vuelve a la superficie…» */
export function textoBloqueo(app) {
  const a = actividadDe(app);
  return a ? `Estás trabajando en ${a.nombre} (${a.que}). Termínala o ${a.fin} antes de empezar otra actividad.` : '';
}

/**
 * Aviso para la pantalla de un oficio: si el mensaje es el de la actividad
 * en curso, añade el botón para ir a ella. Para cualquier otro mensaje
 * (sin PG, sin horas…) es el aviso de siempre.
 */
export function avisoOficio(app, mensaje) {
  if (!mensaje) return '';
  const a = actividadDe(app);
  const esActividad = a && mensaje === textoBloqueo(app);
  return html`<p class="ofi-warn ${esActividad ? 'ofi-bloqueo' : ''}">${esActividad ? html`<span aria-hidden="true">⏸</span> ` : ''}${mensaje}${esActividad ? html` <button type="button" class="btn btn--ghost btn--sm" data-oficio="${a.oficio}">${a.icono} Ir a ${a.nombre}</button>` : ''}</p>`;
}
