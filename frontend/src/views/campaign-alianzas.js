// Panel de Alianzas de una campaña (AgSt 1.68 · Fase 2; desde la 1.73 vive en Terrenos → 🛡️ Alianzas).
//
// DM: crea Alianzas (nombre, lema, nivel, gobierno, valor de aprobación), elige
// miembros (PJ de cualquier grupo y PNJ), roles y permisos, y crea inventarios.
// Jugadores: ven SÓLO sus Alianzas: miembros, Tesoro (depositar / retirar),
// propuestas (aprobar o votar en Mesa redonda), inventarios y registro.
// Quién ve y quién puede qué lo decide el servidor (shared_overview, RPC con permisos).
//
// El estado compartido (grupos, Alianzas, inventarios) lo carga `store`, que
// también usa la pestaña Personajes para los grupos.

import { patronMueble, efectoMueble } from '../domain/oficios/carpinteria/muebles.js';
import { html, raw, setHtml, formatDate } from '../ui/dom.js';
import { toast, confirmDialog, openDialog } from '../ui/feedback.js';
import { formatCp, coinValues } from '../domain/money.js';
import { shortName } from '../domain/names.js';
import { ROLES, PERMISOS, PERMISO_LABEL, PERMISOS_POR_ROL, GOBIERNOS, miembroDe, tienePermiso, puedeAprobar, puedeUsar, necesitaAprobacion, puedeGestionarMiembros } from '../domain/alianzas/permisos.js';
import { moveDialog } from './campaign-inventario.js';
import { VOTOS, recuento, votantesDe } from '../domain/alianzas/votacion.js';
import { NIVELES, nivelDe, costeNivelCp } from '../domain/alianzas/alianza.js';
import { CONTENEDORES, capacidadDe, reglaDe } from '../domain/alianzas/casillas.js';
import { iconoDe } from '../domain/inventory.js';
import { barraCasillas, rejillaCasillas, casilla, datos, pintarBarras } from './components/casillas.js';
import { siteDialog } from './alianza-terreno.js';
import { poblacionSection, reclutasSection, eventosSection, bandejaDm, recruitDialog, npcDialog, eventDialog } from './alianza-poblacion.js';
import { inicioAlianza, navSecciones, anclaDe } from './alianza-inicio.js';
import { textoClan } from '../domain/clanes.js';
import { enfoqueInicial, pendientes } from '../domain/alianzas/inicio.js';
import { modoObra } from '../domain/alianzas/mapa.js';
import { modoPoblacion } from '../domain/alianzas/poblacion.js';
import { createFantasmaPanel } from './alianza-fantasma.js';
import './alianzas.css';
import OFICIOS_INDICE from '../data/oficios/index.json';

export const EMBLEMAS = ['🛡️', '⚔️', '🐉', '🦅', '🐺', '🦁', '🌙', '☀️', '🔥', '🌲', '⚒️', '🗝️', '👑', '🏰', '⭐', '🌊'];

/** Estado compartido de la campaña (grupos, Alianzas, inventarios). */
export function createSharedStore({ id, alianzas, onChange }) {
  const store = {
    data: null,
    /** Sube en cada carga: lo que se guardó aparte (el registro) se vuelve a pedir. */
    version: 0,
    error: null,
    loading: false,
    /** ¿Falta aplicar la migración en Supabase? */
    get notReady() { return store.error?.code === 'server_not_ready'; },
    async load() {
      store.loading = true;
      try {
        // Primero los mapas (1.76: el Inicio muestra las obras): al cargarlos terminan las obras que tocaba,
        // y así la población ya cuenta las viviendas nuevas (1.77).
        try {
          store.sites = await alianzas.terrenos(id);
        } catch {
          store.sites = null;
        }
        // Después la población: al cobrar los meses que pasaron cambia el Tesoro (1.72), y el resumen va al final.
        try {
          store.people = await alianzas.poblacion(id);
          store.peopleError = null;
        } catch (err) {
          store.people = null;
          store.peopleError = err;
        }
        store.data = await alianzas.overview(id);
        store.version += 1;
        store.error = null;
      } catch (err) {
        store.error = err;
      }
      store.loading = false;
      onChange?.();
      return store.data;
    },
    groups: () => store.data?.groups ?? [],
    /** Población y acontecimientos de una Alianza (null si falta la migración 1.72). */
    peopleOf: (allianceId) => store.people?.alliances?.find((x) => x.allianceId === allianceId) ?? null,
    groupOf: (pcId) => (store.data?.groups ?? []).find((g) => g.pcs?.includes(pcId)) ?? null,
    /** Terrenos con mapa de una Alianza (vacío si falta la migración 1.71). */
    sitesOf: (allianceId) => (store.sites?.sites ?? []).filter((x) => x.allianceId === allianceId),
  };
  return store;
}

/** Aviso cuando el servidor todavía no tiene las funciones de Alianzas. */
export const notReadyCallout = (store) => html`<div class="callout callout--warning"><p>${store.error?.userMessage ?? 'No se pudo cargar.'}</p>
  ${store.notReady ? html`<p class="small muted">Hay que aplicar en Supabase las migraciones <code>20261202000000_alianzas.sql</code> y <code>20261203000000_alianzas_moneda.sql</code>.</p>` : ''}</div>`;

function formDialog({ title, body, submit = 'Guardar', size = 'sm' }) {
  return openDialog({
    title,
    size,
    render(el, close) {
      setHtml(el, html`<form class="stack camp-form" data-f>${body}
        <div class="dialog__footer"><button type="button" class="btn btn--ghost" data-dialog-close>Cancelar</button><button class="btn btn--primary">${submit}</button></div>
      </form>`);
      const form = el.querySelector('[data-f]');
      form.querySelector('input, select, textarea')?.focus();
      form.addEventListener('submit', (e) => { e.preventDefault(); if (form.reportValidity()) close(new FormData(form)); });
    },
  });
}

/**
 * Panel de Alianzas o de grupos sobre el mismo almacén compartido.
 * `modo` (AgSt 2.69): 'alianzas' (Terrenos → 🛡️ Alianzas: sin grupos) o
 * 'grupos' (Campaña → Personajes: el fondo y los inventarios de cada grupo).
 * Los datos son los mismos; sólo cambia qué se muestra.
 */
export function createAlianzasPanel({ id, alianzas, store, isDm, pcs, pcName, loadCharacter, modo = 'alianzas' }) {
  const ui = { acting: {}, ledgers: {}, open: new Set(), focus: null, invView: {} };
  let root = null;
  const soloGrupos = modo === 'grupos';

  const todo = () => store.data ?? { alliances: [], containers: [], groups: [], myPcs: [] };
  /** Lo que muestra este panel: en modo grupos no hay Alianzas; en modo alianzas no hay grupos. */
  const data = () => {
    const d = todo();
    return soloGrupos
      ? { ...d, alliances: [], containers: (d.containers ?? []).filter((c) => c.groupId) }
      : { ...d, groups: [] };
  };
  const system = () => data().coinSystem ?? 'dnd';
  const money = (cp) => (cp < 0 ? `−${formatCp(-cp, { system: system() })}` : formatCp(cp, { system: system() }));
  const poValue = () => coinValues(system()).gp;
  const byId = (allianceId) => data().alliances.find((a) => a.allianceId === allianceId) ?? null;
  const myMembers = (a) => (a.members ?? []).filter((mm) => mm.pcId && data().myPcs.includes(mm.pcId));
  /** El PJ con el que actúo en esta Alianza (si tengo varios). */
  const actingPc = (a) => {
    const mine = myMembers(a);
    const chosen = ui.acting[a.allianceId];
    return mine.find((mm) => mm.pcId === chosen)?.pcId ?? mine[0]?.pcId ?? null;
  };
  const me = (a) => miembroDe(a, actingPc(a));
  const canAdmin = (a) => puedeGestionarMiembros(a, actingPc(a), { esDm: isDm() });
  const nameOfKey = (a, key) => a.members.find((mm) => mm.memberKey === key)?.name ?? (key === 'dm' ? 'DM' : 'alguien');
  // 2.43: Día Fantasma (sólo el DM), con su propia pestaña.
  const fantasma = createFantasmaPanel({ id, alianzas, store, money: (cp) => money(cp), isDm });

  /** PJ con los que se puede mover en este inventario (los míos con permiso; el DM, todos los que tienen acceso). */
  function movers(c, perm = 'depositar') {
    const ctx = { esDm: false, alianzas: data().alliances, grupos: todo().groups };
    let candidates;
    if (c.groupId) candidates = todo().groups.find((g) => g.groupId === c.groupId)?.pcs ?? [];
    else candidates = (byId(c.allianceId)?.members ?? []).map((mm) => mm.pcId).filter(Boolean);
    if (!isDm()) candidates = candidates.filter((pc) => data().myPcs.includes(pc) && puedeUsar(c, pc, perm, ctx));
    return candidates.map((pcId) => ({ pcId, name: pcName(pcId) }));
  }

  async function moveItems(containerId, mode) {
    const c = data().containers.find((x) => x.containerId === containerId);
    if (!c) return;
    const list = movers(c, mode === 'depositar' ? 'depositar' : 'retirar');
    if (!list.length) return;
    const a = c.allianceId ? byId(c.allianceId) : null;
    await moveDialog({
      mode, inv: c, pcs: list, loadCharacter,
      approval: (valorCp, pcId) => (a && necesitaAprobacion(a, valorCp, pcId, { esDm: isDm() })
        ? `Vale ${money(valorCp)}, más que el límite de ${money(a.approvalCp)}: quedará pendiente hasta que ${a.government === 'mesa' ? 'la Mesa redonda lo vote' : 'lo apruebe el Líder o un administrador'}.` : ''),
      onSubmit: async ({ pcId, lineas }) => {
        const res = await run(() => (mode === 'depositar'
          ? alianzas.depositar(id, { pcId, containerId, lineas })
          : alianzas.retirar(id, { pcId, containerId, lineas })), mode === 'depositar' ? 'Guardado en el inventario.' : 'Retirado a tu ficha.');
        return Boolean(res);
      },
    });
  }

  /** 2.52: PJ que pueden colocar un mueble en la base (con permiso de depositar en la Alianza). */
  function colocadores(a) {
    const ctx = { esDm: false, alianzas: data().alliances, grupos: todo().groups };
    let candidates = (a.members ?? []).map((mm) => mm.pcId).filter(Boolean);
    if (!isDm()) candidates = candidates.filter((pc) => data().myPcs.includes(pc) && puedeUsar({ allianceId: a.allianceId }, pc, 'depositar', ctx));
    return candidates.map((pcId) => ({ pcId, name: pcName(pcId) }));
  }
  /** PJ que pueden recoger un mueble (a su ficha). */
  const recogedores = (c) => movers(c, 'retirar');

  async function ponerMueble(a) {
    const list = colocadores(a);
    if (!list.length) return;
    const fichas = await Promise.all(list.map(async (x) => ({ ...x, character: await loadCharacter(x.pcId).catch(() => null) })));
    const opciones = fichas.flatMap((f) => (f.character?.equipment?.items ?? []).map((it, index) => ({ f, it, index }))
      .filter(({ it }) => (Number(it.quantity) || 0) > 0 && patronMueble(it.carpinteria?.patron)));
    if (!opciones.length) { toast('Ninguno de tus personajes lleva un mueble de la Carpintería en el inventario.', { type: 'info' }); return; }
    const res = await openDialog({
      title: `🪑 Colocar un mueble en ${a.name}`,
      size: 'md',
      render(el, close) {
        setHtml(el, html`<form class="stack camp-form" data-f>
          <ul class="al-mueble-opciones" role="list">${opciones.map((o, i) => html`<li><label class="al-mueble-op">
            <input type="radio" name="op" value="${i}" ${i === 0 ? raw('checked') : ''}>
            <span><strong>${patronMueble(o.it.carpinteria.patron).icono} ${o.it.name}</strong>${fichas.length > 1 ? html` <small class="muted">· ${shortName(o.f.name, 24)}</small>` : ''}<br>
            <small class="muted">${efectoMueble(o.it.carpinteria.patron, o.it.carpinteria.calidad)}</small></span></label></li>`)}</ul>
          <p class="small muted">Sale de la ficha y queda en la base. Se puede recoger cuando esté vacío.</p>
          <div class="dialog__footer"><button type="button" class="btn btn--ghost" data-dialog-close>Cancelar</button><button class="btn btn--primary">Colocar</button></div></form>`);
        const form = el.querySelector('[data-f]');
        form.addEventListener('submit', (e) => { e.preventDefault(); close(opciones[Number(new FormData(form).get('op'))] ?? null); });
      },
    });
    if (!res) return;
    await run(() => alianzas.colocarMueble(id, { pcId: res.f.pcId, allianceId: a.allianceId, index: res.index, name: res.it.name }), `«${res.it.name}» ya está en la base.`);
  }

  async function quitarMueble(containerId, { vehiculo = false } = {}) {
    const c = data().containers.find((x) => x.containerId === containerId);
    const list = c ? recogedores(c) : [];
    if (!list.length) return;
    let pcId = list[0].pcId;
    if (list.length > 1) {
      const r = await openDialog({
        title: `${vehiculo ? '🛞 Recuperar' : '🪑 Recoger'} «${shortName(c.name, 30)}»`,
        size: 'sm',
        render(el, close) {
          setHtml(el, html`<form class="stack camp-form" data-f><div class="field"><label class="field__label" for="mq-pc">A la ficha de</label>
            <select id="mq-pc" class="select" name="pc">${list.map((x) => html`<option value="${x.pcId}">${x.name}</option>`)}</select></div>
            <div class="dialog__footer"><button type="button" class="btn btn--ghost" data-dialog-close>Cancelar</button><button class="btn btn--primary">${vehiculo ? 'Recuperar' : 'Recoger'}</button></div></form>`);
          const form = el.querySelector('[data-f]');
          form.addEventListener('submit', (e) => { e.preventDefault(); close(String(new FormData(form).get('pc'))); });
        },
      });
      if (!r) return;
      pcId = r;
    }
    // 2.60: un vehículo de la Construcción vuelve (vacío) a las de esa ficha.
    if (vehiculo) await run(() => alianzas.recuperarVehiculo(id, { pcId, containerId }), `«${c.name}» vuelve a los vehículos de la ficha (Oficios › Construcción).`);
    else await run(() => alianzas.recogerMueble(id, { pcId, containerId }), `«${c.name}» vuelve a la ficha.`);
  }

  /** PJ con el que organizo este inventario (null = no puedo; el DM no necesita PJ). */
  function organizerPc(c) {
    if (isDm()) return null;
    const ctx = { esDm: false, alianzas: data().alliances, grupos: todo().groups };
    const a = c.allianceId ? byId(c.allianceId) : null;
    const first = a ? actingPc(a) : null;
    const mine = [first, ...data().myPcs].filter(Boolean);
    return mine.find((pc) => puedeUsar(c, pc, 'organizar', ctx)) ?? null;
  }

  /** Inventarios a los que se pueden mover cosas desde `c` (mismo dueño; el DM, cualquiera). */
  function organizeTargets(c) {
    const others = data().containers.filter((x) => x.containerId !== c.containerId);
    if (isDm()) return others;
    const pc = organizerPc(c);
    if (!pc) return [];
    const ctx = { esDm: false, alianzas: data().alliances, grupos: todo().groups };
    return others.filter((x) => (c.allianceId ? x.allianceId === c.allianceId : x.groupId === c.groupId) && puedeUsar(x, pc, 'organizar', ctx));
  }

  async function organize(containerId) {
    const c = data().containers.find((x) => x.containerId === containerId);
    const targets = c ? organizeTargets(c) : [];
    if (!c || !targets.length || !c.stacks?.length) return;
    const ownerOf = (x) => (x.allianceId ? byId(x.allianceId)?.name : todo().groups.find((g) => g.groupId === x.groupId)?.name) ?? '';
    const res = await openDialog({
      title: `↔️ Organizar «${shortName(c.name, 30)}»`,
      size: 'md',
      render(el, close) {
        setHtml(el, html`<form class="stack camp-form" data-f>
          <div class="field"><label class="field__label" for="org-to">Mover a</label>
            <select id="org-to" class="select" name="to">${targets.map((x) => html`<option value="${x.containerId}">${(CONTENEDORES[x.kind] ?? CONTENEDORES.otro).icon} ${x.name} · ${x.used?.objeto ?? 0}/${x.slotsItems}${isDm() && ownerOf(x) ? ` · ${ownerOf(x)}` : ''}</option>`)}</select></div>
          <ul class="org-list" role="list">${c.stacks.map((st) => html`<li class="org-row">
            <span class="org-row__name" title="${st.item?.name ?? ''}">${st.item?.name ?? 'Objeto'} <small class="muted">× ${st.qty}</small></span>
            <input class="input input--sm" type="number" name="q-${st.stackId}" min="0" max="${st.qty}" step="1" value="0" aria-label="Cuántos ${st.item?.name ?? ''}">
            <button type="button" class="btn btn--ghost btn--sm" data-all="${st.stackId}" data-max="${st.qty}">Todo</button></li>`)}</ul>
          <p class="small muted">${isDm() ? 'Como DM puedes mover entre inventarios de dueños distintos; queda en el registro de los dos.' : 'Sólo entre inventarios del mismo dueño. Si no entra o no lo acepta, no se mueve nada.'}</p>
          <div class="dialog__footer"><button type="button" class="btn btn--ghost" data-dialog-close>Cancelar</button><button class="btn btn--primary">Mover</button></div></form>`);
        const form = el.querySelector('[data-f]');
        form.addEventListener('click', (e) => {
          const b = e.target.closest('[data-all]');
          if (b) form.elements[`q-${b.dataset.all}`].value = b.dataset.max;
        });
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(form);
          const lines = c.stacks.map((st) => ({ stackId: st.stackId, qty: Math.min(st.qty, Math.max(0, Math.round(Number(fd.get(`q-${st.stackId}`)) || 0))) })).filter((l) => l.qty > 0);
          if (!lines.length) { toast('Elige cuántos mover.', { type: 'info' }); return; }
          close({ to: String(fd.get('to')), lines });
        });
      },
    });
    if (!res) return;
    await run(() => alianzas.organizar(id, { pcId: organizerPc(c), fromId: c.containerId, toId: res.to, lines: res.lines }), 'Movido.');
  }

  function groupCard(g) {
    const containers = data().containers.filter((c) => c.groupId === g.groupId);
    const canMoney = !isDm() && g.pcs.some((pc) => data().myPcs.includes(pc));
    return html`<section class="card stack al-card al-group" style="${g.color ? `--group:${g.color}` : ''}">
      <header class="al-head"><span class="al-emblem" aria-hidden="true">👥</span>
        <div class="al-head__text"><h2 class="card__title al-name">${g.name}</h2>
          <p class="card__subtitle">${g.pcs.map((pc) => shortName(pcName(pc), 24)).join(' · ') || 'Sin personajes'} · sólo lo ve este grupo</p></div></header>
      <div class="al-treasury"><p class="al-label">💰 Fondo del grupo</p><p class="al-amount">${money(g.treasuryCp ?? 0)}</p>
        ${canMoney ? html`<div class="row">
          <button type="button" class="btn btn--primary btn--sm" data-al="gmoney" data-g="${g.groupId}" data-d="depositar">Depositar</button>
          <button type="button" class="btn btn--ghost btn--sm" data-al="gmoney" data-g="${g.groupId}" data-d="retirar">Retirar</button></div>` : ''}</div>
      ${containers.length ? html`<ul class="al-containers" role="list">${containers.map((c) => containerCard(c))}</ul>`
        : html`<p class="small muted">${isDm() ? 'Todavía sin carreta: créala con «＋ Carreta / inventario» en la lista de grupos.' : 'Tu grupo todavía no tiene carreta ni inventario.'}</p>`}
    </section>`;
  }

  async function run(fn, ok) {
    try {
      const res = await fn();
      if (res?.pending) toast('Pedido enviado: hace falta aprobación (queda en Propuestas).', { type: 'info' });
      else if (ok) toast(ok, { type: 'success' });
      await store.load();
      return res;
    } catch (err) {
      toast(err?.userMessage ?? 'No se pudo completar.', { type: 'error' });
      return null;
    }
  }

  // ─────────────────────────── pintar ───────────────────────────

  function levelBlock(a) {
    const n = nivelDe(a.level);
    const next = a.level < 10 ? NIVELES[a.level] : null;
    return html`<div class="al-level">
      <p><strong>Nivel ${a.level}</strong> · hasta ${n.terrenos} terreno${n.terrenos === 1 ? '' : 's'}, ${n.reclutas} reclutas y ${n.guardianes} ${n.guardianes === 1 ? 'Guardián' : 'Guardianes'}. Las Sedes se construyen sin límite de nivel.</p>
      ${next ? html`<p class="small muted">Para el nivel ${next.nivel}: ${next.requisitos} · ${money(costeNivelCp(next.nivel))}. Lo confirma el DM.</p>` : html`<p class="small muted">Nivel máximo: Gran Potencia.</p>`}
      ${isDm() && next ? html`<div class="row"><button type="button" class="btn btn--primary btn--sm" data-al="level-up" data-a="${a.allianceId}">⬆️ Subir al nivel ${next.nivel}</button></div>` : ''}
    </div>`;
  }

  /** Iniciales para el avatar de un miembro. */
  const iniciales = (n) => String(n ?? '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || '?';
  const ESTADO_PJ = { desvinculado: { icon: '🔗', label: 'Desvinculado', texto: 'Su PJ está desvinculado de la campaña: no puede actuar hasta que el DM lo vuelva a vincular.' },
    pendiente: { icon: '⏳', label: 'Pendiente', texto: 'Su PJ espera la aprobación del DM.' } };

  function memberRow(a, mm) {
    const role = ROLES[mm.role] ?? ROLES.miembro;
    const perms = mm.role === 'lider' ? PERMISOS : mm.perms ?? [];
    const admin = canAdmin(a) && (isDm() || mm.role !== 'lider');
    const estado = mm.pcId ? ESTADO_PJ[mm.pcStatus] ?? null : null;
    const sinFicha = mm.pcId && !mm.pcStatus && mm.pcStatus !== undefined;
    return html`<li class="al-member al-member--${mm.role} ${estado ? 'is-inactive' : ''}">
      <span class="al-avatar ${mm.npcName ? 'al-avatar--npc' : ''}" aria-hidden="true">${mm.npcName ? '🧑‍🌾' : iniciales(mm.name)}</span>
      <div class="al-member__body">
        <span class="al-member__name" title="${mm.name}">${mm.name}</span>
        <span class="al-member__badges">
          <span class="badge al-role al-role--${mm.role}" title="${role.label}">${role.icon} ${role.label}</span>
          ${mm.npcName ? html`<span class="badge" title="Por los PNJ vota el DM">PNJ</span>` : ''}
          ${!mm.votes ? html`<span class="badge" title="No vota en la Mesa redonda">sin voto</span>` : ''}
          ${a.government === 'mesa' && a.editorKey === mm.memberKey ? html`<span class="badge badge--success" title="Edita el mapa">🗺️ Editor</span>` : ''}
          ${estado ? html`<span class="badge badge--warning" title="${estado.texto}">${estado.icon} ${estado.label}</span>` : ''}
          ${sinFicha ? html`<span class="badge badge--warning" title="Su PJ ya no está en la campaña">⚠️ Sin ficha</span>` : ''}
        </span>
        <span class="al-perms">${perms.map((p) => html`<span class="al-perm">${PERMISO_LABEL[p]}</span>`)}</span>
      </div>
      ${admin ? html`<span class="al-member__actions">
        <button type="button" class="btn btn--ghost btn--sm" data-al="member-edit" data-a="${a.allianceId}" data-k="${mm.memberKey}" aria-label="Rol y permisos de ${mm.name}">⚙️ Rol</button>
        <button type="button" class="btn btn--ghost btn--danger-text btn--sm" data-al="member-remove" data-a="${a.allianceId}" data-k="${mm.memberKey}" aria-label="Quitar a ${mm.name}">Quitar</button>
      </span>` : ''}
    </li>`;
  }

  function proposalCard(a, pr) {
    const votantes = votantesDe(a);
    const r = recuento(votantes, pr.votes ?? {});
    const mine = myMembers(a).filter((mm) => mm.votes !== false);
    const voteKeys = isDm() ? a.members.filter((mm) => mm.npcName && mm.votes !== false).map((mm) => mm.memberKey) : mine.map((mm) => mm.memberKey);
    const open = pr.status === 'abierta';
    const author = pr.authorKey === 'dm' ? 'DM' : nameOfKey(a, pr.authorKey);
    const iAmAuthor = data().myPcs.some((pc) => pr.authorKey === `pc:${pc}`);
    const status = { abierta: '⏳ Abierta', aprobada: '✅ Aprobada', rechazada: '❌ Rechazada', cancelada: '↩️ Retirada', fallida: '⚠️ No se pudo cumplir' }[pr.status] ?? pr.status;
    return html`<li class="al-proposal ${open ? 'is-open' : ''}">
      <p><strong>${pr.title}</strong></p>
      <p class="small muted">${status} · de ${author}${pr.kind === 'retiro' || pr.kind === 'dinero' ? ` · valor ${money(pr.payload?.valueCp ?? pr.payload?.amountCp ?? 0)}` : ''}${pr.deadlineDay != null && open ? ` · cierra el día ${pr.deadlineDay}` : ''}${pr.outcome ? ` · ${pr.outcome}` : ''}</p>
      ${a.government === 'mesa' ? html`<p class="small">👍 ${r.favor} · 👎 ${r.contra} · ✋ ${r.abstencion} · faltan ${r.faltan.length} de ${r.votantes}</p>` : ''}
      ${open && a.government === 'mesa' && voteKeys.length ? voteKeys.map((k) => html`<div class="row al-vote">
          <span class="small">${nameOfKey(a, k)}${pr.votes?.[k] ? ` (votó ${VOTOS[pr.votes[k]].label.toLowerCase()})` : ''}:</span>
          ${Object.entries(VOTOS).map(([v, meta]) => html`<button type="button" class="btn btn--sm ${pr.votes?.[k] === v ? 'btn--primary' : 'btn--ghost'}" data-al="vote" data-p="${pr.proposalId}" data-k="${k}" data-v="${v}">${meta.icon} ${meta.label}</button>`)}
        </div>`) : ''}
      ${open ? html`<div class="row">
        ${a.government === 'lider' && puedeAprobar(a, actingPc(a), { esDm: isDm() }) && !iAmAuthor ? html`
          <button type="button" class="btn btn--primary btn--sm" data-al="decide" data-a="${a.allianceId}" data-p="${pr.proposalId}" data-v="1">✓ Aprobar</button>
          <button type="button" class="btn btn--ghost btn--sm" data-al="decide" data-a="${a.allianceId}" data-p="${pr.proposalId}" data-v="0">✗ Rechazar</button>` : ''}
        ${iAmAuthor && !isDm() ? html`<button type="button" class="btn btn--ghost btn--sm" data-al="decide" data-a="${a.allianceId}" data-p="${pr.proposalId}" data-v="0">Retirar mi propuesta</button>` : ''}
        ${isDm() && a.government === 'mesa' ? html`<button type="button" class="btn btn--ghost btn--sm" data-al="close" data-p="${pr.proposalId}" title="Cierra la votación con los votos que haya">Cerrar votación</button>` : ''}
      </div>` : ''}
    </li>`;
  }

  /**
   * Un inventario compartido con el aspecto del inventario del PJ (1.98):
   * barra de casillas, rejilla de objetos y de armas, y el detalle de la
   * casilla elegida.
   */
  const CAT_LABEL = { arma: '⚔️ Armas', municion: '🏹 Munición', armadura: '🛡️ Armaduras', herramienta: '🔧 Herramientas', consumible: '🧪 Consumibles', equipo: '🎒 Equipo', material: '🪨 Materiales', magico: '✨ Mágicos', tesoro: '💎 Tesoros', otro: '📦 Otros' };
  const CALIDAD_LABEL = { pobre: 'Pobre', comun: 'Común', fina: 'Fina', excepcional: 'Excepcional' };
  /** De dónde viene una pila: material de un oficio (por su referencia) o su categoría. */
  function procedencia(st) {
    const ref = String(st.item?.ref ?? '');
    const m = /^oficio-([a-z]+)-(.+)-([a-z]+)$/.exec(ref);
    if (m) {
      const of = OFICIOS_INDICE.oficios.find((o) => o.id === m[1]);
      return { oficio: of ? `${of.icono} ${of.nombre}` : m[1], calidad: CALIDAD_LABEL[m[3]] ?? m[3], texto: `Material de ${of?.nombre ?? m[1]}${CALIDAD_LABEL[m[3]] ? ` · calidad ${CALIDAD_LABEL[m[3]]}` : ''}` };
    }
    return { oficio: null, calidad: null, texto: (CAT_LABEL[st.cat] ?? CAT_LABEL.otro).replace(/^\S+\s/, '') };
  }

  /**
   * Un inventario compartido con el aspecto del inventario del PJ (1.98):
   * barra de casillas, rejilla de objetos y de armas, y el detalle de la
   * casilla elegida. 2.43: resumen por tipo, vista de lista (nombre, tipo,
   * cantidad, procedencia y valor) y la procedencia en el detalle.
   */
  /** 2.52: tarjeta de un mueble sin casillas (cama, mesa, banco de trabajo…). */
  function muebleCard(c) {
    const m = c.mueble?.carpinteria ?? {};
    const p = patronMueble(m.patron);
    return html`<li class="al-container al-inv al-mueble">
      <header class="al-inv__head"><span class="al-inv__badge" aria-hidden="true">${p?.icono ?? '🪑'}</span>
        <div class="al-inv__name"><strong>${c.name}</strong><span class="small muted">Mueble</span></div></header>
      <p class="small">${efectoMueble(m.patron, m.calidad)}</p>
      ${recogedores(c).length ? html`<div class="row al-inv__actions"><button type="button" class="btn btn--ghost btn--sm" data-al="mueble-quitar" data-c="${c.containerId}">🪑 Recoger</button></div>` : ''}
    </li>`;
  }

  function containerCard(c, a = null) {
    if (c.kind === 'mueble' && !(c.slotsItems || c.slotsWeapons)) return muebleCard(c);
    const cap = { objeto: c.slotsItems, arma: c.slotsWeapons };
    const meta = CONTENEDORES[c.kind] ?? CONTENEDORES.otro;
    const stacks = c.stacks ?? [];
    const esArma = (st) => (st.slot ?? reglaDe(st.item ?? {}, st.cat).casilla) === 'arma';
    const sel = ui.cell?.[c.containerId] ?? null;
    // El id llega del servidor como número y se guarda como texto (data-s): se comparan como texto.
    const elegido = stacks.find((st) => String(st.stackId) === String(sel)) ?? null;
    const vista = ui.invView[c.containerId] ?? 'casillas';
    const celda = (st) => casilla({
      icono: iconoDe(st.item ?? {}), cantidad: st.qty, nombre: st.item?.name ?? 'Objeto', sel: String(st.stackId) === String(sel),
      titulo: `${st.item?.name ?? 'Objeto'}${st.qty > 1 ? ` ×${st.qty}` : ''}`,
      attrs: datos({ al: 'cell', c: c.containerId, s: st.stackId }),
    });
    const objetos = stacks.filter((st) => !esArma(st));
    const armas = stacks.filter(esArma);
    const porCat = new Map();
    for (const st of stacks) porCat.set(st.cat, (porCat.get(st.cat) ?? 0) + st.qty);
    const valor = stacks.reduce((t, st) => t + (st.unitCp ?? 0) * st.qty, 0);
    const movs = (st) => (a && ui.ledgers[a.allianceId]?.rows ? ui.ledgers[a.allianceId].rows.filter((r) => r.itemName === st.item?.name).slice(0, 3) : []);
    const detalle = elegido ? (() => {
      const pr = procedencia(elegido);
      return html`<div class="inv-detail al-inv__detail">
        <p class="al-inv__title"><span class="al-inv__icon" aria-hidden="true">${iconoDe(elegido.item ?? {})}</span> <strong>${elegido.item?.name ?? 'Objeto'}</strong> <span class="badge">×${elegido.qty}</span></p>
        <dl class="al-inv__facts">
          <div><dt>Tipo</dt><dd>${CAT_LABEL[elegido.cat] ?? CAT_LABEL.otro}</dd></div>
          <div><dt>Procedencia</dt><dd>${pr.texto}</dd></div>
          ${elegido.unitCp ? html`<div><dt>Valor</dt><dd>${money(elegido.unitCp)} c/u · ${money(elegido.unitCp * elegido.qty)} en total</dd></div>` : ''}
        </dl>
        ${elegido.item?.notes ? html`<p class="small muted">${elegido.item.notes}</p>` : ''}
        ${movs(elegido).length ? html`<p class="small muted">Últimos movimientos: ${movs(elegido).map((r) => textoClan(r.text)).join(' · ')}</p>` : ''}
      </div>`;
    })() : null;
    return html`<li class="al-container al-inv">
      <header class="al-inv__head">
        <span class="al-inv__badge" aria-hidden="true">${meta.icon}</span>
        <div class="al-inv__name"><strong>${c.name}</strong><span class="small muted">${meta.label}${c.accepts ? ` · admite ${c.accepts.map((x) => (CAT_LABEL[x] ?? x).replace(/^\S+\s/, '').toLowerCase()).join(', ')}` : ''}${valor ? ` · valor ${money(valor)}` : ''}</span></div>
        ${stacks.length ? html`<div class="chips al-inv__views" role="group" aria-label="Vista del inventario">
          <button type="button" class="chip-toggle ${vista === 'casillas' ? 'is-on' : ''}" aria-pressed="${vista === 'casillas'}" data-al="inv-view" data-c="${c.containerId}" data-v="casillas" title="Casillas">▦</button>
          <button type="button" class="chip-toggle ${vista === 'lista' ? 'is-on' : ''}" aria-pressed="${vista === 'lista'}" data-al="inv-view" data-c="${c.containerId}" data-v="lista" title="Lista">☰</button></div>` : ''}
      </header>
      ${barraCasillas({
        etiqueta: `${meta.icon} ${c.name}${c.name.trim().toLowerCase() === meta.label.toLowerCase() ? '' : ` · ${meta.label}`}`,
        medidores: [{ icono: '📦', usadas: c.used?.objeto ?? 0, max: cap.objeto, titulo: 'Casillas de objetos' },
          ...(cap.arma ? [{ icono: '⚔️', usadas: c.used?.arma ?? 0, max: cap.arma, titulo: 'Casillas de armas' }] : [])],
      })}
      ${porCat.size ? html`<ul class="al-inv__cats" role="list" aria-label="Contenido por tipo">${[...porCat].map(([cat, n]) => html`<li class="al-inv__cat al-inv__cat--${cat}">${CAT_LABEL[cat] ?? CAT_LABEL.otro} <strong>${n}</strong></li>`)}</ul>` : ''}
      ${!stacks.length ? html`<div class="al-emptybox al-emptybox--inv"><span aria-hidden="true">${meta.icon}</span>
          <p><strong>Vacío</strong><br><span class="small muted">${movers(c).length ? 'Deposita objetos de tu ficha o materiales de tus bolsas de Oficios.' : 'Todavía no hay nada guardado.'}${isDm() && a ? ' El DM también puede llenarlo con el 👻 Día Fantasma.' : ''}</span></p></div>`
        : vista === 'lista' ? html`<div class="fx-table-wrap"><table class="fx-table al-inv__table">
            <thead><tr><th scope="col">Nombre</th><th scope="col">Tipo</th><th scope="col" class="num">Cantidad</th><th scope="col">Procedencia</th><th scope="col" class="num">Valor</th></tr></thead>
            <tbody>${stacks.map((st) => { const pr = procedencia(st); return html`<tr class="${String(st.stackId) === String(sel) ? 'is-on' : ''}">
              <td><button type="button" class="al-inv__link" data-al="cell" data-c="${c.containerId}" data-s="${st.stackId}">${iconoDe(st.item ?? {})} ${st.item?.name ?? 'Objeto'}</button></td>
              <td>${(CAT_LABEL[st.cat] ?? CAT_LABEL.otro).replace(/^\S+\s/, '')}</td><td class="num">×${st.qty}</td>
              <td>${pr.oficio ? html`${pr.oficio}${pr.calidad ? html` <span class="fx-cal fx-cal--${String(st.item.ref).split('-').at(-1)}">${pr.calidad}</span>` : ''}` : html`<span class="muted">—</span>`}</td>
              <td class="num">${st.unitCp ? money(st.unitCp * st.qty) : html`<span class="muted">—</span>`}</td></tr>`; })}</tbody></table></div>
            ${detalle ?? ''}`
          : html`<div class="inv-grids">
            ${rejillaCasillas({ titulo: '📦 Objetos', celdas: objetos.map(celda), cap: cap.objeto, usadas: c.used?.objeto ?? objetos.length })}
            ${cap.arma || armas.length ? rejillaCasillas({ titulo: '⚔️ Armas', celdas: armas.map(celda), cap: cap.arma, usadas: c.used?.arma ?? armas.length, clase: 'inv-grid--weapons' }) : ''}
            ${detalle ?? html`<p class="muted inv-grids__hint"><small>Toca una casilla para ver el objeto.</small></p>`}
          </div>`}
      <div class="row al-inv__actions">
        ${movers(c).length ? html`<button type="button" class="btn btn--primary btn--sm" data-al="deposit" data-c="${c.containerId}">⬇️ Depositar</button>` : ''}
        ${movers(c, 'retirar').length && stacks.length ? html`<button type="button" class="btn btn--ghost btn--sm" data-al="withdraw" data-c="${c.containerId}">⬆️ Retirar</button>` : ''}
        ${stacks.length && organizeTargets(c).length ? html`<button type="button" class="btn btn--ghost btn--sm" data-al="organize" data-c="${c.containerId}">↔️ Organizar</button>` : ''}
        ${isDm() && c.kind !== 'mueble' ? html`<button type="button" class="btn btn--ghost btn--sm" data-al="container-edit" data-c="${c.containerId}" ${a ? raw(`data-a="${a.allianceId}"`) : ''}>✏️ Capacidad</button>` : ''}
        ${isDm() && a && c.kind !== 'mueble' ? html`<button type="button" class="btn btn--ghost btn--sm" data-al="focus" data-f="fantasma">👻 Día Fantasma</button>` : ''}
        ${c.kind === 'mueble' && !stacks.length && recogedores(c).length ? html`<button type="button" class="btn btn--ghost btn--sm" data-al="mueble-quitar" data-c="${c.containerId}" title="Vacío: vuelve a tu ficha">🪑 Recoger</button>` : ''}
        ${c.mueble?.vehiculo && !stacks.length && recogedores(c).length ? html`<button type="button" class="btn btn--ghost btn--sm" data-al="vehiculo-quitar" data-c="${c.containerId}" title="Vacío: vuelve a los vehículos de tu ficha">🛞 Recuperar</button>` : ''}
      </div>
      ${c.mueble?.vehiculo ? html`<p class="small muted">Un vehículo hecho en la Construcción.${stacks.length ? ' Para recuperarlo, primero vacíalo.' : ''}</p>` : ''}
      ${c.kind === 'mueble' ? html`<p class="small muted">${efectoMueble(c.mueble?.carpinteria?.patron, c.mueble?.carpinteria?.calidad)}${stacks.length ? ' Para recogerlo, primero vacíalo.' : ''}</p>` : ''}
    </li>`;
  }

  /** El servidor anota el dinero en pc: aquí se muestra en las monedas de la campaña. */
  const ledgerText = (r) => textoClan(r.amountCp != null ? String(r.text).replace(`${r.amountCp} pc`, money(Number(r.amountCp))) : r.text);

  function ledgerBlock(a) {
    const l = ui.ledgers[a.allianceId];
    return html`<details class="al-ledger" id="${anclaDe('ledger', a.allianceId)}" data-al-ledger="${a.allianceId}" ${ui.open.has(`ledger:${a.allianceId}`) ? raw('open') : ''}>
      <summary>📜 Registro de movimientos</summary>
      ${!l ? html`<p class="small muted">Cargando…</p>`
        : l.error ? html`<p class="small muted">${l.error}</p>`
          : l.rows.length ? html`<ul class="small al-ledger__list">${l.rows.map((r) => html`<li><span class="muted">${r.day != null ? `Día ${r.day} · ` : ''}${formatDate(r.at)}</span> — ${ledgerText(r)}</li>`)}</ul>
              ${l.more ? html`<button type="button" class="btn btn--ghost btn--sm" data-al="ledger-more" data-a="${a.allianceId}">Ver más</button>` : ''}`
            : html`<p class="small muted">Todavía no hay movimientos.</p>`}
    </details>`;
  }

  function allianceCard(a) {
    const gov = GOBIERNOS[a.government] ?? GOBIERNOS.lider;
    const mine = myMembers(a);
    const acting = actingPc(a);
    const m = me(a);
    const canMoney = isDm() ? false : tienePermiso(m, 'dinero');
    const containers = data().containers.filter((c) => c.allianceId === a.allianceId);
    // 2.52: los muebles van aparte, al lado de los inventarios de la Alianza.
    const muebles = containers.filter((c) => c.kind === 'mueble');
    const generales = containers.filter((c) => c.kind !== 'mueble');
    const open = (a.proposals ?? []).filter((p) => p.status === 'abierta');
    const closed = (a.proposals ?? []).filter((p) => p.status !== 'abierta');
    const editor = a.government === 'mesa' ? (a.editorKey ? nameOfKey(a, a.editorKey) : 'nadie todavía') : null;
    const ocupadas = containers.reduce((t, c) => t + (c.used?.objeto ?? 0) + (c.used?.arma ?? 0), 0);
    const totales = containers.reduce((t, c) => t + (c.slotsItems ?? 0) + (c.slotsWeapons ?? 0), 0);
    const pjs = a.members.filter((mm) => mm.pcId);
    return html`<section class="card stack al-card al-card--alianza">
      <header class="al-head al-hero">
        <span class="al-emblem al-hero__emblem" aria-hidden="true">${a.emblem?.icon ?? '🛡️'}</span>
        <div class="al-head__text">
          <p class="al-hero__kicker">Clan · ${gov.label}</p>
          <h2 class="card__title al-name">${a.name}</h2>
          ${a.motto ? html`<p class="card__subtitle al-motto">«${a.motto}»</p>` : ''}
          <ul class="al-hero__people" role="list" aria-label="Miembros">${a.members.slice(0, 7).map((mm) => html`<li class="al-avatar al-avatar--sm ${mm.npcName ? 'al-avatar--npc' : ''} al-member--${mm.role}" title="${mm.name}">${mm.npcName ? '🧑‍🌾' : iniciales(mm.name)}</li>`)}
            ${a.members.length > 7 ? html`<li class="al-avatar al-avatar--sm al-avatar--more">+${a.members.length - 7}</li>` : ''}
            <li class="al-hero__count small">${pjs.length} PJ${a.members.length > pjs.length ? ` · ${a.members.length - pjs.length} PNJ` : ''}${totales ? ` · 🎒 ${ocupadas}/${totales} casillas` : ''}</li></ul>
          <p class="row"><span class="badge">⭐ Nivel ${a.level}</span><span class="badge" title="${gov.texto}">${gov.icon} ${gov.label}</span>
            ${editor ? html`<span class="badge" title="Quién edita el mapa">🗺️ ${editor}</span>` : ''}
            ${a.government === 'lider' && !a.members.some((mm) => mm.role === 'lider') ? html`<span class="badge badge--warning" title="En modo Líder, sin Líder nadie aprueba ni edita el mapa">⚠️ Sin Líder</span>` : ''}
            ${a.approvalCp ? html`<span class="badge" title="Retiros por encima de este valor necesitan aprobación">🔐 ${money(a.approvalCp)}</span>` : ''}</p>
        </div>
        ${isDm() ? html`<div class="al-hero__acciones"><button type="button" class="btn btn--ghost btn--sm" data-al="edit" data-a="${a.allianceId}">✏️ Editar</button>
          <button type="button" class="btn btn--ghost btn--sm btn--danger-text" data-al="dissolve" data-a="${a.allianceId}" title="Borra el Clan y todo lo suyo">🗑 Disolver</button></div>` : ''}
      </header>
      ${mine.length > 1 ? html`<label class="row small">Actúas como
        <select class="select select--sm" data-al-acting="${a.allianceId}">${mine.map((mm) => html`<option value="${mm.pcId}" ${mm.pcId === acting ? raw('selected') : ''}>${shortName(mm.name, 30)}</option>`)}</select></label>` : ''}

      ${navSecciones(a, { badges: navBadges(a) })}
      ${inicioAlianza(a, {
        isDm: isDm(), pcId: acting, myPcs: data().myPcs, money, people: store.peopleOf(a.allianceId), sites: store.sitesOf(a.allianceId),
        day: store.sites?.day ?? store.people?.day ?? 0, ledger: ui.ledgers[a.allianceId]?.rows ?? null, ledgerText,
        puede: { dinero: canMoney, construir: Boolean(modoObra(a, acting, { esDm: isDm() })), reclutar: Boolean(store.peopleOf(a.allianceId) && modoPoblacion(a, acting, { esDm: isDm() })), proponer: Boolean(m || isDm()) },
      })}
      ${levelBlock(a)}

      <details class="al-section" id="${anclaDe('members', a.allianceId)}" ${ui.open.has(`members:${a.allianceId}`) ? raw('open') : ''} data-al-open="members:${a.allianceId}">
        <summary>👥 Miembros <span class="al-count">${a.members.length}</span></summary>
        ${a.members.length ? html`<ul class="al-members al-members--cards" role="list">${a.members.map((mm) => memberRow(a, mm))}</ul>`
          : html`<div class="al-emptybox"><span aria-hidden="true">👥</span><p><strong>Todavía no tiene miembros</strong><br><span class="small muted">${canAdmin(a) ? 'Suma personajes de la campaña o PNJ.' : 'El DM o un administrador los suma.'}</span></p></div>`}
        ${canAdmin(a) ? html`<div class="row">
          <button type="button" class="btn btn--ghost btn--sm" data-al="member-add" data-a="${a.allianceId}">＋ Personaje</button>
          ${isDm() ? html`<button type="button" class="btn btn--ghost btn--sm" data-al="npc-add" data-a="${a.allianceId}">＋ PNJ</button>` : ''}</div>` : ''}
      </details>

      <details class="al-section" id="${anclaDe('lands', a.allianceId)}" data-al-open="lands:${a.allianceId}" ${ui.open.has(`lands:${a.allianceId}`) ? raw('open') : ''}>
        <summary>🏞️ Terrenos (${(a.lands ?? []).length}/${nivelDe(a.level).terrenos})</summary>
        ${(a.lands ?? []).length ? html`<ul class="al-containers" role="list">${a.lands.map((l) => html`<li class="al-container">
            <p><strong>${l.plot?.name ?? l.plotId}</strong></p>
            <p class="small muted">${[l.plot?.floor ? `Piso ${l.plot.floor}` : null, l.plot?.size, l.plot?.parcelas ? `${l.plot.parcelas * 100} m²` : null, `comprado por ${money(l.priceCp)}`].filter(Boolean).join(' · ')}</p>
            <div class="row"><button type="button" class="btn btn--primary btn--sm" data-al="site" data-a="${a.allianceId}" data-plot="${l.plotId}">🗺️ Mapa y obras</button></div>
          </li>`)}</ul>` : html`<p class="small muted">${nivelDe(a.level).terrenos ? 'Todavía no tiene terrenos. Se compran en la Tienda, con el vendedor de terrenos de cada piso («Para el Clan»).' : 'Con nivel 1 el Clan todavía no puede tener terrenos (desde nivel 2).'}</p>`}
      </details>

      ${poblacionSection(a, store.peopleOf(a.allianceId), { isDm: isDm(), actingPc: acting, money, open: ui.open.has(`pop:${a.allianceId}`) })}
      ${reclutasSection(a, store.peopleOf(a.allianceId), { isDm: isDm(), actingPc: acting, money, open: ui.open.has(`rec:${a.allianceId}`), day: store.people?.day ?? 0 })}
      ${!store.people && store.peopleError?.code === 'server_not_ready' ? html`<p class="small muted">Para la población y los acontecimientos hay que aplicar la migración <code>20261206000000_alianzas_poblacion.sql</code>.</p>` : ''}

      <details class="al-section" id="${anclaDe('inv', a.allianceId)}" data-al-open="inv:${a.allianceId}" ${ui.open.has(`inv:${a.allianceId}`) ? raw('open') : ''}>
        <summary>🎒 Inventarios <span class="al-count">${containers.length}</span></summary>
        <div class="al-inv-cols">
          <div class="al-inv-col">
            <h4 class="al-inv-col__title">🎒 Del Clan</h4>
            ${generales.length ? html`<ul class="al-containers" role="list">${generales.map((c) => containerCard(c, a))}</ul>`
              : html`<div class="al-emptybox"><span aria-hidden="true">🎒</span><p><strong>Sin inventarios</strong><br><span class="small muted">${isDm() ? 'Crea su primer inventario (por ejemplo, la Sede): ahí se guardan objetos y materiales de los Oficios.' : 'Cuando el DM le cree uno, aquí se guardarán objetos y materiales.'}</span></p></div>`}
            ${isDm() ? html`<button type="button" class="btn btn--ghost btn--sm" data-al="container-new" data-a="${a.allianceId}">＋ Inventario</button>` : ''}
          </div>
          <div class="al-inv-col al-inv-col--muebles">
            <h4 class="al-inv-col__title">🪑 Muebles <span class="al-count">${muebles.length}</span></h4>
            ${muebles.length ? html`<ul class="al-containers" role="list">${muebles.map((c) => containerCard(c, a))}</ul>`
              : html`<div class="al-emptybox al-emptybox--sm"><span aria-hidden="true">🪑</span><p class="small muted">Cofres, estanterías, baúles y armarios son inventarios aparte, al lado de los del Clan (no se suman). Las camas, mesas, sillas, el banco de trabajo y el escritorio dan su efecto. Se hacen en la 🪚 Carpintería.</p></div>`}
            ${colocadores(a).length ? html`<button type="button" class="btn btn--ghost btn--sm" data-al="mueble-poner" data-a="${a.allianceId}">＋ Colocar un mueble</button>` : ''}
          </div>
        </div>
      </details>

      <details class="al-section" id="${anclaDe('props', a.allianceId)}" ${open.length || ui.open.has(`props:${a.allianceId}`) ? raw('open') : ''} data-al-open="props:${a.allianceId}">
        <summary>🗳️ Propuestas ${open.length ? html`<span class="badge badge--warning">${open.length} abierta${open.length === 1 ? '' : 's'}</span>` : ''}</summary>
        ${open.length ? html`<ul class="al-proposals" role="list">${open.map((p) => proposalCard(a, p))}</ul>` : html`<div class="al-emptybox al-emptybox--sm"><span aria-hidden="true">🗳️</span><p class="small muted">No hay propuestas abiertas.</p></div>`}
        ${(m || isDm()) ? html`<div class="row">
          <button type="button" class="btn btn--ghost btn--sm" data-al="propose" data-a="${a.allianceId}">＋ Propuesta</button>
          ${a.government === 'mesa' ? html`<button type="button" class="btn btn--ghost btn--sm" data-al="propose-editor" data-a="${a.allianceId}">🗺️ Elegir editor del mapa</button>` : ''}</div>` : ''}
        ${closed.length ? html`<details><summary class="small">Cerradas en los últimos 14 días (${closed.length})</summary><ul class="al-proposals" role="list">${closed.map((p) => proposalCard(a, p))}</ul></details>` : ''}
      </details>

      ${eventosSection(a, store.peopleOf(a.allianceId), { isDm: isDm(), actingPc: acting, money, open: ui.open.has(`ev:${a.allianceId}`) })}

      ${ledgerBlock(a)}
    </section>`;
  }

  // ── Vista enfocada (1.76): una Alianza o un grupo a la vez, con pestañas si hay varios ──
  function focusItems(list = data().alliances) {
    // En modo grupos, siempre las pestañas de los grupos (aunque haya uno solo no se muestran).
    return [
      ...data().groups.map((g) => ({ key: `g:${g.groupId}`, icon: '👥', label: g.name, dot: 0 })),
      ...list.map((a) => ({ key: `a:${a.allianceId}`, icon: a.emblem?.icon ?? '🛡️', label: a.name, dot: navBadges(a).inicio ?? 0 })),
      // 2.43: el Día Fantasma tiene su propio apartado (sólo el DM y si hay Alianzas).
      ...(isDm() && list.length && !soloGrupos ? [{ key: 'fantasma', icon: '👻', label: 'Día Fantasma', dot: 0, extra: true }] : []),
    ];
  }
  function currentFocus() {
    const items = focusItems();
    if (!items.some((x) => x.key === ui.focus)) ui.focus = enfoqueInicial({ alliances: data().alliances, groups: data().groups, myPcs: data().myPcs, esDm: isDm(), peso: (a) => navBadges(a).inicio ?? 0 });
    return ui.focus;
  }
  const focusedAlliance = () => { const f = currentFocus(); return f?.startsWith('a:') ? byId(f.slice(2)) : null; };
  const focusedGroup = () => { const f = currentFocus(); return f?.startsWith('g:') ? data().groups.find((g) => g.groupId === f.slice(2)) ?? null : null; };
  function focusTabs(list) {
    const items = focusItems(list);
    if (items.length < 2) return '';
    return html`<div class="al-focus" role="tablist" aria-label="${soloGrupos ? 'Grupos' : 'Clanes'}">${items.map((x) => html`
      <button type="button" role="tab" class="camp-tab ${x.extra ? 'al-focus__extra' : ''} ${x.key === currentFocus() ? 'is-on' : ''}" aria-selected="${x.key === currentFocus()}" data-al="focus" data-f="${x.key}">
        <span aria-hidden="true">${x.icon}</span> ${shortName(x.label, 24)}${x.dot ? html` <span class="camp-dot" title="Esperan algo de ti">${x.dot}</span>` : ''}</button>`)}</div>`;
  }
  /** Números para la barra de secciones: lo que espera algo de mí en cada una. */
  function navBadges(a) {
    const t = pendientes(a, { pcId: actingPc(a), myPcs: data().myPcs, esDm: isDm(), people: store.peopleOf(a.allianceId), sites: store.sitesOf(a.allianceId) });
    const by = {};
    for (const x of t) by[x.seccion] = (by[x.seccion] ?? 0) + 1;
    by.inicio = t.length;
    return by;
  }
  /** Abre una sección y la muestra. */
  function jump(allianceId, sec) {
    const key = sec === 'ledger' ? `ledger:${allianceId}` : `${sec}:${allianceId}`;
    if (sec !== 'inicio') ui.open.add(key);
    if (sec === 'ledger' && !ui.ledgers[allianceId]) loadLedger(allianceId);
    paint();
    const el = root?.querySelector(`#${CSS.escape(anclaDe(sec, allianceId))}`);
    if (el) {
      el.scrollIntoView({ block: 'start' });
      el.querySelector('summary, h3, button')?.focus({ preventScroll: true });
    }
  }

  function paint() {
    if (!root) return;
    // Tras cada cambio el registro puede tener líneas nuevas: se vuelve a pedir al mostrarlo.
    if (ui.ledgerVersion !== store.version) {
      ui.ledgerVersion = store.version;
      for (const aid of Object.keys(ui.ledgers)) {
        delete ui.ledgers[aid];
        if (ui.open.has(`ledger:${aid}`)) loadLedger(aid);
      }
    }
    if (store.error && !store.data) { setHtml(root, notReadyCallout(store)); return; }
    if (!store.data) { setHtml(root, html`<div class="loading" role="status"><span class="spinner"></span> Cargando ${soloGrupos ? 'los grupos' : 'los Clanes'}…</div>`); return; }
    const list = data().alliances;
    if (soloGrupos) {
      // Fondo e inventarios de los grupos (para el DM, todos; para un jugador, el suyo).
      if (!data().groups.length) { setHtml(root, ''); return; }
      setHtml(root, html`<h3 class="camp-h2 al-groups-title">${isDm() ? '💰 Fondos e inventarios de los grupos' : '💰 Fondo e inventario de tu grupo'}</h3>
        ${focusTabs(list)}
        ${focusedGroup() ? groupCard(focusedGroup()) : ''}`);
      pintarBarras(root);
      for (const d of root.querySelectorAll('[data-al-open]')) {
        d.addEventListener('toggle', () => (d.open ? ui.open.add(d.dataset.alOpen) : ui.open.delete(d.dataset.alOpen)));
      }
      return;
    }
    setHtml(root, html`
      <div class="row row--between camp-section-head">
        <h2 class="camp-h2">Clanes (${list.length})</h2>
        ${isDm() ? html`<button type="button" class="btn btn--primary btn--sm" data-al="new">＋ Crear Clan</button>` : ''}
      </div>
      ${isDm() ? bandejaDm(list, store.people?.alliances, { isDm: true, actingPc: null, money }) : ''}
      ${focusTabs(list)}
      ${focusedGroup() ? groupCard(focusedGroup()) : ''}
      ${focusedAlliance() ? allianceCard(focusedAlliance()) : ''}
      ${currentFocus() === 'fantasma' ? html`<div data-fx-slot></div>` : ''}
      ${list.length ? '' : html`<div class="empty-state al-empty">
        <p class="al-empty__icon" aria-hidden="true">🛡️</p>
        <p>${isDm() ? 'Todavía no hay Clanes. Créalo cuando el grupo consiga el permiso del Gremio en el Piso 5, o dáselo tú desde el principio.' : 'Todavía no perteneces a ningún Clan. En el Piso 5, el Gremio da el permiso para formar uno; también puede dártelo el DM.'}</p>
      </div>`}`);
    pintarBarras(root);
    const fx = root.querySelector('[data-fx-slot]');
    if (fx) fantasma.mount(fx);
    // El Inicio muestra lo último del registro de la Alianza que se mira.
    const fa = focusedAlliance();
    if (fa && !ui.ledgers[fa.allianceId]) loadLedger(fa.allianceId);
    // El registro se carga al abrirlo.
    for (const d of root.querySelectorAll('[data-al-ledger]')) {
      d.addEventListener('toggle', () => {
        const aid = d.dataset.alLedger;
        if (d.open) { ui.open.add(`ledger:${aid}`); if (!ui.ledgers[aid]) loadLedger(aid); } else ui.open.delete(`ledger:${aid}`);
      });
    }
    for (const d of root.querySelectorAll('[data-al-open]')) {
      d.addEventListener('toggle', () => (d.open ? ui.open.add(d.dataset.alOpen) : ui.open.delete(d.dataset.alOpen)));
    }
  }

  async function loadLedger(allianceId, { more = false } = {}) {
    const prev = ui.ledgers[allianceId];
    const before = more ? prev?.rows.at(-1)?.id ?? null : null;
    try {
      const rows = await alianzas.ledger(id, { allianceId, beforeId: before, limit: 30 });
      ui.ledgers[allianceId] = { rows: more ? [...prev.rows, ...rows] : rows, more: rows.length === 30 };
    } catch (err) {
      ui.ledgers[allianceId] = { rows: [], error: err?.userMessage ?? 'No se pudo cargar el registro.' };
    }
    paint();
  }

  // ─────────────────────────── diálogos ───────────────────────────

  async function editAlliance(a = null) {
    const fd = await formDialog({
      title: a ? 'Editar Clan' : 'Nuevo Clan',
      submit: a ? 'Guardar' : 'Crear',
      body: html`
        <div class="field"><label class="field__label" for="al-name">Nombre</label>
          <input id="al-name" class="input" name="name" required maxlength="40" data-count="40" value="${a?.name ?? ''}">
          <span class="field__hint"><span class="field__count" data-count-out>${[...(a?.name ?? '')].length}/40</span></span></div>
        <div class="field"><label class="field__label" for="al-motto">Lema (opcional)</label>
          <input id="al-motto" class="input" name="motto" maxlength="120" value="${a?.motto ?? ''}"></div>
        <fieldset class="field"><legend class="field__label">Emblema</legend><div class="al-emblems">
          ${EMBLEMAS.map((e, i) => html`<label class="al-emblem-pick"><input type="radio" name="icon" value="${e}" ${(a?.emblem?.icon ?? EMBLEMAS[0]) === e || (!a && i === 0) ? raw('checked') : ''}><span>${e}</span></label>`)}</div></fieldset>
        <div class="field"><label class="field__label" for="al-level">Nivel de Clan</label>
          <select id="al-level" class="select" name="level">${NIVELES.map((n) => html`<option value="${n.nivel}" ${(a?.level ?? 1) === n.nivel ? raw('selected') : ''}>${n.nivel} · ${n.terrenos} terreno${n.terrenos === 1 ? '' : 's'}, ${n.reclutas} reclutas</option>`)}</select></div>
        <fieldset class="field"><legend class="field__label">Gobierno</legend>
          ${Object.entries(GOBIERNOS).map(([k, g]) => html`<label class="check check--bloque"><input type="radio" name="government" value="${k}" ${(a?.government ?? 'lider') === k ? raw('checked') : ''}><span>${g.icon} <strong>${g.label}</strong> — ${g.texto}</span></label>`)}</fieldset>
        <div class="field"><label class="field__label" for="al-appr">Retiros que necesitan aprobación, por encima de (po)</label>
          <input id="al-appr" class="input" type="number" name="approval" min="0" step="1" value="${a ? Math.round((a.approvalCp ?? 0) / poValue()) : 0}">
          <span class="field__hint">0 = nunca. Por encima, decide el Líder (o se vota en Mesa redonda).</span></div>`,
    });
    if (!fd) return;
    await run(() => alianzas.guardarAlianza(id, {
      allianceId: a?.allianceId ?? null, name: String(fd.get('name') ?? ''), motto: String(fd.get('motto') ?? ''),
      level: Number(fd.get('level')) || 1, government: String(fd.get('government') ?? 'lider'),
      approvalCp: Math.max(0, Math.round(Number(fd.get('approval') || 0) * poValue())), emblem: { icon: String(fd.get('icon') ?? '🛡️') },
    }), a ? 'Clan guardado.' : 'Clan creado.');
  }

  /** 2.80 · DM: disolver el Clan. Se escribe el nombre para confirmar. */
  async function dissolveAlliance(a) {
    if (!a) return;
    const conts = data().containers.filter((c) => c.allianceId === a.allianceId);
    const deJugadores = conts.filter((c) => c.mueble);
    const pierde = [
      a.treasuryCp ? `${money(a.treasuryCp)} del Tesoro` : null,
      conts.length - deJugadores.length ? `${conts.length - deJugadores.length} inventario${conts.length - deJugadores.length === 1 ? '' : 's'} con lo que tengan dentro` : null,
      (a.lands ?? []).length ? `${a.lands.length} terreno${a.lands.length === 1 ? '' : 's'} con sus construcciones (quedan libres en la Tienda)` : null,
      'los reclutas, contratados, acontecimientos y propuestas',
    ].filter(Boolean);
    const ok = await openDialog({
      title: `Disolver «${shortName(a.name, 40)}»`,
      size: 'sm',
      render(el, close) {
        setHtml(el, html`<form class="stack camp-form" data-f novalidate>
          ${deJugadores.length ? html`<div class="callout callout--warning small"><p>Antes hay que recoger ${deJugadores.length === 1 ? 'un mueble o vehículo' : `${deJugadores.length} muebles o vehículos`} de los jugadores (${deJugadores.map((c) => c.name).join(', ')}): vacíos vuelven a su ficha. Así nadie pierde lo suyo.</p></div>` : ''}
          <p class="small">Se borra el Clan para siempre, con:</p>
          <ul class="small al-dis-lista">${pierde.map((t) => html`<li>${t}</li>`)}</ul>
          <p class="small muted">Lo que cada personaje lleva en su ficha sigue siendo suyo. El registro de movimientos de la campaña se conserva. No se puede deshacer.</p>
          <div class="field"><label class="field__label" for="al-dis">Escribe «${a.name}» para confirmar</label>
            <input id="al-dis" class="input" name="nombre" autocomplete="off" ${deJugadores.length ? raw('disabled') : ''}></div>
          <div class="dialog__footer"><button type="button" class="btn btn--ghost" data-dialog-close>Cancelar</button>
            <button class="btn btn--danger" data-dis disabled>🗑 Disolver</button></div>
        </form>`);
        const f = el.querySelector('[data-f]');
        const norm = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
        const btn = f.querySelector('[data-dis]');
        f.nombre.addEventListener('input', () => { btn.disabled = norm(f.nombre.value) !== norm(a.name); });
        if (!deJugadores.length) f.nombre.focus();
        f.addEventListener('submit', (e) => { e.preventDefault(); if (!btn.disabled) close(f.nombre.value); });
      },
    });
    if (typeof ok !== 'string') return;
    const res = await run(() => alianzas.disolverAlianza(id, a.allianceId, ok), `«${a.name}» se disolvió.`);
    if (res && ui.focus === `a:${a.allianceId}`) ui.focus = null;
  }

  async function addMember(a) {
    const inside = new Set(a.members.map((mm) => mm.pcId).filter(Boolean));
    const options = pcs().filter((p) => p.status === 'activo' && !inside.has(p.pcId));
    if (!options.length) { toast('Todos los personajes de la campaña ya están en este Clan.', { type: 'info' }); return; }
    const group = (pcId) => store.groupOf(pcId)?.name;
    const fd = await formDialog({
      title: `Añadir a «${shortName(a.name, 30)}»`,
      submit: 'Añadir',
      body: html`
        <div class="field"><label class="field__label" for="al-pc">Personaje</label>
          <select id="al-pc" class="select" name="pc" required>${options.map((p) => html`<option value="${p.pcId}">${shortName(p.summary?.name ?? 'PJ', 36)}${group(p.pcId) ? ` · ${group(p.pcId)}` : ''}</option>`)}</select>
          <span class="field__hint">Puede ser de cualquier grupo.</span></div>
        <div class="field"><label class="field__label" for="al-role">Rol</label>
          <select id="al-role" class="select" name="role">${Object.entries(ROLES).filter(([k]) => isDm() || k !== 'lider').map(([k, r]) => html`<option value="${k}" ${k === 'miembro' ? raw('selected') : ''}>${r.icon} ${r.label}</option>`)}</select></div>`,
    });
    if (!fd) return;
    await run(() => alianzas.miembro(id, { actingPc: isDm() ? null : actingPc(a), allianceId: a.allianceId, memberKey: `pc:${fd.get('pc')}`, role: String(fd.get('role') ?? 'miembro') }), 'Miembro añadido.');
  }

  async function addNpc(a) {
    const fd = await formDialog({
      title: 'Añadir un PNJ',
      submit: 'Añadir',
      body: html`<div class="field"><label class="field__label" for="al-npc">Nombre</label>
          <input id="al-npc" class="input" name="name" required maxlength="60" data-count="60"><span class="field__hint">Por los PNJ vota el DM en la Mesa redonda. <span class="field__count" data-count-out>0/60</span></span></div>
        <label class="check"><input type="checkbox" name="votes" checked><span>Vota en la Mesa redonda</span></label>`,
    });
    if (!fd) return;
    const key = `pnj:${Math.random().toString(36).slice(2, 12).padEnd(8, '0')}`;
    await run(() => alianzas.miembro(id, { allianceId: a.allianceId, memberKey: key, npcName: String(fd.get('name') ?? ''), votes: fd.get('votes') === 'on' }), 'PNJ añadido.');
  }

  async function editMember(a, key) {
    const mm = a.members.find((x) => x.memberKey === key);
    if (!mm) return;
    const perms = mm.perms ?? PERMISOS_POR_ROL[mm.role];
    const fd = await formDialog({
      title: `Rol y permisos de ${shortName(mm.name, 30)}`,
      body: html`
        <div class="field"><label class="field__label" for="al-role2">Rol</label>
          <select id="al-role2" class="select" name="role">${Object.entries(ROLES).filter(([k]) => isDm() || k !== 'lider').map(([k, r]) => html`<option value="${k}" ${mm.role === k ? raw('selected') : ''}>${r.icon} ${r.label}</option>`)}</select>
          <span class="field__hint">Sólo hay un Líder: nombrar a otro pasa al anterior a administrador. El Líder tiene todos los permisos.</span></div>
        <fieldset class="field"><legend class="field__label">Permisos</legend><div class="al-checks">
          ${PERMISOS.map((p) => html`<label class="check"><input type="checkbox" name="perm" value="${p}" ${perms.includes(p) ? raw('checked') : ''}><span>${PERMISO_LABEL[p]}</span></label>`)}</div></fieldset>
        ${isDm() ? html`<label class="check"><input type="checkbox" name="votes" ${mm.votes !== false ? raw('checked') : ''}><span>Vota en la Mesa redonda</span></label>` : ''}`,
    });
    if (!fd) return;
    await run(() => alianzas.miembro(id, {
      actingPc: isDm() ? null : actingPc(a), allianceId: a.allianceId, memberKey: key, npcName: mm.npcName ?? null,
      role: String(fd.get('role') ?? mm.role), perms: fd.getAll('perm').map(String), votes: isDm() ? fd.get('votes') === 'on' : mm.votes !== false,
    }), 'Guardado.');
  }

  async function removeMember(a, key) {
    const mm = a.members.find((x) => x.memberKey === key);
    const ok = await confirmDialog({
      title: `¿Quitar a ${shortName(mm?.name ?? 'este miembro', 30)}?`,
      message: 'Pierde el acceso al Clan al instante (Tesoro, inventarios y registro). Lo que lleva en su ficha sigue siendo suyo; lo que depositó queda en el Clan.',
      confirmLabel: 'Quitar', danger: true,
    });
    if (!ok) return;
    await run(() => alianzas.miembro(id, { actingPc: isDm() ? null : actingPc(a), allianceId: a.allianceId, memberKey: key, npcName: mm?.npcName ?? null, remove: true }), 'Quitado del Clan.');
  }

  async function moneyDialog(a, direction, group = null) {
    const pcId = a ? actingPc(a) : group?.pcs.find((pc) => data().myPcs.includes(pc));
    if (!pcId) return;
    const have = a ? a.treasuryCp : group.treasuryCp ?? 0;
    const fd = await formDialog({
      title: `${direction === 'depositar' ? 'Depositar en' : 'Retirar de'} ${a ? 'el Tesoro' : `el fondo de ${shortName(group.name, 24)}`}`,
      submit: direction === 'depositar' ? 'Depositar' : 'Retirar',
      body: html`<div class="field"><label class="field__label" for="al-amount">Cantidad (po)</label>
          <input id="al-amount" class="input" type="number" name="amount" min="0.01" step="0.01" required></div>
        <p class="small muted">${direction === 'depositar' ? `Sale de las monedas de ${shortName(pcName(pcId), 30)}.` : `Va a las monedas de ${shortName(pcName(pcId), 30)}. Hay ${money(have)}.`}
          ${direction === 'retirar' && a?.approvalCp ? ` Por encima de ${money(a.approvalCp)} hace falta aprobación.` : ''} Queda en el registro.</p>`,
    });
    if (!fd) return;
    const amountCp = Math.round(Number(fd.get('amount')) * poValue());
    if (!(amountCp > 0)) return;
    await run(() => alianzas.dinero(id, { pcId, allianceId: a?.allianceId ?? null, groupId: a ? null : group.groupId, direction, amountCp }), direction === 'depositar' ? 'Depositado.' : 'Retirado.');
  }

  /** 2.53 · DM: pone (o quita) monedas del Tesoro sin que salgan de ninguna ficha. Queda en el registro. */
  async function dmCoins(a) {
    const fd = await formDialog({
      title: `🪙 Monedas del Tesoro de «${shortName(a.name, 30)}»`,
      submit: 'Aplicar',
      body: html`<div class="field"><label class="field__label" for="al-dmop">Qué hacer</label>
          <select id="al-dmop" class="select" name="op"><option value="dar">Agregar al Tesoro</option><option value="quitar">Quitar del Tesoro</option></select></div>
        <div class="field"><label class="field__label" for="al-dmamt">Cantidad (po)</label>
          <input id="al-dmamt" class="input" type="number" name="amount" min="0.01" step="0.01" required></div>
        <div class="field"><label class="field__label" for="al-dmwhy">Motivo (opcional)</label>
          <input id="al-dmwhy" class="input" name="reason" maxlength="120" placeholder="Botín, recompensa, multa…"></div>
        <p class="small muted">Ahora hay ${money(a.treasuryCp ?? 0)}. No sale de ninguna ficha; queda en el registro del Clan.</p>`,
    });
    if (!fd) return;
    const cp = Math.round(Number(fd.get('amount')) * poValue());
    if (!(cp > 0)) return;
    const delta = fd.get('op') === 'quitar' ? -cp : cp;
    await run(() => alianzas.ajustarTesoro(id, { allianceId: a.allianceId, amountCp: delta, reason: String(fd.get('reason') ?? '') }), delta > 0 ? 'Monedas agregadas al Tesoro.' : 'Monedas quitadas del Tesoro.');
  }

  /** 2.53 · DM: sube la Alianza un nivel; el coste se puede cobrar del Tesoro. */
  async function levelUp(a) {
    if (a.level >= 10) return;
    const next = NIVELES[a.level];
    const coste = costeNivelCp(next.nivel);
    const alcanza = (a.treasuryCp ?? 0) >= coste;
    const fd = await formDialog({
      title: `⬆️ «${shortName(a.name, 30)}» al nivel ${next.nivel}`,
      submit: 'Subir de nivel',
      body: html`<p><strong>Requisitos:</strong> ${next.requisitos}</p>
        <p class="small">Con el nivel ${next.nivel}: hasta ${next.terrenos} terreno${next.terrenos === 1 ? '' : 's'}, ${next.reclutas} reclutas y ${next.guardianes} ${next.guardianes === 1 ? 'Guardián' : 'Guardianes'}.</p>
        <fieldset class="field"><legend class="field__label">Coste: ${money(coste)}</legend><div class="al-checks al-checks--col">
          <label class="check"><input type="radio" name="pay" value="1" ${alcanza ? raw('checked') : raw('disabled')}><span>Pagarlo del Tesoro (hay ${money(a.treasuryCp ?? 0)})</span></label>
          <label class="check"><input type="radio" name="pay" value="0" ${alcanza ? '' : raw('checked')}><span>Sin cobrar (ya lo pagaron de otra forma, o es un regalo)</span></label></div></fieldset>
        <p class="small muted">Queda en el registro. Para bajar de nivel, usa ✏️ Editar.</p>`,
    });
    if (!fd) return;
    const pay = fd.get('pay') === '1';
    await run(() => alianzas.subirNivel(id, { allianceId: a.allianceId, level: next.nivel, costCp: pay ? coste : 0 }), `El Clan sube al nivel ${next.nivel}.`);
  }

  async function propose(a, kind) {
    const candidates = a.members.filter((mm) => mm.pcId);
    const fd = await formDialog({
      title: kind === 'editor' ? 'Elegir editor del mapa' : 'Nueva propuesta',
      submit: 'Proponer',
      body: kind === 'editor'
        ? html`<div class="field"><label class="field__label" for="al-ed">¿Quién edita el mapa?</label>
            <select id="al-ed" class="select" name="editor" required>${candidates.map((mm) => html`<option value="${mm.memberKey}">${shortName(mm.name, 36)}</option>`)}</select>
            <span class="field__hint">Lo decide la Mesa redonda. Mientras tanto, edita quien ya estaba elegido.</span></div>`
        : html`<div class="field"><label class="field__label" for="al-title">Propuesta</label>
            <input id="al-title" class="input" name="title" required maxlength="160" data-count="160" placeholder="Por ejemplo: comprar el molino del Piso 6">
            <span class="field__hint"><span class="field__count" data-count-out>0/160</span></span></div>`,
    });
    if (!fd) return;
    const editor = String(fd.get('editor') ?? '');
    const title = kind === 'editor' ? `Que ${nameOfKey(a, editor)} edite el mapa` : String(fd.get('title') ?? '');
    const deadline = data().day != null ? data().day + 3 : null;
    await run(() => alianzas.proponer(id, {
      pcId: isDm() ? null : actingPc(a), allianceId: a.allianceId, kind, title,
      payload: kind === 'editor' ? { editorKey: editor } : {}, deadlineDay: a.government === 'mesa' ? deadline : null,
    }), 'Propuesta creada.');
  }

  async function newContainer(a) {
    const kinds = Object.entries(CONTENEDORES).filter(([, x]) => !x.soloMueble);
    const fd = await formDialog({
      title: `Inventario de «${shortName(a.name, 30)}»`,
      submit: 'Crear',
      body: html`
        <div class="field"><label class="field__label" for="al-ck">Tipo</label>
          <select id="al-ck" class="select" name="kind">${kinds.map(([k, c]) => html`<option value="${k}" ${k === 'sede' ? raw('selected') : ''}>${c.icon} ${c.label} · ${capacidadDe(k, a.level).objetos} + ${capacidadDe(k, a.level).armas} armas</option>`)}</select>
          <span class="field__hint">La Sede crece con el nivel del Clan (296 + 36 por nivel). Después puedes ajustar la capacidad.</span></div>
        <div class="field"><label class="field__label" for="al-cn">Nombre</label>
          <input id="al-cn" class="input" name="name" required maxlength="60" placeholder="Sede del Clan"></div>`,
    });
    if (!fd) return;
    const kind = String(fd.get('kind') ?? 'sede');
    const cap = capacidadDe(kind, a.level);
    await run(() => alianzas.guardarInventario(id, { allianceId: a.allianceId, kind, name: String(fd.get('name') ?? ''), slotsItems: cap.objetos, slotsWeapons: cap.armas, accepts: cap.acepta }), 'Inventario creado.');
  }

  // ─────────────────────────── eventos ───────────────────────────

  async function onClick(e) {
    const btn = e.target.closest('[data-al]');
    if (!btn || !root.contains(btn)) return;
    const a = btn.dataset.a ? byId(btn.dataset.a) : null;
    switch (btn.dataset.al) {
      case 'new': return editAlliance();
      case 'edit': return editAlliance(a);
      case 'dissolve': return dissolveAlliance(a);
      case 'member-add': return addMember(a);
      case 'npc-add': return addNpc(a);
      case 'member-edit': return editMember(a, btn.dataset.k);
      case 'member-remove': return removeMember(a, btn.dataset.k);
      case 'money': return moneyDialog(a, btn.dataset.d);
      case 'dm-coins': return dmCoins(a);
      case 'level-up': return levelUp(a);
      case 'gmoney': return moneyDialog(null, btn.dataset.d, todo().groups.find((g) => g.groupId === btn.dataset.g));
      case 'cell': {
        ui.cell = { ...(ui.cell ?? {}), [btn.dataset.c]: ui.cell?.[btn.dataset.c] === btn.dataset.s ? null : btn.dataset.s };
        return paint();
      }
      case 'inv-view': ui.invView[btn.dataset.c] = btn.dataset.v; return paint();
      case 'deposit': return moveItems(btn.dataset.c, 'depositar');
      case 'withdraw': return moveItems(btn.dataset.c, 'retirar');
      case 'organize': return organize(btn.dataset.c);
      case 'mueble-poner': return ponerMueble(a);
      case 'mueble-quitar': return quitarMueble(btn.dataset.c);
      case 'vehiculo-quitar': return quitarMueble(btn.dataset.c, { vehiculo: true });
      case 'propose': return propose(a, 'texto');
      case 'propose-editor': return propose(a, 'editor');
      case 'container-new': return newContainer(a);
      case 'container-edit': return editContainer(btn.dataset.c);
      case 'vote': return run(() => alianzas.votar(id, btn.dataset.p, btn.dataset.k, btn.dataset.v), 'Voto registrado.');
      case 'close': return run(() => alianzas.cerrar(id, btn.dataset.p, true), 'Votación cerrada.');
      case 'decide': return run(() => alianzas.decidir(id, { pcId: isDm() ? null : actingPc(a), proposalId: btn.dataset.p, approve: btn.dataset.v === '1' }), btn.dataset.v === '1' ? 'Aprobada.' : 'Hecho.');
      case 'ledger-more': return loadLedger(btn.dataset.a, { more: true });
      case 'site': return openSite(a, btn.dataset.plot, { start: btn.dataset.start ?? null });
      case 'jump': return jump(btn.dataset.a, btn.dataset.sec);
      case 'focus': ui.focus = btn.dataset.f; paint(); return root.querySelector('.al-focus .is-on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
      case 'recruit': return recruit(a, btn.dataset.k);
      case 'dismiss': return dismiss(a, btn.dataset.p);
      case 'npc-new': return editNpc(a, null);
      case 'npc-edit': return editNpc(a, btn.dataset.p);
      case 'ev-roll': return newEvent(a, true);
      case 'ev-new': return newEvent(a, false);
      case 'ev-show': return run(() => alianzas.estadoEvento(id, btn.dataset.e, 'abierto'), 'Ahora lo ve el Clan.');
      case 'ev-discard': return run(() => alianzas.estadoEvento(id, btn.dataset.e, 'descartado'), 'Descartado.');
      case 'ev-resolve': return run(() => alianzas.resolverEvento(id, { pcId: isDm() ? null : actingPc(a), eventId: btn.dataset.e, outcome: btn.dataset.o }), 'Resuelto.');
      default: return undefined;
    }
  }

  // ── Población y acontecimientos (1.72) ──
  const personOf = (a, personId) => store.peopleOf(a.allianceId)?.people.find((p) => p.personId === personId) ?? null;

  async function recruit(a, kind) {
    const c = await recruitDialog(kind, { money });
    if (!c) return;
    await run(() => alianzas.reclutar(id, { pcId: isDm() ? null : actingPc(a), allianceId: a.allianceId, kind, ...c }), kind === 'recluta' ? `${c.name} se une al Clan.` : `${c.name} trabaja para el Clan.`);
  }

  async function dismiss(a, personId) {
    const p = personOf(a, personId);
    if (!p) return;
    const ok = await confirmDialog({ title: p.kind === 'pnj' ? `Quitar a ${shortName(p.name, 30)}` : `Despedir a ${shortName(p.name, 30)}`, message: a.government === 'mesa' && !isDm() ? 'Se propone a la Mesa redonda.' : 'Deja el Clan y su plaza de vivienda queda libre.', confirmLabel: p.kind === 'pnj' ? 'Quitar' : 'Despedir', danger: true });
    if (!ok) return;
    await run(() => alianzas.despedir(id, { pcId: isDm() ? null : actingPc(a), allianceId: a.allianceId, personId }), 'Hecho.');
  }

  async function editNpc(a, personId) {
    const prev = personId ? personOf(a, personId) : null;
    const v = await npcDialog(prev, { poValue: poValue() });
    if (!v) return;
    await run(() => alianzas.guardarPnj(id, { allianceId: a.allianceId, personId, ...v }), 'Guardado.');
  }

  async function newEvent(a, roll) {
    const res = await eventDialog({ nivel: a.level, roll, poValue: poValue() });
    if (!res) return;
    ui.open.add(`ev:${a.allianceId}`);
    const { event: ev, status } = res;
    await run(() => alianzas.crearEvento(id, { allianceId: a.allianceId, kind: ev.kind, icon: ev.icon, title: ev.title, body: ev.body, test: ev.test, decide: 'dm', status, effects: ev.effects }),
      status === 'abierto' ? 'El Clan ya lo ve.' : 'Guardado en tu bandeja.');
  }

  /** Mapa y obras de un terreno de la Alianza (1.71). */
  async function openSite(a, plotId, { start = null } = {}) {
    let res;
    try {
      res = await alianzas.terrenos(id);
    } catch (err) {
      toast(err?.userMessage ?? 'No se pudo abrir el mapa.', { type: 'error' });
      return;
    }
    const site = res?.sites?.find((x) => x.plotId === plotId);
    if (!site) { toast('No se encontró ese terreno.', { type: 'error' }); return; }
    await siteDialog({
      campaignId: id, alianzas, site, day: res.day, money, isDm, start,
      alliance: () => byId(a.allianceId),
      actingPc: () => actingPc(byId(a.allianceId) ?? a),
      containers: () => data().containers,
      reload: () => alianzas.terrenos(id),
      onChanged: () => store.load(),
    });
  }

  async function editContainer(containerId) {
    const c = data().containers.find((x) => x.containerId === containerId);
    if (!c) return;
    const fd = await formDialog({
      title: `Capacidad de «${shortName(c.name, 30)}»`,
      body: html`
        <div class="field"><label class="field__label" for="al-cn2">Nombre</label><input id="al-cn2" class="input" name="name" required maxlength="60" value="${c.name}"></div>
        <div class="field"><label class="field__label" for="al-co">Casillas de objetos</label><input id="al-co" class="input" type="number" name="items" min="0" max="100000" value="${c.slotsItems}"></div>
        <div class="field"><label class="field__label" for="al-ca">Casillas de armas</label><input id="al-ca" class="input" type="number" name="weapons" min="0" max="10000" value="${c.slotsWeapons}"></div>
        <p class="small muted">No puede quedar por debajo de lo que ya ocupa (${c.used?.objeto ?? 0} + ${c.used?.arma ?? 0}).</p>`,
    });
    if (!fd) return;
    await run(() => alianzas.guardarInventario(id, {
      containerId: c.containerId, allianceId: c.allianceId, groupId: c.groupId, kind: c.kind, name: String(fd.get('name') ?? c.name),
      slotsItems: Number(fd.get('items')) || 0, slotsWeapons: Number(fd.get('weapons')) || 0, accepts: c.accepts ?? null,
    }), 'Guardado.');
  }

  function onChange(e) {
    // 2.76: jornada de un recluta o contratado.
    const jorSel = e.target.closest('[data-al-jornada]');
    if (jorSel) {
      const al = data().alliances.find((x) => x.allianceId === jorSel.dataset.alJornada);
      run(() => alianzas.jornada(id, { pcId: isDm() ? null : actingPc(al), allianceId: jorSel.dataset.alJornada, personId: jorSel.dataset.p, jornada: Number(jorSel.value) }), `Ahora trabaja ${jorSel.value} h al día.`);
      return;
    }
    const repSel = e.target.closest('[data-al-rep]');
    if (repSel) { run(() => alianzas.reputacion(id, repSel.dataset.alRep, repSel.value), 'Reputación cambiada.'); return; }
    const sel = e.target.closest('[data-al-acting]');
    if (sel) { ui.acting[sel.dataset.alActing] = sel.value; paint(); }
  }

  return {
    mount(el) {
      root = el;
      el.addEventListener('click', onClick);
      el.addEventListener('change', onChange);
      paint();
      if (!store.data && !store.loading) store.load();
    },
    paint,
    reload: () => store.load(),
  };
}

/** Diálogo del DM para crear o renombrar un grupo. → { name, color } o null */
export async function groupDialog(group = null) {
  const COLORS = [['', 'Sin color'], ['#c0392b', 'Rojo'], ['#2471a3', 'Azul'], ['#1e8449', 'Verde'], ['#b9770e', 'Ámbar'], ['#7d3c98', 'Violeta'], ['#5d6d7e', 'Gris']];
  const fd = await formDialog({
    title: group ? 'Renombrar grupo' : 'Nuevo grupo',
    submit: group ? 'Guardar' : 'Crear',
    body: html`<div class="field"><label class="field__label" for="gr-name">Nombre</label>
        <input id="gr-name" class="input" name="name" required maxlength="40" data-count="40" value="${group?.name ?? ''}" placeholder="Grupo A">
        <span class="field__hint"><span class="field__count" data-count-out>${[...(group?.name ?? '')].length}/40</span></span></div>
      <div class="field"><label class="field__label" for="gr-color">Color</label>
        <select id="gr-color" class="select" name="color">${COLORS.map(([v, l]) => html`<option value="${v}" ${(group?.color ?? '') === v ? raw('selected') : ''}>${l}</option>`)}</select></div>`,
  });
  return fd ? { name: String(fd.get('name') ?? ''), color: String(fd.get('color') ?? '') } : null;
}

/** Elegir con qué grupo fusionar (o null). */
export async function mergeDialog(group, others) {
  const fd = await formDialog({
    title: `Fusionar «${shortName(group.name, 30)}»`,
    submit: 'Fusionar',
    body: html`<div class="field"><label class="field__label" for="gr-into">Con el grupo</label>
        <select id="gr-into" class="select" name="into" required>${others.map((g) => html`<option value="${g.groupId}">${g.name}</option>`)}</select></div>
      <p class="small muted">Sus personajes, sus inventarios y su fondo pasan al otro grupo, y «${group.name}» desaparece.</p>`,
  });
  return fd ? String(fd.get('into') ?? '') : null;
}

/** Nuevo inventario de un grupo (por defecto, una carreta). */
export async function groupContainerDialog(group) {
  const kinds = Object.entries(CONTENEDORES).filter(([k, x]) => k !== 'sede' && !x.soloMueble);
  const fd = await formDialog({
    title: `Inventario de «${shortName(group.name, 30)}»`,
    submit: 'Crear',
    body: html`<div class="field"><label class="field__label" for="gc-k">Tipo</label>
        <select id="gc-k" class="select" name="kind">${kinds.map(([k, c]) => html`<option value="${k}" ${k === 'carreta' ? raw('selected') : ''}>${c.icon} ${c.label} · ${c.objetos} + ${c.armas} armas</option>`)}</select></div>
      <div class="field"><label class="field__label" for="gc-n">Nombre</label><input id="gc-n" class="input" name="name" required maxlength="60" value="Carreta de ${group.name}"></div>
      <p class="small muted">Sólo lo ven los personajes de este grupo.</p>`,
  });
  if (!fd) return null;
  const kind = String(fd.get('kind') ?? 'carreta');
  const cap = capacidadDe(kind);
  return { kind, name: String(fd.get('name') ?? ''), slotsItems: cap.objetos, slotsWeapons: cap.armas, accepts: cap.acepta };
}
