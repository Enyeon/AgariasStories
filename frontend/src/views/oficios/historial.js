// Historial de los Oficios del PJ (las últimas 50 actividades y ventas).
import { html, setHtml, formatDate } from '../../ui/dom.js';
import { formatCp } from '../../domain/money.js';
import { aplicarColores, estrellas, lote } from './comun.js';
import { DEFS, oficioMeta } from './registro.js';

const MODOS = { veta: 'Minar Yo', jornada: 'Minar Rápido', venta: 'Venta' };

export function renderHistorial(el, app) {
  const lista = app.state.character.oficios?.historial ?? [];
  setHtml(el, lista.length ? html`
    <ol class="ofi-history">
      ${lista.map((h) => {
        const meta = oficioMeta(h.oficio);
        const def = DEFS[h.oficio];
        return html`<li class="ofi-history__item ofi-history__item--${h.modo}">
          <span class="ofi-history__icon" aria-hidden="true">${h.modo === 'venta' ? '💰' : meta?.icono ?? '⚒️'}</span>
          <div class="ofi-history__body">
            <p class="ofi-history__title"><b>${h.titulo}</b>${h.lugar ? html` <span class="muted">· ${h.lugar}</span>` : ''}</p>
            <p class="ofi-history__meta muted">Día ${h.dia} · ${MODOS[h.modo] ?? h.modo}${h.fecha ? ` · ${formatDate(h.fecha)}` : ''}</p>
            ${h.lotes.length && def ? html`<div class="ofi-lotes">${h.lotes.map((l) => lote(l, def))}</div>` : ''}
            ${h.notas ? html`<p class="ofi-history__notes muted">${h.notas}</p>` : ''}
          </div>
          <div class="ofi-history__nums">
            ${h.valorCp ? html`<span>${h.modo === 'venta' ? '+' : ''}${formatCp(h.valorCp)}</span>` : ''}
            ${h.xp ? html`<span class="ofi-history__xp">+${h.xp} XP</span>` : ''}
            ${h.dano ? html`<span class="ofi-history__hp">−${h.dano} PG</span>` : ''}
            ${h.estrellas ? estrellas(h.estrellas) : ''}
          </div>
        </li>`;
      })}
    </ol>` : html`<div class="empty-state"><p>Todavía no hay nada en el historial. Lo que hagas en los Oficios aparecerá aquí.</p></div>`);
  aplicarColores(el);
}
