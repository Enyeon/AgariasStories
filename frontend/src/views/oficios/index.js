// Ruta /oficios (y /oficios/<oficio>): los minijuegos de rol de Agarias.
//
// Una vista más de la app: trabaja sobre los mismos personajes. Lo que se
// gana va a la ficha (bolsas del oficio, monedas, PG, maestría, historial) y,
// si es un PJ de campaña, al registro de la campaña.
import { eventoDePiso } from '../../domain/lord100/eventos.js';
import { esPersonajeDm, rellenar, restaurar } from '../../domain/oficios/core/dm.js';
import { abrirSuministros } from './suministros.js';
import { seccionInjertos, accionInjertos } from './alquimia/ofertas.js';
import { shortName } from '../../domain/names.js';
import './oficios.css';
import { html, setHtml } from '../../ui/dom.js';
import { toast, reportError, openDialog } from '../../ui/feedback.js';
import { formatCp, coinsInCp } from '../../domain/money.js';
import { computeSheet } from '../../domain/rules.js';
import { jornadaDe, HORAS_DIA, HORAS_MAX } from '../../domain/oficios/core/estado.js';
import { rangoDe, maestriaDe } from '../../domain/oficios/core/maestria.js';
import { origenDe, RANGO_ORIGEN } from '../../domain/oficios/core/origen.js';
import { bolsaDe, contenidoDe, defVista } from '../../domain/oficios/core/recompensas.js';
import { usadas } from '../../domain/oficios/core/bolsas.js';
import { createOficiosService, HORA_INICIO, FRANJAS, franjaDeHora } from '../../services/oficios.js';
import { OFICIOS, GRUPOS, DEFS, PANTALLAS, oficioMeta, conBolsa } from './registro.js';
import { botonSelector, abrirSelector, anotarReciente } from './selector.js';
import { actividadDe } from './actividad.js';
import { rangoForja } from '../../domain/oficios/forja/perfil.js';
import { forjaDe } from '../../domain/oficios/forja/estado.js';
import { renderBolsas } from './bolsas.js';
import { renderHistorial } from './historial.js';
import { aplicarColores } from './comun.js';
import { abrirGuia } from './guia.js';
import { abrirLibroMateriales } from './libro.js';
import { abrirFichaPiso } from './atlas.js';
import { pisoDe as pisoAtlas } from '../../domain/lord100/atlas.js';
import { acceso, esProfesion } from '../../domain/oficios/core/maestros.js';
import { ENCARGOS, misionDe, progresoEncargo, seguirEncargo } from '../../domain/oficios/core/encargos.js';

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
    // Personaje DM (2.09): lo gastado vuelve (materiales, dinero, horas, energía).
    app.state.character = restaurar(app.state.character, character);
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
    app.state.ctx = await service.contexto(opened.character, app.state.pjId ?? id);
    app.ui = {};
    for (const a of app.state.ctx.avisos) toast(a, { type: 'warning' });
    // Personaje DM (2.09): todo a mano al abrirlo.
    const lleno = structuredClone(opened.character);
    // 2.57: lo rellenado es el punto de partida (si no, `restaurar` devolvería las pilas repetidas que se quitan).
    if (rellenar(lleno)) {
      app.state.character = lleno;
      commit(lleno, [], { publicar: false, pintar: false });
    }
  }
  /** Relee la ficha (tras comprar en la Tienda desde un oficio). */
  async function recargar() {
    await cola;
    const opened = await service.abrir(app.state.pjId);
    if (!opened) return;
    app.state.record = opened.record;
    app.state.character = opened.character;
    app.state.sheet = opened.sheet;
    render();
  }
  app.recargar = recargar;
  /**
   * Lord 100 (2.30): el PJ pasa a otro piso ya alcanzado. Lo guarda el mundo
   * (lo ve también la Tienda) y todos los oficios muestran lo de ese piso.
   */
  async function irAPiso(n) {
    await cola;
    if (n === app.state.ctx.piso) return;
    const res = await service.irAPiso(app.state.pjId, n);
    if (res.error) { toast(res.error, { type: 'warning' }); render(); return; }
    app.state.ctx = await service.contexto(app.state.character, app.state.pjId);
    app.ui.piso = null;
    render();
    toast(`🗼 Estás en el piso ${res.piso}${pisoAtlas(res.piso)?.nombre ? ` · ${pisoAtlas(res.piso).nombre}` : ''}. Los oficios${res.viaje ? ' y la Tienda' : ''} ya muestran lo de este piso.`, { type: 'info' });
  }
  app.irAPiso = irAPiso;
  /** Espera a que se guarde todo lo pendiente. */
  app.guardado = () => cola;

  function irA({ tab, oficio, bolsa }) {
    if (tab) app.state.tab = tab;
    if (bolsa) app.ui.bolsaOficio = bolsa;
    if (oficio !== undefined) {
      app.state.oficio = oficio;
      if (oficio) anotarReciente(oficio);
      history.replaceState({}, '', oficio ? `/oficios/${oficio}` : '/oficios');
    }
    render();
    page.querySelector('.ofi-content')?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
  }

  /** La actividad a medias (una veta, una salida de pesca…), si hay alguna. */
  function actividadEnCurso() {
    const estado = app.state.character.oficios?.estado ?? {};
    for (const [oficio, est] of Object.entries(estado)) {
      if (est?.escena && !est.escena.practica) return { oficio, escena: est.escena };
    }
    return null;
  }
  app.actividadEnCurso = actividadEnCurso;

  /**
   * Horas del día ya gastadas: lo trabajado, la actividad en curso y la franja
   * de la Tienda (si allí ya es la tarde, la mañana pasó para todos).
   */
  function horasHoy() {
    const { character, ctx } = app.state;
    const j = jornadaDe(character, ctx.dia);
    const act = actividadEnCurso();
    const e = act?.escena;
    const enCurso = e && e.dia === ctx.dia ? e.horasBase + e.horas : null;
    const horas = enCurso ?? Math.max(j.horas, ctx.horaInicio ?? 0);
    return { ...j, horas, agotado: j.agotado || Boolean(e?.agotado && enCurso !== null) };
  }
  app.horasHoy = horasHoy;
  /**
   * 2.52: marca de la última actividad guardada (el id de la última entrada del
   * historial). Entra en las semillas de las tiradas: recargar no cambia una
   * tirada ya hecha, pero cada tarea guardada da una tirada nueva aunque la
   * hora del día no haya avanzado (p. ej., con el reloj de la Tienda por delante).
   */
  app.marcaTirada = () => app.state.character?.oficios?.historial?.[0]?.id ?? '0';

  /** Tras una actividad, la Tienda llega a la misma hora (si este dispositivo lleva el reloj). */
  async function sincronizarFranja() {
    const { ctx, pjId } = app.state;
    const objetivo = franjaDeHora(HORA_INICIO + horasHoy().horas);
    if (!ctx.controlaTiempo || objetivo <= ctx.fase) return;
    try {
      const fase = await service.alcanzarFranja(pjId, objetivo);
      if (fase === null || fase === ctx.fase) return;
      app.state.ctx = await service.contexto(app.state.character, app.state.pjId);
      render();
      const f = FRANJAS[fase];
      toast(`${f.icon} En el mercado ya llegó ${{ manana: 'la mañana', tarde: 'la tarde', anochecer: 'el anochecer', noche: 'la noche' }[f.id] ?? f.label.toLowerCase()}: los puestos siguen sus horarios.`, { type: 'info' });
    } catch (err) {
      console.warn('[oficios] No se pudo adelantar la franja de la Tienda', err);
    }
  }
  app.sincronizarFranja = sincronizarFranja;

  /**
   * Lord 100: anota en el mercado los Puntos de Presión que causó una
   * actividad (talar a destajo, sacar el recurso único, cazar al dominante…).
   */
  async function presionar(piso, lista) {
    const { ctx, pjId } = app.state;
    if (!piso || !lista?.length || !ctx?.torre) return;
    try {
      const res = await service.presion(pjId, piso, lista);
      if (res.error) return toast(`No se pudo anotar la presión sobre el piso: ${res.error}`, { type: 'warning' });
      if (res.lord100) ctx.torre.lord100 = res.lord100;
      for (const a of res.avisos ?? []) toast(`🗼 ${a}`, { type: 'warning' });
    } catch (err) {
      console.warn('[oficios] No se pudo anotar la presión del piso', err);
    }
  }
  app.presionar = presionar;
  app.service = service;
  app.render = () => render();

  async function pasarDia() {
    const { ctx, pjId } = app.state;
    if (!ctx.controlaTiempo) return toast('En esta campaña los días los pasa el DM desde la Tienda.', { type: 'info' });
    const act = actividadEnCurso();
    if (act) { const a = actividadDe(app); return toast(`Tienes ${a.que} en ${a.nombre}: termínala antes de pasar el día.`, { type: 'warning' }); }
    const ok = await openDialog({
      title: '🌙 Pasar el día',
      size: 'sm',
      render(body, close) {
        setHtml(body, html`<p class="dialog__message">Termina el día ${ctx.dia} y amanece el <b>día ${ctx.dia + 1}</b>.</p>
          <ul class="ofi-list">
            <li>Recuperas tus horas de trabajo (y se te pasa el cansancio).</li>
            <li>El mercado de la Tienda avanza igual que con su botón «Pasar el día»: otros clientes compran, llegan pedidos y cambian los eventos.</li>
            <li>Cambian los compradores de los oficios.</li>
          </ul>
          <p class="muted"><small>No cura puntos de golpe: para eso, un descanso en la ficha.</small></p>
          <div class="dialog__actions"><button type="button" class="btn btn--ghost" data-v="no">Cancelar</button><button type="button" class="btn btn--gold" data-v="si" autofocus>Pasar el día</button></div>`);
        body.addEventListener('click', (e) => { const v = e.target.closest('[data-v]')?.dataset.v; if (v) close(v === 'si'); });
      },
    });
    if (!ok) return;
    try {
      await cola;
      const res = await service.pasarDia(pjId);
      if (res.error) return toast(res.error, { type: 'warning' });
      app.state.ctx = await service.contexto(app.state.character, app.state.pjId);
      render();
      const extra = res.eventos.length ? ` ${res.eventos.map((e) => `${e.icon} ${e.name}`).join(' · ')}` : '';
      toast(`🌅 Amanece el día ${app.state.ctx.dia}. Tus horas de trabajo vuelven a estar libres.${extra}`, { type: 'success', duration: 7000 });
    } catch (err) { reportError(err, 'No se pudo pasar el día.'); }
  }

  /**
   * Estado de un oficio para el selector y el lobby (AgSt 1.82):
   * activo (tiene la actividad a medias) · ocupado (otra actividad lo bloquea) ·
   * disponible · maestro (en la Torre necesita un Maestro) · pronto.
   */
  function estadoOficio(o) {
    if (o.estado !== 'disponible' || !DEFS[o.id]) return { tipo: 'pronto', rango: null };
    if (!accesoA(o.id).ok) return { tipo: 'maestro', rango: null };
    const act = actividadDe(app);
    const rango = rangoOficio(o.id).nombre;
    if (act) return { tipo: act.oficio === o.id ? 'activo' : 'ocupado', rango };
    return { tipo: 'disponible', rango };
  }
  app.estadoOficio = estadoOficio;

  /** «⛏️ Minería en curso · Volver»: sólo mientras hay una actividad a medias. */
  function pildoraEnCurso() {
    const a = actividadDe(app);
    if (!a) return '';
    // En la pantalla del propio oficio ya late el selector: no hace falta repetirlo.
    if (app.state.tab === 'oficios' && app.state.oficio === a.oficio) return '';
    return html`<button type="button" class="ofi-pill ofi-pill--btn ofi-encurso is-en-curso" data-oficio="${a.oficio}" data-c="${a.color}" title="${a.nombre}: ${a.que}.">
      <span aria-hidden="true">${a.icono}</span> ${a.nombre} en curso · <b>Volver</b></button>`;
  }

  async function elegirOficio() {
    const v = await abrirSelector({ estado: estadoOficio, actual: app.state.tab === 'oficios' ? app.state.oficio : null, activo: actividadDe(app) });
    if (v === undefined) return;
    irA({ tab: 'oficios', oficio: v || null });
  }

  function cabecera() {
    const { pjs: lista, pjId, character, sheet, ctx } = app.state;
    const j = horasHoy();
    const hpMax = sheet.hp?.max ?? 0;
    const hp = character.combat?.currentHp ?? hpMax;
    const forzando = j.horas > HORAS_DIA;
    const hora = HORA_INICIO + j.horas;
    const franja = FRANJAS[franjaDeHora(hora)] ?? ctx.franja;
    return html`
      <header class="ofi-top">
        <div class="ofi-top__title">
          <h1>⚒️ Oficios</h1>
          <p class="muted">Trabajos de rol para tus días en Agarias: lo que consigas va a la ficha de tu personaje. <button type="button" class="btn btn--ghost btn--sm ofi-help" data-guia="">📖 ¿Cómo funcionan?</button></p>
        </div>
        <label class="field ofi-top__pj"><span class="field__label">Personaje</span>
          <select class="select" data-pj>
            ${lista.map((p) => html`<option value="${p.id}" ${p.id === pjId ? 'selected' : ''} title="${p.nombre}">${shortName(p.nombre, 40)}${p.campana ? ` · ${shortName(p.campana, 24)}` : ''}</option>`)}
          </select>
        </label>
      </header>
      <div class="ofi-status" role="group" aria-label="Estado del día">
        <span class="ofi-pill ofi-pill--clock" title="El día de trabajo empieza al amanecer (6:00). Cada hora de oficio adelanta el reloj; la Tienda sigue el mismo reloj.">
          <span aria-hidden="true">📅</span> Día ${ctx.dia}
          <span class="ofi-clock"><span aria-hidden="true">${franja?.icon ?? '🕗'}</span> ${String(hora % 24).padStart(2, '0')}:00 <small>${franja?.label ?? ''}</small></span>
        </span>
        <span class="ofi-pill ${forzando ? 'is-warn' : j.horas >= HORAS_MAX ? 'is-bad' : ''}" title="8 horas de trabajo al día; se puede forzar hasta 12 con salvaciones de Constitución.">
          <span aria-hidden="true">⏳</span> ${j.horas}/${HORAS_DIA} h${forzando ? html` <small>forzando (máx. ${HORAS_MAX})</small>` : ''}
          <span class="ofi-hours" aria-hidden="true">${Array.from({ length: HORAS_MAX }, (_, i) => html`<i class="${i < j.horas ? 'is-on' : ''} ${i >= HORAS_DIA ? 'is-extra' : ''}"></i>`)}</span>
        </span>
        ${j.agotado ? html`<span class="ofi-pill is-bad" title="Desventaja en las tiradas del oficio hasta mañana.">😩 Agotado</span>` : ''}
        <span class="ofi-pill ${hp <= 0 ? 'is-bad' : hp < hpMax / 2 ? 'is-warn' : ''}"><span aria-hidden="true">❤️</span> ${hp}/${hpMax} PG</span>
        <span class="ofi-pill"><span aria-hidden="true">💰</span> ${formatCp(coinsInCp(character.equipment.coins))}</span>
        ${ctx.campana ? html`<span class="ofi-pill" title="Regla de la campaña"><span aria-hidden="true">🏰</span> ${ctx.campana.name ?? 'Campaña'} · ${REGLAS[ctx.regla] ?? ctx.regla}${ctx.sesion ? ' · sesión abierta' : ''}</span>` : ''}
        <button type="button" class="btn btn--ghost btn--sm ofi-nextday" data-dia ${ctx.controlaTiempo ? '' : 'disabled'} title="${ctx.controlaTiempo ? 'Termina el día: recuperas las horas y el mercado de la Tienda avanza.' : 'En esta campaña los días los pasa el DM desde la Tienda.'}">🌙 Pasar el día</button>
        ${ctx.pisoMax ? html`<span class="ofi-pill ofi-pill--piso" title="Piso de Lord 100 donde estás: los oficios y la Tienda muestran lo de este piso. Puedes volver a cualquier piso ya alcanzado.">
          <span aria-hidden="true">🗼</span>
          <select class="select select--sm" data-piso-global aria-label="Piso de Lord 100 donde estás">${Array.from({ length: ctx.pisoMax }, (_, i) => html`<option value="${i + 1}" ${i + 1 === (ctx.piso ?? ctx.pisoMax) ? 'selected' : ''}>Piso ${i + 1}${pisoAtlas(i + 1)?.nombre ? ` · ${pisoAtlas(i + 1).nombre}` : ''}</option>`)}</select>
          <small>de ${ctx.pisoMax}</small>
          <button type="button" class="btn btn--ghost btn--sm" data-atlas>Atlas</button>
        </span>` : ''}
        ${(() => { const ev = ctx.pisoMax ? eventoDePiso(ctx.torre?.lord100, ctx.piso ?? ctx.pisoMax) : null; return ev ? html`<span class="ofi-pill is-bad" title="${ev.texto}"><span aria-hidden="true">${ev.icono}</span> ${ev.nombre}</span>` : ''; })()}
      </div>
      <div class="ofi-nav" role="navigation" aria-label="Oficios">
        ${botonSelector({ actual: app.state.tab === 'oficios' ? app.state.oficio : null, activo: actividadDe(app) })}
        ${app.state.tab === 'oficios' && app.state.oficio ? html`<button type="button" class="btn btn--ghost btn--sm ofi-compras" data-suministros="${app.state.oficio}" title="Compra lo que pide este oficio sin buscarlo en la Tienda">🛒 Lo que necesitas</button>` : ''}
        ${esPersonajeDm(character) ? html`<span class="ofi-pill ofi-pill--dm" title="Personaje DM: oficios al máximo, materiales infinitos, sin límite de horas ni energía. No vende ni da nada.">👑 Personaje DM</span>` : ''}
        ${pildoraEnCurso()}
      </div>
      ${barraMision(character)}
      ${ctx.puede ? '' : html`<p class="ofi-banner">🎯 ${ctx.razon}</p>`}
      <div class="tabs ofi-tabs" role="tablist">
        ${[['oficios', '⚒️ Oficios'], ['bolsas', '🪨 Bolsas'], ['historial', '📜 Historial']].map(([id, label]) => html`<button type="button" class="tab" role="tab" data-tab="${id}" aria-selected="${app.state.tab === id}">${label}</button>`)}
      </div>`;
  }

  /** Barra de misión: el encargo que sigues y lo que te falta reunir. */
  function barraMision(character) {
    const m = misionDe(character);
    if (!m) {
      return html`<p class="ofi-mision is-empty"><button type="button" class="btn btn--ghost btn--sm" data-mision="elegir">🎯 Seguir un encargo</button>
        <small class="muted">Elige algo que quieras fabricar (p. ej. en la Forja) y verás qué minerales te faltan.</small></p>`;
    }
    const faltan = m.req.filter((r) => r.falta > 0);
    return html`<section class="ofi-mision ${m.completo ? 'is-done' : ''}" aria-label="Encargo que sigues">
      <div class="ofi-mision__head">
        <span class="ofi-mision__icon" aria-hidden="true">${m.encargo.icono}</span>
        <b>${m.encargo.nombre}</b>
        <small class="muted">${m.encargo.oficio === 'forja' ? 'Forja (próximamente)' : m.encargo.oficio}</small>
        <span class="ofi-mision__pct">${m.pct}%</span>
        <button type="button" class="btn btn--ghost btn--sm" data-mision="elegir">Cambiar</button>
        <button type="button" class="icon-btn" data-mision="quitar" aria-label="Dejar de seguir el encargo" title="Dejar de seguirlo">×</button>
      </div>
      <div class="ofi-bar ofi-mision__bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${m.pct}"><span class="ofi-bar__fill" data-i="${m.pct}"></span></div>
      <ul class="ofi-mision__req" role="list">${m.req.map((r) => html`<li class="${r.falta ? '' : 'is-ok'}">${r.falta ? '⬜' : '✅'} ${r.nombre} <b>${Math.min(r.tiene, r.n)}/${r.n}</b></li>`)}</ul>
      <p class="muted"><small>${m.completo ? '¡Lo tienes todo en tus bolsas! Cuando abra la Forja podrás fabricarlo (no lo vendas antes).' : `Te falta: ${faltan.map((r) => `${r.falta} de ${r.nombre.toLowerCase()}`).join(', ')}.`}</small></p>
    </section>`;
  }

  async function elegirMision() {
    const { character } = app.state;
    const id = await openDialog({
      title: '🎯 Encargos',
      size: 'md',
      render(body, close) {
        setHtml(body, html`<p class="dialog__message">Elige qué quieres fabricar: la barra te dirá qué te falta reunir en tus bolsas. <small class="muted">Las recetas de la Forja son provisionales hasta que tu DM fije sus reglas.</small></p>
          <ul class="ofi-encargos" role="list">${ENCARGOS.map((e) => {
            const p = progresoEncargo(character, e.id);
            return html`<li><button type="button" class="ofi-encargo ${character.oficios?.mision === e.id ? 'is-on' : ''}" data-v="${e.id}">
              <span aria-hidden="true">${e.icono}</span><b>${e.nombre}</b> <small>${p.pct}%</small>
              <small class="muted">${e.texto}</small>
              <small>${p.req.map((r) => `${r.n} ${r.nombre.toLowerCase()}`).join(' · ')}</small>
            </button></li>`;
          })}</ul>
          <div class="dialog__actions"><button type="button" class="btn btn--ghost" data-v="">Cancelar</button></div>`);
        body.addEventListener('click', (ev) => { const b = ev.target.closest('[data-v]'); if (b) close(b.dataset.v || null); });
      },
    });
    if (id) await commit(seguirEncargo(app.state.character, id), [], { publicar: false });
  }

  /** ¿Puede el PJ trabajar en este oficio? (en la Torre, las profesiones piden Maestro) */
  function accesoA(id) {
    const { character, sheet, ctx, pjId } = app.state;
    return acceso({ character, charId: pjId, oficio: id, torre: Boolean(ctx?.torre), maestros: ctx?.torre?.maestros, origen: origenDe(character, sheet, id), xp: maestriaDe(character, id).xp });
  }
  app.accesoA = accesoA;

  /** Rango de un oficio para mostrar (la Forja empieza «Sin formación» si no hay relación). */
  function rangoOficio(id) {
    const { character, sheet, ctx, pjId } = app.state;
    if (id === 'forja') return rangoForja(character, sheet, { maestros: ctx?.torre?.maestros, charId: pjId });
    return rangoDe(maestriaDe(character, id).xp, origenDe(character, sheet, id) ? RANGO_ORIGEN : 0);
  }
  app.rangoOficio = rangoOficio;

  /** Pantalla de un oficio que todavía no sabes: dónde aprenderlo. */
  function bloqueado(el, o, acc) {
    setHtml(el, html`<section class="card ofi-locked" data-c="${o.color}">
      <h2>${o.icono} ${o.nombre} <span class="badge">🔒 Necesitas un Maestro</span></h2>
      <p>${acc.texto}</p>
      <p class="muted"><small>En la Torre, las profesiones de especialización se aprenden con un Maestro del Gremio (de rango Oficial o superior: un Novato o un Aprendiz no puede enseñar). Unos cobran, otros te pedirán algo a cambio y otros sólo enseñan a quien les muestre una obra fabulosa. Algunas razas y clases ya las conocen: los enanos la forja, los elfos la cacería, los dracónidos del Vacío la domesticación y los artífices la forja, la carpintería y la alfarería.</small></p>
      <div class="row"><a class="btn btn--gold" href="/tienda/${app.state.pjId}" data-link>🎓 Buscar un Maestro en el Gremio</a><button type="button" class="btn btn--ghost" data-guia="${o.id}">📖 Guía</button><button type="button" class="btn btn--ghost" data-oficio="">← Oficios</button></div>
    </section>`);
    aplicarColores(el);
  }

  /** Tarjeta de un oficio en el lobby (la de siempre; late si tiene la actividad en curso). */
  function tarjeta(o) {
    const { character } = app.state;
    const acc = accesoA(o.id);
    const listo = o.estado === 'disponible' && DEFS[o.id] && acc.ok;
    const bloqueadoPorMaestro = o.estado === 'disponible' && DEFS[o.id] && !acc.ok;
    const origen = origenDe(character, app.state.sheet, o.id);
    const m = listo ? rangoOficio(o.id) : null;
    const bolsa = listo ? bolsaDe(character, DEFS[o.id]) : null;
    const enMarcha = listo && o.id === 'forja' ? forjaDe(character).proyectos.length : 0;
    const usado = listo ? usadas(contenidoDe(character, o.id), defVista(character, DEFS[o.id])) : 0;
    const est = listo ? estadoOficio(o) : null;
    const act = est?.tipo === 'activo' ? actividadDe(app) : null;
    const ocupa = est?.tipo === 'ocupado' ? actividadDe(app) : null;
    return html`<article class="ofi-card ${listo ? '' : 'is-soon'} ${act ? 'is-en-curso' : ''} ${ocupa ? 'is-ocupado' : ''}" data-c="${o.color}">
      <div class="ofi-card__art" aria-hidden="true"><span>${o.icono}</span></div>
      <div class="ofi-card__body">
        <h2>${o.nombre}${act ? html` <span class="badge badge--accent ofi-card__live">● En curso</span>` : ''}</h2>
        <p>${o.lema}</p>
        ${act ? html`<p class="ofi-card__estado"><small>${act.icono} Tienes ${act.que}.</small></p>` : ''}
        ${ocupa ? html`<p class="ofi-card__estado muted"><small>⏸ Ocupado: ${ocupa.nombre} en curso. Puedes entrar a consultar.</small></p>` : ''}
        ${origen ? html`<p class="ofi-origin" title="Ya dominas ${origen.fuente}: cuenta tu competencia y empiezas un rango de maestría más arriba.">✦ Tu oficio de origen <small>${origen.fuente}</small></p>` : ''}
        ${listo ? html`
          <div class="ofi-card__rank"><span>${m.nombre}</span><span class="ofi-bar ofi-bar--thin"><span class="ofi-bar__fill" data-i="${Math.round(m.progreso * 100)}"></span></span><small>${m.xp} XP</small></div>
          <p class="muted"><small>${bolsa.casillas ? `${o.bolsa.icono} ${usado}/${bolsa.infinita ? '∞' : bolsa.casillas} casillas` : `🔥 ${enMarcha} obra${enMarcha === 1 ? '' : 's'} en marcha`}</small></p>
          <div class="row"><button type="button" class="btn btn--gold" data-oficio="${o.id}">${act ? 'Volver' : 'Entrar'}</button><button type="button" class="btn btn--ghost" data-guia="${o.id}">📖 Guía</button></div>`
        : bloqueadoPorMaestro ? html`<p><span class="badge">🔒 Necesitas un Maestro</span></p>
          <p class="muted"><small>Búscalo en el Gremio de la Tienda (pestaña «Maestros»).</small></p>
          <div class="row"><button type="button" class="btn btn--ghost" data-oficio="${o.id}">Cómo aprenderlo</button><button type="button" class="btn btn--ghost" data-guia="${o.id}">📖 Guía</button></div>`
        : html`<span class="badge">Próximamente</span>${app.state.ctx?.torre && esProfesion(o.id) ? html` <small class="muted">· en la Torre se aprende con un Maestro</small>` : ''}`}
        ${listo && acc.motivo && !['libre', 'fuera'].includes(acc.motivo) ? html`<p class="muted"><small>🎓 ${acc.texto}</small></p>` : ''}
      </div>
    </article>`;
  }

  /**
   * Lobby (AgSt 1.82): las mismas tarjetas, agrupadas (Obtención, Fabricación,
   * Cocina y criaturas, Construcción). Primero lo que se puede usar; lo que
   * está «Próximamente» va junto al final, plegado.
   */
  function lobby(el) {
    const proximos = OFICIOS.filter((o) => o.estado !== 'disponible' || !DEFS[o.id]);
    const usables = (g) => OFICIOS.filter((o) => o.grupo === g && o.estado === 'disponible' && DEFS[o.id]);
    setHtml(el, html`
      ${seccionInjertos(app)}
      ${GRUPOS.filter((g) => usables(g.id).length).map((g) => html`<section class="ofi-grupo" aria-labelledby="grp-${g.id}">
        <h2 class="ofi-grupo__title" id="grp-${g.id}"><span aria-hidden="true">${g.icono}</span> ${g.nombre} <small class="muted">${g.texto}</small></h2>
        <div class="ofi-cards">${usables(g.id).map(tarjeta)}</div>
      </section>`)}
      ${proximos.length ? html`<details class="ofi-grupo ofi-grupo--pronto">
        <summary class="ofi-grupo__title"><span aria-hidden="true">🔜</span> Próximamente (${proximos.length}) <small class="muted">${proximos.map((o) => `${o.icono} ${o.nombre}`).join(' · ')}</small></summary>
        <div class="ofi-cards">${proximos.map(tarjeta)}</div>
      </details>` : ''}`);
    aplicarColores(el);
    for (const f of el.querySelectorAll('.ofi-bar__fill[data-i]')) f.style.width = `${f.dataset.i}%`;
  }

  async function pintarContenido(el) {
    const { tab, oficio } = app.state;
    if (tab === 'historial') return renderHistorial(el, app);
    if (tab === 'bolsas') {
      const lista = conBolsa();
      const actual = lista.some((o) => o.id === app.ui.bolsaOficio) ? app.ui.bolsaOficio : lista[0].id;
      setHtml(el, html`${lista.length > 1 ? html`<div class="row">${lista.map((o) => html`<button type="button" class="chip-toggle ${o.id === actual ? 'is-on' : ''}" data-bolsa="${o.id}">${o.bolsa.icono} ${o.bolsa.nombre}</button>`)}</div>` : ''}<div class="ofi-bag-host"></div>`);
      return renderBolsas(el.querySelector('.ofi-bag-host'), app, actual);
    }
    if (!oficio) return lobby(el);
    const acc = accesoA(oficio);
    if (!acc.ok) return bloqueado(el, oficioMeta(oficio), acc);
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
    const rapido = page.querySelector('.ofi-nav');
    if (rapido) aplicarColores(rapido);
    for (const f of page.querySelectorAll('.ofi-mision .ofi-bar__fill[data-i]')) f.style.width = `${f.dataset.i}%`;
    const el = page.querySelector('.ofi-content');
    Promise.resolve(pintarContenido(el)).catch((err) => reportError(err)).finally(() => {
      if (turno === pintando) window.scrollTo({ top: scrollY });
    });
  }

  page.addEventListener('change', async (e) => {
    if (e.target.matches('[data-piso-global]')) { irAPiso(Number(e.target.value)).catch((err) => reportError(err)); return; }
    if (!e.target.matches('[data-pj]')) return;
    try {
      await cola;
      await cargar(e.target.value);
      render();
    } catch (err) { reportError(err); }
  });
  page.addEventListener('click', (e) => {
    // Injertos de Biomancia ofrecidos a este PJ (lobby, 1.89).
    const inj = e.target.closest('[data-inj-aceptar], [data-inj-recibir]');
    if (inj && !inj.closest('.min-layout')) { accionInjertos(app, inj).catch((err) => reportError(err)); return; }
    const guia = e.target.closest('[data-guia]');
    if (guia) return abrirGuia(guia.dataset.guia || null, app);
    if (e.target.closest('[data-libro]')) return abrirLibroMateriales();
    const sum = e.target.closest('[data-suministros]')?.dataset.suministros;
    if (sum) return abrirSuministros(app, sum);
    if (e.target.closest('[data-dia]')) return pasarDia();
    if (e.target.closest('[data-selector]')) return elegirOficio();
    if (e.target.closest('[data-atlas]')) return abrirFichaPiso(app.state.ctx.piso ?? app.state.ctx.pisoMax, { max: app.state.ctx.pisoMax ?? 99, actual: app.state.ctx.piso, onIr: (n) => irAPiso(n) });
    const tab = e.target.closest('[data-tab]')?.dataset.tab;
    if (tab) return irA({ tab });
    const ofEl = e.target.closest('[data-oficio]');
    if (ofEl) return irA({ tab: 'oficios', oficio: ofEl.dataset.oficio || null });
    const b = e.target.closest('[data-bolsa]')?.dataset.bolsa;
    if (b) { app.ui.bolsaOficio = b; render(); return; }
    const mision = e.target.closest('[data-mision]')?.dataset.mision;
    if (mision === 'elegir') elegirMision();
    else if (mision === 'quitar') commit(seguirEncargo(app.state.character, null), [], { publicar: false });
  });

  try {
    // ?pj=<id>&cc=<pestaña> (2.13: «⭕ Usar» desde la ficha abre el uso de los círculos de ese PJ).
    const q = new URLSearchParams(globalThis.location?.search ?? '');
    const pedido = q.get('pj');
    const inicial = pedido && pjs.some((p) => p.id === pedido) ? pedido : pjs.some((p) => p.id === service.ultimoPj()) ? service.ultimoPj() : pjs[0].id;
    await cargar(inicial);
    if (['mesa', 'grimorios', 'circulos', 'guia'].includes(q.get('cc'))) app.ui.cicloTab = q.get('cc');
    render();
  } catch (err) {
    reportError(err);
    setHtml(page, html`<div class="empty-state"><h1>No se pudo abrir el personaje</h1><a class="btn btn--primary" href="/" data-link>Volver</a></div>`);
  }
  return { unmount: () => { destroyed = true; } };
}
