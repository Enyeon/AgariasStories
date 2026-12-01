// Ruta /terrenos (y /terrenos/<personaje>): tus terrenos, locales, obras,
// negocios y la bolsa de negocios con sus ganancias (AgSt 1.65).
//
// Usa el mismo mercado que la Tienda (createShopService): comprar terrenos,
// construir o reponer mercancía siguen pidiendo estar en el lugar; mirar las
// cuentas, cambiar precios o sacar dinero de la bolsa se hace desde aquí.
import { shortName } from '../../domain/names.js';
import '../shop/fonts/fonts.css';
import '../shop/shop.css';
import { html, setHtml } from '../../ui/dom.js';
import { toast as notify } from '../../ui/feedback.js';
import { createShopService } from '../../services/shop.js';
import { h, replace } from '../shop/dom.js';
import { renderEstate } from '../shop/estate-panels.js';

export async function mountTerrenos(container, { services }, characterId = null) {
  const page = document.createElement('section');
  page.className = 'page page--shop page--terrenos';
  container.append(page);
  setHtml(page, html`<div class="loading" role="status"><span class="spinner"></span> Buscando las escrituras…</div>`);

  let service;
  try {
    service = await createShopService({ characters: services.characters, homebrew: services.homebrew }).init(characterId);
  } catch (err) {
    console.error('[terrenos] No se pudo abrir', err);
    setHtml(page, html`<div class="empty-state"><h1>No se pudieron abrir tus terrenos</h1><p>${err?.userMessage ?? 'Revisa la conexión e inténtalo de nuevo.'}</p><a class="btn btn--primary" href="/" data-link>Volver</a></div>`);
    return null;
  }
  if (!service.state.characters.length) {
    setHtml(page, html`<div class="empty-state"><h1>🏡 Terrenos</h1><p>Los terrenos y negocios son de un personaje: crea o importa uno.</p><a class="btn btn--primary" href="/" data-link>Crear o importar un personaje</a></div>`);
    return null;
  }

  const toast = (text, kind = 'info') => notify(text, { type: kind });
  const root = h('div', { class: 'shop-root terrenos-root' });
  const head = h('header', { class: 'terrenos-head' });
  const body = h('div', { class: 'estate terrenos-body' });
  replace(page, root);
  root.append(head, body);

  const renderHead = () => {
    const s = service.state;
    const pick = h('select', { class: 'sort-select', 'aria-label': 'Personaje' },
      s.characters.map((c) => h('option', { value: c.id, selected: c.id === s.characterId, title: c.name }, shortName(c.name, 40))));
    pick.addEventListener('change', async () => {
      await service.selectCharacter(pick.value);
      history.replaceState({}, '', `/terrenos/${encodeURIComponent(pick.value)}`);
    });
    const loc = service.location;
    replace(head,
      h('div', {}, h('h1', {}, '🏡 Terrenos y negocios'),
        h('p', { class: 'small muted' }, `${service.market.name} · día ${service.clock.day}${loc ? ` · estás en ${loc.icon ?? '📍'} ${loc.name}` : ''}`)),
      h('div', { class: 'talk-controls' }, pick,
        h('a', { class: 'btn btn-sm', href: `/tienda/${encodeURIComponent(s.characterId ?? '')}`, 'data-link': '' }, '🛒 Ir a la Tienda (viajar)')),
      h('p', { class: 'small muted terrenos-hint' }, 'Para comprar un terreno, alquilar un local, construir o llevar mercancía tienes que estar allí: viaja desde la Tienda. En Lord 100, cada piso donde el DM lo permite tiene su vendedor de terrenos en la zona más poblada; tu Alianza también puede comprar allí con su Tesoro.'));
  };

  let panel = null;
  const renderAll = () => {
    renderHead();
    if (panel) panel.render();
    else panel = renderEstate(body, root, service, { toast });
  };
  renderAll();
  if (service.state.characterId && characterId !== service.state.characterId) history.replaceState({}, '', `/terrenos/${encodeURIComponent(service.state.characterId)}`);

  const off = service.subscribe((_, change) => {
    if (change?.type === 'estate') return; // el panel ya se volvió a pintar
    renderAll();
  });
  const stopWatching = service.watchCharacter();
  return { unmount: () => { off(); stopWatching(); } };
}
