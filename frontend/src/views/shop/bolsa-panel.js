/**
 * Bolsa de negocios (AgSt 1.65): la ganancia total de todos tus negocios,
 * sus cuentas del periodo, los diagramas de ganancias y el retiro.
 *
 *   bolsaSection(root, service, { toast, onChange })  bloque para el panel o la página de Terrenos
 *   profitChart(total)                                  barras Bruta / Operativa / Neta
 *   marginChart(rows, total)                            rentabilidad (margen neto) por negocio
 */

import { h, svg, replace } from './dom.js';
import { formatCp, coinValues, displayCurrency } from '../../domain/money.js';

const PO = () => coinValues(displayCurrency()).gp;
/** Importe con signo (formatCp no muestra negativos). */
export const money = (v) => (v < 0 ? `−${formatCp(-v)}` : formatCp(v));
const pct = (m) => (m === null || m === undefined ? '—' : `${Math.round(m * 100)} %`);

/** Etiqueta de rentabilidad según el margen neto. PROPUESTA. */
export function profitabilityLabel(margin) {
    if (margin === null || margin === undefined) return { icon: '⏳', label: 'Sin ventas todavía', tone: 'muted' };
    if (margin >= 0.25) return { icon: '🏆', label: 'Muy rentable', tone: 'good' };
    if (margin >= 0.1) return { icon: '📈', label: 'Rentable', tone: 'good' };
    if (margin >= 0) return { icon: '➖', label: 'Apenas rentable', tone: 'warn' };
    return { icon: '📉', label: 'Pierde dinero', tone: 'bad' };
}

/** Barras de las tres ganancias, con el cero marcado (las pérdidas bajan). */
export function profitChart(t) {
    const W = 360;
    const H = 190;
    const top = 26;
    const bottom = 44;
    const bars = [
        { key: 'bruta', label: 'Bruta', hint: 'Ventas − costo de lo vendido', v: t.bruta },
        { key: 'operativa', label: 'Operativa', hint: 'Bruta − salarios, renta y mantenimiento', v: t.operativa },
        { key: 'neta', label: 'Neta', hint: 'Operativa − tasa del Gremio', v: t.neta },
    ];
    const max = Math.max(1, ...bars.map((b) => Math.max(0, b.v)));
    const min = Math.min(0, ...bars.map((b) => b.v));
    const span = max - min || 1;
    const plotH = H - top - bottom;
    const y = (v) => top + ((max - v) / span) * plotH;
    const zero = y(0);
    const bw = 64;
    const gap = (W - bars.length * bw) / (bars.length + 1);
    const empty = bars.every((b) => !b.v);
    const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'bolsa-chart', role: 'img', 'aria-label': `Ganancias del periodo: ${bars.map((b) => `${b.label} ${money(b.v)}`).join(', ')}` });
    g.append(svg('line', { x1: 8, x2: W - 8, y1: zero, y2: zero, class: 'bolsa-axis' }));
    if (empty) g.append(svg('text', { x: W / 2, y: top + plotH / 2, class: 'bolsa-label', 'text-anchor': 'middle' }, document.createTextNode('Todavía no hay movimientos en este periodo')));
    bars.forEach((b, i) => {
        const x = gap + i * (bw + gap);
        const y0 = Math.min(zero, y(b.v));
        const hgt = Math.max(2, Math.abs(y(b.v) - zero));
        const cls = b.v >= 0 ? 'bolsa-bar pos' : 'bolsa-bar neg';
        const bar = svg('rect', { x, y: y0, width: bw, height: hgt, rx: 4, class: cls });
        bar.append(svg('title', {}, document.createTextNode(`${b.label}: ${money(b.v)} — ${b.hint}`)));
        g.append(bar);
        const ty = b.v >= 0 ? y0 - 6 : y0 + hgt + 14;
        g.append(svg('text', { x: x + bw / 2, y: ty, class: 'bolsa-value', 'text-anchor': 'middle' }, document.createTextNode(`${b.v < 0 ? '▼ ' : ''}${money(b.v)}`)));
        g.append(svg('text', { x: x + bw / 2, y: H - 8, class: 'bolsa-label', 'text-anchor': 'middle' }, document.createTextNode(b.label)));
    });
    return g;
}

/** Rentabilidad: margen neto (neta ÷ ventas) de cada negocio, de −100 % a +100 %. */
export function marginChart(rows) {
    const list = rows.length ? rows : [];
    const W = 360;
    const row = 30;
    const left = 150;
    const right = 54;
    const H = Math.max(1, list.length) * row + 14;
    const mid = left + (W - left - right) / 2;
    const half = (W - left - right) / 2;
    const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'bolsa-chart', role: 'img', 'aria-label': `Rentabilidad: ${list.map((r) => `${r.name} ${pct(r.margen)}`).join(', ') || 'sin negocios'}` });
    g.append(svg('line', { x1: mid, x2: mid, y1: 4, y2: H - 6, class: 'bolsa-axis' }));
    list.forEach((r, i) => {
        const cy = 8 + i * row + row / 2;
        const m = r.margen === null ? 0 : Math.max(-1, Math.min(1, r.margen));
        const w = Math.max(r.margen === null ? 0 : 2, Math.abs(m) * half);
        const name = r.name.length > 20 ? `${r.name.slice(0, 19)}…` : r.name;
        g.append(svg('text', { x: left - 8, y: cy + 4, class: 'bolsa-label', 'text-anchor': 'end' }, document.createTextNode(name)));
        if (w > 0) {
            const bar = svg('rect', { x: m >= 0 ? mid : mid - w, y: cy - 8, width: w, height: 16, rx: 4, class: m >= 0 ? 'bolsa-bar pos' : 'bolsa-bar neg' });
            bar.append(svg('title', {}, document.createTextNode(`${r.name}: margen ${pct(r.margen)} · neta ${money(r.neta)} de ${formatCp(r.ventas)} vendidos`)));
            g.append(bar);
        }
        g.append(svg('text', { x: W - 4, y: cy + 4, class: 'bolsa-value', 'text-anchor': 'end' }, document.createTextNode(pct(r.margen))));
    });
    if (!list.length) g.append(svg('text', { x: W / 2, y: H / 2 + 4, class: 'bolsa-label', 'text-anchor': 'middle' }, document.createTextNode('Todavía no tienes negocios abiertos')));
    return g;
}

/** Tabla de cuentas del periodo (también es la vista accesible de los diagramas). */
function accountsTable(inf) {
    const cols = [['ventas', 'Ventas'], ['costo', 'Costo'], ['bruta', 'Bruta'], ['gastos', 'Gastos'], ['operativa', 'Operativa'], ['tasa', 'Tasa'], ['neta', 'Neta']];
    const rows = [...inf.negocios];
    const general = inf.general;
    if (general.gastos) rows.push({ name: 'Gastos generales (sin negocio)', ...general, tasa: 0, neta: general.operativa, margen: null });
    const cell = (v, k) => h('td', { class: ['num', (k === 'bruta' || k === 'operativa' || k === 'neta') && v < 0 ? 'neg' : ''] }, money(v));
    return h('div', { class: 'bolsa-table-wrap' }, h('table', { class: 'estate-stock bolsa-table' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Negocio'), cols.map(([, l]) => h('th', { class: 'num' }, l)), h('th', { class: 'num' }, 'Margen'))),
        h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, h('td', {}, r.name), cols.map(([k]) => cell(r[k] ?? 0, k)), h('td', { class: 'num' }, pct(r.margen))))
            : h('tr', {}, h('td', { colspan: String(cols.length + 2), class: 'muted small' }, 'Sin movimientos en este periodo.'))),
        rows.length > 1 ? h('tfoot', {}, h('tr', {}, h('th', {}, 'Total'), cols.map(([k]) => cell(inf.total[k] ?? 0, k)), h('th', { class: 'num' }, pct(inf.total.margen)))) : null));
}

/** Diagramas + etiqueta de rentabilidad de un informe. */
export function chartsBlock(inf) {
    const tag = profitabilityLabel(inf.total.margen);
    return h('div', { class: 'bolsa-charts' },
        h('figure', {}, h('figcaption', {}, 'Ganancias del periodo'), profitChart(inf.total)),
        h('figure', {},
            h('figcaption', {}, 'Rentabilidad (margen neto)', ' ', h('span', { class: `chip bolsa-tag ${tag.tone}` }, `${tag.icon} ${tag.label} · ${pct(inf.total.margen)}`)),
            marginChart(inf.negocios)));
}

function dialogFor(root, title) {
    const body = h('div', { class: 'estate' });
    const dialog = h('dialog', { class: 'shop-dialog world-dialog estate-dialog', 'aria-label': title },
        h('header', {}, h('h2', {}, title), h('button', { class: 'btn btn-icon', 'aria-label': 'Cerrar', onclick: () => dialog.close() }, '✕')),
        h('div', { class: 'world-dialog-body' }, body));
    dialog.addEventListener('close', () => dialog.remove());
    (root.querySelector('.shop-root') ?? root).append(dialog);
    dialog.showModal();
    return { dialog, body };
}

/** Diálogo de retiro: avisa de todo lo que se paga antes y muestra las ganancias. */
export function openWithdraw(root, service, { toast, onChange }) {
    const { dialog, body } = dialogFor(root, '💰 Sacar dinero de la bolsa');
    let reponer = true;
    const render = () => {
        const pv = service.withdrawPreview(reponer);
        const inf = pv.informe;
        const amount = h('input', { type: 'number', class: 'qty-input', min: '0', step: '0.01', placeholder: 'Todo', 'aria-label': 'Cantidad a sacar (po)' });
        const repo = h('input', { type: 'checkbox', checked: reponer, onchange: (e) => { reponer = e.target.checked; render(); } });
        const pagos = pv.pagos;
        replace(body,
            h('p', { class: 'callout small' }, '⚠️ Si sacas dinero, antes se paga todo lo pendiente de tus negocios: lo que les debes a tus empleados, la renta de los locales, el mantenimiento atrasado y la tasa del Gremio. También puedes reponer lo que se vendió del catálogo (tus creaciones —plantas, minerales, troncos, obras de la Forja…— no cuestan nada). Después empieza un periodo de cuentas nuevo.'),
            h('div', { class: 'estate-cash' }, h('span', {}, '👛 En la bolsa: ', h('b', {}, formatCp(pv.cash))), h('small', { class: 'muted' }, `Cuentas desde el día ${inf.desde}`)),
            h('table', { class: 'estate-stock' },
                h('thead', {}, h('tr', {}, h('th', {}, 'Antes de sacar se paga'), h('th', { class: 'num' }, ''))),
                h('tbody', {}, pagos.length ? pagos.map((p) => h('tr', {}, h('td', {}, p.label, p.opcional && !reponer ? h('small', { class: 'muted' }, ` (no repones: ${formatCp(p.total)}; esos productos quedan agotados)`) : null), h('td', { class: 'num' }, formatCp(p.cp))))
                    : h('tr', {}, h('td', { colspan: '2', class: 'muted small' }, 'Nada: estás al día.'))),
                h('tfoot', {}, h('tr', {}, h('th', {}, 'Queda para sacar'), h('th', { class: 'num' }, formatCp(pv.disponible))))),
            pv.restock.cp ? h('label', { class: 'small' }, repo, ` Reponer lo vendido del catálogo (${pv.restock.lineas.map((l) => `${l.n} × ${l.name}`).join(', ')})`) : null,
            pv.falta ? h('p', { class: 'callout small' }, `La bolsa no alcanza: faltan ${formatCp(pv.falta)}.${reponer && pv.restock.cp ? ' Prueba sin reponer.' : ' Espera a vender más o paga las deudas de tu bolsillo.'}`) : null,
            chartsBlock(inf),
            h('div', { class: 'talk-controls' }, amount, ' po ',
                h('button', { class: 'btn btn-sm btn-primary', disabled: pv.falta > 0 || (!pv.disponible && !pv.totalPagos), onclick: async () => {
                    const cp = amount.value === '' ? null : Math.round(Number(amount.value) * PO());
                    const res = await service.estate('withdrawCash', { amount: cp, reponer });
                    if (res.error) return toast(res.error, 'error');
                    toast(res.result?.text ?? 'Hecho.', 'success');
                    dialog.close();
                    onChange?.();
                } }, pv.disponible ? `Pagar y sacar (hasta ${formatCp(pv.disponible)})` : 'Pagar lo pendiente')));
    };
    render();
}

/** Bloque de la bolsa: dinero, cuentas, diagramas e historial. */
export function bolsaSection(root, service, { toast, onChange }) {
    const b = service.bolsa();
    const inf = b.informe;
    const hasBiz = inf.negocios.length > 0 || b.cash > 0 || b.historial.length > 0;
    if (!hasBiz) return null;
    return h('fieldset', { class: 'bolsa' }, h('legend', {}, '👛 Bolsa de negocios'),
        h('div', { class: 'estate-cash' },
            h('span', {}, 'Ganancia total en la bolsa: ', h('b', {}, formatCp(b.cash)), b.deuda?.mantenimiento ? h('small', { class: 'muted' }, ` · ⚠️ mantenimiento sin pagar ${formatCp(b.deuda.mantenimiento)}`) : null),
            h('button', { class: 'btn btn-sm btn-primary', onclick: () => openWithdraw(root, service, { toast, onChange }) }, '💰 Sacar dinero…')),
        h('p', { class: 'small muted' }, `Todas las ventas de tus negocios entran aquí; de aquí salen cada día salarios, renta y mantenimiento. Tasa del Gremio: ${inf.pct} % de la ganancia operativa${inf.mitad ? ' (a mitad por tu sede)' : ''}. Cuentas desde el día ${inf.desde}.`),
        chartsBlock(inf),
        accountsTable(inf),
        b.historial.length ? h('details', {}, h('summary', { class: 'small' }, 'Liquidaciones anteriores'),
            h('ul', { class: 'small' }, b.historial.slice(0, 8).map((x) => h('li', {}, `Día ${x.desde}–${x.day}: ventas ${formatCp(x.ventas)} · bruta ${money(x.bruta)} · operativa ${money(x.operativa)} · neta ${money(x.neta)} · sacaste ${formatCp(x.retirado)}`)))) : null);
}
