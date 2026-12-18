// Bolsas de oficio: casillas con apilado automático, y el comprador del día.
// Es común a todos los oficios (usa su DEF). No es la mochila del PJ: lo que
// se pasa al inventario sí empieza a pesar.
import { etiquetasDe, textoEtiquetas } from '../../domain/oficios/etiquetas.js';
import { barraCasillas, rejillaCasillas, casilla, datos, pintarBarras } from '../components/casillas.js';
import { html, setHtml } from '../../ui/dom.js';
import { openDialog, toast } from '../../ui/feedback.js';
import { formatCp } from '../../domain/money.js';
import { casillas, usadas, keyOf } from '../../domain/oficios/core/bolsas.js';
import { bolsaDe, contenidoDe, venderLotes, pasarAlInventario, tirarDeBolsa, materialesEnInventario, pasarABolsa, defVista, casillasVista } from '../../domain/oficios/core/recompensas.js';
import { compradorDelDia, multiplicador, porcentaje, regatear } from '../../domain/oficios/core/compradores.js';
import { catalogoVendedor, vendedorDelDia, precioVenta, recargo, comprarMaterial } from '../../domain/oficios/core/vendedores.js';
import { aplicarColores, gema, lote, signo, tirada as tiradaHtml } from './comun.js';
import { DEFS, oficioMeta } from './registro.js';

const mejorRegateo = (sheet) => {
  const s = (n) => sheet.skills.find((x) => x.name === n)?.bonus ?? 0;
  return s('Persuasión') >= s('Engaño') ? { fuente: 'Persuasión', valor: s('Persuasión') } : { fuente: 'Engaño', valor: s('Engaño') };
};

/** El comprador de hoy y lo que ya se regateó con él. */
export function compradorDe(app, oficio) {
  const { pjId, character, ctx } = app.state;
  const comprador = compradorDelDia(oficio, pjId, ctx.dia);
  const guardado = character.oficios?.comprador?.[oficio];
  const hoy = guardado?.dia === ctx.dia ? guardado : { dia: ctx.dia, regateo: 0, regateado: false };
  return { comprador, regateo: hoy.regateo, regateado: hoy.regateado };
}

/** Tarjeta del comprador (raza, personalidad, experiencia y su oferta). */
export function tarjetaComprador(app, oficio, { compacta = false } = {}) {
  const meta = oficioMeta(oficio);
  const def = DEFS[oficio];
  const { comprador: c, regateo, regateado } = compradorDe(app, oficio);
  const nombres = def.categorias;
  const ofertas = Object.keys(nombres).filter((cat) => cat !== 'unico').map((cat) => ({ cat, pct: porcentaje(multiplicador(c, { categoria: cat, calidad: 'comun' }, regateo)) }));
  return html`<article class="ofi-buyer ${compacta ? 'ofi-buyer--compact' : ''}">
    <div class="ofi-buyer__face" aria-hidden="true">${c.raza.icono}</div>
    <div class="ofi-buyer__body">
      <p class="ofi-buyer__role">${meta.tasador} · hoy</p>
      <h3 class="ofi-buyer__name">${c.nombre}</h3>
      <p class="ofi-buyer__tags"><span class="badge">${c.raza.nombre}</span> <span class="badge badge--gold">${c.personalidad.nombre}</span> <span class="badge">${c.experiencia.nombre}</span></p>
      ${compacta ? '' : html`<blockquote class="ofi-buyer__quote">«${c.personalidad.saludo}»</blockquote>
      <p class="ofi-buyer__xp muted">${c.experiencia.texto}</p>`}
      <p class="ofi-buyer__offer">Ofrece: ${ofertas.map((o) => html`<span class="ofi-pct ${o.pct > 0 ? 'is-up' : o.pct < 0 ? 'is-down' : ''}">${signo(o.pct)} % ${nombres[o.cat]}</span>`)}</p>
      ${compacta ? '' : html`<div class="row">
        <button type="button" class="btn btn--ghost btn--sm" data-act="regatear" ${regateado || !app.state.ctx.puede ? 'disabled' : ''}>🗣️ Regatear (${mejorRegateo(app.state.sheet).fuente} ${signo(mejorRegateo(app.state.sheet).valor)} · CD ${c.personalidad.regateo})</button>
        ${regateado ? html`<small class="muted">Ya regateaste hoy (${signo(Math.round(regateo * 100))} %).</small>` : html`<small class="muted">Una vez al día. Nunca más de un 5 % arriba o abajo.</small>`}
      </div>`}
    </div>
  </article>`;
}

/** Pestaña «Bolsas»: una bolsa por oficio disponible. */
export function renderBolsas(el, app, oficio) {
  const def = DEFS[oficio];
  const meta = oficioMeta(oficio);
  const { character } = app.state;
  const bolsa = bolsaDe(character, def);
  const contenido = contenidoDe(character, oficio);
  // 2.57: en un Personaje DM, cada material es una sola casilla infinita y siempre queda una libre.
  const vista = defVista(character, def);
  const cas = casillas(contenido, vista);
  const used = usadas(contenido, vista);
  const cap = casillasVista(bolsa, used);
  const inf = Boolean(bolsa.infinita);
  const sel = app.ui.bolsaSel?.[oficio] ?? null;
  const total = Object.entries(contenido).reduce((t, [k, n]) => {
    const [recurso, calidad] = k.split('|');
    return t + def.valorCp(recurso, calidad) * n;
  }, 0);
  const mejoras = def.bolsas.filter((b) => b.casillas > bolsa.casillas);

  setHtml(el, html`
    <div class="ofi-bag-layout">
      <div class="ofi-bag-col">
      <section class="ofi-bag card" aria-label="${meta.bolsa.nombre}">
        <header class="ofi-bag__head">
          <div>
            <h2>${meta.bolsa.icono} ${meta.bolsa.nombre}</h2>
            <p class="muted">${bolsa.nombre}: <b>${used}/${inf ? '∞' : cap}</b> casillas${inf ? ' · ♾️ Personaje DM: nunca se llena y no se gasta' : html` · valor de tabla <b>${formatCp(total)}</b>`}</p>
          </div>
        </header>
        ${barraCasillas({ etiqueta: `${meta.bolsa.icono} ${bolsa.nombre}`, medidores: [{ icono: '📦', usadas: used, max: cap, titulo: 'Casillas de la bolsa' }] })}
        ${used > cap ? html`<p class="ofi-warn">Llevas más de lo que cabe en tu ${bolsa.nombre.toLowerCase()}: no entrará nada nuevo hasta que hagas sitio.</p>` : ''}
        ${rejillaCasillas({
          cap, usadas: cas.length, maxVacias: 400, clase: 'ofi-bag__grid',
          celdas: cas.map((c, i) => {
            const m = def.recurso(c.recurso);
            const cal = def.calidad(c.calidad);
            return casilla({
              icono: gema(m?.color, m?.brillo, { size: 30, forma: def.categoriaDe(c.recurso) }),
              cantidad: inf ? '∞' : c.n, nombre: def.nombreDe(c.recurso), sel: sel === c.key, color: cal.color,
              clase: `ofi-q-${c.calidad} ${i >= cap ? 'is-over' : ''}`,
              marca: c.calidad === 'excepcional' ? '✦' : '',
              titulo: `${def.nombreDe(c.recurso)} · ${cal.nombre} · ${inf ? '∞' : `${c.n}/${c.max}`}`,
              attrs: datos({ key: c.key }),
            });
          }),
        })}
        <p class="ofi-bag__hint muted">Se llena sola al trabajar: completa las pilas (${Object.entries(def.apilado).filter(([, n]) => n > 1).map(([cat, n]) => `${def.categorias[cat]} de ${n}`).join(', ')}) y guarda primero lo más valioso. No pesa: lo que pases al inventario, sí.
          ${mejoras.length ? html`<br>¿Más sitio? ${mejoras.map((b, i) => html`${i ? ' o ' : ''}<b>${b.nombre}</b> (${b.casillas} casillas)`)} en la Tienda.` : ''}</p>
        <div class="row">
          <button type="button" class="btn btn--gold" data-act="vender-todo" ${!cas.length || !app.state.ctx.puede ? 'disabled' : ''}>💰 Venderlo todo</button>
          <button type="button" class="btn btn--ghost" data-act="todo-inventario" ${!cas.length ? 'disabled' : ''}>🎒 Todo al inventario</button>
        </div>
      </section>
      ${seccionInventario(app, oficio)}
      </div>

      <aside class="ofi-bag-side">
        ${tarjetaComprador(app, oficio)}
        ${sel && contenido[sel] ? detalle(app, oficio, sel) : html`<div class="card ofi-detail ofi-detail--empty"><p class="muted">Toca una casilla para ver su valor, venderla, pasarla al inventario o tirarla.</p></div>`}
        ${tarjetaVendedor(app, oficio)}
      </aside>
    </div>`);
  aplicarColores(el);
  pintarBarras(el);

  // 2.23: lo elegido en el vendedor (para recalcular el precio).
  el.onchange = (e) => {
    const k = e.target.dataset?.vende;
    if (!k) return;
    app.ui.vendeSel = { ...(app.ui.vendeSel ?? {}), [oficio]: { ...(app.ui.vendeSel?.[oficio] ?? {}), [k]: e.target.value } };
    renderBolsas(el, app, oficio);
  };
  el.onclick = async (e) => {
    const slot = e.target.closest('.inv-cell__btn[data-key]');
    if (slot) {
      app.ui.bolsaSel = { ...(app.ui.bolsaSel ?? {}), [oficio]: slot.dataset.key === sel ? null : slot.dataset.key };
      renderBolsas(el, app, oficio);
      return;
    }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    if (act === 'regatear') return accionRegatear(app, oficio);
    if (act === 'comprar') return comprar(app, el, oficio);
    if (act === 'vender-todo') return venderTodo(app, oficio);
    if (act === 'todo-inventario') return todoAlInventario(app, oficio);
    if (act === 'a-bolsa' || act === 'todo-bolsa') {
      const fila = e.target.closest('[data-inv]');
      const n = act === 'todo-bolsa' ? Infinity : Math.trunc(Number(fila?.querySelector('[data-inv-n]')?.value) || 0);
      return aLaBolsa(app, oficio, act === 'todo-bolsa' ? null : Number(fila.dataset.inv), n);
    }
    const key = e.target.closest('[data-lote]')?.dataset.lote;
    if (!key) return;
    const [recurso, calidad] = key.split('|');
    const input = el.querySelector('[data-cantidad]');
    const n = Math.max(1, Math.min(contenido[key] ?? 0, Math.trunc(Number(input?.value) || 0)));
    if (act === 'vender') await vender(app, oficio, [{ recurso, calidad, n }]);
    if (act === 'pasar') await pasar(app, oficio, recurso, calidad, n);
    if (act === 'tirar') await tirar(app, oficio, recurso, calidad, n);
  };
}

/** 2.23: el vendedor del día — materiales del oficio directo a la bolsa (+30–40 %). */
function tarjetaVendedor(app, oficio) {
  const def = DEFS[oficio];
  const cat = catalogoVendedor(def);
  if (!cat.grupos.length) return '';
  const { pjId, ctx } = app.state;
  const v = vendedorDelDia(oficio, pjId, ctx.dia);
  const elegido = app.ui.vendeSel?.[oficio] ?? {};
  const recurso = cat.grupos.some((g) => g.recursos.some((r) => r.id === elegido.recurso)) ? elegido.recurso : cat.grupos[0].recursos[0].id;
  const calidad = cat.calidades.includes(elegido.calidad) ? elegido.calidad : cat.calidades.includes('comun') ? 'comun' : cat.calidades[0];
  const n = Math.max(1, Math.trunc(Number(elegido.n) || 1));
  const unidad = precioVenta(def, recurso, calidad);
  return html`<article class="card ofi-detail ofi-vende" aria-label="Vendedor de materiales">
    <p class="ofi-buyer__role">🛒 Vendedor de materiales · hoy</p>
    <h3 class="ofi-buyer__name">${v.raza.icono} ${v.nombre}</h3>
    <p class="muted"><small>Vende lo que da el oficio, directo a tu bolsa, más caro que la tabla (+30 a +40 % según calidad y rareza).</small></p>
    <label class="field"><span class="field__label">Material</span>
      <select class="select" data-vende="recurso">${cat.grupos.map((g) => html`<optgroup label="${g.nombre}">${g.recursos.map((r) => html`<option value="${r.id}" ${r.id === recurso ? 'selected' : ''}>${r.nombre}</option>`)}</optgroup>`)}</select></label>
    <div class="row">
      <label class="field"><span class="field__label">Calidad</span>
        <select class="select" data-vende="calidad">${cat.calidades.map((c) => html`<option value="${c}" ${c === calidad ? 'selected' : ''}>${def.calidad(c).nombre}</option>`)}</select></label>
      <label class="field"><span class="field__label">Cantidad</span>
        <input type="number" class="input" min="1" max="9999" value="${n}" data-vende="n" inputmode="numeric"></label>
    </div>
    <p>${formatCp(unidad)} / ${def.unidad.singular} <span class="ofi-pct is-up">+${Math.round((recargo(def, recurso, calidad) - 1) * 100)} %</span> · Total <b>${formatCp(unidad * n)}</b></p>
    <button type="button" class="btn btn--gold btn--sm" data-act="comprar" ${ctx.puede ? '' : 'disabled'}>🛒 Comprar</button>
    ${ctx.puede ? '' : html`<small class="muted">${ctx.razon}</small>`}
  </article>`;
}

async function comprar(app, el, oficio) {
  const def = DEFS[oficio];
  const val = (k) => el.querySelector(`[data-vende="${k}"]`)?.value;
  const v = vendedorDelDia(oficio, app.state.pjId, app.state.ctx.dia);
  const r = comprarMaterial(app.state.character, { oficio, def, recurso: val('recurso'), calidad: val('calidad'), n: val('n'), vendedor: v });
  if (r.error) return toast(r.error, { type: 'warning' });
  await app.commit(r.character, r.events);
  toast(`🛒 ${v.nombre} te vende ${r.n} por ${formatCp(r.totalCp)}.${r.falto ? ` ${r.falto} no te cabían en la bolsa.` : ''}`, { type: 'success' });
  return undefined;
}

function detalle(app, oficio, key) {
  const def = DEFS[oficio];
  const [recurso, calidad] = key.split('|');
  const n = contenidoDe(app.state.character, oficio)[key] ?? 0;
  const m = def.recurso(recurso);
  const cal = def.calidad(calidad);
  const { comprador, regateo } = compradorDe(app, oficio);
  const mult = multiplicador(comprador, { categoria: def.categoriaDe(recurso), calidad }, regateo);
  const unidad = def.valorCp(recurso, calidad);
  return html`<div class="card ofi-detail ofi-q-${calidad}" data-c="${cal.color}" data-lote="${key}">
    <div class="ofi-detail__head">${gema(m?.color, m?.brillo, { size: 44, forma: def.categoriaDe(recurso) })}
      <div><h3>${def.nombreDe(recurso)}</h3><p class="ofi-detail__q">${cal.nombre} · ${bolsaDe(app.state.character, def).infinita ? `∞ ${def.unidad.plural}` : `${n} ${n === 1 ? def.unidad.singular : def.unidad.plural}`}</p></div></div>
    <dl class="ofi-dl">
      <dt>Precio de tabla</dt><dd>${formatCp(unidad)} / ${def.unidad.singular}</dd>
      <dt>Oferta de hoy</dt><dd><b>${formatCp(Math.round(unidad * mult))}</b> <span class="ofi-pct ${mult > 1 ? 'is-up' : mult < 1 ? 'is-down' : ''}">${signo(porcentaje(mult))} %</span></dd>
      <dt>En el inventario</dt><dd>${def.pesoDe?.(recurso) ?? def.pesoLb} lb por ${def.unidad.singular}</dd>
      ${etiquetasDe(oficio, recurso).length ? html`<dt>Etiquetas</dt><dd>${textoEtiquetas(etiquetasDe(oficio, recurso))}</dd>` : ''}
      ${m?.usos?.length ? html`<dt>Sirve para</dt><dd>${m.usos.map((o) => { const x = oficioMeta(o); return x ? `${x.icono} ${x.nombre}` : o; }).join(' · ')}</dd>` : ''}
      ${m?.texto ? html`<dt>Nota</dt><dd>${m.texto}</dd>` : ''}
    </dl>
    <label class="field"><span class="field__label">Cantidad</span>
      <input type="number" class="input" min="1" max="${n}" value="${n}" data-cantidad inputmode="numeric"></label>
    <div class="ofi-detail__acts">
      <button type="button" class="btn btn--gold btn--sm" data-act="vender" ${app.state.ctx.puede ? '' : 'disabled'}>💰 Vender</button>
      <button type="button" class="btn btn--ghost btn--sm" data-act="pasar">🎒 Al inventario</button>
      <button type="button" class="btn btn--ghost btn--sm btn--danger-text" data-act="tirar">🗑️ Tirar</button>
    </div>
    ${app.state.ctx.puede ? '' : html`<small class="muted">${app.state.ctx.razon}</small>`}
  </div>`;
}

async function vender(app, oficio, ventas) {
  const def = DEFS[oficio];
  const { comprador, regateo } = compradorDe(app, oficio);
  const r = venderLotes(app.state.character, { oficio, def, ventas, comprador, regateo });
  if (r.error) return toast(r.error, { type: 'warning' });
  await app.commit(r.character, r.events);
  toast(`${comprador.nombre} te paga ${formatCp(r.totalCp)}. «${comprador.personalidad.acepta}»`, { type: 'success' });
}

async function venderTodo(app, oficio) {
  const def = DEFS[oficio];
  const contenido = contenidoDe(app.state.character, oficio);
  const ventas = Object.entries(contenido).map(([k, n]) => { const [recurso, calidad] = k.split('|'); return { recurso, calidad, n }; });
  if (!ventas.length) return;
  const { comprador, regateo } = compradorDe(app, oficio);
  const total = ventas.reduce((t, v) => t + Math.round(def.valorCp(v.recurso, v.calidad) * v.n * multiplicador(comprador, { categoria: def.categoriaDe(v.recurso), calidad: v.calidad }, regateo)), 0);
  const ok = await openDialog({
    title: `💰 Vender a ${comprador.nombre}`,
    size: 'sm',
    render(body, close) {
      setHtml(body, html`<p class="dialog__message">Te ofrece <b>${formatCp(total)}</b> por todo lo que llevas en la bolsa.</p>
        <div class="ofi-lotes">${ventas.map((v) => lote(v, def))}</div>
        <div class="dialog__actions"><button type="button" class="btn btn--ghost" data-v="no">Mejor no</button><button type="button" class="btn btn--gold" data-v="si" autofocus>Vender</button></div>`);
      aplicarColores(body);
      body.addEventListener('click', (e) => { const v = e.target.closest('[data-v]')?.dataset.v; if (v) close(v === 'si'); });
    },
  });
  if (ok) await vender(app, oficio, ventas);
}

async function pasar(app, oficio, recurso, calidad, n) {
  const r = pasarAlInventario(app.state.character, { oficio, def: DEFS[oficio], recurso, calidad, n });
  if (r.error) return toast(r.error, { type: 'warning' });
  await app.commit(r.character, []);
  toast(`${r.n}× ${r.nombre} al inventario (${r.pesoLb} lb).`, { type: 'success' });
}

/** Pasa a la ficha todo lo que hay en la bolsa (o los lotes dados). */
export async function pasarLotesAlInventario(app, oficio, lotes = null) {
  const def = DEFS[oficio];
  let c = app.state.character;
  const lista = lotes ?? Object.entries(contenidoDe(c, oficio)).map(([k, n]) => { const [recurso, calidad] = k.split('|'); return { recurso, calidad, n }; });
  let piezas = 0;
  let peso = 0;
  for (const l of lista) {
    const r = pasarAlInventario(c, { oficio, def, recurso: l.recurso, calidad: l.calidad, n: l.n });
    if (r.error) continue;
    c = r.character;
    piezas += r.n;
    peso += r.pesoLb;
  }
  if (!piezas) return toast('No hay nada que pasar.', { type: 'warning' });
  await app.commit(c, []);
  toast(`${piezas} ${piezas === 1 ? def.unidad.singular : def.unidad.plural} al inventario (${Math.round(peso * 10) / 10} lb). Ya las ves en la pestaña Equipo de la ficha.`, { type: 'success' });
}

async function todoAlInventario(app, oficio) {
  const def = DEFS[oficio];
  const contenido = contenidoDe(app.state.character, oficio);
  const peso = Object.entries(contenido).reduce((t, [k, n]) => t + (def.pesoDe?.(k.split('|')[0]) ?? def.pesoLb) * n, 0);
  const ok = await openDialog({
    title: '🎒 Todo al inventario',
    size: 'sm',
    render(body, close) {
      setHtml(body, html`<p class="dialog__message">Pasas todo lo de la bolsa al inventario de tu PJ. Allí sí pesa: <b>${Math.round(peso * 10) / 10} lb</b> en total.</p>
        <p class="muted">Puedes devolverlo a la bolsa cuando quieras desde esta misma pantalla.</p>
        <div class="dialog__actions"><button type="button" class="btn btn--ghost" data-v="no">Cancelar</button><button type="button" class="btn btn--gold" data-v="si" autofocus>Pasar</button></div>`);
      body.addEventListener('click', (e) => { const v = e.target.closest('[data-v]')?.dataset.v; if (v) close(v === 'si'); });
    },
  });
  if (ok) await pasarLotesAlInventario(app, oficio);
}

/** Materiales del oficio que el PJ lleva en el inventario: se pueden devolver a la bolsa. */
function seccionInventario(app, oficio) {
  const def = DEFS[oficio];
  const meta = oficioMeta(oficio);
  const lista = materialesEnInventario(app.state.character, oficio, def);
  return html`<section class="card ofi-inv" aria-label="Materiales en el inventario">
    <header class="ofi-inv__head">
      <div><h3>🎒 En el inventario de ${app.state.character.identity?.name || 'tu PJ'}</h3>
      <p class="muted"><small>Materiales de ${meta.nombre.toLowerCase()} que pasaste a la ficha (pesan). Devuélvelos a la bolsa para venderlos al ${meta.tasador.toLowerCase()} o para que no pesen.</small></p></div>
      ${lista.length ? html`<button type="button" class="btn btn--ghost btn--sm" data-act="todo-bolsa">${meta.bolsa.icono} Todo a la bolsa</button>` : ''}
    </header>
    ${lista.length ? html`<ul class="ofi-inv__list inv-list">${lista.map((m) => html`<li class="ofi-inv__row inv-item" data-inv="${m.index}">
        ${lote({ recurso: m.recurso, calidad: m.calidad, n: m.n }, def)}
        <small class="muted">${Math.round((def.pesoDe?.(m.recurso) ?? def.pesoLb) * m.n * 10) / 10} lb</small>
        <input type="number" class="input input--sm" min="1" max="${m.n}" value="${m.n}" data-inv-n aria-label="Cantidad" inputmode="numeric">
        <button type="button" class="btn btn--ghost btn--sm" data-act="a-bolsa">${meta.bolsa.icono} A la bolsa</button>
      </li>`)}</ul>`
      : html`<p class="muted">No llevas materiales de este oficio en el inventario.</p>`}
  </section>`;
}

async function aLaBolsa(app, oficio, index, n) {
  const def = DEFS[oficio];
  let c = app.state.character;
  const indices = index === null ? materialesEnInventario(c, oficio, def).map((m) => m.index) : [index];
  let movidas = 0;
  let sobran = 0;
  let error = '';
  // De atrás hacia delante: quitar un objeto no cambia la posición de los anteriores.
  for (const i of [...indices].sort((a, b) => b - a)) {
    const r = pasarABolsa(c, { oficio, def, index: i, n });
    if (r.error) { error = r.error; sobran += materialesEnInventario(c, oficio, def).find((m) => m.index === i)?.n ?? 0; continue; }
    c = r.character;
    movidas += r.n;
    sobran += r.noCabe;
  }
  if (!movidas) return toast(error || 'No hay nada que devolver.', { type: 'warning' });
  await app.commit(c, []);
  toast(`${movidas} ${movidas === 1 ? def.unidad.singular : def.unidad.plural} a la bolsa.${sobran ? ` ${sobran} no cabían y siguen en el inventario.` : ''}`, { type: sobran ? 'warning' : 'success' });
}

async function tirar(app, oficio, recurso, calidad, n) {
  const def = DEFS[oficio];
  const ok = await openDialog({
    title: '🗑️ Tirar',
    size: 'sm',
    render(body, close) {
      setHtml(body, html`<p class="dialog__message">¿Tiras ${n}× ${def.nombreDe(recurso)} (${def.calidad(calidad).nombre})? No se puede deshacer.</p>
        <div class="dialog__actions"><button type="button" class="btn btn--ghost" data-v="no">Cancelar</button><button type="button" class="btn btn--danger" data-v="si">Tirar</button></div>`);
      body.addEventListener('click', (e) => { const v = e.target.closest('[data-v]')?.dataset.v; if (v) close(v === 'si'); });
    },
  });
  if (!ok) return;
  const r = tirarDeBolsa(app.state.character, { oficio, recurso, calidad, n });
  await app.commit(r.character, []);
}

async function accionRegatear(app, oficio) {
  const { comprador, regateado } = compradorDe(app, oficio);
  if (regateado) return;
  const bono = mejorRegateo(app.state.sheet);
  const ch = app.state.character;
  const r = regatear(comprador, bono.valor, `${app.state.pjId}:${app.state.ctx.dia}`, { inspiracion: ch.combat?.inspiration === true && ch.oficios?.inspiracion === true });
  const c = structuredClone(ch);
  if (r.tirada.inspirada) { c.combat.inspiration = false; c.oficios.inspiracion = false; }
  c.oficios.comprador = { ...(c.oficios.comprador ?? {}), [oficio]: { dia: app.state.ctx.dia, regateo: r.ajuste, regateado: true } };
  await app.commit(c, []);
  await openDialog({
    title: `🗣️ Regateas con ${comprador.nombre}`,
    size: 'sm',
    render(body, close) {
      setHtml(body, html`${tiradaHtml(r.tirada, { titulo: bono.fuente })}
        <blockquote class="ofi-buyer__quote">«${r.texto}»</blockquote>
        <p class="dialog__message">${r.tirada.exito ? `Su oferta mejora un ${Math.round(r.ajuste * 100)} % (sin pasar del 5 %).` : `Su oferta baja un ${Math.round(-r.ajuste * 100)} % por hoy.`}</p>
        <div class="dialog__actions"><button type="button" class="btn btn--gold" data-v="ok" autofocus>Vale</button></div>`);
      body.addEventListener('click', (e) => { if (e.target.closest('[data-v]')) close(); });
    },
  });
}

export const claveLote = keyOf;
