// Mapa de un terreno de la Alianza (AgSt 1.71, Fase 5): ver la distribución,
// construir o reparar (con presupuesto y materiales de la Alianza), mover y girar
// edificios, trazar caminos y derribar. El editor visual completo (zoom, arrastrar)
// llega en la Fase 9; aquí se toca una casilla o se usan las flechas.

import { html, raw, setHtml } from '../ui/dom.js';
import { toast, confirmDialog, openDialog } from '../ui/feedback.js';
import { shortName } from '../domain/names.js';
import { puedeEditarMapa } from '../domain/alianzas/permisos.js';
import { CONTENEDORES } from '../domain/alianzas/casillas.js';
import {
    CATALOGO, CELDA, EDIFICIOS, ESPECIALES, dims, celdasDe, puertaDe, encaja, primerHueco, accesos, trazarCaminos, limpiarCaminos,
    existenciasDe, presupuesto, limiteDe, estadoDe, modoObra, modoDerribo,
} from '../domain/alianzas/mapa.js';
import { nombreRecurso } from '../domain/shop/propios.js';

const PX = 28;
const m2 = (b) => (b.ancho ?? b.w) * (b.largo ?? b.h) * CELDA * CELDA;
const clone = (v) => JSON.parse(JSON.stringify(v));

/**
 * Abre el mapa de un terreno.
 * `site`: { plotId, allianceId, plot, layout, revision }. `reload()` → { day, sites } nuevos.
 */
export function siteDialog({ campaignId, alianzas, alliance, site: initial, day: initialDay, actingPc, isDm, containers, money, reload, onChanged }) {
    const st = {
        site: initial, day: initialDay, mode: 'ver', sel: null, ghost: null, draft: null, tool: 'mover', useMat: true, busy: false, catalog: false, msg: null,
    };
    const esDm = isDm();
    const plotName = () => st.site.plot?.name ?? st.site.plotId;
    const layout = () => (st.mode === 'editar' ? st.draft : st.site.layout);
    const obra = () => modoObra(alliance(), actingPc(), { esDm });
    const derribo = () => modoDerribo(alliance(), actingPc(), { esDm });
    const editor = () => puedeEditarMapa(alliance(), actingPc(), { esDm });
    const stock = () => existenciasDe(containers(), st.site.allianceId);
    const quote = (def, especial = null) => presupuesto(def, st.site.plot, { especial, existencias: stock(), usar: st.useMat });
    const byUid = (uid) => (layout().buildings ?? []).find((b) => b.uid === uid) ?? null;
    const defOf = (b) => EDIFICIOS[b.id] ?? { label: b.id, icon: '🏠' };
    const containerOf = (b) => (b.containerId ? containers().find((c) => c.containerId === b.containerId) : null);

    let root = null;

    async function refresh() {
        try {
            const res = await reload();
            const s = res?.sites?.find((x) => x.plotId === st.site.plotId);
            if (s) st.site = s;
            if (res?.day != null) st.day = res.day;
        } catch { /* se queda con lo que había */ }
        await onChanged?.();
    }

    async function act(fn, ok) {
        if (st.busy) return null;
        st.busy = true;
        paint();
        try {
            const res = await fn();
            toast(res?.pending ? 'Propuesta creada: la Mesa redonda la vota (pestaña Alianzas → Propuestas).' : ok, { type: res?.pending ? 'info' : 'success' });
            await refresh();
            return res;
        } catch (err) {
            toast(err?.userMessage ?? 'No se pudo completar.', { type: 'error' });
            if (err?.code === 'conflict') await refresh();
            return null;
        } finally {
            st.busy = false;
            paint();
        }
    }

    // ─────────────────────────── dibujo ───────────────────────────

    function svg() {
        const lay = layout();
        const W = lay.cols * PX;
        const H = lay.rows * PX;
        const access = accesos(lay);
        const ghostOk = st.ghost ? encaja(lay, st.ghost).ok : true;
        const rect = (x, y, w, h, cls, extra = '') => `<rect x="${x * PX}" y="${y * PX}" width="${w * PX}" height="${h * PX}" class="${cls}" ${extra}/>`;
        const parts = [];
        parts.push(`<defs><pattern id="site-grid" width="${PX}" height="${PX}" patternUnits="userSpaceOnUse"><path d="M ${PX} 0 L 0 0 0 ${PX}" class="site-gridline"/></pattern>
          <pattern id="site-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="8" class="site-hatch"/></pattern></defs>`);
        parts.push(`<rect width="${W}" height="${H}" class="site-ground"/><rect width="${W}" height="${H}" fill="url(#site-grid)"/>`);
        for (const [x, y] of lay.roads ?? []) parts.push(rect(x, y, 1, 1, 'site-road'));
        for (const [x, y] of lay.blocked ?? []) parts.push(`${rect(x, y, 1, 1, 'site-rock')}<text x="${(x + 0.5) * PX}" y="${(y + 0.5) * PX}" class="site-emoji">🪨</text>`);
        if (lay.entrance) {
            const [ex, ey] = lay.entrance;
            parts.push(`${rect(ex, ey, 1, 1, 'site-entrance')}<text x="${(ex + 0.5) * PX}" y="${(ey + 0.5) * PX}" class="site-emoji">🚪</text>`);
        }
        for (const b of lay.buildings ?? []) {
            const { w, h } = dims(b);
            const def = defOf(b);
            const e = estadoDe(b, st.day);
            const cls = ['site-b', `is-${b.state}`, b.uid === st.sel ? 'is-sel' : '', st.mode === 'editar' && !encaja(lay, b, { ignorar: b.uid }).ok ? 'is-bad' : ''].join(' ');
            const [dx, dy] = puertaDe(b);
            const icon = b.state === 'ruina' ? (ESPECIALES[b.especial]?.icon ?? '🏚️') : def.icon;
            parts.push(`<g data-uid="${b.uid}" class="${cls}">${rect(b.x, b.y, w, h, 'site-b__body')}
              ${b.state === 'obra' ? rect(b.x, b.y, w, h, 'site-b__works', 'fill="url(#site-hatch)"') : ''}
              <text x="${(b.x + w / 2) * PX}" y="${(b.y + h / 2) * PX}" class="site-emoji site-b__icon" style="font-size:${Math.min(w, h) >= 3 ? 26 : 16}px">${icon}</text>
              ${e.obra ? `<text x="${b.x * PX + 5}" y="${(b.y + h) * PX - 6}" class="site-b__days">🏗️ ${e.left} d</text>` : ''}
              ${b.state !== 'ruina' && !access.get(b.uid) ? `<text x="${(b.x + 0.5) * PX}" y="${(b.y + 0.5) * PX}" class="site-emoji site-b__warn">⚠️</text>` : ''}
              <circle cx="${(dx + 0.5) * PX}" cy="${(dy + 0.5) * PX}" r="4" class="site-door"/></g>`);
        }
        if (st.ghost) {
            const { w, h } = dims(st.ghost);
            const [dx, dy] = puertaDe(st.ghost);
            parts.push(`<g class="site-ghost ${ghostOk ? 'is-ok' : 'is-bad'}">${rect(st.ghost.x, st.ghost.y, w, h, 'site-ghost__body')}
              <text x="${(st.ghost.x + w / 2) * PX}" y="${(st.ghost.y + h / 2) * PX}" class="site-emoji" style="font-size:${Math.min(w, h) >= 3 ? 26 : 16}px">${EDIFICIOS[st.ghost.id]?.icon ?? '🏗️'}</text>
              <circle cx="${(dx + 0.5) * PX}" cy="${(dy + 0.5) * PX}" r="4" class="site-door"/></g>`);
        }
        const label = `Mapa de ${plotName()}: ${lay.cols} × ${lay.rows} casillas de ${CELDA} m, ${(lay.buildings ?? []).length} construcciones.`;
        return raw(`<svg class="site-svg" viewBox="0 0 ${W} ${H}" style="min-width:${Math.min(lay.cols * 18, 520)}px" role="img" aria-label="${label.replace(/"/g, '&quot;')}" data-site-svg>${parts.join('')}</svg>`);
    }

    const arrows = (what) => html`<div class="site-arrows" role="group" aria-label="Mover">
      <button type="button" class="btn btn--ghost btn--sm" data-s="${what}" data-dx="0" data-dy="-1" aria-label="Arriba">↑</button>
      <button type="button" class="btn btn--ghost btn--sm" data-s="${what}" data-dx="-1" data-dy="0" aria-label="Izquierda">←</button>
      <button type="button" class="btn btn--ghost btn--sm" data-s="${what}" data-dx="1" data-dy="0" aria-label="Derecha">→</button>
      <button type="button" class="btn btn--ghost btn--sm" data-s="${what}" data-dx="0" data-dy="1" aria-label="Abajo">↓</button>
      <button type="button" class="btn btn--ghost btn--sm" data-s="${what}-rot" aria-label="Girar">⟳ Girar</button></div>`;

    function quoteLines(q) {
        return html`<ul class="small site-quote">
          <li>Obra: ${money(q.base)}</li>
          ${q.lineas.map((l) => html`<li>${l.n} × ${nombreRecurso(l.oficio, l.recurso)}${l.usa ? ` (${l.usa} de la Alianza)` : ''}${l.compra ? ` · se compran ${l.compra}: ${money(l.cp)}` : ''}</li>`)}
          <li><strong>Total: ${money(q.total)}</strong> · ${q.dias} día${q.dias === 1 ? '' : 's'} de obra</li></ul>`;
    }

    function catalogPanel() {
        const lay = layout();
        return html`<section class="stack site-panel">
          <div class="row row--between"><h3 class="site-h3">🏗️ ¿Qué construir?</h3>
            <button type="button" class="btn btn--ghost btn--sm" data-s="catalog-close">Cerrar</button></div>
          <label class="row small"><input type="checkbox" data-s-usemat ${st.useMat ? raw('checked') : ''}> Usar los materiales de Oficios que haya en los inventarios de la Alianza</label>
          <p class="small muted">Tesoro: ${money(alliance()?.treasuryCp ?? 0)}. Cada casilla mide ${CELDA} × ${CELDA} m.</p>
          <ul class="site-catalog" role="list">${CATALOGO.edificios.map((def) => {
            const q = quote(def);
            const lim = limiteDe(lay, def);
            const hueco = lim ? null : primerHueco(lay, def);
            const kind = def.contenedor ? CONTENEDORES[def.contenedor] : null;
            return html`<li class="site-item">
              <p><strong>${def.icon} ${def.label}</strong> <small class="muted">${def.ancho * CELDA} × ${def.largo * CELDA} m (${m2(def)} m²)</small></p>
              <p class="small">${def.descripcion}</p>
              <p class="small">${money(q.total)} · ${q.dias} días${kind ? ` · 🎒 ${kind.label}` : ''}${def.poblacion ? ` · 🛏️ ${def.poblacion} personas` : ''}</p>
              <button type="button" class="btn btn--primary btn--sm" data-s="pick" data-id="${def.id}" ${lim || !hueco ? raw('disabled') : ''}>Elegir lugar</button>
              ${lim ? html`<p class="small muted">${lim}</p>` : !hueco ? html`<p class="small muted">No hay sitio libre para esta huella.</p>` : ''}
            </li>`;
        })}</ul></section>`;
    }

    function placePanel() {
        const g = st.ghost;
        const def = EDIFICIOS[g.id];
        const fit = encaja(layout(), g);
        const q = quote(def);
        const mode = obra();
        return html`<section class="stack site-panel">
          <h3 class="site-h3">📍 ${def.icon} ${def.label}: elige el lugar</h3>
          <p class="small muted">Toca una casilla del mapa (será la esquina de arriba a la izquierda) o usa las flechas. El punto marca la puerta.</p>
          ${arrows('ghost')}
          ${fit.ok ? '' : html`<p class="small site-bad">⚠️ ${fit.motivo}</p>`}
          ${quoteLines(q)}
          ${q.total > (alliance()?.treasuryCp ?? 0) && mode === 'directo' ? html`<p class="small site-bad">El Tesoro no alcanza.</p>` : ''}
          <div class="row">
            <button type="button" class="btn btn--primary btn--sm" data-s="build" ${!fit.ok || st.busy ? raw('disabled') : ''}>${mode === 'propuesta' ? '🗳️ Proponer a la Mesa' : `Construir por ${money(q.total)}`}</button>
            <button type="button" class="btn btn--ghost btn--sm" data-s="cancel">Cancelar</button>
          </div></section>`;
    }

    function selPanel(b) {
        const def = defOf(b);
        const e = estadoDe(b, st.day);
        const c = containerOf(b);
        const acc = accesos(layout()).get(b.uid);
        const esp = b.state === 'ruina' ? ESPECIALES[b.especial] : null;
        const q = esp ? quote(def, b.especial) : null;
        return html`<section class="stack site-panel">
          <div class="row row--between"><h3 class="site-h3">${esp ? `${esp.icon} ${esp.label}` : `${def.icon} ${def.label}`}</h3>
            <button type="button" class="btn btn--ghost btn--sm" data-s="unsel">Cerrar</button></div>
          <p class="small">${e.icon} ${e.label} · ${dims(b).w * CELDA} × ${dims(b).h * CELDA} m${b.state !== 'ruina' ? (acc ? ' · 🛣️ con camino a la entrada' : ' · ⚠️ sin camino a la entrada') : ''}</p>
          ${c ? html`<p class="small">🎒 Inventario «${shortName(c.name, 40)}»: ${c.used?.objeto ?? 0}/${c.slotsItems} casillas (se usa en «🎒 Inventarios» de la Alianza).</p>`
            : def.contenedor && b.state !== 'operativa' ? html`<p class="small muted">Tendrá su inventario cuando esté terminado.</p>` : ''}
          ${esp ? html`<p class="small">Se puede reparar: queda como ${def.icon} ${def.label}. Antes: ${esp.tarea.toLowerCase()} (lo narra el DM).</p>${quoteLines(q)}` : ''}
          <div class="row">
            ${esp && obra() ? html`<button type="button" class="btn btn--primary btn--sm" data-s="repair" data-uid="${b.uid}" ${st.busy ? raw('disabled') : ''}>${obra() === 'propuesta' ? '🗳️ Proponer reparar' : `🛠️ Reparar por ${money(q.total)}`}</button>` : ''}
            ${b.state !== 'ruina' && editor() ? html`<button type="button" class="btn btn--ghost btn--sm" data-s="edit" data-uid="${b.uid}">✋ Mover</button>` : ''}
            ${derribo() ? html`<button type="button" class="btn btn--ghost btn--sm" data-s="demolish" data-uid="${b.uid}" ${st.busy ? raw('disabled') : ''}>${b.state === 'obra' ? 'Cancelar obra' : b.state === 'ruina' ? 'Despejar ruinas' : 'Derribar'}${derribo() === 'propuesta' ? ' (se vota)' : ''}</button>` : ''}
          </div></section>`;
    }

    function editPanel() {
        const lay = st.draft;
        const bad = (lay.buildings ?? []).filter((b) => !encaja(lay, b, { ignorar: b.uid }).ok);
        const sel = st.sel ? byUid(st.sel) : null;
        return html`<section class="stack site-panel">
          <h3 class="site-h3">✋ Editando la distribución</h3>
          <div class="row" role="group" aria-label="Herramienta">
            <button type="button" class="btn btn--sm ${st.tool === 'mover' ? 'btn--primary' : 'btn--ghost'}" data-s="tool" data-t="mover" aria-pressed="${st.tool === 'mover'}">🏠 Mover edificios</button>
            <button type="button" class="btn btn--sm ${st.tool === 'caminos' ? 'btn--primary' : 'btn--ghost'}" data-s="tool" data-t="caminos" aria-pressed="${st.tool === 'caminos'}">🛣️ Caminos</button>
            <button type="button" class="btn btn--ghost btn--sm" data-s="autoroads">🧭 Trazar caminos</button>
          </div>
          <p class="small muted">${st.tool === 'caminos' ? 'Toca una casilla para poner o quitar camino.' : sel ? `${defOf(sel).icon} ${defOf(sel).label}: toca una casilla libre o usa las flechas.` : 'Toca un edificio para elegirlo (las ruinas no se mueven).'}</p>
          ${st.tool === 'mover' && sel ? arrows('move') : ''}
          ${bad.length ? html`<p class="small site-bad">⚠️ ${bad.length} construcción${bad.length === 1 ? '' : 'es'} choca${bad.length === 1 ? '' : 'n'} o se sale${bad.length === 1 ? '' : 'n'}.</p>` : ''}
          ${st.msg ? html`<p class="small">${st.msg}</p>` : ''}
          <div class="row">
            <button type="button" class="btn btn--primary btn--sm" data-s="save" ${bad.length || st.busy ? raw('disabled') : ''}>Guardar distribución</button>
            <button type="button" class="btn btn--ghost btn--sm" data-s="discard">Descartar</button>
          </div></section>`;
    }

    function listPanel() {
        const lay = layout();
        const access = accesos(lay);
        const list = lay.buildings ?? [];
        return html`<section class="stack site-panel">
          <h3 class="site-h3">Construcciones (${list.length})</h3>
          ${list.length ? html`<ul class="site-list" role="list">${list.map((b) => {
            const def = defOf(b);
            const e = estadoDe(b, st.day);
            const esp = b.state === 'ruina' ? ESPECIALES[b.especial] : null;
            return html`<li><button type="button" class="site-list__btn ${b.uid === st.sel ? 'is-sel' : ''}" data-s="select" data-uid="${b.uid}">
              <span>${esp ? `${esp.icon} ${esp.label}` : `${def.icon} ${def.label}`}</span>
              <small class="muted">${e.icon} ${e.label}${b.state !== 'ruina' && !access.get(b.uid) ? ' · ⚠️ sin camino' : ''}${containerOf(b) ? ` · 🎒 ${shortName(containerOf(b).name, 32)}` : ''}</small></button></li>`;
          })}</ul>` : html`<p class="small muted">Todavía no hay nada construido.</p>`}
        </section>`;
    }

    function paint() {
        if (!root) return;
        const lay = layout();
        const sel = st.sel ? byUid(st.sel) : null;
        const total = lay.cols * lay.rows * CELDA * CELDA;
        const usedCells = (lay.buildings ?? []).reduce((s, b) => s + celdasDe(b).length, 0);
        let side;
        if (st.mode === 'colocar' && st.ghost) side = placePanel();
        else if (st.mode === 'editar') side = editPanel();
        else if (st.catalog) side = catalogPanel();
        else if (sel) side = selPanel(sel);
        else side = listPanel();
        setHtml(root, html`<div class="site">
          <div class="site__head row row--between">
            <p class="small">${[st.site.plot?.floor ? `Piso ${st.site.plot.floor}` : null, `${total} m²`, `${usedCells * CELDA * CELDA} m² construidos`, `Día ${st.day}`].filter(Boolean).join(' · ')}</p>
            <div class="row">
              ${st.mode === 'ver' && obra() ? html`<button type="button" class="btn btn--primary btn--sm" data-s="catalog">🏗️ Construir</button>` : ''}
              ${st.mode === 'ver' && editor() ? html`<button type="button" class="btn btn--ghost btn--sm" data-s="edit">✋ Editar distribución</button>` : ''}
            </div>
          </div>
          ${!editor() && st.mode === 'ver' ? html`<p class="small muted">${alliance()?.government === 'mesa' ? 'Mover edificios y caminos lo hace el editor que elige la Mesa redonda (Propuestas → «Elegir editor del mapa»).' : 'Mover edificios y caminos lo hace el Líder.'}</p>` : ''}
          <div class="site__grid">
            <div class="site__map" data-tool="${st.mode === 'editar' ? st.tool : st.mode}">${svg()}</div>
            <div class="site__side">${side}</div>
          </div>
          <p class="small muted site-legend">🚪 entrada · 🛣️ camino · 🪨 rocas · ● puerta · rayado: en obra · ⚠️ sin camino a la entrada</p>
        </div>`);
    }

    // ─────────────────────────── acciones ───────────────────────────

    function cellFromEvent(e) {
        const svgEl = root.querySelector('[data-site-svg]');
        if (!svgEl) return null;
        const r = svgEl.getBoundingClientRect();
        const lay = layout();
        const x = Math.floor(((e.clientX - r.left) / r.width) * lay.cols);
        const y = Math.floor(((e.clientY - r.top) / r.height) * lay.rows);
        return x >= 0 && y >= 0 && x < lay.cols && y < lay.rows ? [x, y] : null;
    }

    function toggleRoad(x, y) {
        const roads = st.draft.roads ?? [];
        const i = roads.findIndex(([rx, ry]) => rx === x && ry === y);
        if (i >= 0) roads.splice(i, 1);
        else {
            const occ = encaja(st.draft, { x, y, rot: 0, w: 1, h: 1 });
            if (!occ.ok) { st.msg = 'Ahí no va un camino.'; return; }
            roads.push([x, y]);
        }
        st.draft.roads = roads;
        st.msg = null;
    }

    function moveBy(target, dx, dy) {
        target.x += dx;
        target.y += dy;
        const lay = layout();
        const { w, h } = dims(target);
        target.x = Math.max(0, Math.min(lay.cols - w, target.x));
        target.y = Math.max(0, Math.min(lay.rows - h, target.y));
    }

    function rotate(target) {
        target.rot = (target.rot + 90) % 360;
        moveBy(target, 0, 0);
    }

    function onMapClick(e) {
        const cell = cellFromEvent(e);
        const g = e.target.closest('[data-uid]');
        if (st.mode === 'colocar' && st.ghost && cell) {
            st.ghost.x = cell[0];
            st.ghost.y = cell[1];
            moveBy(st.ghost, 0, 0);
            return paint();
        }
        if (st.mode === 'editar') {
            if (st.tool === 'caminos' && cell) { toggleRoad(...cell); return paint(); }
            if (g && byUid(g.dataset.uid)?.state !== 'ruina') { st.sel = g.dataset.uid; return paint(); }
            const b = st.sel ? byUid(st.sel) : null;
            if (b && cell) { b.x = cell[0]; b.y = cell[1]; moveBy(b, 0, 0); }
            return paint();
        }
        if (g) { st.sel = g.dataset.uid; st.catalog = false; return paint(); }
        return undefined;
    }

    async function doBuild() {
        const g = st.ghost;
        const res = await act(() => alianzas.construir(campaignId, {
            pcId: esDm ? null : actingPc(), allianceId: st.site.allianceId, plotId: st.site.plotId, buildingId: g.id, x: g.x, y: g.y, rot: g.rot, useMaterials: st.useMat,
        }), `Obra en marcha: ${EDIFICIOS[g.id].label}.`);
        if (res) { st.mode = 'ver'; st.ghost = null; st.sel = res.uid ?? null; paint(); }
    }

    async function doRepair(uid) {
        const b = byUid(uid);
        const q = quote(defOf(b), b.especial);
        if (obra() === 'directo' && !(await confirmDialog({ title: 'Reparar', message: `Se pagan ${money(q.total)} del Tesoro y la obra dura ${q.dias} días.`, confirmLabel: 'Reparar' }))) return;
        await act(() => alianzas.construir(campaignId, {
            pcId: esDm ? null : actingPc(), allianceId: st.site.allianceId, plotId: st.site.plotId, repairUid: uid, useMaterials: st.useMat,
        }), 'Reparación en marcha.');
    }

    async function doDemolish(uid) {
        const b = byUid(uid);
        const what = b.state === 'obra' ? 'Se cancela la obra; lo pagado no se devuelve.' : b.containerId ? 'Su inventario tiene que estar vacío y desaparece con el edificio.' : 'No se devuelve nada.';
        if (derribo() === 'directo' && !(await confirmDialog({ title: `Derribar ${defOf(b).label}`, message: what, confirmLabel: 'Derribar', danger: true }))) return;
        const res = await act(() => alianzas.derribar(campaignId, { pcId: esDm ? null : actingPc(), allianceId: st.site.allianceId, plotId: st.site.plotId, uid }), 'Hecho.');
        if (res && !res.pending) { st.sel = null; paint(); }
    }

    async function doSave() {
        const orig = new Map((st.site.layout.buildings ?? []).map((b) => [b.uid, b]));
        const moves = (st.draft.buildings ?? [])
            .filter((b) => { const o = orig.get(b.uid); return o && (o.x !== b.x || o.y !== b.y || o.rot !== b.rot); })
            .map((b) => ({ uid: b.uid, x: b.x, y: b.y, rot: b.rot }));
        const roads = limpiarCaminos(st.draft);
        const res = await act(() => alianzas.guardarMapa(campaignId, {
            pcId: esDm ? null : actingPc(), allianceId: st.site.allianceId, plotId: st.site.plotId, revision: st.site.revision, moves, roads,
        }), 'Distribución guardada.');
        if (res) { st.mode = 'ver'; st.draft = null; st.msg = null; paint(); }
    }

    async function onClick(e) {
        if (e.target.closest('[data-site-svg]')) return onMapClick(e);
        const btn = e.target.closest('[data-s]');
        if (!btn) return undefined;
        const { s } = btn.dataset;
        const dx = Number(btn.dataset.dx);
        const dy = Number(btn.dataset.dy);
        switch (s) {
            case 'catalog': st.catalog = true; st.sel = null; return paint();
            case 'catalog-close': st.catalog = false; return paint();
            case 'pick': {
                const def = EDIFICIOS[btn.dataset.id];
                const spot = primerHueco(layout(), def);
                if (!spot) return toast('No hay sitio libre para esa huella.', { type: 'error' });
                st.ghost = { id: def.id, w: def.ancho, h: def.largo, ...spot };
                st.mode = 'colocar';
                st.catalog = false;
                return paint();
            }
            case 'ghost': moveBy(st.ghost, dx, dy); return paint();
            case 'ghost-rot': rotate(st.ghost); return paint();
            case 'cancel': st.mode = 'ver'; st.ghost = null; return paint();
            case 'build': return doBuild();
            case 'select': st.sel = btn.dataset.uid; st.catalog = false; return paint();
            case 'unsel': st.sel = null; return paint();
            case 'repair': return doRepair(btn.dataset.uid);
            case 'demolish': return doDemolish(btn.dataset.uid);
            case 'edit':
                st.mode = 'editar';
                st.draft = clone(st.site.layout);
                st.tool = 'mover';
                st.sel = btn.dataset.uid ?? null;
                st.catalog = false;
                return paint();
            case 'tool': st.tool = btn.dataset.t; st.msg = null; return paint();
            case 'move': { const b = byUid(st.sel); if (b) moveBy(b, dx, dy); return paint(); }
            case 'move-rot': { const b = byUid(st.sel); if (b) rotate(b); return paint(); }
            case 'autoroads': {
                const r = trazarCaminos(st.draft);
                st.draft.roads = r.roads;
                st.msg = r.sinRuta.length ? `No hay forma de llegar a ${r.sinRuta.length} construcción${r.sinRuta.length === 1 ? '' : 'es'}: mueve algo o despeja el paso.` : 'Caminos trazados hasta todas las puertas.';
                return paint();
            }
            case 'save': return doSave();
            case 'discard': st.mode = 'ver'; st.draft = null; st.sel = null; st.msg = null; return paint();
            default: return undefined;
        }
    }

    function onChange(e) {
        if (e.target.matches('[data-s-usemat]')) { st.useMat = e.target.checked; paint(); }
    }

    return openDialog({
        title: `🗺️ ${shortName(plotName(), 40)}`,
        size: 'xl',
        guard: { isDirty: () => st.mode === 'editar' || st.mode === 'colocar' },
        render(el) {
            root = el;
            el.addEventListener('click', (e) => { onClick(e); });
            el.addEventListener('change', onChange);
            paint();
        },
    }).finally(() => { root = null; });
}
