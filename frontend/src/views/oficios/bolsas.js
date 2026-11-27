// Bolsas de oficio: casillas con apilado automático, y el comprador del día.
// Es común a todos los oficios (usa su DEF). No es la mochila del PJ: lo que
// se pasa al inventario sí empieza a pesar.
import { html, setHtml } from '../../ui/dom.js';
import { openDialog, toast } from '../../ui/feedback.js';
import { formatCp } from '../../domain/money.js';
import { casillas, usadas, keyOf } from '../../domain/oficios/core/bolsas.js';
import { bolsaDe, contenidoDe, venderLotes, pasarAlInventario, tirarDeBolsa } from '../../domain/oficios/core/recompensas.js';
import { compradorDelDia, multiplicador, porcentaje, regatear } from '../../domain/oficios/core/compradores.js';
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
  const { comprador: c, regateo, regateado } = compradorDe(app, oficio);
  const ofertas = ['mena', 'gema', 'rareza'].map((cat) => ({ cat, pct: porcentaje(multiplicador(c, { categoria: cat, calidad: 'comun' }, regateo)) }));
  const nombres = { mena: 'menas', gema: 'gemas', rareza: 'rarezas' };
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
  const cas = casillas(contenido, def);
  const used = usadas(contenido, def);
  const sel = app.ui.bolsaSel?.[oficio] ?? null;
  const total = Object.entries(contenido).reduce((t, [k, n]) => {
    const [recurso, calidad] = k.split('|');
    return t + def.valorCp(recurso, calidad) * n;
  }, 0);
  const huecos = Math.max(0, bolsa.casillas - cas.length);
  const mejoras = def.bolsas.filter((b) => b.casillas > bolsa.casillas);

  setHtml(el, html`
    <div class="ofi-bag-layout">
      <section class="ofi-bag card" aria-label="${meta.bolsa.nombre}">
        <header class="ofi-bag__head">
          <div>
            <h2>${meta.bolsa.icono} ${meta.bolsa.nombre}</h2>
            <p class="muted">${bolsa.nombre}: <b>${used}/${bolsa.casillas}</b> casillas · valor de tabla <b>${formatCp(total)}</b></p>
          </div>
          <div class="ofi-meter ${used > bolsa.casillas ? 'is-over' : used >= bolsa.casillas ? 'is-full' : ''}" aria-hidden="true"><span data-i="${Math.min(100, Math.round((used / bolsa.casillas) * 100))}"></span></div>
        </header>
        ${used > bolsa.casillas ? html`<p class="ofi-warn">Llevas más de lo que cabe en tu ${bolsa.nombre.toLowerCase()}: no entrará nada nuevo hasta que hagas sitio.</p>` : ''}
        <div class="ofi-grid" role="list">
          ${cas.map((c, i) => {
            const m = def.recurso(c.recurso);
            const cal = def.calidad(c.calidad);
            const fuera = i >= bolsa.casillas;
            return html`<button type="button" role="listitem" class="ofi-slot ofi-q-${c.calidad} ${sel === c.key ? 'is-sel' : ''} ${fuera ? 'is-out' : ''}" data-key="${c.key}" data-c="${cal.color}" title="${def.nombreDe(c.recurso)} · ${cal.nombre} · ${c.n}/${c.max}">
              ${gema(m?.color, m?.brillo, { size: 34, forma: def.categoriaDe(c.recurso) })}
              <span class="ofi-slot__n">${c.n}</span>
              ${c.calidad === 'excepcional' ? html`<span class="ofi-slot__spark" aria-hidden="true">✦</span>` : ''}
              <span class="visually-hidden">${def.nombreDe(c.recurso)} ${cal.nombre}</span>
            </button>`;
          })}
          ${Array.from({ length: huecos }, () => html`<span class="ofi-slot is-empty" role="listitem" aria-label="Casilla vacía"></span>`)}
        </div>
        <p class="ofi-bag__hint muted">Se llena sola al trabajar: completa las pilas (menas de ${def.stackOf('hierro')}, gemas de ${def.stackOf('granate')}…) y guarda primero lo más valioso.
          ${mejoras.length ? html`<br>¿Más sitio? ${mejoras.map((b, i) => html`${i ? ' o ' : ''}<b>${b.nombre}</b> (${b.casillas} casillas)`)} en la Tienda.` : ''}</p>
        <div class="row">
          <button type="button" class="btn btn--gold" data-act="vender-todo" ${!cas.length || !app.state.ctx.puede ? 'disabled' : ''}>💰 Venderlo todo</button>
        </div>
      </section>

      <aside class="ofi-bag-side">
        ${tarjetaComprador(app, oficio)}
        ${sel && contenido[sel] ? detalle(app, oficio, sel) : html`<div class="card ofi-detail ofi-detail--empty"><p class="muted">Toca una casilla para ver su valor, venderla, pasarla al inventario o tirarla.</p></div>`}
      </aside>
    </div>`);
  aplicarColores(el);

  el.onclick = async (e) => {
    const slot = e.target.closest('.ofi-slot[data-key]');
    if (slot) {
      app.ui.bolsaSel = { ...(app.ui.bolsaSel ?? {}), [oficio]: slot.dataset.key === sel ? null : slot.dataset.key };
      renderBolsas(el, app, oficio);
      return;
    }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    if (act === 'regatear') return accionRegatear(app, oficio);
    if (act === 'vender-todo') return venderTodo(app, oficio);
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
      <div><h3>${def.nombreDe(recurso)}</h3><p class="ofi-detail__q">${cal.nombre} · ${n} ${n === 1 ? def.unidad.singular : def.unidad.plural}</p></div></div>
    <dl class="ofi-dl">
      <dt>Precio de tabla</dt><dd>${formatCp(unidad)} / ${def.unidad.singular}</dd>
      <dt>Oferta de hoy</dt><dd><b>${formatCp(Math.round(unidad * mult))}</b> <span class="ofi-pct ${mult > 1 ? 'is-up' : mult < 1 ? 'is-down' : ''}">${signo(porcentaje(mult))} %</span></dd>
      <dt>En el inventario</dt><dd>${def.pesoLb} lb por ${def.unidad.singular}</dd>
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
  toast(`${r.n}× ${r.nombre} al inventario (${r.n * DEFS[oficio].pesoLb} lb).`, { type: 'success' });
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
  const r = regatear(comprador, bono.valor, `${app.state.pjId}:${app.state.ctx.dia}`);
  const c = structuredClone(app.state.character);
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
