// Pestaña «Enemigos» de la campaña (AgSt 2.41, sólo el DM): analizador del
// grupo, generador de encuentros y enemigos guardados. AgSt 2.42: biblioteca de
// habilidades, habilidades propias del DM, editor completo y reabrir lo guardado.
//
// El bestiario y el generador (~600 KB) se cargan al abrir la pestaña.
// Lo que se guarda va a campaign_enemies (20261215000000_enemigos.sql), que
// sólo el DM puede leer.

import { html, setHtml, raw } from '../ui/dom.js';
import { toast, reportError, confirmDialog, openDialog } from '../ui/feedback.js';
import { campaignError } from '../services/campaign-play.js';
import { parseDocument } from '../domain/validation.js';
import { loadSpells } from '../data/index.js';
import { perfilPj, perfilGrupo, DIMENSIONES, ATR_LABEL } from '../domain/enemigos/perfil.js';
import { DIFICULTADES, presupuestoGrupo } from '../domain/enemigos/tablas.js';
import { bloqueHtml } from './monstruos/bloque.js';
import { abrirEditor, formHabilidad, alcanceBadge } from './campaign-enemigos-editor.js';
import './campaign-enemigos.css';

const MAX_ENEMIGOS = 12;
const CONF = { alta: 'Calculado', media: 'Interpretado', baja: 'Supuesto' };
const nuevaSemilla = () => Math.floor(Math.random() * 1e9) + 1;
const fmt = (n) => Math.round(n).toLocaleString('es-AR');

let motorPromise = null;
/** Generador + bestiario, bajo demanda. */
function motor() {
  motorPromise ??= Promise.all([
    import('../domain/enemigos/generador.js'),
    import('../data/bestiario/monstruos.json'),
    import('../domain/enemigos/habilidades.js'),
  ]).then(([gen, best, hab]) => ({
    ...gen, ...hab, bestiario: best.default.criaturas, biblioteca: hab.bibliotecaDe(best.default.criaturas),
  }));
  return motorPromise;
}

export function createEnemigosPanel({ id, play, pcs, groups, loadGroups }) {
  const state = {
    vista: 'analisis',
    seleccion: 'todos',
    analizando: false,
    perfiles: null,
    grupo: null,
    errores: [],
    pedido: {
      dificultad: 'moderada',
      enemigos: [{ categoria: 'comun', funcion: 'hibrido' }, { categoria: 'comun', funcion: 'hibrido' }],
      filtros: { tipo: 'todos', origen: 'todos' },
      ajustarAlGrupo: true,
      huecos: false,
      semilla: nuevaSemilla(),
    },
    resultado: null,
    guardados: null,
    errorGuardados: null,
    m: null,
    gruposPedidos: false,
    /** Si el resultado viene de algo guardado: { entryId, kind } (guardar lo sobrescribe). */
    origen: null,
    habs: { texto: '', alcance: 'todos', seccion: 'todas', tipo: 'todos', limite: 40 },
  };
  let root = null;

  const activos = () => pcs().filter((p) => p.status === 'activo');
  const elegidos = () => {
    if (state.seleccion.startsWith('grupo:')) {
      const g = groups().find((x) => x.groupId === state.seleccion.slice(6));
      if (g) return activos().filter((p) => g.pcs?.includes(p.pcId));
    }
    return activos();
  };

  // ── Análisis ─────────────────────────────────────────────────────────────
  async function analizar() {
    const lista = elegidos();
    if (!lista.length) { toast('No hay personajes activos para analizar.', { type: 'warning' }); return; }
    state.analizando = true;
    state.errores = [];
    paint();
    let spells = null;
    try { spells = await loadSpells(); } catch { /* sin conjuros: confianza baja */ }
    const perfiles = [];
    for (const p of lista) {
      try {
        const remote = await play.pcGet(id, p.pcId);
        if (!remote?.document) { state.errores.push(`${p.summary?.name ?? 'PJ'}: no se pudo leer la ficha.`); continue; }
        const { character } = parseDocument(remote.document);
        perfiles.push({ pcId: p.pcId, ...perfilPj(character, { spells }) });
      } catch (err) {
        state.errores.push(`${p.summary?.name ?? 'PJ'}: ${campaignError(err).userMessage ?? 'no se pudo analizar.'}`);
      }
    }
    state.perfiles = perfiles;
    state.grupo = perfilGrupo(perfiles);
    state.analizando = false;
    paint();
  }

  function medidor(d, dim) {
    return html`<div class="en-dim">
      <span class="en-dim__label">${d.label}</span>
      <meter min="0" max="10" low="3.5" high="6.5" optimum="10" value="${dim.valor}" aria-label="${d.label}: ${dim.valor} de 10"></meter>
      <span class="en-dim__val">${dim.valor}</span>
      <span class="badge en-conf en-conf--${dim.confianza}" title="Confianza del dato">${CONF[dim.confianza]}</span>
    </div>`;
  }

  function tarjetaPj(p) {
    return html`<details class="card en-pj">
      <summary><strong>${p.nombre}</strong> <span class="muted">· nivel ${p.nivel} · ${p.clases.map((c) => `${c.nombre} ${c.nivel}`).join(' / ') || 'sin clase'}</span>
        ${p.incompleto.length ? html`<span class="badge badge--warning en-incompleto" title="${p.incompleto.map((x) => x.texto).join(' ')}">Información incompleta</span>` : ''}
        ${p.avisos.length ? html`<span class="badge">${p.avisos.length} aviso${p.avisos.length === 1 ? '' : 's'}</span>` : ''}</summary>
      <div class="en-pj__body">
        <dl class="basics basics--compact en-datos">
          <div class="basics__row"><dt>CA</dt><dd>${p.ca}${p.caBonos ? ` (+${p.caBonos} de efectos)` : ''}${p.caManual && p.caManual !== p.caCalculada.valor ? html` · <span class="muted" title="${p.caCalculada.formula}">calculada ${p.caCalculada.valor}</span>` : html` <span class="muted small" title="${p.caCalculada.formula}">(${p.caCalculada.armadura ? p.caCalculada.armadura.nombre : p.caCalculada.formula.split(':')[0]}${p.caCalculada.escudo ? ' + escudo' : ''})</span>`} · habitual ≈${p.caEsperada}</dd></div>
          <div class="basics__row"><dt>PG</dt><dd>${p.pg}${p.pgConfianza !== 'alta' ? ' (con promedios)' : ''}</dd></div>
          <div class="basics__row"><dt>Daño por turno</dt><dd>≈${p.dpr} (estimación; ${p.ataques} ataque${p.ataques === 1 ? '' : 's'}${p.mejorArma ? `, ${p.mejorArma.nombre}` : p.truco ? `, ${p.truco.nombre}` : ''})${p.mejorArma?.potencial ? html` <span class="muted small">· +${p.mejorArma.potencial} si se cumplen sus extras</span>` : ''}${p.atacaConConjuros ? html` <span class="muted small">· ataca con conjuros</span>` : ''}</dd></div>
          ${p.conjuros.sistema ? html`<div class="basics__row"><dt>Conjuros</dt><dd>${conjurosLinea(p.conjuros)}</dd></div>` : ''}
          ${p.cd ? html`<div class="basics__row"><dt>CD de conjuros</dt><dd>${p.cd}</dd></div>` : ''}
          <div class="basics__row"><dt>Salvaciones</dt><dd>${p.salvaciones.map((a) => ATR_LABEL[a]).join(', ') || '—'}</dd></div>
          ${p.resistencias.length || p.inmunidades.length ? html`<div class="basics__row"><dt>Defensas</dt><dd>${[...p.resistencias.map((r) => `resistencia: ${r}`), ...p.inmunidades.map((r) => `inmunidad: ${r}`)].join(', ')}</dd></div>` : ''}
          <div class="basics__row"><dt>Funciones</dt><dd>${p.funciones.join(', ') || '—'}</dd></div>
        </dl>
        ${DIMENSIONES.filter((d) => d.id !== 'sinergia').map((d) => medidor(d, p.dimensiones[d.id]))}
        ${p.incompleto.length ? html`<ul class="en-avisos en-avisos--incompleto">${p.incompleto.map((x) => html`<li><strong>Información incompleta.</strong> ${x.texto}</li>`)}</ul>` : ''}
        ${p.avisos.length ? html`<ul class="en-avisos">${p.avisos.map((a) => html`<li>${a}</li>`)}</ul>` : ''}
      </div>
    </details>`;
  }

  /** «Prepara 4 · sin preparar: Escudo, Sueño». */
  function conjurosLinea(cj) {
    const SIS = { prepara: 'prepara', conoce: 'conoce', mixto: 'multiclase', puntos: 'por puntos', dote: 'de una dote' };
    const partes = [`${SIS[cj.sistema] ?? cj.sistema}`, cj.sistema === 'prepara' ? `${cj.preparados} preparado${cj.preparados === 1 ? '' : 's'}` : `${cj.total} en uso`];
    if (cj.siempre.length) partes.push(`${cj.siempre.length} siempre preparado${cj.siempre.length === 1 ? '' : 's'}`);
    return html`${partes.join(' · ')}${cj.sinPreparar.length ? html`<br><span class="muted small" title="${cj.sinPreparar.join(', ')}">Registrados sin preparar (no cuentan): ${cj.sinPreparar.slice(0, 6).join(', ')}${cj.sinPreparar.length > 6 ? ` y ${cj.sinPreparar.length - 6} más` : ''}</span>` : ''}`;
  }

  function vistaAnalisis() {
    const gs = groups();
    const g = state.grupo;
    return html`<section class="card stack">
      <header class="card__header"><div><h2 class="card__title">📊 Análisis del grupo</h2>
        <p class="card__subtitle">Lee las fichas de la campaña sin cambiarlas. Los valores son estimaciones: cada uno dice si se calculó, se interpretó o se supuso.</p></div></header>
      <div class="row en-analisis__form">
        <label class="field"><span class="field__label">Personajes</span>
          <select class="select" data-en="seleccion">
            <option value="todos" ${state.seleccion === 'todos' ? raw('selected') : ''}>Todos los PJ activos (${activos().length})</option>
            ${gs.map((x) => html`<option value="grupo:${x.groupId}" ${state.seleccion === `grupo:${x.groupId}` ? raw('selected') : ''}>👥 ${x.name} (${activos().filter((p) => x.pcs?.includes(p.pcId)).length})</option>`)}
          </select></label>
        <button type="button" class="btn btn--primary" data-en-act="analizar" ${state.analizando ? raw('disabled') : ''}>${state.analizando ? 'Analizando…' : '🔎 Analizar'}</button>
      </div>
      ${state.errores.length ? html`<div class="callout callout--warning"><ul>${state.errores.map((e) => html`<li>${e}</li>`)}</ul></div>` : ''}
    </section>
    ${g ? html`<section class="card stack">
      <header class="card__header"><div><h2 class="card__title">👥 Grupo · ${g.tamano} PJ · nivel medio ${g.nivelMedio}</h2>
        <p class="card__subtitle">Poder estimado: <strong>×${g.poder}</strong> de lo esperable para su nivel (estimación propia; 1 = lo esperable).</p></div></header>
      ${DIMENSIONES.map((d) => medidor(d, g.dimensiones[d.id]))}
      ${g.huecos.length ? html`<h3 class="en-sub">Huecos</h3><ul class="en-avisos">${g.huecos.map((h) => html`<li>${h}</li>`)}</ul>` : html`<p class="muted">No se ven huecos claros.</p>`}
      <div class="row"><button type="button" class="btn btn--gold" data-en-vista="generador">⚔️ Generar enemigos para este grupo</button></div>
    </section>
    ${state.perfiles.map(tarjetaPj)}` : ''}`;
  }

  // ── Generador ────────────────────────────────────────────────────────────
  function grupoParaGenerar() {
    if (state.grupo) return state.grupo;
    const niveles = elegidos().map((p) => Number(p.summary?.level) || 1);
    return { niveles, poder: 1, pgMinimo: Math.min(...elegidos().map((p) => Number(p.summary?.maxHp) || Infinity)), aDistancia: null, salvacionesDebiles: [] };
  }

  async function generar({ nueva = true } = {}) {
    const grupo = grupoParaGenerar();
    if (!grupo.niveles.length) { toast('No hay personajes activos.', { type: 'warning' }); return; }
    if (nueva) state.pedido.semilla = nuevaSemilla();
    state.origen = null;
    const m = await motor();
    state.m = m;
    state.resultado = m.generar(m.bestiario, grupo, state.pedido);
    if (!state.resultado.enemigos.length) toast('No hay criaturas que cumplan esos filtros.', { type: 'warning' });
    paint();
  }

  async function otraBase(i) {
    const m = state.m ?? await motor();
    const grupo = grupoParaGenerar();
    const e = state.resultado.enemigos[i];
    const azar = m.rng(nuevaSemilla());
    const usados = new Set(state.resultado.enemigos.map((x) => x.base.id));
    const base = m.elegirBase(m.bestiario, { xpObjetivo: e.xpBase * 1.3, funcion: e.funcion, filtros: state.pedido.filtros, grupo, huecos: state.pedido.huecos, azar, usados });
    if (!base) return;
    state.resultado.enemigos[i] = m.ajustar(base, { categoria: e.categoria, funcion: e.funcion });
    state.resultado.evaluacion = m.evaluar(state.resultado.enemigos, grupo);
    paint();
  }

  function selectOpts(lista, actual) {
    return lista.map((o) => html`<option value="${o.id}" ${o.id === actual ? raw('selected') : ''}>${o.label}</option>`);
  }

  function evaluacionHtml(ev, objetivo) {
    const lbl = (d) => DIFICULTADES.find((x) => x.id === d)?.label ?? d;
    return html`<section class="card stack en-eval">
      <h3 class="en-sub">Dificultad del encuentro</h3>
      <div class="en-eval__grid">
        <div><span class="field__label">Oficial (SRD 5.2)</span><strong class="en-eval__dif">${lbl(ev.oficial)}</strong>
          <small class="muted">${fmt(ev.xpBase)} PX de las criaturas base frente a ${fmt(ev.presupuesto.baja)} / ${fmt(ev.presupuesto.moderada)} / ${fmt(ev.presupuesto.alta)} PX (baja / moderada / alta)${ev.presupuesto.estimado ? ' · nivel > 20: presupuesto estimado' : ''}.</small></div>
        <div><span class="field__label">Estimación con ajustes y grupo</span><strong class="en-eval__dif">${lbl(ev.estimada)}</strong>
          <small class="muted">≈${fmt(ev.xpEfectiva)} PX con categorías, frente al presupuesto × ${ev.poder} (poder del grupo). Objetivo usado: ${fmt(objetivo)} PX.</small></div>
      </div>
      ${ev.avisos.length ? html`<ul class="en-avisos">${ev.avisos.map((a) => html`<li>${a}</li>`)}</ul>` : ''}
    </section>`;
  }

  function enemigoCard(e, i, { guardar = true } = {}) {
    return html`<details class="card en-enemigo" ${i === 0 ? raw('open') : ''}>
      <summary><strong>${e.nombre}</strong> <span class="muted">· ${e.tipo} ${e.tamano} · CA ${e.ca} · PG ${e.pg} · base VD ${e.base.vd}</span></summary>
      <div class="en-enemigo__body">
        ${e.notas ? html`<p class="callout">${e.notas}</p>` : ''}
        ${e.ajustes?.length ? html`<p class="small muted"><strong>Ajustes (estimación):</strong> ${e.ajustes.join(' ')}</p>` : ''}
        ${bloqueHtml(e)}
        ${guardar ? html`<div class="row">
          <button type="button" class="btn btn--ghost btn--sm" data-en-act="otra" data-i="${i}">🔁 Otra base</button>
          <button type="button" class="btn btn--ghost btn--sm" data-en-act="editar" data-i="${i}">✎ Editar</button>
          <button type="button" class="btn btn--ghost btn--sm" data-en-act="guardar-uno" data-i="${i}">💾 ${state.origen?.kind === 'enemigo' && state.resultado?.enemigos.length === 1 ? 'Guardar cambios' : 'Guardar enemigo'}</button>
        </div>` : ''}
      </div>
    </details>`;
  }

  function vistaGenerador() {
    const p = state.pedido;
    const grupo = grupoParaGenerar();
    const pres = presupuestoGrupo(grupo.niveles);
    const tipos = state.m ? [...new Set(state.m.bestiario.map((c) => c.tipo))].sort((a, b) => a.localeCompare(b, 'es')) : [];
    return html`<section class="card stack">
      <header class="card__header"><div><h2 class="card__title">⚔️ Generador</h2>
        <p class="card__subtitle">${state.grupo ? html`Usa el análisis del grupo (${state.grupo.tamano} PJ, poder ×${state.grupo.poder}).`
          : html`Sin análisis: usa los niveles de ${grupo.niveles.length} PJ activos. <button type="button" class="btn btn--ghost btn--sm" data-en-vista="analisis">Analizar primero</button>`}
          Presupuesto oficial: ${fmt(pres.baja)} / ${fmt(pres.moderada)} / ${fmt(pres.alta)} PX.</p></div></header>
      <div class="en-gen__opts">
        <label class="field"><span class="field__label">Dificultad</span><select class="select" data-en="dificultad">${selectOpts(DIFICULTADES, p.dificultad)}</select></label>
        <label class="field"><span class="field__label">Tipo de criatura</span><select class="select" data-en="tipo">
          <option value="todos">Cualquiera</option>${tipos.map((t) => html`<option value="${t}" ${p.filtros.tipo === t ? raw('selected') : ''}>${t}</option>`)}</select></label>
        <label class="field"><span class="field__label">Origen</span><select class="select" data-en="origen">
          ${[['todos', 'Todos'], ['Reglas básicas', 'Reglas básicas'], ['Agarias', 'Agarias']].map(([v, l]) => html`<option value="${v}" ${p.filtros.origen === v ? raw('selected') : ''}>${l}</option>`)}</select></label>
      </div>
      <div class="row en-gen__checks">
        <label class="check"><input type="checkbox" data-en="ajustarAlGrupo" ${p.ajustarAlGrupo ? raw('checked') : ''}> Ajustar al poder del grupo (±20 % como máximo)</label>
        <label class="check"><input type="checkbox" data-en="huecos" ${p.huecos ? raw('checked') : ''}> Aprovechar los huecos del grupo</label>
      </div>
      <h3 class="en-sub">Enemigos (${p.enemigos.length})</h3>
      <ol class="en-lista">${p.enemigos.map((e, i) => html`<li class="en-lista__item">
        <select class="select" data-en-cat="${i}" aria-label="Categoría del enemigo ${i + 1}">${selectOpts(state.m?.CATEGORIAS ?? [], e.categoria)}</select>
        <select class="select" data-en-fun="${i}" aria-label="Función del enemigo ${i + 1}">${selectOpts(state.m?.FUNCIONES ?? [], e.funcion)}</select>
        <button type="button" class="icon-btn" data-en-act="quitar" data-i="${i}" aria-label="Quitar enemigo ${i + 1}" ${p.enemigos.length <= 1 ? raw('disabled') : ''}>×</button>
      </li>`)}</ol>
      <div class="row">
        <button type="button" class="btn btn--ghost btn--sm" data-en-act="agregar" ${p.enemigos.length >= MAX_ENEMIGOS ? raw('disabled') : ''}>＋ Agregar enemigo</button>
        <button type="button" class="btn btn--primary" data-en-act="generar">🎲 Generar</button>
      </div>
    </section>
    ${state.origen ? html`<p class="callout callout--accent">✎ Editando «${state.origen.titulo ?? 'lo guardado'}». Guardar sobrescribe lo guardado.
      <button type="button" class="btn btn--ghost btn--sm" data-en-act="nuevo-encuentro">Empezar uno nuevo</button></p>` : ''}
    ${state.resultado ? html`${evaluacionHtml(state.resultado.evaluacion, state.resultado.objetivo)}
      ${state.resultado.enemigos.map((e, i) => enemigoCard(e, i))}
      ${state.resultado.enemigos.length ? html`<div class="row"><button type="button" class="btn btn--gold" data-en-act="guardar-encuentro">💾 ${state.origen?.kind === 'encuentro' ? 'Guardar cambios del encuentro' : 'Guardar el encuentro'}</button>
        <span class="small muted">Semilla ${p.semilla}</span></div>` : ''}` : ''}`;
  }

  // ── Habilidades del DM ───────────────────────────────────────────────────
  const mias = () => (state.guardados ?? []).filter((g) => g.kind === 'habilidad');

  async function traerMia(entryId) {
    try {
      const r = await play.enemy(id, entryId);
      return r?.data?.habilidad ?? null;
    } catch (err) {
      reportError(campaignError(err), 'No se pudo abrir la habilidad.');
      return null;
    }
  }

  async function guardarHabilidad(datos, { entryId = null, basadaEn = null } = {}) {
    const m = state.m ?? await motor();
    const h = m.habilidadDm({ ...datos, basadaEn });
    if (!h) { toast('Falta el nombre o el texto.', { type: 'warning' }); return false; }
    try {
      await play.saveEnemy(id, { entryId, kind: 'habilidad', title: h.nombre, summary: { seccion: h.seccion, basadaEn }, data: { version: 1, habilidad: h } });
      toast(entryId ? 'Habilidad actualizada.' : 'Habilidad guardada en la campaña.', { type: 'success' });
      await cargarGuardados();
      return true;
    } catch (err) {
      reportError(campaignError(err), 'No se pudo guardar la habilidad.');
      return false;
    }
  }

  async function asegurarGuardados() {
    if (!state.guardados && !state.errorGuardados) await cargarGuardados();
  }

  // ── Guardados ────────────────────────────────────────────────────────────
  async function cargarGuardados() {
    try {
      state.guardados = (await play.enemies(id)).entries;
      state.errorGuardados = null;
    } catch (err) {
      state.errorGuardados = campaignError(err);
    }
    paint();
  }

  async function guardar(entry) {
    const size = JSON.stringify(entry.data).length;
    if (size > 140000) { toast('Es demasiado grande para guardarlo (máx. ~140 KB).', { type: 'warning' }); return; }
    try {
      const r = await play.saveEnemy(id, entry);
      toast(entry.entryId ? 'Cambios guardados.' : 'Guardado en los enemigos de la campaña.', { type: 'success' });
      if (!entry.entryId && state.resultado && entry.kind === state.origen?.kind) state.origen = { entryId: r?.entryId, kind: entry.kind };
      state.guardados = null;
    } catch (err) {
      reportError(campaignError(err), 'No se pudo guardar.');
    }
  }

  const resumenEnemigo = (e) => ({ vd: e.base.vd, base: e.base.nombre, categoria: e.categoria, funcion: e.funcion, xp: e.xpEfectiva, ca: e.ca, pg: e.pg });

  function guardarUno(i) {
    const e = state.resultado.enemigos[i];
    const entryId = state.origen?.kind === 'enemigo' && state.resultado.enemigos.length === 1 ? state.origen.entryId : null;
    return guardar({ entryId, kind: 'enemigo', title: e.nombre.slice(0, 120), summary: resumenEnemigo(e), data: { version: 1, enemigo: e } });
  }

  function guardarEncuentro() {
    const r = state.resultado;
    const nombres = r.enemigos.map((e) => e.base.nombre);
    const titulo = `${r.enemigos.length} enemigo${r.enemigos.length === 1 ? '' : 's'}: ${[...new Set(nombres)].join(', ')}`.slice(0, 120);
    return guardar({
      entryId: state.origen?.kind === 'encuentro' ? state.origen.entryId : null,
      kind: 'encuentro', title: titulo,
      summary: { n: r.enemigos.length, oficial: r.evaluacion.oficial, estimada: r.evaluacion.estimada, xp: r.evaluacion.xpBase, niveles: grupoParaGenerar().niveles.slice(0, 12) },
      data: { version: 1, enemigos: r.enemigos, evaluacion: r.evaluacion, pedido: state.pedido, objetivo: r.objetivo },
    });
  }

  /** Carga un enemigo o encuentro guardado en el generador para editarlo; guardar lo sobrescribe. */
  async function abrirGuardado(entryId) {
    let e;
    try { e = await play.enemy(id, entryId); } catch (err) { reportError(campaignError(err), 'No se pudo abrir.'); return; }
    const enemigos = e.kind === 'encuentro' ? e.data?.enemigos ?? [] : [e.data?.enemigo].filter(Boolean);
    if (!enemigos.length) { toast('No tiene enemigos para editar.', { type: 'warning' }); return; }
    const m = state.m ?? await motor();
    state.m = m;
    if (e.kind === 'encuentro' && e.data?.pedido) state.pedido = { ...state.pedido, ...e.data.pedido };
    state.resultado = { enemigos, objetivo: e.data?.objetivo ?? 0, evaluacion: m.evaluar(enemigos, grupoParaGenerar()) };
    state.origen = { entryId, kind: e.kind, titulo: e.title };
    state.vista = 'generador';
    paint();
  }

  async function verGuardado(entryId) {
    let e;
    try { e = await play.enemy(id, entryId); } catch (err) { reportError(campaignError(err), 'No se pudo abrir.'); return; }
    const enemigos = e.kind === 'encuentro' ? e.data?.enemigos ?? [] : [e.data?.enemigo].filter(Boolean);
    await openDialog({
      title: e.title, size: 'xl',
      render(body) {
        setHtml(body, html`${e.kind === 'encuentro' && e.data?.evaluacion ? evaluacionHtml(e.data.evaluacion, e.data.objetivo ?? 0) : ''}
          ${enemigos.map((x, i) => enemigoCard(x, i, { guardar: false }))}`);
      },
    });
  }

  function vistaGuardados() {
    if (state.errorGuardados) return html`<div class="callout callout--warning"><p>${state.errorGuardados.userMessage ?? 'No se pudieron cargar.'}</p>
      <div class="row"><button type="button" class="btn btn--ghost btn--sm" data-en-act="recargar">Reintentar</button></div></div>`;
    if (!state.guardados) return html`<div class="loading" role="status"><span class="spinner"></span> Cargando…</div>`;
    const lista = state.guardados.filter((g) => g.kind !== 'habilidad');
    if (!lista.length) return html`<p class="muted">Todavía no hay enemigos ni encuentros guardados. Genera alguno y toca «Guardar».</p>`;
    const dif = (d) => DIFICULTADES.find((x) => x.id === d)?.label ?? d;
    return html`<ul class="en-guardados" role="list">${lista.map((g) => html`<li class="card en-guardado">
      <div><strong>${g.kind === 'encuentro' ? '⚔️' : '👹'} ${g.title}</strong>
        <p class="small muted">${g.kind === 'encuentro'
          ? `Oficial: ${dif(g.summary?.oficial)} · estimada: ${dif(g.summary?.estimada)} · ${fmt(g.summary?.xp ?? 0)} PX`
          : `Base VD ${g.summary?.vd ?? '?'} · CA ${g.summary?.ca ?? '?'} · PG ${g.summary?.pg ?? '?'}`}
          · ${new Date(g.updatedAt).toLocaleDateString('es-AR')}</p></div>
      <div class="row">
        <button type="button" class="btn btn--ghost btn--sm" data-en-act="ver" data-id="${g.entryId}">👁 Ver</button>
        <button type="button" class="btn btn--ghost btn--sm" data-en-act="abrir" data-id="${g.entryId}">✎ Abrir para editar</button>
        <button type="button" class="btn btn--ghost btn--danger-text btn--sm" data-en-act="borrar" data-id="${g.entryId}">🗑 Borrar</button>
      </div>
    </li>`)}</ul>`;
  }

  async function editar(i) {
    const m = state.m ?? await motor();
    state.m = m;
    await asegurarGuardados();
    const nuevo = await abrirEditor({
      enemigo: state.resultado.enemigos[i], m, mias: mias(), traerMia,
      onGuardarHabilidad: async (item, seccion) => {
        const datos = await formHabilidad({ titulo: 'Guardar como habilidad tuya', inicial: { nombre: item.nombre, seccion, texto: item.texto } });
        if (datos) await guardarHabilidad(datos, { basadaEn: item.habilidad?.id ?? null });
      },
    });
    if (!nuevo) return;
    state.resultado.enemigos[i] = nuevo;
    state.resultado.evaluacion = m.evaluar(state.resultado.enemigos, grupoParaGenerar());
    paint();
  }

  // ── Biblioteca de habilidades ────────────────────────────────────────────
  function vistaHabilidades() {
    const m = state.m;
    if (!m) return html`<div class="loading" role="status"><span class="spinner"></span> Cargando la biblioteca…</div>`;
    const f = state.habs;
    const lib = m.buscar(m.biblioteca, f);
    const cuenta = m.biblioteca.reduce((a, h) => ({ ...a, [h.alcance]: (a[h.alcance] ?? 0) + 1 }), {});
    const tipos = [...new Set(m.bestiario.map((c) => c.tipo))].sort((x, y) => x.localeCompare(y, 'es'));
    const SEC = { rasgos: 'Rasgo', acciones: 'Acción', reacciones: 'Reacción', legendarias: 'Acción legendaria' };
    const propias = mias();
    return html`<section class="card stack">
      <header class="card__header"><div><h2 class="card__title">🧩 Tus habilidades</h2>
        <p class="card__subtitle">Habilidades propias de esta campaña: las creas o copias de la biblioteca y las editas sin tocar el original. Sólo las ves tú.</p></div>
        <button type="button" class="btn btn--primary btn--sm" data-en-act="hab-nueva">＋ Nueva habilidad</button></header>
      ${state.errorGuardados ? html`<p class="callout callout--warning">${state.errorGuardados.userMessage ?? 'No se pudieron cargar.'}</p>`
        : !state.guardados ? html`<p class="muted">Cargando…</p>`
          : propias.length ? html`<ul class="en-guardados" role="list">${propias.map((h) => html`<li class="en-guardado en-hab">
            <div><strong>${h.title}</strong> ${alcanceBadge('dm')} <span class="badge">${SEC[h.summary?.seccion] ?? ''}</span></div>
            <div class="row"><button type="button" class="btn btn--ghost btn--sm" data-en-act="hab-editar" data-id="${h.entryId}">✎ Editar</button>
              <button type="button" class="btn btn--ghost btn--danger-text btn--sm" data-en-act="borrar" data-id="${h.entryId}">🗑 Borrar</button></div>
          </li>`)}</ul>` : html`<p class="muted">Todavía no tienes habilidades propias.</p>`}
    </section>
    <section class="card stack">
      <header class="card__header"><div><h2 class="card__title">📚 Biblioteca</h2>
        <p class="card__subtitle">${m.biblioteca.length} habilidades sacadas del Bestiario: ${cuenta.global ?? 0} globales (de varios tipos de criatura),
          ${cuenta.linaje ?? 0} de linaje (de un solo tipo) y ${cuenta.exclusiva ?? 0} exclusivas (de una sola criatura). Las de linaje y las exclusivas piden confirmación al darlas a otra criatura.</p></div></header>
      <div class="en-gen__opts en-gen__opts--4">
        <label class="field"><span class="field__label">Buscar</span><input class="input" type="search" data-hab="texto" value="${f.texto}" placeholder="Nombre, texto o criatura…"></label>
        <label class="field"><span class="field__label">Alcance</span><select class="select" data-hab="alcance">
          ${[['todos', 'Todos'], ['global', 'Global'], ['linaje', 'De linaje'], ['exclusiva', 'Exclusiva']].map(([v, l]) => html`<option value="${v}" ${f.alcance === v ? raw('selected') : ''}>${l}</option>`)}</select></label>
        <label class="field"><span class="field__label">Tipo</span><select class="select" data-hab="seccion">
          <option value="todas">Todos</option>${Object.entries(SEC).map(([v, l]) => html`<option value="${v}" ${f.seccion === v ? raw('selected') : ''}>${l}</option>`)}</select></label>
        <label class="field"><span class="field__label">Criatura</span><select class="select" data-hab="tipo">
          <option value="todos">Cualquiera</option>${tipos.map((t) => html`<option value="${t}" ${f.tipo === t ? raw('selected') : ''}>${t}</option>`)}</select></label>
      </div>
      <p class="small muted" role="status">${lib.length} resultado${lib.length === 1 ? '' : 's'}</p>
      <div class="en-hab-lista">${lib.slice(0, f.limite).map((h) => html`<details class="en-hab-det">
        <summary><strong>${h.nombre}</strong> ${alcanceBadge(h.alcance, h.linaje)} <span class="badge">${SEC[h.seccion]}</span>
          <span class="small muted">· ${h.criaturas.length} criatura${h.criaturas.length === 1 ? '' : 's'}</span></summary>
        <p class="en-hab__texto">${h.texto}</p>
        <p class="small muted">La usan: ${h.criaturas.slice(0, 8).map((c) => c.nombre).join(', ')}${h.criaturas.length > 8 ? ` y ${h.criaturas.length - 8} más` : ''}.${h.variantes > 1 ? ` Hay ${h.variantes} variantes con este nombre y reglas distintas.` : ''}</p>
        <button type="button" class="btn btn--ghost btn--sm" data-en-act="hab-copiar" data-hab-id="${h.id}">📋 Copiar como mía</button>
      </details>`)}</div>
      ${lib.length > f.limite ? html`<button type="button" class="btn btn--ghost btn--block" data-en-act="hab-mas">Ver más (${lib.length - f.limite})</button>` : ''}
    </section>`;
  }

  // ── Pintar y eventos ─────────────────────────────────────────────────────
  function paint() {
    if (!root) return;
    const VISTAS = [['analisis', '📊 Análisis'], ['generador', '⚔️ Generador'], ['habilidades', '🧩 Habilidades'], ['guardados', '💾 Guardados']];
    setHtml(root, html`<div class="chips en-vistas" role="tablist">${VISTAS.map(([v, l]) => html`<button type="button" role="tab" class="chip-toggle ${state.vista === v ? 'is-on' : ''}" aria-selected="${state.vista === v}" data-en-vista="${v}">${l}</button>`)}</div>
      ${{ analisis: vistaAnalisis, generador: vistaGenerador, habilidades: vistaHabilidades, guardados: vistaGuardados }[state.vista]()}`);
  }

  async function onClick(ev) {
    const v = ev.target.closest('[data-en-vista]');
    if (v) {
      state.vista = v.dataset.enVista;
      paint();
      if ((state.vista === 'generador' || state.vista === 'habilidades') && !state.m) { state.m = await motor(); paint(); }
      if ((state.vista === 'guardados' || state.vista === 'habilidades') && !state.guardados) cargarGuardados();
      return;
    }
    const b = ev.target.closest('[data-en-act]');
    if (!b) return;
    const i = Number(b.dataset.i);
    switch (b.dataset.enAct) {
      case 'analizar': await analizar(); break;
      case 'agregar': state.pedido.enemigos.push({ categoria: 'comun', funcion: 'hibrido' }); paint(); break;
      case 'quitar': state.pedido.enemigos.splice(i, 1); paint(); break;
      case 'generar': await generar(); break;
      case 'otra': await otraBase(i); break;
      case 'editar': await editar(i); break;
      case 'guardar-uno': await guardarUno(i); break;
      case 'guardar-encuentro': await guardarEncuentro(); break;
      case 'recargar': state.errorGuardados = null; state.guardados = null; paint(); cargarGuardados(); break;
      case 'ver': await verGuardado(b.dataset.id); break;
      case 'abrir': await abrirGuardado(b.dataset.id); break;
      case 'nuevo-encuentro': state.origen = null; state.resultado = null; paint(); break;
      case 'hab-mas': state.habs.limite += 40; paint(); break;
      case 'hab-nueva': {
        const d = await formHabilidad();
        if (d) await guardarHabilidad(d);
        break;
      }
      case 'hab-editar': {
        const h = await traerMia(b.dataset.id);
        if (!h) return;
        const d = await formHabilidad({ titulo: 'Editar habilidad', inicial: h });
        if (d) await guardarHabilidad(d, { entryId: b.dataset.id, basadaEn: h.basadaEn ?? null });
        break;
      }
      case 'hab-copiar': {
        const m = state.m ?? await motor();
        const h = m.biblioteca.find((x) => x.id === b.dataset.habId);
        const fuente = m.bestiario.find((c) => c.id === h.fuente);
        // Copia con los nombres generalizados («la criatura») y los números de la criatura de origen.
        const copia = m.adaptar(h, fuente, fuente);
        const d = await formHabilidad({ titulo: 'Copiar como habilidad tuya', inicial: { nombre: h.nombre, seccion: h.seccion, texto: copia.texto } });
        if (d) await guardarHabilidad(d, { basadaEn: h.id });
        break;
      }
      case 'borrar': {
        const g = state.guardados?.find((x) => x.entryId === b.dataset.id);
        const ok = await confirmDialog({ title: 'Borrar', message: `¿Borrar «${g?.title ?? 'esto'}»? No se puede deshacer.`, confirmLabel: 'Borrar', danger: true });
        if (!ok) return;
        try { await play.deleteEnemy(id, b.dataset.id); toast('Borrado.', { type: 'success' }); } catch (err) { reportError(campaignError(err), 'No se pudo borrar.'); }
        cargarGuardados();
        break;
      }
      default: break;
    }
  }

  function onInput(ev) {
    const t = ev.target;
    if (t.matches('[data-hab="texto"]')) {
      state.habs.texto = t.value;
      state.habs.limite = 40;
      const pos = t.selectionStart;
      paint();
      const nuevo = root.querySelector('[data-hab="texto"]');
      nuevo?.focus();
      nuevo?.setSelectionRange(pos, pos);
    }
  }

  function onChange(ev) {
    const t = ev.target;
    if (t.matches('[data-hab="alcance"], [data-hab="seccion"], [data-hab="tipo"]')) { state.habs[t.dataset.hab] = t.value; state.habs.limite = 40; paint(); return; }
    const p = state.pedido;
    if (t.matches('[data-en="seleccion"]')) { state.seleccion = t.value; state.perfiles = null; state.grupo = null; paint(); }
    else if (t.matches('[data-en="dificultad"]')) p.dificultad = t.value;
    else if (t.matches('[data-en="tipo"]')) p.filtros.tipo = t.value;
    else if (t.matches('[data-en="origen"]')) p.filtros.origen = t.value;
    else if (t.matches('[data-en="ajustarAlGrupo"]')) p.ajustarAlGrupo = t.checked;
    else if (t.matches('[data-en="huecos"]')) p.huecos = t.checked;
    else if (t.matches('[data-en-cat]')) p.enemigos[Number(t.dataset.enCat)].categoria = t.value;
    else if (t.matches('[data-en-fun]')) p.enemigos[Number(t.dataset.enFun)].funcion = t.value;
  }

  return {
    mount(el) {
      root = el;
      el.addEventListener('click', onClick);
      el.addEventListener('change', onChange);
      el.addEventListener('input', onInput);
      paint();
      if (!groups().length && !state.gruposPedidos) { state.gruposPedidos = true; loadGroups?.(); }
    },
    refresh: paint,
  };
}
