// Ciclotecnia (AgSt 2.13): usar lo trazado (papel, pergamino, tatuaje, lugar
// fijo) y recargar los cristales energizadores. 2.22: ya no es una pestaña; se
// llega con «⭕ Usar» o «⚡ Recargar» desde el inventario de la ficha.
import { html } from '../../../ui/dom.js';
import { toast } from '../../../ui/feedback.js';
import { CICLO } from '../../../domain/oficios/ciclotecnia/hoja.js';
import { opcionesEnergia } from '../../../domain/oficios/ciclotecnia/energia.js';
import { efectoDeCirculo } from '../../../domain/oficios/ciclotecnia/descripcion.js';
import { usar, usosDe, recargar, energizadoresDe } from '../../../domain/oficios/ciclotecnia/usos.js';
import { bloquear } from '../lateral.js';

const U = CICLO.usos;

/** Los círculos trazados del PJ → [{ index, it }] */
const circulosDe = (character) => (character?.equipment?.items ?? []).map((it, index) => ({ index, it })).filter(({ it }) => it.circulo && (Number(it.quantity) || 0) > 0);

function selectorEnergia(app, clave, unidades, { sinCristal = false } = {}) {
  const { character, sheet } = app.state;
  const ops = opcionesEnergia(character, sheet, unidades, { sinCristal });
  app.ui.cuEnergia ??= {};
  const actual = ops.find((o) => o.id === app.ui.cuEnergia[clave] && o.ok)?.id ?? ops.find((o) => o.ok)?.id ?? null;
  app.ui.cuEnergia[clave] = actual;
  if (!ops.length) return html`<p class="ofi-warn">No tienes de dónde sacar energía: un Cristal energizador (Tienda), un espacio de conjuro, la Energía del Taller o Canalizar Divinidad.</p>`;
  return html`<label class="cc-campo">Energía (${unidades})
    <select class="select select--sm" data-cu-energia="${clave}">${ops.map((o) => html`<option value="${o.id}" ${o.id === actual ? 'selected' : ''} ${o.ok ? '' : 'disabled'}>${o.nombre}${o.detalle ? ` · ${o.detalle}` : ''}${o.ok ? '' : ` — ${o.motivo}`}</option>`)}</select></label>`;
}

export function circulosHtml(app) {
  const { character, ctx } = app.state;
  const lista = circulosDe(character);
  const cristales = energizadoresDe(character);
  const cans = Number(character.combat?.exhaustion) || 0;
  return html`<section class="cc-usos" aria-label="Tus círculos">
    <h3>⭕ Usar tus círculos</h3>
    <p class="muted"><small>Lo que funciona queda en su soporte. Papel: ${CICLO.soportes.find((s) => s.id === 'papel').usos} uso · pergamino: ${CICLO.soportes.find((s) => s.id === 'pergamino').usos} usos · tatuaje: por día, con tu cansancio · lugar fijo: permanente. Salvo el tatuaje, todos necesitan energía al usarlos.</small></p>
    ${lista.length ? lista.map(({ index, it }) => {
      const u = usosDe(it.circulo, ctx.dia);
      const clave = `c${index}`;
      return html`<article class="cc-uso">
        <div class="cc-uso__cab"><b>${it.icon ?? '⭕'} ${it.name}</b> <span class="badge">${u.texto}</span></div>
        <p>${efectoDeCirculo(it.circulo) || html`<span class="muted">Efecto desconocido: el DM dirá qué hace.</span>`}</p>
        <div class="cc-uso__acc">
          ${u.energizador ? selectorEnergia(app, clave, it.circulo.unidades ?? 1) : html`<p class="muted"><small>Usa tu propia energía: +1 de cansancio (tienes ${cans}/${U.cansancioMax}).</small></p>`}
          <button type="button" class="btn btn--gold btn--sm" data-cu-usar="${index}" ${u.quedan > 0 && (!u.energizador || app.ui.cuEnergia?.[clave]) ? '' : 'disabled'}>⭕ Usar</button>
        </div>
      </article>`;
    }) : html`<p class="muted">Todavía no tienes ningún círculo trazado. Prueba uno en la Mesa: si funciona, aparece aquí.</p>`}
    <h3>🔋 Energizadores</h3>
    ${cristales.length ? cristales.map((e) => html`<article class="cc-uso">
      <div class="cc-uso__cab"><b>${e.it.name}${e.it.quantity > 1 ? ` ×${e.it.quantity}` : ''}</b> <span class="badge">${e.cargas}/${e.max} cargas</span></div>
      ${e.cargas < e.max ? html`<div class="cc-uso__acc">
        ${selectorEnergia(app, `e${e.index}`, e.max - e.cargas, { sinCristal: true })}
        <button type="button" class="btn btn--ghost btn--sm" data-cu-recargar="${e.index}" ${app.ui.cuEnergia?.[`e${e.index}`] ? '' : 'disabled'}>🔋 Recargar</button>
      </div>` : html`<p class="muted"><small>Lleno.</small></p>`}
    </article>`) : html`<p class="muted"><small>No tienes cristales energizadores: se compran en la Tienda. Guardan energía para usar (o probar) tus círculos.</small></p>`}
  </section>`;
}

/** Clicks y cambios de la pestaña. → true si los atendió */
export function manejarCirculos(app, el, ev) {
  const t = ev.target;
  if (ev.type === 'change') {
    const clave = t.dataset?.cuEnergia;
    if (!clave) return false;
    app.ui.cuEnergia[clave] = t.value;
    app.render();
    return true;
  }
  const iu = t.closest('[data-cu-usar]')?.dataset.cuUsar;
  if (iu !== undefined) {
    bloquear(el, async () => {
      const { character, sheet, ctx } = app.state;
      const r = usar(character, sheet, Number(iu), { energia: app.ui.cuEnergia?.[`c${iu}`], dia: ctx.dia });
      if (r.error) return toast(r.error, { type: 'warning' });
      await app.commit(r.character, r.eventos);
      toast(r.texto, { type: 'success' });
      return undefined;
    });
    return true;
  }
  const ir = t.closest('[data-cu-recargar]')?.dataset.cuRecargar;
  if (ir !== undefined) {
    bloquear(el, async () => {
      const { character, sheet } = app.state;
      const r = recargar(character, sheet, Number(ir), { energia: app.ui.cuEnergia?.[`e${ir}`] });
      if (r.error) return toast(r.error, { type: 'warning' });
      await app.commit(r.character, [{ kind: 'oficio', text: `🔋 ${r.texto}`, visibility: 'privado' }]);
      toast(r.texto, { type: 'success' });
      return undefined;
    });
    return true;
  }
  return false;
}
