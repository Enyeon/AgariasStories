// Pantalla de recompensa: lo que deja una actividad, de forma visible.
// Común a todos los Oficios (recibe el `resumen` de aplicarRecompensa).
import { html, setHtml } from '../../ui/dom.js';
import { openDialog } from '../../ui/feedback.js';
import { formatCp } from '../../domain/money.js';
import { aplicarColores, estrellas, lote, tirada as tiradaHtml } from './comun.js';

/**
 * @param {object} o
 *   resumen   el de aplicarRecompensa
 *   def       definición del oficio (DEF)
 *   oficio    entrada de data/oficios/index.json
 *   titulo    «Veta de plata», «Jornada en el estrato II»…
 *   subtitulo motivo del final («Te retiras a tiempo», «¡Derrumbe!»…)
 *   tono      'bueno' | 'malo' | 'neutro'
 *   tirada    tirada principal (opcional)
 *   eventos   [{ texto, bueno, malo, tirada }] (opcional)
 * → Promise<'bolsa'|'inventario'|'seguir'|undefined>
 */
// `sinLotes` (2.39): lo que se dice cuando no hay botín pero el trabajo salió (un arreglo, un bordado…).
export function mostrarRecompensa({ resumen, def, oficio, titulo, subtitulo = '', tono = 'neutro', tirada = null, tiradaTitulo = 'Tirada de la jornada', eventos = [], sinLotes = '' }) {
  const r = resumen;
  const total = r.lotes.reduce((t, l) => t + l.n, 0);
  const xp = r.xp;
  const icono = tono === 'malo' ? '💥' : total ? '🎉' : sinLotes ? '✨' : '🪨';
  return openDialog({
    title: `${oficio.icono} ${titulo}`,
    size: 'md',
    className: 'dialog--oficio-recompensa',
    render(body, close) {
      setHtml(body, html`
        <div class="ofi-reward ofi-reward--${tono}">
          <div class="ofi-reward__head">
            <span class="ofi-reward__icon" aria-hidden="true">${icono}</span>
            <div>
              ${subtitulo ? html`<p class="ofi-reward__sub">${subtitulo}</p>` : ''}
              ${r.practica ? html`<p class="ofi-reward__practica">🎯 Práctica: nada de esto se guarda en tu ficha.</p>` : ''}
            </div>
          </div>
          ${tirada ? tiradaHtml(tirada, { titulo: tiradaTitulo }) : ''}
          ${eventos.length ? html`<ul class="ofi-reward__events">${eventos.map((e) => html`<li class="${e.bueno ? 'is-good' : e.malo ? 'is-bad' : ''}">${e.texto}</li>`)}</ul>` : ''}

          <section class="ofi-reward__loot" aria-label="Botín">
            ${r.lotes.length
              ? r.lotes.map((l, i) => html`<div class="ofi-reward__lot" data-i="${i}">${lote(l, def, { conValor: true })}</div>`)
              : html`<p class="muted">${sinLotes || 'Esta vez no sacas nada.'}</p>`}
          </section>

          ${r.lotes.length ? html`<div class="ofi-reward__totals">
            <span>Calidad ${estrellas(r.estrellas)}</span>
            <span>Valor de tabla <b>${formatCp(r.valorCp)}</b></span>
          </div>` : ''}

          ${xp ? html`<div class="ofi-reward__xp ${xp.subio ? 'is-up' : ''}">
            <div class="ofi-reward__xp-row"><span>Maestría de ${oficio.nombre}: <b>${xp.despues.nombre}</b></span><span>+${xp.ganada} XP</span></div>
            <div class="ofi-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(xp.despues.progreso * 100)}">
              <span class="ofi-bar__fill" data-from="${xp.subio ? 0 : Math.round(xp.antes.progreso * 100)}" data-to="${Math.round(xp.despues.progreso * 100)}"></span>
            </div>
            <small class="muted">${xp.despues.siguiente ? `${xp.despues.xp} / ${xp.despues.siguiente.xp} XP para ${xp.despues.siguiente.nombre}` : `${xp.despues.xp} XP · rango máximo`}</small>
            ${xp.subio ? html`<p class="ofi-reward__rankup">⬆️ ¡Asciendes a <b>${xp.despues.nombre}</b>! ${xp.despues.texto}</p>` : ''}
          </div>` : ''}

          ${r.dano ? html`<p class="ofi-reward__hp">❤️ Pierdes <b>${r.dano} PG</b>${r.practica ? '' : ` (${r.hpAntes} → ${r.hpDespues} de ${r.hpMax})`}.</p>` : ''}

          ${!r.practica && r.lotes.length ? html`<p class="ofi-reward__saved">${oficio.bolsa.icono} Guardado automáticamente en tu <b>${oficio.bolsa.nombre}</b> (${r.bolsa.usadas}/${r.bolsa.infinita ? '∞' : r.bolsa.casillas} casillas · ${r.bolsa.nombre}).</p>` : ''}
          ${r.sobrante?.length ? html`<p class="ofi-reward__over">⚠️ No cabía todo: ${r.sobrante.map((l) => `${l.n}× ${def.nombreDe(l.recurso)}`).join(', ')} se lo quedó el ${oficio.tasador.toLowerCase()} a mitad de precio (+${formatCp(r.ventaSobranteCp)}).</p>` : ''}

          <div class="dialog__actions">
            ${!r.practica && r.guardado?.length ? html`<button type="button" class="btn btn--ghost" data-act="inventario" title="Lo que acabas de conseguir pasa a la ficha (pesa).">🎒 Al inventario</button>` : ''}
            ${!r.practica && r.lotes.length ? html`<button type="button" class="btn btn--ghost" data-act="bolsa">${oficio.bolsa.icono} Ver la bolsa</button>` : ''}
            <button type="button" class="btn btn--gold" data-act="seguir" autofocus>Seguir</button>
          </div>
        </div>`);
      aplicarColores(body);
      // La barra de maestría se llena desde donde estaba.
      const fill = body.querySelector('.ofi-bar__fill');
      if (fill) {
        fill.style.width = `${fill.dataset.from}%`;
        requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = `${fill.dataset.to}%`; }));
      }
      body.addEventListener('click', (e) => {
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (act) close(act);
      });
    },
  });
}
