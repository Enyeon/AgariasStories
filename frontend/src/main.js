import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/sheet.css';
import './styles/alignment.css';
import './styles/mobile.css';

import { createRouter } from './ui/router.js';
import { reportError } from './ui/feedback.js';
import { installCharCounters } from './ui/char-counter.js';
import { createCharacterService } from './services/characters.js';
import { requestPersistentStorage } from './services/local-store.js';
import { mountLibrary } from './views/library.js';
import { mountEditor } from './views/editor.js';
import { mountShared } from './views/shared.js';
import { mountReference } from './views/reference.js';
import { mountGuiaPj } from './views/guia-pj.js';
import { mountAbout } from './views/about.js';
import { mountNotFound } from './views/not-found.js';
import { mountHomebrew } from './views/homebrew.js';
import { mountCampaigns, mountJoin } from './views/campaigns.js';
import { createCampaignPlay } from './services/campaign-play.js';
import { createAlianzas } from './services/alianzas.js';
// La Tienda se carga sólo al entrar (catálogo y simulación no pesan en el resto).
const mountShop = async (...args) => (await import('./views/shop/index.js')).mountShop(...args);
// Los Oficios (minijuegos de rol) también se cargan sólo al entrar.
const mountOficios = async (...args) => (await import('./views/oficios/index.js')).mountOficios(...args);
// AgSt 2.40: el Manual de monstruos (bestiario de ~700 KB) también se carga al entrar.
const mountMonstruos = async (...args) => (await import('./views/monstruos/index.js')).mountMonstruos(...args);
// AgSt 2.70: Biblioteca de Agarias (estante, lector y escritorio de los libros).
const mountBiblioteca = async (...args) => (await import('./views/libros/biblioteca.js')).mountBiblioteca(...args);
const mountLector = async (...args) => (await import('./views/libros/lector.js')).mountLector(...args);
const mountEditorLibro = async (...args) => (await import('./views/libros/editor.js')).mountEditorLibro(...args);
const mountTerrenos = async (...args) => (await import('./views/terrenos/index.js')).mountTerrenos(...args);
import { homebrew } from './services/homebrew.js';
import { supportLinks } from './config/support.js';

// Las copias de los PJ en las campañas se guardan como personajes (id cp_…) y
// se sincronizan con la campaña al guardar (ver services/campaign-play.js).
let play = null;
const characters = createCharacterService({
  pcRemote: { get: (...a) => play.pcRemote.get(...a), save: (...a) => play.pcRemote.save(...a) },
});
play = createCampaignPlay({ homebrew, characters });
const alianzas = createAlianzas({ homebrew, characters });
const services = { characters, homebrew, play, alianzas };
// El Homebrew guardado en el dispositivo se instala antes de abrir cualquier
// ficha; las campañas se actualizan después en segundo plano.
homebrew.init();
const container = document.getElementById('main');

const router = createRouter({
  container,
  routes: [
    { name: 'home', pattern: /^\/$/, view: (el) => mountLibrary(el, ctx) },
    { name: 'home', pattern: /^\/editar\/([\w-]{1,64})$/, view: (el, [id]) => mountEditor(el, ctx, id) },
    { name: 'home', pattern: /^\/personaje\/([\w-]{1,64})$/, view: (el, [id]) => mountShared(el, ctx, id) },
    { name: 'shop', pattern: /^\/tienda$/, view: (el) => mountShop(el, ctx) },
    { name: 'shop', pattern: /^\/tienda\/([\w-]{1,64})$/, view: (el, [id]) => mountShop(el, ctx, id) },
    { name: 'oficios', pattern: /^\/oficios$/, view: (el) => mountOficios(el, ctx) },
    { name: 'oficios', pattern: /^\/oficios\/([a-z]{2,24})$/, view: (el, [id]) => mountOficios(el, ctx, id) },
    { name: 'terrenos', pattern: /^\/terrenos$/, view: (el) => mountTerrenos(el, ctx) },
    { name: 'terrenos', pattern: /^\/terrenos\/([\w-]{1,64})$/, view: (el, [id]) => mountTerrenos(el, ctx, id) },
    // AgSt 1.73: las Alianzas de una campaña, dentro de Terrenos.
    { name: 'terrenos', pattern: /^\/alianzas$/, view: (el) => mountTerrenos(el, ctx, null, { view: 'alianzas' }) },
    { name: 'terrenos', pattern: /^\/alianzas\/([\w-]{1,64})$/, view: (el, [cid]) => mountTerrenos(el, ctx, null, { view: 'alianzas', campaignId: cid }) },
    // 2.68: «Bestiario» (antes «Monstruos»); /monstruos sigue funcionando para los enlaces viejos.
    { name: 'monstruos', pattern: /^\/(?:monstruos|bestiario)$/, view: (el) => mountMonstruos(el, ctx) },
    { name: 'monstruos', pattern: /^\/(?:monstruos|bestiario)\/([a-z0-9-]{1,64})$/, view: (el, [id]) => mountMonstruos(el, ctx, id) },
    { name: 'reference', pattern: /^\/referencia$/, view: (el) => mountReference(el, ctx) },
    { name: 'home', pattern: /^\/guia-pj$/, view: (el) => mountGuiaPj(el, ctx) },
    { name: 'homebrew', pattern: /^\/homebrew$/, view: (el) => mountHomebrew(el, ctx) },
    { name: 'homebrew', pattern: /^\/homebrew\/([a-z0-9-]{1,40})$/, view: (el, [id]) => mountHomebrew(el, ctx, id) },
    { name: 'campaigns', pattern: /^\/campanas$/, view: (el) => mountCampaigns(el, ctx) },
    { name: 'campaigns', pattern: /^\/campanas\/([a-z0-9]{4,40})$/, view: (el, [id]) => mountCampaigns(el, ctx, id) },
    { name: 'biblioteca', pattern: /^\/biblioteca$/, view: (el) => mountBiblioteca(el, ctx) },
    { name: 'biblioteca', pattern: /^\/biblioteca\/([a-z0-9]{4,40})$/, view: (el, [cid]) => mountBiblioteca(el, ctx, cid) },
    { name: 'biblioteca', pattern: /^\/libros\/([a-z0-9]{4,40})\/([a-z0-9]{6,24})$/, view: (el, [cid, bid]) => mountLector(el, ctx, { campaignId: cid, bookId: bid }) },
    { name: 'biblioteca', pattern: /^\/libros\/([a-z0-9]{4,40})\/([a-z0-9]{6,24})\/editar$/, view: (el, [cid, bid]) => mountEditorLibro(el, ctx, cid, bid) },
    { name: 'biblioteca', pattern: /^\/leer\/([A-Za-z0-9_-]{16,40})$/, view: (el, [pid]) => mountLector(el, ctx, { publicId: pid }) },
    { name: 'campaigns', pattern: /^\/unirse$/, view: (el) => mountJoin(el, ctx) },
    { name: 'about', pattern: /^\/acerca$/, view: (el) => mountAbout(el, ctx) },
  ],
  notFound: (el) => mountNotFound(el, ctx),
  onNavigate(_path, route) {
    for (const link of document.querySelectorAll('[data-nav]')) {
      const active = link.dataset.nav === (route?.name ?? '');
      link.classList.toggle('is-active', active);
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
  },
});

const ctx = { services, navigate: (path, opts) => router.navigate(path, opts) };

window.addEventListener('unhandledrejection', (e) => {
  reportError(e.reason);
});

// Botón «Apoyar» (Ko-fi u otra plataforma), sólo si está configurado (src/config/support.js).
const [support] = supportLinks();
const supportLink = document.querySelector('[data-support]');
if (support && supportLink) {
  supportLink.href = support.url;
  supportLink.querySelector('.app-nav__icon').textContent = support.icon;
  supportLink.title = `Apoya Stories of Agarias en ${support.label} (voluntario: la página es gratis)`;
  supportLink.hidden = false;
}

requestPersistentStorage();
installCharCounters();
router.start();
if (homebrew.available() && homebrew.memberships().length) {
  homebrew.refreshAll().catch(() => { /* sin conexión: se usa la copia guardada */ });
}
