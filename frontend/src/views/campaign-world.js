// Pestaña «Mundo» de una campaña: lugares, PNJ, facciones, misiones, pistas y
// notas. El DM decide qué se descubre (todos, algunos o nadie); los jugadores
// ven lo descubierto y escriben sus notas (privadas o compartidas).

import { html, raw, setHtml, formatDate } from '../ui/dom.js';
import { toast, confirmDialog, openDialog, reportError } from '../ui/feedback.js';
import {
  WORLD_KINDS, QUEST_STATUS, ATTITUDES, REVEAL, ORG_TIPOS, ORG_RELACIONES, REPUTACION,
  normalizeWorldData, normalizeSecret, normalizeOrg, questProgress, sortWorld, matchesQuery, relatedTo, nivelReputacion, iconoOrg, relacionesDe,
  ORG_DISTINCIONES, colorOrg, distincionDe,
} from '../domain/campaign-world.js';
import { campaignError } from '../services/campaign-play.js';
import { GOBIERNOS, ROLES } from '../domain/alianzas/permisos.js';

/**
 * @param {{ id: string, play: object, isDm: () => boolean, me: () => string|null,
 *   members: () => object[], canWrite: () => boolean, pcs?: () => object[] }} opts
 *   pcs = personajes de la campaña ({ pcId, mine, status, summary.name }) para las organizaciones.
 *   alianzas = alianzas de jugadores que ve este usuario (el DM, todas; cada jugador, las suyas). AgSt 1.97.
 */
export function createWorldPanel({ id, play, isDm, me, members, canWrite, pcs = () => [], alianzas = () => [] }) {
  const state = { entries: null, error: null, kind: 'todo', query: '', loading: false };
  let root = null;

  const byId = (entryId) => state.entries?.find((e) => e.entryId === entryId) ?? null;
  const mine = (e) => e.author === 'jugador' && e.memberId === me();
  const editable = (e) => (e.author === 'dm' ? isDm() : mine(e));
  const memberName = (mid) => members().find((m) => m.memberId === mid)?.name ?? '¿?';

  async function load() {
    state.loading = true;
    try {
      state.entries = (await play.world(id)).entries;
      state.error = null;
    } catch (err) {
      state.error = campaignError(err);
    }
    state.loading = false;
    paint();
  }

  /**
   * Insignia de quién lo descubrió. Con «algunos» muestra cuántos (los nombres,
   * en el detalle o al pasar el ratón): con muchos nombres se salía de la tarjeta.
   */
  function revealBadge(e, { nombres = false } = {}) {
    if (!isDm() && e.author === 'dm') return '';
    const r = REVEAL[e.reveal] ?? REVEAL.oculto;
    const lista = e.reveal === 'algunos' ? (e.revealedTo ?? []).map(memberName) : [];
    const titulo = `${r.label}${lista.length ? `: ${lista.join(', ')}` : ''}`;
    const badge = html`<span class="badge ${e.reveal === 'oculto' || e.reveal === 'autor' ? '' : 'badge--success'}" title="${titulo}">${r.icon} ${r.short}${lista.length ? ` (${lista.length})` : ''}</span>`;
    return nombres && lista.length ? html`${badge}<span class="world-who-list">${lista.map((n) => html`<span class="badge">👤 ${n}</span>`)}</span>` : badge;
  }

  // ── Organizaciones (1.91) ──
  const pcNombre = (pcId) => pcs().find((p) => p.pcId === pcId)?.summary?.name ?? 'PJ';
  const misPjs = () => pcs().filter((p) => p.mine);
  /** Texto corto con la reputación de mis PJ con una organización. */
  function misRep(e) {
    const rep = e.data?.org?.reputacion ?? {};
    const mios = misPjs().filter((p) => rep[p.pcId] !== undefined);
    if (isDm() || !mios.length) return '';
    return ` · ${mios.map((p) => `${nivelReputacion(rep[p.pcId]).icon} ${nivelReputacion(rep[p.pcId]).label}`).join(', ')}`;
  }

  /** Bloque de una organización en el detalle. */
  function orgHtml(e) {
    const o = e.data.org;
    if (!o) return '';
    const lider = o.liderId ? byId(o.liderId) : null;
    const sede = e.data.placeId ? byId(e.data.placeId) : null;
    const ocultos = isDm() ? (e.secret?.miembros ?? []) : [];
    const todos = [...o.miembros.map((m) => ({ ...m, oculto: false })), ...ocultos.map((m) => ({ ...m, oculto: true }))];
    const nombreM = (m) => (m.tipo === 'pj' ? pcNombre(m.ref) : m.tipo === 'pnj' ? (byId(m.ref)?.title ?? m.nombre) : m.nombre) || '¿?';
    const orden = (r) => { const i = o.rangos.indexOf(r); return i < 0 ? -1 : i; };
    todos.sort((a, b) => orden(b.rango) - orden(a.rango));
    const rels = relacionesDe(e, state.entries).filter((r) => byId(r.orgId));
    const repPjs = isDm() ? pcs().filter((p) => p.status === 'activo') : misPjs();
    return html`<section class="world-org">
      ${registroHtml(e, { lider, sede, publicos: o.miembros.length })}
      ${o.alianzaId && alianzaDe(o.alianzaId) ? miembrosAlianza(alianzaDe(o.alianzaId)) : ''}
      ${o.rangos.length ? html`<p class="muted"><small>Rangos: ${o.rangos.join(' → ')}</small></p>` : ''}
      ${todos.length ? html`<h3 class="camp-h2">Miembros</h3><ul class="world-org__miembros" role="list">${todos.map((m) => html`<li>
        ${m.tipo === 'pj' ? '🧝' : m.tipo === 'pnj' ? '🧑' : '•'} ${m.tipo === 'pnj' && byId(m.ref) ? html`<button type="button" class="link-btn" data-w-goto="${m.ref}">${nombreM(m)}</button>` : nombreM(m)}
        ${m.rango ? html`<span class="badge">${m.rango}</span>` : ''}${m.oculto ? html` <span class="badge" title="Sólo lo ves tú">🙈 oculto</span>` : ''}${m.nota ? html` <small class="muted">${m.nota}</small>` : ''}</li>`)}</ul>` : ''}
      ${repPjs.length ? html`<h3 class="camp-h2">${isDm() ? 'Reputación de los PJ' : 'Tu reputación'}</h3><ul class="world-org__rep" role="list">${repPjs.map((p) => {
        const v = o.reputacion[p.pcId] ?? 0;
        const n = nivelReputacion(v);
        return html`<li><span>${p.summary?.name ?? 'PJ'}</span> <span class="badge">${n.icon} ${n.label} (${v > 0 ? '+' : ''}${v})</span>
          ${isDm() && e.author === 'dm' ? html`<span class="row"><button type="button" class="btn btn--ghost btn--sm" data-w-rep="${p.pcId}" data-d="-10">−10</button><button type="button" class="btn btn--ghost btn--sm" data-w-rep="${p.pcId}" data-d="10">+10</button></span>` : ''}</li>`;
      })}</ul>` : ''}
      ${rels.length ? html`<h3 class="camp-h2">Relaciones</h3><div class="row">${rels.map((r) => html`<button type="button" class="chip-btn" data-w-goto="${r.orgId}">${ORG_RELACIONES[r.estado].icon} ${ORG_RELACIONES[r.estado].label}: ${byId(r.orgId).title}</button>`)}</div>` : ''}
    </section>`;
  }

  // ── Alianzas de jugadores (1.97) ──
  const alianzaDe = (allianceId) => alianzas().find((a) => a.allianceId === allianceId) ?? null;
  /** Alianzas que no tienen ya una Organización vinculada que este usuario vea. */
  const alianzasSueltas = () => alianzas().filter((a) => !(state.entries ?? []).some((e) => e.kind === 'faccion' && e.data?.org?.alianzaId === a.allianceId));
  const alColor = ORG_TIPOS.alianza.color;
  const nMiembros = (a) => (a?.members ?? []).length;
  const alMatch = (a) => {
    const q = state.query.trim().toLowerCase();
    return !q || `${a.name} ${a.motto ?? ''} alianza`.toLowerCase().includes(q);
  };

  function alianzaCard(a) {
    return html`<li class="world-card world-card--org world-card--alianza" style="--org:${alColor}">
      <button type="button" class="world-card__main" data-w-alianza="${a.allianceId}">
        <span class="world-card__icon" aria-hidden="true">${a.emblem?.icon ?? '🛡️'}</span>
        <span class="world-card__body">
          <strong class="world-card__title">${a.name}</strong>
          <span class="row world-card__badges"><span class="badge">👥 De jugadores</span><span class="badge">Nivel ${a.level ?? 1}</span></span>
          <span class="world-card__meta"><b class="world-card__tipo">Alianza</b> · ${nMiembros(a)} integrante${nMiembros(a) === 1 ? '' : 's'}</span>
          ${a.motto ? html`<span class="muted world-card__meta">«${a.motto}»</span>` : ''}
        </span>
      </button>
    </li>`;
  }

  /** Filas vivas de una alianza de jugadores para el registro. */
  const filasAlianza = (a) => [
    ['Gobierno', a.government ? `${GOBIERNOS[a.government]?.icon ?? ''} ${GOBIERNOS[a.government]?.label ?? a.government}` : ''],
    ['Nivel de la alianza', String(a.level ?? 1)],
    ['Integrantes actuales', String(nMiembros(a))],
    ['Terrenos', (a.lands ?? []).length ? String(a.lands.length) : ''],
  ];
  const miembrosAlianza = (a) => (a.members ?? []).length ? html`<h3 class="camp-h2">Integrantes</h3><ul class="world-org__miembros" role="list">${a.members.map((x) => html`<li>${x.npcName ? '🧑' : '🧝'} ${x.name || 'Integrante'} <span class="badge">${ROLES[x.role]?.icon ?? ''} ${ROLES[x.role]?.label ?? x.role}</span></li>`)}</ul>` : '';

  async function openAlianza(allianceId) {
    const a = alianzaDe(allianceId);
    if (!a) return;
    const action = await openDialog({
      title: `${a.emblem?.icon ?? '🛡️'} ${a.name}`,
      size: 'md',
      render(body, close) {
        setHtml(body, html`<div class="stack world-detail">
          <article class="org-reg" style="--org:${alColor}">
            <header class="org-reg__head"><span class="org-reg__kicker"><span aria-hidden="true">${a.emblem?.icon ?? '🛡️'}</span> Registro · Alianza de jugadores</span></header>
            <h3 class="org-reg__title">${a.name}</h3>
            ${a.motto ? html`<p class="org-reg__lema">«${a.motto}»</p>` : ''}
            <dl class="org-reg__datos">${filasAlianza(a).filter(([, v]) => v).map(([k, v]) => html`<div class="org-reg__fila"><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>
          </article>
          ${miembrosAlianza(a)}
          ${isDm() ? html`<p class="field__hint">Regístrala en el Mundo para darle fundación, clasificación, una distinción o un aviso de información reservada. Sus datos (nivel, integrantes, terrenos) se siguen actualizando solos.</p>` : ''}
          <div class="dialog__footer">
            <button type="button" class="btn btn--ghost" data-dialog-close>Cerrar</button>
            ${isDm() ? html`<button type="button" class="btn btn--primary" data-close="registrar">📜 Registrar en el Mundo</button>` : ''}
          </div>
        </div>`);
        body.addEventListener('click', (ev) => { const c = ev.target.closest('[data-close]')?.dataset.close; if (c) close(c); });
      },
    });
    if (action === 'registrar') {
      return editEntry('faccion', null, {
        title: a.name,
        data: { summary: '', details: '', org: { tipo: 'alianza', emblema: a.emblem?.icon ?? '', lema: a.motto ?? '', rangos: [], miembros: [], reputacion: {}, relaciones: [], fundadores: nMiembros(a) || undefined, alianzaId: a.allianceId } },
      });
    }
    return undefined;
  }

  /**
   * Ficha de registro de una organización (AgSt 1.95): marco del color de su
   * tipo, distinción con su propio color y aviso de información reservada.
   */
  function registroHtml(e, { lider = null, sede = null, publicos = 0 } = {}) {
    const o = e.data.org;
    const tipo = ORG_TIPOS[o.tipo] ?? ORG_TIPOS.otra;
    const dist = distincionDe(o);
    const matriz = o.matriz ? (state.entries ?? []).find((x) => x.kind === 'faccion' && x.entryId !== e.entryId && x.title.trim().toLowerCase() === o.matriz.trim().toLowerCase()) : null;
    const fila = (label, valor) => (valor ? html`<div class="org-reg__fila"><dt>${label}</dt><dd>${valor}</dd></div>` : '');
    const al = o.alianzaId ? alianzaDe(o.alianzaId) : null;
    const link = (x) => html`<button type="button" class="link-btn" data-w-goto="${x.entryId}">${x.title}</button>`;
    return html`<article class="org-reg ${dist ? 'is-special' : ''}" style="--org:${colorOrg(o)};${dist ? `--dist:${dist.color}` : ''}">
      <header class="org-reg__head">
        <span class="org-reg__kicker"><span aria-hidden="true">${iconoOrg(e)}</span> Registro · ${tipo.label}${o.alianzaId ? ' de jugadores' : ''}</span>
        ${dist ? html`<span class="org-reg__dist-badge">${dist.icon} ${dist.label}</span>` : ''}
      </header>
      <h3 class="org-reg__title">${e.title}</h3>
      ${o.lema ? html`<p class="org-reg__lema">«${o.lema}»</p>` : ''}
      <dl class="org-reg__datos">
        ${fila('Organización', matriz ? link(matriz) : o.matriz)}
        ${fila('Fundación', o.fundacion)}
        ${fila('Estado', o.estado)}
        ${fila('Clasificación', o.clasificacion)}
        ${fila('Integrantes fundadores', o.fundadores ? String(o.fundadores) : '')}
        ${fila('Líder', lider ? link(lider) : '')}
        ${fila('Sede', sede ? link(sede) : '')}
        ${fila('Miembros conocidos', publicos ? String(publicos) : '')}
        ${al ? filasAlianza(al).map(([k, v]) => fila(k, v)) : ''}
      </dl>
      ${dist || o.reservado ? html`<footer class="org-reg__pie">
        ${dist ? html`<p class="org-reg__dist">${dist.texto}</p>` : ''}
        ${o.reservado ? html`<p class="org-reg__reservado"><span aria-hidden="true">🔒</span> ${o.reservado}</p>` : ''}
      </footer>` : ''}
    </article>`;
  }

  function card(e) {
    const k = WORLD_KINDS[e.kind];
    const q = e.kind === 'mision' ? e.data.quest ?? {} : null;
    const prog = q ? questProgress(e) : null;
    const place = e.data.placeId ? byId(e.data.placeId) : null;
    const org = e.kind === 'faccion' ? e.data.org : null;
    const dist = org ? distincionDe(org) : null;
    return html`<li class="world-card world-card--${e.kind} ${org ? 'world-card--org' : ''} ${dist ? 'is-special' : ''} ${e.reveal === 'oculto' ? 'is-hidden' : ''}" ${org ? raw(`style="--org:${colorOrg(org)};${dist ? `--dist:${dist.color}` : ''}"`) : ''}>
      <button type="button" class="world-card__main" data-w-open="${e.entryId}">
        <span class="world-card__icon" aria-hidden="true">${e.kind === 'faccion' ? iconoOrg(e) : k.icon}</span>
        <span class="world-card__body">
          <strong class="world-card__title">${e.title}</strong>
          <span class="row world-card__badges">
            ${q ? html`<span class="badge ${QUEST_STATUS[q.status]?.badge ?? ''}">${QUEST_STATUS[q.status]?.label ?? ''}</span>` : ''}
            ${e.kind === 'pnj' && e.data.attitude && e.data.attitude !== 'desconocido' ? html`<span class="badge">${ATTITUDES[e.data.attitude].icon} ${ATTITUDES[e.data.attitude].label}</span>` : ''}
            ${dist ? html`<span class="badge org-dist-badge">${dist.icon} ${dist.label}</span>` : ''}
            ${revealBadge(e)}
            ${e.author === 'jugador' && !mine(e) ? html`<span class="badge">✍ ${memberName(e.memberId)}</span>` : ''}
          </span>
          ${e.data.role ? html`<span class="muted world-card__meta">${e.data.role}</span>` : ''}
          ${org ? html`<span class="world-card__meta"><b class="world-card__tipo">${ORG_TIPOS[org.tipo]?.label}</b>${org.matriz ? ` · ${org.matriz}` : ''}</span>` : ''}
          ${e.kind === 'faccion' && e.data.org ? html`${e.data.org.lema || misRep(e) ? html`<span class="muted world-card__meta">${e.data.org.lema ? `«${e.data.org.lema}»` : ''}${misRep(e)}</span>` : ''}` : ''}
          ${place ? html`<span class="muted world-card__meta">📍 ${place.title}</span>` : ''}
          ${e.data.summary ? html`<span class="world-card__summary">${e.data.summary}</span>` : ''}
          ${prog?.total ? html`<span class="quest-bar" title="${prog.done} de ${prog.total} objetivos"><span style="width:${Math.round((prog.done / prog.total) * 100)}%"></span></span><small class="muted">${prog.done}/${prog.total} objetivos</small>` : ''}
        </span>
      </button>
    </li>`;
  }

  function view() {
    if (state.entries == null) {
      return state.error
        ? html`<div class="callout callout--warning"><p>${state.error.userMessage ?? 'No se pudo cargar el Mundo.'}</p><button class="btn btn--ghost btn--sm" data-w-act="reload">Reintentar</button></div>`
        : html`<div class="loading" role="status"><span class="spinner"></span> Cargando el Mundo…</div>`;
    }
    const all = sortWorld(state.entries);
    const counts = Object.fromEntries(Object.keys(WORLD_KINDS).map((k) => [k, all.filter((e) => e.kind === k).length]));
    counts.faccion += alianzasSueltas().length;
    const shown = all.filter((e) => (state.kind === 'todo' || e.kind === state.kind) && matchesQuery(e, state.query));
    const groups = Object.keys(WORLD_KINDS).map((k) => [k, shown.filter((e) => e.kind === k)]).filter(([, list]) => list.length);
    const sueltas = (state.kind === 'todo' || state.kind === 'faccion') ? alianzasSueltas().filter(alMatch) : [];
    if (sueltas.length && !groups.some(([k]) => k === 'faccion')) groups.push(['faccion', []]);
    groups.sort(([a], [b]) => Object.keys(WORLD_KINDS).indexOf(a) - Object.keys(WORLD_KINDS).indexOf(b));
    const kinds = isDm() ? Object.keys(WORLD_KINDS) : ['nota'];
    return html`
      <div class="world-toolbar">
        <input class="input" type="search" placeholder="Buscar en el Mundo…" value="${state.query}" data-w-query aria-label="Buscar en el Mundo">
        ${canWrite() ? html`<div class="row">
          ${kinds.length > 1 ? html`<label class="visually-hidden" for="w-new">Tipo</label><select id="w-new" class="select select--sm" data-w-newkind>${kinds.map((k) => html`<option value="${k}">${WORLD_KINDS[k].icon} ${WORLD_KINDS[k].label}</option>`)}</select>` : ''}
          <button type="button" class="btn btn--primary btn--sm" data-w-act="new">＋ ${isDm() ? 'Nuevo' : 'Nota'}</button></div>` : ''}
      </div>
      <div class="inv-filters" role="group" aria-label="Filtrar por tipo">
        <button type="button" class="chip-btn ${state.kind === 'todo' ? 'is-on' : ''}" data-w-kind="todo" aria-pressed="${state.kind === 'todo'}">Todo (${all.length + alianzasSueltas().length})</button>
        ${Object.entries(WORLD_KINDS).filter(([k]) => counts[k]).map(([k, v]) => html`<button type="button" class="chip-btn ${state.kind === k ? 'is-on' : ''}" data-w-kind="${k}" aria-pressed="${state.kind === k}">${v.icon} ${v.plural} (${counts[k]})</button>`)}
      </div>
      ${!all.length && !alianzasSueltas().length ? html`<div class="empty-state"><h2>El Mundo está por descubrir</h2><p>${isDm()
        ? 'Crea lugares, PNJ, facciones, misiones y pistas. Empiezan ocultos: tú decides cuándo y quién los descubre.'
        : 'Aquí aparecerá lo que vayáis descubriendo. Mientras tanto, puedes escribir tus notas (privadas o para la mesa).'}</p></div>`
        : groups.length ? groups.map(([k, list]) => html`<h3 class="camp-h2">${WORLD_KINDS[k].icon} ${WORLD_KINDS[k].plural}</h3><ul class="world-list" role="list">${list.map(card)}${k === 'faccion' ? sueltas.map(alianzaCard) : ''}</ul>`)
          : html`<p class="muted">Nada coincide con la búsqueda.</p>`}`;
  }

  function paint() {
    if (!root?.isConnected) return;
    const focused = document.activeElement?.matches?.('[data-w-query]');
    const caret = focused ? document.activeElement.selectionStart : null;
    setHtml(root, view());
    if (focused) {
      const q = root.querySelector('[data-w-query]');
      q?.focus();
      if (caret != null) q?.setSelectionRange(caret, caret);
    }
  }

  // ── Detalle y edición ─────────────────────────────────────────────────

  async function openEntry(entryId) {
    const e = byId(entryId);
    if (!e) return;
    const k = WORLD_KINDS[e.kind];
    const related = relatedTo(e, state.entries);
    const q = e.data.quest;
    let objectives = q?.objectives ?? [];
    const action = await openDialog({
      title: `${e.kind === 'faccion' ? iconoOrg(e) : k.icon} ${e.title}`,
      size: 'md',
      render(body, close) {
        setHtml(body, html`<div class="stack world-detail">
          <p class="row">${revealBadge(e, { nombres: true })}${q ? html`<span class="badge ${QUEST_STATUS[q.status]?.badge ?? ''}">${QUEST_STATUS[q.status]?.label}</span>` : ''}
            ${e.data.tags?.map((t) => html`<span class="badge">#${t}</span>`) ?? ''}</p>
          ${e.data.role ? html`<p><strong>${e.data.role}</strong>${e.data.attitude && e.data.attitude !== 'desconocido' ? ` · ${ATTITUDES[e.data.attitude].icon} ${ATTITUDES[e.data.attitude].label}` : ''}</p>` : ''}
          ${e.data.summary ? html`<p class="world-detail__summary">${e.data.summary}</p>` : ''}
          ${e.data.details ? html`<div class="world-detail__text">${e.data.details}</div>` : ''}
          ${e.kind === 'faccion' ? orgHtml(e) : ''}
          ${q ? html`<section><h3 class="camp-h2">Objetivos</h3>
            ${q.objectives.length ? html`<ul class="quest-objectives" role="list">${q.objectives.map((o, i) => html`<li>
              ${isDm() ? html`<label class="check"><input type="checkbox" data-w-obj="${i}" ${o.done ? raw('checked') : ''}> <span class="${o.done ? 'is-done' : ''}">${o.text}</span></label>`
                : html`<span>${o.done ? '✅' : '⬜'} <span class="${o.done ? 'is-done' : ''}">${o.text}</span></span>`}</li>`)}</ul>` : html`<p class="muted">Sin objetivos.</p>`}
            ${q.reward ? html`<p>🏆 <strong>Recompensa:</strong> ${q.reward}</p>` : ''}</section>` : ''}
          ${related.length ? html`<section><h3 class="camp-h2">Relacionado</h3><div class="row">${related.map((r) => html`<button type="button" class="chip-btn" data-w-goto="${r.entryId}">${WORLD_KINDS[r.kind].icon} ${r.title}</button>`)}</div></section>` : ''}
          ${isDm() && e.author === 'dm' && e.secret?.text ? html`<section class="world-secret"><h3 class="camp-h2">🎲 Sólo para el DM</h3><div class="world-detail__text">${e.secret.text}</div></section>` : ''}
          <p class="muted world-detail__meta">${e.author === 'jugador' ? `✍ ${mine(e) ? 'Tu nota' : memberName(e.memberId)} · ` : ''}${e.revealedAt ? `Descubierto ${formatDate(e.revealedAt)} · ` : ''}Actualizado ${formatDate(e.updatedAt)}</p>
          <div class="dialog__footer">
            ${editable(e) ? html`<button type="button" class="btn btn--ghost btn--danger-text" data-close="delete">Eliminar</button>` : ''}
            ${isDm() && e.author === 'dm' ? html`<button type="button" class="btn btn--ghost" data-close="reveal">👁 Revelar…</button>` : ''}
            ${editable(e) ? html`<button type="button" class="btn btn--primary" data-close="edit">Editar</button>` : html`<button type="button" class="btn btn--ghost" data-dialog-close>Cerrar</button>`}
          </div>
        </div>`);
        body.addEventListener('click', (ev) => {
          const rp = ev.target.closest('[data-w-rep]');
          if (rp) {
            // El DM ajusta la reputación de un PJ (±10) sin cerrar el detalle.
            const o = e.data.org;
            const pc = rp.dataset.wRep;
            const v = Math.max(-100, Math.min(100, (o.reputacion[pc] ?? 0) + Number(rp.dataset.d)));
            e.data = { ...e.data, org: { ...o, reputacion: { ...o.reputacion, [pc]: v } } };
            save(e, { data: e.data }, { quiet: true }).then(() => { const n = nivelReputacion(v); toast(`${pcNombre(pc)}: ${n.icon} ${n.label} (${v > 0 ? '+' : ''}${v}).`, { type: 'info' }); });
            const badge = rp.closest('li')?.querySelector('.badge');
            if (badge) badge.textContent = `${nivelReputacion(v).icon} ${nivelReputacion(v).label} (${v > 0 ? '+' : ''}${v})`;
            return;
          }
          const c = ev.target.closest('[data-close]')?.dataset.close;
          if (c) close(c);
          const g = ev.target.closest('[data-w-goto]')?.dataset.wGoto;
          if (g) close(`goto:${g}`);
        });
        body.addEventListener('change', (ev) => {
          const i = ev.target.dataset?.wObj;
          if (i == null) return;
          // Copia local: varios cambios seguidos con el diálogo abierto se acumulan.
          objectives = objectives.map((o, n) => (n === Number(i) ? { ...o, done: ev.target.checked } : o));
          const allDone = objectives.length && objectives.every((o) => o.done);
          save(e, { data: { ...e.data, quest: { ...q, objectives } } }, { quiet: true }).then(() => {
            if (allDone && q.status === 'activa') toast('Todos los objetivos cumplidos. Marca la misión como completada al editarla.', { type: 'info' });
          });
        });
      },
    });
    if (!action) return;
    if (action.startsWith('goto:')) return openEntry(action.slice(5));
    if (action === 'edit') return editEntry(e.kind, e);
    if (action === 'reveal') return revealEntry(e);
    if (action === 'delete') {
      const ok = await confirmDialog({ title: `Eliminar «${e.title}»`, message: 'Se borra del Mundo. Lo que ya quedó en el registro se conserva.', confirmLabel: 'Eliminar', danger: true });
      if (!ok) return;
      try { await play.deleteWorld(id, e.entryId); toast('Eliminado.', { type: 'success' }); await load(); } catch (err) { reportError(campaignError(err)); }
    }
  }

  async function save(entry, changes, { quiet = false } = {}) {
    try {
      const next = await play.saveWorld(id, {
        entryId: entry.entryId, kind: entry.kind, title: entry.title, data: entry.data, secret: entry.secret ?? {},
        reveal: entry.reveal, revealedTo: entry.reveal === 'algunos' ? entry.revealedTo : null, ...changes,
      });
      if (!quiet) toast('Guardado.', { type: 'success' });
      await load();
      return next;
    } catch (err) {
      reportError(campaignError(err), 'No se pudo guardar.');
      return null;
    }
  }

  function revealFields(e, { forPlayer }) {
    if (forPlayer) {
      return html`<fieldset class="choice-group"><legend>Quién la ve</legend>
        ${['autor', 'todos'].map((r) => html`<label class="camp-choice camp-choice--sm"><input type="radio" name="reveal" value="${r}" ${(e?.reveal ?? 'autor') === r ? raw('checked') : ''}><span>${REVEAL[r].icon} ${r === 'todos' ? 'Compartida con la campaña' : REVEAL[r].label}</span></label>`)}
      </fieldset>`;
    }
    const current = e?.reveal ?? 'oculto';
    const players = members().filter((m) => m.status === 'activo');
    return html`<fieldset class="choice-group"><legend>¿Quién lo ha descubierto?</legend>
      ${['oculto', 'todos', 'algunos'].map((r) => html`<label class="camp-choice camp-choice--sm"><input type="radio" name="reveal" value="${r}" ${current === r ? raw('checked') : ''}><span>${REVEAL[r].icon} ${REVEAL[r].label}</span></label>`)}
      <div class="world-who" data-who ${current === 'algunos' ? '' : raw('hidden')}>
        ${players.length ? players.map((m) => html`<label class="check"><input type="checkbox" name="to" value="${m.memberId}" ${e?.revealedTo?.includes(m.memberId) ? raw('checked') : ''}> ${m.name}</label>`) : html`<p class="muted">Aún no hay jugadores aprobados.</p>`}
      </div>
    </fieldset>`;
  }

  function wireReveal(form) {
    form.addEventListener('change', (ev) => {
      if (ev.target.name === 'reveal') form.querySelector('[data-who]')?.toggleAttribute('hidden', ev.target.value !== 'algunos');
    });
  }

  async function revealEntry(e) {
    const fd = await openDialog({
      title: `Revelar «${e.title}»`,
      size: 'sm',
      render(body, close) {
        setHtml(body, html`<form class="stack camp-form" data-f>${revealFields(e, { forPlayer: false })}
          <p class="field__hint">Al descubrirlo se anota en el registro. Tus notas secretas nunca se muestran.</p>
          <div class="dialog__footer"><button type="button" class="btn btn--ghost" data-dialog-close>Cancelar</button><button class="btn btn--primary">Guardar</button></div></form>`);
        const form = body.querySelector('[data-f]');
        wireReveal(form);
        form.addEventListener('submit', (ev) => { ev.preventDefault(); close(new FormData(form)); });
      },
    });
    if (!fd) return;
    await save(e, { reveal: String(fd.get('reveal')), revealedTo: fd.getAll('to').map(String) });
  }

  async function editEntry(kind, e = null, prefill = null) {
    const k = WORLD_KINDS[kind];
    const d = e?.data ?? (prefill ? normalizeWorldData(kind, prefill.data) : normalizeWorldData(kind, {}));
    const forPlayer = !isDm() || e?.author === 'jugador';
    const places = (state.entries ?? []).filter((x) => x.kind === 'lugar' && x.entryId !== e?.entryId);
    const factions = (state.entries ?? []).filter((x) => x.kind === 'faccion');
    const npcs = (state.entries ?? []).filter((x) => x.kind === 'pnj');
    const opt = (list, current) => html`<option value="">—</option>${list.map((x) => html`<option value="${x.entryId}" ${current === x.entryId ? raw('selected') : ''}>${x.title}</option>`)}`;
    const q = d.quest ?? { status: 'activa', objectives: [], reward: '' };
    const fd = await openDialog({
      title: `${e ? 'Editar' : 'Nuevo'}: ${k.label}`,
      size: 'md',
      render(body, close) {
        setHtml(body, html`<form class="stack camp-form" data-f>
          <div class="field"><label class="field__label" for="w-title">Nombre</label><input id="w-title" class="input" name="title" required maxlength="120" value="${e?.title ?? prefill?.title ?? ''}"></div>
          ${kind === 'pnj' ? html`<div class="grid-2 grid-2--tight">
            <div class="field"><label class="field__label" for="w-role">Quién es</label><input id="w-role" class="input" name="role" maxlength="80" value="${d.role ?? ''}" placeholder="Posadero de El Ciervo Blanco"></div>
            <label class="field"><span class="field__label">Actitud</span><select class="select" name="attitude">${Object.entries(ATTITUDES).map(([a, v]) => html`<option value="${a}" ${d.attitude === a ? raw('selected') : ''}>${v.icon} ${v.label}</option>`)}</select></label>
          </div>` : ''}
          <div class="field"><label class="field__label" for="w-sum">Resumen (una o dos frases)</label><textarea id="w-sum" class="textarea" name="summary" rows="2" maxlength="600">${d.summary ?? ''}</textarea></div>
          <div class="field"><label class="field__label" for="w-det">${kind === 'nota' ? 'Nota' : 'Descripción'}</label><textarea id="w-det" class="textarea" name="details" rows="5" maxlength="8000">${d.details ?? ''}</textarea></div>
          ${kind === 'mision' ? html`
            <label class="field"><span class="field__label">Estado</span><select class="select" name="status">${Object.entries(QUEST_STATUS).map(([s, v]) => html`<option value="${s}" ${q.status === s ? raw('selected') : ''}>${v.label}</option>`)}</select></label>
            <div class="field"><label class="field__label" for="w-obj">Objetivos (uno por línea; empieza con [x] si ya está cumplido)</label><textarea id="w-obj" class="textarea" name="objectives" rows="4">${q.objectives.map((o) => `${o.done ? '[x] ' : ''}${o.text}`).join('\n')}</textarea></div>
            <div class="field"><label class="field__label" for="w-rew">Recompensa</label><input id="w-rew" class="input" name="reward" maxlength="300" value="${q.reward ?? ''}"></div>
            ${npcs.length ? html`<label class="field"><span class="field__label">Quién la encarga</span><select class="select" name="giverId">${opt(npcs, d.giverId)}</select></label>` : ''}` : ''}
          ${kind === 'faccion' ? orgCampos(e, d, npcs, factions) : ''}
          ${kind !== 'nota' && places.length ? html`<label class="field"><span class="field__label">${kind === 'lugar' ? 'Está dentro de' : kind === 'faccion' ? 'Sede' : 'Dónde'}</span><select class="select" name="placeId">${opt(places, d.placeId)}</select></label>` : ''}
          ${kind === 'pnj' && factions.length ? html`<label class="field"><span class="field__label">Organización</span><select class="select" name="factionId">${opt(factions, d.factionId)}</select></label>` : ''}
          <div class="field"><label class="field__label" for="w-tags">Etiquetas (separadas por comas)</label><input id="w-tags" class="input" name="tags" maxlength="300" value="${(d.tags ?? []).join(', ')}"></div>
          ${forPlayer ? '' : html`<div class="field world-secret"><label class="field__label" for="w-sec">🎲 Notas secretas del DM (nunca se muestran)</label><textarea id="w-sec" class="textarea" name="secret" rows="3" maxlength="8000">${e?.secret?.text ?? ''}</textarea></div>`}
          ${revealFields(e, { forPlayer })}
          <div class="dialog__footer"><button type="button" class="btn btn--ghost" data-dialog-close>Cancelar</button><button class="btn btn--primary">Guardar</button></div>
        </form>`);
        const form = body.querySelector('[data-f]');
        wireReveal(form);
        if (kind === 'faccion') wireOrg(form);
        form.querySelector('[name="title"]').focus();
        form.addEventListener('submit', (ev) => { ev.preventDefault(); if (form.reportValidity()) close(new FormData(form)); });
      },
    });
    if (!fd) return;
    const get = (n) => String(fd.get(n) ?? '');
    const data = normalizeWorldData(kind, {
      summary: get('summary'), details: get('details'), role: get('role'), attitude: get('attitude'),
      placeId: get('placeId'), factionId: get('factionId'), giverId: get('giverId'),
      tags: get('tags').split(','),
      quest: kind === 'mision' ? {
        status: get('status'), reward: get('reward'),
        objectives: get('objectives').split('\n').map((l) => l.trim()).filter(Boolean)
          .map((l) => ({ done: /^\[x\]\s*/i.test(l), text: l.replace(/^\[[x ]?\]\s*/i, '') })),
      } : undefined,
    });
    let ocultos = [];
    if (kind === 'faccion') {
      const leido = leerOrg(fd, e?.data?.org);
      data.org = normalizeOrg(leido.org);
      ocultos = leido.ocultos;
    }
    await save(e ?? { kind }, {
      kind, title: get('title').trim(), data, secret: forPlayer ? {} : normalizeSecret({ text: get('secret'), miembros: ocultos }),
      reveal: get('reveal') || null, revealedTo: get('reveal') === 'algunos' ? fd.getAll('to').map(String) : null,
    });
  }

  // ── Formulario de una organización ──
  function filaMiembro(m = {}, oculto = false) {
    const activos = pcs().filter((p) => p.status === 'activo');
    const npcs = (state.entries ?? []).filter((x) => x.kind === 'pnj');
    const ref = m.tipo === 'pj' ? `pj:${m.ref}` : m.tipo === 'pnj' ? `pnj:${m.ref}` : 'otro';
    return html`<div class="world-org__fila" data-org-fila>
      <select class="select select--sm" name="m_ref" aria-label="Miembro">
        <option value="otro" ${ref === 'otro' ? raw('selected') : ''}>Otro (escribe el nombre)</option>
        ${activos.length ? html`<optgroup label="Personajes">${activos.map((p) => html`<option value="pj:${p.pcId}" ${ref === `pj:${p.pcId}` ? raw('selected') : ''}>${p.summary?.name ?? 'PJ'}</option>`)}</optgroup>` : ''}
        ${npcs.length ? html`<optgroup label="PNJ del Mundo">${npcs.map((n) => html`<option value="pnj:${n.entryId}" ${ref === `pnj:${n.entryId}` ? raw('selected') : ''}>${n.title}</option>`)}</optgroup>` : ''}
      </select>
      <input class="input input--sm" name="m_nombre" maxlength="80" placeholder="Nombre (si es «Otro»)" value="${m.tipo === 'otro' ? m.nombre ?? '' : ''}" aria-label="Nombre">
      <input class="input input--sm" name="m_rango" maxlength="40" list="org-rangos" placeholder="Rango" value="${m.rango ?? ''}" aria-label="Rango">
      <select class="select select--sm" name="m_vis" aria-label="Quién lo ve"><option value="publico">👁 Público</option><option value="oculto" ${oculto ? raw('selected') : ''}>🙈 Oculto</option></select>
      <button type="button" class="icon-btn" data-org-quitar aria-label="Quitar miembro">×</button>
    </div>`;
  }

  function orgCampos(e, d, npcs, factions) {
    const o = d.org ?? { tipo: 'faccion', emblema: '', lema: '', rangos: [], miembros: [], reputacion: {}, relaciones: [] };
    const ocultos = e?.secret?.miembros ?? [];
    const activos = pcs().filter((p) => p.status === 'activo');
    const otras = factions.filter((x) => x.entryId !== e?.entryId);
    const rel = (orgId) => o.relaciones.find((r) => r.orgId === orgId)?.estado ?? '';
    return html`<fieldset class="choice-group world-org__form"><legend>🏛️ Organización</legend>
      <div class="grid-2 grid-2--tight">
        <label class="field"><span class="field__label">Tipo</span><select class="select" name="o_tipo">${Object.entries(ORG_TIPOS).map(([k, v]) => html`<option value="${k}" ${o.tipo === k ? raw('selected') : ''}>${v.icon} ${v.label}</option>`)}</select></label>
        <div class="field"><label class="field__label" for="o-emb">Emblema (un emoji)</label><input id="o-emb" class="input" name="o_emblema" maxlength="8" value="${o.emblema ?? ''}" placeholder="🐺"></div>
      </div>
      ${alianzas().length ? html`<label class="field"><span class="field__label">🛡️ Alianza de jugadores vinculada</span><select class="select" name="o_alianza"><option value="">— Ninguna</option>${alianzas().map((a) => html`<option value="${a.allianceId}" ${o.alianzaId === a.allianceId ? raw('selected') : ''}>${a.emblem?.icon ?? '🛡️'} ${a.name}</option>`)}</select><span class="field__hint">Su registro muestra el nivel, los integrantes y los terrenos de la alianza, siempre al día.</span></label>`
        : o.alianzaId ? html`<input type="hidden" name="o_alianza" value="${o.alianzaId}">` : ''}
      <fieldset class="choice-group world-org__registro"><legend>📜 Registro</legend>
        <div class="grid-2 grid-2--tight">
          <div class="field"><label class="field__label" for="o-matriz">Organización a la que pertenece</label><input id="o-matriz" class="input" name="o_matriz" maxlength="120" list="org-matrices" value="${o.matriz ?? ''}" placeholder="La Orden"></div>
          <div class="field"><label class="field__label" for="o-fund">Fundación</label><input id="o-fund" class="input" name="o_fundacion" maxlength="80" value="${o.fundacion ?? ''}" placeholder="Piso 1"></div>
          <div class="field"><label class="field__label" for="o-est">Estado</label><input id="o-est" class="input" name="o_estado" maxlength="60" value="${o.estado ?? ''}" placeholder="Reconocida"></div>
          <div class="field"><label class="field__label" for="o-fdr">Integrantes fundadores</label><input id="o-fdr" class="input input--num" type="number" min="0" max="9999" name="o_fundadores" value="${o.fundadores ?? ''}"></div>
        </div>
        <datalist id="org-matrices">${otras.map((x) => html`<option value="${x.title}"></option>`)}</datalist>
        <div class="field"><label class="field__label" for="o-clas">Clasificación</label><input id="o-clas" class="input" name="o_clasificacion" maxlength="120" value="${o.clasificacion ?? ''}" placeholder="Primera Alianza registrada"></div>
        <div class="grid-2 grid-2--tight">
          <label class="field"><span class="field__label">Distinción</span><select class="select" name="o_dist"><option value="">— Ninguna</option>${Object.entries(ORG_DISTINCIONES).map(([k, v]) => html`<option value="${k}" ${o.distincion?.tipo === k ? raw('selected') : ''}>${v.icon} ${v.label}</option>`)}</select></label>
          <div class="field"><span class="field__label">Color del marco</span><span class="row"><input class="world-org__color" type="color" name="o_color" value="${colorOrg(o)}" aria-label="Color del marco"><label class="check"><input type="checkbox" name="o_color_propio" ${o.color ? raw('checked') : ''}> Propio</label></span></div>
        </div>
        <div class="grid-2 grid-2--tight" data-org-dist ${o.distincion ? '' : raw('hidden')}>
          <div class="field"><label class="field__label" for="o-dlab">Etiqueta</label><input id="o-dlab" class="input" name="o_dist_etiqueta" maxlength="40" value="${o.distincion?.etiqueta ?? ''}" placeholder="${ORG_DISTINCIONES[o.distincion?.tipo]?.label ?? ''}"></div>
          <div class="field"><label class="field__label" for="o-dtxt">Texto público</label><input id="o-dtxt" class="input" name="o_dist_texto" maxlength="200" value="${o.distincion?.texto ?? ''}" placeholder="${ORG_DISTINCIONES[o.distincion?.tipo]?.texto ?? ''}"></div>
        </div>
        <div class="field"><label class="field__label" for="o-res">Aviso de información reservada</label><input id="o-res" class="input" name="o_reservado" maxlength="240" value="${o.reservado ?? ''}" placeholder="Existen condiciones adicionales que no aparecen en el registro público."></div>
        <p class="field__hint">Sin color propio, el marco usa el del tipo. La distinción tiene su propio color; el motivo real escríbelo en tus notas secretas. El aviso se muestra a quien vea la organización, sin revelar nada.</p>
      </fieldset>
      <div class="field"><label class="field__label" for="o-lema">Lema</label><input id="o-lema" class="input" name="o_lema" maxlength="160" value="${o.lema ?? ''}" placeholder="El acero no olvida"></div>
      ${npcs.length ? html`<label class="field"><span class="field__label">Líder (PNJ)</span><select class="select" name="o_lider"><option value="">—</option>${npcs.map((x) => html`<option value="${x.entryId}" ${o.liderId === x.entryId ? raw('selected') : ''}>${x.title}</option>`)}</select></label>` : ''}
      <div class="field"><label class="field__label" for="o-rangos">Rangos, de menor a mayor (uno por línea)</label><textarea id="o-rangos" class="textarea" name="o_rangos" rows="3" placeholder="Iniciado&#10;Hermano&#10;Gran Maestre">${o.rangos.join('\n')}</textarea></div>
      <datalist id="org-rangos">${o.rangos.map((r) => html`<option value="${r}"></option>`)}</datalist>
      <div class="field"><span class="field__label">Miembros</span>
        <div class="stack stack--sm" data-org-filas>${[...o.miembros.map((m) => filaMiembro(m, false)), ...ocultos.map((m) => filaMiembro(m, true))]}</div>
        <div><button type="button" class="btn btn--ghost btn--sm" data-org-add>＋ Añadir miembro</button></div>
        <p class="field__hint">Los miembros ocultos sólo los ves tú. Los PNJ que tengan esta organización en su ficha aparecen además como «Relacionado».</p></div>
      ${activos.length ? html`<div class="field"><span class="field__label">Reputación de cada PJ (−100 a +100)</span>
        <div class="world-org__reps">${activos.map((p) => html`<label class="field field--inline"><span>${p.summary?.name ?? 'PJ'}</span><input class="input input--num" type="number" min="-100" max="100" step="1" name="rep:${p.pcId}" value="${o.reputacion[p.pcId] ?? 0}"></label>`)}</div>
        <p class="field__hint">${REPUTACION.map((n) => `${n.icon} ${n.label} desde ${n.min}`).join(' · ')}. Cada jugador ve sólo la suya.</p></div>` : ''}
      ${otras.length ? html`<div class="field"><span class="field__label">Relaciones</span>
        <div class="world-org__reps">${otras.map((x) => html`<label class="field field--inline"><span>${x.title}</span><select class="select select--sm" name="rel:${x.entryId}"><option value="">—</option>${Object.entries(ORG_RELACIONES).map(([k, v]) => html`<option value="${k}" ${rel(x.entryId) === k ? raw('selected') : ''}>${v.icon} ${v.label}</option>`)}</select></label>`)}</div></div>` : ''}
    </fieldset>`;
  }

  function wireOrg(form) {
    form.addEventListener('click', (ev) => {
      if (ev.target.closest('[data-org-add]')) {
        form.querySelector('[data-org-filas]').insertAdjacentHTML('beforeend', String(filaMiembro()));
        form.querySelector('[data-org-filas]').lastElementChild?.querySelector('select')?.focus();
      }
      const q = ev.target.closest('[data-org-quitar]');
      if (q) q.closest('[data-org-fila]').remove();
    });
    // La distinción muestra sus textos por defecto como sugerencia.
    form.querySelector('[name="o_dist"]')?.addEventListener('change', (ev) => {
      const d = ORG_DISTINCIONES[ev.target.value];
      form.querySelector('[data-org-dist]')?.toggleAttribute('hidden', !d);
      form.querySelector('[name="o_dist_etiqueta"]').placeholder = d?.label ?? '';
      form.querySelector('[name="o_dist_texto"]').placeholder = d?.texto ?? '';
    });
    // Elegir un color marca «Propio»; cambiar el tipo sin color propio pone el del tipo.
    form.querySelector('[name="o_color"]')?.addEventListener('input', () => { form.querySelector('[name="o_color_propio"]').checked = true; });
    form.querySelector('[name="o_tipo"]')?.addEventListener('change', (ev) => {
      if (!form.querySelector('[name="o_color_propio"]').checked) form.querySelector('[name="o_color"]').value = ORG_TIPOS[ev.target.value]?.color ?? '#7dd3fc';
    });
    // Los rangos escritos se ofrecen al momento en los miembros.
    form.querySelector('[name="o_rangos"]')?.addEventListener('input', (ev) => {
      setHtml(form.querySelector('#org-rangos'), html`${ev.target.value.split('\n').map((r) => r.trim()).filter(Boolean).map((r) => html`<option value="${r}"></option>`)}`);
    });
  }

  function leerOrg(fd, previa = null) {
    const g = (n) => String(fd.get(n) ?? '');
    const refs = fd.getAll('m_ref').map(String);
    const nombres = fd.getAll('m_nombre').map(String);
    const rangos = fd.getAll('m_rango').map(String);
    const vis = fd.getAll('m_vis').map(String);
    const publicos = [];
    const ocultos = [];
    refs.forEach((ref, i) => {
      const [tipo, id2] = ref.includes(':') ? ref.split(/:(.*)/s) : ['otro', ''];
      const m = { tipo, ref: id2 || undefined, nombre: tipo === 'otro' ? nombres[i] : '', rango: rangos[i] };
      if (tipo === 'otro' && !nombres[i]?.trim()) return;
      (vis[i] === 'oculto' ? ocultos : publicos).push(m);
    });
    // Se conserva la reputación de los PJ que ya no están activos en la campaña.
    const reputacion = { ...(previa?.reputacion ?? {}) };
    const relaciones = [];
    for (const [k, v] of fd.entries()) {
      if (k.startsWith('rep:')) reputacion[k.slice(4)] = Number(v);
      if (k.startsWith('rel:') && v) relaciones.push({ orgId: k.slice(4), estado: String(v) });
    }
    return {
      org: {
        tipo: g('o_tipo'), emblema: g('o_emblema'), lema: g('o_lema'), liderId: g('o_lider'), rangos: g('o_rangos').split('\n'), miembros: publicos, reputacion, relaciones,
        matriz: g('o_matriz'), fundacion: g('o_fundacion'), estado: g('o_estado'), clasificacion: g('o_clasificacion'), fundadores: g('o_fundadores'),
        color: fd.get('o_color_propio') ? g('o_color') : '',
        distincion: g('o_dist') ? { tipo: g('o_dist'), etiqueta: g('o_dist_etiqueta'), texto: g('o_dist_texto') } : null,
        reservado: g('o_reservado'),
        alianzaId: g('o_alianza'),
      },
      ocultos,
    };
  }

  function onClick(ev) {
    const t = ev.target;
    const open = t.closest('[data-w-open]');
    if (open) return openEntry(open.dataset.wOpen);
    const al = t.closest('[data-w-alianza]');
    if (al) return openAlianza(al.dataset.wAlianza);
    const k = t.closest('[data-w-kind]');
    if (k) { state.kind = k.dataset.wKind; return paint(); }
    const act = t.closest('[data-w-act]')?.dataset.wAct;
    if (act === 'reload') return load();
    if (act === 'new') return editEntry(root.querySelector('[data-w-newkind]')?.value ?? 'nota');
    return undefined;
  }

  function onInput(ev) {
    if (ev.target.matches('[data-w-query]')) { state.query = ev.target.value; paint(); }
  }

  return {
    /** Pinta el panel en `el` (la vista de la campaña se vuelve a pintar entera). */
    mount(el) {
      root = el;
      el.addEventListener('click', onClick);
      el.addEventListener('input', onInput);
      paint();
      if (state.entries == null && !state.loading) load();
    },
    reload: load,
    /** Repinta (p. ej. cuando llegan las alianzas de jugadores). */
    refresh: paint,
  };
}
