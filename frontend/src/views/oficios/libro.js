// 📖 Libro de materiales (AgSt 1.78): de dónde sale cada material de los
// oficios de recolección, para qué sirve en los demás y por qué algunos no
// entran en la Forja. Se abre desde la Forja y la Alfarería.
import { html, setHtml } from '../../ui/dom.js';
import { openDialog } from '../../ui/feedback.js';
import { FUENTES_LIBRO, buscarEnLibro } from '../../domain/oficios/libro-materiales.js';
import { ETIQUETAS, ETIQUETA_IDS } from '../../domain/oficios/etiquetas.js';

const po = (n) => (n >= 1 ? `${+n.toFixed(2)} po` : `${Math.round(n * 100)} pc`);

function lista(estado) {
  const items = buscarEnLibro(estado.q, { oficio: estado.oficio, soloFuera: estado.fuera, etiqueta: estado.etiqueta });
  if (!items.length) return html`<p class="muted">No hay materiales con ese filtro.</p>`;
  return html`<ul class="ofi-libro">${items.map((m) => {
    const f = FUENTES_LIBRO.find((x) => x.id === m.oficio);
    return html`<li class="ofi-libro__item">
      <p><b>${m.nombre}</b> <small class="muted">· ${f.icono} ${f.nombre} · ${po(m.precio)}</small> ${m.enForja ? html`<span class="badge badge--accent">⚒️ ${m.tipoForja}</span>` : html`<span class="badge">sin Forja</span>`}</p>
      ${m.etiquetas.length ? html`<p class="ofi-libro__tags">${m.etiquetas.map((e) => html`<button type="button" class="ofi-tag ${estado.etiqueta === e ? 'is-on' : ''}" data-et="${e}" title="Ver todos los materiales con esta etiqueta">${ETIQUETAS[e].icono} ${ETIQUETAS[e].nombre}</button>`)}</p>` : ''}
      <p><small><b>Dónde:</b> ${m.donde.length ? m.donde.join(' · ') : 'Sólo como hallazgo o por encargo del DM.'}</small></p>
      ${m.usos.length ? html`<ul class="ofi-libro__usos">${m.usos.map((u) => html`<li><small>${u.icono} ${u.texto}</small></li>`)}</ul>` : ''}
      ${m.motivo ? html`<p><small class="muted">🚫 <b>Por qué no va a la Forja:</b> ${m.motivo}</small></p>` : ''}
    </li>`;
  })}</ul>`;
}

/** Abre el libro. `oficio` filtra de entrada por un oficio de origen (opcional). */
export function abrirLibroMateriales({ oficio = null } = {}) {
  const estado = { q: '', oficio, fuera: false, etiqueta: null };
  return openDialog({
    title: '📖 Libro de materiales',
    size: 'lg',
    render(body) {
      const pintar = () => setHtml(body.querySelector('[data-lista]'), lista(estado));
      setHtml(body, html`<p class="muted">De dónde sale cada material de Minería, Leñador, Cantera, Caza y Recolector, sus etiquetas, en qué otros oficios se usa y, si no entra en la Forja, por qué. Toca una etiqueta para ver todos los materiales que la tienen.</p>
        <div class="ofi-libro__filtros">
          <input class="input" type="search" placeholder="Buscar: roble, combustible, alfarería…" aria-label="Buscar material" data-q>
          <div class="ofi-seg" role="group" aria-label="Oficio de origen">
            <button type="button" data-o="" aria-pressed="${!oficio}">Todos</button>
            ${FUENTES_LIBRO.map((f) => html`<button type="button" data-o="${f.id}" aria-pressed="${oficio === f.id}">${f.icono} ${f.nombre}</button>`)}
          </div>
          <label class="field"><span class="field__label">Etiqueta</span><select class="select select--sm" data-etiqueta>
            <option value="">Todas</option>${ETIQUETA_IDS.map((e) => html`<option value="${e}">${ETIQUETAS[e].icono} ${ETIQUETAS[e].nombre}</option>`)}
          </select></label>
          <label class="check"><input type="checkbox" data-fuera> Sólo los que no van a la Forja</label>
        </div>
        <div data-lista></div>`);
      pintar();
      body.addEventListener('input', (e) => {
        if (e.target.matches('[data-q]')) { estado.q = e.target.value; pintar(); }
      });
      body.addEventListener('change', (e) => {
        if (e.target.matches('[data-fuera]')) { estado.fuera = e.target.checked; pintar(); }
        if (e.target.matches('[data-etiqueta]')) { estado.etiqueta = e.target.value || null; pintar(); }
      });
      body.addEventListener('click', (e) => {
        const et = e.target.closest('[data-et]')?.dataset.et;
        if (et) {
          estado.etiqueta = estado.etiqueta === et ? null : et;
          body.querySelector('[data-etiqueta]').value = estado.etiqueta ?? '';
          pintar();
          return;
        }
        const b = e.target.closest('[data-o]');
        if (!b) return;
        estado.oficio = b.dataset.o || null;
        body.querySelectorAll('[data-o]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        pintar();
      });
    },
  });
}
