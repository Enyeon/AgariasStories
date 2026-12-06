// Forja · ♻️ Deshuesadero (AgSt 2.03): desguazar objetos para recuperar materiales.
import { html } from '../../../ui/dom.js';
import { iconoDe } from '../../../domain/inventory.js';
import { desguazables, DESHUESADERO } from '../../../domain/oficios/forja/desguace.js';

const pct = (f) => `${Math.round(f * 100)} %`;

export function vistaDeshuesadero(app, pj) {
  const lista = desguazables(app.state.character);
  const R = DESHUESADERO.rendimiento;
  const b = pj.bono({ atributo: 'fuerza', proceso: 'forjado' });
  return html`<div class="forja-bib">
    <section class="card forja-q">
      <h3>♻️ Deshuesadero</h3>
      <p class="muted"><small>Desarma armas, armaduras, herramientas y moldes que ya no usas: el metal, la madera o el cuero vuelven a tus bolsas para la Forja.
        ${DESHUESADERO.horas} h por objeto · d20 + ${b.total} (${b.texto}) contra la CD de cada uno.</small></p>
      <p class="muted"><small>Recuperas: fallo ${pct(R.fallo)} (pobre) · éxito ${pct(R.exito)} · por 5 o más ${pct(R.bueno)} · por 10 o un 20 ${pct(R.excelente)}. Un 1 o fallar por 5 lo rompe sin sacar nada. Lo equipado o sintonizado no se toca; lo mágico pierde su magia.</small></p>
    </section>
    ${lista.length ? html`<ul class="forja-cat">${lista.map((x) => html`<li>
        <span><b>${iconoDe(x.item)} ${x.item.name}</b>${Number(x.item.quantity) > 1 ? html` <span class="badge">×${x.item.quantity}</span>` : ''}
          <br><small class="muted">CD ${x.cd} · de ${x.analisis.origen === 'forjado' ? 'tu diseño' : x.analisis.origen === 'molde' ? 'su molde' : x.analisis.forma.nombre.toLowerCase()}:
          ${x.analisis.partes.map((p) => `${p.n} ${p.material.nombre.toLowerCase()}`).join(', ')} (como mucho)</small></span>
        <button type="button" class="btn btn--ghost btn--sm" data-desguazar="${x.index}" ${app.state.ctx.puede ? '' : 'disabled'}>♻️ Desguazar</button></li>`)}</ul>`
      : html`<div class="empty-state"><p>No llevas nada que se pueda desguazar (o lo tienes equipado). Sirven armas, armaduras, escudos, munición y moldes.</p></div>`}
  </div>`;
}
