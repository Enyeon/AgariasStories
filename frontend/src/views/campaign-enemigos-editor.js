// Editor de enemigos y selector de habilidades (AgSt 2.42).
//
// El editor trabaja sobre una COPIA del enemigo: «Aplicar» devuelve la copia
// editada y «Cancelar» no cambia nada. Las habilidades que se agregan son
// copias adaptadas (domain/enemigos/habilidades.js): la biblioteca y las
// habilidades del DM nunca se modifican desde aquí.

import { html, setHtml, raw } from '../ui/dom.js';
import { confirmDialog, openDialog, toast } from '../ui/feedback.js';

const SECCIONES = [['rasgos', 'Rasgos'], ['acciones', 'Acciones'], ['reacciones', 'Reacciones'], ['legendarias', 'Acciones legendarias']];
const SECCION_LABEL = { rasgos: 'Rasgo', acciones: 'Acción', reacciones: 'Reacción', legendarias: 'Acción legendaria' };
const ALCANCE_LABEL = { global: 'Global', linaje: 'De linaje', exclusiva: 'Exclusiva', dm: 'Del DM' };
const clone = (o) => JSON.parse(JSON.stringify(o));
const LIMITE = 40;

export function alcanceBadge(alcance, linaje = null) {
  const cls = { global: 'badge--success', linaje: 'badge--accent', exclusiva: 'badge--warning', dm: 'badge--gold' }[alcance] ?? '';
  return html`<span class="badge ${cls}" title="${alcance === 'linaje' && linaje ? `Propia del tipo ${linaje}` : ''}">${ALCANCE_LABEL[alcance] ?? alcance}${alcance === 'linaje' && linaje ? `: ${linaje}` : ''}</span>`;
}

/** Formulario de una habilidad del DM. Devuelve { nombre, seccion, texto } o undefined. */
export function formHabilidad({ titulo = 'Nueva habilidad', inicial = {} } = {}) {
  return openDialog({
    title: titulo,
    size: 'md',
    render(body, close) {
      setHtml(body, html`<form class="stack" data-form>
        <label class="field"><span class="field__label">Nombre</span><input class="input" name="nombre" maxlength="80" required value="${inicial.nombre ?? ''}"></label>
        <label class="field"><span class="field__label">Tipo</span><select class="select" name="seccion">
          ${SECCIONES.map(([v]) => html`<option value="${v}" ${(inicial.seccion ?? 'rasgos') === v ? raw('selected') : ''}>${SECCION_LABEL[v]}</option>`)}</select></label>
        <label class="field"><span class="field__label">Texto</span><textarea class="textarea" name="texto" rows="7" maxlength="4000" required>${inicial.texto ?? ''}</textarea></label>
        <p class="small muted">Se guarda en esta campaña y sólo la ves tú. Las habilidades del Manual de monstruos no cambian.</p>
        <div class="row"><button class="btn btn--primary" type="submit">Guardar</button></div>
      </form>`);
      body.querySelector('[data-form]').addEventListener('submit', (ev) => {
        ev.preventDefault();
        const f = new FormData(ev.target);
        close({ nombre: String(f.get('nombre')).trim(), seccion: String(f.get('seccion')), texto: String(f.get('texto')).trim() });
      });
    },
  });
}

/**
 * Selector de habilidades: biblioteca (m.biblioteca) + las del DM (mias).
 * Devuelve { seccion, item } con la copia adaptada al enemigo, o undefined.
 */
export function elegirHabilidad({ m, enemigo, mias = [], traerMia }) {
  const st = { texto: '', alcance: 'todos', seccion: 'todas' };
  return openDialog({
    title: `Agregar habilidad a ${enemigo.nombre}`,
    size: 'lg',
    render(body, close) {
      const lista = () => {
        const propias = mias.filter((h) => (st.alcance === 'todos' || st.alcance === 'dm')
          && (st.seccion === 'todas' || h.summary?.seccion === st.seccion)
          && (!st.texto || h.title.toLowerCase().includes(st.texto.toLowerCase())));
        const lib = st.alcance === 'dm' ? [] : m.buscar(m.biblioteca, { texto: st.texto, alcance: st.alcance, seccion: st.seccion });
        return { propias, lib };
      };
      const pintar = () => {
        const { propias, lib } = lista();
        setHtml(body.querySelector('[data-res]'), html`
          ${propias.length ? html`<h3 class="en-sub">Tus habilidades</h3>${propias.map((h) => html`<div class="en-hab">
            <div><strong>${h.title}</strong> ${alcanceBadge('dm')} <span class="badge">${SECCION_LABEL[h.summary?.seccion] ?? ''}</span></div>
            <button type="button" class="btn btn--ghost btn--sm" data-mia="${h.entryId}">＋ Agregar</button></div>`)}` : ''}
          ${lib.length ? html`<h3 class="en-sub">Biblioteca (${lib.length})</h3>${lib.slice(0, LIMITE).map((h) => html`<div class="en-hab">
            <div><strong>${h.nombre}</strong> ${alcanceBadge(h.alcance, h.linaje)} <span class="badge">${SECCION_LABEL[h.seccion]}</span>
              <p class="small muted">${h.criaturas.slice(0, 4).map((c) => c.nombre).join(', ')}${h.criaturas.length > 4 ? ` y ${h.criaturas.length - 4} más` : ''}</p>
              <p class="small en-hab__texto">${h.texto}</p></div>
            <button type="button" class="btn btn--ghost btn--sm" data-lib="${h.id}">＋ Agregar</button></div>`)}
            ${lib.length > LIMITE ? html`<p class="small muted">Se muestran ${LIMITE}: escribe para filtrar.</p>` : ''}` : ''}
          ${!propias.length && !lib.length ? html`<p class="muted">Ninguna habilidad coincide.</p>` : ''}`);
      };
      setHtml(body, html`<div class="stack">
        <div class="en-gen__opts">
          <label class="field"><span class="field__label">Buscar</span><input class="input" type="search" data-q placeholder="Nombre, texto o criatura…"></label>
          <label class="field"><span class="field__label">Alcance</span><select class="select" data-alc>
            <option value="todos">Todos</option><option value="global">Global</option><option value="linaje">De linaje</option><option value="exclusiva">Exclusiva</option><option value="dm">Del DM</option></select></label>
          <label class="field"><span class="field__label">Tipo</span><select class="select" data-sec>
            <option value="todas">Todos</option>${SECCIONES.map(([v]) => html`<option value="${v}">${SECCION_LABEL[v]}</option>`)}</select></label>
        </div>
        <p class="small muted">Se agrega una copia adaptada: los nombres pasan a «la criatura» y la CD, el ataque y el daño se ajustan a este enemigo (estimación). Puedes editarla después.</p>
        <div data-res class="en-hab-lista"></div></div>`);
      body.querySelector('[data-q]').addEventListener('input', (e) => { st.texto = e.target.value; pintar(); });
      body.querySelector('[data-alc]').addEventListener('change', (e) => { st.alcance = e.target.value; pintar(); });
      body.querySelector('[data-sec]').addEventListener('change', (e) => { st.seccion = e.target.value; pintar(); });
      body.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-lib], [data-mia]');
        if (!b) return;
        if (b.dataset.lib) {
          const h = m.biblioteca.find((x) => x.id === b.dataset.lib);
          const aviso = m.advertencia(h, enemigo);
          if (aviso && !(await confirmDialog({ title: 'No es una habilidad global', message: `${aviso}\n\n¿Agregarla igual?`, confirmLabel: 'Agregar igual' }))) return;
          const fuente = m.bestiario.find((c) => c.id === h.fuente) ?? null;
          close({ seccion: h.seccion, item: m.adaptar(h, enemigo, fuente) });
        } else {
          const hab = await traerMia(b.dataset.mia);
          if (!hab) return;
          close({ seccion: hab.seccion, item: m.adaptar({ ...hab, id: `dm:${b.dataset.mia}` }, enemigo, null) });
        }
      });
      pintar();
    },
  });
}

/**
 * Editor completo de un enemigo. Devuelve la copia editada o undefined.
 * onGuardarHabilidad(item, seccion): guarda una habilidad del enemigo como propia del DM.
 */
export function abrirEditor({ enemigo, m, mias = [], traerMia, onGuardarHabilidad }) {
  const e = clone(enemigo);
  const est = { tocado: false };
  return openDialog({
    title: `Editar · ${enemigo.nombre}`,
    size: 'xl',
    guard: { isDirty: () => est.tocado },
    render(body, close) {
      const leer = () => {
        const f = body.querySelector('[data-form]');
        const n = (s) => Number(f.elements[s]?.value);
        e.nombre = String(f.elements.nombre.value).trim().slice(0, 120) || e.nombre;
        if (Number.isInteger(n('ca')) && n('ca') >= 1 && n('ca') <= 40) e.ca = n('ca');
        if (Number.isInteger(n('pg')) && n('pg') >= 1 && n('pg') <= 9999) e.pg = n('pg');
        if (f.elements.iniciativa.value !== '' && Number.isInteger(n('iniciativa'))) e.iniciativa = Math.max(-10, Math.min(30, n('iniciativa')));
        e.notas = String(f.elements.notas.value).trim().slice(0, 1000) || undefined;
        for (const [sec] of SECCIONES) {
          (e[sec] ?? []).forEach((r, i) => {
            const nom = f.querySelector(`[data-n="${sec}:${i}"]`);
            const txt = f.querySelector(`[data-t="${sec}:${i}"]`);
            if (nom) r.nombre = nom.value.trim().slice(0, 80) || r.nombre;
            if (txt) r.texto = txt.value.trim().slice(0, 4000) || r.texto;
          });
        }
      };
      const pintar = () => {
        setHtml(body, html`<form class="stack en-editor" data-form>
          <div class="en-gen__opts">
            <label class="field"><span class="field__label">Nombre</span><input class="input" name="nombre" maxlength="120" value="${e.nombre}"></label>
            <label class="field"><span class="field__label">CA</span><input class="input" type="number" name="ca" min="1" max="40" value="${e.ca}"></label>
            <label class="field"><span class="field__label">PG</span><input class="input" type="number" name="pg" min="1" max="9999" value="${e.pg}"></label>
            <label class="field"><span class="field__label">Iniciativa</span><input class="input" type="number" name="iniciativa" min="-10" max="30" value="${Number.isFinite(e.iniciativa) ? e.iniciativa : ''}"></label>
          </div>
          <label class="field"><span class="field__label">Notas del DM</span><textarea class="textarea" name="notas" rows="2" maxlength="1000">${e.notas ?? ''}</textarea></label>
          ${SECCIONES.map(([sec, titulo]) => html`<section class="en-editor__sec">
            <h3 class="en-sub">${titulo} (${(e[sec] ?? []).length})</h3>
            ${(e[sec] ?? []).map((r, i) => html`<div class="en-editor__hab ${r.ajuste ? 'mon-item--ajuste' : ''}">
              <div class="en-editor__hab-head">
                <input class="input" data-n="${sec}:${i}" maxlength="80" value="${r.nombre}" aria-label="Nombre de la habilidad">
                ${r.habilidad ? alcanceBadge(r.habilidad.alcance) : ''}
                <button type="button" class="btn btn--ghost btn--sm" data-ed="mia" data-sec="${sec}" data-i="${i}" title="Guardar como habilidad tuya en esta campaña">💾 Como mía</button>
                <button type="button" class="icon-btn" data-ed="quitar" data-sec="${sec}" data-i="${i}" aria-label="Quitar ${r.nombre}">🗑</button>
              </div>
              <textarea class="textarea" data-t="${sec}:${i}" rows="3" maxlength="4000" aria-label="Texto de ${r.nombre}">${r.texto}</textarea>
              ${r.nota ? html`<p class="small muted">${r.nota}</p>` : ''}
            </div>`)}
          </section>`)}
          ${(e.legendarias ?? []).length ? html`<label class="field"><span class="field__label">Introducción de las acciones legendarias</span>
            <textarea class="textarea" name="legIntro" rows="2" maxlength="600">${e.legendariasIntro ?? ''}</textarea></label>` : ''}
          <div class="row">
            <button type="button" class="btn btn--ghost" data-ed="agregar">＋ Agregar habilidad</button>
            <button type="submit" class="btn btn--primary">Aplicar cambios</button>
          </div>
        </form>`);
      };
      body.addEventListener('input', () => { est.tocado = true; });
      body.addEventListener('click', async (ev) => {
        const b = ev.target.closest('[data-ed]');
        if (!b) return;
        leer();
        if (b.dataset.ed !== 'mia') est.tocado = true;
        const sec = b.dataset.sec;
        const i = Number(b.dataset.i);
        if (b.dataset.ed === 'quitar') {
          e[sec].splice(i, 1);
          if (!e[sec].length) delete e[sec];
          pintar();
        } else if (b.dataset.ed === 'agregar') {
          const r = await elegirHabilidad({ m, enemigo: e, mias, traerMia });
          if (!r) return;
          e[r.seccion] = [...(e[r.seccion] ?? []), r.item];
          if (r.seccion === 'legendarias' && !e.legendariasIntro) {
            e.legendariasIntro = 'Puede realizar 3 acciones legendarias, solo una a la vez y al final del turno de otra criatura. Recupera las acciones legendarias gastadas al principio de su turno.';
          }
          pintar();
        } else if (b.dataset.ed === 'mia') {
          await onGuardarHabilidad?.(e[sec][i], sec);
        }
      });
      body.addEventListener('submit', (ev) => {
        ev.preventDefault();
        leer();
        const li = body.querySelector('[name="legIntro"]');
        if (li) e.legendariasIntro = li.value.trim().slice(0, 600) || e.legendariasIntro;
        if (!(e.ajustes ?? []).includes('Editado por el DM.')) e.ajustes = [...(e.ajustes ?? []), 'Editado por el DM.'];
        close(e);
      });
      pintar();
    },
  }).then((r) => {
    if (r) toast('Cambios aplicados. Recuerda guardarlo.', { type: 'success' });
    return r;
  });
}
