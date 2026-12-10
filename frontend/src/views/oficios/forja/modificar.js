// Forja · 🛠️ Modificar (AgSt 2.23): subir la calidad, cambiar el material,
// agregar mejoras o reparar un arma del inventario.
import { html } from '../../../ui/dom.js';
import { iconoDe } from '../../../domain/inventory.js';
import { modificables, opcionesModificar, MODIFICAR } from '../../../domain/oficios/forja/modificar.js';

export function vistaModificar(app, pj) {
  const { character, ctx } = app.state;
  const lista = modificables(character);
  const b = pj.bono({ atributo: 'fuerza', proceso: 'forjado' });
  const sel = lista.find((x) => x.index === app.ui.forjaMod) ?? null;
  const ops = sel ? opcionesModificar(character, sel.index) : [];
  const grupo = (tipo, titulo) => {
    const l = ops.filter((o) => o.tipo === tipo);
    return l.length ? html`<h4>${titulo}</h4><ul class="forja-cat">${l.map((o) => html`<li>
      <span><b>${o.nombre}</b> <small class="muted">· CD ${o.cd ?? '—'} · ${o.horas ?? 0} h${o.n ? ` · ${o.n} ${o.material?.nombre.toLowerCase()}` : ''}</small><br><small>${o.texto}</small>${o.ok ? '' : html`<br><small class="ofi-warn">${o.motivo}</small>`}</span>
      <button type="button" class="btn btn--ghost btn--sm" data-modificar="${o.id}" ${o.ok && ctx.puede ? '' : 'disabled'}>Hacerlo</button></li>`)}</ul>` : '';
  };
  return html`<div class="forja-bib">
    <section class="card forja-q">
      <h3>🛠️ Modificar armas</h3>
      <p class="muted"><small>Trabaja un arma de tu inventario (no equipada): súbele la calidad, rehazla en otro metal, agrégale mejoras (una pieza común admite ${MODIFICAR.limiteMejoras.comun}, una obra maestra ${MODIFICAR.limiteMejoras['obra-maestra']}) o repárala. d20 + ${b.total} (${b.texto}). Si falla, pierdes los materiales; si falla por 5 o sacas un 1, además se mella. Para desarmarla y recuperar el metal, usa el ♻️ Deshuesadero.</small></p>
    </section>
    ${lista.length ? html`<ul class="forja-cat">${lista.map((x) => html`<li class="${sel?.index === x.index ? 'is-sel' : ''}">
        <span><b>${iconoDe(x.item)} ${x.item.name}</b>${Number(x.item.quantity) > 1 ? html` <span class="badge">×${x.item.quantity}</span>` : ''}
          <br><small class="muted">${x.calidad.nombre} · ${x.material?.nombre ?? 'material desconocido'} · mejoras ${x.mejoras.length}/${x.limite}${x.danada ? ' · ⚠️ necesita reparación' : ''}${x.item.arma?.damage ? ` · ${x.item.arma.damage}` : ''}</small></span>
        <button type="button" class="btn btn--ghost btn--sm" data-mod-sel="${x.index}">${sel?.index === x.index ? 'Elegida' : 'Elegir'}</button></li>`)}</ul>`
      : html`<div class="empty-state"><p>No llevas armas para modificar en el inventario (o las tienes equipadas). Las de «Armas y ataques» no se tocan aquí.</p></div>`}
    ${sel ? html`<section class="card">
      <h3>${iconoDe(sel.item)} ${sel.item.name}</h3>
      ${grupo('reparar', 'Reparar')}${grupo('subir', 'Calidad')}${grupo('mejora', 'Mejoras')}
      ${ops.some((o) => o.tipo === 'material') ? html`<details><summary>🔁 Rehacerla en otro metal (${ops.filter((o) => o.tipo === 'material' && o.ok).length} posibles con lo que tienes)</summary>${grupo('material', 'Material')}</details>` : ''}
    </section>` : ''}
  </div>`;
}
