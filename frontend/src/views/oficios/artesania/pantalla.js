// Pantalla de la Artesanía (AgSt 2.63): dos talleres —la Despensa (lácteos,
// conservas, salazones, ahumados, velas y jabón) y el Banco de tallar—, la
// CAVA donde madura lo que se cura, los ENCARGOS de clientes y el MERCADO
// (puestos e insumos). La lógica está en domain/oficios/artesania; aquí sólo
// se pinta y se guarda.
import { textoBloqueo, avisoOficio } from '../actividad.js';
import { html, setHtml } from '../../../ui/dom.js';
import { toast, confirmDialog, openDialog } from '../../../ui/feedback.js';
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
// 2.64: tres muebles (Despensa, Taller y Joyero) en lugar de dos listas.
const MUEBLES = Object.keys(A.secciones);
const SECCIONES = [...MUEBLES.map((id) => [id, `${A.secciones[id].icono} ${A.secciones[id].nombre}`]), ['cava', '🏚️ Cava'], ['encargos', '📜 Encargos'], ['mercado', '🛒 Mercado']];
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
  if (app.ui.artSeccion === 'banco') app.ui.artSeccion = 'taller'; // pestaña de la 2.63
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
        <div class="coc-tabs" role="tablist">${SECCIONES.map(([id, txt]) => html`<button type="button" role="tab" class="chip-toggle ${id === seccion ? 'is-on' : ''}" aria-selected="${id === seccion}" data-seccion="${id}">${txt}${id === 'cava' && listos ? html` <span class="badge badge--accent">${listos}</span>` : ''}${id === 'encargos' && est.encargos.length ? html` <span class="badge">${est.encargos.length}</span>` : ''}</button>`)}</div>
        <div data-art-seccion>
          ${MUEBLES.includes(seccion) ? vistaMueble(app, pj, est, seccion) : ''}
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

/**
 * Un mueble (Despensa, Taller o Joyero): una balda por puesto, y en cada
 * balda las recetas como objetos que se tocan. Brillan las que puedes hacer
 * ya; las que te faltan ingredientes, apagadas; las que no conoces, en
 * sombra con un candado.
 */
function vistaMueble(app, pj, est, seccion) {
  const { character } = app.state;
  const S = A.secciones[seccion];
  const conocidas = new Set(recetasConocidas(pj));
  const libres = HORAS_MAX - app.horasHoy().horas;
  const baldas = Object.keys(A.puestos)
    .map((id) => ({ id, p: A.puestos[id], recetas: A.recetas.filter((r) => r.seccion === seccion && r.puesto === id) }))
    .filter((b) => b.recetas.length);
  const listas = A.recetas.filter((r) => r.seccion === seccion && conocidas.has(r) && !motivoReceta(character, est, pj, r, { horasLibres: libres })).length;
  return html`<section class="art-mueble art-mueble--${S.estilo}" aria-label="${S.nombre}">
    <header class="art-mueble__cartel">
      <h3>${S.icono} ${S.nombre}</h3>
      <p><small>${S.texto} ${listas ? html`<b>${listas === 1 ? '1 cosa lista para hacer' : `${listas} cosas listas para hacer`}.</b>` : 'Toca algo para ver qué te falta.'}</small></p>
    </header>
    <div class="art-mueble__cuerpo">
      ${baldas.map((b) => {
        const tiene = pj.puestos.has(b.id);
        return html`<div class="art-balda ${tiene ? '' : 'is-cerrada'}">
          <div class="art-balda__objetos" role="list">${b.recetas.map((r) => objeto(character, est, pj, r, { conoce: conocidas.has(r), tiene, libres }))}</div>
          <div class="art-balda__tabla"><span class="art-balda__placa">${b.p.icono} ${b.p.nombre}${tiene ? '' : ' · 🔒 se compra en el Mercado'}</span></div>
        </div>`;
      })}
    </div>
  </section>
  <p class="muted"><small>Calidad = Común + la de los ingredientes + la tirada (el minijuego suma). Un 1 natural o fallar por 5 o más lo echa a perder. Lo que se cura va a la 🏚️ Cava.</small></p>`;
}

/** Un objeto de la balda: el frasco, la vela o la joya de una receta. */
function objeto(character, est, pj, r, { conoce, tiene, libres }) {
  const motivo = conoce ? motivoReceta(character, est, pj, r, { horasLibres: libres }) : '';
  const estado = !conoce ? 'is-lock' : !tiene ? 'is-sinpuesto' : motivo ? 'is-falta' : 'is-lista';
  const titulo = !conoce ? `Desde el rango ${RANGOS[r.rango]?.nombre ?? r.rango}` : motivo || `Listo para hacer: ${r.horas} h`;
  return html`<button type="button" role="listitem" class="art-obj ${estado}" data-receta="${r.id}" title="${titulo}" aria-label="${r.nombre}: ${titulo}">
    <span class="art-obj__envase" aria-hidden="true"><span class="art-obj__icono">${r.icono}</span>${r.curado ? html`<i class="art-obj__marca" title="Va a la cava">🏚️</i>` : ''}</span>
    <span class="art-obj__nombre">${conoce ? r.nombre : '???'}</span>
    <span class="art-obj__estado" aria-hidden="true">${!conoce ? `🔒 ${RANGOS[r.rango]?.nombre ?? ''}` : estado === 'is-lista' ? '✨ ¡Lista!' : estado === 'is-sinpuesto' ? '🔒 Sin puesto' : '⚠️ Falta algo'}</span>
  </button>`;
}

/** Contenido de la ficha de una receta (en un diálogo). */
function fichaReceta(app, pj, est, rec, eleg) {
  const { character } = app.state;
  const mats = ingredientesDe(character, est);
  const libres = HORAS_MAX - app.horasHoy().horas;
  const e = elegirIngredientes(character, est, rec, eleg);
  const motivo = bloqueo(app, pj, rec.horas) || motivoReceta(character, est, pj, rec, { horasLibres: libres });
  const p = producto(rec.sale.recurso);
  const taller = puesto(rec.puesto).taller;
  const ventaja = (pj.esp.has('tallista') && taller === 'banco') || (pj.esp.has('cerero') && p.categoria === 'cereria');
  return html`<div class="art-ficha">
    <div class="art-ficha__hero"><span class="art-ficha__icono" aria-hidden="true">${rec.icono}</span>
      <div><b>${piezasDe(rec, pj)} × ${p.nombre}</b><small class="muted">${puesto(rec.puesto).icono} ${puesto(rec.puesto).nombre} · ${rec.horas} h${rec.curado ? ` · cava ${diasCurado(rec, pj)} días` : ''}</small></div></div>
    <h4 class="min-sub">Ingredientes</h4>
    <ol class="art-panel__ing">${rec.ingredientes.map((ing, h) => {
      const ops = opcionesDe(ing, mats);
      const hay = ops.reduce((t, m) => t + m.n, 0);
      const usado = e.usados?.find((u) => u.hueco === h)?.key ?? '';
      return html`<li class="${hay >= ing.n ? 'is-ok' : 'is-falta'}"><span>${hay >= ing.n ? '✅' : '❌'} ${ing.n} × ${ing.nombre}</span>${ops.length
        ? html`<select class="select select--sm" data-hueco="${h}" aria-label="${ing.nombre}">${ops.map((m) => html`<option value="${m.key}" ${m.key === (eleg[h] ?? usado) ? 'selected' : ''}>${m.nombre} · tienes ${m.n}</option>`)}</select>`
        : html`<small class="muted">Sale de: ${fuentesTexto(ing)}</small>`}</li>`;
    })}</ol>
    <dl class="ofi-dl">
      <dt>Tirada</dt><dd>${pj.desglose[taller].atributo} ${signo(pj.B[taller])} contra CD ${cdReceta(rec)}${ventaja ? ', con ventaja' : ''}</dd>
      ${rec.curado ? html`<dt>Cava</dt><dd>Lista en ${diasCurado(rec, pj)} días${rec.anejo ? `; con ${rec.anejo} días más gana un punto de calidad` : ''}.</dd>` : ''}
      ${p.efecto ? html`<dt>Efecto</dt><dd>${p.efecto}</dd>` : ''}
      ${p.racion ? html`<dt>Ración</dt><dd>Cuenta como ${p.racion === 1 ? '1 día' : `${p.racion} días`} de raciones y no se echa a perder.</dd>` : ''}
      ${p.cocina ? html`<dt>Cocina</dt><dd>Ingrediente de un punto más de calidad.</dd>` : ''}
      <dt>Maestría</dt><dd>+${xpReceta(rec)} XP</dd>
    </dl>
    <div class="art-panel__acciones">
      <button type="button" class="btn btn--gold" data-elaborar ${motivo ? 'disabled' : ''}>${rec.icono} Elaborar (${rec.horas} h)</button>
      <label class="dom-doma__juego"><input type="checkbox" data-juego ${juegoActivo() ? 'checked' : ''}> Con minijuego (${A.talleres[taller].juego.titulo})</label>
    </div>
    ${motivo ? html`<p class="ofi-warn"><small>${motivo}</small></p>` : ''}
  </div>`;
}

/** Abre la ficha de una receta. → true si pulsó «Elaborar». */
function abrirReceta(app, pj, est, rec) {
  return openDialog({
    title: `${rec.icono} ${rec.nombre}`,
    size: 'md',
    className: 'dialog--art-ficha',
    render(body, close) {
      const pintar = () => {
        setHtml(body, fichaReceta(app, pj, est, rec, app.ui.artEleg?.[rec.id] ?? {}));
        body.querySelector('[data-elaborar]').onclick = () => close(true);
      };
      body.addEventListener('change', (ev) => {
        if (ev.target.matches('[data-juego]')) return activarJuego(ev.target.checked);
        const h = ev.target.closest('[data-hueco]');
        if (!h) return undefined;
        app.ui.artEleg = { ...(app.ui.artEleg ?? {}), [rec.id]: { ...(app.ui.artEleg?.[rec.id] ?? {}), [h.dataset.hueco]: h.value } };
        return pintar();
      });
      pintar();
    },
  });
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


  el.onclick = async (ev) => {
    const t = ev.target;
    const sec = t.closest('[data-seccion]')?.dataset.seccion;
    if (sec) { app.ui.artSeccion = sec; return renderPantalla(el, app, meta); }
    const recId = t.closest('[data-receta]')?.dataset.receta;
    if (recId) {
      const rec = A.recetas.find((r) => r.id === recId);
      if (!rec) return undefined;
      if (!recetasConocidas(pj).includes(rec)) return toast(`🔒 ${rec.nombre}: la aprendes en el rango ${RANGOS[rec.rango]?.nombre ?? rec.rango}.`, { type: 'info' });
      const hacerla = await abrirReceta(app, pj, est, rec);
      return hacerla ? bloquear(el, () => hacer(recId), 'Algo salió mal en el taller.') : undefined;
    }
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
  el.onchange = null;
  el.oninput = null;
}
