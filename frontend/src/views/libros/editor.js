// Escritorio de un libro (AgSt 2.70): estructura (capítulos, partes y
// secciones), editor de sección con vista previa, asistente para importar un
// capítulo pegado, historial con «restaurar», ilustraciones y enlaces a las
// sesiones originales. Sólo para el DM y los escritores (lo comprueba el servidor).

import './libros.css';
import { html, raw, setHtml, formatDate, debounce } from '../../ui/dom.js';
import { toast, reportError, confirmDialog, openDialog } from '../../ui/feedback.js';
import { createLibros } from '../../services/libros.js';
import { imageFromFile } from '../../services/image.js';
import { textoABloques, bloquesATexto, palabras, minutosDeLectura, aRomano, LIMITES_BLOQUES, VARIANTES_SISTEMA } from '../../domain/libros/bloques.js';
import { importarCapitulo } from '../../domain/libros/importar.js';
import { WORLD_KINDS } from '../../domain/campaign-world.js';
import { bloquesHtml, cargarImagenes, numCapitulo, numParte, portadaHtml } from './render.js';
import { formDialog, bookDialog, VISIBILIDAD } from './dialogos.js';

const AYUDA = [
  ['—Texto', 'Diálogo'],
  ['@Rock Lee —Texto', 'Diálogo con quien habla'],
  ['## Título', 'Escena'],
  ['> Texto', 'Cita o epígrafe'],
  ['***', 'Separador ❦'],
  ['___', 'Espacio de una línea entre textos'],
  ['::: sistema NOTIFICACIÓN DEL SISTEMA', 'Aviso del sistema (cierra con :::)'],
  ['[x] Objetivo.', 'Dentro de un aviso: cumplido (✓ en verde)'],
  ['[-] Objetivo.', 'Dentro de un aviso: fallido o cancelado (✗ y tachado)'],
  ['Línea sin punto final', 'Dentro de un aviso: rótulo («Objetivo actualizado»); con punto final, objetivo (◆)'],
  ['~~texto~~', 'Tachar cualquier texto'],
  ['::: sistema 2', `Con número, otro diseño: ${Object.entries(VARIANTES_SISTEMA).map(([n, v]) => `${n} ${v.label}`).join(' · ')}`],
  ['::: revelacion IDENTIDAD REVELADA', 'Revelación (cierra con :::)'],
  ['::: ritmo', 'Frases cortas, una por línea'],
  ['::: nota', 'Nota del autor (los lectores no la ven)'],
  ['*cursiva*  **negrita**', 'Dentro del texto'],
];

const PLANTILLAS = {
  dialogo: '\n\n@Nombre —§',
  escena: '\n\n## §',
  sistema: '\n\n::: sistema NOTIFICACIÓN DEL SISTEMA\nMisión actualizada\nNombre de la misión\nObjetivo actualizado\n[x] Objetivo cumplido.\nObjetivo pendiente.\n:::\n\n',
  revelacion: '\n\n::: revelacion IDENTIDAD REVELADA\nNombre\nTítulo o rango\n:::\n\n',
  ritmo: '\n\n::: ritmo\nUn movimiento.\nPequeño.\nCasi imperceptible.\n:::\n\n',
  nota: '\n\n::: nota\n§\n:::\n\n',
  separador: '\n\n***\n\n',
  espacio: '\n\n___\n\n',
};

export function mountEditorLibro(container, ctx, campaignId, bookId) {
  const { homebrew, play } = ctx.services;
  const libros = createLibros({ homebrew });
  const ref = { campaignId, bookId };
  const page = document.createElement('section');
  page.className = 'page lib-ed-page';
  container.append(page);
  const state = {
    book: null, error: null,
    sel: null, // { sectionId|null(nueva), chapterId, partId, title, text, sessionIds, revision }
    dirty: false, saving: false, vista: 'escribir',
    sesiones: null, mundo: null, roster: null, members: null,
  };
  let alive = true;
  const isDm = () => libros.isDm(campaignId);

  async function load({ keepSel = true } = {}) {
    try {
      state.book = await libros.get(campaignId, bookId);
      state.error = null;
      if (!state.book.canEdit) state.error = { userMessage: 'Sólo el DM y los escritores que invite pueden escribir este libro.' };
    } catch (err) {
      state.error = err;
    }
    if (!keepSel) state.sel = null;
    paint();
  }
  async function extras() {
    if (!state.sesiones) state.sesiones = await play.sessions(campaignId).catch(() => ({ chapters: [], parts: [], sessions: [] }));
    if (!state.mundo) state.mundo = (await play.world(campaignId).catch(() => ({ entries: [] }))).entries ?? [];
    if (!state.roster) {
      const r = await play.roster(campaignId).catch(() => null);
      state.roster = r?.characters ?? [];
      state.members = (r?.members ?? []).filter((m) => m.status === 'activo' && m.memberId);
    }
  }

  // ── vista ─────────────────────────────────────────────────────────────

  const chapters = () => state.book?.chapters ?? [];
  const partsOf = (cid) => (state.book?.parts ?? []).filter((p) => p.chapterId === cid);
  const sectionsOf = (cid, pid = null) => (state.book?.sections ?? []).filter((s) => s.chapterId === cid && (pid ? s.partId === pid : !s.partId || !partsOf(cid).some((p) => p.partId === s.partId)));

  function filaSeccion(s, grupo) {
    const on = state.sel?.sectionId === s.sectionId;
    return html`<li class="lib-ed__sec ${on ? 'is-on' : ''}">
      <button type="button" class="lib-ed__secbtn" data-e="abrir" data-s="${s.sectionId}">${s.title || 'Sin título'} <span class="muted small">${s.words} pal.</span></button>
      <span class="lib-ed__mini"><button type="button" class="icon-btn" data-e="mover" data-kind="section" data-id="${s.sectionId}" data-grupo="${grupo}" data-d="-1" aria-label="Subir">↑</button><button type="button" class="icon-btn" data-e="mover" data-kind="section" data-id="${s.sectionId}" data-grupo="${grupo}" data-d="1" aria-label="Bajar">↓</button></span>
    </li>`;
  }

  function arbol() {
    return html`<aside class="lib-ed__tree" aria-label="Estructura del libro">
      <div class="lib-ed__treeacts">
        <button type="button" class="btn btn--primary btn--sm" data-e="cap-nuevo">＋ Capítulo</button>
        <button type="button" class="btn btn--ghost btn--sm" data-e="importar" title="Pega el resumen de un capítulo y se divide solo">📥 Importar</button>
        <button type="button" class="btn btn--ghost btn--sm" data-e="desde-sesiones" title="Crea los capítulos y partes que tengan las Sesiones">⇅ Desde las Sesiones</button>
        <button type="button" class="btn btn--ghost btn--sm" data-e="galeria">🖼 Ilustraciones</button>
      </div>
      ${chapters().length ? html`<ol class="lib-ed__caps">${chapters().map((c) => html`<li class="lib-ed__cap">
        <div class="lib-ed__caphead">
          <div><p class="eyebrow">${numCapitulo(c)} ${c.status === 'publicado' ? html`<span class="badge badge--success">Publicado</span>` : html`<span class="badge">Borrador</span>`}</p><strong>${c.title}</strong></div>
          <span class="lib-ed__mini">
            <button type="button" class="icon-btn" data-e="cap-editar" data-c="${c.chapterId}" aria-label="Editar capítulo">✎</button>
            <button type="button" class="icon-btn" data-e="mover" data-kind="chapter" data-id="${c.chapterId}" data-d="-1" aria-label="Subir capítulo">↑</button>
            <button type="button" class="icon-btn" data-e="mover" data-kind="chapter" data-id="${c.chapterId}" data-d="1" aria-label="Bajar capítulo">↓</button>
            <button type="button" class="icon-btn icon-btn--danger" data-e="cap-borrar" data-c="${c.chapterId}" aria-label="Borrar capítulo">🗑</button>
          </span>
        </div>
        <ol class="lib-ed__secs">${sectionsOf(c.chapterId).map((s) => filaSeccion(s, `c${c.chapterId}`))}</ol>
        ${partsOf(c.chapterId).map((p) => html`<div class="lib-ed__part">
          <div class="lib-ed__parthead"><span><span class="eyebrow">${numParte(p) || 'Parte'}</span> ${p.title}</span>
            <span class="lib-ed__mini">
              <button type="button" class="icon-btn" data-e="parte-editar" data-p="${p.partId}" aria-label="Editar parte">✎</button>
              <button type="button" class="icon-btn" data-e="mover" data-kind="part" data-id="${p.partId}" data-grupo="c${c.chapterId}" data-d="-1" aria-label="Subir parte">↑</button>
              <button type="button" class="icon-btn" data-e="mover" data-kind="part" data-id="${p.partId}" data-grupo="c${c.chapterId}" data-d="1" aria-label="Bajar parte">↓</button>
              <button type="button" class="icon-btn icon-btn--danger" data-e="parte-borrar" data-p="${p.partId}" aria-label="Borrar parte">🗑</button>
            </span></div>
          <ol class="lib-ed__secs">${sectionsOf(c.chapterId, p.partId).map((s) => filaSeccion(s, `p${p.partId}`))}</ol>
          <button type="button" class="link-btn small" data-e="sec-nueva" data-c="${c.chapterId}" data-p="${p.partId}">＋ Sección en esta parte</button>
        </div>`)}
        <div class="row lib-ed__capacts">
          <button type="button" class="link-btn small" data-e="sec-nueva" data-c="${c.chapterId}">＋ Sección</button>
          <button type="button" class="link-btn small" data-e="parte-nueva" data-c="${c.chapterId}">＋ Parte</button>
        </div>
      </li>`)}</ol>` : html`<p class="muted small">Sin capítulos. Crea el primero, impórtalo desde un resumen o copia la estructura de las Sesiones.</p>`}
    </aside>`;
  }

  function opcionesUbicacion(sel) {
    return chapters().map((c) => html`<optgroup label="${numCapitulo(c)}. ${c.title}">
      <option value="${c.chapterId}:" ${sel.chapterId === c.chapterId && !sel.partId ? raw('selected') : ''}>${numCapitulo(c)} (sin parte)</option>
      ${partsOf(c.chapterId).map((p) => html`<option value="${c.chapterId}:${p.partId}" ${sel.chapterId === c.chapterId && sel.partId === p.partId ? raw('selected') : ''}>${numParte(p)}: ${p.title}</option>`)}
    </optgroup>`);
  }

  function editorSeccion() {
    const s = state.sel;
    if (!s) {
      return html`<div class="lib-ed__empty card stack">
        <h2 class="card__title">Elige una sección o crea una nueva</h2>
        <p class="muted">Cada sección es una escena del libro y se guarda por separado: agregar o corregir una no toca las demás. Las notas (<code>::: nota</code>) sólo las ven el DM y los escritores.</p>
        <table class="lib-ayuda"><tbody>${AYUDA.map(([a, b]) => html`<tr><td><code>${a}</code></td><td>${b}</td></tr>`)}</tbody></table>
      </div>`;
    }
    const bloques = textoABloques(s.text);
    const n = palabras(bloques);
    const bytes = new TextEncoder().encode(JSON.stringify(bloques)).length;
    const sesiones = state.sesiones?.sessions ?? [];
    return html`<div class="lib-ed__main">
      <div class="lib-ed__fields">
        <label class="field lib-ed__titlefield"><span class="field__label">Título de la sección</span><input class="input" data-f="title" maxlength="160" value="${s.title}" placeholder="I. Una tregua poco conveniente"></label>
        <label class="field"><span class="field__label">Dónde va</span><select class="select" data-f="where">${opcionesUbicacion(s)}</select></label>
      </div>
      <details class="lib-ed__sesiones" ${s.sessionIds.length ? raw('open') : ''}>
        <summary>📜 Sesiones que cuenta (${s.sessionIds.length}) <span class="muted small">— el lector podrá abrir lo que pasó en la mesa</span></summary>
        ${state.sesiones == null ? html`<p class="muted small">Cargando…</p>` : sesiones.length
          ? html`<div class="lib-check-grid">${sesiones.map((x) => html`<label class="row small"><input type="checkbox" data-f="ses" value="${x.sessionId}" ${s.sessionIds.includes(x.sessionId) ? raw('checked') : ''}> Sesión ${x.sessionId}${x.title ? `: ${x.title}` : ''}</label>`)}</div>`
          : html`<p class="muted small">La campaña todavía no tiene sesiones.</p>`}
      </details>
      <div class="lib-ed__toolbar" role="toolbar" aria-label="Insertar">
        <button type="button" class="chip-btn" data-e="ins" data-t="dialogo">💬 Diálogo</button>
        <button type="button" class="chip-btn" data-e="ins" data-t="escena">## Escena</button>
        <select class="select select--sm lib-ed__sys" data-e-sys aria-label="Insertar un aviso del sistema"><option value="">🔔 Aviso del sistema…</option>${Object.entries(VARIANTES_SISTEMA).map(([n, v]) => html`<option value="${n}">${n} · ${v.icon} ${v.label}</option>`)}</select>
        <button type="button" class="chip-btn" data-e="ins" data-t="revelacion">✨ Revelación</button>
        <button type="button" class="chip-btn" data-e="ins" data-t="ritmo">⋮ Frases cortas</button>
        <button type="button" class="chip-btn" data-e="imagen">🖼 Ilustración</button>
        <button type="button" class="chip-btn" data-e="ins" data-t="separador" title="Separador ❦">❦</button>
        <button type="button" class="chip-btn" data-e="ins" data-t="espacio" title="Espacio de una línea">␣ Espacio</button>
        <button type="button" class="chip-btn" data-e="ins" data-t="nota">🎲 Nota</button>
        <span class="lib-ed__tabs" role="tablist"><button type="button" role="tab" class="${state.vista === 'escribir' ? 'is-on' : ''}" aria-selected="${state.vista === 'escribir'}" data-e="vista" data-v="escribir">Escribir</button><button type="button" role="tab" class="${state.vista === 'previa' ? 'is-on' : ''}" aria-selected="${state.vista === 'previa'}" data-e="vista" data-v="previa">Vista previa</button></span>
      </div>
      <details class="lib-ed__ayuda"><summary>❔ Cómo se escribe (diálogos, avisos, objetivos cumplidos, tachado…)</summary>
        <table class="lib-ayuda"><tbody>${AYUDA.map(([x, y]) => html`<tr><td><code>${x}</code></td><td>${y}</td></tr>`)}</tbody></table></details>
      <div class="lib-ed__panes lib-ed__panes--${state.vista}">
        <textarea class="textarea lib-ed__text" data-f="text" spellcheck="true" aria-label="Texto de la sección">${s.text}</textarea>
        <div class="lib-ed__preview lib-read lib-tema--noche lib-letra--serif" aria-label="Vista previa">${s.title ? html`<h2 class="lib-art__title">${s.title}</h2>` : ''}<div class="lib-art__body" data-preview>${bloquesHtml(bloques, { editor: true })}</div></div>
      </div>
      <div class="lib-ed__foot">
        <span class="muted small" data-stat>${n} palabras · ${minutosDeLectura(n)} min · ${bloques.length} bloques${bytes > LIMITES_BLOQUES.bytes * 0.85 ? ' · ⚠ casi en el límite de tamaño: divide la sección' : ''}</span>
        <span class="small ${state.dirty ? 'text-warning' : 'muted'}" data-dirty>${state.saving ? 'Guardando…' : state.dirty ? 'Cambios sin guardar' : s.sectionId ? `Guardado (versión ${s.revision})` : 'Nueva'}</span>
        <span class="lib-ed__footacts">
          ${s.sectionId ? html`<button type="button" class="btn btn--ghost btn--sm" data-e="historial">🕘 Historial</button><button type="button" class="btn btn--ghost btn--sm btn--danger-text" data-e="sec-borrar">🗑 Borrar</button>` : ''}
          <button type="button" class="btn btn--primary" data-e="guardar" ${state.saving ? raw('disabled') : ''}>Guardar <kbd>Ctrl+S</kbd></button>
        </span>
      </div>
    </div>`;
  }

  function paint() {
    if (!alive) return;
    if (state.error) {
      setHtml(page, html`<div class="empty-state"><h1>No se puede escribir este libro</h1><p>${state.error.userMessage ?? 'Inténtalo de nuevo.'}</p><a class="btn btn--primary" href="/biblioteca/${campaignId}" data-link>Volver a la Biblioteca</a></div>`);
      return;
    }
    if (!state.book) { setHtml(page, html`<div class="loading" role="status"><span class="spinner"></span> Abriendo el libro…</div>`); return; }
    const b = state.book;
    const focus = document.activeElement?.dataset?.f;
    const caret = focus === 'text' ? [document.activeElement.selectionStart, document.activeElement.selectionEnd, document.activeElement.scrollTop] : null;
    setHtml(page, html`
      <header class="lib-ed__head">
        <a class="link-btn" href="/biblioteca/${campaignId}" data-link>← Biblioteca</a>
        <div class="lib-ed__book">${portadaHtml(b, { small: true })}<div><p class="eyebrow">Escritorio · ${VISIBILIDAD[b.visibility]?.icon} ${VISIBILIDAD[b.visibility]?.label}</p><h1 class="lib-ed__title">${b.title}</h1>
          <p class="muted small">${chapters().length} capítulo${chapters().length === 1 ? '' : 's'} · ${b.words} palabras</p></div></div>
        <div class="row">
          <a class="btn btn--ghost btn--sm" href="/libros/${campaignId}/${bookId}" data-link>📖 Leer</a>
          ${isDm() ? html`<button type="button" class="btn btn--ghost btn--sm" data-e="libro">⚙ Datos del libro</button>` : ''}
          ${isDm() && b.visibility === 'publico' && b.publicId ? html`<button type="button" class="btn btn--ghost btn--sm" data-e="enlace">🔗 Copiar enlace público</button>` : ''}
        </div>
      </header>
      <div class="lib-ed">${arbol()}${editorSeccion()}</div>`);
    cargarImagenes(page, libros, ref);
    if (caret) {
      const ta = page.querySelector('[data-f="text"]');
      if (ta) { ta.focus(); ta.setSelectionRange(caret[0], caret[1]); ta.scrollTop = caret[2]; }
    }
  }

  /** Vista previa y contadores sin redibujar todo (para no perder el foco al escribir). */
  const refrescarPrevia = debounce(() => {
    if (!state.sel) return;
    const bloques = textoABloques(state.sel.text);
    const prev = page.querySelector('[data-preview]');
    if (prev) { setHtml(prev, html`${bloquesHtml(bloques, { editor: true })}`); cargarImagenes(prev, libros, ref); }
    const n = palabras(bloques);
    const st = page.querySelector('[data-stat]');
    if (st) st.textContent = `${n} palabras · ${minutosDeLectura(n)} min · ${bloques.length} bloques`;
  }, 250);

  function marcarSucio() {
    state.dirty = true;
    const d = page.querySelector('[data-dirty]');
    if (d) { d.textContent = 'Cambios sin guardar'; d.className = 'small text-warning'; }
  }

  // ── acciones ──────────────────────────────────────────────────────────

  async function soltarCambios() {
    if (!state.dirty) return true;
    return confirmDialog({ title: '¿Descartar los cambios?', message: 'La sección tiene cambios sin guardar.', confirmLabel: 'Descartar', danger: true });
  }

  async function abrir(sectionId) {
    if (!(await soltarCambios())) return;
    try {
      const s = await libros.section(campaignId, bookId, sectionId);
      state.sel = { sectionId: s.sectionId, chapterId: s.chapterId, partId: s.partId ?? null, title: s.title, text: bloquesATexto(s.blocks), sessionIds: (s.sessions ?? []).map((x) => x.sessionId), revision: s.revision };
      state.dirty = false;
      paint();
      extras().then(() => alive && paint());
    } catch (err) { reportError(err, 'No se pudo abrir la sección.'); }
  }

  async function guardar() {
    const s = state.sel;
    if (!s || state.saving) return;
    const blocks = textoABloques(s.text);
    if (new TextEncoder().encode(JSON.stringify(blocks)).length > LIMITES_BLOQUES.bytes) { toast('La sección supera los 200 KB: divídela en dos.', { type: 'error' }); return; }
    state.saving = true;
    paint();
    try {
      const res = await libros.saveSection(campaignId, bookId, { sectionId: s.sectionId, chapterId: s.chapterId, partId: s.partId, title: s.title.trim(), blocks, sessionIds: s.sessionIds, expectedRevision: s.sectionId ? s.revision : null });
      s.sectionId = res.sectionId;
      s.revision = res.revision;
      state.dirty = false;
      toast('Sección guardada.', { type: 'success' });
      await load();
    } catch (err) {
      reportError(err, 'No se pudo guardar.');
    }
    state.saving = false;
    paint();
  }

  async function dialogoCapitulo(c = null) {
    await extras();
    const refs = new Set(c?.refs ?? []);
    const secCaps = state.sesiones?.chapters ?? [];
    const mundo = (state.mundo ?? []).filter((e) => ['pnj', 'lugar', 'faccion'].includes(e.kind));
    const pcs = (state.roster ?? []).filter((p) => p.status !== 'desvinculado');
    let nuevaPortada = null;
    const fd = await formDialog({
      title: c ? `${numCapitulo(c)}: ${c.title}` : 'Nuevo capítulo',
      submit: c ? 'Guardar' : 'Crear',
      size: 'lg',
      body: html`<div class="row lib-form__pair">
          <div class="field lib-form__num"><label class="field__label" for="ch-n">Número</label><input id="ch-n" class="input" type="number" name="number" min="0" max="999" required value="${c?.number ?? (Math.max(0, ...chapters().map((x) => x.number)) + 1)}"><span class="field__hint">0 = Prólogo</span></div>
          <div class="field lib-form__grow"><label class="field__label" for="ch-t">Título</label><input id="ch-t" class="input" name="title" required maxlength="120" value="${c?.title ?? ''}" placeholder="El despertar"></div>
        </div>
        <div class="field"><label class="field__label" for="ch-s">Subtítulo</label><input id="ch-s" class="input" name="subtitle" maxlength="200" value="${c?.subtitle ?? ''}"></div>
        <fieldset class="field"><legend class="field__label">Estado</legend>
          <label class="row small lib-radio"><input type="radio" name="status" value="borrador" ${(c?.status ?? 'borrador') === 'borrador' ? raw('checked') : ''}> <span><strong>Borrador</strong> · sólo el DM y los escritores</span></label>
          <label class="row small lib-radio"><input type="radio" name="status" value="publicado" ${c?.status === 'publicado' ? raw('checked') : ''}> <span><strong>Publicado</strong> · lo leen todos los que pueden leer el libro</span></label>
        </fieldset>
        <label class="field"><span class="field__label">Corresponde a (archivo de sesiones)</span><select class="select" name="sesion"><option value="">— Ninguno —</option>${secCaps.map((x) => html`<option value="${x.chapterId}" ${c?.sessionChapterId === x.chapterId ? raw('selected') : ''}>Capítulo ${x.chapterId} de las Sesiones: ${x.title}</option>`)}</select></label>
        <fieldset class="field"><legend class="field__label">Personajes y lugares del capítulo</legend>
          <p class="field__hint">Aparecen al lector en «Personajes y lugares». Salen del Mundo y de los PJ: no se duplican fichas, y cada lector sólo ve lo que ya descubrió.</p>
          ${pcs.length || mundo.length ? html`<div class="lib-check-grid">
            ${pcs.map((p) => html`<label class="row small"><input type="checkbox" name="refs" value="pc:${p.pcId}" ${refs.has(`pc:${p.pcId}`) ? raw('checked') : ''}> 🧝 ${p.summary?.name ?? 'PJ'}</label>`)}
            ${mundo.map((e) => html`<label class="row small"><input type="checkbox" name="refs" value="w:${e.entryId}" ${refs.has(`w:${e.entryId}`) ? raw('checked') : ''}> ${WORLD_KINDS[e.kind]?.icon} ${e.title}</label>`)}
          </div>` : html`<p class="muted small">El Mundo de la campaña todavía no tiene PNJ ni lugares.</p>`}
        </fieldset>
        <fieldset class="field"><legend class="field__label">Ilustración del capítulo</legend>
          <div class="row"><input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-cover-file aria-label="Ilustración del capítulo">
          ${c?.cover?.imageId ? html`<label class="row small"><input type="checkbox" name="quitarPortada"> Quitar la actual</label>` : ''}</div>
          <input class="input" name="credit" maxlength="200" placeholder="Crédito de la imagen (autor o sitio)" value="${c?.cover?.credit ?? ''}">
        </fieldset>`,
      onRender(f) {
        f.querySelector('[data-cover-file]').addEventListener('change', (e) => { nuevaPortada = e.target.files?.[0] ?? null; });
      },
    });
    if (!fd) return;
    try {
      let cover = fd.get('quitarPortada') ? {} : { ...(c?.cover ?? {}) };
      if (nuevaPortada) {
        const img = await imageFromFile(nuevaPortada, { maxSide: 1600, quality: 0.82, maxChars: 690000 });
        const put = await libros.putImage(campaignId, bookId, { ...img, credit: String(fd.get('credit') ?? '') });
        cover = { imageId: put.imageId };
      }
      const credit = String(fd.get('credit') ?? '').trim();
      if (cover.imageId) cover.credit = credit;
      await libros.saveChapter(campaignId, bookId, {
        chapterId: c?.chapterId ?? null, number: Number(fd.get('number')), title: String(fd.get('title')).trim(), subtitle: String(fd.get('subtitle') ?? '').trim(),
        status: String(fd.get('status') ?? 'borrador'), sessionChapterId: fd.get('sesion') ? Number(fd.get('sesion')) : null,
        refs: fd.getAll('refs').map(String), cover,
      });
      toast(c ? 'Capítulo guardado.' : 'Capítulo creado.', { type: 'success' });
      await load();
    } catch (err) { reportError(err, 'No se pudo guardar el capítulo.'); }
  }

  async function dialogoParte(chapterId, p = null) {
    await extras();
    const secPartes = (state.sesiones?.parts ?? []);
    const fd = await formDialog({
      title: p ? `${numParte(p)}: ${p.title}` : 'Nueva parte',
      submit: p ? 'Guardar' : 'Crear',
      body: html`<div class="row lib-form__pair">
          <div class="field lib-form__num"><label class="field__label" for="pt-n">Número</label><input id="pt-n" class="input" type="number" name="number" min="0" max="999" required value="${p?.number ?? (Math.max(0, ...partsOf(chapterId).map((x) => x.number)) + 1)}"></div>
          <div class="field lib-form__grow"><label class="field__label" for="pt-t">Título</label><input id="pt-t" class="input" name="title" required maxlength="120" value="${p?.title ?? ''}" placeholder="El Cazador de Lobos"></div>
        </div>
        <div class="field"><label class="field__label" for="pt-s">Subtítulo</label><input id="pt-s" class="input" name="subtitle" maxlength="200" value="${p?.subtitle ?? ''}" placeholder="Desfiladero Rocoso · Las profundidades"></div>
        <label class="field"><span class="field__label">Corresponde a (archivo de sesiones)</span><select class="select" name="sesion"><option value="">— Ninguna —</option>${secPartes.map((x) => html`<option value="${x.partId}" ${p?.sessionPartId === x.partId ? raw('selected') : ''}>Capítulo ${x.chapterId} · Parte ${x.number}: ${x.title}</option>`)}</select></label>`,
    });
    if (!fd) return;
    try {
      await libros.savePart(campaignId, bookId, { partId: p?.partId ?? null, chapterId, number: Number(fd.get('number')), title: String(fd.get('title')).trim(), subtitle: String(fd.get('subtitle') ?? '').trim(), sessionPartId: fd.get('sesion') ? Number(fd.get('sesion')) : null });
      toast(p ? 'Parte guardada.' : 'Parte creada.', { type: 'success' });
      await load();
    } catch (err) { reportError(err, 'No se pudo guardar la parte.'); }
  }

  async function mover(kind, id, d, grupo) {
    let ids;
    if (kind === 'chapter') ids = chapters().map((c) => c.chapterId);
    else if (kind === 'part') ids = partsOf(Number(grupo.slice(1))).map((p) => p.partId);
    else {
      const sec = state.book.sections.find((s) => s.sectionId === id);
      const lista = grupo.startsWith('p') ? sectionsOf(sec.chapterId, Number(grupo.slice(1))) : sectionsOf(sec.chapterId);
      // Se reordena el capítulo entero: primero las de este grupo en su nuevo orden, el resto igual.
      const otras = state.book.sections.filter((s) => s.chapterId === sec.chapterId && !lista.includes(s));
      ids = lista.map((s) => s.sectionId);
      const k = ids.indexOf(id);
      const j = k + d;
      if (j < 0 || j >= ids.length) return;
      [ids[k], ids[j]] = [ids[j], ids[k]];
      ids = [...ids, ...otras.map((s) => s.sectionId)];
      return run(() => libros.reorder(campaignId, bookId, 'section', ids));
    }
    const k = ids.indexOf(id);
    const j = k + d;
    if (j < 0 || j >= ids.length) return;
    [ids[k], ids[j]] = [ids[j], ids[k]];
    return run(() => libros.reorder(campaignId, bookId, kind, ids));
  }

  async function run(fn, ok) {
    try {
      await fn();
      if (ok) toast(ok, { type: 'success' });
      await load();
    } catch (err) { reportError(err, 'No se pudo completar.'); }
  }

  function insertar(texto) {
    const ta = page.querySelector('[data-f="text"]');
    if (!ta || !state.sel) return;
    const a = ta.selectionStart ?? ta.value.length;
    const b = ta.selectionEnd ?? a;
    // «§» marca dónde queda el cursor dentro de la plantilla.
    const k = texto.indexOf('§');
    const limpio = texto.replace('§', '');
    ta.setRangeText(limpio, a, b, 'end');
    if (k >= 0) ta.setSelectionRange(a + k, a + k);
    state.sel.text = ta.value;
    ta.focus();
    marcarSucio();
    refrescarPrevia();
  }

  async function dialogoImagen() {
    let existentes = [];
    try { existentes = (await libros.images(campaignId, bookId)).images ?? []; } catch { /* sin lista */ }
    let archivo = null;
    let elegida = null;
    const fd = await formDialog({
      title: '🖼 Ilustración',
      submit: 'Insertar',
      size: 'lg',
      body: html`<div class="field"><span class="field__label">Subir una imagen</span><input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-file aria-label="Imagen">
          <span class="field__hint">Se reduce a 1600 px y se guarda en el libro. Para libros públicos, usa imágenes propias o con permiso.</span></div>
        ${existentes.length ? html`<div class="field"><span class="field__label">…o usar una ya subida</span><div class="lib-galeria" data-gal>${existentes.map((i) => html`<button type="button" class="lib-galeria__item" data-pick="${i.imageId}" title="${i.credit}"><div class="lib-galeria__img is-loading" data-lib-img="${i.imageId}"></div></button>`)}</div></div>` : ''}
        <div class="field"><label class="field__label" for="im-u">…o un enlace https</label><input id="im-u" class="input" name="url" placeholder="https://…"></div>
        <div class="field"><label class="field__label" for="im-c">Pie de imagen</label><input id="im-c" class="input" name="caption" maxlength="300"></div>
        <div class="field"><label class="field__label" for="im-k">Crédito</label><input id="im-k" class="input" name="credit" maxlength="200" placeholder="Autor o sitio"></div>`,
      onRender(f) {
        f.querySelector('[data-file]').addEventListener('change', (e) => { archivo = e.target.files?.[0] ?? null; });
        cargarImagenes(f, libros, ref);
        f.querySelector('[data-gal]')?.addEventListener('click', (e) => {
          const b = e.target.closest('[data-pick]');
          if (!b) return;
          elegida = b.dataset.pick;
          for (const x of f.querySelectorAll('[data-pick]')) x.classList.toggle('is-on', x === b);
        });
      },
    });
    if (!fd) return;
    const caption = String(fd.get('caption') ?? '').trim().replace(/[[\]]/g, '');
    const credit = String(fd.get('credit') ?? '').trim().replace(/"/g, "'");
    const url = String(fd.get('url') ?? '').trim();
    try {
      let src;
      if (archivo) {
        toast('Subiendo la ilustración…');
        const img = await imageFromFile(archivo, { maxSide: 1600, quality: 0.82, maxChars: 690000 });
        src = `img:${(await libros.putImage(campaignId, bookId, { ...img, credit })).imageId}`;
      } else if (elegida) src = `img:${elegida}`;
      else if (/^https:\/\/[^\s"<>]{4,}$/.test(url)) src = url;
      else { toast('Elige una imagen, una ya subida o un enlace https.', { type: 'warning' }); return; }
      insertar(`\n\n![${caption}](${src}${credit ? ` "${credit}"` : ''})\n\n`);
    } catch (err) { reportError(err, 'No se pudo subir la ilustración.'); }
  }

  async function galeria() {
    let list = [];
    try { list = (await libros.images(campaignId, bookId)).images ?? []; } catch (err) { reportError(err); return; }
    await openDialog({
      title: `🖼 Ilustraciones del libro (${list.length}/80)`,
      size: 'lg',
      render(el) {
        const pintar = () => {
          setHtml(el, html`${list.length ? html`<div class="lib-galeria">${list.map((i) => html`<div class="lib-galeria__item"><div class="lib-galeria__img is-loading" data-lib-img="${i.imageId}"></div>
            <span class="small muted">${i.credit || 'Sin crédito'} · ${Math.round(i.size / 1365)} KB</span>
            <button type="button" class="link-btn small" data-copy="img:${i.imageId}">Copiar código</button>
            <button type="button" class="link-btn small text-danger" data-del="${i.imageId}">Borrar</button></div>`)}</div>`
            : html`<p class="muted">Todavía no hay ilustraciones. Súbelas desde «🖼 Ilustración» al escribir una sección, o en la portada de un capítulo.</p>`}
            <div class="dialog__footer"><button type="button" class="btn btn--primary" data-dialog-close>Cerrar</button></div>`);
          cargarImagenes(el, libros, ref);
        };
        pintar();
        el.addEventListener('click', async (e) => {
          const cp = e.target.closest('[data-copy]');
          if (cp) { navigator.clipboard?.writeText(`![](${cp.dataset.copy})`).then(() => toast('Código copiado: pégalo en una sección.')); return; }
          const del = e.target.closest('[data-del]');
          if (!del) return;
          const ok = await confirmDialog({ title: '¿Borrar la ilustración?', message: 'Las secciones que la usen mostrarán «Ilustración no disponible».', confirmLabel: 'Borrar', danger: true });
          if (!ok) return;
          try { await libros.deleteImage(campaignId, bookId, del.dataset.del); list = list.filter((x) => x.imageId !== del.dataset.del); pintar(); } catch (err) { reportError(err); }
        });
      },
    });
  }

  async function historial() {
    const s = state.sel;
    let revs = [];
    try { revs = (await libros.revisions(campaignId, bookId, s.sectionId)).revisions ?? []; } catch (err) { reportError(err); return; }
    const quien = (who) => (who === 'dm' ? 'DM' : state.members?.find((m) => m.memberId === who)?.name ?? (who ? 'escritor' : ''));
    const elegida = await openDialog({
      title: `🕘 Historial de «${s.title || 'Sin título'}»`,
      size: 'lg',
      render(el, close) {
        const lista = () => setHtml(el, html`${revs.length ? html`<ul class="lib-revs" role="list">${revs.map((r) => html`<li><span><strong>Versión ${r.revision}</strong> · ${formatDate(r.savedAt)}${quien(r.savedBy) ? ` · ${quien(r.savedBy)}` : ''} · ${r.words} palabras</span><button type="button" class="btn btn--ghost btn--sm" data-ver="${r.revision}">Ver</button></li>`)}</ul>`
          : html`<p class="muted">Todavía no hay versiones anteriores: se guardan al modificar una sección (las últimas 20).</p>`}
          <div class="dialog__footer"><button type="button" class="btn btn--primary" data-dialog-close>Cerrar</button></div>`);
        lista();
        el.addEventListener('click', async (e) => {
          const v = e.target.closest('[data-ver]');
          if (v) {
            try {
              const r = await libros.revision(campaignId, bookId, s.sectionId, Number(v.dataset.ver));
              setHtml(el, html`<p class="small muted">Versión ${r.revision} · ${formatDate(r.savedAt)}</p>
                <div class="lib-ed__preview lib-read lib-tema--noche lib-letra--serif lib-revprev">${r.title ? html`<h2 class="lib-art__title">${r.title}</h2>` : ''}<div class="lib-art__body">${bloquesHtml(r.blocks, { editor: true })}</div></div>
                <div class="dialog__footer"><button type="button" class="btn btn--ghost" data-back>← Volver</button><button type="button" class="btn btn--primary" data-restore="${r.revision}">Restaurar en el editor</button></div>`);
              cargarImagenes(el, libros, ref);
              el.querySelector('[data-back]').addEventListener('click', lista);
              el.querySelector('[data-restore]').addEventListener('click', () => close(r));
            } catch (err) { reportError(err); }
          }
        });
      },
    });
    if (!elegida) return;
    s.title = elegida.title;
    s.text = bloquesATexto(elegida.blocks);
    state.dirty = true;
    paint();
    toast(`Versión ${elegida.revision} cargada. Guarda para recuperarla (la actual queda en el historial).`);
  }

  async function importar() {
    await extras();
    let propuesta = null;
    const res = await openDialog({
      title: '📥 Importar un capítulo',
      size: 'xl',
      render(el, close) {
        setHtml(el, html`<div class="stack">
          <p class="small muted">Pega el resumen de un capítulo. Se detectan «CAPÍTULO I — …», «PARTE III», las secciones «I. …», los diálogos, las notificaciones del sistema y los créditos de ilustraciones. Nada se guarda hasta que confirmes.</p>
          <textarea class="textarea lib-imp__text" rows="10" data-imp placeholder="CAPÍTULO I — EL DESPERTAR&#10;PARTE III&#10;El Cazador de Lobos&#10;…"></textarea>
          <div data-res></div>
          <div class="dialog__footer"><button type="button" class="btn btn--ghost" data-dialog-close>Cancelar</button><button type="button" class="btn btn--primary" data-ok disabled>Crear en el libro</button></div>
        </div>`);
        const ta = el.querySelector('[data-imp]');
        const out = el.querySelector('[data-res]');
        const ok = el.querySelector('[data-ok]');
        const analizar = debounce(() => {
          propuesta = ta.value.trim() ? importarCapitulo(ta.value) : null;
          ok.disabled = !propuesta?.sections.length;
          if (!propuesta) { setHtml(out, ''); return; }
          const p = propuesta;
          const existente = p.chapter ? chapters().find((c) => c.number === p.chapter.number) : null;
          setHtml(out, html`<div class="lib-imp">
            <div class="lib-imp__cols">
              <label class="field"><span class="field__label">Capítulo</span><select class="select" data-cap>
                <option value="nuevo" ${!existente ? raw('selected') : ''}>Nuevo: ${p.chapter ? `Capítulo ${aRomano(p.chapter.number)} — ${p.chapter.title || 'Sin título'}` : 'Capítulo nuevo'}</option>
                ${chapters().map((c) => html`<option value="${c.chapterId}" ${existente?.chapterId === c.chapterId ? raw('selected') : ''}>${numCapitulo(c)}: ${c.title}</option>`)}
              </select></label>
              <label class="field"><span class="field__label">Parte</span><select class="select" data-part>
                ${p.part ? html`<option value="nueva">Nueva: Parte ${aRomano(p.part.number)} — ${p.part.title || 'Sin título'}</option>` : ''}
                <option value="">Sin parte</option>
              </select></label>
            </div>
            ${p.avisos.length ? html`<ul class="small text-warning">${p.avisos.map((a) => html`<li>${a}</li>`)}</ul>` : ''}
            <ol class="lib-imp__secs">${p.sections.map((s) => html`<li><strong>${s.title || 'Introducción'}</strong> <span class="muted small">· ${palabras(s.blocks)} palabras · ${((n) => `${n} diálogo${n === 1 ? '' : 's'}`)(s.blocks.filter((b) => b.type === 'dialogo').length)}${s.blocks.some((b) => b.type === 'sistema' || b.type === 'revelacion') ? ' · avisos del sistema' : ''}</span></li>`)}</ol>
            <p class="small muted">Se crean como borrador. Revisa cada sección antes de publicar el capítulo.</p>
          </div>`);
        }, 300);
        ta.addEventListener('input', analizar);
        ok.addEventListener('click', () => close({ propuesta, cap: out.querySelector('[data-cap]')?.value, part: out.querySelector('[data-part]')?.value }));
      },
    });
    if (!res?.propuesta) return;
    const p = res.propuesta;
    try {
      toast('Creando las secciones…');
      let chapterId = Number(res.cap);
      if (res.cap === 'nuevo') {
        chapterId = (await libros.saveChapter(campaignId, bookId, { number: p.chapter?.number ?? null, title: p.chapter?.title || 'Capítulo nuevo', status: 'borrador' })).chapterId;
      }
      let partId = null;
      if (res.part === 'nueva' && p.part) {
        const ex = partsOf(chapterId).find((x) => x.number === p.part.number && x.title === p.part.title);
        partId = ex?.partId ?? (await libros.savePart(campaignId, bookId, { chapterId, number: p.part.number, title: p.part.title || `Parte ${aRomano(p.part.number)}`, subtitle: p.part.subtitle })).partId;
      }
      let hechas = 0;
      for (const s of p.sections) {
        await libros.saveSection(campaignId, bookId, { chapterId, partId, title: s.title, blocks: s.blocks });
        hechas += 1;
      }
      toast(`Importadas ${hechas} secciones como borrador.`, { type: 'success' });
      await load();
    } catch (err) {
      reportError(err, 'La importación se cortó: lo creado hasta ahí quedó guardado.');
      await load();
    }
  }

  page.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-e]');
    if (!b) return;
    const a = b.dataset.e;
    if (a === 'abrir') return abrir(Number(b.dataset.s));
    if (a === 'guardar') return guardar();
    if (a === 'ins') return insertar(PLANTILLAS[b.dataset.t] ?? '');
    if (a === 'imagen') return dialogoImagen();
    if (a === 'vista') { state.vista = b.dataset.v; return paint(); }
    if (a === 'historial') return historial();
    if (a === 'galeria') return galeria();
    if (a === 'importar') return importar();
    if (a === 'cap-nuevo') return dialogoCapitulo();
    if (a === 'cap-editar') return dialogoCapitulo(chapters().find((c) => c.chapterId === Number(b.dataset.c)));
    if (a === 'parte-nueva') return dialogoParte(Number(b.dataset.c));
    if (a === 'parte-editar') { const p = state.book.parts.find((x) => x.partId === Number(b.dataset.p)); return p && dialogoParte(p.chapterId, p); }
    if (a === 'mover') return mover(b.dataset.kind, Number(b.dataset.id), Number(b.dataset.d), b.dataset.grupo ?? '');
    if (a === 'sec-nueva') {
      if (!(await soltarCambios())) return;
      state.sel = { sectionId: null, chapterId: Number(b.dataset.c), partId: b.dataset.p ? Number(b.dataset.p) : null, title: '', text: '', sessionIds: [], revision: 0 };
      state.dirty = false;
      paint();
      page.querySelector('[data-f="title"]')?.focus();
      extras().then(() => alive && paint());
      return;
    }
    if (a === 'sec-borrar') {
      const ok = await confirmDialog({ title: `¿Borrar «${state.sel.title || 'Sin título'}»?`, message: 'Se borra la sección y su historial. El archivo de sesiones no se toca. No se puede deshacer.', confirmLabel: 'Borrar sección', danger: true });
      if (!ok) return;
      const sid = state.sel.sectionId;
      state.sel = null;
      state.dirty = false;
      return run(() => libros.deleteSection(campaignId, bookId, sid), 'Sección borrada.');
    }
    if (a === 'cap-borrar') {
      const c = chapters().find((x) => x.chapterId === Number(b.dataset.c));
      const ok = await confirmDialog({ title: `¿Borrar ${numCapitulo(c)}: «${c.title}»?`, message: 'Sólo se puede borrar un capítulo sin secciones (y sus partes vacías).', confirmLabel: 'Borrar capítulo', danger: true });
      if (ok) return run(() => libros.deleteChapter(campaignId, bookId, c.chapterId), 'Capítulo borrado.');
      return;
    }
    if (a === 'parte-borrar') {
      const p = state.book.parts.find((x) => x.partId === Number(b.dataset.p));
      const n = state.book.sections.filter((s) => s.partId === p.partId).length;
      const ok = await confirmDialog({ title: `¿Borrar ${numParte(p)}: «${p.title}»?`, message: n ? `Sus ${n} secciones siguen en el capítulo, sin parte.` : 'No tiene secciones.', confirmLabel: 'Borrar parte', danger: true });
      if (ok) return run(() => libros.deletePart(campaignId, bookId, p.partId), 'Parte borrada.');
      return;
    }
    if (a === 'desde-sesiones') {
      try {
        const r = await libros.fromSessions(campaignId, bookId);
        toast(r.chapters || r.parts ? `Creados ${r.chapters} capítulos y ${r.parts} partes desde las Sesiones (como borrador).` : 'El libro ya tiene todos los capítulos y partes de las Sesiones.', { type: 'success' });
        await load();
      } catch (err) { reportError(err); }
      return;
    }
    if (a === 'libro') {
      await extras();
      const datos = await bookDialog(state.book, { members: state.members ?? [] });
      if (!datos) return;
      return run(() => libros.save(campaignId, { bookId, ...datos }), 'Libro guardado.');
    }
    if (a === 'enlace') {
      const url = `${location.origin}/leer/${state.book.publicId}`;
      navigator.clipboard?.writeText(url).then(() => toast('Enlace público copiado.', { type: 'success' }), () => toast(url));
    }
  });

  page.addEventListener('input', (e) => {
    const f = e.target.dataset.f;
    if (!f || !state.sel) return;
    if (f === 'text') { state.sel.text = e.target.value; marcarSucio(); refrescarPrevia(); }
    if (f === 'title') { state.sel.title = e.target.value; marcarSucio(); }
  });
  page.addEventListener('change', (e) => {
    if (e.target.matches('[data-e-sys]')) {
      const n = Number(e.target.value);
      e.target.value = '';
      if (n) {
        const v = VARIANTES_SISTEMA[n];
        insertar(`\n\n::: sistema${n > 1 ? ` ${n}` : ''} ${v.kicker}\n§Título del aviso\nNombre de la misión\nObjetivos\n[x] Objetivo cumplido.\nObjetivo pendiente.\n:::\n\n`);
      }
      return;
    }
    const f = e.target.dataset.f;
    if (!state.sel) return;
    if (f === 'where') {
      const [c, p] = e.target.value.split(':');
      state.sel.chapterId = Number(c);
      state.sel.partId = p ? Number(p) : null;
      marcarSucio();
    }
    if (f === 'ses') {
      state.sel.sessionIds = [...page.querySelectorAll('[data-f="ses"]:checked')].map((x) => Number(x.value));
      marcarSucio();
    }
  });
  const onKey = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && state.sel) { e.preventDefault(); guardar(); }
  };
  const onUnload = (e) => { if (state.dirty) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('keydown', onKey);
  window.addEventListener('beforeunload', onUnload);

  paint();
  load();
  return {
    beforeLeave: () => soltarCambios(),
    unmount() {
      alive = false;
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('beforeunload', onUnload);
    },
  };
}
