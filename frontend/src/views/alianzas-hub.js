// Alianzas de una campaña, fuera de la página de la campaña (AgSt 1.73): se ven
// en «🏡 Terrenos → 🛡️ Alianzas». Monta el panel en modo «alianzas» (Alianzas,
// inventarios, terrenos, población, acontecimientos y bandeja del DM).
// Desde la 2.69 los grupos (con su fondo y su carreta) están sólo en
// Campaña → Personajes; sus datos no cambian.

import './campaigns.css';
import { html, setHtml } from '../ui/dom.js';
import { campaignCopyId } from '../services/characters.js';
import { parseDocument } from '../domain/validation.js';
import { createAlianzasPanel, createSharedStore } from './campaign-alianzas.js';

/** Monta las Alianzas de `campaignId` en `el`. → { reload, unmount } */
export function mountAlianzasHub(el, { services, campaignId: id }) {
    const { homebrew, play, characters, alianzas } = services;
    const state = { roster: null, error: null };
    let alive = true;

    const isDm = () => homebrew.membership(id)?.role === 'dm';
    const pcs = () => state.roster?.characters ?? [];
    const pcName = (pcId) => pcs().find((p) => p.pcId === pcId)?.summary?.name ?? 'PJ';

    /** Ficha de un PJ de la campaña, al día con el servidor (para elegir qué depositar). */
    async function loadCharacter(pcId) {
        const localId = campaignCopyId(id, pcId);
        await characters.refreshCopy(localId).catch(() => null);
        const local = await characters.open(localId).catch(() => null);
        if (local?.character) return local.character;
        const remote = await play.pcGet(id, pcId);
        return remote?.document ? parseDocument(remote.document).character : null;
    }

    const store = createSharedStore({ id, alianzas, onChange: () => { if (alive) panel.paint(); } });
    const panel = createAlianzasPanel({ id, alianzas, store, isDm, pcs, pcName, loadCharacter, modo: 'alianzas' });

    setHtml(el, html`<div class="camp-hub al-hub"><div data-al-slot></div></div>`);
    panel.mount(el.querySelector('[data-al-slot]'));

    async function reload() {
        try {
            await homebrew.refresh(id).catch(() => null);
            state.roster = await play.roster(id);
            state.error = null;
        } catch (err) {
            state.error = err;
        }
        if (!alive) return;
        if (store.loading) panel.paint();   // ya se está cargando: sólo faltaban los nombres
        else await store.load();
    }
    reload();

    return {
        reload,
        unmount: () => { alive = false; },
    };
}
