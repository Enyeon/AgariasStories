// Diagramar (AgSt 2.21): círculos completos apoyados sobre un Externo de otro.
//   · candidatos: las páginas de tus grimorios y los diseños de tu Guía.
//   · panel: qué círculo, dónde se apoya y con qué unión.
//   · la lista del diagrama, con un dibujo chico de cada diagramado.
// La lógica está en domain/oficios/ciclotecnia/hoja.js (diagramar, anclasLibres…).
import { html } from '../../../ui/dom.js';
import { CICLO, circuloDe, normalizarHoja, firmaDe, contarCirculos, circulosTotales, anclasLibres, motivoNoDiagrama, hojasDe, rutaDe, enRuta, etiquetaDe, kDe } from '../../../domain/oficios/ciclotecnia/hoja.js';
import { grimoriosDe } from '../../../domain/oficios/ciclotecnia/grimorio.js';
import { disenosDe } from '../../../domain/oficios/ciclotecnia/saberes.js';
import { dibujarHoja } from './dibujo.js';

const UNIONES = CICLO.diagramar.uniones;
const parte = (en) => (en === 0 ? 'Principal' : `Diagramado ${en}`);
const claveAncla = (a) => (a ? `${a.en}:${a.id}` : '');
export const anclaDeClave = (v) => {
  const [en, id] = String(v ?? '').split(':');
  return id ? { en: Number(en), id } : null;
};
const unionTxt = (u) => `${circuloDe(u)?.k ?? ''} ${circuloDe(u)?.nombre ?? u}`;
const anclaTxt = (hoja, a) => {
  const h = hojasDe(hoja)[a.en];
  const n = h ? enRuta(h, rutaDe(h, a.id) ?? []) : null;
  return n ? `${parte(a.en)} · ${etiquetaDe(n)} ${kDe(n)}` : `${parte(a.en)} · ?`;
};

/** Lo que se puede diagramar: páginas de los grimorios y diseños de la Guía → [{ key, nombre, origen, hoja, motivo }] */
export function candidatosDiagrama(character, saberes, hoja) {
  const out = [];
  for (const g of grimoriosDe(character)) {
    for (const p of g.paginas) out.push({ key: `p:${g.n}:${p.id}`, nombre: p.nombre || 'Sin nombre', origen: `${g.nombre} · ${p.tipo === 'exito' ? 'Éxitos' : 'Fracasos'}`, hoja: p.hoja });
  }
  // 2.22: los diseños ya están escritos en los grimorios; sólo los que no (sin lugar, o el DM).
  const firmas = new Set(out.map((c) => firmaDe(normalizarHoja(c.hoja))));
  for (const t of disenosDe(character, saberes).filter((x) => !firmas.has(firmaDe(normalizarHoja(x.hoja))))) out.push({ key: `d:${t.id}`, nombre: t.nombre, origen: t.tipo === 'cotidiano' ? 'Diseño cotidiano' : 'Diseño de tu Guía', hoja: normalizarHoja(t.hoja) });
  return out.map((c) => ({ ...c, motivo: motivoNoDiagrama(hoja, c.hoja) }));
}

/** El panel de «🔗 Diagramar». */
export function panelDiagramar(app, hoja, cands) {
  const ok = cands.filter((c) => !c.motivo);
  const anclas = anclasLibres(hoja);
  app.ui.cicloDgCand = ok.find((c) => c.key === app.ui.cicloDgCand)?.key ?? ok[0]?.key ?? null;
  app.ui.cicloDgAncla = anclas.find((a) => claveAncla(a) === app.ui.cicloDgAncla) ? app.ui.cicloDgAncla : claveAncla(anclas[0]);
  app.ui.cicloDgUnion = UNIONES.includes(app.ui.cicloDgUnion) ? app.ui.cicloDgUnion : UNIONES[0];
  const no = cands.filter((c) => c.motivo).slice(0, 40);
  return html`<div class="cc-diag" role="group" aria-label="Diagramar">
    <p class="cc-lupa__tit">🔗 Diagramar <small class="muted">· apoya otro círculo completo sobre un Externo de este</small></p>
    <div class="cc-barra">
      <label class="cc-campo">Círculo
        <select class="select select--sm" data-cc-dg-cand>${ok.map((c) => html`<option value="${c.key}" ${c.key === app.ui.cicloDgCand ? 'selected' : ''}>${c.nombre} · ${c.origen} (${circulosTotales(c.hoja)} círculos)</option>`)}
          ${no.length ? html`<optgroup label="No encajan (todavía)">${no.map((c) => html`<option disabled>${c.nombre} — ${c.motivo}</option>`)}</optgroup>` : ''}</select></label>
      <label class="cc-campo">Se apoya en
        <select class="select select--sm" data-cc-dg-ancla>${anclas.map((a) => html`<option value="${claveAncla(a)}" ${claveAncla(a) === app.ui.cicloDgAncla ? 'selected' : ''}>${anclaTxt(hoja, a)}</option>`)}</select></label>
      <label class="cc-campo">Unión
        <select class="select select--sm" data-cc-dg-union>${UNIONES.map((u) => html`<option value="${u}" ${u === app.ui.cicloDgUnion ? 'selected' : ''}>${unionTxt(u)}</option>`)}</select></label>
      <button type="button" class="btn btn--gold btn--sm" data-cc-dg-hacer ${ok.length && anclas.length ? '' : 'disabled'}>🔗 Diagramar</button>
      <button type="button" class="btn btn--ghost btn--sm" data-cc-diagramar>Cerrar</button>
    </div>
    <p class="muted"><small>El círculo diagramado necesita su propio Tema y un ᛚ Canal: recibe la energía por el Externo donde se apoya, cuando ese Externo se activa. ᛖ Conectar y ᛣ Direccional le pasan también las funciones; ᛠ Puente, sólo la energía. Se pueden diagramar todos los que quieras, uno sobre otro… pero diagramar mal tampoco tiene techo: cuanto más grande el diagrama, peor el fallo.</small></p>
  </div>`;
}

/** Los círculos diagramados de la hoja, cada uno con su dibujo chico y dónde se apoya. */
export function diagramaHtml(hoja, { paradas = [], editable = true } = {}) {
  const dg = hoja.diagrama ?? [];
  if (!dg.length) return '';
  const cx = hojasDe(hoja).some((h) => h.conexionesDesconocidas);
  return html`<section class="cc-diagrama" aria-label="Diagrama">
    <p class="cc-lupa__tit">🔗 Diagrama <small class="muted">· ${dg.length} círculo${dg.length === 1 ? '' : 's'} diagramado${dg.length === 1 ? '' : 's'} · ${circulosTotales(hoja)} círculos en total</small></p>
    <div class="cc-diagrama__lista">${dg.map((d, k) => {
      const pre = JSON.stringify(['diagrama', k, 'hoja']).slice(0, -1);
      const suyas = paradas.filter((p) => Array.isArray(p) && JSON.stringify(p).startsWith(pre)).map((p) => (p.length === 3 ? 'base' : p.slice(3)));
      const dib = dibujarHoja(d.hoja, { mini: true, paradas: suyas });
      const opciones = anclasLibres(hoja, { hasta: k + 1, menos: k });
      return html`<article class="cc-diagrama__item">
        <div class="cc-diagrama__mini">${dib.svg}</div>
        <div>
          <b>${k + 1}. ${d.nombre ?? 'Sin nombre'}</b> <small class="muted">· <span lang="und-Runr">${kDe({ c: d.hoja.base })}</span> ${circuloDe(d.hoja.base)?.nombre} · ${contarCirculos(d.hoja)} círculos</small>
          <p><small>${d.ancla ? html`Se apoya en <b>${anclaTxt(hoja, d.ancla)}</b> por <span lang="und-Runr">${circuloDe(d.union)?.k}</span> ${circuloDe(d.union)?.nombre}.` : cx ? '❔ No se sabe dónde se une.' : '⚠️ Suelto: no se apoya en ningún círculo.'}</small></p>
          ${editable ? html`<div class="cc-barra">
            <select class="select select--sm" data-cc-dg-reanclar="${k}" aria-label="Dónde se apoya el diagramado ${k + 1}">
              <option value="" ${d.ancla ? '' : 'selected'}>Suelto</option>
              ${[...(d.ancla ? [d.ancla] : []), ...opciones.filter((a) => claveAncla(a) !== claveAncla(d.ancla))].map((a) => html`<option value="${claveAncla(a)}" ${claveAncla(a) === claveAncla(d.ancla) ? 'selected' : ''}>${anclaTxt(hoja, a)}</option>`)}
            </select>
            <select class="select select--sm" data-cc-dg-reunion="${k}" aria-label="Unión del diagramado ${k + 1}" ${d.ancla ? '' : 'disabled'}>${UNIONES.map((u) => html`<option value="${u}" ${u === d.union ? 'selected' : ''}>${unionTxt(u)}</option>`)}</select>
            <button type="button" class="btn btn--ghost btn--sm" data-cc-dg-mesa="${k}" title="Deja en la Mesa sólo este círculo, para cambiarlo (Deshacer lo trae de vuelta)">📐 Sólo este a la Mesa</button>
            <button type="button" class="btn btn--ghost btn--sm" data-cc-dg-quitar="${k}">Quitar del diagrama</button>
          </div>` : ''}
        </div>
      </article>`;
    })}</div>
  </section>`;
}
