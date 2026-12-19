// Pantalla de la Artesanía (AgSt 2.63): dos talleres —la Despensa (lácteos,
// conservas, salazones, ahumados, velas y jabón) y el Banco de tallar—, la
// CAVA donde madura lo que se cura, los ENCARGOS de clientes y el MERCADO
// (puestos e insumos). La lógica está en domain/oficios/artesania; aquí sólo
// se pinta y se guarda.
import { textoBloqueo, avisoOficio } from '../actividad.js';
import { html, setHtml } from '../../../ui/dom.js';
import { toast, confirmDialog } from '../../../ui/feedback.js';
import { formatCp, pay } from '../../../domain/money.js';
import { HORAS_MAX } from '../../../domain/oficios/core/estado.js';
import { aplicarRecompensa, guardarEstado, tirarDeBolsa, contenidoDe } from '../../../domain/oficios/core/recompensas.js';
import { cansancio } from '../../../domain/oficios/core/cansancio.js';
import { ART as A, DEF, producto, puesto, insumo, cdReceta, xpReceta, nombreIngrediente } from '../../../domain/oficios/artesania/datos.js';
import { COCINA, FUENTES } from '../../../domain/oficios/cocinero/datos.js';
import { RANGOS } from '../../../domain/oficios/core/maestria.js';
import { artesaniaVacia, anotar } from '../../../domain/oficios/artesania/estado.js';
import { perfilArtesano } from '../../../domain/oficios/artesania/perfil.js';
import {
  ingredientesDe, opcionesDe, elegirIngredientes, recetasConocidas, motivoReceta, elaborar, piezasDe, diasCurado,
  estadoEstante, sacarDeCava, tirarDeCava, comprarPuesto, comprarInsumo, gastarInsumos,
} from '../../../domain/oficios/artesania/taller.js';
import { ofertasDelDia, aceptar, rechazar, entregar, quitarVencidos, textoEncargo, piezasPara } from '../../../domain/oficios/artesania/encargos.js';
import { aplicarColores, signo } from '../comun.js';
import { mostrarRecompensa } from '../recompensa.js';
import { trasRecompensa } from '../despues.js';
import { inspiracionUI, tarjetaMaestria, especialidadUI, bloquear } from '../lateral.js';
import { jugarArtesania, juegoActivo, activarJuego } from './juegos.js';

const OFICIO = 'artesania';
const SECCIONES = [['despensa', '🫙 Despensa'], ['banco', '🦴 Banco de tallar'], ['cava', '🏚️ Cava'], ['encargos', '📜 Encargos'], ['mercado', '🛒 Mercado']];
const nombreCal = (c) => A.calidades[c]?.nombre ?? c;

export function renderPantalla(el, app, meta) {
  const { character, sheet, ctx } = app.state;
  const est0 = character.oficios?.estado?.[OFICIO] ?? artesaniaVacia();
  // Los encargos vencidos se van solos (el cliente no espera).
  const venc = quitarVencidos(est0, ctx.dia);
  if (venc.vencidos.length) {
    let e = venc.estado;
    for (const v of venc.vencidos) e = anotar(e, ctx.dia, `⌛ ${v.cliente} se cansó de esperar: ${textoEncargo(v)}.`);
    toast(`⌛ ${venc.vencidos.length === 1 ? 'Venció un encargo' : `Vencieron ${venc.vencidos.length} encargos`}: el cliente se fue sin pagar.`, { type: 'warning' });
    app.commit(guardarEstado(character, OFICIO, e), [], { publicar: false });
    return;
  }
  const est = est0;
  const pj = perfilArtesano(character, sheet, est);
  pj.agotado = app.horasHoy().agotado === true;
  const seccion = SECCIONES.some(([id]) => id === app.ui.artSeccion) ? app.ui.artSeccion : 'despensa';
  const listos = est.cava.filter((x) => estadoEstante(x, ctx.dia).listo).length;
  const solo = !ctx.puede;

  setHtml(el, html`
    <div class="min-layout">
      <div class="min-main">
        <div class="min-nav">
          <button type="button" class="btn btn--ghost btn--sm" data-a="volver-lobby">← Todos los oficios</button>
          <h2 class="min-title">${meta.icono} ${meta.nombre}</h2>
          <button type="button" class="btn btn--ghost btn--sm" data-guia="artesania">📖 Guía</button>
        </div>
        ${solo ? html`<p class="ofi-warn">${ctx.razon} Puedes mirar tu taller, pero no trabajar.</p>` : ''}
        ${pj.hp.actual <= 0 ? html`<p class="ofi-warn">Sin puntos de golpe no puedes trabajar: descansa primero.</p>` : ''}
        ${app.actividadEnCurso() ? avisoOficio(app, textoBloqueo(app)) : ''}
        ${escena(pj, est, ctx.dia)}
        <div class="coc-tabs" role="tablist">${SECCIONES.map(([id, txt]) => html`<button type="button" role="tab" class="chip-toggle ${id === seccion ? 'is-on' : ''}" aria-selected="${id === seccion}" data-seccion="${id}">${txt}${id === 'cava' && listos ? html` <span class="badge badge--accent">${listos}</span>` : ''}${id === 'encargos' && est.encargos.length ? html` <span class="badge">${est.encargos.length}</span>` : ''}</button>`)}</div>
        <div data-art-seccion>
          ${seccion === 'despensa' || seccion === 'banco' ? vistaTaller(app, pj, est, seccion) : ''}
          ${seccion === 'cava' ? vistaCava(app, pj, est) : ''}
          ${seccion === 'encargos' ? vistaEncargos(app, pj, est) : ''}
          ${seccion === 'mercado' ? vistaMercado(app, pj, est) : ''}
        </div>
        ${est.diario.length ? html`<section class="card"><h4 class="min-sub">Diario del taller</h4>
          <ol class="min-log">${est.diario.slice(0, 10).map((l) => html`<li><span class="min-log__h">D${l.dia}</span> ${l.texto}</li>`)}</ol></section>` : ''}
      </div>
      <aside class="min-side">${lateral(app, pj, est)}</aside>
    </div>`);
  pintado(el);
  conectar(el, app, meta, { pj, est });
}

function pintado(root) {
  aplicarColores(root);
  for (const f of root.querySelectorAll('.ofi-bar__fill[data-i]')) f.style.width = `${f.dataset.i}%`;
}

/** Lo que bloquea trabajar (o '' si se puede). */
function bloqueo(app, pj, horas = 0) {
  const { ctx } = app.state;
  if (!ctx.puede) return ctx.razon;
  if (pj.hp.actual <= 0) return 'Sin puntos de golpe no puedes trabajar.';
  if (app.actividadEnCurso()) return textoBloqueo(app);
  if (HORAS_MAX - app.horasHoy().horas < horas) return `No te quedan ${horas} horas hoy.`;
  return '';
}

// ── La escena del taller ──────────────────────────────────────────────────

/** Los seis puestos, con humo y vapor en los que tienes; los que faltan, en sombra. */
function escena(pj, est, dia) {
  const ids = Object.keys(A.puestos);
  const curando = new Set(est.cava.map((x) => A.recetas.find((r) => r.id === x.receta)?.puesto));
  return html`<div class="art-escena" role="group" aria-label="Tu taller">
    ${ids.map((id) => {
      const p = A.puestos[id];
      const tiene = pj.puestos.has(id);
      return html`<div class="art-puesto ${tiene ? 'is-on' : 'is-off'} ${curando.has(id) ? 'is-trabaja' : ''}" title="${p.nombre}${tiene ? '' : ' · se compra en el Mercado'}">
        <span class="art-puesto__icono" aria-hidden="true">${p.icono}${tiene && ['olla', 'ahumadero', 'moldes', 'cuba'].includes(id) ? html`<i class="art-puesto__humo"></i>` : ''}</span>
        <small>${tiene ? '' : '🔒 '}${p.nombre}</small>
      </div>`;
    })}
    <div class="art-puesto art-puesto--cava" title="Cava">
      <span class="art-puesto__icono" aria-hidden="true">🏚️</span>
      <small>Cava ${est.cava.length}/${pj.estantes}${est.cava.some((x) => estadoEstante(x, dia).listo) ? ' · ¡algo listo!' : ''}</small>
    </div>
  </div>`;
}

// ── Taller: las recetas ───────────────────────────────────────────────────

function vistaTaller(app, pj, est, taller) {
  const { character } = app.state;
  const T = A.talleres[taller];
  const recetas = A.recetas.filter((r) => puesto(r.puesto).taller === taller);
  const conocidas = new Set(recetasConocidas(pj));
  const mats = ingredientesDe(character, est);
  const libres = HORAS_MAX - app.horasHoy().horas;
  const sel = recetas.find((r) => r.id === app.ui.artSel && conocidas.has(r));
  const d = pj.desglose[taller];
  return html`<section class="card art-taller">
    <h3>${T.icono} ${T.nombre} <small class="muted">· ${d.atributo} ${signo(pj.B[taller])}</small></h3>
    <p class="muted"><small>${T.texto} Minijuego: <b>${T.juego.titulo}</b>.</small></p>
    ${sel ? panelReceta(app, pj, est, sel, mats, libres) : ''}
    <ul class="art-recetas" role="list">${recetas.map((r) => {
      const conoce = conocidas.has(r);
      const motivo = conoce ? motivoReceta(character, est, pj, r, { horasLibres: libres }) : '';
      const p = producto(r.sale.recurso);
      return html`<li><button type="button" class="art-receta ${r === sel ? 'is-sel' : ''} ${conoce ? '' : 'is-lock'} ${conoce && !motivo ? 'is-lista' : ''}" data-receta="${r.id}" ${conoce ? '' : 'disabled'} aria-pressed="${r === sel}">
        <span class="art-receta__icono" aria-hidden="true">${r.icono}</span>
        <span class="art-receta__txt"><b>${r.nombre}</b>
          <small>${conoce ? `${puesto(r.puesto).icono} ${puesto(r.puesto).nombre} · CD ${cdReceta(r)} · ${r.horas} h${r.curado ? ` · cava ${diasCurado(r, pj)} d` : ''} · da ${piezasDe(r, pj)} × ${p.nombre.toLowerCase()}` : `🔒 Desde el rango ${RANGOS[r.rango]?.nombre ?? r.rango}`}</small>
          ${conoce ? html`<small class="art-receta__ing">${r.ingredientes.map((i) => {
            const hay = opcionesDe(i, mats).reduce((t, m) => t + m.n, 0);
            return html`<span class="${hay >= i.n ? 'is-ok' : 'is-falta'}">${i.n} ${i.nombre}${hay >= i.n ? '' : ` (${hay})`}</span>`;
          })}</small>` : ''}
        </span>
        <span class="art-receta__estado">${!conoce ? '' : motivo ? html`<span title="${motivo}">⚠️</span>` : '✅'}</span>
      </button></li>`;
    })}</ul>
    <p class="muted"><small>Calidad = Común + la de los ingredientes + la tirada (el minijuego suma). Un 1 natural o fallar por 5 o más lo echa a perder. Lo que se cura va a la 🏚️ Cava.</small></p>
  </section>`;
}

function panelReceta(app, pj, est, rec, mats, libres) {
  const { character } = app.state;
  const eleg = app.ui.artEleg?.[rec.id] ?? {};
  const e = elegirIngredientes(character, est, rec, eleg);
  const motivo = bloqueo(app, pj, rec.horas) || motivoReceta(character, est, pj, rec, { horasLibres: libres });
  const p = producto(rec.sale.recurso);
  const taller = puesto(rec.puesto).taller;
  return html`<div class="art-panel">
    <header class="art-panel__head"><h4>${rec.icono} ${rec.nombre}</h4><button type="button" class="icon-btn" data-receta="" aria-label="Cerrar">✕</button></header>
    <ol class="art-panel__ing">${rec.ingredientes.map((ing, h) => {
      const ops = opcionesDe(ing, mats);
      const usado = e.usados?.find((u) => u.hueco === h)?.key ?? '';
      return html`<li><span>${ing.n} × ${ing.nombre}</span>${ops.length
        ? html`<select class="select select--sm" data-hueco="${h}" aria-label="${ing.nombre}">${ops.map((m) => html`<option value="${m.key}" ${m.key === (eleg[h] ?? usado) ? 'selected' : ''}>${m.nombre} · tienes ${m.n}</option>`)}</select>`
        : html`<span class="muted"><small>No tienes: ${fuentesTexto(ing)}</small></span>`}</li>`;
    })}</ol>
    <dl class="ofi-dl">
      <dt>Tirada</dt><dd>${pj.desglose[taller].atributo} ${signo(pj.B[taller])} contra CD ${cdReceta(rec)}${(pj.esp.has('tallista') && taller === 'banco') || (pj.esp.has('cerero') && p.categoria === 'cereria') ? ', con ventaja' : ''}</dd>
      <dt>Sale</dt><dd>${piezasDe(rec, pj)} × ${p.nombre.toLowerCase()}${rec.curado ? html` <small class="muted">· a la cava ${diasCurado(rec, pj)} días${rec.anejo ? `, +1 de calidad con ${rec.anejo} días más` : ''}</small>` : ''}</dd>
      ${p.efecto ? html`<dt>Efecto</dt><dd>${p.efecto}</dd>` : ''}
      ${p.racion ? html`<dt>Ración</dt><dd>Cuenta como ${p.racion === 1 ? '1 día' : `${p.racion} días`} de raciones y no se echa a perder.</dd>` : ''}
      ${p.cocina ? html`<dt>Cocina</dt><dd>Ingrediente de un punto más de calidad.</dd>` : ''}
      <dt>Maestría</dt><dd>+${xpReceta(rec)} XP</dd>
    </dl>
    <div class="art-panel__acciones">
      <button type="button" class="btn btn--gold" data-elaborar="${rec.id}" ${motivo ? 'disabled' : ''} title="${motivo}">${rec.icono} Elaborar (${rec.horas} h)</button>
      <label class="dom-doma__juego"><input type="checkbox" data-juego ${juegoActivo() ? 'checked' : ''}> Con minijuego</label>
    </div>
    ${motivo ? html`<p class="muted"><small>${motivo}</small></p>` : ''}
  </div>`;
}

/** De dónde sale un ingrediente que falta: «fruta (de tus oficios), sal gruesa (Mercado)…». */
function fuentesTexto(ing) {
  const OF = { ganadero: 'Ganadero', agricultura: 'Agricultura', caza: 'Caza', pesca: 'Pesca', recolector: 'Recolector', lenador: 'Leñador' };
  const partes = ing.de.map((f) => {
    if (f.startsWith('insumo:')) return `${insumo(f.slice(7))?.nombre.toLowerCase()} (Mercado)`;
    if (f.startsWith('tipo:')) return `${(COCINA.tipos[f.slice(5)]?.nombre ?? f.slice(5)).toLowerCase()} (de tus oficios)`;
    const [a, b, c] = f.split(':');
    if (a === 'cat') return `${FUENTES[b]?.categorias?.[c] ?? c} (${OF[b] ?? b})`;
    return `${nombreIngrediente(a, b).toLowerCase()} (${OF[a] ?? a})`;
  });
  return [...new Set(partes)].join(', ');
}

// ── La cava ───────────────────────────────────────────────────────────────

function vistaCava(app, pj, est) {
  const { dia } = app.state.ctx;
  const bl = bloqueo(app, pj);
  return html`<section class="card art-cava">
    <h3>🏚️ Cava <small class="muted">· ${est.cava.length}/${pj.estantes} estantes</small></h3>
    <p class="muted"><small>${A.cava.nota}</small></p>
    ${est.cava.length ? html`<ul class="art-estantes" role="list">${est.cava.map((x) => {
      const rec = A.recetas.find((r) => r.id === x.receta);
      const s = estadoEstante(x, dia);
      const total = Math.max(1, x.listo - x.desde);
      const pct = Math.round((Math.min(total, dia - x.desde) / total) * 100);
      return html`<li class="art-estante ${s.listo ? 'is-listo' : ''}">
        <span class="art-estante__icono" aria-hidden="true">${rec.icono}</span>
        <span class="art-estante__txt"><b>${x.n} × ${producto(rec.sale.recurso).nombre}</b>
          <small>${nombreCal(s.calidad)}${s.anejo ? ' (añejado)' : ''} · ${s.listo ? (s.faltanAnejo ? `listo · ${s.faltanAnejo === 1 ? 'mañana' : `en ${s.faltanAnejo} días`} gana calidad` : 'listo') : `faltan ${s.faltan} ${s.faltan === 1 ? 'día' : 'días'}`}</small>
          <span class="ofi-bar"><span class="ofi-bar__fill" data-i="${pct}"></span></span></span>
        <span class="art-estante__acc">
          <button type="button" class="btn btn--ghost btn--sm" data-sacar="${x.id}" ${s.listo && !bl ? '' : 'disabled'} title="${bl || (s.listo ? 'A tu Despensa del artesano' : 'Todavía no está')}">📦 Sacar</button>
          <button type="button" class="btn btn--ghost btn--sm" data-tirar="${x.id}" ${bl ? 'disabled' : ''} title="Tirarlo para hacer sitio">🗑️</button>
        </span>
      </li>`;
    })}</ul>` : html`<p class="muted">La cava está vacía. Los quesos curados, los encurtidos, las salazones, los ahumados y el jabón maduran aquí.</p>`}
  </section>`;
}

// ── Encargos ──────────────────────────────────────────────────────────────

/** Los clientes piden lo que puedes hacer con tus puestos (o, si aún no tienes, lo que conoces). */
const recetasEncargo = (pj) => {
  const conocidas = recetasConocidas(pj);
  const conPuesto = conocidas.filter((r) => pj.puestos.has(r.puesto));
  return conPuesto.length ? conPuesto : conocidas;
};

function vistaEncargos(app, pj, est) {
  const { character, ctx, pjId } = app.state;
  const ofertas = ofertasDelDia({ seed: pjId, dia: ctx.dia, recetas: recetasEncargo(pj), estado: est });
  const bl = bloqueo(app, pj);
  return html`<section class="card art-encargos">
    <h3>📜 Encargos <small class="muted">· ${est.encargos.length}/${A.encargos.max}</small></h3>
    <p class="muted"><small>Pagan más que el Tendero (y un 20 % más por cada calidad por encima de lo pedido). Si vence el plazo, el cliente se va sin pagar.</small></p>
    ${est.encargos.length ? html`<h4 class="min-sub">Aceptados</h4><ul class="art-ofertas" role="list">${est.encargos.map((e) => {
      const ok = piezasPara(character, e);
      return html`<li class="art-oferta">
        <span class="art-oferta__txt"><b>${textoEncargo(e)}</b><small>${e.cliente} · hasta el día ${e.hasta} (${e.hasta - ctx.dia === 0 ? 'hoy' : `${e.hasta - ctx.dia} d`}) · paga ${formatCp(e.pagoCp)}</small></span>
        <button type="button" class="btn btn--gold btn--sm" data-entregar="${e.id}" ${ok && !bl ? '' : 'disabled'} title="${bl || (ok ? 'Entregar desde tu Despensa' : 'No lo tienes en tu Despensa')}">📦 Entregar</button>
      </li>`;
    })}</ul>` : ''}
    <h4 class="min-sub">Ofertas de hoy</h4>
    ${ofertas.length ? html`<ul class="art-ofertas" role="list">${ofertas.map((o) => html`<li class="art-oferta">
        <span class="art-oferta__txt"><b>${textoEncargo(o)}</b><small>${o.cliente} · plazo ${o.hasta - ctx.dia} días · paga ${formatCp(o.pagoCp)}</small></span>
        <span class="art-oferta__acc">
          <button type="button" class="btn btn--ghost btn--sm" data-aceptar="${o.id}" ${bl || est.encargos.length >= A.encargos.max ? 'disabled' : ''}>✔️ Aceptar</button>
          <button type="button" class="btn btn--ghost btn--sm" data-rechazar="${o.id}" ${bl ? 'disabled' : ''} aria-label="Rechazar">✕</button>
        </span>
      </li>`)}</ul>` : html`<p class="muted"><small>Hoy no hay más ofertas. Vuelve mañana.</small></p>`}
  </section>`;
}

// ── Mercado ───────────────────────────────────────────────────────────────

function vistaMercado(app, pj, est) {
  const bl = bloqueo(app, pj);
  return html`<section class="card art-mercado">
    <h3>🛒 Mercado</h3>
    <h4 class="min-sub">Puestos del taller</h4>
    <ul class="art-ofertas" role="list">${Object.entries(A.puestos).map(([id, p]) => html`<li class="art-oferta">
      <span class="art-oferta__txt"><b>${p.icono} ${p.nombre}</b><small>${p.texto}</small></span>
      ${p.fija ? html`<span class="badge">Siempre lo tienes</span>` : pj.puestos.has(id) ? html`<span class="badge badge--accent">✔️ Tuyo</span>`
        : html`<button type="button" class="btn btn--ghost btn--sm" data-comprar-puesto="${id}" ${bl || pj.dineroCp < p.precioCp ? 'disabled' : ''}>${formatCp(p.precioCp)}</button>`}
    </li>`)}</ul>
    <h4 class="min-sub">Insumos</h4>
    <ul class="art-ofertas" role="list">${Object.entries(A.insumos).map(([id, x]) => html`<li class="art-oferta">
      <span class="art-oferta__txt"><b>${x.icono} ${x.nombre}</b><small>${formatCp(x.precioCp)} cada uno · tienes ${est.insumos[id] ?? 0}${x.texto ? ` · ${x.texto}` : ''}</small></span>
      <span class="art-oferta__acc">${A.packs.map((n) => html`<button type="button" class="btn btn--ghost btn--sm" data-insumo="${id}" data-n="${n}" ${bl || pj.dineroCp < n * x.precioCp || (est.insumos[id] ?? 0) + n > A.insumosMax ? 'disabled' : ''}>+${n} (${formatCp(n * x.precioCp)})</button>`)}</span>
    </li>`)}</ul>
  </section>`;
}

// ── Lateral ───────────────────────────────────────────────────────────────

function lateral(app, pj, est) {
  const despensa = Object.entries(contenidoDe(app.state.character, OFICIO)).filter(([, n]) => n > 0);
  const piezas = despensa.reduce((t, [, n]) => t + n, 0);
  return html`
    <section class="card min-miner-card">
      <h3>🧀 ${pj.nombre}</h3>
      ${Object.entries(A.talleres).map(([id, T]) => {
        const d = pj.desglose[id];
        return html`<div class="min-bonus"><b>${signo(pj.B[id])}</b><span>${T.icono} ${T.nombre}<small>${d.atributo} ${signo(d.mod)}${d.competencia ? ` · competencia ${signo(d.competencia)}` : ''}${d.maestria ? ` · maestría ${signo(d.maestria)}` : ''}${d.mueble ? ` · mueble ${signo(d.mueble)}` : ''}</small></span></div>`;
      })}
      <dl class="ofi-dl">
        <dt>Cava</dt><dd>${est.cava.length} de ${pj.estantes} estantes</dd>
        <dt>Despensa</dt><dd>${piezas} ${piezas === 1 ? 'pieza' : 'piezas'} <button type="button" class="btn btn--ghost btn--sm" data-ir-bolsa>🫙 Abrir</button></dd>
        <dt>Dinero</dt><dd>${formatCp(pj.dineroCp)}</dd>
      </dl>
    </section>
    ${tarjetaMaestria(app, OFICIO, pj, A.especialidades)}
    <p class="muted min-unit"><small>🫙 ${A.unidad.nota}</small></p>`;
}

// ── Acciones ──────────────────────────────────────────────────────────────

function conectar(el, app, meta, { pj, est }) {
  const { ctx, pjId, sheet } = app.state;
  const ch = () => app.state.character;
  const intento = () => est.tiradas ?? 0;

  async function guardar(estado, { gastoCp = 0, mensaje = '', base = null } = {}) {
    let c2 = guardarEstado(base ?? ch(), OFICIO, estado);
    if (gastoCp) {
      const p = pay(c2.equipment.coins, gastoCp);
      if (!p.ok) return toast('No te alcanza el dinero.', { type: 'warning' });
      c2 = { ...c2, equipment: { ...c2.equipment, coins: p.coins } };
    }
    await app.commit(c2, []);
    if (mensaje) toast(mensaje, { type: 'success' });
    return undefined;
  }

  /** Saca lo gastado de las bolsas y los insumos, y aplica la recompensa. */
  async function aplicar(r, { modo, titulo, estadoBase = est, mostrar = true }) {
    const j = app.horasHoy();
    let c1 = ch();
    let estado = gastarInsumos({ ...estadoBase, tiradas: intento() + 1 }, r.gasta ?? []);
    for (const g of r.gasta ?? []) {
      if (g.oficio !== 'insumo') c1 = tirarDeBolsa(c1, { oficio: g.oficio, recurso: g.recurso, calidad: g.calidad, n: g.n }).character;
    }
    if (r.cava) estado = { ...estado, cava: [...estado.cava, r.cava] };
    estado = anotar(estado, ctx.dia, r.log);
    const horas = r.horas ?? 0;
    const cans = horas ? cansancio({ pj, seed: `${pjId}:${ctx.dia}:art`, desde: j.horas, hasta: j.horas + horas, agotado: j.agotado }) : { agotado: j.agotado };
    const rec = aplicarRecompensa(c1, {
      oficio: OFICIO, def: DEF, rangoExtra: pj.rangoExtra, modo, titulo, lugar: 'Taller',
      lotes: r.lotes ?? [], xp: r.xp ?? 0, dano: 0, gastoCp: 0, ganaCp: r.pagoCp ?? 0, horas, horasInicio: j.horas, dia: ctx.dia, agotado: cans.agotado,
      estado, hpMax: sheet.hp.max, inspUsada: r.inspUsada, notas: r.log,
    });
    await app.commit(rec.character, rec.events);
    app.sincronizarFranja();
    if (cans.agotado && !j.agotado) toast('😩 Llevas demasiadas horas: quedas agotado (desventaja hasta mañana).', { type: 'warning' });
    if (!mostrar || !r.tirada) return toast(r.log, { type: 'success', duration: 7000 });
    const ir = await mostrarRecompensa({
      resumen: rec.resumen, def: DEF, oficio: meta, titulo, subtitulo: r.log, tono: r.arruinado ? 'malo' : 'bueno',
      tirada: r.tirada, tiradaTitulo: 'Tirada de artesanía',
      sinLotes: r.cava ? 'Está en la cava: sácalo cuando esté listo.' : '',
    });
    return trasRecompensa(app, OFICIO, ir, rec.resumen);
  }

  async function hacer(id) {
    const rec = A.recetas.find((r) => r.id === id);
    if (!rec) return undefined;
    const b = bloqueo(app, pj, rec.horas);
    if (b) return toast(b, { type: 'warning' });
    const j = app.horasHoy();
    const libres = HORAS_MAX - j.horas;
    const no = motivoReceta(ch(), est, pj, rec, { horasLibres: libres });
    if (no) return toast(no, { type: 'warning' });
    let bono = 0;
    let textoJuego = '';
    if (juegoActivo()) {
      const res = await jugarArtesania({ rec });
      if (!res) return undefined;
      bono = res.bono;
      textoJuego = res.texto;
    }
    const r = elaborar({ character: ch(), estado: est, pj, recetaId: id, elegidos: app.ui.artEleg?.[id] ?? {}, bono, seed: `${pjId}:${ctx.dia}:${intento()}`, dia: ctx.dia, horasLibres: libres });
    if (r.error) return toast(r.error, { type: 'warning' });
    return aplicar({ ...r, log: `${textoJuego && textoJuego !== 'Sin minijuego' ? `${textoJuego}. ` : ''}${r.log}` }, { modo: 'elaborar', titulo: rec.nombre });
  }

  async function sacar(id) {
    const r = sacarDeCava(est, id, ctx.dia);
    if (r.error) return toast(r.error, { type: 'warning' });
    return aplicar({ lotes: r.lotes, log: r.log, xp: 0, horas: 0 }, { modo: 'cava', titulo: 'De la cava', estadoBase: r.estado, mostrar: false });
  }

  async function tirar(id) {
    const ok = await confirmDialog({ title: '🗑️ Tirar de la cava', message: 'Se pierde lo que hay en ese estante. No se puede deshacer.', confirmLabel: 'Tirar', danger: true });
    if (!ok) return undefined;
    const r = tirarDeCava(est, id);
    return r.error ? toast(r.error, { type: 'warning' }) : guardar(anotar(r.estado, ctx.dia, r.log), { mensaje: r.log });
  }

  async function entregarEncargo(id) {
    const r = entregar(ch(), est, id, ctx.dia);
    if (r.error) return toast(r.error, { type: 'warning' });
    return aplicar({ ...r, horas: 0, lotes: [] }, { modo: 'encargo', titulo: 'Encargo entregado', estadoBase: r.estado, mostrar: false });
  }

  const zonaSeccion = () => el.querySelector('[data-art-seccion]');

  el.onclick = async (ev) => {
    const t = ev.target;
    const sec = t.closest('[data-seccion]')?.dataset.seccion;
    if (sec) { app.ui.artSeccion = sec; return renderPantalla(el, app, meta); }
    const recSel = t.closest('[data-receta]');
    if (recSel) {
      app.ui.artSel = recSel.dataset.receta === app.ui.artSel ? null : recSel.dataset.receta || null;
      renderPantalla(el, app, meta);
      if (app.ui.artSel) zonaSeccion()?.querySelector('.art-panel')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
      return undefined;
    }
    const elab = t.closest('[data-elaborar]')?.dataset.elaborar;
    if (elab) return bloquear(el, () => hacer(elab), 'Algo salió mal en el taller.');
    const sac = t.closest('[data-sacar]')?.dataset.sacar;
    if (sac) return bloquear(el, () => sacar(sac), 'No se pudo sacar.');
    const tir = t.closest('[data-tirar]')?.dataset.tirar;
    if (tir) return bloquear(el, () => tirar(tir), 'No se pudo.');
    const ent = t.closest('[data-entregar]')?.dataset.entregar;
    if (ent) return bloquear(el, () => entregarEncargo(ent), 'No se pudo entregar.');
    const acep = t.closest('[data-aceptar]')?.dataset.aceptar;
    const rech = t.closest('[data-rechazar]')?.dataset.rechazar;
    if (acep || rech) {
      const o = ofertasDelDia({ seed: pjId, dia: ctx.dia, recetas: recetasEncargo(pj), estado: est }).find((x) => x.id === (acep ?? rech));
      const r = acep ? aceptar(est, o, ctx.dia) : rechazar(est, rech, ctx.dia);
      if (r.error) return toast(r.error, { type: 'warning' });
      return bloquear(el, () => guardar(acep ? anotar(r.estado, ctx.dia, r.texto) : r.estado, { mensaje: r.texto }), 'No se pudo.');
    }
    const cp = t.closest('[data-comprar-puesto]')?.dataset.comprarPuesto;
    if (cp) {
      const p = puesto(cp);
      const ok = await confirmDialog({ title: `${p.icono} ${p.nombre}`, message: `Cuesta ${formatCp(p.precioCp)} y es tuyo para siempre.`, confirmLabel: 'Comprar' });
      if (!ok) return undefined;
      const r = comprarPuesto(est, cp, { dineroCp: pj.dineroCp });
      return r.error ? toast(r.error, { type: 'warning' }) : bloquear(el, () => guardar(anotar(r.estado, ctx.dia, r.texto), { gastoCp: r.gastoCp, mensaje: r.texto }), 'No se pudo comprar.');
    }
    const ins = t.closest('[data-insumo]');
    if (ins) {
      const r = comprarInsumo(est, ins.dataset.insumo, Number(ins.dataset.n), { dineroCp: pj.dineroCp });
      return r.error ? toast(r.error, { type: 'warning' }) : bloquear(el, () => guardar(r.estado, { gastoCp: r.gastoCp, mensaje: r.texto }), 'No se pudo comprar.');
    }
    if (t.closest('[data-ir-bolsa]')) return app.irA({ tab: 'bolsas', bolsa: OFICIO });
    const esp = t.closest('[data-especialidad]')?.dataset.especialidad;
    if (esp) return especialidadUI(app, OFICIO, meta, A.especialidades, esp, pj.rangoExtra);
    if (t.closest('[data-inspiracion]')) return inspiracionUI(app);
    if (t.closest('[data-a]')?.dataset.a === 'volver-lobby') return app.irA({ oficio: null });
    return undefined;
  };
  el.onchange = (ev) => {
    if (ev.target.matches('[data-juego]')) { activarJuego(ev.target.checked); return undefined; }
    const h = ev.target.closest('[data-hueco]');
    if (h && app.ui.artSel) {
      app.ui.artEleg = { ...(app.ui.artEleg ?? {}), [app.ui.artSel]: { ...(app.ui.artEleg?.[app.ui.artSel] ?? {}), [h.dataset.hueco]: h.value } };
      renderPantalla(el, app, meta);
    }
    return undefined;
  };
  el.oninput = null;
}
