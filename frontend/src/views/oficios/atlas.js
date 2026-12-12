// Ficha de un piso de Lord 100 (Atlas del rediseño): zonas, criaturas,
// recursos, oficios, economía, peligros… Se abre desde los Oficios.
import { html, setHtml } from '../../ui/dom.js';
import { openDialog } from '../../ui/feedback.js';
import { pisoDe, tramoDe } from '../../domain/lord100/atlas.js';

const FILAS = [
  ['oficios', '🔨 Oficios'], ['economia', '💰 Economía'], ['sociedad', '🏘️ Sociedad'], ['peligros', '⚠️ Peligros'],
  ['fueraDeRuta', '🧭 Fuera de ruta'], ['sobreexplotacion', '♻️ Sobreexplotación'], ['recuperacion', '🌱 Recuperación'], ['confianza', '🤝 Confianza'], ['unico', '⭐ Único'],
];

/**
 * Atlas de pisos. `actual` = piso donde está el PJ; `onIr(n)` lo cambia
 * (2.30: los oficios y la Tienda pasan a mostrar ese piso).
 */
export function abrirFichaPiso(n, { max = 99, actual: dondeEsta = null, onIr = null } = {}) {
  let actual = Math.max(1, Math.min(max, Math.trunc(Number(n) || 1)));
  let estoy = dondeEsta;
  return openDialog({
    title: '🗼 Lord 100 · Atlas de pisos',
    size: 'lg',
    render(body) {
      const pinta = () => {
        const p = pisoDe(actual);
        const t = tramoDe(actual);
        setHtml(body, html`<div class="l100-ficha">
          <div class="l100-ficha__nav">
            <button type="button" class="btn btn--ghost btn--sm" data-l100="-1" ${actual <= 1 ? 'disabled' : ''}>← Piso ${actual - 1}</button>
            <b>Piso ${p.piso} · ${p.nombre}</b>
            <button type="button" class="btn btn--ghost btn--sm" data-l100="1" ${actual >= max ? 'disabled' : ''}>Piso ${actual + 1} →</button>
          </div>
          <p class="muted"><small>${t.nombre} (pisos ${t.desde}–${t.hasta})</small></p>
          ${max < 99 ? html`<nav class="l100-pisos" aria-label="Pisos alcanzados">${Array.from({ length: max }, (_, i) => i + 1).map((k) => html`<button type="button" class="l100-pisos__b ${k === actual ? 'is-sel' : ''} ${k === estoy ? 'is-aqui' : ''}" data-l100-ir="${k}" aria-current="${k === actual ? 'true' : 'false'}" title="${pisoDe(k)?.nombre ?? ''}${k === estoy ? ' · estás aquí' : ''}">${k === estoy ? '📍' : ''}${k}</button>`)}</nav>` : ''}
          ${onIr ? html`<p class="l100-aqui">${actual === estoy ? html`<span class="badge badge--accent">📍 Estás en este piso</span>` : html`<button type="button" class="btn btn--primary btn--sm" data-l100-estoy="${actual}">📍 Estoy en este piso</button> <small class="muted">Los oficios y la Tienda pasan a mostrar el piso ${actual}.</small>`}</p>` : ''}
          <p>${p.concepto}</p>
          <h4>🌍 Zonas</h4>
          <ul class="ofi-list">${p.zonas.map((z) => html`<li><b>${z.nombre}</b>: ${z.texto}</li>`)}</ul>
          <h4>👹 Criaturas</h4>
          <ul class="ofi-list">${p.criaturas.map((c) => html`<li>${c.dominante ? '👑 ' : ''}<b>${c.nombre}</b>: ${c.funcion}</li>`)}</ul>
          <h4>🌿 Recursos</h4>
          <ul class="ofi-list">
            <li><b>Abundantes</b>: ${p.recursos.abundantes.join(', ')}</li>
            <li><b>Comunes</b>: ${p.recursos.comunes.join(', ')}</li>
            <li><b>Escasos</b>: ${p.recursos.escasos.join(', ')}</li>
            <li>✨ <b>Único: ${p.recursos.unico.nombre}</b> — ${p.recursos.unico.texto}</li>
          </ul>
          <dl class="ofi-dl l100-ficha__dl">${FILAS.filter(([k]) => p[k]).map(([k, label]) => html`<dt>${label}</dt><dd>${Array.isArray(p[k]) ? p[k].join(' · ') : p[k]}</dd>`)}</dl>
          <p class="muted"><small>Del rediseño «Lord 100 — Auditoría y rediseño integral de los pisos».</small></p>
        </div>`);
      };
      body.addEventListener('click', (e) => {
        const d = Number(e.target.closest('[data-l100]')?.dataset.l100);
        if (d) { actual = Math.max(1, Math.min(max, actual + d)); pinta(); return; }
        const ir = Number(e.target.closest('[data-l100-ir]')?.dataset.l100Ir);
        if (ir) { actual = ir; pinta(); return; }
        const aqui = Number(e.target.closest('[data-l100-estoy]')?.dataset.l100Estoy);
        if (aqui && onIr) { estoy = aqui; pinta(); onIr(aqui); }
      });
      pinta();
    },
  });
}
