// «🛒 Lo que necesitas» (AgSt 2.09): lo que pide cada oficio, comprado sin
// buscarlo en la Tienda. Mismo precio, stock y dinero que en la Tienda, pero
// de cualquier tienda que lo venda (en Lord 100, de cualquier piso cuya tienda
// lo tenga). Si nadie lo vende, no se puede comprar. Un Personaje DM lo
// obtiene gratis.
import { html, setHtml } from '../../ui/dom.js';
import { openDialog, toast } from '../../ui/feedback.js';
import { formatCp, coinsInCp } from '../../domain/money.js';
import { suministrosDe, esPersonajeDm } from '../../domain/oficios/core/dm.js';
import { grantItem } from '../../domain/shop/inventory.js';
import { oficioMeta } from './registro.js';
import ITEMS from '../../data/shop/items.json';

const LISTA = ITEMS.items ?? ITEMS;
const tengo = (c, id) => (c.equipment.items ?? []).filter((it) => it.ref === id).reduce((s, it) => s + (Number(it.quantity) || 0), 0);

export function abrirSuministros(app, oficio) {
  const meta = oficioMeta(oficio);
  const ids = suministrosDe(oficio);
  const dm = esPersonajeDm(app.state.character);
  return openDialog({
    title: `🛒 Lo que necesitas · ${meta?.icono ?? ''} ${meta?.nombre ?? oficio}`,
    size: 'lg',
    render(body) {
      let datos = null;
      const elegida = {};
      const pintar = () => {
        const c = app.state.character;
        if (!ids.length) return setHtml(body, html`<p class="muted">Este oficio no necesita nada de la Tienda.</p>`);
        if (!datos && !dm) return setHtml(body, html`<div class="loading" role="status"><span class="spinner"></span> Preguntando en las tiendas…</div>`);
        return setHtml(body, html`
          <p class="muted"><small>${dm ? '👑 Personaje DM: lo obtienes gratis.' : html`Tienes ${formatCp(coinsInCp(c.equipment.coins))}. Se compra en la tienda que elijas, aunque no estés allí; si ninguna tienda lo vende, no se puede comprar.`}</small></p>
          <ul class="ofi-compras__lista" role="list">
            ${ids.map((id) => {
              const item = LISTA.find((x) => x.id === id);
              if (!item) return '';
              const provs = datos?.find((d) => d.id === id)?.proveedores ?? [];
              const sel = provs.find((p) => p.shopId === elegida[id]) ?? provs[0] ?? null;
              const ok = dm || (sel && !sel.cerrada && sel.disponibles > 0);
              return html`<li class="ofi-compras__item">
                <div class="ofi-compras__nombre"><b>${item.name}</b> <small class="muted">· tienes ${tengo(c, id)}</small>${item.desc ? html`<br><small class="muted">${item.desc}</small>` : ''}</div>
                ${dm ? '' : provs.length ? html`<label class="ofi-compras__donde"><span class="visually-hidden">Tienda para ${item.name}</span>
                    <select class="select select--sm" data-sum-tienda="${id}">${provs.map((p) => html`<option value="${p.shopId}" ${p.shopId === sel?.shopId ? 'selected' : ''}>${p.icono} ${p.nombre}${p.lugar ? ` · ${p.lugar}` : ''} — ${formatCp(p.unidad)}${p.cerrada ? ' (cerrada hoy)' : p.disponibles === Infinity ? '' : p.disponibles ? ` (${p.disponibles})` : ' (agotado)'}</option>`)}</select></label>`
                  : html`<span class="muted ofi-compras__donde"><small>Ninguna tienda lo vende ahora.</small></span>`}
                <span class="ofi-compras__acc">
                  <label><span class="visually-hidden">Cantidad de ${item.name}</span><input class="input input--sm input--num" type="number" min="1" max="99" value="1" data-sum-n="${id}" ${ok ? '' : 'disabled'}></label>
                  <button type="button" class="btn btn--gold btn--sm" data-sum-comprar="${id}" ${ok ? '' : 'disabled'}>${dm ? 'Obtener' : 'Comprar'}</button>
                </span>
              </li>`;
            })}
          </ul>`);
      };
      pintar();
      if (!dm) {
        app.service.suministros(app.state.pjId, ids)
          .then((r) => { datos = r; pintar(); })
          .catch((err) => { console.error(err); setHtml(body, html`<p class="ofi-warn">No se pudo abrir la Tienda ahora.</p>`); });
      }
      body.addEventListener('change', (ev) => {
        const id = ev.target.dataset?.sumTienda;
        if (id) { elegida[id] = ev.target.value; pintar(); }
      });
      body.addEventListener('click', async (ev) => {
        const id = ev.target.closest('[data-sum-comprar]')?.dataset.sumComprar;
        if (!id) return;
        const n = Math.max(1, Math.min(99, Math.trunc(Number(body.querySelector(`[data-sum-n="${id}"]`)?.value) || 1)));
        const item = LISTA.find((x) => x.id === id);
        const boton = ev.target.closest('button');
        boton.disabled = true;
        try {
          if (dm) {
            await app.commit(grantItem(app.state.character, item, n), [], { publicar: false });
            toast(`👑 Obtienes ${n}× ${item.name}.`, { type: 'success' });
          } else {
            const provs = datos?.find((d) => d.id === id)?.proveedores ?? [];
            const shopId = elegida[id] ?? provs[0]?.shopId;
            await app.guardado();
            const res = await app.service.comprarSuministro(app.state.pjId, shopId, id, n);
            if (res.error) { toast(res.error, { type: 'warning' }); return; }
            await app.recargar();
            datos = await app.service.suministros(app.state.pjId, ids);
            toast(`🛒 Compras ${n}× ${item.name}.`, { type: 'success' });
          }
          pintar();
        } catch (err) {
          console.error(err);
          toast('No se pudo comprar.', { type: 'error' });
        } finally {
          boton.disabled = false;
        }
      });
    },
  });
}
