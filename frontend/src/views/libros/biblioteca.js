// Biblioteca de Agarias (AgSt 2.70): un estante por campaña con sus libros.
// Es una sección propia (no está dentro de Sesiones): el archivo original de
// las sesiones sigue en Campaña → Sesiones, y desde aquí sólo se enlaza.

import './libros.css';
import { html, setHtml } from '../../ui/dom.js';
import { toast, reportError } from '../../ui/feedback.js';
import { hasSupabase } from '../../services/api.js';
import { createLibros, lector, claveLibro } from '../../services/libros.js';
import { minutosDeLectura } from '../../domain/libros/bloques.js';
import { portadaHtml, cargarImagenes } from './render.js';
import { bookDialog, VISIBILIDAD } from './dialogos.js';

export function mountBiblioteca(container, ctx, soloCampana = null) {
  const { homebrew, play } = ctx.services;
  const libros = createLibros({ homebrew });
  const page = document.createElement('section');
  page.className = 'page lib-page';
  container.append(page);
  const state = { porCampana: new Map(), errores: new Map(), cargando: true };
  let alive = true;

  const campanas = () => homebrew.memberships().filter((m) => !soloCampana || m.id === soloCampana);

  async function load() {
    state.cargando = true;
    paint();
    await Promise.all(campanas().map(async (m) => {
      try {
        const res = await libros.list(m.id);
        state.porCampana.set(m.id, res.books ?? []);
        state.errores.delete(m.id);
      } catch (err) {
        state.errores.set(m.id, err.userMessage ?? 'No se pudieron cargar los libros.');
      }
    }));
    state.cargando = false;
    if (alive) paint();
  }

  function tarjeta(m, b) {
    const ref = { campaignId: m.id, bookId: b.bookId };
    const prog = lector.progreso(claveLibro(ref));
    return html`<li class="lib-shelf__book">
      <a class="lib-shelf__cover" href="/libros/${m.id}/${b.bookId}" data-link aria-label="Leer ${b.title}">${portadaHtml(b, { small: true })}</a>
      <div class="lib-shelf__info">
        <strong class="lib-shelf__title">${b.title}</strong>
        <span class="muted small">${b.chapters} capítulo${b.chapters === 1 ? '' : 's'}${b.words ? ` · ${minutosDeLectura(b.words)} min de lectura` : ''}</span>
        ${b.canEdit ? html`<span class="badge lib-vis">${VISIBILIDAD[b.visibility]?.icon} ${VISIBILIDAD[b.visibility]?.label}</span>` : ''}
        ${prog?.pct != null ? html`<span class="lib-shelf__prog" title="Leído en este dispositivo"><i style="width:${Math.round(prog.pct * 100)}%"></i></span>` : ''}
        <div class="row lib-shelf__acts">
          <a class="btn btn--primary btn--sm" href="/libros/${m.id}/${b.bookId}" data-link>${prog ? 'Continuar' : 'Leer'}</a>
          ${b.canEdit ? html`<a class="btn btn--ghost btn--sm" href="/libros/${m.id}/${b.bookId}/editar" data-link>✎ Escribir</a>` : ''}
        </div>
      </div>
    </li>`;
  }

  function estante(m) {
    const list = state.porCampana.get(m.id);
    const err = state.errores.get(m.id);
    const dm = m.role === 'dm';
    return html`<section class="lib-shelf">
      <header class="lib-shelf__head">
        <div><p class="eyebrow">Campaña</p><h2 class="lib-shelf__name">${m.name || 'Campaña'}</h2></div>
        <div class="row">
          <a class="btn btn--ghost btn--sm" href="/campanas/${m.id}?tab=sesiones" data-link title="El registro original del DM, tal como pasó en la mesa">📜 Archivo de sesiones</a>
          ${dm ? html`<button type="button" class="btn btn--primary btn--sm" data-lib="nuevo" data-c="${m.id}">＋ Nuevo libro</button>` : ''}
        </div>
      </header>
      ${err ? html`<p class="callout callout--warning small">${err}</p>`
        : !list ? html`<p class="muted small">Cargando…</p>`
          : list.length ? html`<ul class="lib-shelf__books" role="list">${list.map((b) => tarjeta(m, b))}</ul>`
            : html`<p class="muted lib-shelf__empty">${dm ? 'Todavía no hay libros. Crea uno para contar la campaña como una novela: capítulos, escenas, diálogos e ilustraciones.' : 'Todavía no hay libros publicados en esta campaña.'}</p>`}
    </section>`;
  }

  function paint() {
    if (!alive) return;
    const cs = campanas();
    setHtml(page, html`
      <header class="lib-hero">
        <p class="eyebrow">Stories of Agarias</p>
        <h1 class="lib-hero__title">📚 Biblioteca de Agarias</h1>
        <p class="lib-hero__sub">Las historias de vuestras campañas, contadas como libros. Lo que pasó en la mesa sigue intacto en el archivo de sesiones de cada campaña.</p>
      </header>
      ${!hasSupabase() ? html`<div class="callout callout--warning"><p>La Biblioteca necesita el servidor de las campañas, que no está configurado en esta instalación.</p></div>`
        : !cs.length ? html`<div class="empty-state"><h2>No participas en ninguna campaña en este dispositivo</h2><p>Los libros son de cada campaña. Entra a una desde <a href="/campanas" data-link>Campañas</a> (enlace de invitación o tu enlace personal).</p></div>`
          : cs.map(estante)}`);
    const ref = (el) => {
      const a = el.closest('.lib-shelf__book')?.querySelector('a[href^="/libros/"]')?.getAttribute('href')?.split('/');
      return a ? { campaignId: a[2], bookId: a[3] } : null;
    };
    for (const cover of page.querySelectorAll('.lib-shelf__cover')) {
      const r = ref(cover);
      if (r) cargarImagenes(cover, libros, r);
    }
  }

  page.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-lib]');
    if (!btn) return;
    if (btn.dataset.lib === 'nuevo') {
      const cid = btn.dataset.c;
      let members = [];
      try { members = ((await play.roster(cid)).members ?? []).filter((x) => x.status === 'activo' && x.memberId); } catch { /* sin lista: sin escritores */ }
      const datos = await bookDialog(null, { members });
      if (!datos) return;
      try {
        const res = await libros.save(cid, datos);
        toast('Libro creado. Empieza por su primer capítulo.', { type: 'success' });
        ctx.navigate(`/libros/${cid}/${res.bookId}/editar`);
      } catch (err) {
        reportError(err, 'No se pudo crear el libro.');
      }
    }
  });

  load();
  return { unmount: () => { alive = false; } };
}
