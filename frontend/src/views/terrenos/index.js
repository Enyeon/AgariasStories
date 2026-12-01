// Ruta /terrenos (y /terrenos/<personaje>): dos apartados.
//   · 🏡 Terrenos y negocios (AgSt 1.65): los de tu personaje, con el mismo mercado que la Tienda
//     (createShopService). Comprar, construir o reponer piden estar en el lugar; mirar cuentas,
//     cambiar precios o sacar dinero de la bolsa se hace desde aquí.
//   · 🛡️ Alianzas (AgSt 1.73; antes en la página de la campaña): grupos, Alianzas, inventarios
//     compartidos, terrenos y obras, población, acontecimientos y la bandeja del DM.
// /alianzas/<campaña> abre directamente las Alianzas de una campaña.
import { shortName } from '../../domain/names.js';
import '../shop/fonts/fonts.css';
import '../shop/shop.css';
import './terrenos.css';
import { html, raw, setHtml } from '../../ui/dom.js';
import { toast as notify } from '../../ui/feedback.js';
import { createShopService } from '../../services/shop.js';
import { h, replace } from '../shop/dom.js';
import { renderEstate } from '../shop/estate-panels.js';
import { mountAlianzasHub } from '../alianzas-hub.js';

const COPY_RE = /^cp_([^_]+)_/;

export async function mountTerrenos(container, { services }, characterId = null, { view = 'terrenos', campaignId = null } = {}) {
  const page = document.createElement('section');
  page.className = 'page page--shop page--terrenos';
  container.append(page);

  const st = { view: view === 'alianzas' ? 'alianzas' : 'terrenos', campaignId };
  const campaigns = () => services.homebrew.memberships();

  setHtml(page, html`
    <div class="terr-tabs" role="tablist" aria-label="Apartado">
      <button type="button" role="tab" class="terr-tab" data-view="terrenos">🏡 Terrenos y negocios</button>
      <button type="button" role="tab" class="terr-tab" data-view="alianzas">🛡️ Alianzas</button>
    </div>
    <div data-pane="terrenos"></div>
    <div data-pane="alianzas" hidden></div>`);
  const paneT = page.querySelector('[data-pane="terrenos"]');
  const paneA = page.querySelector('[data-pane="alianzas"]');

  // ── 🏡 Terrenos y negocios ──
  let service = null;
  let terrenosStarted = false;
  let off = () => {};
  let stopWatching = () => {};

  async function startTerrenos() {
    terrenosStarted = true;
    setHtml(paneT, html`<div class="loading" role="status"><span class="spinner"></span> Buscando las escrituras…</div>`);
    try {
      service = await createShopService({ characters: services.characters, homebrew: services.homebrew }).init(characterId);
    } catch (err) {
      console.error('[terrenos] No se pudo abrir', err);
      setHtml(paneT, html`<div class="empty-state"><h1>No se pudieron abrir tus terrenos</h1><p>${err?.userMessage ?? 'Revisa la conexión e inténtalo de nuevo.'}</p><a class="btn btn--primary" href="/" data-link>Volver</a></div>`);
      return;
    }
    if (!service.state.characters.length) {
      setHtml(paneT, html`<div class="empty-state"><h1>🏡 Terrenos</h1><p>Los terrenos y negocios son de un personaje: crea o importa uno.${campaigns().length ? ' Las Alianzas de tus campañas están en «🛡️ Alianzas».' : ''}</p><a class="btn btn--primary" href="/" data-link>Crear o importar un personaje</a></div>`);
      return;
    }
    const toast = (text, kind = 'info') => notify(text, { type: kind });
    const root = h('div', { class: 'shop-root terrenos-root' });
    const head = h('header', { class: 'terrenos-head' });
    const body = h('div', { class: 'estate terrenos-body' });
    replace(paneT, root);
    root.append(head, body);

    const renderHead = () => {
      const s = service.state;
      const pick = h('select', { class: 'sort-select', 'aria-label': 'Personaje' },
        s.characters.map((c) => h('option', { value: c.id, selected: c.id === s.characterId, title: c.name }, shortName(c.name, 40))));
      pick.addEventListener('change', async () => {
        await service.selectCharacter(pick.value);
        syncUrl();
      });
      const loc = service.location;
      replace(head,
        h('div', {}, h('h1', {}, '🏡 Terrenos y negocios'),
          h('p', { class: 'small muted' }, `${service.market.name} · día ${service.clock.day}${loc ? ` · estás en ${loc.icon ?? '📍'} ${loc.name}` : ''}`)),
        h('div', { class: 'talk-controls' }, pick,
          h('a', { class: 'btn btn-sm', href: `/tienda/${encodeURIComponent(s.characterId ?? '')}`, 'data-link': '' }, '🛒 Ir a la Tienda (viajar)')),
        h('p', { class: 'small muted terrenos-hint' }, 'Para comprar un terreno, alquilar un local, construir o llevar mercancía tienes que estar allí: viaja desde la Tienda. En Lord 100, cada piso donde el DM lo permite tiene su vendedor de terrenos en la zona más poblada; tu Alianza también puede comprar allí con su Tesoro (y construir desde «🛡️ Alianzas»).'));
    };

    let panel = null;
    const renderAll = () => {
      renderHead();
      if (panel) panel.render();
      else panel = renderEstate(body, root, service, { toast });
    };
    renderAll();
    off = service.subscribe((_, change) => {
      if (change?.type === 'estate') return; // el panel ya se volvió a pintar
      renderAll();
    });
    stopWatching = service.watchCharacter();
    syncUrl();
  }

  // ── 🛡️ Alianzas ──
  let hub = null;
  function defaultCampaign() {
    const list = campaigns();
    if (st.campaignId && list.some((m) => m.id === st.campaignId)) return st.campaignId;
    const fromPc = COPY_RE.exec(service?.state.characterId ?? characterId ?? '')?.[1];
    if (fromPc && list.some((m) => m.id === fromPc)) return fromPc;
    return list[0]?.id ?? null;
  }

  function showAlianzas() {
    hub?.unmount();
    hub = null;
    const list = campaigns();
    st.campaignId = defaultCampaign();
    if (!st.campaignId) {
      setHtml(paneA, html`<div class="empty-state"><h1>🛡️ Alianzas</h1><p>Las Alianzas son de las campañas: únete a una (o créala) y el DM podrá formarla.</p><a class="btn btn--primary" href="/campanas" data-link>Ir a Campañas</a></div>`);
      syncUrl();
      return;
    }
    const me = list.find((m) => m.id === st.campaignId);
    setHtml(paneA, html`<header class="terr-al-head">
        <div><h1>🛡️ Alianzas</h1><p class="small muted">Grupos, Alianzas, inventarios compartidos, terrenos y obras, población y acontecimientos. ${me?.role === 'dm' ? 'Los grupos se asignan en Campaña → Personajes.' : ''}</p></div>
        <div class="row">
          ${list.length > 1 ? html`<label class="small">Campaña <select class="select select--sm" data-campaign aria-label="Campaña">${list.map((m) => html`<option value="${m.id}" ${m.id === st.campaignId ? raw('selected') : ''}>${shortName(m.name ?? 'Campaña', 40)}${m.role === 'dm' ? ' (DM)' : ''}</option>`)}</select></label>`
            : html`<span class="badge">${shortName(me?.name ?? 'Campaña', 40)}${me?.role === 'dm' ? ' · DM' : ''}</span>`}
          <button type="button" class="btn btn--ghost btn--sm" data-al-reload>↻ Actualizar</button>
          <a class="btn btn--ghost btn--sm" href="/campanas/${st.campaignId}" data-link>🏰 Ver la campaña</a>
        </div></header><div data-al-hub></div>`);
    hub = mountAlianzasHub(paneA.querySelector('[data-al-hub]'), { services, campaignId: st.campaignId });
    syncUrl();
  }

  paneA.addEventListener('change', (e) => {
    const sel = e.target.closest('[data-campaign]');
    if (sel) { st.campaignId = sel.value; showAlianzas(); }
  });
  paneA.addEventListener('click', (e) => {
    if (e.target.closest('[data-al-reload]')) hub?.reload();
  });

  function syncUrl() {
    const pc = service?.state.characterId ?? characterId;
    let path;
    if (st.view === 'alianzas') path = st.campaignId ? `/alianzas/${encodeURIComponent(st.campaignId)}` : '/alianzas';
    else path = pc ? `/terrenos/${encodeURIComponent(pc)}` : '/terrenos';
    if (location.pathname !== path) history.replaceState(history.state, '', path);
  }

  function show(view) {
    st.view = view;
    for (const b of page.querySelectorAll('.terr-tab')) {
      const on = b.dataset.view === view;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-selected', String(on));
    }
    paneT.hidden = view !== 'terrenos';
    paneA.hidden = view !== 'alianzas';
    if (view === 'terrenos' && !terrenosStarted) startTerrenos();
    else if (view === 'alianzas' && !hub) showAlianzas();
    else syncUrl();
  }
  page.querySelector('.terr-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-view]');
    if (b) show(b.dataset.view);
  });
  show(st.view);

  return { unmount: () => { off(); stopWatching(); hub?.unmount(); } };
}
