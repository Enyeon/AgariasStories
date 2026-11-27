// Ruta /oficios (y /oficios/<oficio>): los minijuegos de rol de Agarias.
//
// Una vista más de la app: trabaja sobre los mismos personajes. Lo que se
// gana va a la ficha (bolsas del oficio, monedas, PG, maestría, historial) y,
// si es un PJ de campaña, al registro de la campaña.
import './oficios.css';
import { html, setHtml } from '../../ui/dom.js';
import { toast, reportError } from '../../ui/feedback.js';
import { formatCp, coinsInCp } from '../../domain/money.js';
import { computeSheet } from '../../domain/rules.js';
import { jornadaDe, HORAS_DIA, HORAS_MAX } from '../../domain/oficios/core/estado.js';
import { rangoDe, maestriaDe } from '../../domain/oficios/core/maestria.js';
import { bolsaDe, contenidoDe } from '../../domain/oficios/core/recompensas.js';
import { usadas } from '../../domain/oficios/core/bolsas.js';
import { createOficiosService } from '../../services/oficios.js';
import { OFICIOS, DEFS, PANTALLAS, oficioMeta, disponibles } from './registro.js';
import { renderBolsas } from './bolsas.js';
import { renderHistorial } from './historial.js';
import { aplicarColores } from './comun.js';

const REGLAS = { libres: 'Libres', sesion: 'Con sesión abierta', no: 'Desactivados' };

export async function mountOficios(container, { services }, oficioInicial = null) {
  const page = document.createElement('section');
  page.className = 'page page--oficios';
  container.append(page);
  setHtml(page, html`<div class="loading" role="status"><span class="spinner"></span> Encendiendo las lámparas…</div>`);

  const service = createOficiosService({ characters: services.characters, homebrew: services.homebrew, play: services.play });
  let pjs;
  try {
    pjs = await service.personajes();
  } catch (err) {
    reportError(err);
    setHtml(page, html`<div class="empty-state"><h1>No se pudieron abrir los Oficios</h1><a class="btn btn--primary" href="/" data-link>Volver</a></div>`);
    return null;
  }
  if (!pjs.length) {
    setHtml(page, html`<div class="empty-state"><h1>⚒️ Oficios</h1><p>Para trabajar en un oficio necesitas un personaje: lo que consigas va a su ficha.</p><a class="btn btn--primary" href="/" data-link>Crear o importar un personaje</a></div>`);
    return null;
  }

  let destroyed = false;
  const app = {
    service,
    state: { pjs, pjId: null, record: null, character: null, sheet: null, ctx: null, tab: 'oficios', oficio: DEFS[oficioInicial] ? oficioInicial : null },
    ui: {},
    render,
    /** Guarda la ficha y vuelve a pintar. Los guardados van en fila: nunca se pisan. */
    commit,
    irA,
  };

  let cola = Promise.resolve();
  function commit(character, events = [], { publicar = true, pintar = true } = {}) {
    app.state.character = character;
    app.state.sheet = computeSheet(character);
    if (pintar) render();
    const pjId = app.state.pjId;
    cola = cola.then(async () => {
      if (destroyed || app.state.pjId !== pjId) return;
      try {
        const res = await service.guardar(app.state.record, app.state.character, events, { publicar });
        if (app.state.pjId !== pjId) return;
        app.state.record = res.record;
        if (res.character !== app.state.character && res.record.remoteMerged) {
          app.state.character = res.character;
          app.state.sheet = computeSheet(res.character);
          render();
          toast('Se combinaron tus cambios con los del DM.', { type: 'info' });
        }
        if (res.nube === 'pending') toast('Guardado en este dispositivo; la copia en línea se subirá más tarde.', { type: 'warning' });
      } catch (err) {
        if (err?.record) app.state.record = err.record;
        reportError(err, 'No se pudo guardar el personaje.');
      }
    });
    return cola;
  }

  async function cargar(id) {
    setHtml(page, html`<div class="loading" role="status"><span class="spinner"></span> Abriendo la ficha…</div>`);
    const opened = await service.abrir(id);
    if (!opened) throw Object.assign(new Error('No se encontró el personaje.'), { userMessage: 'No se encontró el personaje.' });
    app.state.pjId = id;
    app.state.record = opened.record;
    app.state.character = opened.character;
    app.state.sheet = opened.sheet;
    app.state.ctx = await service.contexto(opened.character);
    app.ui = {};
    for (const a of app.state.ctx.avisos) toast(a, { type: 'warning' });
  }

  function irA({ tab, oficio }) {
    if (tab) app.state.tab = tab;
    if (oficio !== undefined) {
      app.state.oficio = oficio;
      history.replaceState({}, '', oficio ? `/oficios/${oficio}` : '/oficios');
    }
    render();
    page.querySelector('.ofi-content')?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
  }

  /** Horas trabajadas hoy (contando la veta en curso). */
  function horasHoy() {
    const { character, ctx } = app.state;
    const j = jornadaDe(character, ctx.dia);
    const e = character.oficios?.estado?.mineria?.escena;
    const enCurso = e && !e.practica && e.dia === ctx.dia ? e.horasBase + e.horas : null;
    return { ...j, horas: enCurso ?? j.horas, agotado: j.agotado || Boolean(e?.agotado && enCurso !== null) };
  }
  app.horasHoy = horasHoy;

  function cabecera() {
    const { pjs: lista, pjId, character, sheet, ctx } = app.state;
    const j = horasHoy();
    const hpMax = sheet.hp?.max ?? 0;
    const hp = character.combat?.currentHp ?? hpMax;
    const forzando = j.horas > HORAS_DIA;
    return html`
      <header class="ofi-top">
        <div class="ofi-top__title">
          <h1>⚒️ Oficios</h1>
          <p class="muted">Trabajos de rol para tus días en Agarias: lo que consigas va a la ficha de tu personaje.</p>
        </div>
        <label class="field ofi-top__pj"><span class="field__label">Personaje</span>
          <select class="select" data-pj>
            ${lista.map((p) => html`<option value="${p.id}" ${p.id === pjId ? 'selected' : ''}>${p.nombre}${p.campana ? ` · ${p.campana}` : ''}</option>`)}
          </select>
        </label>
      </header>
      <div class="ofi-status" role="group" aria-label="Estado del día">
        <span class="ofi-pill"><span aria-hidden="true">📅</span> Día ${ctx.dia} <small>del mercado</small></span>
        <span class="ofi-pill ${forzando ? 'is-warn' : j.horas >= HORAS_MAX ? 'is-bad' : ''}" title="8 horas de trabajo al día; se puede forzar hasta 12 con salvaciones de Constitución.">
          <span aria-hidden="true">⏳</span> ${j.horas}/${HORAS_DIA} h${forzando ? html` <small>forzando (máx. ${HORAS_MAX})</small>` : ''}
          <span class="ofi-hours" aria-hidden="true">${Array.from({ length: HORAS_MAX }, (_, i) => html`<i class="${i < j.horas ? 'is-on' : ''} ${i >= HORAS_DIA ? 'is-extra' : ''}"></i>`)}</span>
        </span>
        ${j.agotado ? html`<span class="ofi-pill is-bad" title="Desventaja en las tiradas del oficio hasta mañana.">😩 Agotado</span>` : ''}
        <span class="ofi-pill ${hp <= 0 ? 'is-bad' : hp < hpMax / 2 ? 'is-warn' : ''}"><span aria-hidden="true">❤️</span> ${hp}/${hpMax} PG</span>
        <span class="ofi-pill"><span aria-hidden="true">💰</span> ${formatCp(coinsInCp(character.equipment.coins))}</span>
        ${ctx.campana ? html`<span class="ofi-pill" title="Regla de la campaña"><span aria-hidden="true">🏰</span> ${ctx.campana.name ?? 'Campaña'} · ${REGLAS[ctx.regla] ?? ctx.regla}${ctx.sesion ? ' · sesión abierta' : ''}</span>` : ''}
        ${ctx.pisoMax ? html`<span class="ofi-pill" title="Progresión de Lord 100: no se baja más allá del piso alcanzado."><span aria-hidden="true">🗼</span> Hasta el piso ${ctx.pisoMax}</span>` : ''}
      </div>
      ${ctx.puede ? '' : html`<p class="ofi-banner">🎯 ${ctx.razon}</p>`}
      <div class="tabs ofi-tabs" role="tablist">
        ${[['oficios', '⚒️ Oficios'], ['bolsas', '🪨 Bolsas'], ['historial', '📜 Historial']].map(([id, label]) => html`<button type="button" class="tab" role="tab" data-tab="${id}" aria-selected="${app.state.tab === id}">${label}</button>`)}
      </div>`;
  }

  function lobby(el) {
    const { character } = app.state;
    setHtml(el, html`<div class="ofi-cards">
      ${OFICIOS.map((o) => {
        const listo = o.estado === 'disponible' && DEFS[o.id];
        const m = listo ? rangoDe(maestriaDe(character, o.id).xp) : null;
        const bolsa = listo ? bolsaDe(character, DEFS[o.id]) : null;
        const usado = listo ? usadas(contenidoDe(character, o.id), DEFS[o.id]) : 0;
        return html`<article class="ofi-card ${listo ? '' : 'is-soon'}" data-c="${o.color}">
          <div class="ofi-card__art" aria-hidden="true"><span>${o.icono}</span></div>
          <div class="ofi-card__body">
            <h2>${o.nombre}</h2>
            <p>${o.lema}</p>
            ${listo ? html`
              <div class="ofi-card__rank"><span>${m.nombre}</span><span class="ofi-bar ofi-bar--thin"><span class="ofi-bar__fill" data-i="${Math.round(m.progreso * 100)}"></span></span><small>${m.xp} XP</small></div>
              <p class="muted"><small>${o.bolsa.icono} ${usado}/${bolsa.casillas} casillas</small></p>
              <button type="button" class="btn btn--gold" data-oficio="${o.id}">Entrar</button>`
            : html`<span class="badge">Próximamente</span>`}
          </div>
        </article>`;
      })}
    </div>`);
    aplicarColores(el);
    for (const f of el.querySelectorAll('.ofi-bar__fill[data-i]')) f.style.width = `${f.dataset.i}%`;
  }

  async function pintarContenido(el) {
    const { tab, oficio } = app.state;
    if (tab === 'historial') return renderHistorial(el, app);
    if (tab === 'bolsas') {
      const lista = disponibles();
      const actual = app.ui.bolsaOficio ?? lista[0].id;
      setHtml(el, html`${lista.length > 1 ? html`<div class="row">${lista.map((o) => html`<button type="button" class="chip-toggle ${o.id === actual ? 'is-on' : ''}" data-bolsa="${o.id}">${o.bolsa.icono} ${o.bolsa.nombre}</button>`)}</div>` : ''}<div class="ofi-bag-host"></div>`);
      return renderBolsas(el.querySelector('.ofi-bag-host'), app, actual);
    }
    if (!oficio) return lobby(el);
    const mod = await PANTALLAS[oficio]();
    if (destroyed || app.state.oficio !== oficio || app.state.tab !== 'oficios') return;
    return mod.renderPantalla(el, app, oficioMeta(oficio));
  }

  let pintando = 0;
  function render() {
    if (destroyed || !app.state.character) return;
    const scrollY = window.scrollY;
    const turno = ++pintando;
    setHtml(page, html`${cabecera()}<div class="ofi-content"></div>`);
    const el = page.querySelector('.ofi-content');
    Promise.resolve(pintarContenido(el)).catch((err) => reportError(err)).finally(() => {
      if (turno === pintando) window.scrollTo({ top: scrollY });
    });
  }

  page.addEventListener('change', async (e) => {
    if (!e.target.matches('[data-pj]')) return;
    try {
      await cola;
      await cargar(e.target.value);
      render();
    } catch (err) { reportError(err); }
  });
  page.addEventListener('click', (e) => {
    const tab = e.target.closest('[data-tab]')?.dataset.tab;
    if (tab) return irA({ tab });
    const of = e.target.closest('[data-oficio]')?.dataset.oficio;
    if (of) return irA({ tab: 'oficios', oficio: of });
    const b = e.target.closest('[data-bolsa]')?.dataset.bolsa;
    if (b) { app.ui.bolsaOficio = b; render(); }
  });

  try {
    const inicial = pjs.some((p) => p.id === service.ultimoPj()) ? service.ultimoPj() : pjs[0].id;
    await cargar(inicial);
    render();
  } catch (err) {
    reportError(err);
    setHtml(page, html`<div class="empty-state"><h1>No se pudo abrir el personaje</h1><a class="btn btn--primary" href="/" data-link>Volver</a></div>`);
  }
  return { unmount: () => { destroyed = true; } };
}
