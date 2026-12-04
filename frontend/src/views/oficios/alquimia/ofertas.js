// Injertos para otros PJ (AgSt 1.89): en el lobby de Oficios, cualquier PJ ve
// las ofertas de injerto de los alquimistas (y las acepta: su consentimiento)
// y recibe en su ficha los que ya están hechos para él.
import { html } from '../../../ui/dom.js';
import { toast } from '../../../ui/feedback.js';
import { ESTADOS_INJERTO } from '../../../domain/shop/alquimia-dm.js';
import { injertoDe, rasgoInjerto } from '../../../domain/oficios/alquimia/modificar.js';

const injertos = (app) => app.state.ctx?.alquimiaMundo?.injertos ?? [];

/** Sección del lobby (vacía si no hay nada para este PJ). */
export function seccionInjertos(app) {
  const { pjId, ctx } = app.state;
  const ofertas = injertos(app).filter((x) => x.estado === 'oferta' && x.charId !== pjId);
  const mios = injertos(app).filter((x) => x.targetCharId === pjId && ['propuesta', 'aprobada', 'hecha'].includes(x.estado));
  if (!ofertas.length && !mios.length) return '';
  return html`<section class="ofi-grupo" aria-labelledby="grp-injertos">
    <h2 class="ofi-grupo__title" id="grp-injertos"><span aria-hidden="true">🩹</span> Injertos de Biomancia <small class="muted">ofertas de los alquimistas para tu personaje</small></h2>
    <ul class="alq-inventadas">
      ${mios.map((x) => html`<li>
        <p><b>${x.nombre}</b> <span class="badge">${ESTADOS_INJERTO[x.estado]?.icono} ${ESTADOS_INJERTO[x.estado]?.nombre}</span> <small class="muted">· de ${x.charName || 'un alquimista'}</small></p>
        <p><small>${x.texto} <span class="muted">Efecto secundario: ${x.secundario?.n ?? '—'} (${x.secundario?.t ?? ''})</span></small></p>
        ${x.estado === 'hecha' ? html`<button type="button" class="btn btn--gold btn--sm" data-inj-recibir="${x.id}" ${ctx?.puede ? '' : 'disabled'}>🧬 Recibir el injerto</button>` : ''}
      </li>`)}
      ${ofertas.map((x) => html`<li>
        <p><b>${x.nombre}</b> <small class="muted">· ofrece ${x.charName || 'un alquimista'}${x.objetivo?.nombre ? ` · para ${x.objetivo.nombre}` : ''}</small></p>
        <p><small>${x.texto} <span class="muted">Siempre trae un efecto secundario: ${x.secundario?.n ?? 'lo decide el DM'}${x.secundario?.t ? ` (${x.secundario.t})` : ''}. El DM puede cambiarlo.</span></small></p>
        <button type="button" class="btn btn--sm" data-inj-aceptar="${x.id}" ${ctx?.puede ? '' : 'disabled'}>✋ Acepto (pasa al DM)</button>
      </li>`)}
    </ul>
  </section>`;
}

/** Clic en «Acepto» o «Recibir». → true si lo atendió. */
export async function accionInjertos(app, boton) {
  const { pjId } = app.state;
  const aceptar = boton.dataset.injAceptar;
  const recibir = boton.dataset.injRecibir;
  if (!aceptar && !recibir) return false;
  boton.disabled = true;
  try {
    const res = await app.service.alquimiaBiomancia(pjId, aceptar ? 'injerto-aceptar' : 'injerto-recibir', { id: aceptar ?? recibir });
    if (res.error) { toast(res.error, { type: 'warning' }); return true; }
    app.state.ctx.alquimiaMundo = res.alquimiaMundo;
    if (recibir) {
      const x = res.alquimiaMundo.injertos.find((y) => y.id === recibir);
      const c = structuredClone(app.state.character);
      c.traits = [...(c.traits ?? []), rasgoInjerto({ nombre: x.nombre, texto: x.texto, efectos: injertoDe(x.injerto)?.efectos ?? [], secundario: x.secundario, autor: x.charName })];
      await app.commit(c, [{ kind: 'oficio', text: `🧬 Recibe un injerto de Biomancia: ${x.nombre} (de ${x.charName || 'un alquimista'}).`, visibility: 'publico' }]);
    } else app.render();
    toast(res.message, { type: 'success' });
  } finally {
    boton.disabled = false;
  }
  return true;
}
