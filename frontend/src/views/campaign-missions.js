// Pestaña «Misiones» de una campaña (AgSt 2.69): personales, grupales,
// gremiales (Alianzas) y generales.
//
// El DM las crea, edita y borra; los jugadores sólo las leen. Lo que llega a
// cada jugador ya viene filtrado por el servidor (missions_list): aquí no se
// esconde nada que el servidor haya enviado, ni se pide nada por id.

import { html, raw, setHtml, formatDate } from '../ui/dom.js';
import { toast, openDialog, confirmDialog, reportError } from '../ui/feedback.js';
import { campaignError } from '../services/campaign-play.js';
import { shortName } from '../domain/names.js';
import {
  CATEGORIAS, ORDEN_CATEGORIAS, TIPOS, ESTADOS, LIMITES,
  porCategoria, abierta, progreso, objetivosDeTexto, textoDeObjetivos, validarMision,
  principal, pisoPrincipal, copiaParaCampana,
} from '../domain/misiones.js';

/**
 * @param {{ id: string, play: object, isDm: () => boolean,
 *   pcs: () => Array, groups: () => Array, alliances: () => Array, loadShared: () => Promise }} opts
 */
export function createMissionsPanel({ id, play, isDm, pcs, groups, alliances, loadShared }) {
  const state = { list: null, error: null, loading: false, filtro: 'todas', terminadas: false, open: new Set() };
  let root = null;

  async function load() {
    if (state.loading) return;
    state.loading = true;
    paint();
    try {
      const res = await play.missions(id);
      state.list = res.missions ?? [];
      state.error = null;
    } catch (err) {
      state.error = campaignError(err);
    }
    state.loading = false;
    paint();
  }

  // ─────────────────────────── vista ───────────────────────────

  function targetsLine(m) {
    if (m.category === 'general') return '';
    if (!m.targets?.length) return isDm() ? html`<p class="small text-warning">⚠️ Sin destinatarios (se borraron): ningún jugador la ve.</p>` : '';
    const icon = { pc: '👤', grupo: '👥', alianza: '🛡️' };
    return html`<p class="mis-card__to small">${m.targets.map((t) => html`<span class="badge">${icon[t.kind] ?? ''} ${shortName(t.name, 28)}</span>`)}</p>`;
  }

  function card(m) {
    const est = ESTADOS[m.status] ?? ESTADOS.disponible;
    const tipo = TIPOS[m.kind] ?? TIPOS.mision;
    const pr = progreso(m);
    const open = state.open.has(m.missionId);
    return html`<li class="mis-card mis-card--${m.status} ${m.hidden ? 'is-hidden' : ''}">
      <details data-mis-open="${m.missionId}" ${open ? raw('open') : ''}>
        <summary class="mis-card__head">
          <span class="mis-card__icon" aria-hidden="true">${tipo.icon}</span>
          <span class="mis-card__title"><strong>${m.title}</strong>
            <span class="mis-card__badges">
              ${principal(m) ? html`<span class="badge badge--accent" title="Sin completarla no se sube del piso ${principal(m)} en la Tienda">⭐ Principal · Piso ${principal(m)}</span>` : ''}
              ${m.kind && m.kind !== 'mision' ? html`<span class="badge">${tipo.label}</span>` : ''}
              <span class="badge ${est.badge}">${est.icon} ${est.label}</span>
              ${pr.total ? html`<span class="badge" title="Objetivos cumplidos">${pr.hechos}/${pr.total}</span>` : ''}
              ${m.hidden ? html`<span class="badge badge--gold" title="Sólo la ves tú">🙈 Oculta</span>` : ''}
            </span></span>
        </summary>
        <div class="mis-card__body stack">
          ${targetsLine(m)}
          ${m.summary ? html`<p class="mis-card__summary">${m.summary}</p>` : ''}
          ${pr.total ? html`<ul class="mis-objs" role="list">${m.objectives.map((o) => html`<li class="${o.done ? 'is-done' : ''}"><span aria-hidden="true">${o.done ? '☑' : '☐'}</span> ${o.text}<span class="visually-hidden">${o.done ? ' (cumplido)' : ''}</span></li>`)}</ul>` : ''}
          ${m.reward ? html`<p class="small"><strong>🎁 Recompensa:</strong> ${m.reward}</p>` : ''}
          ${isDm() && m.dmNotes ? html`<p class="session-card__secret">🎲 ${m.dmNotes}</p>` : ''}
          <p class="small muted">Actualizada ${formatDate(m.updatedAt)}</p>
          ${isDm() ? html`<div class="row">
            <button type="button" class="btn btn--ghost btn--sm" data-mis="edit" data-m="${m.missionId}">✎ Editar</button>
            ${m.status === 'disponible' ? html`<button type="button" class="btn btn--ghost btn--sm" data-mis="status" data-m="${m.missionId}" data-s="en_curso">⏳ En curso</button>` : ''}
            ${abierta(m) ? html`<button type="button" class="btn btn--ghost btn--sm" data-mis="status" data-m="${m.missionId}" data-s="completada">✅ Completada</button>
              <button type="button" class="btn btn--ghost btn--sm" data-mis="status" data-m="${m.missionId}" data-s="fallida">❌ Fallida</button>` : ''}
            ${m.hidden ? html`<button type="button" class="btn btn--ghost btn--sm" data-mis="reveal" data-m="${m.missionId}">👁 Revelar</button>` : ''}
            ${play.otherDmCampaigns?.(id)?.length ? html`<button type="button" class="btn btn--ghost btn--sm" data-mis="copy" data-m="${m.missionId}" title="La misma misión en otra campaña tuya, con su propio progreso">📋 Copiar a otra campaña</button>` : ''}
            <button type="button" class="btn btn--ghost btn--sm btn--danger-text" data-mis="delete" data-m="${m.missionId}">🗑 Borrar</button>
          </div>` : ''}
        </div>
      </details>
    </li>`;
  }

  function view() {
    if (!state.list) {
      return state.error
        ? html`<div class="callout callout--warning"><p>${state.error.userMessage ?? 'No se pudieron cargar las misiones.'}</p><button type="button" class="btn btn--ghost btn--sm" data-mis="reload">Reintentar</button></div>`
        : html`<div class="loading" role="status"><span class="spinner"></span> Cargando misiones…</div>`;
    }
    const visibles = state.list.filter((m) => state.terminadas || abierta(m));
    const by = porCategoria(visibles);
    const cats = state.filtro === 'todas' ? ORDEN_CATEGORIAS : [state.filtro];
    const terminadas = state.list.filter((m) => !abierta(m)).length;
    const cuenta = porCategoria(state.list.filter((m) => state.terminadas || abierta(m)));
    return html`
      <div class="row row--between camp-section-head">
        <h2 class="camp-h2">Misiones</h2>
        ${isDm() ? html`<button type="button" class="btn btn--primary btn--sm" data-mis="new">＋ Nueva misión</button>` : ''}
      </div>
      <p class="small muted">${isDm()
        ? 'Los jugadores sólo ven las generales y las de sus personajes, sus grupos y sus Clanes (según dónde estén ahora). Las ocultas sólo las ves tú.'
        : 'Aquí ves las misiones de toda la campaña y las de tus personajes, tu grupo y tus Clanes.'}</p>
      <div class="mis-filtros" role="tablist" aria-label="Categoría">
        <button type="button" role="tab" class="camp-tab ${state.filtro === 'todas' ? 'is-on' : ''}" aria-selected="${state.filtro === 'todas'}" data-mis="filtro" data-f="todas">Todas</button>
        ${ORDEN_CATEGORIAS.map((c) => html`<button type="button" role="tab" class="camp-tab ${state.filtro === c ? 'is-on' : ''}" aria-selected="${state.filtro === c}" data-mis="filtro" data-f="${c}">
          <span aria-hidden="true">${CATEGORIAS[c].icon}</span> ${CATEGORIAS[c].label}${cuenta[c].length ? html` <span class="mis-count">${cuenta[c].length}</span>` : ''}</button>`)}
      </div>
      ${terminadas ? html`<label class="row small mis-terminadas"><input type="checkbox" data-mis-terminadas ${state.terminadas ? raw('checked') : ''}> Mostrar terminadas (${terminadas})</label>` : ''}
      ${cats.map((c) => (state.filtro === 'todas' && !by[c].length ? '' : html`<section class="mis-cat">
        <h3 class="mis-cat__title"><span aria-hidden="true">${CATEGORIAS[c].icon}</span> ${CATEGORIAS[c].label}</h3>
        ${by[c].length ? html`<ul class="mis-list" role="list">${by[c].map(card)}</ul>` : html`<p class="muted small">No hay misiones ${CATEGORIAS[c].label.toLowerCase()}${state.terminadas ? '' : ' abiertas'}.</p>`}
      </section>`))}
      ${state.filtro === 'todas' && !visibles.length ? html`<div class="empty-state"><h2>${state.list.length ? 'No hay misiones abiertas' : 'Todavía no hay misiones'}</h2>
        <p>${isDm() ? 'Crea misiones para toda la campaña, para personajes concretos, para un grupo o para un Clan.' : 'Cuando el DM te encargue algo, aparecerá aquí.'}</p></div>` : ''}`;
  }

  function paint() {
    if (root?.isConnected) setHtml(root, view());
  }

  // ─────────────────────────── formulario del DM ───────────────────────────

  const checklist = (kind, items, chosen) => (items.length
    ? html`<div class="mis-dest" data-dest="${kind}">${items.map((x) => html`<label class="row small"><input type="checkbox" name="t-${kind}" value="${x.id}" ${chosen.has(x.id) ? raw('checked') : ''}> ${x.label}</label>`)}</div>`
    : html`<p class="small muted" data-dest="${kind}">${{ pc: 'No hay personajes activos.', grupo: 'No hay grupos: créalos en Personajes.', alianza: 'No hay Clanes en la campaña.' }[kind]}</p>`);

  /** Abre el formulario. `m` = misión existente o valores iniciales (categoría, tipo, destinatarios…). */
  async function openForm(m = {}) {
    if (!isDm()) return;
    await loadShared?.().catch(() => null);
    const editing = Boolean(m.missionId);
    const chosen = new Set((m.targets ?? []).map((t) => t.id));
    const pcItems = pcs().filter((p) => p.status === 'activo' || chosen.has(p.pcId)).map((p) => ({ id: p.pcId, label: shortName(p.summary?.name ?? 'PJ', 32) }));
    const groupItems = groups().map((g) => ({ id: g.groupId, label: `${g.name} (${g.pcs.length})` }));
    const allyItems = alliances().map((a) => ({ id: a.allianceId, label: `${a.emblem?.icon ?? '🛡️'} ${a.name}` }));
    const res = await openDialog({
      title: editing ? 'Editar misión' : 'Nueva misión',
      size: 'lg',
      render(el, close) {
        setHtml(el, html`<form class="stack camp-form" data-f novalidate>
          <div class="row mis-form__top">
            <label class="field"><span class="field__label">Categoría</span><select class="select" name="category">
              ${ORDEN_CATEGORIAS.map((c) => html`<option value="${c}" ${(m.category ?? 'general') === c ? raw('selected') : ''}>${CATEGORIAS[c].icon} ${CATEGORIAS[c].uno}</option>`)}</select></label>
            <label class="field"><span class="field__label">Tipo</span><select class="select" name="kind">
              ${Object.entries(TIPOS).map(([k, t]) => html`<option value="${k}" ${(m.kind ?? 'mision') === k ? raw('selected') : ''}>${t.icon} ${t.label}</option>`)}</select></label>
            <label class="field"><span class="field__label">Estado</span><select class="select" name="status">
              ${Object.entries(ESTADOS).map(([k, s]) => html`<option value="${k}" ${(m.status ?? 'disponible') === k ? raw('selected') : ''}>${s.icon} ${s.label}</option>`)}</select></label>
          </div>
          <fieldset class="field mis-form__dest"><legend class="field__label">Para</legend>
            <p class="field__hint" data-dest-help></p>
            ${checklist('pc', pcItems, chosen)}${checklist('grupo', groupItems, chosen)}${checklist('alianza', allyItems, chosen)}
          </fieldset>
          <div class="field"><label class="field__label" for="mi-t">Título</label><input id="mi-t" class="input" name="title" required maxlength="${LIMITES.titulo}" value="${m.title ?? ''}"></div>
          <div class="field"><label class="field__label" for="mi-s">Descripción</label><textarea id="mi-s" class="textarea" name="summary" rows="4" maxlength="${LIMITES.resumen}">${m.summary ?? ''}</textarea></div>
          <div class="field"><label class="field__label" for="mi-o">Objetivos (uno por línea; «[x]» delante = cumplido)</label><textarea id="mi-o" class="textarea" name="objectives" rows="4">${textoDeObjetivos(m.objectives ?? [])}</textarea></div>
          <div class="field"><label class="field__label" for="mi-r">Recompensa</label><input id="mi-r" class="input" name="reward" maxlength="${LIMITES.recompensa}" value="${m.reward ?? ''}"></div>
          <div class="field"><label class="field__label" for="mi-p">⭐ Misión principal del piso (opcional)</label>
            <input id="mi-p" class="input mis-form__piso" name="mainFloor" type="number" min="1" max="${LIMITES.piso}" inputmode="numeric" value="${principal(m) ?? ''}" placeholder="—">
            <p class="field__hint">Para campañas por pisos: mientras no esté completada, en la Tienda no se puede subir de ese piso (puedes forzarlo). Déjalo vacío si no la usas.</p></div>
          <label class="row small"><input type="checkbox" name="hidden" ${m.hidden ? raw('checked') : ''}> 🙈 Oculta: sólo la ves tú hasta que la reveles</label>
          <div class="field world-secret"><label class="field__label" for="mi-dm">🎲 Notas del DM (sólo tú)</label><textarea id="mi-dm" class="textarea" name="dm" rows="2" maxlength="${LIMITES.notas}">${m.dmNotes ?? ''}</textarea></div>
          <p class="small text-warning" data-err hidden></p>
          <div class="dialog__footer"><button type="button" class="btn btn--ghost" data-dialog-close>Cancelar</button><button class="btn btn--primary">${editing ? 'Guardar' : 'Crear'}</button></div>
        </form>`);
        const f = el.querySelector('[data-f]');
        const sync = () => {
          const cat = CATEGORIAS[f.category.value];
          for (const d of f.querySelectorAll('[data-dest]')) d.hidden = d.dataset.dest !== cat.destino;
          f.querySelector('.mis-form__dest').hidden = !cat.destino;
          f.querySelector('[data-dest-help]').textContent = cat.ayuda;
        };
        f.category.addEventListener('change', sync);
        sync();
        f.title.focus();
        f.addEventListener('submit', (e) => {
          e.preventDefault();
          const cat = CATEGORIAS[f.category.value];
          const fd = new FormData(f);
          const piso = pisoPrincipal(fd.get('mainFloor'));
          const draft = {
            missionId: m.missionId ?? null,
            category: f.category.value, kind: f.kind.value, status: f.status.value,
            title: fd.get('title'), summary: String(fd.get('summary') ?? '').trim(), reward: String(fd.get('reward') ?? '').trim(),
            objectives: objetivosDeTexto(fd.get('objectives'), m.objectives ?? []),
            hidden: fd.get('hidden') === 'on', dmNotes: String(fd.get('dm') ?? '').trim(),
            targets: cat.destino ? fd.getAll(`t-${cat.destino}`).map((v) => ({ kind: cat.destino, id: String(v) })) : [],
            // Sólo viaja si se usa o se usaba (así funciona sin la migración 2.79).
            ...(piso !== null || m.mainFloor !== undefined ? { mainFloor: piso } : {}),
          };
          const ok = validarMision(draft);
          const err = f.querySelector('[data-err]');
          if (!ok.ok) { err.textContent = ok.error; err.hidden = false; return; }
          close(ok.mision);
        });
      },
    });
    if (!res) return;
    await run(() => play.saveMission(id, res), editing ? 'Misión guardada.' : 'Misión creada.');
  }

  async function run(fn, ok) {
    try {
      await fn();
      if (ok) toast(ok, { type: 'success' });
      await load();
    } catch (err) {
      reportError(campaignError(err), 'No se pudo guardar la misión.');
    }
  }

  /** 2.79: copia la misión a otra campaña en la que eres DM (progreso desde cero). */
  async function copyTo(m) {
    const otras = play.otherDmCampaigns(id);
    const destino = await openDialog({
      title: `Copiar «${shortName(m.title, 40)}»`,
      render(el, close) {
        setHtml(el, html`<form class="stack" data-f>
          <label class="field"><span class="field__label">A la campaña</span><select class="select" name="to">
            ${otras.map((c) => html`<option value="${c.id}">${c.name}</option>`)}</select></label>
          <p class="small muted">Llega como «Disponible», con los objetivos sin marcar.${CATEGORIAS[m.category]?.destino ? ' Sus destinatarios son de esta campaña, así que allí será General: cámbiala después si quieres.' : ''}</p>
          <div class="dialog__footer"><button type="button" class="btn btn--ghost" data-dialog-close>Cancelar</button><button class="btn btn--primary">Copiar</button></div>
        </form>`);
        const f = el.querySelector('[data-f]');
        f.addEventListener('submit', (e) => { e.preventDefault(); close(f.to.value); });
      },
    });
    if (!destino) return;
    try {
      await play.saveMission(destino, copiaParaCampana(m));
      toast(`Copiada a «${otras.find((c) => c.id === destino)?.name ?? 'la campaña'}».`, { type: 'success' });
    } catch (err) {
      reportError(campaignError(err), 'No se pudo copiar la misión.');
    }
  }

  /** Guarda la misión con algún campo cambiado (estado, revelar). */
  const patch = (m, changes) => run(() => play.saveMission(id, validarMision({ ...m, ...changes, targets: m.targets }).mision));

  async function onClick(ev) {
    const btn = ev.target.closest('[data-mis]');
    if (!btn) return;
    const m = state.list?.find((x) => x.missionId === btn.dataset.m);
    switch (btn.dataset.mis) {
      case 'reload': return load();
      case 'filtro': state.filtro = btn.dataset.f; return paint();
      case 'new': return openForm({ category: state.filtro !== 'todas' ? state.filtro : 'general' });
      case 'edit': return m && openForm(m);
      case 'status': return m && patch(m, { status: btn.dataset.s });
      case 'reveal': return m && patch(m, { hidden: false });
      case 'copy': return m && copyTo(m);
      case 'delete': {
        if (!m) return;
        const ok = await confirmDialog({ title: `¿Borrar «${shortName(m.title, 40)}»?`, message: 'Desaparece para todos. No se puede deshacer.', confirmLabel: 'Borrar', danger: true });
        if (ok) await run(() => play.deleteMission(id, m.missionId), 'Misión borrada.');
        return;
      }
      default:
    }
  }

  function onToggle(ev) {
    const d = ev.target.closest?.('[data-mis-open]');
    if (d) (d.open ? state.open.add(d.dataset.misOpen) : state.open.delete(d.dataset.misOpen));
  }

  function onChange(ev) {
    if (ev.target.matches('[data-mis-terminadas]')) { state.terminadas = ev.target.checked; paint(); }
  }

  return {
    mount(el) {
      root = el;
      el.addEventListener('click', onClick);
      el.addEventListener('toggle', onToggle, true);
      el.addEventListener('change', onChange);
      paint();
      if (!state.list && !state.loading) load();
    },
    reload: load,
    /** Para Herramientas: abre el formulario con valores iniciales. */
    newMission: (prefill) => openForm(prefill),
  };
}
