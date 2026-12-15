// Pestaña «Enemigos» de la campaña (AgSt 2.41, sólo el DM): analizador del
// grupo, generador de encuentros y enemigos guardados.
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
  ]).then(([gen, best]) => ({ ...gen, bestiario: best.default.criaturas }));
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
        ${p.avisos.length ? html`<span class="badge badge--warning">${p.avisos.length} aviso${p.avisos.length === 1 ? '' : 's'}</span>` : ''}</summary>
      <div class="en-pj__body">
        <dl class="basics basics--compact en-datos">
          <div class="basics__row"><dt>CA (manual)</dt><dd>${p.ca}${p.caBonos ? ` (+${p.caBonos} de efectos)` : ''} · habitual ≈${p.caEsperada}</dd></div>
          <div class="basics__row"><dt>PG</dt><dd>${p.pg}${p.pgConfianza !== 'alta' ? ' (con promedios)' : ''}</dd></div>
          <div class="basics__row"><dt>Daño por turno</dt><dd>≈${p.dpr} (estimación; ${p.ataques} ataque${p.ataques === 1 ? '' : 's'}${p.mejorArma ? `, ${p.mejorArma.nombre}` : p.truco ? `, ${p.truco.nombre}` : ''})</dd></div>
          ${p.cd ? html`<div class="basics__row"><dt>CD de conjuros</dt><dd>${p.cd}</dd></div>` : ''}
          <div class="basics__row"><dt>Salvaciones</dt><dd>${p.salvaciones.map((a) => ATR_LABEL[a]).join(', ') || '—'}</dd></div>
          ${p.resistencias.length || p.inmunidades.length ? html`<div class="basics__row"><dt>Defensas</dt><dd>${[...p.resistencias.map((r) => `resistencia: ${r}`), ...p.inmunidades.map((r) => `inmunidad: ${r}`)].join(', ')}</dd></div>` : ''}
          <div class="basics__row"><dt>Funciones</dt><dd>${p.funciones.join(', ') || '—'}</dd></div>
        </dl>
        ${DIMENSIONES.filter((d) => d.id !== 'sinergia').map((d) => medidor(d, p.dimensiones[d.id]))}
        ${p.avisos.length ? html`<ul class="en-avisos">${p.avisos.map((a) => html`<li>${a}</li>`)}</ul>` : ''}
      </div>
    </details>`;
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
          <button type="button" class="btn btn--ghost btn--sm" data-en-act="guardar-uno" data-i="${i}">💾 Guardar enemigo</button>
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
    ${state.resultado ? html`${evaluacionHtml(state.resultado.evaluacion, state.resultado.objetivo)}
      ${state.resultado.enemigos.map((e, i) => enemigoCard(e, i))}
      ${state.resultado.enemigos.length ? html`<div class="row"><button type="button" class="btn btn--gold" data-en-act="guardar-encuentro">💾 Guardar el encuentro</button>
        <span class="small muted">Semilla ${p.semilla}</span></div>` : ''}` : ''}`;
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
      await play.saveEnemy(id, entry);
      toast('Guardado en los enemigos de la campaña.', { type: 'success' });
      state.guardados = null;
    } catch (err) {
      reportError(campaignError(err), 'No se pudo guardar.');
    }
  }

  const resumenEnemigo = (e) => ({ vd: e.base.vd, base: e.base.nombre, categoria: e.categoria, funcion: e.funcion, xp: e.xpEfectiva, ca: e.ca, pg: e.pg });

  function guardarUno(i) {
    const e = state.resultado.enemigos[i];
    return guardar({ kind: 'enemigo', title: e.nombre.slice(0, 120), summary: resumenEnemigo(e), data: { version: 1, enemigo: e } });
  }

  function guardarEncuentro() {
    const r = state.resultado;
    const nombres = r.enemigos.map((e) => e.base.nombre);
    const titulo = `${r.enemigos.length} enemigo${r.enemigos.length === 1 ? '' : 's'}: ${[...new Set(nombres)].join(', ')}`.slice(0, 120);
    return guardar({
      kind: 'encuentro', title: titulo,
      summary: { n: r.enemigos.length, oficial: r.evaluacion.oficial, estimada: r.evaluacion.estimada, xp: r.evaluacion.xpBase, niveles: grupoParaGenerar().niveles.slice(0, 12) },
      data: { version: 1, enemigos: r.enemigos, evaluacion: r.evaluacion, pedido: state.pedido, objetivo: r.objetivo },
    });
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
    if (!state.guardados.length) return html`<p class="muted">Todavía no guardaste enemigos ni encuentros. Genera alguno y toca «Guardar».</p>`;
    const dif = (d) => DIFICULTADES.find((x) => x.id === d)?.label ?? d;
    return html`<ul class="en-guardados" role="list">${state.guardados.map((g) => html`<li class="card en-guardado">
      <div><strong>${g.kind === 'encuentro' ? '⚔️' : '👹'} ${g.title}</strong>
        <p class="small muted">${g.kind === 'encuentro'
          ? `Oficial: ${dif(g.summary?.oficial)} · estimada: ${dif(g.summary?.estimada)} · ${fmt(g.summary?.xp ?? 0)} PX`
          : `Base VD ${g.summary?.vd ?? '?'} · CA ${g.summary?.ca ?? '?'} · PG ${g.summary?.pg ?? '?'}`}
          · ${new Date(g.updatedAt).toLocaleDateString('es-AR')}</p></div>
      <div class="row">
        <button type="button" class="btn btn--ghost btn--sm" data-en-act="ver" data-id="${g.entryId}">👁 Ver</button>
        <button type="button" class="btn btn--ghost btn--danger-text btn--sm" data-en-act="borrar" data-id="${g.entryId}">🗑 Borrar</button>
      </div>
    </li>`)}</ul>`;
  }

  async function editar(i) {
    const e = state.resultado.enemigos[i];
    const res = await openDialog({
      title: 'Editar enemigo',
      render(body, close) {
        setHtml(body, html`<form class="stack" data-form>
          <label class="field"><span class="field__label">Nombre</span><input class="input" name="nombre" maxlength="120" value="${e.nombre}" required></label>
          <div class="row">
            <label class="field"><span class="field__label">CA</span><input class="input" type="number" name="ca" min="1" max="40" value="${e.ca}"></label>
            <label class="field"><span class="field__label">PG</span><input class="input" type="number" name="pg" min="1" max="9999" value="${e.pg}"></label>
          </div>
          <label class="field"><span class="field__label">Notas del DM</span><textarea class="textarea" name="notas" maxlength="1000" rows="3">${e.notas ?? ''}</textarea></label>
          <div class="row"><button class="btn btn--primary" type="submit">Aplicar</button></div>
        </form>`);
        body.querySelector('[data-form]').addEventListener('submit', (ev) => {
          ev.preventDefault();
          const f = new FormData(ev.target);
          close({ nombre: String(f.get('nombre')).trim().slice(0, 120), ca: Number(f.get('ca')), pg: Number(f.get('pg')), notas: String(f.get('notas')).trim().slice(0, 1000) });
        });
      },
    });
    if (!res) return;
    if (res.nombre) e.nombre = res.nombre;
    if (Number.isInteger(res.ca) && res.ca >= 1 && res.ca <= 40) e.ca = res.ca;
    if (Number.isInteger(res.pg) && res.pg >= 1 && res.pg <= 9999) e.pg = res.pg;
    e.notas = res.notas || undefined;
    if (!e.ajustes.includes('Editado por el DM.')) e.ajustes.push('Editado por el DM.');
    paint();
  }

  // ── Pintar y eventos ─────────────────────────────────────────────────────
  function paint() {
    if (!root) return;
    const VISTAS = [['analisis', '📊 Análisis'], ['generador', '⚔️ Generador'], ['guardados', '💾 Guardados']];
    setHtml(root, html`<div class="chips en-vistas" role="tablist">${VISTAS.map(([v, l]) => html`<button type="button" role="tab" class="chip-toggle ${state.vista === v ? 'is-on' : ''}" aria-selected="${state.vista === v}" data-en-vista="${v}">${l}</button>`)}</div>
      ${{ analisis: vistaAnalisis, generador: vistaGenerador, guardados: vistaGuardados }[state.vista]()}`);
  }

  async function onClick(ev) {
    const v = ev.target.closest('[data-en-vista]');
    if (v) {
      state.vista = v.dataset.enVista;
      paint();
      if (state.vista === 'generador' && !state.m) { state.m = await motor(); paint(); }
      if (state.vista === 'guardados' && !state.guardados) cargarGuardados();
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

  function onChange(ev) {
    const t = ev.target;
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
      paint();
      if (!groups().length && !state.gruposPedidos) { state.gruposPedidos = true; loadGroups?.(); }
    },
    refresh: paint,
  };
}
