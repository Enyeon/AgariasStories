// Diálogos de la Biblioteca (AgSt 2.70): formulario genérico y datos del libro.

import { html, raw, setHtml } from '../../ui/dom.js';
import { openDialog } from '../../ui/feedback.js';
import { COLORES_PORTADA } from './render.js';

/** Formulario en un diálogo → FormData o null. `onRender(form)` para lógica extra. */
export function formDialog({ title, body, submit = 'Guardar', size = 'md', onRender }) {
  return openDialog({
    title,
    size,
    render(el, close) {
      setHtml(el, html`<form class="stack camp-form lib-form" data-f>${body}
        <div class="dialog__footer"><button type="button" class="btn btn--ghost" data-dialog-close>Cancelar</button><button class="btn btn--primary">${submit}</button></div></form>`);
      const f = el.querySelector('[data-f]');
      f.querySelector('input:not([type=hidden]), textarea, select')?.focus();
      onRender?.(f);
      f.addEventListener('submit', (e) => { e.preventDefault(); if (f.reportValidity()) close(new FormData(f)); });
    },
  });
}

export const VISIBILIDAD = {
  campana: { icon: '🏰', label: 'Campaña', texto: 'Lo leen los miembros de la campaña.' },
  dm: { icon: '🔒', label: 'Sólo DM y escritores', texto: 'Nadie más lo ve, ni siquiera en la lista.' },
  publico: { icon: '🌍', label: 'Público con enlace', texto: 'Cualquiera con el enlace lee los capítulos publicados (sin notas ni enlaces a las sesiones). Usa sólo ilustraciones propias o con permiso.' },
};

const ORNAMENTOS = ['❦', '⚜', '✠', '☾', '✦', '⚔', '🜂', '᛭'];

/**
 * Datos del libro (sólo el DM): título, subtítulo, sinopsis, portada,
 * visibilidad y escritores. `members` = miembros activos [{ memberId, name }].
 * → { title, subtitle, synopsis, cover, visibility, editors } o null.
 */
export async function bookDialog(book = null, { members = [] } = {}) {
  const c = book?.cover ?? {};
  const eds = new Set(book?.editors ?? []);
  const fd = await formDialog({
    title: book ? 'Datos del libro' : 'Nuevo libro',
    submit: book ? 'Guardar' : 'Crear libro',
    body: html`<div class="field"><label class="field__label" for="lb-t">Título</label>
        <input id="lb-t" class="input" name="title" required maxlength="120" value="${book?.title ?? ''}" placeholder="Las Crónicas de Agarias"></div>
      <div class="field"><label class="field__label" for="lb-s">Subtítulo</label><input id="lb-s" class="input" name="subtitle" maxlength="200" value="${book?.subtitle ?? ''}" placeholder="Libro I"></div>
      <div class="field"><label class="field__label" for="lb-y">Sinopsis (la contraportada)</label><textarea id="lb-y" class="textarea" name="synopsis" rows="3" maxlength="2000">${book?.synopsis ?? ''}</textarea></div>
      <div class="row lib-form__pair">
        <label class="field"><span class="field__label">Color de la portada</span><select class="select" name="color">${Object.keys(COLORES_PORTADA).map((k) => html`<option value="${k}" ${(c.color ?? 'cuero') === k ? raw('selected') : ''}>${k[0].toUpperCase() + k.slice(1)}</option>`)}</select></label>
        <label class="field"><span class="field__label">Ornamento</span><select class="select" name="ornament">${ORNAMENTOS.map((o) => html`<option value="${o}" ${(c.ornament ?? '❦') === o ? raw('selected') : ''}>${o}</option>`)}</select></label>
      </div>
      <fieldset class="field"><legend class="field__label">Quién lo lee</legend>
        ${Object.entries(VISIBILIDAD).map(([k, v]) => html`<label class="row small lib-radio"><input type="radio" name="visibility" value="${k}" ${(book?.visibility ?? 'campana') === k ? raw('checked') : ''}> <span><strong>${v.icon} ${v.label}</strong> · ${v.texto}</span></label>`)}
      </fieldset>
      <fieldset class="field"><legend class="field__label">Escritores (además de ti)</legend>
        ${members.length ? html`<div class="lib-check-grid">${members.map((m) => html`<label class="row small"><input type="checkbox" name="editors" value="${m.memberId}" ${eds.has(m.memberId) ? raw('checked') : ''}> ${m.name}</label>`)}</div>
          <p class="field__hint">Pueden escribir y corregir capítulos y ver los borradores y las notas. No cambian quién lo lee ni borran el libro.</p>`
          : html`<p class="field__hint">Cuando haya jugadores en la campaña podrás invitarlos a escribir.</p>`}
      </fieldset>`,
  });
  if (!fd) return null;
  return {
    title: String(fd.get('title') ?? '').trim(),
    subtitle: String(fd.get('subtitle') ?? '').trim(),
    synopsis: String(fd.get('synopsis') ?? '').trim(),
    cover: { ...c, color: String(fd.get('color') ?? 'cuero'), ornament: String(fd.get('ornament') ?? '❦') },
    visibility: String(fd.get('visibility') ?? 'campana'),
    editors: fd.getAll('editors').map(String),
  };
}
