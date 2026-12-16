// Forja · ⚙️ Armamentística (AgSt 2.47): armas de fuego, armaduras mecánicas,
// pólvora y cartuchos, y el Manual de armas de fuego.
//
//   🔫 Armas y armaduras  todo lo que se forja aquí, con lo que pide; «Diseñar»
//                         lo lleva a la mesa de diseño.
//   🧪 Polvorería         pólvora negra y blanca en el bol (minijuego: dosificar).
//   🔩 Cartuchería        las balas por categorías (minijuego: ensamblado).
//   📖 Manual             pólvoras, balas, calibres y cada arma.
import { html } from '../../../ui/dom.js';
import { FORMAS, nombreTipoParte } from '../../../domain/oficios/forja/datos.js';
import { GRUPOS, armaDeRef, textoMunicion, calibreDe, balaDe, puntaDe, PUNTAS, POLVORAS, polvoraDe } from '../../../domain/armas-fuego.js';
import { ARMERIA, planPolvora, planCartucho, recetaCartucho, cargasDe, bolesDe, oficioDe, textoInsumos } from '../../../domain/oficios/forja/armeria.js';
import { signo } from '../comun.js';

const SUBS = [['armas', '🔫 Armas y armaduras'], ['polvoreria', '🧪 Polvorería'], ['cartucheria', '🔩 Cartuchería'], ['manual', '📖 Manual']];
const RANGOS = ['Novato', 'Aprendiz', 'Oficial', 'Experto', 'Maestro', 'Gran maestro', 'Leyenda'];

export function vistaArmamentistica(app, pj) {
  const sub = app.ui.forjaArm ?? 'armas';
  return html`<div class="forja-arm">
    <section class="card forja-q forja-arm__intro">
      <h3>⚙️ Armamentística</h3>
      <p class="muted"><small>La parte de la Forja de las armas de fuego, las armaduras mecánicas y todo lo que lleva pólvora. Es el mismo oficio: tu rango y tu XP de la Forja valen aquí.</small></p>
      <div class="ofi-seg forja-arm__seg" role="tablist" aria-label="Armamentística">${SUBS.map(([id, label]) => html`<button type="button" role="tab" data-farm="${id}" aria-selected="${sub === id}">${label}</button>`)}</div>
    </section>
    ${sub === 'polvoreria' ? polvoreria(app, pj) : sub === 'cartucheria' ? cartucheria(app, pj) : sub === 'manual' ? html`<div class="card forja-arm__manual" data-af-manual></div>` : armas()}
  </div>`;
}

// ── 🔫 Armas y armaduras ───────────────────────────────────────────────

const ENERGIA = /energ|laser|plasma|rayo|antimateria/;
function fichaForma(f) {
  const a = armaDeRef(f.fuego);
  const raras = f.partes.filter((p) => /-(duro|raro|noble)$/.test(p.tipo));
  const datos = a ? `${a.dano} · ${a.alcance} pies · ${textoMunicion(a)}` : f.arma ? `${f.arma.damage} · ${f.arma.props}` : f.armadura ? `CA ${f.armadura.ca}${f.armadura.notas ? ` · ${f.armadura.notas}` : ''}` : '';
  return html`<li class="forja-arm__item">
    <span><b>${f.nombre}</b> <small class="muted">· ${f.pc} PC</small>${raras.length ? html` <span class="badge badge--warning" title="${raras.map((p) => `${p.nombre}: ${nombreTipoParte(p.tipo)}`).join(' · ')}">💎 materiales raros</span>` : ''}
      <br><small class="muted">${datos}</small>
      <br><small class="muted">Partes: ${f.partes.map((p) => `${p.n} ${p.nombre.toLowerCase()} (${nombreTipoParte(p.tipo).replace(/ \(.*/, '')})`).join(' · ')}</small></span>
    <button type="button" class="btn btn--ghost btn--sm" data-ftab-ir data-forma="${f.id}">✏️ Diseñar</button>
  </li>`;
}

function armas() {
  const fuego = FORMAS.filter((f) => f.fuego);
  const porGrupo = GRUPOS.map((g) => ({ g, formas: fuego.filter((f) => armaDeRef(f.fuego)?.grupo === g.id) })).filter((x) => x.formas.length);
  const mecanicas = FORMAS.filter((f) => f.categoria === 'armadura' && f.proceso === 'mecanismo');
  const energia = FORMAS.filter((f) => f.categoria === 'arma' && !f.fuego && ENERGIA.test(`${f.id} ${f.nombre}`.toLowerCase()));
  const boles = FORMAS.filter((f) => f.refObra);
  return html`<div class="forja-arm__armas">
    <p class="muted"><small>Las armas más fuertes piden partes de <b>metal duro</b> (cromita, cobalto, wolframita, hierro rúnico o adamantium) o de <b>metal raro</b> (wolframita, hierro rúnico, mithril o adamantium), marcadas con 💎. Se forjan por etapas como todo lo demás; al ensamblarlas, el minijuego es montar las piezas sobre el plano.</small></p>
    ${porGrupo.map(({ g, formas }) => html`<details class="card forja-q forja-arm__grupo" ${g.id === 'mosquetes' ? 'open' : ''}>
      <summary><b>${g.nombre}</b> <small class="muted">· ${formas.length} · ${g.descripcion}</small></summary>
      <ul class="forja-cat">${formas.map(fichaForma)}</ul>
    </details>`)}
    <details class="card forja-q forja-arm__grupo">
      <summary><b>Armaduras mecánicas</b> <small class="muted">· ${mecanicas.length}</small></summary>
      <ul class="forja-cat">${mecanicas.map(fichaForma)}</ul>
    </details>
    ${energia.length ? html`<details class="card forja-q forja-arm__grupo">
      <summary><b>Armas de energía</b> <small class="muted">· ${energia.length}</small></summary>
      <ul class="forja-cat">${energia.map(fichaForma)}</ul>
    </details>` : ''}
    <details class="card forja-q forja-arm__grupo">
      <summary><b>Útiles de la pólvora</b> <small class="muted">· el bol</small></summary>
      <ul class="forja-cat">${boles.map(fichaForma)}</ul>
    </details>
  </div>`;
}

// ── 🧪 Polvorería ──────────────────────────────────────────────────────

const faltaHtml = (plan) => (plan.faltan.length ? html`<p class="ofi-warn"><small>Te falta: ${plan.faltan.join(' · ')}.</small></p>` : '');

function polvoreria(app, pj) {
  const ch = app.state.character;
  const boles = bolesDe(ch);
  const b = pj.bono({ atributo: 'inteligencia', proceso: 'mecanismo' });
  return html`<div class="forja-arm__polvo">
    <p class="muted"><small>Muele y mezcla en el bol: d20 ${signo(b.total)} (${b.texto}) contra la CD. Antes de tirar, el minijuego es <b>dosificar</b>: verter cada ingrediente hasta su marca. Bol de piedra: ${boles.piedra ? '✅' : '❌'} · de piedra noble: ${boles.noble ? '✅' : '❌'} (se hacen en la Forja: «bol de piedra», «bol de mármol»).</small></p>
    <div class="forja-arm__grid">${ARMERIA.polvoras.map((r) => {
      const plan = planPolvora(ch, r.id, { rango: pj.rango.indice });
      return html`<section class="card forja-q forja-arm__receta">
        <h4>${r.nombre} <small class="muted">· tienes ${cargasDe(ch, r.id)} cargas</small></h4>
        <p><small>${polvoraDe(r.id).descripcion}</small></p>
        <ul class="forja-arm__insumos">${plan.insumos.map((x) => html`<li class="${x.ok ? '' : 'is-ko'}">${x.ok ? '✅' : '❌'} ${x.n} ${x.nombre} <small class="muted">· ${x.opciones.map((o) => `${o.nombre} (${o.oficio}): ${o.hay}`).join(' / ')}</small></li>`)}
          <li class="${plan.bol ? '' : 'is-ko'}">${plan.bol ? '✅' : '❌'} ${ARMERIA.bol[r.bol].nombre} <small class="muted">· ${ARMERIA.bol[r.bol].texto}</small></li></ul>
        <p class="muted"><small>${r.horas} h · CD ${r.cd} · rinde ${r.rinde} cargas${r.rango ? ` · pide rango ${RANGOS[r.rango]}` : ''}</small></p>
        ${faltaHtml(plan)}
        <button type="button" class="btn btn--gold btn--sm" data-arm-mezclar="${r.id}" ${plan.faltan.length || !app.state.ctx.puede ? 'disabled' : ''}>🧪 Mezclar</button>
      </section>`;
    })}</div>
  </div>`;
}

// ── 🔩 Cartuchería ─────────────────────────────────────────────────────

const GRUPOS_CART = [
  ['Pólvora negra', (r) => r.polvora === 'negra'],
  ['Pólvora blanca', (r) => r.polvora === 'blanca' && r.id !== 'explosivos'],
  ['Otras', (r) => r.polvora === null || r.id === 'explosivos'],
];
const nombreOpcion = ([calibre, bala]) => `${balaDe(bala).nombre} ${calibreDe(calibre).de}`;

export function seleccionCartucho(app) {
  app.ui.armCart ??= { receta: 'negra-rifle', opcion: 0, polvora: 'negra', punta: 'redonda' };
  return app.ui.armCart;
}

function cartucheria(app, pj) {
  const ch = app.state.character;
  const sel = seleccionCartucho(app);
  const r = recetaCartucho(sel.receta) ?? ARMERIA.recetas[0];
  const [calibre, bala] = r.opciones[sel.opcion] ?? r.opciones[0];
  const conPunta = Boolean(balaDe(bala)?.puntas) && calibre !== 'escopeta';
  const plan = planCartucho(ch, sel, { rango: pj.rango.indice });
  const b = pj.bono({ atributo: 'destreza', proceso: 'mecanismo' });
  return html`<div class="forja-arm__cart">
    <p class="muted"><small>Cada lote gasta cargas de pólvora (de la Polvorería) y metal de tus bolsas. d20 ${signo(b.total)} (${b.texto}) contra la CD; antes, el minijuego es <b>ensamblar el cartucho</b>.</small></p>
    ${GRUPOS_CART.map(([titulo, f]) => html`<div class="forja-arm__fila"><span class="forja-arm__etq">${titulo}</span>
      <div class="chips" role="group" aria-label="${titulo}">${ARMERIA.recetas.filter(f).map((x) => html`<button type="button" class="chip-toggle ${x.id === r.id ? 'is-on' : ''}" aria-pressed="${x.id === r.id}" data-arm-receta="${x.id}">${x.nombre.replace(/^Pólvora blanca · c/, 'C')}</button>`)}</div></div>`)}
    <section class="card forja-q forja-arm__receta">
      <h4>${r.nombre}</h4>
      <p class="muted"><small>${r.texto}</small></p>
      <div class="chips" role="group" aria-label="Qué bala">${r.opciones.map((o, i) => html`<button type="button" class="chip-toggle ${i === Number(sel.opcion) ? 'is-on' : ''}" aria-pressed="${i === Number(sel.opcion)}" data-arm-opcion="${i}">${nombreOpcion(o)}</button>`)}</div>
      <div class="form-grid forja-arm__sel">
        ${r.polvora === null ? html`<label class="field"><span class="field__label">Pólvora</span><select class="select" data-arm-sel="polvora">${POLVORAS.filter((p) => balaDe(bala).polvoras.includes(p.id)).map((p) => html`<option value="${p.id}" ${sel.polvora === p.id ? 'selected' : ''}>${p.nombre}</option>`)}</select></label>` : ''}
        ${conPunta ? html`<label class="field"><span class="field__label">Punta</span><select class="select" data-arm-sel="punta">${PUNTAS.map((p) => html`<option value="${p.id}" ${sel.punta === p.id ? 'selected' : ''}>${p.nombre[0].toUpperCase()}${p.nombre.slice(1)}</option>`)}</select>
          <span class="field__hint">${puntaDe(sel.punta)?.regla ?? puntaDe(sel.punta)?.descripcion ?? ''}</span></label>` : ''}
      </div>
      ${plan.error ? html`<p class="ofi-warn">${plan.error}</p>` : html`
        <p><b>Sale:</b> ${plan.lote} × ${plan.nombre} <small class="muted">(calibre de clase ${calibreDe(calibre).clase})</small></p>
        ${balaDe(bala).regla ? html`<p class="muted"><small>${balaDe(bala).regla}</small></p>` : ''}
        <ul class="forja-arm__insumos">
          <li class="${plan.hayCargas >= plan.cargas ? '' : 'is-ko'}">${plan.hayCargas >= plan.cargas ? '✅' : '❌'} ${plan.cargas} ${plan.cargas === 1 ? 'carga' : 'cargas'} de ${polvoraDe(plan.polvora).nombre.toLowerCase()} <small class="muted">· tienes ${plan.hayCargas}</small></li>
          ${plan.insumos.map((x) => html`<li class="${x.ok ? '' : 'is-ko'}">${x.ok ? '✅' : '❌'} ${x.n} ${x.nombre} <small class="muted">· ${x.opciones.map((o) => `${o.nombre} (${oficioDe(o.id)}): ${o.hay}`).join(' / ')}</small></li>`)}
        </ul>
        <p class="muted"><small>${plan.horas} h · CD ${plan.cd}${plan.rango ? ` · pide rango ${RANGOS[plan.rango]}` : ''} · ${textoInsumos(plan)}</small></p>
        ${faltaHtml(plan)}
        <button type="button" class="btn btn--gold btn--sm" data-arm-cartuchos ${plan.faltan.length || !app.state.ctx.puede ? 'disabled' : ''}>🔩 Hacer el lote</button>`}
    </section>
  </div>`;
}
