// Selector de oficio (AgSt 1.82): un único botón en la cabecera que muestra
// dónde estás («⛏️ Minería ▾») y abre un panel con buscador, los oficios
// recientes y todos los oficios agrupados, cada uno con su estado (en curso,
// ocupado, necesita Maestro, próximamente). Reemplaza la barra «Ir a».
// En el móvil el panel sale desde abajo (hoja), en el PC es un diálogo.
import { html, setHtml } from '../../ui/dom.js';
import { openDialog } from '../../ui/feedback.js';
import { GRUPOS, OFICIOS, oficioMeta } from './registro.js';
import { aplicarColores } from './comun.js';

const PREF_RECIENTES = 'agarias-dnd:oficios-recientes';
const MAX_RECIENTES = 3;

const leer = () => { try { return JSON.parse(globalThis.localStorage?.getItem(PREF_RECIENTES) ?? '[]'); } catch { return []; } };

/** Oficios abiertos últimamente (los más nuevos primero). */
export function recientes() {
  const ids = Array.isArray(leer()) ? leer() : [];
  return ids.filter((id) => typeof id === 'string' && oficioMeta(id)).slice(0, MAX_RECIENTES);
}

/** Anota un oficio como reciente. */
export function anotarReciente(id) {
  if (!id || !oficioMeta(id)) return;
  const lista = [id, ...recientes().filter((x) => x !== id)].slice(0, MAX_RECIENTES);
  try { globalThis.localStorage?.setItem(PREF_RECIENTES, JSON.stringify(lista)); } catch { /* no crítico */ }
}

/** Sin tildes ni mayúsculas, para buscar. */
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** ¿El oficio coincide con lo buscado? Por nombre, grupo o lema. */
export function coincide(o, texto) {
  const q = norm(texto);
  if (!q) return true;
  const grupo = GRUPOS.find((g) => g.id === o.grupo)?.nombre ?? '';
  return norm(`${o.nombre} ${grupo}`).includes(q) || norm(o.lema).split(/\W+/).some((w) => w.startsWith(q));
}

const ETIQUETA = {
  activo: '● En curso',
  ocupado: '⏸ Ocupado',
  maestro: '🔒 Maestro',
  pronto: 'Próximamente',
};

/**
 * Botón de la cabecera. `estado(o)` → { tipo: 'activo'|'ocupado'|'disponible'|'maestro'|'pronto', rango }.
 * `actual` es el oficio abierto (o null en el lobby).
 */
export function botonSelector({ actual, activo }) {
  const m = actual ? oficioMeta(actual) : null;
  const enOtro = activo && activo.oficio !== actual;
  return html`<button type="button" class="ofi-sel-btn ${activo && activo.oficio === actual ? 'is-en-curso' : ''}" data-selector aria-haspopup="dialog" data-c="${m?.color ?? ''}">
    <span aria-hidden="true">${m?.icono ?? '⚒️'}</span> <span class="ofi-sel-btn__txt">${m?.nombre ?? 'Todos los oficios'}</span>
    ${enOtro ? html`<span class="ofi-sel-btn__dot is-en-curso" data-c="${activo.color}" title="${activo.nombre} en curso" aria-label="${activo.nombre} en curso"></span>` : ''}
    <span class="ofi-sel-btn__caret" aria-hidden="true">▾</span></button>`;
}

function fila(o, e) {
  const tipo = e.tipo;
  return html`<li><button type="button" class="ofi-sel-row is-${tipo} ${tipo === 'activo' ? 'is-en-curso' : ''}" data-v="${o.id}" data-c="${o.color}" ${tipo === 'pronto' ? 'disabled' : ''}>
    <span class="ofi-sel-row__icon" aria-hidden="true">${o.icono}</span>
    <span class="ofi-sel-row__name">${o.nombre}${e.rango ? html` <small>${e.rango}</small>` : ''}</span>
    ${ETIQUETA[tipo] ? html`<span class="ofi-sel-row__state">${ETIQUETA[tipo]}</span>` : ''}
  </button></li>`;
}

function lista(estado, texto) {
  const recs = texto ? [] : recientes().map(oficioMeta).filter((o) => estado(o).tipo !== 'pronto');
  const grupos = GRUPOS.map((g) => ({ g, items: OFICIOS.filter((o) => o.grupo === g.id && coincide(o, texto)) })).filter((x) => x.items.length);
  if (!grupos.length) return html`<p class="muted">Ningún oficio se llama así.</p>`;
  return html`
    ${recs.length ? html`<section class="ofi-sel-grupo"><h3>🕘 Recientes</h3><ul>${recs.map((o) => fila(o, estado(o)))}</ul></section>` : ''}
    ${grupos.map(({ g, items }) => html`<section class="ofi-sel-grupo"><h3>${g.icono} ${g.nombre}</h3><ul>${items.map((o) => fila(o, estado(o)))}</ul></section>`)}`;
}

/** Abre el panel. → id del oficio elegido, '' para «Todos los oficios», o undefined si se cierra. */
export function abrirSelector({ estado, actual, activo }) {
  return openDialog({
    title: '⚒️ Oficios',
    size: 'md',
    className: 'dialog--ofi-sel',
    closeOnBackdrop: true,
    render(body, close) {
      setHtml(body, html`
        ${activo ? html`<p class="ofi-sel-activo"><span class="is-en-curso ofi-sel-btn__dot" data-c="${activo.color}" aria-hidden="true"></span> <b>${activo.icono} ${activo.nombre}</b> en curso: ${activo.que}.</p>` : ''}
        <input type="search" class="input ofi-sel-buscar" placeholder="Buscar oficio…" aria-label="Buscar oficio" autocomplete="off" data-buscar>
        <div class="ofi-sel-lista" data-lista></div>
        <div class="dialog__actions"><button type="button" class="btn btn--ghost" data-v="" ${actual ? '' : 'disabled'}>⚒️ Ver todos los oficios</button></div>`);
      const host = body.querySelector('[data-lista]');
      const pintar = (t) => { setHtml(host, lista(estado, t)); aplicarColores(host); };
      pintar('');
      const buscar = body.querySelector('[data-buscar]');
      // En el móvil no se abre el teclado solo: el buscador es para quien lo quiera.
      if (globalThis.matchMedia?.('(pointer: fine)').matches) buscar.focus();
      buscar.addEventListener('input', () => pintar(buscar.value));
      buscar.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); host.querySelector('.ofi-sel-row:not([disabled])')?.click(); }
        if (e.key === 'ArrowDown') { e.preventDefault(); host.querySelector('.ofi-sel-row:not([disabled])')?.focus(); }
      });
      body.addEventListener('keydown', (e) => {
        if (!['ArrowDown', 'ArrowUp'].includes(e.key) || !e.target.matches('.ofi-sel-row')) return;
        e.preventDefault();
        const filas = [...host.querySelectorAll('.ofi-sel-row:not([disabled])')];
        const i = filas.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1);
        if (i < 0) buscar.focus();
        else filas[Math.min(i, filas.length - 1)]?.focus();
      });
      body.addEventListener('click', (e) => {
        const b = e.target.closest('[data-v]');
        if (b && !b.disabled) close(b.dataset.v);
      });
    },
  });
}
