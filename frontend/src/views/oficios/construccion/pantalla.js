// Pantalla de la Construcción (AgSt 2.55): el Acopio (labrar sillares,
// desbastar vigas, mezclar argamasa), las obras de los Terrenos del PJ (con el
// minijuego «A plomo»), los encargos de obra, los vehículos (2.60: carretas y
// barcos, con su inventario) y el mercado. Toda la lógica está en
// domain/oficios/construccion; aquí sólo se pinta y se guarda.
import './construccion.css';
import { textoBloqueo, avisoOficio } from '../actividad.js';
import { html, raw, setHtml } from '../../../ui/dom.js';
import { VEHICULO_MEDIOS } from '../../../content/armas-schema.js';
import { velocidadesTexto } from '../../../domain/vehiculo-hb.js';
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
import { VEH, presupuesto, encargar, obrasVehiculos, trabajarVehiculo, vehiculosDe, enObra, casillasVehiculo, guardarEnVehiculo, sacarDeVehiculo, renombrarVehiculo, desarmarVehiculo, tipoVehiculo } from '../../../domain/oficios/construccion/vehiculos.js';
import { casillasUsadas } from '../../../domain/contenedor.js';
import { esArma, iconoDe } from '../../../domain/inventory.js';
import { barraCasillas, rejillaCasillas, casilla, datos, pintarBarras } from '../../components/casillas.js';
import { RANGOS, maestriaDe, rangoDe } from '../../../domain/oficios/core/maestria.js';
import ESTATE from '../../../data/shop/estate.json';
import { nombreRecurso } from '../../../domain/shop/propios.js';
import { TAMANOS, TERR, ladoDe, nombreTamano, textoTamano } from '../../../domain/territorio/cuadricula.js';

const MOTORES = TERR.motores;

const OFICIO = 'construccion';
const SECCIONES = [['acopio', '🧱 Acopio'], ['obras', '🏗️ Obras'], ['encargos', '📜 Encargos'], ['estructuras', '🏛️ Estructuras'], ['vehiculos', '🛞 Vehículos'], ['mercado', '🛒 Mercado']];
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
  if (seccion === 'vehiculos') pedirDestinos(el, app, meta);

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
          ${seccion === 'obras' ? vistaObras(app, pj, est) : ''}
          ${seccion === 'encargos' ? vistaEncargos(app, pj, est) : ''}
          ${seccion === 'estructuras' ? vistaEstructuras(app) : ''}
          ${seccion === 'vehiculos' ? vistaVehiculos(app, pj, est) : ''}
          ${seccion === 'mercado' ? vistaMercado(app, pj, est) : ''}
        </div>
        ${est.diario.length ? html`<section class="card"><h4 class="min-sub">Diario de obra</h4>
          <ol class="min-log">${est.diario.slice(0, 10).map((l) => html`<li><span class="min-log__h">D${l.dia}</span> ${l.texto}</li>`)}</ol></section>` : ''}
      </div>
      <aside class="min-side">${lateral(app, pj, acopio)}</aside>
    </div>`);
  aplicarColores(el);
  for (const f of el.querySelectorAll('.ofi-bar__fill[data-i]')) f.style.width = `${f.dataset.i}%`;
  pintarBarras(el);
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
const claveObra = (o) => (o.tipo === 'alianza' ? `a:${o.plotId}:${o.uid}` : o.tipo === 'vehiculo' ? `v:${o.uid}` : `t:${o.plotId}`);
/** Todas las obras: las de los vehículos (en la ficha) y las del mercado y la Alianza. */
const todasLasObras = (app, est) => [...obrasVehiculos(est, app.state.ctx.dia), ...(app.ui.conObras?.lista ?? [])];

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

function vistaObras(app, pj, est) {
  const { ctx, pjId } = app.state;
  const c = app.ui.conObras ?? { cargando: true, lista: [] };
  const lista = todasLasObras(app, est);
  return html`<section class="card con-obras">
    <label class="sas-juego-toggle"><input type="checkbox" data-con-juego ${plomoActivo() ? 'checked' : ''}> Minijuego «A plomo» al trabajar (suma de −1 a +3)</label>
    <p class="muted"><small>${C.obras.texto} Entre todos se puede adelantar como mucho la mitad de los días; cada uno, ${C.obras.porPjDia} por día.</small></p>
    ${c.error ? html`<p class="ofi-warn">${c.error}</p>` : ''}
    ${c.aviso ? html`<p class="muted"><small>⚠️ ${c.aviso}</small></p>` : ''}
    ${c.cargando && !lista.length ? html`<p class="muted">Mirando tus Terrenos…</p>` : ''}
    ${!c.cargando && !lista.length && !c.error ? html`<p class="muted">No tienes ninguna obra en marcha. Empieza una en <b>Tienda › Terrenos</b> (los sillares, las vigas y la argamasa del Acopio se usan solos), o mejora allí un edificio. En una campaña, también salen las obras y mejoras de tu Alianza; y aquí, las de tus carretas y barcos (🛞 Vehículos).</p>` : ''}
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

// ── Vehículos: carretas y barcos (2.60) ───────────────────────────────────

/** Carga (una vez por PJ) a quién puede entregar un vehículo: sus grupos y Alianzas (sólo PJ de campaña). */
function pedirDestinos(el, app, meta) {
  const { pjId, record } = app.state;
  const d = app.ui.conDestinos;
  if (!record?.pc?.campaignId || (d && d.pj === pjId)) return;
  app.ui.conDestinos = { pj: pjId, cargando: true, lista: [] };
  app.service.destinosVehiculo(record)
    .then((lista) => { app.ui.conDestinos = { pj: pjId, lista }; })
    .catch(() => { app.ui.conDestinos = { pj: pjId, lista: [], error: true }; })
    .finally(() => { if (app.ui.conSeccion === 'vehiculos' && el.isConnected) renderPantalla(el, app, meta); });
}

const piezaTxt = (p) => `${p.icono} ${p.n} × ${p.nombre}`;
const CAL_PIEZA = { tosca: 'tosca', comun: 'común', buena: 'buena', excelente: 'excelente', maestra: 'de maestro' };
const CAL_MAT = { pobre: 'pobre', comun: 'común', fina: 'fina', excepcional: 'excepcional' };

function vistaVehiculos(app, pj, est) {
  const { ctx, character } = app.state;
  const tipos = VEH.tipos;
  const tipoId = tipos.some((t) => t.id === app.ui.conVehTipo) ? app.ui.conVehTipo : tipos[0].id;
  const orden = app.ui.conVehOrden === 'mejor' ? 'mejor' : 'comun';
  const q = presupuesto(character, tipoId, { orden });
  const t = q.tipo;
  const cas = casillasVehiculo(t.id, q.calidad);
  const razon = q.error || (!ctx.puede ? ctx.razon : '');
  const lista = vehiculosDe(est, ctx.dia);
  return html`<section class="card con-veh">
    <h4 class="min-sub">🔨 Encargar un vehículo</h4>
    <p class="muted"><small>Pide piezas de la Carpintería (de tu Banco de carpintero o de tu ficha), madera y hierro (de tus bolsas; lo que falte se compra con un recargo del ${Math.round((VEH.recargo - 1) * 100)} %). Es una obra: la aceleras trabajando en ella en 🏗️ Obras. Terminado, es un inventario tuyo${app.state.record?.pc?.campaignId ? ' que puedes entregar a tu grupo o a tu Alianza' : ''}.</small></p>
    <div class="sas-fila">
      <select class="select select--sm" data-con-campo="conVehTipo">${tipos.map((x) => html`<option value="${x.id}" ${x.id === t.id ? 'selected' : ''}>${x.icono} ${x.nombre} · ${nombreTamano(x.tamano).toLowerCase()} · ${x.dias} día${x.dias === 1 ? '' : 's'}${x.maestria ? ` · ${RANGOS[x.maestria].nombre}` : ''}</option>`)}</select>
      <select class="select select--sm" data-con-campo="conVehOrden"><option value="comun" ${orden === 'comun' ? 'selected' : ''}>Gastar primero lo común</option><option value="mejor" ${orden === 'mejor' ? 'selected' : ''}>Usar lo mejor que tenga</option></select>
    </div>
    <p><small>${t.texto} ${t.pesca ? `🎣 +${t.pesca} a la picada donde se pesca en barca.` : ''}</small></p>
    <p class="muted"><small>📐 ${textoTamano(t.tamano)} casillas en un Territorio · ${MOTORES[t.motor] ?? 'Ruedas'}</small></p>
    <ul class="con-veh__req">
      ${q.piezas.map((p) => html`<li class="${p.faltan ? 'coc-motivo' : ''}">${p.faltan ? '❌' : '✅'} ${piezaTxt(p)} <small class="muted">${p.usos.length ? `· tienes ${p.usos.map((u) => `${u.n} ${CAL_PIEZA[u.calidad]}${u.fuente === 'ficha' ? ' (ficha)' : ''}`).join(', ')}` : ''}${p.faltan ? ` · te falta${p.faltan === 1 ? '' : 'n'} ${p.faltan}: hazl${p.faltan === 1 ? 'a' : 'as'} en la Carpintería` : ''}</small></li>`)}
      ${q.plan.lineas.map((l) => html`<li>${l.faltan ? '🛒' : '✅'} ${l.n} × ${l.nombre} <small class="muted">${l.usos.length ? `· tienes ${l.usos.map((u) => (u.cubre ? `${u.n} × ${u.nombre.toLowerCase()} (cubre${u.n === 1 ? '' : 'n'} ${u.cubre})` : `${u.n} ${CAL_MAT[u.calidad]}`)).join(', ')}` : ''}${l.faltan ? ` · se compran ${l.faltan} (${formatCp(l.compraCp)})` : ''}</small></li>`)}
    </ul>
    <p class="muted"><small>Calidad prevista: <b>${CAL_OBRA_TXT[q.calidad]}</b> (sube con las piezas y los materiales buenos y trabajando en la obra) · ${cas.objetos} casillas de objetos y ${cas.armas} de armas${q.compraCp ? ` · compras lo que falta por ${formatCp(q.compraCp)}` : ''}</small></p>
    <button type="button" class="btn btn--gold" data-con-veh-encargar ${razon ? 'disabled' : ''} title="${razon}">🔨 Empezar · termina el día ${ctx.dia + q.dias}</button>
    ${razon ? html`<p class="muted"><small>${razon}</small></p>` : ''}
  </section>
  <section class="card">
    <h4 class="min-sub">🛞 Tus vehículos <small class="muted">(${lista.length}/${VEH.max})</small></h4>
    ${lista.length ? html`<ul class="con-veh__lista" role="list">${lista.map((v) => tarjetaVehiculo(app, v))}</ul>` : html`<p class="muted">Todavía no tienes ninguno.</p>`}
  </section>`;
}

function tarjetaVehiculo(app, v) {
  const { ctx, character, record } = app.state;
  const t = tipoVehiculo(v);
  if (!t) return '';
  if (enObra(v)) {
    const hecho = Math.max(0, Math.min(100, Math.round(((ctx.dia - v.obra.start) / Math.max(1, v.obra.ends - v.obra.start)) * 100)));
    return html`<li class="con-veh__item"><header class="con-veh__head"><span class="con-obra__icono">${t.icono}</span><div><b>${v.nombre}</b><br><small class="muted">En obra · calidad ${CAL_OBRA_TXT[v.obra.quality].toLowerCase()} · termina el día ${v.obra.ends}</small></div></header>
      <div class="ofi-bar" title="${hecho} % hecho"><span class="ofi-bar__fill" data-i="${hecho}"></span></div>
      <p class="muted"><small>Trabaja en ella en <b>🏗️ Obras</b> para terminarla antes y subirle la calidad.</small></p></li>`;
  }
  const cap = casillasVehiculo(v, v.calidad);
  const usadas = casillasUsadas(v.contents);
  const sel = Number.isInteger(app.ui.conVehSel?.[v.uid]) && v.contents[app.ui.conVehSel[v.uid]] ? app.ui.conVehSel[v.uid] : null;
  const celda = (it, i) => casilla({ icono: iconoDe(it), cantidad: Number(it.quantity) || 1, nombre: it.name, sel: i === sel, attrs: datos({ 'con-veh-celda': `${v.uid}:${i}` }) });
  const objetos = [];
  const armas = [];
  v.contents.forEach((it, i) => (esArma(it) ? armas : objetos).push(celda(it, i)));
  const s = sel === null ? null : v.contents[sel];
  const items = (character.equipment?.items ?? []).map((it, index) => ({ it, index })).filter(({ it }) => String(it?.name ?? '').trim() && (Number(it.quantity) || 0) > 0);
  const destinos = app.ui.conDestinos?.lista ?? [];
  const campana = Boolean(record?.pc?.campaignId);
  return html`<li class="con-veh__item">
    <header class="con-veh__head"><span class="con-obra__icono">${t.icono}</span><div><b>${v.nombre}</b><br><small class="muted">${t.homebrew ? `Homebrew · ${VEHICULO_MEDIOS[t.medio]?.label ?? 'Vehículo'}` : `${t.nombre} · ${CAL_OBRA_TXT[v.calidad]}`}${t.pesca ? ` · 🎣 +${t.pesca} en barca` : ''}</small></div></header>
    ${t.homebrew ? fichaVehiculoHb(v.hb) : ''}
    ${cap.objetos + cap.armas === 0 ? html`<p class="muted"><small>No tiene espacio de inventario.</small></p>` : html`${barraCasillas({ etiqueta: `${t.icono} ${v.nombre}`, medidores: [{ icono: '📦', usadas: usadas.objetos, max: cap.objetos, titulo: 'Casillas de objetos' }, { icono: '⚔️', usadas: usadas.armas, max: cap.armas, titulo: 'Casillas de armas' }] })}
    <div class="inv-grids">
      ${rejillaCasillas({ titulo: '📦 Objetos', celdas: objetos, cap: cap.objetos, usadas: usadas.objetos })}
      ${rejillaCasillas({ titulo: '⚔️ Armas', celdas: armas, cap: cap.armas, usadas: usadas.armas, clase: 'inv-grid--weapons' })}
    </div>`}
    ${s ? html`<div class="sas-fila con-veh__sel"><span>${iconoDe(s)} <b>${s.name}</b> ×${Number(s.quantity) || 1}</span>
        ${(Number(s.quantity) || 0) > 1 ? html`<input type="number" class="input input--sm con-veh__n" min="1" max="${s.quantity}" value="${s.quantity}" data-con-veh-sacar-n="${v.uid}" aria-label="Cuántos sacar">` : ''}
        <button type="button" class="btn btn--sm" data-con-veh-sacar="${v.uid}:${sel}">⬆️ Sacar a la ficha</button></div>`
      : v.contents.length ? html`<p class="muted"><small>Toca una casilla para sacarla.</small></p>` : ''}
    ${items.length && cap.objetos + cap.armas > 0 ? html`<div class="sas-fila">
        <select class="select select--sm" data-con-veh-item="${v.uid}" aria-label="Qué guardar en ${v.nombre}">${items.map(({ it, index }) => html`<option value="${index}">${iconoDe(it)} ${it.name}${(Number(it.quantity) || 0) > 1 ? ` ×${it.quantity}` : ''}${esArma(it) ? ' ⚔️' : ''}</option>`)}</select>
        <input type="number" class="input input--sm con-veh__n" min="1" value="1" data-con-veh-n="${v.uid}" aria-label="Cuántos guardar">
        <button type="button" class="btn btn--sm btn--primary" data-con-veh-guardar="${v.uid}">⬇️ Guardar</button></div>` : ''}
    <div class="sas-fila con-veh__acciones">
      <input type="text" class="input input--sm" maxlength="60" value="${v.nombre}" data-con-veh-nombre="${v.uid}" aria-label="Nombre de ${v.nombre}">
      <button type="button" class="btn btn--ghost btn--sm" data-con-veh-renombrar="${v.uid}">✏️ Renombrar</button>
      ${v.contents.length ? '' : html`<button type="button" class="btn btn--ghost btn--sm" data-con-veh-desarmar="${v.uid}" ${t.homebrew ? raw('title="Lo pierdes: sólo el DM puede darte otro"') : ''}>${t.homebrew ? '🗑 Dejarlo' : '🪓 Desarmar'}</button>`}
    </div>
    ${campana ? (v.contents.length
      ? html`<p class="muted"><small>Para entregarlo a tu grupo o a tu Alianza, primero vacíalo.</small></p>`
      : destinos.length ? html`<div class="sas-fila"><select class="select select--sm" data-con-veh-destino="${v.uid}" aria-label="A quién entregarlo">${destinos.map((d) => html`<option value="${d.tipo}:${d.id}">${d.tipo === 'alianza' ? '🛡️' : '👥'} ${d.nombre}</option>`)}</select>
          <button type="button" class="btn btn--sm" data-con-veh-entregar="${v.uid}">🤝 Entregar</button></div>
          <p class="muted"><small>Pasa a ser un inventario compartido (${t.homebrew ? t.nombre : t.clase === 'agua' ? 'Barco' : 'Carreta'}). Vacío, se puede recuperar desde el inventario.</small></p>`
        : html`<p class="muted"><small>${app.ui.conDestinos?.cargando ? 'Mirando tus grupos y Alianzas…' : 'No estás en ningún grupo ni Alianza a quien entregarlo.'}</small></p>`) : ''}
  </li>`;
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

  /** 2.60: guarda una ficha nueva con el estado del oficio cambiado (vehículos). */
  async function guardarFicha(r) {
    if (r.error) return toast(r.error, { type: 'warning' });
    await app.commit(guardarEstado(r.character, OFICIO, r.estado), []);
    return toast(r.texto, { type: 'success' });
  }

  async function hacerEncargar() {
    const tipoId = el.querySelector('[data-con-campo="conVehTipo"]')?.value;
    const orden = app.ui.conVehOrden === 'mejor' ? 'mejor' : 'comun';
    if (!ctx.puede) return toast(ctx.razon, { type: 'warning' });
    const r = encargar(ch(), tipoId, { orden, dia: ctx.dia, uid: Math.random().toString(36).slice(2, 10).padEnd(8, '0') });
    if (r.error) return toast(r.error, { type: 'warning' });
    const estado = anotar(r.character.oficios.estado.construccion, ctx.dia, r.texto);
    await app.commit(guardarEstado(r.character, OFICIO, estado), []);
    return toast(r.texto, { type: 'success', duration: 7000 });
  }

  async function entregar(uid) {
    const valor = el.querySelector(`[data-con-veh-destino="${uid}"]`)?.value ?? '';
    const [tipo, id] = valor.split(/:(.*)/s);
    const destino = (app.ui.conDestinos?.lista ?? []).find((d) => d.tipo === tipo && d.id === id);
    const v = (est.vehiculos ?? []).find((x) => x.uid === uid);
    if (!destino || !v) return toast('Elige a quién entregarlo.', { type: 'warning' });
    if (!window.confirm(`¿Entregar ${v.nombre} a ${destino.nombre}? Pasa a ser un inventario compartido.`)) return undefined;
    // Lo último de la ficha tiene que estar guardado antes (el servidor lee la ficha).
    await app.guardado?.();
    const res = await app.service.entregarVehiculo(app.state.record, { uid, destino });
    if (res.error) return toast(res.error, { type: 'warning' });
    await app.recargar();
    return toast(`${v.nombre} es ahora un inventario de ${destino.nombre}.`, { type: 'success', duration: 7000 });
  }

  async function hacerObra(clave) {
    const o = todasLasObras(app, est).find((x) => claveObra(x) === clave);
    if (!o) return toast('Esa obra ya no está.', { type: 'warning' });
    const quien = o.tipo === 'alianza' ? o.pcId : pjId;
    const motivo = motivoObra(pj, o.works, { dia: ctx.dia, pjId: quien }) || bloqueo(app, pj, C.obras.horas);
    if (motivo) return toast(motivo, { type: 'warning' });
    const j = await minijuego(o.edificio, cdObra(o.works));
    if (!j) return undefined;
    const r = conJuego(trabajarObra({ pj, works: o.works, dia: ctx.dia, pjId: quien, seed: semilla(clave), bono: j.bono, nombre: o.edificio.toLowerCase() }), j);
    if (r.error) return toast(r.error, { type: 'warning' });
    // Lo trabajado se guarda primero en el mercado (con los límites otra vez); si no se puede, no se gastan las horas.
    // 2.60: la obra de un vehículo está en la ficha: se guarda con la jornada.
    if (r.exito && o.tipo === 'vehiculo') {
      const tv = trabajarVehiculo(est, o.uid, { quitar: r.quitar, exito: true, dia: ctx.dia, pjId });
      if (tv.error) return toast(tv.error, { type: 'warning' });
      r.estado = tv.estado;
      if (tv.subio) r.log = `${r.log} ¡Sube a calidad ${(CAL_OBRA_TXT[tv.quality] ?? tv.quality).toLowerCase()}!`;
    } else if (r.exito) {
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
    // 2.60: vehículos
    if (t.closest('[data-con-veh-encargar]')) return bloquear(el, () => hacerEncargar(), 'No se pudo empezar.');
    const celda = t.closest('[data-con-veh-celda]')?.dataset.conVehCelda;
    if (celda) {
      const [uid, i] = celda.split(':');
      const actual = app.ui.conVehSel?.[uid];
      app.ui.conVehSel = { ...(app.ui.conVehSel ?? {}), [uid]: actual === Number(i) ? null : Number(i) };
      return repintar();
    }
    const vg = t.closest('[data-con-veh-guardar]')?.dataset.conVehGuardar;
    if (vg) {
      const index = Number(el.querySelector(`[data-con-veh-item="${vg}"]`)?.value);
      const qty = Number(el.querySelector(`[data-con-veh-n="${vg}"]`)?.value) || 1;
      return bloquear(el, () => guardarFicha(guardarEnVehiculo(ch(), est, { uid: vg, index, qty, dia: ctx.dia })), 'No se pudo guardar.');
    }
    const vs = t.closest('[data-con-veh-sacar]')?.dataset.conVehSacar;
    if (vs) {
      const [uid, stack] = vs.split(':');
      const qty = Number(el.querySelector(`[data-con-veh-sacar-n="${uid}"]`)?.value) || Number.MAX_SAFE_INTEGER;
      app.ui.conVehSel = { ...(app.ui.conVehSel ?? {}), [uid]: null };
      return bloquear(el, () => guardarFicha(sacarDeVehiculo(ch(), est, { uid, stack: Number(stack), qty, dia: ctx.dia })), 'No se pudo sacar.');
    }
    const vr = t.closest('[data-con-veh-renombrar]')?.dataset.conVehRenombrar;
    if (vr) return bloquear(el, () => guardar(renombrarVehiculo(est, { uid: vr, nombre: el.querySelector(`[data-con-veh-nombre="${vr}"]`)?.value })), 'No se pudo renombrar.');
    const vd = t.closest('[data-con-veh-desarmar]')?.dataset.conVehDesarmar;
    if (vd) {
      const v = (est.vehiculos ?? []).find((x) => x.uid === vd);
      if (!v || !window.confirm(v.tipo === 'hb' ? `¿Dejar ${v.nombre}? Lo pierdes: sólo el DM puede darte otro.` : `¿Desarmar ${v.nombre}? Se pierde: las piezas no se recuperan.`)) return undefined;
      return bloquear(el, () => guardar(desarmarVehiculo(est, { uid: vd, dia: ctx.dia })), 'No se pudo desarmar.');
    }
    const ve = t.closest('[data-con-veh-entregar]')?.dataset.conVehEntregar;
    if (ve) return bloquear(el, () => entregar(ve), 'No se pudo entregar.');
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

/** AgSt 2.73: las estadísticas de un vehículo Homebrew (CA, PG, velocidades, tripulación, armas montadas…). */
function fichaVehiculoHb(hb) {
  const s = hb.stats;
  const vel = velocidadesTexto(s);
  return html`<details class="con-veh__hb"><summary>📋 Ficha${s.ca ? ` · CA ${s.ca}` : ''}${s.pg ? ` · ${s.pg} PG` : ''}${vel ? ` · ${vel}` : ''}</summary>
    <ul class="summary-list">
      ${s.tamano ? html`<li><span>Tamaño</span><strong>${s.tamano}</strong></li>` : ''}
      ${s.umbral ? html`<li><span>Umbral de daño</span><strong>${s.umbral}</strong></li>` : ''}
      ${s.viaje ? html`<li><span>Ritmo de viaje</span><strong>${s.viaje}</strong></li>` : ''}
      <li><span>Tripulación / pasajeros</span><strong>${s.tripulacion} / ${s.pasajeros}</strong></li>
      ${s.carga ? html`<li><span>Carga</span><strong>${s.carga}</strong></li>` : ''}
      ${s.estancias.length ? html`<li><span>Estancias</span><strong>${s.estancias.join(', ')}</strong></li>` : ''}
    </ul>
    ${s.armasMontadas.length ? html`<p class="field__label">Armas montadas</p><ul class="stack-sm">${s.armasMontadas.map((a) => html`<li><b>${a.nombre}</b>${a.ataque ? ` · ${a.ataque}` : ''}${a.dano ? ` · ${a.dano}` : ''}${a.alcance ? ` · ${a.alcance}` : ''}${a.tripulantes ? ` · ${a.tripulantes} tripulante${a.tripulantes === 1 ? '' : 's'}` : ''}</li>`)}</ul>` : ''}
    ${s.rasgos.length ? html`<p class="field__label">Rasgos</p>${s.rasgos.map((r) => html`<p><b>${r.name}.</b> ${r.text}</p>`)}` : ''}
    ${hb.descripcion ? html`<p class="muted small">${hb.descripcion}</p>` : ''}
  </details>`;
}

const FUNCIONES = { residencial: '🏠 Residenciales', comercial: '🏪 Comerciales', militar: '🛡️ Militares', productiva: '🌾 Productivas', especial: '🏛️ Especiales' };

/** 2.74: lo que se puede levantar en un Territorio, por función y tamaño (se construye desde Terrenos). */
function vistaEstructuras(app) {
  const { character } = app.state;
  const rango = rangoDe(maestriaDe(character, 'construccion').xp);
  const lista = ESTATE.buildings;
  const grupos = Object.entries(FUNCIONES).map(([f, titulo]) => [titulo, lista.filter((b) => (b.funcion ?? 'especial') === f)
    .sort((a, b) => ladoDe(a.tamano) - ladoDe(b.tamano) || a.cost - b.cost)]).filter(([, l]) => l.length);
  const mat = (b) => (b.materials ?? []).map((m) => `${m.n} ${nombreRecurso(m.oficio, m.recurso).toLowerCase()}`).join(', ');
  return html`<section class="card con-estr">
    <h4 class="min-sub">🏛️ Estructuras para tus Territorios</h4>
    <p class="muted"><small>Toda estructura ocupa casillas según su tamaño: ${Object.values(TAMANOS).map((t) => `${t.nombre} ${t.lado}×${t.lado}`).join(' · ')}. Se levantan en tu terreno desde <a href="/terrenos" data-link>🏡 Terrenos</a> (eliges el sitio en la cuadrícula) y las aceleras trabajando en ellas en 🏗️ Obras. Los sillares y vigas de tu Acopio cuentan triple y suben la calidad.</small></p>
    ${grupos.map(([titulo, l]) => html`<h5>${titulo}</h5><ul class="con-estr__lista" role="list">${l.map((b) => html`<li>
      <b>${b.icon} ${b.label}</b> <small class="muted">· ${textoTamano(b.tamano)} · ${b.days} días · ${formatCp(b.cost)}${b.maestria ? ` · ${rango.indice >= b.maestria ? '✅' : '🔒'} ${RANGOS[b.maestria].nombre}` : ''}${b.vehiculos?.length ? ' · guarda vehículos' : ''}${b.needsPlot === 'rio' ? ' · sólo con río' : ''}</small>
      <br><small>${b.description}</small>
      <br><small class="muted">Materiales: ${mat(b) || '—'}</small></li>`)}</ul>`)}
    <p class="muted"><small>Vehículos en un Territorio: se aparcan con una casilla libre alrededor o se guardan dentro de un edificio. Uno normal sólo guarda vehículos de tierra si su superficie es al menos el triple de la de lo que guarda; cocheras, patios de carros, establos, hangares y atarazanas no tienen esa regla.</small></p>
  </section>`;
}
