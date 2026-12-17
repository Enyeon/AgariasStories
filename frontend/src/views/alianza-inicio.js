// «Inicio» de una Alianza (AgSt 1.76, Fase 10): cifras de un vistazo, lo que espera
// algo de ti, obras en curso, lo último que pasó y accesos directos. También la barra
// para saltar a cada sección. Las acciones las maneja el panel con data-al="…".

import { html } from '../ui/dom.js';
import { cifras, pendientes, obrasEnCurso } from '../domain/alianzas/inicio.js';

export const SECCIONES = [
    // 2.53: Reclutas antes de Inventarios; Propuestas y Acontecimientos justo antes del Registro.
    ['inicio', '🏠', 'Inicio'], ['members', '👥', 'Miembros'], ['lands', '🏞️', 'Terrenos'], ['pop', '🏘️', 'Población'],
    ['rec', '🧑‍🔧', 'Reclutas'], ['inv', '🎒', 'Inventarios'], ['props', '🗳️', 'Propuestas'], ['ev', '📣', 'Acontecimientos'], ['ledger', '📜', 'Registro'],
];

/** id del ancla de una sección. */
export const anclaDe = (sec, allianceId) => `al-${sec}-${allianceId}`;

/** Barra de secciones (se queda arriba al desplazarse). */
export function navSecciones(a, { badges = {} } = {}) {
    return html`<nav class="al-nav" aria-label="Secciones de ${a.name}">${SECCIONES.map(([sec, icon, label]) => html`
      <button type="button" class="al-nav__chip" data-al="jump" data-a="${a.allianceId}" data-sec="${sec}">
        <span aria-hidden="true">${icon}</span> ${label}${badges[sec] ? html` <span class="camp-dot">${badges[sec]}</span>` : ''}</button>`)}</nav>`;
}

/**
 * Bloque Inicio. `ctx`: { isDm, pcId, myPcs, money, people, sites, day, ledger (filas o null), ledgerText,
 *   puede: { dinero, construir, reclutar, proponer } }
 */
export function inicioAlianza(a, ctx) {
    const c = cifras(a, ctx);
    const tareas = pendientes(a, { pcId: ctx.pcId, myPcs: ctx.myPcs, esDm: ctx.isDm, people: ctx.people, sites: ctx.sites });
    const obras = obrasEnCurso(ctx.sites, ctx.day).slice(0, 4);
    const tile = (sec, icon, label, value, extra = '') => html`<button type="button" class="al-tile" data-al="jump" data-a="${a.allianceId}" data-sec="${sec}">
        <span class="al-tile__label">${icon} ${label}</span><span class="al-tile__value">${value}</span>${extra ? html`<span class="al-tile__extra">${extra}</span>` : ''}</button>`;
    const firstLand = (a.lands ?? [])[0];
    return html`<section class="al-home stack" id="${anclaDe('inicio', a.allianceId)}" aria-label="Inicio de ${a.name}">
      <div class="al-tiles">
        ${tile('inicio', '💰', 'Tesoro', ctx.money(c.tesoroCp), c.deudaCp ? `💸 debe ${ctx.money(c.deudaCp)}` : '')}
        ${tile('lands', '🏞️', 'Terrenos', `${c.terrenos.n}/${c.terrenos.max}`)}
        ${tile('lands', '🏗️', 'Obras', String(c.obras.n), c.obras.proxima != null ? `la próxima en ${c.obras.proxima} d` : '')}
        ${c.poblacion ? tile('pop', '🏘️', 'Población', `${c.poblacion.n}/${c.poblacion.max}`) : ''}
        ${tile('props', '🗳️', 'Propuestas', String(c.propuestas))}
        ${c.enJuego ? tile('ev', '📣', 'En juego', String(c.enJuego)) : ''}
      </div>

      ${tareas.length ? html`<div class="al-todo">
        <h3 class="al-h3">⏳ Esperan algo de ti (${tareas.length})</h3>
        <ul class="al-todo__list" role="list">${tareas.slice(0, 6).map((t) => html`<li>
          <button type="button" class="al-todo__item" data-al="jump" data-a="${a.allianceId}" data-sec="${t.seccion}"><span aria-hidden="true">${t.icon}</span> <span>${t.texto}</span> <span class="al-todo__go" aria-hidden="true">›</span></button></li>`)}</ul>
        ${tareas.length > 6 ? html`<p class="small muted">Y ${tareas.length - 6} más.</p>` : ''}
      </div>` : html`<p class="small muted al-todo__none">✔️ Nada te espera por ahora.</p>`}

      <div class="al-home__cols">
        <div>
          <h3 class="al-h3">📰 Lo último</h3>
          ${ctx.ledger == null ? html`<p class="small muted">Cargando…</p>`
            : ctx.ledger.length ? html`<ol class="al-feed" role="list">${ctx.ledger.slice(0, 5).map((r) => html`<li><span class="muted small">${r.day != null ? `Día ${r.day}` : ''}</span> ${ctx.ledgerText(r)}</li>`)}</ol>
              <button type="button" class="btn btn--ghost btn--sm" data-al="jump" data-a="${a.allianceId}" data-sec="ledger">Ver el registro completo ›</button>`
              : html`<p class="small muted">Todavía no pasó nada.</p>`}
        </div>
        ${obras.length ? html`<div>
          <h3 class="al-h3">🏗️ Obras en curso</h3>
          <ul class="al-feed" role="list">${obras.map((o) => html`<li>${o.icon} ${o.repair ? 'Reparando: ' : ''}${o.label} <span class="muted small">· ${o.plotName} · ${o.left ? `faltan ${o.left} día${o.left === 1 ? '' : 's'}` : 'termina hoy'}</span></li>`)}</ul>
        </div>` : ''}
      </div>

      <div class="al-shortcuts" role="group" aria-label="Accesos directos">
        ${ctx.puede.dinero ? html`<button type="button" class="btn btn--primary btn--sm" data-al="money" data-a="${a.allianceId}" data-d="depositar">💰 Depositar</button>
          <button type="button" class="btn btn--ghost btn--sm" data-al="money" data-a="${a.allianceId}" data-d="retirar">Retirar</button>` : ''}
        <button type="button" class="btn btn--ghost btn--sm" data-al="jump" data-a="${a.allianceId}" data-sec="inv">🎒 Inventarios</button>
        ${firstLand ? html`<button type="button" class="btn btn--ghost btn--sm" data-al="site" data-a="${a.allianceId}" data-plot="${firstLand.plotId}">🗺️ Mapa${(a.lands ?? []).length > 1 ? ` · ${firstLand.plot?.name ?? ''}` : ''}</button>` : ''}
        ${firstLand && ctx.puede.construir ? html`<button type="button" class="btn btn--ghost btn--sm" data-al="site" data-a="${a.allianceId}" data-plot="${firstLand.plotId}" data-start="catalog">🏗️ Construir</button>` : ''}
        ${ctx.puede.reclutar ? html`<button type="button" class="btn btn--ghost btn--sm" data-al="recruit" data-a="${a.allianceId}" data-k="recluta">＋ Reclutar</button>` : ''}
        ${ctx.isDm ? html`<button type="button" class="btn btn--ghost btn--sm" data-al="dm-coins" data-a="${a.allianceId}">🪙 Monedas al Tesoro</button>` : ''}
        ${ctx.puede.proponer ? html`<button type="button" class="btn btn--ghost btn--sm" data-al="propose" data-a="${a.allianceId}">＋ Propuesta</button>` : ''}
      </div>
    </section>`;
}
