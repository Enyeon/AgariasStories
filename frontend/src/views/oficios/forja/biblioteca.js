// Forja · 📚 Biblioteca (AgSt 1.99): moldes, planos, recetas especiales y
// descubrimientos, en una pestaña compacta de la propia Forja. Y la mesa de
// fabricación del diseño (arrastrar materiales a las partes; en el móvil,
// tocar el material y después la parte).
import { html } from '../../../ui/dom.js';
import { formatCp } from '../../../domain/money.js';
import { RANGOS } from '../../../domain/oficios/core/maestria.js';
import { FORMAS, MATERIALES, formaDe, materialesPara, NOMBRE_CALIDAD, CALIDADES_MAT } from '../../../domain/oficios/forja/datos.js';
import { existenciasMaterial } from '../../../domain/oficios/forja/proyecto.js';
import RASGOS from '../../../data/oficios/forja-rasgos.json';
import {
  MOLDES, PLANOS, RAREZAS_MOLDE, CATEGORIAS_MOLDE, moldesDe, planosEnInventario, planoDef, rangoPlano, desgasteDe,
  cdReparar, costeReparar, pistas, nombreMaterialMolde, MOLDES_CFG,
} from '../../../domain/oficios/forja/moldes.js';

const rareza = (id) => RAREZAS_MOLDE[id] ?? RAREZAS_MOLDE.comun;
const chipRareza = (id) => html`<span class="badge forja-rar" data-c="${rareza(id).color}">${rareza(id).nombre}</span>`;
const nombreForma = (id) => formaDe(id)?.nombre ?? id;
const barra = (dur, max) => html`<span class="forja-dur ${dur === 0 ? 'is-0' : dur < max / 4 ? 'is-low' : ''}" title="Durabilidad ${dur}/${max}"><i><b data-i="${Math.round((dur / Math.max(1, max)) * 100)}"></b></i> ${dur}/${max}</span>`;

/** Total de unidades de un material (bolsas + inventario). */
const total = (ch, m) => Object.values(existenciasMaterial(ch, m)).reduce((t, n) => t + n, 0);

// ── Mesa de fabricación ────────────────────────────────────────────────

/**
 * Las partes del diseño como huecos de una mesa y la bandeja con los
 * materiales que tiene el PJ. `sel` = material elegido para tocar un hueco.
 */
export function mesaFabricacion({ ch, partes, sel = null, fundir = false, rasgos = [] }) {
  const tipos = new Set(partes.filter((p) => p.activa).map((p) => p.tipo));
  const bandeja = MATERIALES.filter((m) => [...tipos].some((t) => materialesPara(t).includes(m)) && total(ch, m) > 0);
  const selMat = MATERIALES.find((m) => m.id === sel) ?? null;
  return html`<section class="card forja-q forja-mesa">
    <h3>🛠️ Mesa de fabricación</h3>
    <p class="muted"><small>Arrastra un material de la bandeja a su parte (en el móvil: tócalo y luego toca la parte). También puedes elegirlo en la lista de cada parte.</small></p>
    <ul class="forja-mesa__slots" role="list">${partes.map((p) => {
      const ex = p.material ? existenciasMaterial(ch, p.material) : null;
      const tiene = ex ? CALIDADES_MAT.filter((k) => ex[k]).map((k) => `${ex[k]} ${NOMBRE_CALIDAD[k].toLowerCase()}`).join(', ') : '';
      const vale = selMat && materialesPara(p.tipo).includes(selMat);
      return html`<li class="forja-slot ${p.activa ? '' : 'is-off'} ${vale ? 'is-target' : ''} ${selMat && !vale ? 'is-no' : ''}" data-slot="${p.id}" data-tipo="${p.tipo}">
        <div class="forja-slot__head"><b>${p.opcional ? html`<label class="check"><input type="checkbox" data-opc="${p.id}" ${p.activa ? 'checked' : ''}> ${p.nombre}</label>` : p.nombre}</b> <span class="badge">×${p.n}</span>
          ${fundir && p.tipo === 'metal' ? html`<span class="badge forja-fund" title="Esta parte se funde en el molde">🧱 se funde</span>` : ''}</div>
        <div class="forja-slot__mat">${p.material ? html`<span class="forja-slot__icon" aria-hidden="true">${iconoMaterial(p.material)}</span> <span>${p.material.nombre}${p.material.pc ? html` <small class="muted">+${p.material.pc} PC</small>` : ''}</span>` : html`<span class="muted">Vacío</span>`}</div>
        <small class="${tiene || p.material?.compra ? 'muted' : 'ofi-warn'}">${tiene ? `Tienes ${tiene}` : p.material?.compra ? 'No tienes: se compra en la forja (1,5 × su valor)' : 'No tienes este material'}</small>
        <select class="select select--sm" data-mat="${p.id}" aria-label="Material de ${p.nombre}">${materialesPara(p.tipo).map((m) => html`<option value="${m.id}" ${p.material?.id === m.id ? 'selected' : ''}>${m.nombre}${m.pc ? ` (+${m.pc} PC)` : ''}</option>`)}</select>
      </li>`;
    })}</ul>
    ${rasgos.length ? html`<div class="forja-rasgos" role="list" aria-label="Rasgos del material">${rasgos.map((r) => html`<span role="listitem" class="forja-rasgo ${r.tipo === 'defecto' ? 'is-def' : ''}"><b>${r.tipo === 'defecto' ? '⚠️' : '✦'} ${r.nombre}</b> ${r.texto}</span>`)}</div>
      <p class="muted"><small>Los rasgos salen del material principal (la primera parte) y la ficha los aplica sola mientras llevas el objeto equipado.</small></p>` : ''}
    <h4 class="forja-mesa__tit">🎒 Tus materiales <small class="muted">(✦ = tiene rasgos: tócalo para verlos)</small></h4>
    ${bandeja.length ? html`<div class="forja-bandeja" role="list">${bandeja.map((m) => html`<button type="button" role="listitem" class="forja-matchip ${sel === m.id ? 'is-sel' : ''}" draggable="true" data-matchip="${m.id}" aria-pressed="${sel === m.id}" title="${[m.texto ?? '', ...(RASGOS.materiales[m.id] ?? []).map((r) => `${r.tipo === 'defecto' ? '⚠' : '✦'} ${r.nombre} (${r.aplica}): ${r.texto}`)].filter(Boolean).join('\n')}">
        <span aria-hidden="true">${iconoMaterial(m)}</span> ${m.nombre}${RASGOS.materiales[m.id] ? html` <span aria-hidden="true">✦</span>` : ''} <small>${total(ch, m)}</small></button>`)}</div>`
      : html`<p class="muted"><small>No llevas materiales que sirvan para estas partes. Consíguelos en Minería, Leñador, Cantera o Caza, o deja que la forja compre lo básico.</small></p>`}
    ${selMat && RASGOS.materiales[selMat.id] ? html`<div class="forja-rasgos">${RASGOS.materiales[selMat.id].map((r) => html`<span class="forja-rasgo ${r.tipo === 'defecto' ? 'is-def' : ''}"><b>${r.tipo === 'defecto' ? '⚠️' : '✦'} ${r.nombre}</b> <small>(${r.aplica === 'todo' ? 'todo' : r.aplica === 'arma' ? 'en armas' : 'en armaduras'})</small> ${r.texto}</span>`)}</div>` : ''}
  </section>`;
}

const ICONO_TIPO = { metal: '⛓️', madera: '🪵', cuero: '🟫', cristal: '🔮', gema: '💎', hueso: '🦴', piedra: '🪨', arcilla: '🧱' };
const iconoMaterial = (m) => ICONO_TIPO[m.tipo] ?? '📦';

// ── Fundición ──────────────────────────────────────────────────────────

/** Elegir forjar a mano o fundir con molde (sólo si la forma lo admite). */
export function bloqueFundicion({ calc, ch }) {
  const f = calc?.fundicion;
  if (!f?.posible) return '';
  const mios = moldesDe(ch).filter((m) => f.sirven.includes(m.id));
  const cfg = MOLDES_CFG.fundicion;
  return html`<section class="card forja-q forja-fundir">
    <h3>🧱 ¿Forjar a mano o fundir con molde?</h3>
    <div class="forja-tipos">
      <button type="button" class="chip-toggle ${f.activa ? '' : 'is-on'}" data-fundir="no" aria-pressed="${!f.activa}" ${f.obligatoria ? 'disabled title="Esta receta sólo se hace con su molde"' : ''}>🔨 A mano</button>
      <button type="button" class="chip-toggle ${f.activa ? 'is-on' : ''}" data-fundir="si" aria-pressed="${f.activa}">🧱 Fundir con molde (${cfg.cd} CD · ×${cfg.tiempo} tiempo)</button>
    </div>
    ${mios.length ? html`<ul class="forja-moldes-mini">${mios.map((m) => html`<li>${m.def.nombre} ${barra(m.dur, m.max)} <small class="muted">· gasta ${desgasteDe(m.def)} por pieza</small></li>`)}</ul>`
      : html`<p class="${f.activa ? 'ofi-warn' : 'muted'}"><small>No tienes un molde que sirva (${f.sirven.map((id) => MOLDES.find((x) => x.id === id)?.nombre).join(', ')}). Cómpralo en la Casa de los Oficios o fabrícalo: escribe «molde de …» arriba.</small></p>`}
  </section>`;
}

// ── Biblioteca ─────────────────────────────────────────────────────────

export function vistaBiblioteca(app, pj, f) {
  const ch = app.state.character;
  const mios = moldesDe(ch);
  const papeles = planosEnInventario(ch);
  const sabidos = Object.keys(f.planos ?? {});
  const especiales = FORMAS.filter((x) => x.requiere && x.categoria !== 'molde');
  const filtro = app.ui.forjaBib ?? 'moldes';
  const secciones = [['moldes', `🧱 Moldes (${mios.length})`], ['planos', `📜 Planos (${sabidos.length}${papeles.length ? ` +${papeles.length}` : ''})`], ['recetas', `✨ Recetas especiales (${especiales.length})`], ['descubrimientos', `🔍 Descubrimientos (${f.descubrimientos.length})`]];
  return html`<div class="forja-bib">
    <div class="inv-filters" role="tablist" aria-label="Biblioteca">${secciones.map(([id, label]) => html`<button type="button" role="tab" class="chip-btn ${filtro === id ? 'is-on' : ''}" data-fbib="${id}" aria-selected="${filtro === id}">${label}</button>`)}</div>
    ${filtro === 'moldes' ? bibMoldes(app, pj, mios) : filtro === 'planos' ? bibPlanos(pj, f, papeles) : filtro === 'recetas' ? bibRecetas(f, especiales, mios) : bibDescubrimientos(f)}
  </div>`;
}

function bibMoldes(app, pj, mios) {
  const conozco = (def) => !def.plano || app.state.character.oficios?.estado?.forja?.planos?.[def.plano];
  return html`
    <section class="card"><h3>Tus moldes</h3>
      ${mios.length ? html`<ul class="forja-lista forja-moldes">${mios.map((m) => html`<li class="card forja-molde" data-c="${rareza(m.def.rareza).color}">
        <div><b>🧱 ${m.def.nombre}</b> ${chipRareza(m.def.rareza)}${m.mat ? html` <small class="muted">· ${nombreMaterialMolde(m.mat)}</small>` : ''}
          <br>${barra(m.dur, m.max)} <small class="muted">· gasta ${desgasteDe(m.def)} por pieza</small>
          <br><small class="muted">Sirve para: ${m.def.formas.map(nombreForma).join(', ')}.</small></div>
        <div class="row">
          <button type="button" class="btn btn--gold btn--sm" data-usar-molde="${m.def.formas[0]}" ${m.dur >= desgasteDe(m.def) ? '' : 'disabled'}>Usar</button>
          ${m.dur < m.max ? html`<button type="button" class="btn btn--ghost btn--sm" data-reparar="${m.index}" ${app.state.ctx.puede ? '' : 'disabled'} title="1 h · Destreza CD ${cdReparar(m.def)} · ${formatCp(costeReparar(m.def))} de material">🔧 Reparar (CD ${cdReparar(m.def)}, ${formatCp(costeReparar(m.def))})</button>` : ''}
        </div></li>`)}</ul>` : html`<p class="muted">Todavía no tienes moldes. Los comunes y poco comunes se compran en la Casa de los Oficios (🔨 Forja); todos se pueden fabricar.</p>`}
    </section>
    <section class="card"><h3>Catálogo de moldes</h3>
      ${Object.entries(CATEGORIAS_MOLDE).map(([cat, c]) => {
        const lista = MOLDES.filter((m) => m.categoria === cat);
        if (!lista.length) return '';
        return html`<h4>${c.icono} ${c.nombre}</h4><ul class="forja-cat">${lista.map((m) => {
          const tengo = mios.some((x) => x.id === m.id);
          return html`<li><span><b>${m.nombre}</b> ${chipRareza(m.rareza)} <small class="muted">· ${MOLDES_CFG.tamanos[m.tamano]}${m.tienda ? ' · se compra' : m.exclusivo ? ' · exclusivo' : ''}${tengo ? ' · ✅ lo tienes' : ''}</small><br><small class="muted">${m.texto}</small></span>
            <button type="button" class="btn btn--ghost btn--sm" data-forma="molde-${m.id}" data-ftab-ir="disenar" ${conozco(m) ? '' : 'disabled'} title="${conozco(m) ? 'Diseñar este molde' : `Necesitas el ${planoDef(m.plano)?.nombre}`}">${conozco(m) ? '🛠️ Fabricar' : '🔒 Plano'}</button></li>`;
        })}</ul>`;
      })}
      <p class="muted"><small>La durabilidad depende del material del molde: ${Object.entries(MOLDES_CFG.nombresMaterial).map(([k, n]) => `${n} ${MOLDES_CFG.durabilidad[k]}`).join(' · ')}. Sin durabilidad no se puede usar hasta repararlo.</small></p>
    </section>`;
}

function bibPlanos(pj, f, papeles) {
  const sabidos = PLANOS.filter((p) => f.planos?.[p.id]);
  const resto = PLANOS.filter((p) => !f.planos?.[p.id] && !papeles.some((x) => x.id === p.id));
  return html`
    ${papeles.length ? html`<section class="card"><h3>Planos sin estudiar</h3><ul class="forja-cat">${papeles.map((x) => {
      const min = rangoPlano(x.def);
      const ok = pj.rango.indice >= min;
      return html`<li><span><b>📜 ${x.def.nombre}</b> ${chipRareza(x.def.rareza)}<br><small class="muted">${x.def.texto}${min ? ` · pide rango ${RANGOS[min]?.nombre}` : ''}</small></span>
        <button type="button" class="btn btn--gold btn--sm" data-aprender-plano="${x.index}" ${ok ? '' : 'disabled'}>Estudiar (${MOLDES_CFG.aprender.horas} h)</button></li>`;
    })}</ul><p class="muted"><small>Al estudiarlo, el papel se consume y el conocimiento queda en tu PJ.</small></p></section>` : ''}
    <section class="card"><h3>Planos aprendidos</h3>
      ${sabidos.length ? html`<ul class="forja-cat">${sabidos.map((p) => html`<li><span><b>✅ ${p.nombre}</b> ${chipRareza(p.rareza)}<br><small class="muted">${p.texto} · ${f.planos[p.id].via === 'descubrimiento' ? 'lo descubriste' : f.planos[p.id].via === 'dm' ? 'te lo dio el DM' : 'lo estudiaste'} (día ${f.planos[p.id].dia})</small></span></li>`)}</ul>`
        : html`<p class="muted">Ninguno todavía. Lo común se hace sin plano; los planos desbloquean moldes y recetas especiales.</p>`}
    </section>
    <section class="card"><h3>Lo que aún no sabes</h3><ul class="forja-cat is-dim">${resto.map((p) => html`<li><span><b>🔒 ${p.nombre}</b> ${chipRareza(p.rareza)}<br><small class="muted">${p.texto}${p.tienda ? ' Se vende en la Casa de los Oficios.' : ''}</small></span></li>`)}</ul></section>`;
}

function bibRecetas(f, especiales, mios) {
  return html`<section class="card"><h3>Recetas especiales</h3>
    <p class="muted"><small>Piden un plano aprendido y su molde. Lo demás de la Forja no necesita plano.</small></p>
    <ul class="forja-cat">${especiales.map((x) => {
      const plano = planoDef(x.requiere.plano);
      const sabe = Boolean(f.planos?.[x.requiere.plano]);
      const molde = MOLDES.find((m) => m.id === x.requiere.molde);
      const tieneMolde = mios.some((m) => m.id === x.requiere.molde);
      return html`<li><span><b>${sabe ? '✨' : '🔒'} ${x.nombre}</b><br><small class="muted">${x.propiedad ?? ''}</small>
        <br><small>${sabe ? '✅' : '❌'} ${plano?.nombre ?? x.requiere.plano} · ${tieneMolde ? '✅' : '❌'} ${molde?.nombre ?? ''}</small></span>
        <button type="button" class="btn btn--ghost btn--sm" data-forma="${x.id}" data-ftab-ir="disenar" ${sabe ? '' : 'disabled'}>🛠️ Diseñar</button></li>`;
    })}</ul></section>`;
}

function bibDescubrimientos(f) {
  const ps = pistas(f);
  return html`<section class="card"><h3>Tus descubrimientos</h3>
    ${f.descubrimientos.length ? html`<ul class="forja-cat">${f.descubrimientos.map((x) => html`<li><span><b>${x.tipo === 'especial' ? '🌟' : '🔹'} ${x.nombre}</b><br><small class="muted">día ${x.dia} · calidad ${x.calidad}${x.plano ? ` · te enseñó «${planoDef(x.plano)?.nombre}»` : ''}</small></span></li>`)}</ul>`
      : html`<p class="muted">Cada forma que haces con un material nuevo queda registrada. Algunas combinaciones esconden algo más.</p>`}
    </section>
    ${ps.length ? html`<section class="card"><h3>Pistas</h3><ul class="forja-cat is-dim">${ps.map((x) => html`<li><span>❔ <i>${x.pista}</i></span></li>`)}</ul>
      <p class="muted"><small>Experimentar tiene riesgos: una obra fallida pierde material o calidad, como cualquier otra.</small></p></section>` : ''}`;
}
