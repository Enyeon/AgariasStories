// Piezas comunes de las pantallas de oficio: herramienta, maestría y
// especialidades, y utilidades para acciones (evitar dobles clics, esperas).
import { html, setHtml } from '../../ui/dom.js';
import { openDialog, toast } from '../../ui/feedback.js';
import { formatCp } from '../../domain/money.js';
import { RANGOS, especialidadPendiente } from '../../domain/oficios/core/maestria.js';
import { elegirEspecialidad, prepararInspiracion, repararHerramienta, conoceReparar, repararConConjuro } from '../../domain/oficios/core/recompensas.js';
import { computeSheet } from '../../domain/rules.js';
import { signo } from './comun.js';

import { MUESCAS_MAX } from '../../domain/oficios/core/herramienta.js';
/** Hoja calculada (cacheada por ficha) para saber si tiene «Reparar» siempre preparado. */
const hojas = new WeakMap();
function hojaDe(c) {
  if (!c) return null;
  if (!hojas.has(c)) { try { hojas.set(c, computeSheet(c)); } catch { hojas.set(c, null); } }
  return hojas.get(c);
}
/** ¿La ficha puede usar el truco «Reparar» con sus herramientas? */
export const puedeReparar = (c) => conoceReparar(c, hojaDe(c));
const botonConjuro = (index) => html`<button type="button" class="btn btn--ghost btn--sm" data-reparar-conjuro="${index}" title="Truco Reparar: gratis, 1 minuto, quita todas las muescas.">✨ Reparar (truco, 1 min)</button>`;

const reducido = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
export const esperar = (ms) => new Promise((res) => { setTimeout(res, reducido() ? 0 : ms); });

/**
 * Tarjeta de la herramienta del oficio (pico, caña…).
 * t: herramienta del perfil; detalle: texto con su dureza/resistencia;
 * rotos: [{ index, nombre, def }]; escena: la actividad en curso (muescas ya ganadas).
 */
export function tarjetaHerramienta({ t, detalle, rotos, escena, consejo, ficha = null }) {
  const muescas = Math.min(MUESCAS_MAX, t.muescas + (escena?.muescas ?? 0));
  const conjuro = puedeReparar(ficha);
  return html`${ficha ? lineaInspiracion(ficha, escena) : ''}<section class="card min-tool-card">
    <h3>🛠️ Herramienta</h3>
    <p><b>${t.nombreItem ?? t.nombre}</b> <span class="muted">· ${signo(t.bono)} · ${detalle}</span></p>
    ${t.id === 'improvisada' ? html`<p class="muted"><small>${t.nota} ${consejo}</small></p>`
      : html`<p class="min-notches" aria-label="${muescas} de ${MUESCAS_MAX} muescas">${Array.from({ length: MUESCAS_MAX }, (_, i) => html`<i class="${i < muescas ? 'is-on' : ''}"></i>`)} <small class="muted">${escena?.rota ? '¡Se rompió en esta salida! Sigues con lo que tengas a mano.' : `Durabilidad: ${muescas}/${MUESCAS_MAX} muescas · con ${MUESCAS_MAX} se rompe (cada pifia, 1)`}</small></p>`}
    ${conjuro && t.index >= 0 && t.muescas > 0 && !escena ? html`<p class="min-broken">${botonConjuro(t.index)}</p>` : ''}
    ${rotos.map((r) => html`<p class="min-broken">💔 ${r.nombre} roto <button type="button" class="btn btn--ghost btn--sm" data-reparar="${r.index}" data-precio="${r.def.precio}" ${r.def.precio ? '' : 'disabled'}>Reparar (${formatCp(Math.round(r.def.precio * 25))})</button>${conjuro ? botonConjuro(r.index) : ''}</p>`)}
  </section>`;
}

/** Tarjeta de maestría con sus rangos y, si toca, el selector de especialidad. */
export function tarjetaMaestria(app, oficio, pj, especialidades) {
  const rango = pj.rango;
  const pendiente = especialidadPendiente(app.state.character, oficio, pj.rangoExtra ?? 0);
  return html`<section class="card min-rank-card">
    <h3>🏅 Maestría: ${rango.nombre}</h3>
    ${pj.origen ? html`<p class="ofi-origin" title="Ya dominabas este oficio antes de empezar: cuenta tu competencia y empiezas un rango más arriba.">✦ Oficio de origen <small>${pj.origen.fuente} · +1 rango</small></p>` : ''}
    <div class="ofi-bar"><span class="ofi-bar__fill" data-i="${Math.round(rango.progreso * 100)}"></span></div>
    <p class="muted"><small>${rango.siguiente ? `${rango.xp} / ${rango.siguiente.xp} XP para ${rango.siguiente.nombre}` : `${rango.xp} XP · rango máximo`}</small></p>
    <ol class="min-ranks">${RANGOS.map((r, i) => html`<li class="${i <= rango.indice ? 'is-on' : ''}" title="${r.texto}">${r.nombre}</li>`)}</ol>
    ${pj.especialidades.length ? html`<p>${pj.especialidades.map((id) => html`<span class="badge badge--gold" title="${especialidades[id]?.texto}">${especialidades[id]?.icono} ${especialidades[id]?.nombre}</span> `)}</p>` : ''}
    ${pendiente ? html`<div class="min-spec">
      <p><b>Elige una especialidad</b></p>
      ${Object.entries(especialidades).filter(([id]) => !pj.esp.has(id)).map(([id, s]) => html`<button type="button" class="min-spec__opt" data-especialidad="${id}"><span aria-hidden="true">${s.icono}</span><b>${s.nombre}</b><small>${s.texto}</small></button>`)}
    </div>` : ''}
  </section>`;
}

/** Confirma y guarda una especialidad. */
export async function especialidadUI(app, oficio, meta, especialidades, id, extra = 0) {
  const s = especialidades[id];
  const ok = await openDialog({
    title: `${s.icono} ${s.nombre}`,
    size: 'sm',
    render(body, close) {
      setHtml(body, html`<p class="dialog__message">${s.texto}</p><p class="muted">La especialidad es para siempre.</p>
        <div class="dialog__actions"><button type="button" class="btn btn--ghost" data-v="no">Pensarlo</button><button type="button" class="btn btn--gold" data-v="si" autofocus>Elegir</button></div>`);
      body.addEventListener('click', (e) => { const v = e.target.closest('[data-v]')?.dataset.v; if (v) close(v === 'si'); });
    },
  });
  if (!ok) return;
  const r = elegirEspecialidad(app.state.character, oficio, id, extra);
  if (r.error) return toast(r.error, { type: 'warning' });
  await app.commit(r.character, [{ kind: 'oficio', text: `${meta.icono} Se especializa en ${meta.nombre.toLowerCase()}: ${s.nombre}.`, visibility: 'privado' }]);
  toast(`Nueva especialidad: ${s.nombre}.`, { type: 'success' });
}

/**
 * Inspiración heroica en los oficios: si el PJ la tiene, puede prepararla.
 * Preparada, la próxima tirada de oficio que falle se repite una vez (y se gasta).
 */
export function lineaInspiracion(character, escena = null) {
  const tiene = character?.combat?.inspiration === true;
  const lista = tiene && character?.oficios?.inspiracion === true;
  if (!tiene) {
    return html`<p class="ofi-insp is-off"><span aria-hidden="true">✨</span> <small class="muted">Sin Inspiración${escena?.inspUsada ? ' (la gastaste en esta salida)' : ''}. Tu DM te la da en la ficha.</small></p>`;
  }
  return html`<p class="ofi-insp ${lista ? 'is-on' : ''}">
    <button type="button" class="chip-btn ${lista ? 'is-on' : ''}" data-inspiracion aria-pressed="${lista}" title="Preparada: si tu próxima tirada de oficio falla, la repites una vez y vale la nueva (se gasta).">✨ ${lista ? 'Inspiración preparada' : 'Usar mi Inspiración aquí'}</button>
    <small class="muted">${lista ? 'Si la próxima tirada falla, se repite.' : 'La tienes; guárdala o prepárala.'}</small>
  </p>`;
}

/** Prepara o guarda la Inspiración para los oficios. */
export async function inspiracionUI(app) {
  const c = app.state.character;
  const on = !(c?.oficios?.inspiracion === true);
  await app.commit(prepararInspiracion(c, on), [], { publicar: false });
  toast(on ? '✨ Inspiración preparada: la próxima tirada que falle se repite.' : 'Inspiración guardada para otro momento.', { type: 'success' });
}

/** Repara una herramienta rota (¼ de su precio). */
export async function repararUI(app, index, precio) {
  const r = repararHerramienta(app.state.character, index, precio);
  if (r.error) return toast(r.error, { type: 'warning' });
  await app.commit(r.character, []);
  toast(`Herramienta reparada por ${formatCp(r.coste)}.`, { type: 'success' });
}

/** Repara con el truco «Reparar»: gratis, 1 minuto, sin muescas. */
export async function repararConjuroUI(app, index) {
  const c = app.state.character;
  const r = repararConConjuro(c, index, hojaDe(c));
  if (r.error) return toast(r.error, { type: 'warning' });
  const nombre = c.equipment.items[index]?.name ?? 'la herramienta';
  await app.commit(r.character, [{ kind: 'oficio', text: `✨ Lanza Reparar sobre ${nombre}: queda como nueva.`, visibility: 'privado' }]);
  toast('✨ Reparar: la herramienta queda sin muescas (1 minuto).', { type: 'success' });
}

/** Evita dobles clics mientras se resuelve una acción. */
let ocupado = false;
export async function bloquear(el, fn, mensaje = 'Algo salió mal.') {
  if (ocupado) return;
  ocupado = true;
  el.classList.add('is-busy');
  try { await fn(); } catch (err) { toast(err?.userMessage ?? mensaje, { type: 'error' }); console.error(err); } finally {
    ocupado = false;
    el.classList.remove('is-busy');
  }
}

/** La animación corta de «trabajando N horas». */
export function animarTrabajo(run, texto, icono) {
  if (!run) return;
  setHtml(run, html`<div class="min-working" role="status"><span class="min-working__pick" aria-hidden="true">${icono}</span><span>${texto}</span><span class="ofi-bar"><span class="ofi-bar__fill min-working__bar"></span></span></div>`);
  requestAnimationFrame(() => { const b = run.querySelector('.min-working__bar'); if (b) b.style.width = '100%'; });
}

/** Línea de luz para los oficios que la necesitan. */
export function lineaLuz(pj) {
  const i = pj.ilum;
  if (!i) return '';
  const icono = { luz: '🔦', vision: '👁️', oscuras: '🌑' }[i.modo];
  return html`<p class="ofi-light ofi-light--${i.modo}">${icono} <span>${i.texto}</span></p>`;
}
