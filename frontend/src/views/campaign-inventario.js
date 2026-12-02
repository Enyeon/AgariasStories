// Depositar y retirar objetos de un inventario compartido (AgSt 1.69 · Fase 3).
//
// Pensado para el teléfono: lista con casillas grandes, cantidades con un toque
// (1 · 10 · Todo), filtros de un toque y, antes de confirmar, cuántas casillas
// vas a usar. Todo lo elegido se mueve en UNA operación del servidor (que
// también decide si cabe y si hace falta aprobación).

import { html, raw, setHtml } from '../ui/dom.js';
import { openDialog } from '../ui/feedback.js';
import { shortName } from '../domain/names.js';
import { CONTENEDORES, simular, textoSimulacion } from '../domain/alianzas/casillas.js';
import { depositables, lineasDeposito, lineasRetiro, itemsDeSeleccion, FILTROS } from '../domain/alianzas/movimientos.js';

const CAT_ICON = { arma: '⚔️', municion: '🏹', armadura: '🛡️', herramienta: '🔧', consumible: '🧪', equipo: '🎒', material: '🪨', magico: '✨', tesoro: '💎', otro: '📦' };

/** Precios del catálogo (para el valor por unidad y las aprobaciones). Se carga una vez. */
let catalog = null;
async function precioDe() {
  if (!catalog) {
    const mod = await import('../data/shop/items.json');
    const list = mod.default?.items ?? mod.default ?? [];
    catalog = new Map(list.map((it) => [it.id, Number(it.price) || 0]));
  }
  return (ref) => catalog.get(ref) ?? 0;
}

/** Fila con cantidad: casilla + «1 · 10 · Todo» + número. */
function qtyRow({ key, label, units, icon, hint, chosen }) {
  const n = chosen ?? 0;
  return html`<li class="mv-row ${n ? 'is-on' : ''}" data-row="${key}">
    <label class="mv-row__main"><input type="checkbox" data-pick="${key}" ${n ? raw('checked') : ''}>
      <span class="mv-row__icon" aria-hidden="true">${icon}</span>
      <span class="mv-row__text"><span class="mv-row__name" title="${label}">${label}</span><small class="muted">tienes ${units}${hint ? ` · ${hint}` : ''}</small></span></label>
    <span class="mv-row__qty">
      ${units > 1 ? html`<button type="button" class="btn btn--ghost btn--sm" data-q="${key}" data-v="1">1</button>
        ${units > 10 ? html`<button type="button" class="btn btn--ghost btn--sm" data-q="${key}" data-v="10">10</button>` : ''}
        <button type="button" class="btn btn--ghost btn--sm" data-q="${key}" data-v="todo">Todo</button>` : ''}
      <input class="input mv-row__n" type="number" min="0" max="${units}" value="${n || ''}" placeholder="0" data-n="${key}" aria-label="Cantidad de ${label}">
    </span>
  </li>`;
}

/**
 * Elegir y mover. `mode`: 'depositar' | 'retirar'.
 *   inv: el inventario (con stacks, slotsItems, slotsWeapons, used, accepts)
 *   pcs: [{ pcId, name }] con los que se puede actuar; loadCharacter(pcId) → ficha
 *   onSubmit({ pcId, lineas, valorCp }) → Promise (cierra al terminar bien)
 *   approval: (valorCp, pcId) → texto de aviso si hará falta aprobación (o '')
 */
export function moveDialog({ mode, inv, pcs, loadCharacter, onSubmit, approval = () => '' }) {
  const deposit = mode === 'depositar';
  const meta = CONTENEDORES[inv.kind] ?? CONTENEDORES.otro;
  return openDialog({
    title: `${deposit ? 'Depositar en' : 'Retirar de'} ${meta.icon} ${shortName(inv.name, 32)}`,
    size: 'md',
    className: 'mv-dialog',
    async render(el, close) {
      const st = { pcId: pcs[0]?.pcId ?? null, list: [], pick: {}, filter: 'todo', loading: true, error: null, busy: false };

      async function loadList() {
        st.loading = true;
        st.error = null;
        st.pick = {};
        paint();
        try {
          if (deposit) {
            const [character, precio] = await Promise.all([loadCharacter(st.pcId), precioDe()]);
            st.list = character ? depositables(character, { precioDe: precio }) : [];
            if (!character) st.error = 'No se pudo abrir la ficha de ese personaje.';
          } else {
            st.list = (inv.stacks ?? []).map((s) => ({ key: String(s.stackId), label: s.item?.name ?? 'Objeto', units: s.qty, cat: s.cat, unitCp: s.unitCp, item: s.item }));
          }
        } catch (err) {
          st.error = err?.userMessage ?? 'No se pudo cargar.';
        }
        st.loading = false;
        paint();
      }

      const selection = () => Object.fromEntries(Object.entries(st.pick).filter(([, v]) => v));
      function summary() {
        const sel = selection();
        if (!Object.keys(sel).length) return { text: deposit ? 'Elige qué guardar.' : 'Elige qué sacar.', ok: false };
        if (deposit) {
          const { lineas, error } = lineasDeposito(st.list, sel);
          if (error) return { text: error, ok: false };
          const sim = simular(inv, inv.stacks ?? [], itemsDeSeleccion(st.list, lineas));
          if (sim.rechazadas.length) return { text: `«${meta.label}» no admite: ${sim.rechazadas.join(', ')}.`, ok: false };
          if (!sim.cabe) return { text: `No cabe: ${textoSimulacion(sim)}`, ok: false };
          return { text: textoSimulacion(sim), ok: true, lineas, count: lineas.length };
        }
        const { lineas, valorCp, error } = lineasRetiro(inv.stacks, sel);
        if (error) return { text: error, ok: false };
        const warn = approval(valorCp, st.pcId);
        return { text: warn || `Sacarás ${lineas.reduce((t, l) => t + l.qty, 0)} unidad(es) a la ficha de ${shortName(pcs.find((p) => p.pcId === st.pcId)?.name ?? '', 24)}.`, ok: true, lineas, valorCp, count: lineas.length, warn: Boolean(warn) };
      }

      let painting = false;
      function paint() {
        // Al redibujar se quita el campo con el foco y el navegador dispara «change»: no se redibuja dentro de otro dibujo.
        if (painting) return;
        painting = true;
        try { draw(); } finally { painting = false; }
      }

      /** Sólo el resumen y el botón (al escribir una cantidad: no se rehace la lista ni se pierde el toque en «Retirar»). */
      function refresh() {
        const s = summary();
        const p = el.querySelector('[data-summary]');
        const go = el.querySelector('[data-go]');
        if (p) { p.textContent = s.text; p.className = `small ${s.ok ? (s.warn ? 'text-warning' : '') : 'muted'}`; }
        if (go) {
          go.disabled = !s.ok || st.busy;
          go.textContent = st.busy ? 'Moviendo…' : `${deposit ? 'Depositar' : s.warn ? 'Pedir aprobación' : 'Retirar'}${s.count ? ` (${s.count})` : ''}`;
        }
      }

      /** Marca la fila como elegida (o no) sin redibujar. */
      function markRow(key) {
        const row = el.querySelector(`[data-row="${CSS.escape(key)}"]`);
        const on = Boolean(st.pick[key]);
        row?.classList.toggle('is-on', on);
        const box = row?.querySelector('[data-pick]');
        if (box) box.checked = on;
      }

      function draw() {
        const visible = st.list.filter(FILTROS[st.filter]?.test ?? (() => true));
        const s = summary();
        setHtml(el, html`<div class="stack mv">
          ${pcs.length > 1 ? html`<label class="row small">${deposit ? 'Desde la ficha de' : 'A la ficha de'}
            <select class="select select--sm" data-pc>${pcs.map((p) => html`<option value="${p.pcId}" ${p.pcId === st.pcId ? raw('selected') : ''}>${shortName(p.name, 30)}</option>`)}</select></label>` : ''}
          <p class="small muted">Objetos ${inv.used?.objeto ?? 0}/${inv.slotsItems}${inv.slotsWeapons ? ` · Armas ${inv.used?.arma ?? 0}/${inv.slotsWeapons}` : ''}${inv.accepts ? ` · sólo ${inv.accepts.join(', ')}` : ''}</p>
          <div class="row mv-filters" role="group" aria-label="Filtrar">${Object.entries(FILTROS).map(([k, f]) => html`<button type="button" class="chip" aria-pressed="${st.filter === k}" data-filter="${k}">${f.label}</button>`)}</div>
          ${st.loading ? html`<p class="loading" role="status"><span class="spinner"></span> Cargando…</p>`
            : st.error ? html`<p class="callout callout--warning">${st.error}</p>`
              : visible.length ? html`<ul class="mv-list" role="list">${visible.map((d) => qtyRow({ key: d.key, label: d.label, units: d.units, icon: CAT_ICON[d.cat] ?? '📦', hint: d.source === 'bolsa' ? 'bolsa de Oficios' : '', chosen: st.pick[d.key] === 'todo' ? d.units : st.pick[d.key] }))}</ul>`
                : html`<p class="muted">${deposit ? 'No hay nada para guardar con este filtro.' : 'No hay nada con este filtro.'}</p>`}
          <div class="mv-footer">
            <p class="small ${s.ok ? (s.warn ? 'text-warning' : '') : 'muted'}" data-summary>${s.text}</p>
            <div class="dialog__footer">
              <button type="button" class="btn btn--ghost" data-dialog-close>Cancelar</button>
              <button type="button" class="btn btn--primary" data-go ${s.ok && !st.busy ? '' : raw('disabled')}>${st.busy ? 'Moviendo…' : `${deposit ? 'Depositar' : s.warn ? 'Pedir aprobación' : 'Retirar'}${s.count ? ` (${s.count})` : ''}`}</button>
            </div>
          </div>
        </div>`);
      }

      const setQty = (key, v) => {
        const d = st.list.find((x) => x.key === key);
        if (!d) return;
        const n = v === 'todo' ? d.units : Math.max(0, Math.min(d.units, Math.trunc(Number(v) || 0)));
        st.pick[key] = n === d.units && n > 0 ? 'todo' : n;
      };

      el.addEventListener('click', async (e) => {
        const q = e.target.closest('[data-q]');
        if (q) { setQty(q.dataset.q, q.dataset.v); paint(); return; }
        const f = e.target.closest('[data-filter]');
        if (f) { st.filter = f.dataset.filter; paint(); return; }
        if (e.target.closest('[data-go]')) {
          const s = summary();
          if (!s.ok || st.busy) return;
          st.busy = true;
          paint();
          const ok = await onSubmit({ pcId: st.pcId, lineas: s.lineas, valorCp: s.valorCp ?? 0 }).catch(() => false);
          st.busy = false;
          if (ok) close(true);
          else paint();
        }
      });
      el.addEventListener('change', (e) => {
        const t = e.target;
        if (t.matches('[data-pc]')) { st.pcId = t.value; loadList(); return; }
        if (t.matches('[data-pick]')) { setQty(t.dataset.pick, t.checked ? 1 : 0); paint(); return; }
        if (t.matches('[data-n]')) { setQty(t.dataset.n, t.value); markRow(t.dataset.n); refresh(); }
      });
      // Mientras se escribe la cantidad, el resumen se actualiza sin rehacer la lista.
      el.addEventListener('input', (e) => {
        if (e.target.matches('[data-n]')) { setQty(e.target.dataset.n, e.target.value); markRow(e.target.dataset.n); refresh(); }
      });
      await loadList();
    },
  });
}
