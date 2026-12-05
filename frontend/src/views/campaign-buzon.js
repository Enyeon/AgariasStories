// Buzón del DM (AgSt 1.96): todo lo que espera una decisión del DM en un solo
// sitio, con un ✉️ y un contador en la cabecera de la campaña.
//
// Antes cada pedido vivía en su rincón (Jugadores, Tienda → Gremio → Maestros,
// Tienda → Mundo → Forja/Alquimia/Investigación) y era fácil no verlos.
// Reúne:
//   · solicitudes para entrar en la campaña y PJ por aprobar   (roster)
//   · aprendices pedidos a un maestro                          (world.maestros)
//   · «otros efectos» de la Forja                              (world.forja)
//   · recetas inventadas, proyectos de Biomancia e injertos    (world.alquimia)
//   · hallazgos del Investigador                               (world.investigacion)
// Las decisiones del mercado usan las mismas funciones de dominio que la
// Tienda y se guardan con la revisión del mercado (si cambió, se recarga y se
// reintenta una vez), igual que en la Tienda.

import { html, setHtml } from '../ui/dom.js';
import { toast, openDialog, reportError } from '../ui/feedback.js';
import { createMarketRepository } from '../services/shop-market.js';
import { ApiError } from '../services/api.js';
import { resolverSolicitud } from '../domain/shop/maestros.js';
import { resolverEfecto } from '../domain/shop/forja-dm.js';
import { resolverReceta, resolverProyecto, resolverInjerto } from '../domain/shop/alquimia-dm.js';
import { resolverHallazgo } from '../domain/shop/investigacion-dm.js';

const arr = (v) => (Array.isArray(v) ? v : []);

/** Pedidos pendientes del mercado de la campaña (puro, para tests). */
export function pendientesMercado(world) {
  if (!world) return [];
  const out = [];
  for (const s of arr(world.maestros?.solicitudes).filter((x) => x.estado === 'pendiente')) {
    out.push({
      key: `maestro:${s.id}`, icon: '🎓', tipo: 'Maestro', quien: s.charName, dia: s.dia,
      titulo: `${s.charName || 'Un PJ'} pide a ${s.maestro || 'un maestro'} ${s.receta ? 'una receta' : s.saber ? 'un saber' : 'que lo tome de aprendiz'}`,
      texto: [s.texto, s.nota ? `«${s.nota}»` : ''].filter(Boolean).join(' · '),
      acciones: [{ id: 'si', label: '✓ Aprobar', primary: true }, { id: 'no', label: 'Rechazar' }],
      decidir: (w, a) => resolverSolicitud(w, { id: s.id, aprobar: a === 'si', isDm: true }),
    });
  }
  for (const s of arr(world.forja?.solicitudes).filter((x) => x.estado === 'pendiente')) {
    out.push({
      key: `forja:${s.id}`, icon: '⚒️', tipo: 'Forja', quien: s.charName, dia: s.dia,
      titulo: `${s.charName || 'Un PJ'} inventa un efecto para «${s.nombre || 'su diseño'}»`,
      texto: arr(s.otros).map((o) => `${o.via === 'mecanismo' ? '⚙️' : '✨'} ${o.texto} (${o.rareza})`).join(' · '),
      acciones: [{ id: 'si', label: '✓ Aprobar', primary: true }, { id: 'no', label: 'Rechazar' }],
      nota: 'Se aprueba con la rareza que propuso. Para cambiarla, Tienda → 🌍 Mundo → ⚒️ Forja.',
      decidir: (w, a) => resolverEfecto(w, { id: s.id, aprobar: a === 'si', isDm: true }),
    });
  }
  for (const x of arr(world.alquimia?.inventadas).filter((r) => r.estado === 'pendiente')) {
    out.push({
      key: `receta:${x.id}`, icon: '⚗️', tipo: 'Receta inventada', quien: x.charName, dia: x.dia,
      titulo: `${x.charName || 'Un PJ'} inventa «${x.nombre}»`,
      texto: x.efecto ?? '',
      acciones: [{ id: 'si', label: '✓ Aprobar', primary: true }, { id: 'no', label: 'Rechazar' }],
      nota: 'Se aprueba con rango, CD, tiempo y valor sugeridos. Para ajustarlos, Tienda → 🌍 Mundo → ⚗️ Alquimia.',
      decidir: (w, a) => resolverReceta(w, { id: x.id, aprobar: a === 'si', isDm: true }),
    });
  }
  for (const p of arr(world.alquimia?.biomancia?.proyectos)) {
    if (p.estado === 'propuesta') {
      out.push({
        key: `bio:${p.id}`, icon: '🧬', tipo: 'Biomancia', quien: p.charName, dia: p.dia,
        titulo: `${p.charName || 'Un PJ'} quiere crear «${p.nombre}»`,
        texto: Object.values(p.partes ?? {}).join(' · '),
        acciones: [{ id: 'si', label: '✓ Aprobar', primary: true }, { id: 'no', label: 'Rechazar' }],
        decidir: (w, a) => resolverProyecto(w, { id: p.id, aprobar: a === 'si', isDm: true }),
      });
    } else if (p.estado === 'revision' || p.estado === 'abominacion') {
      out.push({
        key: `bio:${p.id}`, icon: p.estado === 'revision' ? '🐣' : '💀', tipo: 'Biomancia', quien: p.charName, dia: p.nacio ?? p.dia,
        titulo: p.estado === 'revision' ? `«${p.nombre}» nació y espera tu revisión` : `De «${p.nombre}» nació una abominación`,
        texto: '', acciones: [],
        nota: 'Necesita guardar la criatura en tu Homebrew: hazlo en Tienda → 🌍 Mundo → ⚗️ Alquimia.',
      });
    }
  }
  for (const x of arr(world.alquimia?.injertos).filter((i) => i.estado === 'propuesta')) {
    out.push({
      key: `injerto:${x.id}`, icon: '🩹', tipo: 'Injerto', quien: x.charName, dia: x.dia,
      titulo: `${x.charName || 'Un PJ'}: ${x.nombre} → ${x.targetName || x.objetivo?.nombre || 'sí mismo'}`,
      texto: [x.texto, x.secundario?.n ? `Efecto secundario: ${x.secundario.n}` : ''].filter(Boolean).join(' · '),
      acciones: [{ id: 'si', label: '✓ Aprobar', primary: true }, { id: 'no', label: 'Rechazar' }],
      decidir: (w, a) => resolverInjerto(w, { id: x.id, aprobar: a === 'si', isDm: true }),
    });
  }
  for (const h of arr(world.investigacion?.hallazgos).filter((x) => x.estado === 'pendiente')) {
    out.push({
      key: `hallazgo:${h.id}`, icon: '🔎', tipo: 'Hallazgo', quien: h.charName, dia: h.dia,
      titulo: `${h.charName || 'Un PJ'} encontró: ${h.titulo || h.clase}`,
      texto: [h.lugar, h.texto].filter(Boolean).join(' · '),
      acciones: [{ id: 'real', label: '✅ Es real', primary: true }, { id: 'menor', label: '🤏 Poca cosa' }, { id: 'descartado', label: 'No era nada' }],
      decidir: (w, a) => resolverHallazgo(w, { id: h.id, estado: a, isDm: true }),
    });
  }
  return out.sort((a, b) => (b.dia ?? 0) - (a.dia ?? 0));
}

/**
 * @param {{ id: string, scope: () => ({ kind: 'campaign', id: string, key: string }|null),
 *   roster: () => object|null, pcs: () => object[], memberName: (id: string) => string,
 *   play: object, onChange: () => void }} opts
 */
export function createDmInbox({ id, scope, roster, pcs, memberName, play, onChange }) {
  const market = createMarketRepository();
  const st = { world: null, revision: 0, error: null, loading: false };
  let repintar = null;
  let onCampaign = async () => {};
  const cambio = () => { onChange(); repintar?.(); };

  async function load() {
    const sc = scope();
    if (!sc?.key) return;
    st.loading = true;
    try {
      const res = await market.load(sc);
      st.world = res.world;
      st.revision = res.revision;
      st.error = res.role === 'dm' ? null : 'Sólo el DM ve el buzón.';
    } catch (err) {
      st.error = err?.userMessage ?? 'No se pudo leer el mercado de la campaña.';
    }
    st.loading = false;
    cambio();
  }

  function items() {
    const r = roster();
    const out = [];
    for (const x of arr(r?.members).filter((m) => m.status === 'pendiente')) {
      out.push({
        key: `miembro:${x.memberId}`, icon: '👤', tipo: 'Entrar en la campaña', quien: x.name,
        titulo: `${x.name || 'Alguien'} pide entrar como ${x.role === 'jugador' ? 'jugador' : x.role ?? 'jugador'}`, texto: '',
        acciones: [{ id: 'si', label: '✓ Aprobar', primary: true }, { id: 'no', label: 'Rechazar' }],
        campana: (a) => (a === 'si' ? play.approveMember(id, x.memberId) : play.removeMember(id, x.memberId)),
      });
    }
    for (const p of arr(pcs()).filter((x) => x.status === 'pendiente')) {
      out.push({
        key: `pj:${p.pcId}`, icon: '🧝', tipo: 'Personaje', quien: memberName(p.memberId),
        titulo: `${memberName(p.memberId) || 'Un jugador'} quiere jugar con ${p.summary?.name ?? 'un PJ'}`, texto: '',
        acciones: [{ id: 'si', label: '✓ Aprobar PJ', primary: true }, { id: 'no', label: 'Rechazar' }],
        campana: (a) => play.reviewPc(id, p.pcId, a === 'si' ? 'activo' : 'desvinculado'),
      });
    }
    return [...out, ...pendientesMercado(st.world)];
  }

  const count = () => items().length;

  /** Botón ✉️ de la cabecera (sólo el DM). */
  function button() {
    const n = count();
    return html`<button type="button" class="btn btn--ghost btn--sm camp-buzon ${n ? 'has-mail' : ''}" data-act="buzon" aria-label="Buzón del DM${n ? `: ${n} pendiente${n === 1 ? '' : 's'}` : ''}" title="Buzón del DM">
      <span aria-hidden="true">${n ? '📨' : '✉️'}</span>${n ? html`<span class="camp-buzon__n">${n > 99 ? '99+' : n}</span>` : ''}</button>`;
  }

  /** Decisión sobre el mercado, con la revisión (reintenta una vez si cambió). */
  async function decidirMercado(it, accion) {
    for (let intento = 0; intento < 2; intento += 1) {
      const it2 = intento === 0 ? it : pendientesMercado(st.world).find((x) => x.key === it.key);
      if (!it2) return { error: 'Ya no está pendiente.' };
      const res = it2.decidir(st.world, accion);
      if (res.error) return res;
      try {
        st.revision = await market.save(scope(), res.world, st.revision);
        st.world = res.world;
        return res;
      } catch (err) {
        if (err instanceof ApiError && err.code === 'conflict' && intento === 0) { await load(); continue; }
        return { error: err?.userMessage ?? 'No se pudo guardar.' };
      }
    }
    return { error: 'El mercado cambió mientras decidías. Inténtalo de nuevo.' };
  }

  function lista() {
    const todos = items();
    if (st.loading && !st.world) return html`<div class="loading" role="status"><span class="spinner"></span> Abriendo el buzón…</div>`;
    return html`${st.error ? html`<p class="callout callout--warning">${st.error}</p>` : ''}
      ${todos.length ? html`<ul class="buzon-list" role="list">${todos.map((it) => html`<li class="buzon-item" data-key="${it.key}">
        <div class="buzon-item__head"><span class="buzon-item__icon" aria-hidden="true">${it.icon}</span>
          <div class="buzon-item__body"><span class="badge">${it.tipo}</span>${Number.isFinite(it.dia) ? html` <small class="muted">· día ${it.dia}</small>` : ''}
            <p class="buzon-item__titulo">${it.titulo}</p>
            ${it.texto ? html`<p class="muted buzon-item__texto">${it.texto}</p>` : ''}
            ${it.nota ? html`<p class="field__hint">${it.nota}</p>` : ''}</div></div>
        ${it.acciones.length ? html`<div class="row buzon-item__acciones">${it.acciones.map((a) => html`<button type="button" class="btn btn--sm ${a.primary ? 'btn--primary' : 'btn--ghost'}" data-buzon="${a.id}">${a.label}</button>`)}</div>` : ''}
      </li>`)}</ul>` : html`<div class="empty-state"><p>📭 No hay nada esperando tu decisión.</p></div>`}`;
  }

  async function open() {
    load();
    await openDialog({
      title: '✉️ Buzón del DM',
      size: 'md',
      render(body) {
        const pintar = () => setHtml(body, html`<div class="stack">${lista()}</div>`);
        pintar();
        // Mientras está abierto, cada recarga repinta también el diálogo.
        repintar = () => { if (body.isConnected) pintar(); };
        body.addEventListener('click', async (ev) => {
          const b = ev.target.closest('[data-buzon]');
          if (!b || b.disabled) return;
          const it = items().find((x) => x.key === b.closest('[data-key]')?.dataset.key);
          if (!it) return;
          for (const x of b.closest('.buzon-item').querySelectorAll('button')) x.disabled = true;
          try {
            if (it.campana) { await it.campana(b.dataset.buzon); toast('Hecho.', { type: 'success' }); await onCampaign(); } else {
              const res = await decidirMercado(it, b.dataset.buzon);
              if (res.error) toast(res.error, { type: 'warning' });
              else toast(res.message ?? 'Hecho.', { type: 'success' });
            }
          } catch (err) {
            reportError(err, 'No se pudo completar.');
          }
          cambio();
        });
      },
    });
    repintar = null;
  }

  return {
    load, count, button, open,
    /** Lo que hay que hacer tras aprobar algo de la campaña (recargar el roster). */
    setOnCampaign(fn) { onCampaign = fn; },
  };
}
