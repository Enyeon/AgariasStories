// Lector de libros (AgSt 2.70): interfaz propia, separada de las Sesiones.
// Índice lateral, tipografía ajustable, progreso y marcadores (en este
// dispositivo), navegación entre capítulos, personajes y lugares del Mundo, y
// descarga en EPUB o para imprimir/PDF.

import './libros.css';
import { html, setHtml, formatDate } from '../../ui/dom.js';
import { toast, reportError } from '../../ui/feedback.js';
import { createLibros, lector, claveLibro, PREFS_LECTOR } from '../../services/libros.js';
import { ordenLectura, porcentaje, arbolIndice } from '../../domain/libros/orden.js';
import { minutosDeLectura, imagenesDe } from '../../domain/libros/bloques.js';
import { crearEpub } from '../../domain/libros/epub.js';
import { WORLD_KINDS } from '../../domain/campaign-world.js';
import { bloquesHtml, encabezadoHtml, portadaHtml, cargarImagenes, numCapitulo, numParte } from './render.js';

/** `ref` = { campaignId, bookId } o { publicId } (enlace público). */
export function mountLector(container, ctx, ref) {
  const { homebrew, play } = ctx.services;
  const libros = createLibros({ homebrew });
  const clave = claveLibro(ref);
  const publico = Boolean(ref.publicId);
  const page = document.createElement('section');
  page.className = 'lib-reader-page';
  container.append(page);
  document.body.classList.add('lib-reading');

  const state = {
    book: null, orden: [], error: null,
    i: -1, // -1 = portada
    section: null, cargando: false,
    panel: window.matchMedia?.('(min-width: 1000px)').matches ? 'indice' : null,
    ajustes: false, prefs: lector.prefs(),
    mundo: null, roster: null,
  };
  let alive = true;
  const cache = new Map();

  // ── datos ─────────────────────────────────────────────────────────────

  async function load() {
    try {
      state.book = publico ? await libros.publicGet(ref.publicId) : await libros.get(ref.campaignId, ref.bookId);
      state.orden = ordenLectura(state.book);
      const p = lector.progreso(clave);
      const i = p ? state.orden.findIndex((x) => x.section.sectionId === p.sectionId) : -1;
      if (i >= 0) await ir(i, { offset: p.offset ?? 0 });
      else paint();
    } catch (err) {
      state.error = err;
      paint();
    }
  }

  const traerSeccion = (sid) => {
    if (!cache.has(sid)) {
      cache.set(sid, (publico ? libros.publicSection(ref.publicId, sid) : libros.section(ref.campaignId, ref.bookId, sid))
        .catch((err) => { cache.delete(sid); throw err; }));
    }
    return cache.get(sid);
  };

  async function ir(i, { offset = 0 } = {}) {
    if (i < 0 || i >= state.orden.length) { state.i = -1; state.section = null; paint(); window.scrollTo({ top: 0 }); return; }
    state.i = i;
    state.cargando = true;
    paint();
    try {
      state.section = await traerSeccion(state.orden[i].section.sectionId);
    } catch (err) {
      state.section = null;
      reportError(err, 'No se pudo abrir la sección.');
    }
    state.cargando = false;
    if (!alive) return;
    paint();
    // Al terminar de dibujar: volver a donde se estaba leyendo.
    requestAnimationFrame(() => {
      const main = page.querySelector('.lib-read');
      if (!main) return;
      const top = main.getBoundingClientRect().top + window.scrollY - 70;
      const alto = Math.max(0, main.scrollHeight - window.innerHeight * 0.6);
      window.scrollTo({ top: top + alto * offset });
      guardarProgreso();
    });
    // La siguiente sección se pide antes de que haga falta.
    const sig = state.orden[i + 1];
    if (sig) traerSeccion(sig.section.sectionId).catch(() => null);
    if (state.panel === 'personajes') cargarMundo();
  }

  function offsetActual() {
    const main = page.querySelector('.lib-read');
    if (!main || state.i < 0) return 0;
    const top = main.getBoundingClientRect().top + window.scrollY - 70;
    const alto = Math.max(1, main.scrollHeight - window.innerHeight * 0.6);
    return Math.max(0, Math.min(1, (window.scrollY - top) / alto));
  }

  function guardarProgreso() {
    if (state.i < 0 || !state.orden[state.i]) return;
    const offset = offsetActual();
    const pct = porcentaje(state.orden, state.i, offset);
    lector.guardarProgreso(clave, { sectionId: state.orden[state.i].section.sectionId, offset, pct });
    const bar = page.querySelector('.lib-bar__prog i');
    if (bar) bar.style.width = `${Math.round(pct * 100)}%`;
    const txt = page.querySelector('[data-lib-pct]');
    if (txt) txt.textContent = `${Math.round(pct * 100)} %`;
  }

  async function cargarMundo() {
    if (publico || state.mundo) return;
    try {
      const [w, r] = await Promise.all([play.world(ref.campaignId), play.roster(ref.campaignId).catch(() => null)]);
      state.mundo = w.entries ?? [];
      state.roster = r?.characters ?? [];
    } catch { state.mundo = []; state.roster = []; }
    if (alive) paint();
  }

  // ── vista ─────────────────────────────────────────────────────────────

  function barra() {
    const pct = state.i >= 0 ? porcentaje(state.orden, state.i, 0) : 0;
    const back = publico ? '/' : `/biblioteca/${ref.campaignId}`;
    return html`<header class="lib-bar">
      <a class="lib-bar__btn" href="${back}" data-link title="${publico ? 'Stories of Agarias' : 'Volver a la Biblioteca'}" aria-label="Volver">←</a>
      <button type="button" class="lib-bar__btn ${state.panel ? 'is-on' : ''}" data-r="panel" data-toggle="1" aria-label="Índice" title="Índice" aria-expanded="${Boolean(state.panel)}">☰</button>
      <div class="lib-bar__title"><strong>${state.book?.title ?? 'Libro'}</strong>${state.i >= 0 ? html`<span class="muted">${numCapitulo(state.orden[state.i].chapter)} · ${state.orden[state.i].chapter.title}</span>` : ''}</div>
      <span class="lib-bar__pct muted small" data-lib-pct>${state.i >= 0 ? `${Math.round(pct * 100)} %` : ''}</span>
      ${state.i >= 0 ? html`<button type="button" class="lib-bar__btn" data-r="marcar" aria-label="Añadir marcador aquí" title="Añadir marcador aquí">🔖</button>` : ''}
      <button type="button" class="lib-bar__btn ${state.ajustes ? 'is-on' : ''}" data-r="ajustes" aria-label="Letra y tema" title="Letra y tema" aria-expanded="${state.ajustes}">Aa</button>
      ${state.book?.canEdit && !publico ? html`<a class="lib-bar__btn" href="/libros/${ref.campaignId}/${ref.bookId}/editar" data-link title="Escribir" aria-label="Escribir">✎</a>` : ''}
      <span class="lib-bar__prog" aria-hidden="true"><i style="width:${Math.round(pct * 100)}%"></i></span>
      ${state.ajustes ? ajustes() : ''}
    </header>`;
  }

  function ajustes() {
    const p = state.prefs;
    const radios = (name, opts) => html`<div class="lib-seg" role="radiogroup">${Object.entries(opts).map(([k, l]) => html`<button type="button" role="radio" aria-checked="${p[name] === k}" class="${p[name] === k ? 'is-on' : ''}" data-r="pref" data-k="${name}" data-v="${k}">${l}</button>`)}</div>`;
    return html`<div class="lib-ajustes" role="dialog" aria-label="Letra y tema">
      <div class="lib-ajustes__row"><span>Tamaño</span><div class="lib-seg"><button type="button" data-r="size" data-d="-1" aria-label="Letra más pequeña">A−</button><span class="lib-ajustes__n">${p.tamano}</span><button type="button" data-r="size" data-d="1" aria-label="Letra más grande">A+</button></div></div>
      <div class="lib-ajustes__row"><span>Tema</span>${radios('tema', PREFS_LECTOR.temas)}</div>
      <div class="lib-ajustes__row"><span>Letra</span>${radios('letra', PREFS_LECTOR.letras)}</div>
      <div class="lib-ajustes__row"><span>Ancho</span>${radios('ancho', PREFS_LECTOR.anchos)}</div>
      <div class="lib-ajustes__row"><span>Descargar</span><div class="lib-seg"><button type="button" data-r="epub">📘 EPUB</button><button type="button" data-r="imprimir">🖨 Imprimir / PDF</button></div></div>
    </div>`;
  }

  function panel() {
    if (!state.panel || !state.book) return '';
    const tabs = [['indice', 'Índice'], ['marcadores', 'Marcadores'], ...(publico ? [] : [['personajes', 'Personajes y lugares']])];
    return html`<aside class="lib-toc" aria-label="Índice del libro">
      <div class="lib-toc__tabs" role="tablist">${tabs.map(([k, l]) => html`<button type="button" role="tab" aria-selected="${state.panel === k}" class="${state.panel === k ? 'is-on' : ''}" data-r="panel" data-p="${k}">${l}</button>`)}
        <button type="button" class="lib-toc__close" data-r="panel" data-p="" aria-label="Cerrar">×</button></div>
      ${state.panel === 'indice' ? indice() : state.panel === 'marcadores' ? marcadores() : personajes()}
    </aside>`;
  }

  function indice() {
    const arbol = arbolIndice(state.book, state.orden);
    const leido = (i) => (state.i >= 0 && i < state.i ? 'is-read' : i === state.i ? 'is-here' : '');
    const item = (s) => html`<li><button type="button" class="lib-toc__sec ${leido(s.i)}" data-r="ir" data-i="${s.i}">${s.title || 'Sin título'}</button></li>`;
    return html`<nav class="lib-toc__body">
      <button type="button" class="lib-toc__sec lib-toc__cover ${state.i < 0 ? 'is-here' : ''}" data-r="ir" data-i="-1">Portada</button>
      ${arbol.length ? html`<ol class="lib-toc__caps">${arbol.map((c) => html`<li class="lib-toc__cap">
        <p class="lib-toc__capname"><span class="eyebrow">${numCapitulo(c)}</span> ${c.title}${c.status === 'borrador' ? html` <span class="badge">Borrador</span>` : ''}</p>
        ${c.sections.length ? html`<ol>${c.sections.map(item)}</ol>` : ''}
        ${c.parts.map((p) => html`<p class="lib-toc__part">${numParte(p)} · ${p.title}</p>${p.sections.length ? html`<ol>${p.sections.map(item)}</ol>` : ''}`)}
      </li>`)}</ol>` : html`<p class="muted small">Todavía no hay capítulos publicados.</p>`}
    </nav>`;
  }

  function marcadores() {
    const list = lector.marcadores(clave);
    return html`<div class="lib-toc__body">
      ${list.length ? html`<ul class="lib-marks" role="list">${list.map((m, k) => html`<li>
        <button type="button" class="lib-toc__sec" data-r="marca" data-k="${k}"><strong>${m.label}</strong><span class="muted small">${m.chapter} · ${formatDate(m.at)}</span></button>
        <button type="button" class="icon-btn icon-btn--danger" data-r="desmarcar" data-k="${k}" aria-label="Quitar marcador">×</button></li>`)}</ul>`
        : html`<p class="muted small">Sin marcadores. Toca 🔖 mientras lees para guardar el punto exacto. Se guardan en este dispositivo.</p>`}
    </div>`;
  }

  function personajes() {
    if (state.mundo == null) { cargarMundo(); return html`<p class="muted small lib-toc__body">Cargando…</p>`; }
    const actual = state.orden[state.i]?.chapter ?? state.book.chapters?.[0];
    const refs = actual?.refs ?? [];
    const entradas = refs.map((r) => {
      if (r.startsWith('pc:')) {
        const pc = state.roster.find((p) => p.pcId === r.slice(3));
        return pc ? { icon: '🧝', title: pc.summary?.name ?? 'PJ', sub: [pc.summary?.race, pc.summary?.classes].filter(Boolean).join(' · ') } : null;
      }
      const w = state.mundo.find((e) => e.entryId === r.replace(/^w:/, ''));
      return w ? { icon: WORLD_KINDS[w.kind]?.icon ?? '📌', title: w.title, sub: w.data?.role || WORLD_KINDS[w.kind]?.label, text: w.data?.summary } : null;
    }).filter(Boolean);
    return html`<div class="lib-toc__body">
      <p class="eyebrow">${actual ? `${numCapitulo(actual)} · ${actual.title}` : ''}</p>
      ${entradas.length ? html`<ul class="lib-dram" role="list">${entradas.map((e) => html`<li><span class="lib-dram__icon" aria-hidden="true">${e.icon}</span><div><strong>${e.title}</strong>${e.sub ? html`<span class="muted small">${e.sub}</span>` : ''}${e.text ? html`<p class="small">${e.text}</p>` : ''}</div></li>`)}</ul>`
        : html`<p class="muted small">Este capítulo no tiene personajes ni lugares asociados (o todavía no los descubriste en el Mundo).</p>`}
      <a class="small" href="/campanas/${ref.campaignId}?tab=mundo" data-link>Abrir el Mundo de la campaña ›</a>
    </div>`;
  }

  function portada() {
    const b = state.book;
    const p = lector.progreso(clave);
    const caps = b.chapters ?? [];
    const total = state.orden.reduce((a, x) => a + (x.section.words || 0), 0);
    return html`<div class="lib-portada">
      ${portadaHtml(b)}
      <div class="lib-portada__info">
        ${b.campaign ? html`<p class="eyebrow">${b.campaign}</p>` : ''}
        <h1 class="lib-portada__title">${b.title}</h1>
        ${b.subtitle ? html`<p class="lib-portada__sub">${b.subtitle}</p>` : ''}
        ${b.synopsis ? html`<p class="lib-portada__syn">${b.synopsis}</p>` : ''}
        <p class="muted small">${caps.length} capítulo${caps.length === 1 ? '' : 's'}${total ? ` · unos ${minutosDeLectura(total)} min de lectura` : ''}</p>
        <div class="row">
          ${state.orden.length ? html`<button type="button" class="btn btn--primary" data-r="ir" data-i="${p ? Math.max(0, state.orden.findIndex((x) => x.section.sectionId === p.sectionId)) : 0}">${p ? `Continuar (${Math.round((p.pct ?? 0) * 100)} %)` : 'Empezar a leer'}</button>`
            : html`<p class="muted">${b.canEdit ? 'Todavía no hay secciones. Escribe la primera desde ✎.' : 'Todavía no hay capítulos publicados.'}</p>`}
          ${p ? html`<button type="button" class="btn btn--ghost" data-r="ir" data-i="0">Desde el principio</button>` : ''}
        </div>
        ${caps.length ? html`<ol class="lib-portada__caps">${caps.map((c) => {
          const i = state.orden.findIndex((x) => x.chapter.chapterId === c.chapterId);
          return html`<li><button type="button" class="link-btn" data-r="ir" data-i="${i}" ${i < 0 ? 'disabled' : ''}><span class="eyebrow">${numCapitulo(c)}</span> ${c.title}</button>${c.status === 'borrador' ? html` <span class="badge">Borrador</span>` : ''}</li>`;
        })}</ol>` : ''}
      </div>
    </div>`;
  }

  function seccion() {
    const x = state.orden[state.i];
    const s = state.section;
    const prev = state.orden[state.i - 1];
    const next = state.orden[state.i + 1];
    const capCover = x.abreCapitulo && x.chapter.cover?.imageId;
    return html`<article class="lib-art">
      ${capCover ? html`<figure class="lib-fig lib-fig--cap"><div class="lib-fig__img is-loading" data-lib-img="${x.chapter.cover.imageId}" role="img" aria-label="Ilustración del capítulo"></div>${x.chapter.cover.credit ? html`<figcaption><span class="lib-fig__credit">${x.chapter.cover.credit}</span></figcaption>` : ''}</figure>` : ''}
      ${encabezadoHtml(x)}
      ${x.chapter.status === 'borrador' ? html`<p class="callout callout--accent small">✎ Capítulo en borrador: sólo lo ven el DM y los escritores.</p>` : ''}
      ${s?.title || x.section.title ? html`<h2 class="lib-art__title">${s?.title ?? x.section.title}</h2>` : ''}
      ${state.cargando || !s ? html`<p class="muted">Cargando…</p>` : html`<div class="lib-art__body">${bloquesHtml(s.blocks, { editor: state.book.canEdit })}</div>`}
      ${s?.sessions?.length && !publico ? html`<aside class="lib-archivo"><span aria-hidden="true">📜</span> <span>Lo que pasó en la mesa:</span>
        ${s.sessions.map((ss) => html`<a href="/campanas/${ref.campaignId}?tab=sesiones" data-link class="chip">Sesión ${ss.sessionId}${ss.title ? `: ${ss.title}` : ''}</a>`)}</aside>` : ''}
      <nav class="lib-nav" aria-label="Navegación entre secciones">
        <button type="button" class="btn btn--ghost" data-r="ir" data-i="${state.i - 1}">← ${prev ? (prev.section.title || 'Anterior') : 'Portada'}</button>
        ${next ? html`<button type="button" class="btn btn--primary" data-r="ir" data-i="${state.i + 1}">${next.abreCapitulo ? `${numCapitulo(next.chapter)} →` : `${next.section.title || 'Siguiente'} →`}</button>`
          : html`<span class="lib-fin">❦ Fin de lo escrito hasta ahora</span>`}
      </nav>
    </article>`;
  }

  function paint() {
    if (!alive) return;
    const p = state.prefs;
    page.className = `lib-reader-page lib-tema--${p.tema} lib-letra--${p.letra} lib-ancho--${p.ancho} ${state.panel ? 'has-panel' : ''}`;
    page.style.setProperty('--lib-size', `${p.tamano}px`);
    if (state.error) {
      setHtml(page, html`<div class="lib-msg empty-state"><h1>No se pudo abrir el libro</h1><p>${state.error.userMessage ?? 'Inténtalo de nuevo.'}</p><a class="btn btn--primary" href="${publico ? '/' : '/biblioteca'}" data-link>Volver</a></div>`);
      return;
    }
    if (!state.book) { setHtml(page, html`<div class="lib-msg loading" role="status"><span class="spinner"></span> Abriendo el libro…</div>`); return; }
    setHtml(page, html`${barra()}<div class="lib-layout">${panel()}<main class="lib-read" tabindex="-1">${state.i < 0 ? portada() : seccion()}</main></div>
      <div class="lib-print" aria-hidden="true"></div>`);
    cargarImagenes(page, libros, ref);
    page.querySelector('.lib-toc__sec.is-here')?.scrollIntoView({ block: 'nearest' });
  }

  // ── descargas ─────────────────────────────────────────────────────────

  async function todasLasSecciones() {
    const out = [];
    for (const x of state.orden) out.push({ ...x, data: await traerSeccion(x.section.sectionId) });
    return out;
  }

  async function imprimir() {
    toast('Preparando el libro para imprimir…');
    try {
      const todo = await todasLasSecciones();
      const cont = page.querySelector('.lib-print');
      setHtml(cont, html`<div class="lib-print__cover">${portadaHtml(state.book)}${state.book.synopsis ? html`<p>${state.book.synopsis}</p>` : ''}</div>
        ${todo.map((x) => html`<section class="lib-print__sec ${x.abreCapitulo ? 'is-cap' : ''}">${encabezadoHtml(x)}${x.data.title ? html`<h2 class="lib-art__title">${x.data.title}</h2>` : ''}${bloquesHtml(x.data.blocks, { editor: false })}</section>`)}`);
      cargarImagenes(cont, libros, ref);
      await new Promise((r) => setTimeout(r, 800));
      document.body.classList.add('lib-printing');
      window.print();
    } catch (err) {
      reportError(err, 'No se pudo preparar la impresión.');
    } finally {
      document.body.classList.remove('lib-printing');
    }
  }

  async function epub() {
    toast('Armando el EPUB…');
    try {
      const todo = await todasLasSecciones();
      const ids = new Set(todo.flatMap((x) => imagenesDe(x.data.blocks)));
      for (const c of state.book.chapters ?? []) if (c.cover?.imageId) ids.add(c.cover.imageId);
      const imagenes = new Map();
      for (const iid of ids) { const img = await libros.image(ref, iid); if (img?.data) imagenes.set(iid, img.data); }
      const portada = state.book.cover?.imageId ? (await libros.image(ref, state.book.cover.imageId))?.data ?? null : null;
      const capitulos = [];
      for (const x of todo) {
        let cap = capitulos.at(-1);
        if (!cap || cap.chapter.chapterId !== x.chapter.chapterId) { cap = { chapter: x.chapter, sections: [] }; capitulos.push(cap); }
        cap.sections.push({ title: x.data.title, blocks: x.data.blocks, part: x.part });
      }
      const bytes = crearEpub({ libro: { title: state.book.title, subtitle: state.book.subtitle, synopsis: state.book.synopsis, campaign: state.book.campaign }, capitulos, imagenes, portada, id: `agarias-${clave}` });
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/epub+zip' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${state.book.title.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'libro'}.epub`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (err) {
      reportError(err, 'No se pudo armar el EPUB.');
    }
  }

  // ── eventos ───────────────────────────────────────────────────────────

  page.addEventListener('click', (e) => {
    const b = e.target.closest('[data-r]');
    if (!b) return;
    const r = b.dataset.r;
    if (r === 'ir') {
      guardarProgreso();
      if (!window.matchMedia?.('(min-width: 1000px)').matches) state.panel = null;
      ir(Number(b.dataset.i));
    } else if (r === 'panel') {
      state.panel = b.dataset.toggle ? (state.panel ? null : 'indice') : (b.dataset.p || null);
      paint();
    } else if (r === 'ajustes') {
      state.ajustes = !state.ajustes;
      paint();
    } else if (r === 'size' || r === 'pref') {
      const p = { ...state.prefs };
      if (r === 'size') p.tamano = Math.min(PREFS_LECTOR.tamano.max, Math.max(PREFS_LECTOR.tamano.min, p.tamano + Number(b.dataset.d)));
      else p[b.dataset.k] = b.dataset.v;
      const off = offsetActual();
      state.prefs = p;
      lector.guardarPrefs(p);
      paint();
      if (state.i >= 0) requestAnimationFrame(() => { const main = page.querySelector('.lib-read'); if (main) window.scrollTo({ top: main.getBoundingClientRect().top + window.scrollY - 70 + Math.max(0, main.scrollHeight - window.innerHeight * 0.6) * off }); });
    } else if (r === 'marcar') {
      const x = state.orden[state.i];
      const list = lector.marcadores(clave);
      const off = offsetActual();
      list.unshift({ sectionId: x.section.sectionId, offset: off, label: `${x.section.title || 'Sección'} · ${Math.round(off * 100)} %`, chapter: `${numCapitulo(x.chapter)}`, at: new Date().toISOString() });
      lector.guardarMarcadores(clave, list);
      toast('Marcador guardado en este dispositivo.', { type: 'success' });
      if (state.panel === 'marcadores') paint();
    } else if (r === 'marca') {
      const m = lector.marcadores(clave)[Number(b.dataset.k)];
      const i = m ? state.orden.findIndex((x) => x.section.sectionId === m.sectionId) : -1;
      if (i >= 0) ir(i, { offset: m.offset });
      else toast('Esa sección ya no existe.', { type: 'warning' });
    } else if (r === 'desmarcar') {
      const list = lector.marcadores(clave);
      list.splice(Number(b.dataset.k), 1);
      lector.guardarMarcadores(clave, list);
      paint();
    } else if (r === 'epub') {
      epub();
    } else if (r === 'imprimir') {
      imprimir();
    }
  });

  let t = null;
  const onScroll = () => { clearTimeout(t); t = setTimeout(guardarProgreso, 400); };
  const onKey = (e) => {
    if (e.target.closest?.('input, textarea, select, [contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'ArrowRight' && state.i < state.orden.length - 1) { guardarProgreso(); ir(state.i + 1); }
    else if (e.key === 'ArrowLeft' && state.i >= 0) { guardarProgreso(); ir(state.i - 1); }
    else if (e.key === 'Escape' && (state.ajustes || state.panel)) {
      state.ajustes = false;
      if (!window.matchMedia?.('(min-width: 1000px)').matches) state.panel = null;
      paint();
    }
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('keydown', onKey);

  paint();
  load();
  return {
    unmount() {
      alive = false;
      guardarProgreso();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('keydown', onKey);
      document.body.classList.remove('lib-reading', 'lib-printing');
    },
  };
}
