// Pantalla de la Construcción (AgSt 2.55): el Acopio (labrar sillares,
// desbastar vigas, mezclar argamasa), las obras de los Terrenos del PJ (con el
// minijuego «A plomo»), los encargos de obra y el mercado. Toda la lógica está
// en domain/oficios/construccion; aquí sólo se pinta y se guarda.
import './construccion.css';
import { textoBloqueo, avisoOficio } from '../actividad.js';
import { html, setHtml } from '../../../ui/dom.js';
import { toast } from '../../../ui/feedback.js';
import { formatCp, pay } from '../../../domain/money.js';
import { HORAS_MAX } from '../../../domain/oficios/core/estado.js';
import { MUESCAS_MAX } from '../../../domain/oficios/core/herramienta.js';
import { aplicarRecompensa, guardarEstado, tirarDeBolsa, contenidoDe } from '../../../domain/oficios/core/recompensas.js';
import { cansancio } from '../../../domain/oficios/core/cansancio.js';
import { CONS as C, DEF, tipoPreparado, textoMateriales } from '../../../domain/oficios/construccion/datos.js';
import { construccionVacia, anotar, trabajo } from '../../../domain/oficios/construccion/estado.js';
import { perfilConstructor, herramientasRotasCons } from '../../../domain/oficios/construccion/perfil.js';
import { brutosDe, ingredientesArgamasa, preparar, mezclar, cdPreparar, baldesPorTanda } from '../../../domain/oficios/construccion/taller.js';
import { trabajarObra, motivoObra, margenObra, cdObra, diasObra, pideAndamio } from '../../../domain/oficios/construccion/obras.js';
import { ofertasDelDia, aceptar, rechazar, vencidos, textoEncargo, trabajarEncargo, motivoEncargo, materialesPara, calidadEncargo } from '../../../domain/oficios/construccion/encargos.js';
import { comprarEstacion, alquilarEstacion, herramientasTienda, comprarHerramienta } from '../../../domain/oficios/construccion/compras.js';
import { aplicarColores, signo } from '../comun.js';
import { mostrarRecompensa } from '../recompensa.js';
import { trasRecompensa } from '../despues.js';
import { tarjetaComprador } from '../bolsas.js';
import { inspiracionUI, tarjetaMaestria, especialidadUI, bloquear, repararUI, repararConjuroUI, puedeReparar } from '../lateral.js';
import { escenaObra } from './escena.js';
import { jugarPlomo, plomoActivo, activarPlomo } from './plomo.js';

const OFICIO = 'construccion';
const SECCIONES = [['acopio', '🧱 Acopio'], ['obras', '🏗️ Obras'], ['encargos', '📜 Encargos'], ['mercado', '🛒 Mercado']];
const CAL_OBRA_TXT = { precaria: 'Precaria', comun: 'Común', buena: 'Buena', excelente: 'Excelente' };
const P = C.preparar;

export function renderPantalla(el, app, meta) {
  const { character, sheet, ctx } = app.state;
  const est = character.oficios?.estado?.[OFICIO] ?? construccionVacia();
  const pj = perfilConstructor(character, sheet, est, { dia: ctx.dia });
  pj.agotado = app.horasHoy().agotado === true;
  const seccion = SECCIONES.some(([id]) => id === app.ui.conSeccion) ? app.ui.conSeccion : 'acopio';
  const acopio = cuentaAcopio(character);
  const solo = !ctx.puede;
  if (seccion === 'obras') pedirObras(el, app, meta);

  setHtml(el, html`
    <div class="min-layout">
      <div class="min-main">
        <div class="min-nav">
          <button type="button" class="btn btn--ghost btn--sm" data-a="volver-lobby">← Todos los oficios</button>
          <h2 class="min-title">${meta.icono} ${meta.nombre}</h2>
          <button type="button" class="btn btn--ghost btn--sm" data-guia="construccion">📖 Guía</button>
        </div>
        ${solo ? html`<p class="ofi-warn">${ctx.razon} Puedes mirar tu obra, pero no trabajar.</p>` : ''}
        ${pj.hp.actual <= 0 ? html`<p class="ofi-warn">Sin puntos de golpe no puedes trabajar: descansa primero.</p>` : ''}
        ${app.actividadEnCurso() ? avisoOficio(app, textoBloqueo(app)) : ''}
        <div class="con-escena-wrap">${escenaObra({ tiene: pj.estaciones, ...acopio })}</div>
        <div class="coc-tabs" role="tablist">${SECCIONES.map(([id, txt]) => html`<button type="button" role="tab" class="chip-toggle ${id === seccion ? 'is-on' : ''}" aria-selected="${id === seccion}" data-seccion="${id}">${txt}${id === 'encargos' && est.encargos.length ? html` <span class="badge">${est.encargos.length}</span>` : ''}</button>`)}</div>
        <div data-con-seccion>
          ${seccion === 'acopio' ? vistaAcopio(app, pj) : ''}
          ${seccion === 'obras' ? vistaObras(app, pj) : ''}
          ${seccion === 'encargos' ? vistaEncargos(app, pj, est) : ''}
          ${seccion === 'mercado' ? vistaMercado(app, pj, est) : ''}
        </div>
        ${est.diario.length ? html`<section class="card"><h4 class="min-sub">Diario de obra</h4>
          <ol class="min-log">${est.diario.slice(0, 10).map((l) => html`<li><span class="min-log__h">D${l.dia}</span> ${l.texto}</li>`)}</ol></section>` : ''}
      </div>
      <aside class="min-side">${lateral(app, pj, acopio)}</aside>
    </div>`);
  aplicarColores(el);
  for (const f of el.querySelectorAll('.ofi-bar__fill[data-i]')) f.style.width = `${f.dataset.i}%`;
  conectar(el, app, meta, { pj, est });
}

/** Sillares, vigas y baldes de argamasa en el Acopio. */
function cuentaAcopio(character) {
  const out = { sillares: 0, vigas: 0, baldes: 0 };
  for (const [k, n] of Object.entries(contenidoDe(character, OFICIO))) {
    const t = tipoPreparado(k.split('|')[0]);
    if (t === 'sillar') out.sillares += n;
    if (t === 'viga') out.vigas += n;
    if (t === 'argamasa') out.baldes += n;
  }
  return out;
}

/** Lo que bloquea trabajar (o '' si se puede). */
function bloqueo(app, pj, horas) {
  const { ctx } = app.state;
  if (!ctx.puede) return ctx.razon;
  if (pj.hp.actual <= 0) return 'Sin puntos de golpe no puedes trabajar.';
  if (app.actividadEnCurso()) return textoBloqueo(app);
  if (HORAS_MAX - app.horasHoy().horas < horas) return `No te quedan ${horas} horas hoy.`;
  return '';
}

const numero = (app, k, max) => Math.max(1, Math.min(Math.max(1, max), Math.trunc(Number(app.ui[k])) || 1));
const selectN = (campo, max, n, nombre) => html`<label class="sas-n">${nombre} <select class="select select--sm" data-con-campo="${campo}">${Array.from({ length: Math.max(1, max) }, (_, i) => html`<option value="${i + 1}" ${i + 1 === n ? 'selected' : ''}>${i + 1}</option>`)}</select></label>`;
const tiradaTxt = (pj, cd, bono = 0) => `d20 ${signo(pj.B + (pj.herramienta?.bono ?? 0) + bono)} (Fuerza${pj.herramienta?.bono ? ', herramientas' : ''}) contra CD ${cd}`;

// ── Acopio: sillares, vigas y argamasa ────────────────────────────────────

function vistaAcopio(app, pj) {
  const ch = app.state.character;
  const brutos = brutosDe(ch);
  const tarjeta = (tipo) => {
    const cfg = P[tipo];
    const lista = brutos.filter((b) => b.tipo === tipo);
    const campoK = tipo === 'sillar' ? 'conSillarKey' : 'conVigaKey';
    const campoN = tipo === 'sillar' ? 'conSillarN' : 'conVigaN';
    const k = lista.some((b) => b.key === app.ui[campoK]) ? app.ui[campoK] : lista[0]?.key ?? '';
    const b = lista.find((x) => x.key === k);
    const max = Math.min(P.max, b?.piezas ?? 1);
    const n = numero(app, campoN, max);
    const falta = cfg.estacion && !pj.estaciones.has(cfg.estacion) ? `Necesitas el ${C.estaciones[cfg.estacion].nombre.toLowerCase()} (Mercado).` : '';
    const vacio = tipo === 'sillar' ? 'No tienes caliza, arenisca ni granito: sácalos en la Cantera.' : 'No tienes pino ni roble: tálalos en el Leñador.';
    const razon = !lista.length ? vacio : !b?.piezas ? `Cada ${tipo} gasta ${cfg.gasta}: te falta material.` : falta || bloqueo(app, pj, cfg.horas * n);
    return html`<section class="card sas-proceso"><h4 class="min-sub">${cfg.icono} ${cfg.nombre} <small class="muted">· ${cfg.texto}</small></h4>
      ${lista.length ? html`<div class="sas-fila"><select class="select select--sm" data-con-campo="${campoK}">${lista.map((x) => html`<option value="${x.key}" ${x.key === k ? 'selected' : ''}>${x.nombre} · ${x.n} (para ${x.piezas})</option>`)}</select> ${selectN(campoN, max, n, tipo === 'sillar' ? 'Sillares' : 'Vigas')}</div>` : ''}
      ${b ? html`<p class="muted"><small>${tiradaTxt(pj, cdPreparar(b.sale))} · gasta ${cfg.gasta * n} · sale ${C.recursos[b.sale].nombre.toLowerCase()}</small></p>` : ''}
      <button type="button" class="btn btn--gold" data-con-preparar="${tipo}" ${razon ? 'disabled' : ''} title="${razon}">${tipo === 'sillar' ? 'Labrar' : 'Desbastar'} · ${cfg.horas * n} h</button>
      ${razon ? html`<p class="muted"><small>${razon}</small></p>` : ''}</section>`;
  };
  const ing = ingredientesArgamasa(ch);
  const sum = (l) => l.reduce((t, x) => t + x.n, 0);
  const maxA = Math.min(P.max, sum(ing.cal), sum(ing.liga));
  const nA = numero(app, 'conArgN', maxA);
  const razonA = !maxA ? 'Te falta caliza y yeso o arcilla de la Cantera (uno de cada por tanda).' : bloqueo(app, pj, P.argamasa.horas * nA);
  return html`
    <p class="muted coc-ayuda"><small>En una obra de tus Terrenos, cada sillar o viga cuenta como <b>${P.cuenta}</b> unidades de su piedra o madera y sube la calidad. Con <b>${C.argamasaObra.n}</b> baldes de argamasa, la obra dura un ${Math.round(C.argamasaObra.reduce * 100)} % menos. Se usan solos al empezar la obra en la Tienda.</small></p>
    ${tarjeta('sillar')}
    ${tarjeta('viga')}
    <section class="card sas-proceso"><h4 class="min-sub">🪣 ${P.argamasa.nombre} <small class="muted">· ${P.argamasa.texto}</small></h4>
      <p class="muted"><small>Tienes ${sum(ing.cal)} de caliza y ${sum(ing.liga)} de yeso o arcilla · ${tiradaTxt(pj, cdPreparar('argamasa'))} · ${baldesPorTanda(pj)} baldes por tanda</small></p>
      ${maxA ? html`<div class="sas-fila">${selectN('conArgN', maxA, nA, 'Tandas')}</div>` : ''}
      <button type="button" class="btn btn--gold" data-con-mezclar ${razonA ? 'disabled' : ''} title="${razonA}">Mezclar · ${P.argamasa.horas * nA} h</button>
      ${razonA ? html`<p class="muted"><small>${razonA}</small></p>` : ''}</section>`;
}

// ── Obras de los Terrenos ─────────────────────────────────────────────────

/** Identifica una obra de la lista (un terreno propio tiene una sola; en una Alianza, por edificio). */
const claveObra = (o) => (o.tipo === 'alianza' ? `a:${o.plotId}:${o.uid}` : `t:${o.plotId}`);

/** Carga (una vez por día y vuelta a la sección) las obras en marcha del PJ. */
function pedirObras(el, app, meta) {
  const { ctx, pjId } = app.state;
  const c = app.ui.conObras;
  if (c && (c.cargando || (c.dia === ctx.dia && c.pj === pjId))) return;
  app.ui.conObras = { cargando: true, dia: ctx.dia, pj: pjId, lista: c?.lista ?? [] };
  // 2.57: las de los Terrenos propios y, si es PJ de campaña, las de sus Alianzas.
  const alianza = app.service.obrasAlianza(app.state.record).catch(() => ({ obras: [], error: true }));
  Promise.all([app.service.obrasConstruccion(pjId), alianza])
    .then(([r, a]) => { app.ui.conObras = { dia: ctx.dia, pj: pjId, lista: [...(r.obras ?? []), ...(a.obras ?? [])], ...(a.error ? { aviso: 'No se pudieron leer las obras de tu Alianza.' } : {}) }; })
    .catch(() => { app.ui.conObras = { dia: ctx.dia, pj: pjId, lista: [], error: 'No se pudo leer el mercado: inténtalo de nuevo.' }; })
    .finally(() => { if (app.ui.conSeccion === 'obras' && el.isConnected) renderPantalla(el, app, meta); });
}

function vistaObras(app, pj) {
  const { ctx, pjId } = app.state;
  const c = app.ui.conObras ?? { cargando: true, lista: [] };
  const lista = c.lista ?? [];
  return html`<section class="card con-obras">
    <label class="sas-juego-toggle"><input type="checkbox" data-con-juego ${plomoActivo() ? 'checked' : ''}> Minijuego «A plomo» al trabajar (suma de −1 a +3)</label>
    <p class="muted"><small>${C.obras.texto} Entre todos se puede adelantar como mucho la mitad de los días; cada uno, ${C.obras.porPjDia} por día.</small></p>
    ${c.error ? html`<p class="ofi-warn">${c.error}</p>` : ''}
    ${c.aviso ? html`<p class="muted"><small>⚠️ ${c.aviso}</small></p>` : ''}
    ${c.cargando && !lista.length ? html`<p class="muted">Mirando tus Terrenos…</p>` : ''}
    ${!c.cargando && !lista.length && !c.error ? html`<p class="muted">No tienes ninguna obra en marcha. Empieza una en <b>Tienda › Terrenos</b> (los sillares, las vigas y la argamasa del Acopio se usan solos), o mejora allí un edificio. En una campaña, también salen las obras y mejoras de tu Alianza.</p>` : ''}
    <div class="con-lista">${lista.map((o) => tarjetaObra(app, pj, o, ctx.dia, pjId))}</div>
    <button type="button" class="btn btn--ghost btn--sm" data-con-recargar>↻ Volver a mirar</button>
  </section>`;
}

function tarjetaObra(app, pj, o, dia, pjIdPropio) {
  const w = o.works;
  // En una Alianza, el límite por día es de cada PJ de la campaña.
  const pjId = o.tipo === 'alianza' ? o.pcId : pjIdPropio;
  const m = margenObra(w, { dia, pjId });
  const motivo = motivoObra(pj, w, { dia, pjId }) || bloqueo(app, pj, C.obras.horas);
  const dias = diasObra(w);
  const hecho = Math.max(0, Math.min(100, Math.round(((dia - w.start) / Math.max(1, w.ends - w.start)) * 100)));
  const faltan = Math.max(0, w.ends - dia);
  return html`<article class="con-obra">
    <header><span class="con-obra__icono">${o.icono}</span><div><b>${o.edificio}</b><br>
      <small class="muted">${o.terreno}${o.lugar ? ` · ${o.lugar}` : ''}</small></div>
      <span class="badge" title="Calidad prevista">${CAL_OBRA_TXT[w.quality] ?? 'Común'}</span></header>
    <div class="ofi-bar" title="${hecho} % hecho"><span class="ofi-bar__fill" data-i="${hecho}"></span></div>
    <p class="muted"><small>Termina el día <b>${w.ends}</b> (${faltan === 1 ? 'falta 1 día' : `faltan ${faltan} días`}) · obra de ${dias} días · ${tiradaTxt(pj, cdObra(w))}${pideAndamio(w) ? ' · 🪜 pide andamio' : ''}</small><br>
      <small class="muted">Adelantados ${m.quitados} de ${m.tope} · ${m.max ? `hoy puedes adelantar ${m.max}` : 'hoy ya no se puede adelantar más (sí mejorar la calidad)'} · éxitos ${w.ayuda?.exitos ?? 0} (cada ${C.obras.calidadCada}, sube la calidad)</small></p>
    <button type="button" class="btn btn--gold btn--sm" data-con-obra="${claveObra(o)}" ${motivo ? 'disabled' : ''} title="${motivo}">🏗️ Trabajar · ${C.obras.horas} h</button>
    ${motivo ? html`<p class="muted"><small>${motivo}</small></p>` : ''}
  </article>`;
}

// ── Encargos ──────────────────────────────────────────────────────────────

function vistaEncargos(app, pj, est) {
  const { ctx, pjId, character } = app.state;
  const { vigentes, vencidos: idos } = vencidos(est, ctx.dia);
  const ofertas = ofertasDelDia({ seed: pjId, dia: ctx.dia, nivel: pj.nivel, estado: est });
  const lleno = est.encargos.length >= C.encargos.max;
  const extras = (t) => [t.materiales ? `lleva ${textoMateriales(t.materiales)}` : '', t.andamio ? '🪜 en altura (andamio)' : '', `CD ${t.cd}`].filter(Boolean).join(' · ');
  return html`<section class="card sas-encargos">
    <label class="sas-juego-toggle"><input type="checkbox" data-con-juego ${plomoActivo() ? 'checked' : ''}> Minijuego «A plomo» al trabajar (suma de −1 a +3)</label>
    <h4 class="min-sub">Tus encargos <small class="muted">(${est.encargos.length}/${C.encargos.max})</small></h4>
    ${est.encargos.length ? html`<ul class="sas-encargos__lista">
      ${vigentes.map((e) => {
        const t = trabajo(e.trabajo);
        const motivo = motivoEncargo(character, pj, e, ctx.dia) || bloqueo(app, pj, C.obras.horas);
        const mats = e.puestos ? '' : materialesPara(character, e);
        const pct = Math.round((e.avance / e.dias) * 100);
        return html`<li class="con-encargo"><span><b>${t.icono} ${e.cliente}</b>: ${textoEncargo(e)}<br>
          <small class="muted">Paga ${formatCp(e.pagoCp)}+ · ${e.hasta === ctx.dia ? 'vence hoy' : `hasta el día ${e.hasta}`} · ${extras(t)} · si terminas ahora quedaría ${CAL_OBRA_TXT[calidadEncargo(e)].toLowerCase()}</small>
          <span class="ofi-bar" title="${e.avance} de ${e.dias} días"><span class="ofi-bar__fill" data-i="${pct}"></span></span>
          ${mats ? html`<small class="${mats.faltan ? 'coc-motivo' : 'muted'}">${mats.faltan ? `Para empezar te faltan: ${mats.faltan}` : '✅ Tienes los materiales en el Acopio: se llevan en la primera jornada.'}</small>` : ''}</span>
          <button type="button" class="btn btn--gold btn--sm" data-con-encargo="${e.id}" ${motivo ? 'disabled' : ''} title="${motivo}">Trabajar · ${C.obras.horas} h</button></li>`;
      })}
      ${idos.map((e) => html`<li class="is-vencido"><span><b>${e.cliente}</b>: ${textoEncargo(e)}<br><small class="muted">El plazo venció: se fue sin pagar.</small></span>
        <button type="button" class="btn btn--ghost btn--sm" data-con-olvidar="${e.id}">Quitar</button></li>`)}
    </ul>` : html`<p class="muted">No tienes encargos.</p>`}
    <h4 class="min-sub">Clientes de hoy</h4>
    ${ofertas.length ? html`<ul class="sas-encargos__lista">${ofertas.map((o) => {
      const t = trabajo(o.trabajo);
      return html`<li><span><b>${t.icono} ${o.cliente}</b> quiere: ${textoEncargo(o)}<br><small class="muted">Paga ${formatCp(o.pagoCp)} · plazo hasta el día ${o.hasta} · ${extras(t)}</small></span>
      <span class="sas-acciones"><button type="button" class="btn btn--sm" data-con-aceptar="${o.id}" ${lleno ? 'disabled' : ''} title="${lleno ? 'Ya tienes demasiados encargos' : ''}">Aceptar</button>
      <button type="button" class="btn btn--ghost btn--sm" data-con-rechazar="${o.id}">Rechazar</button></span></li>`;
    })}</ul>` : html`<p class="muted">Hoy no viene nadie más. Mañana, otros clientes.</p>`}
    <p class="muted"><small>Cada jornada que sale bien avanza un día de trabajo (dos si aciertas por ${C.obras.margenDoble} o más). Sin ninguna jornada mala queda Excelente (+${Math.round(C.encargos.extra.excelente * 100)} %); con una, Buena (+${Math.round(C.encargos.extra.buena * 100)} %). Si vence el plazo, el cliente se va sin pagar.</small></p>
  </section>`;
}

// ── Mercado ───────────────────────────────────────────────────────────────

function vistaMercado(app, pj, est) {
  const { ctx } = app.state;
  const inv = app.state.character.equipment.items;
  return html`<section class="card coc-mercado">
    <h4 class="min-sub">Para la obra</h4>
    <ul class="coc-utensilios">${Object.entries(C.estaciones).filter(([, e]) => !e.fija).map(([id, e]) => {
      const tiene = est.estaciones?.[id];
      const hoy = est.alquiler?.[id] === ctx.dia;
      return html`<li><span>${e.icono} <b>${e.nombre}</b> <small class="muted">${e.texto}</small></span>
        ${tiene ? html`<span class="badge badge--gold">Tuyo</span>` : html`
          <button type="button" class="btn btn--sm" data-con-comprar="${id}">Comprar · ${formatCp(e.precioCp)}</button>
          <button type="button" class="btn btn--ghost btn--sm" data-con-alquilar="${id}" ${hoy ? 'disabled' : ''}>${hoy ? 'Lo tienes hoy ✓' : `Alquilar hoy · ${formatCp(e.alquilerCp)}`}</button>`}</li>`;
    })}</ul>
    <p class="muted"><small>La artesa la tienes siempre.</small></p>
    <h4 class="min-sub">Herramientas de albañil</h4>
    <ul class="coc-utensilios">${herramientasTienda().map((h) => {
      const tiene = inv.some((it) => it.ref === h.id && (Number(it.quantity) || 0) > 0);
      return html`<li><span>${h.icono} <b>${h.nombre}</b> <small class="muted">${signo(h.bono)}${tiene ? ' · ya tienes unas' : ''}</small></span>
        <button type="button" class="btn btn--sm" data-con-herr="${h.id}">Comprar · ${formatCp(h.precioCp)}</button></li>`;
    })}</ul>
    <p class="muted"><small>${pj.competente ? '' : 'Con competencia en «Herramientas de albañil» sumas tu BC. '}Las «Herramientas de albañil» básicas (+0) se compran en la Tienda (Casa de los Oficios).</small></p>
  </section>`;
}

// ── Lateral ───────────────────────────────────────────────────────────────

function lateral(app, pj, acopio) {
  const d = pj.desglose;
  const h = pj.herramienta;
  const rotos = herramientasRotasCons(app.state.character);
  const conjuro = puedeReparar(app.state.character);
  return html`
    <section class="card min-miner-card">
      <h3>🏗️ ${pj.nombre}</h3>
      <div class="min-bonus"><b>${signo(pj.B)}</b><span>Bonificador de construcción<small>Fuerza ${signo(d.fuerza)}${d.competencia ? ` · competencia ${signo(d.competencia)}` : ''}${d.maestria ? ` · maestría ${signo(d.maestria)}` : ''}${d.mueble ? ` · banco de trabajo ${signo(d.mueble)}` : ''}</small></span></div>
      <dl class="ofi-dl">
        <dt>Acopio</dt><dd>🧱 ${acopio.sillares} · 🪵 ${acopio.vigas} · 🪣 ${acopio.baldes}</dd>
        <dt>Para la obra</dt><dd>${[...pj.estaciones].map((k) => C.estaciones[k].icono).join(' ')}</dd>
        <dt>Dinero</dt><dd>${formatCp(pj.dineroCp)}</dd>
      </dl>
      <button type="button" class="btn btn--ghost btn--sm" data-ir-bolsa>🧱 Abrir el Acopio</button>
    </section>
    <section class="card min-tool-card">
      <h3>🧰 Herramientas</h3>
      <p><b>${h.nombreItem ?? h.nombre}</b> <small class="muted">· ${signo(h.bono)}</small></p>
      ${h.id === 'improvisada' ? html`<p class="muted"><small>${h.nota}</small></p>` : html`<span class="min-notches" aria-label="${h.muescas} de ${MUESCAS_MAX} muescas">${Array.from({ length: MUESCAS_MAX }, (_, i) => html`<i class="${i < h.muescas ? 'is-on' : ''}"></i>`)}</span>`}
      <p class="muted"><small>Cada 1 natural es un golpe y una muesca; con ${MUESCAS_MAX} muescas se rompen.</small></p>
      ${rotos.map((r) => html`<p class="min-broken">💔 ${r.nombre} rotas <button type="button" class="btn btn--ghost btn--sm" data-reparar="${r.index}" data-precio="${r.def.precio ?? 0}" ${r.def.precio ? '' : 'disabled'}>Reparar (${formatCp(Math.round((r.def.precio ?? 0) * 25))})</button>${conjuro ? html`<button type="button" class="btn btn--ghost btn--sm" data-reparar-conjuro="${r.index}">✨ Reparar (truco)</button>` : ''}</p>`)}
    </section>
    ${tarjetaMaestria(app, OFICIO, pj, C.especialidades)}
    ${tarjetaComprador(app, OFICIO, { compacta: true })}
    <p class="muted min-unit"><small>🧱 ${C.unidad.nota}</small></p>`;
}

// ── Acciones ──────────────────────────────────────────────────────────────

function conectar(el, app, meta, { pj, est }) {
  const { ctx, pjId, sheet } = app.state;
  const repintar = () => renderPantalla(el, app, meta);
  const semilla = (extra = '') => `${pjId}:${ctx.dia}:${est.tiradas ?? 0}:${app.marcaTirada()}:${extra}`;
  const ch = () => app.state.character;

  /** Guarda un estado nuevo (sin horas) y cobra si hace falta. */
  async function guardar(r) {
    if (r.error) return toast(r.error, { type: 'warning' });
    let c2 = r.estado ? guardarEstado(ch(), OFICIO, r.estado) : structuredClone(ch());
    if (r.item) c2 = { ...c2, equipment: { ...c2.equipment, items: [...c2.equipment.items, r.item] } };
    if (r.gastoCp) {
      const p = pay(c2.equipment.coins, r.gastoCp);
      if (!p.ok) return toast('No te alcanza el dinero.', { type: 'warning' });
      c2 = { ...c2, equipment: { ...c2.equipment, coins: p.coins } };
    }
    await app.commit(c2, []);
    return toast(r.texto, { type: 'success' });
  }

  /** Saca lo gastado y aplica la recompensa (horas, XP, golpe, muesca). */
  async function aplicar(r, { modo, titulo, tiradaTitulo = 'Tirada de construcción', lugar = 'Obra' }) {
    const j = app.horasHoy();
    let c1 = ch();
    for (const g of r.gasta ?? []) c1 = tirarDeBolsa(c1, { oficio: g.oficio, recurso: g.recurso, calidad: g.calidad, n: g.n }).character;
    const estado = anotar({ ...(r.estado ?? est), tiradas: (est.tiradas ?? 0) + 1 }, ctx.dia, r.log);
    const horas = r.horas ?? 0;
    const cans = horas ? cansancio({ pj, seed: `${pjId}:${ctx.dia}:con`, desde: j.horas, hasta: j.horas + horas, agotado: j.agotado }) : { agotado: j.agotado };
    const rec = aplicarRecompensa(c1, {
      oficio: OFICIO, def: DEF, rangoExtra: pj.rangoExtra, modo, titulo, lugar,
      lotes: r.lotes ?? [], xp: r.xp ?? 0, dano: r.dano ?? 0, gastoCp: 0, ganaCp: r.pagoCp ?? 0, horas, horasInicio: j.horas, dia: ctx.dia, agotado: cans.agotado,
      estado, hpMax: sheet.hp.max, inspUsada: r.inspUsada, notas: r.log,
      ...(r.herramienta ? { herramienta: r.herramienta } : {}),
    });
    await app.commit(rec.character, rec.events);
    app.sincronizarFranja();
    if (cans.agotado && !j.agotado) toast('😩 Llevas demasiadas horas: quedas agotado (desventaja hasta mañana).', { type: 'warning' });
    if (r.herramienta) toast('🧰 Pifia: tus herramientas ganan una muesca.', { type: 'warning' });
    if (!r.tirada) return toast(r.log, { type: 'success', duration: 7000 });
    const ir = await mostrarRecompensa({
      resumen: rec.resumen, def: DEF, oficio: meta, titulo, subtitulo: [r.log, r.aviso].filter(Boolean).join(' '), tono: r.arruinado || !r.tirada.exito ? 'malo' : 'bueno',
      tirada: r.tirada, tiradaTitulo,
    });
    return trasRecompensa(app, OFICIO, ir, rec.resumen);
  }

  async function hacer(r, opts) {
    if (r.error) return toast(r.error, { type: 'warning' });
    const b = bloqueo(app, pj, r.horas ?? 0);
    if (b) return toast(b, { type: 'warning' });
    return aplicar(r, opts);
  }

  /** El minijuego, si está activo. → { bono, texto } o null (lo cerró) */
  async function minijuego(titulo, cd) {
    if (!plomoActivo()) return { bono: 0, texto: '' };
    const j = await jugarPlomo({ titulo, cd, fuerza: pj.desglose.fuerza });
    return j ?? null;
  }
  const conJuego = (r, j) => {
    if (j.texto && !r.error && j.texto !== 'Sin minijuego') r.log = `${r.log} (${j.texto.toLowerCase()})`;
    return r;
  };

  async function hacerObra(clave) {
    const o = (app.ui.conObras?.lista ?? []).find((x) => claveObra(x) === clave);
    if (!o) return toast('Esa obra ya no está.', { type: 'warning' });
    const quien = o.tipo === 'alianza' ? o.pcId : pjId;
    const motivo = motivoObra(pj, o.works, { dia: ctx.dia, pjId: quien }) || bloqueo(app, pj, C.obras.horas);
    if (motivo) return toast(motivo, { type: 'warning' });
    const j = await minijuego(o.edificio, cdObra(o.works));
    if (!j) return undefined;
    const r = conJuego(trabajarObra({ pj, works: o.works, dia: ctx.dia, pjId: quien, seed: semilla(clave), bono: j.bono, nombre: o.edificio.toLowerCase() }), j);
    if (r.error) return toast(r.error, { type: 'warning' });
    // Lo trabajado se guarda primero en el mercado (con los límites otra vez); si no se puede, no se gastan las horas.
    if (r.exito) {
      const res = o.tipo === 'alianza'
        ? await app.service.trabajarObraAlianza(o, { quitar: r.quitar, exito: true })
        : await app.service.trabajarObra(pjId, o.plotId, { quitar: r.quitar, exito: true });
      if (res?.error) return toast(res.error, { type: 'warning' });
      const cal = res?.result?.quality ?? res?.result?.calidad;
      if (res?.result?.subio) r.log = `${r.log} ¡La obra sube a calidad ${(CAL_OBRA_TXT[cal] ?? cal ?? '').toLowerCase()}!`;
    }
    app.ui.conObras = null;
    return aplicar(r, { modo: 'obra', titulo: o.edificio, tiradaTitulo: 'Tirada de obra', lugar: o.terreno });
  }

  async function hacerEncargo(id) {
    const e = est.encargos.find((x) => x.id === id);
    const motivo = motivoEncargo(ch(), pj, e, ctx.dia) || bloqueo(app, pj, C.obras.horas);
    if (motivo) return toast(motivo, { type: 'warning' });
    const t = trabajo(e.trabajo);
    const j = await minijuego(t.nombre, t.cd);
    if (!j) return undefined;
    const r = conJuego(trabajarEncargo({ character: ch(), pj, estado: est, id, dia: ctx.dia, seed: semilla(id), bono: j.bono }), j);
    return hacer(r, { modo: 'encargo', titulo: t.nombre, tiradaTitulo: 'Tirada de obra', lugar: e.cliente });
  }

  el.onclick = async (ev) => {
    const t = ev.target;
    const secc = t.closest('[data-seccion]')?.dataset.seccion;
    if (secc) { app.ui.conSeccion = secc; return repintar(); }
    const prep = t.closest('[data-con-preparar]')?.dataset.conPreparar;
    if (prep) {
      const key = app.ui[prep === 'sillar' ? 'conSillarKey' : 'conVigaKey'] || el.querySelector(`[data-con-campo="${prep === 'sillar' ? 'conSillarKey' : 'conVigaKey'}"]`)?.value;
      const n = Number(app.ui[prep === 'sillar' ? 'conSillarN' : 'conVigaN']) || 1;
      return bloquear(el, () => hacer(preparar({ character: ch(), pj, key, n, seed: semilla(prep) }), { modo: prep, titulo: P[prep].nombre, lugar: 'Acopio' }), 'Algo salió mal en la obra.');
    }
    if (t.closest('[data-con-mezclar]')) {
      return bloquear(el, () => hacer(mezclar({ character: ch(), pj, n: Number(app.ui.conArgN) || 1, seed: semilla('argamasa') }), { modo: 'argamasa', titulo: P.argamasa.nombre, lugar: 'Acopio' }), 'Algo salió mal en la obra.');
    }
    const obra = t.closest('[data-con-obra]')?.dataset.conObra;
    if (obra) return bloquear(el, () => hacerObra(obra), 'Algo salió mal en la obra.');
    if (t.closest('[data-con-recargar]')) { app.ui.conObras = null; return repintar(); }
    const enc = t.closest('[data-con-encargo]')?.dataset.conEncargo;
    if (enc) return bloquear(el, () => hacerEncargo(enc), 'Algo salió mal en la obra.');
    const acep = t.closest('[data-con-aceptar]')?.dataset.conAceptar;
    if (acep) {
      const o = ofertasDelDia({ seed: pjId, dia: ctx.dia, nivel: pj.nivel, estado: est }).find((x) => x.id === acep);
      return bloquear(el, () => guardar(aceptar(est, o, ctx.dia)), 'No se pudo aceptar.');
    }
    const rech = t.closest('[data-con-rechazar]')?.dataset.conRechazar;
    if (rech) return bloquear(el, () => guardar(rechazar(est, rech, ctx.dia)), 'No se pudo rechazar.');
    const olv = t.closest('[data-con-olvidar]')?.dataset.conOlvidar;
    if (olv) return bloquear(el, () => guardar({ estado: { ...est, encargos: est.encargos.filter((e) => e.id !== olv) }, texto: 'Quitas el encargo vencido.' }), 'No se pudo quitar.');
    const comp = t.closest('[data-con-comprar]')?.dataset.conComprar;
    if (comp) return bloquear(el, () => guardar(comprarEstacion(est, comp, { dineroCp: pj.dineroCp })), 'No se pudo comprar.');
    const alq = t.closest('[data-con-alquilar]')?.dataset.conAlquilar;
    if (alq) return bloquear(el, () => guardar(alquilarEstacion(est, alq, { dia: ctx.dia, dineroCp: pj.dineroCp })), 'No se pudo alquilar.');
    const herr = t.closest('[data-con-herr]')?.dataset.conHerr;
    if (herr) return bloquear(el, () => guardar(comprarHerramienta(herr, { dineroCp: pj.dineroCp })), 'No se pudo comprar.');
    const rc = t.closest('[data-reparar-conjuro]');
    if (rc) return repararConjuroUI(app, Number(rc.dataset.repararConjuro));
    const rep = t.closest('[data-reparar]');
    if (rep) return repararUI(app, Number(rep.dataset.reparar), Number(rep.dataset.precio));
    if (t.closest('[data-ir-bolsa]')) return app.irA({ tab: 'bolsas', bolsa: OFICIO });
    const esp = t.closest('[data-especialidad]')?.dataset.especialidad;
    if (esp) return especialidadUI(app, OFICIO, meta, C.especialidades, esp, pj.rangoExtra);
    if (t.closest('[data-inspiracion]')) return inspiracionUI(app);
    if (t.closest('[data-a]')?.dataset.a === 'volver-lobby') return app.irA({ oficio: null });
    return undefined;
  };
  el.onchange = (ev) => {
    const t = ev.target;
    if (t.matches('[data-con-juego]')) { activarPlomo(t.checked); return; }
    const c = t.closest('[data-con-campo]')?.dataset.conCampo;
    if (c) { app.ui[c] = t.value; repintar(); }
  };
  el.onkeydown = null;
  el.oninput = null;
}
