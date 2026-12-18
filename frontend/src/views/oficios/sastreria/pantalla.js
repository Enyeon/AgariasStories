// Pantalla de la Sastrería (AgSt 2.37): el taller con sus puestos (rueca,
// telar, tina, mesa de corte y bastidor), los patrones (cortar y coser, con
// el minijuego de puntadas), los arreglos, los encargos y el mercado. Toda la
// lógica está en domain/oficios/sastreria; aquí sólo se pinta y se guarda.
import './sastreria.css';
import { textoBloqueo, avisoOficio } from '../actividad.js';
import { html, setHtml } from '../../../ui/dom.js';
import { toast, openDialog } from '../../../ui/feedback.js';
import { formatCp, pay } from '../../../domain/money.js';
import { HORAS_MAX } from '../../../domain/oficios/core/estado.js';
import { aplicarRecompensa, guardarEstado, tirarDeBolsa, contenidoDe, meterEnBolsa } from '../../../domain/oficios/core/recompensas.js';
import { oficioMeta } from '../registro.js';
import { cansancio } from '../../../domain/oficios/core/cansancio.js';
import { SASTRE as S, DEF, patron, leer, propiedad, talla as tallaDe } from '../../../domain/oficios/sastreria/datos.js';
import { sastreriaVacia, anotar } from '../../../domain/oficios/sastreria/estado.js';
import { perfilSastre } from '../../../domain/oficios/sastreria/perfil.js';
import { materialesDe, hilar, tejer, tenir, confeccionar, motivoPatron, piezasDe, experimentar } from '../../../domain/oficios/sastreria/taller.js';
import { arreglables, marcarRota, remendar, ajustar, bordar } from '../../../domain/oficios/sastreria/arreglos.js';
import { ofertasDelDia, aceptar, rechazar, entregar, prendasPara, textoEncargo, vencidos } from '../../../domain/oficios/sastreria/encargos.js';
import { comprarEstacion, alquilarEstacion, comprarTinte, comprarPatronario, puestoTorre, comprarTorre, materialesMercado, comprarMaterial } from '../../../domain/oficios/sastreria/compras.js';
import { RANGOS as MAESTRIA } from '../../../domain/oficios/core/maestria.js';
import { getRace } from '../../../data/index.js';
import { aplicarColores, signo } from '../comun.js';
import { mostrarRecompensa } from '../recompensa.js';
import { trasRecompensa } from '../despues.js';
import { tarjetaComprador } from '../bolsas.js';
import { inspiracionUI, tarjetaMaestria, especialidadUI, bloquear } from '../lateral.js';
import { escenaTaller } from './escena.js';
import { coser, puntadasActivas, activarPuntadas } from './puntadas.js';

const OFICIO = 'sastreria';
/** «Ganadero», «Caza»… para decir a qué bolsa va lo comprado. */
const oficioNombre = (id) => oficioMeta(id)?.nombre ?? id;
const SECCIONES = [['taller', '🧶 Taller'], ['patrones', '✂️ Patrones'], ['arreglos', '🪡 Arreglos'], ['encargos', '📜 Encargos'], ['mercado', '🛒 Mercado']];
const PROCESOS = ['rueca', 'telar', 'tina'];
const opcion = (m, sel) => html`<option value="${m.key}" ${m.key === sel ? 'selected' : ''}>${m.nombre} · ${m.n}</option>`;

export function renderPantalla(el, app, meta) {
  const { character, sheet, ctx } = app.state;
  const est = character.oficios?.estado?.[OFICIO] ?? sastreriaVacia();
  const pj = perfilSastre(character, sheet, est, { dia: ctx.dia });
  pj.agotado = app.horasHoy().agotado === true;
  const mats = materialesDe(character);
  const motivos = Object.fromEntries(Object.keys(S.estaciones).map((k) => [k, pj.estaciones.has(k) ? '' : 'Cómprala o alquílala en el Mercado']));
  const sel = S.estaciones[app.ui.sasEst] ? app.ui.sasEst : '';
  const seccion = SECCIONES.some(([id]) => id === app.ui.sasSeccion) ? app.ui.sasSeccion : 'taller';
  const costurero = Object.entries(contenidoDe(character, OFICIO)).filter(([, n]) => n > 0).map(([k, n]) => ({ recurso: k.split('|')[0], calidad: k.split('|')[1], n }));
  const colores = [...new Set(costurero.map((x) => leer(x.recurso)).filter((x) => x?.tipo === 'tela').map((x) => x.color ?? 'natural'))];
  const ultima = costurero.map((x) => leer(x.recurso)).find((x) => x?.tipo === 'prenda');
  const solo = !ctx.puede;

  setHtml(el, html`
    <div class="min-layout">
      <div class="min-main">
        <div class="min-nav">
          <button type="button" class="btn btn--ghost btn--sm" data-a="volver-lobby">← Todos los oficios</button>
          <h2 class="min-title">${meta.icono} ${meta.nombre}</h2>
          <button type="button" class="btn btn--ghost btn--sm" data-guia="sastreria">📖 Guía</button>
        </div>
        ${solo ? html`<p class="ofi-warn">${ctx.razon} Puedes mirar tu taller, pero no trabajar.</p>` : ''}
        ${pj.hp.actual <= 0 ? html`<p class="ofi-warn">Sin puntos de golpe no puedes coser: descansa primero.</p>` : ''}
        ${app.actividadEnCurso() ? avisoOficio(app, textoBloqueo(app)) : ''}
        <div class="sas-escena-wrap">${escenaTaller({ sel, motivos, colores, prenda: ultima?.color ?? (ultima ? 'natural' : null), tinte: mats.find((m) => m.key === app.ui.sasTinteKey)?.tinte ?? mats.find((m) => m.tinte)?.tinte ?? null })}</div>
        <div class="sas-puestos" role="group" aria-label="Puestos del taller">${Object.entries(S.estaciones).map(([id, e]) => html`<button type="button" class="chip-toggle ${sel === id ? 'is-on' : ''}" data-puesto="${id}" aria-pressed="${sel === id}">${motivos[id] ? '🔒 ' : ''}${e.icono} ${e.nombre}</button>`)}</div>
        <p class="muted coc-ayuda"><small>${sel ? html`${S.estaciones[sel].icono} <b>${S.estaciones[sel].nombre}</b>: ${S.estaciones[sel].texto} ${motivos[sel] ? html`<span class="coc-motivo">🔒 ${motivos[sel]}</span>` : ''}` : 'Toca un puesto del taller: la rueca hila, el telar teje, la tina tiñe y en la mesa y el bastidor se cortan y cosen las prendas.'}</small></p>
        <div class="coc-tabs" role="tablist">${SECCIONES.map(([id, txt]) => html`<button type="button" role="tab" class="chip-toggle ${id === seccion ? 'is-on' : ''}" aria-selected="${id === seccion}" data-seccion="${id}">${txt}${id === 'encargos' && est.encargos.length ? html` <span class="badge">${est.encargos.length}</span>` : ''}</button>`)}</div>
        <div data-sas-seccion>
          ${seccion === 'taller' ? vistaTaller(app, pj, mats, sel) : ''}
          ${seccion === 'patrones' ? vistaPatrones(app, pj, mats) : ''}
          ${seccion === 'arreglos' ? vistaArreglos(app, pj) : ''}
          ${seccion === 'encargos' ? vistaEncargos(app, pj, est) : ''}
          ${seccion === 'mercado' ? vistaMercado(app, pj, est) : ''}
        </div>
        ${est.diario.length ? html`<section class="card"><h4 class="min-sub">Diario del taller</h4>
          <ol class="min-log">${est.diario.slice(0, 10).map((l) => html`<li><span class="min-log__h">D${l.dia}</span> ${l.texto}</li>`)}</ol></section>` : ''}
      </div>
      <aside class="min-side">${lateral(app, pj, est, costurero)}</aside>
    </div>`);
  aplicarColores(el);
  for (const f of el.querySelectorAll('.ofi-bar__fill[data-i]')) f.style.width = `${f.dataset.i}%`;
  conectar(el, app, meta, { pj, est, mats });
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

const valor = (app, k, lista) => (lista.some((m) => m.key === app.ui[k]) ? app.ui[k] : lista[0]?.key ?? '');
const numero = (app, k, max) => Math.max(1, Math.min(max, Math.trunc(Number(app.ui[k])) || 1));
const selectCampo = (campo, lista, sel, vacio) => (lista.length
  ? html`<select class="select select--sm" data-sas-campo="${campo}">${lista.map((m) => opcion(m, sel))}</select>`
  : html`<span class="muted"><small>${vacio}</small></span>`);
const selectN = (campo, max, n, nombre) => html`<label class="sas-n">${nombre} <select class="select select--sm" data-sas-campo="${campo}">${Array.from({ length: max }, (_, i) => html`<option value="${i + 1}" ${i + 1 === n ? 'selected' : ''}>${i + 1}</option>`)}</select></label>`;

// ── Taller: hilar, tejer, teñir ───────────────────────────────────────────

function vistaTaller(app, pj, mats, sel) {
  if (!PROCESOS.includes(sel)) {
    return html`<section class="card"><p class="muted">Toca la <b>rueca</b>, el <b>telar</b> o la <b>tina</b> para trabajar en ellos. Para cortar y coser, ve a <button type="button" class="btn btn--ghost btn--sm" data-seccion="patrones">✂️ Patrones</button>.</p>
      <ol class="sas-camino"><li>🐑 Fibra (lana, lino o seda)</li><li>🎡 Hilo</li><li>🪟 Tela</li><li>🛁 Tela teñida</li><li>✂️🪡 Prenda</li></ol>
      <p class="muted"><small>El cuero y el pelaje de la Caza y del Ganadero se cortan y se cosen directamente.</small></p></section>`;
  }
  const e = S.estaciones[sel];
  if (!pj.estaciones.has(sel)) {
    return html`<section class="card"><p>🔒 No tienes ${e.nombre.toLowerCase()}. <button type="button" class="btn btn--sm" data-seccion="mercado">🛒 Ir al Mercado</button></p></section>`;
  }
  if (sel === 'rueca') {
    const fibras = mats.filter((m) => m.fibra);
    const k = valor(app, 'sasHilarKey', fibras);
    const n = numero(app, 'sasHilarN', S.hilar.max);
    const razon = !fibras.length ? 'No tienes lana, lino ni seda.' : bloqueo(app, pj, S.hilar.horas);
    return html`<section class="card sas-proceso"><h4 class="min-sub">🎡 Hilar <small class="muted">· ${S.hilar.texto}</small></h4>
      <div class="sas-fila">${selectCampo('sasHilarKey', fibras, k, 'No tienes fibras: lana y seda del Ganadero, lino de la Agricultura.')} ${selectN('sasHilarN', S.hilar.max, n, 'Cuántas')}</div>
      <button type="button" class="btn btn--gold" data-sas-hilar ${razon ? 'disabled' : ''} title="${razon}">Hilar · ${S.hilar.horas} h</button>
      ${razon ? html`<p class="muted"><small>${razon}</small></p>` : ''}</section>`;
  }
  if (sel === 'telar') {
    const hilos = mats.filter((m) => m.oficio === OFICIO && leer(m.recurso)?.tipo === 'hilo');
    const k = valor(app, 'sasTejerKey', hilos);
    const n = numero(app, 'sasTejerN', S.tejer.max);
    const razon = !hilos.length ? 'No tienes hilo: hílalo en la rueca.' : bloqueo(app, pj, S.tejer.horas * n);
    return html`<section class="card sas-proceso"><h4 class="min-sub">🪟 Tejer <small class="muted">· ${S.tejer.texto}</small></h4>
      <div class="sas-fila">${selectCampo('sasTejerKey', hilos, k, 'No tienes hilo: hílalo en la rueca.')} ${selectN('sasTejerN', S.tejer.max, n, 'Piezas')}</div>
      <button type="button" class="btn btn--gold" data-sas-tejer ${razon ? 'disabled' : ''} title="${razon}">Tejer · ${S.tejer.horas * n} h</button>
      ${razon ? html`<p class="muted"><small>${razon}</small></p>` : ''}</section>`;
  }
  const telas = mats.filter((m) => m.oficio === OFICIO && leer(m.recurso)?.tipo === 'tela' && !leer(m.recurso).color);
  const tintes = mats.filter((m) => m.tinte);
  const k = valor(app, 'sasTenirKey', telas);
  const kt = valor(app, 'sasTinteKey', tintes);
  const n = numero(app, 'sasTenirN', S.tenir.max);
  const razon = !telas.length ? 'No tienes tela sin teñir.' : !tintes.length ? 'No tienes tintes.' : bloqueo(app, pj, S.tenir.horas);
  return html`<section class="card sas-proceso"><h4 class="min-sub">🛁 Teñir <small class="muted">· ${S.tenir.texto}${pj.esp.has('tintorero') ? ' Con tu especialidad, un tinte alcanza para dos.' : ''}</small></h4>
    <div class="sas-fila">${selectCampo('sasTenirKey', telas, k, 'No tienes tela sin teñir: téjela en el telar.')} ${selectCampo('sasTinteKey', tintes, kt, 'No tienes tintes.')} ${selectN('sasTenirN', S.tenir.max, n, 'Piezas')}</div>
    <p class="sas-muestras">${Object.entries(S.colores).map(([id, c]) => html`<span class="sas-tono"><span class="sas-muestra sas-c-${id}"></span>${c.nombre}</span>`)}</p>
    <button type="button" class="btn btn--gold" data-sas-tenir ${razon ? 'disabled' : ''} title="${razon}">Teñir · ${S.tenir.horas} h</button>
    ${razon ? html`<p class="muted"><small>${razon}</small></p>` : ''}
    <p class="muted"><small>Tintes: azafrán, ortiga, malaquita, alga roja, raíz de sangre, uvas, cebolla, liquen, carbón y flor de luna; el índigo y la lejía, en el Mercado.</small></p></section>`;
}

// ── Patrones ──────────────────────────────────────────────────────────────

function vistaPatrones(app, pj, mats) {
  const props = mats.filter((m) => m.prop);
  const ocultos = S.patrones.filter((p) => !pj.patrones.some((x) => x.id === p.id));
  const porDescubrir = ocultos.filter((p) => p.fuente === 'descubrir').length;
  return html`<section class="card sas-patrones">
    ${mesaExperimentar(app, pj, mats)}
    <label class="sas-juego-toggle"><input type="checkbox" data-sas-juego ${puntadasActivas() ? 'checked' : ''}> Minijuego de puntadas al coser (suma de −1 a +3)</label>
    ${Object.entries(S.categoriasPatron).map(([cat, info]) => {
      const lista = pj.patrones.filter((p) => p.categoria === cat);
      return lista.length ? html`<h4 class="min-sub">${info.icono} ${info.nombre}</h4><div class="sas-lista">${lista.map((p) => tarjetaPatron(app, pj, mats, props, p))}</div>` : '';
    })}
    ${ocultos.length ? html`<p class="muted"><small>🔒 Te faltan ${ocultos.length} patrones: ${ocultos.length - porDescubrir} con más maestría o en los patronarios del Mercado${porDescubrir ? `, y ${porDescubrir} que sólo se descubren experimentando en la mesa` : ''}.</small></p>` : ''}
  </section>`;
}

/** 2.39: probar combinaciones en la mesa para descubrir patrones. */
function mesaExperimentar(app, pj, mats) {
  const mesa = (app.ui.sasExp ?? []).filter((k) => mats.some((m) => m.key === k));
  const usados = new Map();
  for (const k of mesa) usados.set(k, (usados.get(k) ?? 0) + 1);
  const disp = mats.filter((m) => m.tipos.length && (usados.get(m.key) ?? 0) < m.n);
  const razon = mesa.length < 2 ? 'Pon al menos dos materiales.' : bloqueo(app, pj, S.experimentar.horas);
  return html`<details class="sas-exp" ${mesa.length || app.ui.sasExpOpen ? 'open' : ''}>
    <summary>🧪 Probar en la mesa <small class="muted">· descubre patrones nuevos</small></summary>
    <p class="muted"><small>${S.experimentar.texto}</small></p>
    <div class="sas-fila">${disp.length ? html`<select class="select select--sm" data-sas-exp-sel>${disp.map((m) => html`<option value="${m.key}">${m.nombre} · ${m.n - (usados.get(m.key) ?? 0)}</option>`)}</select>
      <button type="button" class="btn btn--sm" data-sas-exp-poner ${mesa.length >= S.experimentar.max ? 'disabled' : ''}>Poner en la mesa</button>` : html`<small class="muted">No te queda nada que poner.</small>`}</div>
    ${mesa.length ? html`<ul class="sas-mesa">${mesa.map((k, i) => html`<li><button type="button" class="chip-toggle" data-sas-exp-quitar="${i}" title="Quitar">${mats.find((m) => m.key === k)?.nombre ?? k} ✕</button></li>`)}</ul>` : ''}
    <button type="button" class="btn btn--gold btn--sm" data-sas-experimentar ${razon ? 'disabled' : ''} title="${razon}">✂️ Probar · ${S.experimentar.horas} h</button>
  </details>`;
}

function tarjetaPatron(app, pj, mats, props, p) {
  const elegidos = app.ui[`sasPz-${p.id}`] ?? {};
  const extra = app.ui[`sasEx-${p.id}`] ?? '';
  const t = !p.criatura && tallaDe(app.ui[`sasTa-${p.id}`]) ? app.ui[`sasTa-${p.id}`] : 'mediana';
  const horas = p.horas * (t === 'grande' ? 2 : 1);
  const razon = motivoPatron(app.state.character, pj, p.id, elegidos, t) || bloqueo(app, pj, horas);
  const origen = { descubrir: '📐 descubierto', patronario: '📚 patronario', maestro: '✨ única' }[p.fuente] ?? '';
  return html`<article class="sas-patron ${p.unica ? 'is-unica' : ''}">
    <header><span class="sas-patron__icono">${p.icono}</span><div><b>${p.nombre}</b>${origen ? html` <span class="badge">${origen}</span>` : ''}<br>
      <small class="muted">${horas} h · CD ${p.cd} · ${formatCp(p.valor * 100 * (tallaDe(t)?.valor ?? 1))} (común)${p.ca ? ` · CA ${p.ca}` : ''}${p.prop ? ` · ${propiedad(p.prop).icono} ${propiedad(p.prop).nombre}` : ''}</small></div></header>
    ${p.unica ? html`<p class="sas-unica"><small>✨ ${p.unica} Sólo sale si la tirada sale; si no, los materiales se pierden.</small></p>` : ''}
    ${p.nota && p.criatura ? html`<p class="muted"><small>${p.nota}</small></p>` : ''}
    ${p.criatura ? '' : html`<label class="sas-talla">Talla <select class="select select--sm" data-sas-talla="${p.id}">${Object.entries(S.tallas).map(([id, x]) => html`<option value="${id}" ${id === t ? 'selected' : ''}>${x.nombre}</option>`)}</select></label>`}
    <ul class="sas-piezas">${piezasDe(p, t).map((pz, i) => {
      const lista = mats.filter((m) => m.tipos.includes(pz.tipo));
      return html`<li><span>${S.tipos[pz.tipo].icono} ${pz.n} × ${S.tipos[pz.tipo].nombre.toLowerCase()}</span>
        ${lista.length ? html`<select class="select select--sm" data-sas-pieza="${p.id}" data-slot="${i}"><option value="">Lo mejor que tengas</option>${lista.map((m) => html`<option value="${m.key}" ${elegidos[i] === m.key ? 'selected' : ''}>${m.nombre} · ${m.n}</option>`)}</select>` : html`<small class="coc-motivo">No tienes</small>`}</li>`;
    })}
      ${props.length ? html`<li><span>✨ Propiedad (opcional)</span><select class="select select--sm" data-sas-extra="${p.id}"><option value="">${p.prop ? `La suya: ${propiedad(p.prop).nombre}` : 'Ninguna'}</option>${props.map((m) => html`<option value="${m.key}" ${extra === m.key ? 'selected' : ''}>${propiedad(m.prop).icono} ${propiedad(m.prop).nombre} · ${m.nombre}</option>`)}</select></li>` : ''}
    </ul>
    <button type="button" class="btn btn--gold btn--sm" data-sas-coser="${p.id}" ${razon ? 'disabled' : ''} title="${razon}">✂️ Cortar y coser · ${horas} h</button>
    ${razon ? html`<p class="muted"><small>${razon}</small></p>` : ''}
  </article>`;
}

// ── Arreglos ──────────────────────────────────────────────────────────────

function vistaArreglos(app, pj) {
  const lista = arreglables(app.state.character);
  const r1 = bloqueo(app, pj, S.arreglos.remendar.horas);
  return html`<section class="card sas-arreglos">
    <p class="muted"><small>${S.arreglos.remendar.texto} ${S.arreglos.ajustar.texto} Remendar gasta una pieza de tela (o de cuero o pelaje) y una madeja de hilo; ajustar, sólo el hilo. ${S.emblemas.texto}</small></p>
    ${lista.length ? html`<ul class="sas-arreglos__lista">${lista.map((x) => html`<li>
      <span><b>${x.item.name}</b>${x.rota ? html` <span class="badge badge--danger">🪡 Rota</span>` : ''}${x.ajuste ? html` <span class="badge">📏 ${x.ajuste}</span>` : ''}${x.item.costura?.emblema ? html` <span class="badge">${x.item.costura.emblema}</span>` : ''}${x.armadura ? html` <small class="muted">· armadura</small>` : ''}</span>
      <span class="sas-acciones">
        ${x.rota
          ? html`<button type="button" class="btn btn--gold btn--sm" data-sas-remendar="${x.index}" ${r1 ? 'disabled' : ''} title="${r1}">Remendar · 1 h</button>
            <button type="button" class="btn btn--ghost btn--sm" data-sas-rota="${x.index}" data-on="0">No está rota</button>`
          : html`<button type="button" class="btn btn--ghost btn--sm" data-sas-rota="${x.index}" data-on="1" title="Cuando se rompe en juego (lo dice el DM)">Marcar rota</button>`}
        <button type="button" class="btn btn--sm" data-sas-ajustar="${x.index}" ${r1 ? 'disabled' : ''} title="${r1}">Ajustar · 1 h</button>
        <button type="button" class="btn btn--sm" data-sas-bordar="${x.index}" ${r1 ? 'disabled' : ''} title="${r1 || S.emblemas.texto}">Bordar · 1 h</button>
      </span></li>`)}</ul>`
      : html`<p class="muted">No llevas ropa, bolsas ni armaduras ligeras en el inventario.</p>`}
  </section>`;
}

// ── Encargos ──────────────────────────────────────────────────────────────

function vistaEncargos(app, pj, est) {
  const { ctx, pjId, character } = app.state;
  const { vigentes, vencidos: idos } = vencidos(est, ctx.dia);
  const ofertas = ofertasDelDia({ seed: pjId, dia: ctx.dia, patrones: pj.patrones, estado: est });
  const lleno = est.encargos.length >= S.encargos.max;
  return html`<section class="card sas-encargos">
    <h4 class="min-sub">Tus encargos <small class="muted">(${est.encargos.length}/${S.encargos.max})</small></h4>
    ${est.encargos.length ? html`<ul class="sas-encargos__lista">
      ${vigentes.map((e) => {
        const tiene = prendasPara(character, e);
        return html`<li><span><b>${e.cliente}</b>: ${textoEncargo(e)}<br><small class="muted">Paga ${formatCp(e.pagoCp)} · ${e.hasta === ctx.dia ? 'vence hoy' : `hasta el día ${e.hasta}`}</small></span>
          <button type="button" class="btn btn--gold btn--sm" data-sas-entregar="${e.id}" ${tiene ? '' : 'disabled'} title="${tiene ? '' : 'No tienes esa prenda en el Costurero'}">${tiene ? 'Entregar' : 'Falta la prenda'}</button></li>`;
      })}
      ${idos.map((e) => html`<li class="is-vencido"><span><b>${e.cliente}</b>: ${textoEncargo(e)}<br><small class="muted">El plazo venció: se fue sin pagar.</small></span>
        <button type="button" class="btn btn--ghost btn--sm" data-sas-olvidar="${e.id}">Quitar</button></li>`)}
    </ul>` : html`<p class="muted">No tienes encargos.</p>`}
    <h4 class="min-sub">Clientes de hoy</h4>
    ${ofertas.length ? html`<ul class="sas-encargos__lista">${ofertas.map((o) => html`<li><span>${o.n > 1 ? html`<span class="badge">🎽 Uniformes</span> ` : ''}<b>${o.cliente}</b> quiere ${textoEncargo(o)}${o.color ? html` <span class="sas-muestra sas-c-${o.color}"></span>` : ''}<br><small class="muted">Paga ${formatCp(o.pagoCp)} · plazo hasta el día ${o.hasta}</small></span>
      <span class="sas-acciones"><button type="button" class="btn btn--sm" data-sas-aceptar="${o.id}" ${lleno ? 'disabled' : ''} title="${lleno ? 'Ya tienes demasiados encargos' : ''}">Aceptar</button>
      <button type="button" class="btn btn--ghost btn--sm" data-sas-rechazar="${o.id}">Rechazar</button></span></li>`)}</ul>`
      : html`<p class="muted">Hoy no viene nadie más. Mañana, otros clientes.</p>`}
  </section>`;
}

// ── Mercado ───────────────────────────────────────────────────────────────

function vistaMercado(app, pj, est) {
  const { ctx } = app.state;
  return html`<section class="card coc-mercado">
    <h4 class="min-sub">Puestos del taller</h4>
    <ul class="coc-utensilios">${Object.entries(S.estaciones).filter(([, e]) => !e.fija).map(([id, e]) => {
      const tiene = est.estaciones?.[id];
      const hoy = est.alquiler?.[id] === ctx.dia;
      return html`<li><span>${e.icono} <b>${e.nombre}</b> <small class="muted">${e.texto}</small></span>
        ${tiene ? html`<span class="badge badge--gold">Tuya</span>` : html`
          <button type="button" class="btn btn--sm" data-sas-comprar="${id}">Comprar · ${formatCp(e.precioCp)}</button>
          <button type="button" class="btn btn--ghost btn--sm" data-sas-alquilar="${id}" ${hoy ? 'disabled' : ''}>${hoy ? 'La tienes hoy ✓' : `Alquilar hoy · ${formatCp(e.alquilerCp)}`}</button>`}</li>`;
    })}</ul>
    <p class="muted"><small>La mesa de corte y el bastidor los tienes siempre.</small></p>
    <h4 class="min-sub">Tintes</h4>
    <ul class="coc-utensilios">${Object.entries(S.colores).filter(([, c]) => c.tienda).map(([id, c]) => html`<li><span><span class="sas-muestra sas-c-${id}"></span> <b>${c.tienda.nombre}</b> <small class="muted">${c.nombre} · tienes ${est.tintes?.[id] ?? 0}</small></span>
      <span class="sas-acciones"><button type="button" class="btn btn--sm" data-sas-tinte="${id}" data-n="1">1 · ${formatCp(c.tienda.precioCp)}</button>
      <button type="button" class="btn btn--ghost btn--sm" data-sas-tinte="${id}" data-n="5">5 · ${formatCp(c.tienda.precioCp * 5)}</button></span></li>`)}</ul>
    <p class="muted"><small>${pj.competente ? '' : 'Con «Herramientas de tejedor» o «de curtidor» (en la Tienda) sumas tu BC. '}Los demás tintes salen de la Recolección, la Agricultura y la Minería.</small></p>
    <h4 class="min-sub">🧶 Materiales</h4>
    <ul class="coc-utensilios">${materialesMercado().map((m) => html`<li><span><b>${m.nombre}</b> <small class="muted">común · ${m.oficio === 'sastreria' ? 'al Costurero' : `a tu bolsa de ${oficioNombre(m.oficio)}`} · tienes ${contenidoDe(app.state.character, m.oficio)[`${m.recurso}|comun`] ?? 0}</small></span>
      <span class="sas-acciones"><button type="button" class="btn btn--sm" data-sas-material="${m.id}" data-n="1">1 · ${formatCp(m.precioCp)}</button>
      <button type="button" class="btn btn--ghost btn--sm" data-sas-material="${m.id}" data-n="5">5 · ${formatCp(m.precioCp * 5)}</button></span></li>`)}</ul>
    <p class="muted"><small>Comprado sale más caro que sacarlo tú (×${String(S.mercado.recargo).replace('.', ',')}): la lana, el cuero y las pieles del Ganadero y la Caza, el lino de la Agricultura y el hierro de la Minería.</small></p>
    <h4 class="min-sub">📚 Patronarios de ${S.maestra.nombre}</h4>
    <p class="muted"><small>${S.maestra.texto}</small></p>
    <ul class="coc-utensilios">${S.patronarios.map((x) => {
      const tiene = est.patronarios?.includes(x.id);
      const falta = !pj.dm && pj.rango.indice < x.maestria;
      return html`<li><span>${x.icono} <b>${x.nombre}</b> <small class="muted">${x.patrones.map((id) => patron(id)?.nombre).join(', ')}${x.texto ? ` · ${x.texto}` : ''}</small></span>
        ${tiene ? html`<span class="badge badge--gold">Tuyo</span>` : html`<button type="button" class="btn btn--sm" data-sas-patronario="${x.id}" ${falta ? 'disabled' : ''}>${falta ? `🔒 Desde ${MAESTRIA[x.maestria]?.nombre ?? ''}` : `Comprar · ${formatCp(x.precioCp)}`}</button>`}</li>`;
    })}</ul>
    ${vistaTorre(app)}
  </section>`;
}

/** 2.39: el puesto de pieles y telas del piso de la Torre donde está el PJ. */
function vistaTorre(app) {
  const { ctx } = app.state;
  if (!ctx.enTorre || !ctx.piso) return html`<p class="muted"><small>🗼 En la Torre, cada piso tiene su puesto de pieles y telas (con propiedades más fuertes).</small></p>`;
  const lista = puestoTorre(ctx.piso);
  return html`<h4 class="min-sub">🗼 Puesto del piso ${ctx.piso}</h4>
    ${lista.length ? html`<ul class="coc-utensilios">${lista.map((r) => html`<li><span><b>${r.nombre}</b> <small class="muted">${r.nivel === 'unico' ? '✨ único del piso' : r.nivel} · sirve de ${r.tipos.map((t) => S.tipos[t].nombre.toLowerCase()).join(' o ')}${r.prop ? ` · ${propiedad(r.prop).icono} ${propiedad(r.prop).nombre}: ${propiedad(r.prop).texto}` : ''}</small></span>
      <span class="sas-acciones"><button type="button" class="btn btn--sm" data-sas-torre="${r.id}" data-n="1">1 · ${formatCp(r.precioCp)}</button>${r.nivel === 'unico' ? '' : html`<button type="button" class="btn btn--ghost btn--sm" data-sas-torre="${r.id}" data-n="5">5 · ${formatCp(r.precioCp * 5)}</button>`}</span></li>`)}</ul>`
      : html`<p class="muted"><small>En este piso no hay pieles ni telas a la venta.</small></p>`}`;
}

// ── Lateral ───────────────────────────────────────────────────────────────

function lateral(app, pj, est, costurero) {
  const d = pj.desglose;
  const cuenta = (tipo) => costurero.filter((x) => leer(x.recurso)?.tipo === tipo).reduce((t, x) => t + x.n, 0);
  const prendas = costurero.filter((x) => leer(x.recurso)?.tipo === 'prenda');
  return html`
    <section class="card min-miner-card">
      <h3>🧵 ${pj.nombre}</h3>
      <div class="min-bonus"><b>${signo(pj.B)}</b><span>Bonificador de costura<small>Destreza ${signo(d.destreza)}${d.competencia ? ` · competencia ${signo(d.competencia)}` : ''}${d.maestria ? ` · maestría ${signo(d.maestria)}` : ''}</small></span></div>
      <dl class="ofi-dl">
        <dt>Patrones</dt><dd>${pj.patrones.length} de ${S.patrones.length}</dd>
        <dt>Puestos</dt><dd>${[...pj.estaciones].map((k) => S.estaciones[k].icono).join(' ')}</dd>
        <dt>Costurero</dt><dd>🧶 ${cuenta('hilo')} · 🧵 ${cuenta('tela')} · 👕 ${cuenta('prenda')}${cuenta('torre') ? ` · 🗼 ${cuenta('torre')}` : ''}</dd>
        <dt>Dinero</dt><dd>${formatCp(pj.dineroCp)}</dd>
      </dl>
      ${prendas.length ? html`<ul class="sas-prendas">${prendas.slice(0, 6).map((x) => html`<li>${leer(x.recurso).patron.icono} ${DEF.nombreMaterial(x.recurso, x.calidad)}${x.n > 1 ? ` × ${x.n}` : ''}</li>`)}</ul>` : ''}
      <button type="button" class="btn btn--ghost btn--sm" data-ir-bolsa>🧶 Abrir el Costurero</button>
      ${pj.competente ? '' : html`<p class="muted"><small>Con competencia en «Herramientas de tejedor» o «de curtidor» sumas tu BC.</small></p>`}
      ${est.encargos.length ? html`<p class="muted"><small>📜 ${est.encargos.length} encargo${est.encargos.length === 1 ? '' : 's'} pendiente${est.encargos.length === 1 ? '' : 's'}.</small></p>` : ''}
    </section>
    ${tarjetaMaestria(app, OFICIO, pj, S.especialidades)}
    ${tarjetaComprador(app, OFICIO, { compacta: true })}
    <p class="muted min-unit"><small>🧵 ${S.unidad.nota}</small></p>`;
}

// ── Acciones ──────────────────────────────────────────────────────────────

function conectar(el, app, meta, { pj, est }) {
  const { ctx, pjId, sheet } = app.state;
  const repintar = () => renderPantalla(el, app, meta);
  const semilla = () => `${pjId}:${ctx.dia}:${est.tiradas ?? 0}`;

  /** Guarda un estado nuevo (sin horas) y cobra si hace falta. */
  async function guardar(r) {
    if (r.error) return toast(r.error, { type: 'warning' });
    let c2 = guardarEstado(app.state.character, OFICIO, r.estado);
    if (r.gastoCp) {
      const p = pay(c2.equipment.coins, r.gastoCp);
      if (!p.ok) return toast('No te alcanza el dinero.', { type: 'warning' });
      c2 = { ...c2, equipment: { ...c2.equipment, coins: p.coins } };
    }
    await app.commit(c2, []);
    return toast(r.texto, { type: 'success' });
  }

  /** Saca lo gastado, aplica los cambios del objeto y la recompensa. */
  async function aplicar(r, { modo, titulo, estadoBase = est, tiradaTitulo = 'Tirada de costura' }) {
    const j = app.horasHoy();
    let c1 = app.state.character;
    let estado = { ...estadoBase, tiradas: (est.tiradas ?? 0) + 1 };
    for (const g of r.gasta ?? []) {
      if (g.oficio === 'tienda') estado = { ...estado, tintes: { ...estado.tintes, [g.recurso]: Math.max(0, (estado.tintes?.[g.recurso] ?? 0) - g.n) } };
      else c1 = tirarDeBolsa(c1, { oficio: g.oficio, recurso: g.recurso, calidad: g.calidad, n: g.n }).character;
    }
    if (r.descubre) estado = { ...estado, patrones: [...new Set([...(estado.patrones ?? []), r.descubre])] };
    if (Number.isInteger(r.index) && r.costura) {
      const items = c1.equipment.items.map((it, i) => (i === r.index ? { ...it, costura: r.costura, ...(r.notes ? { notes: r.notes } : {}) } : it));
      c1 = { ...c1, equipment: { ...c1.equipment, items } };
    }
    estado = anotar(estado, ctx.dia, r.log);
    const horas = r.horas ?? 0;
    const cans = horas ? cansancio({ pj, seed: `${pjId}:${ctx.dia}:sas`, desde: j.horas, hasta: j.horas + horas, agotado: j.agotado }) : { agotado: j.agotado };
    const rec = aplicarRecompensa(c1, {
      oficio: OFICIO, def: DEF, rangoExtra: pj.rangoExtra, modo, titulo, lugar: 'Taller',
      lotes: r.lotes ?? [], xp: r.xp ?? 0, dano: 0, gastoCp: r.gastoCp ?? 0, ganaCp: r.pagoCp ?? 0, horas, horasInicio: j.horas, dia: ctx.dia, agotado: cans.agotado,
      estado, hpMax: sheet.hp.max, inspUsada: r.inspUsada, notas: r.log,
    });
    await app.commit(rec.character, rec.events);
    app.sincronizarFranja();
    if (cans.agotado && !j.agotado) toast('😩 Llevas demasiadas horas: quedas agotado (desventaja hasta mañana).', { type: 'warning' });
    if (!r.tirada) return toast(r.log, { type: 'success', duration: 7000 });
    const ir = await mostrarRecompensa({
      resumen: rec.resumen, def: DEF, oficio: meta, titulo, subtitulo: r.log, tono: r.arruinado || r.exito === false ? 'malo' : 'bueno',
      tirada: r.tirada, tiradaTitulo,
      sinLotes: r.descubre ? 'Ya puedes coserlo: lo tienes en ✂️ Patrones.' : r.exito ? 'Trabajo hecho: la prenda está en tu inventario.' : '',
    });
    return trasRecompensa(app, OFICIO, ir, rec.resumen);
  }

  async function hacer(r, opts) {
    if (r.error) return toast(r.error, { type: 'warning' });
    const b = bloqueo(app, pj, r.horas ?? 0);
    if (b) return toast(b, { type: 'warning' });
    return aplicar(r, opts);
  }

  const ch = () => app.state.character;

  /** 2.56: compra un material del Mercado y lo mete en la bolsa de su oficio. */
  async function comprarMat(id, n) {
    const r = comprarMaterial(id, n, { dineroCp: pj.dineroCp });
    if (r.error) return toast(r.error, { type: 'warning' });
    const m = meterEnBolsa(ch(), r.meter);
    if (m.error) return toast(m.error, { type: 'warning' });
    const p = pay(m.character.equipment.coins, r.gastoCp);
    if (!p.ok) return toast('No te alcanza el dinero.', { type: 'warning' });
    await app.commit({ ...m.character, equipment: { ...m.character.equipment, coins: p.coins } }, []);
    return toast(`${r.texto} Está en tu ${m.bolsa.toLowerCase()}.`, { type: 'success' });
  }

  async function hacerCoser(id) {
    const p = patron(id);
    const elegidos = app.ui[`sasPz-${id}`] ?? {};
    const extra = app.ui[`sasEx-${id}`] || null;
    const t = !p.criatura && tallaDe(app.ui[`sasTa-${id}`]) ? app.ui[`sasTa-${id}`] : 'mediana';
    const motivo = motivoPatron(ch(), pj, id, elegidos, t) || bloqueo(app, pj, p.horas * (t === 'grande' ? 2 : 1));
    if (motivo) return toast(motivo, { type: 'warning' });
    let bono = 0;
    let texto = '';
    if (puntadasActivas()) {
      const j = await coser({ titulo: p.nombre, cd: p.cd, destreza: pj.desglose.destreza, seed: `${semilla()}:${id}` });
      if (!j) return undefined;
      bono = j.bono;
      texto = j.texto;
    }
    const r = confeccionar({ character: ch(), pj, patronId: id, elegidos, extra, bono, seed: semilla(), talla: t });
    if (texto && !r.error) r.log = `${r.log} (${texto.toLowerCase()})`;
    return hacer(r, { modo: 'coser', titulo: p.nombre });
  }

  /** 2.39: pide el emblema (icono y texto) y borda. */
  async function pedirEmblema(index) {
    const it = ch().equipment.items[index];
    const prev = it?.costura?.emblema ?? '';
    const r0 = await openDialog({
      title: `🪡 Bordar en ${it?.name ?? 'la prenda'}`,
      size: 'sm',
      render(body, close) {
        setHtml(body, html`<form class="stack" data-emblema>
          <p class="muted"><small>${S.emblemas.texto}${prev ? ` Ahora lleva: ${prev}.` : ''}</small></p>
          <fieldset class="sas-iconos"><legend>Emblema</legend>${S.emblemas.iconos.map((ic, i) => html`<label class="chip"><input type="radio" name="icono" value="${ic}" ${i === 0 ? 'checked' : ''}> ${ic}</label>`)}</fieldset>
          <label class="field"><span class="field__label">De quién</span><input class="input" name="texto" maxlength="40" required placeholder="Alianza del Alba, Gremio de herreros…"></label>
          <div class="dialog__actions"><button type="submit" class="btn btn--gold">Bordar · ${S.emblemas.horas} h</button></div>
        </form>`);
        body.querySelector('form').onsubmit = (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          close({ icono: String(fd.get('icono')), texto: String(fd.get('texto') ?? '') });
        };
      },
    });
    if (!r0) return undefined;
    return bloquear(el, () => hacer(bordar({ character: ch(), pj, index, icono: r0.icono, texto: r0.texto, seed: semilla() }), { modo: 'arreglo', titulo: 'Bordar', tiradaTitulo: 'Tirada de bordado' }), 'No se pudo bordar.');
  }

  el.onclick = async (ev) => {
    const t = ev.target;
    const estacion = t.closest('.sas-est')?.dataset.estacion ?? t.closest('[data-puesto]')?.dataset.puesto;
    if (estacion) {
      app.ui.sasEst = app.ui.sasEst === estacion ? '' : estacion;
      app.ui.sasSeccion = ['mesa', 'bastidor'].includes(estacion) ? 'patrones' : 'taller';
      return repintar();
    }
    const secc = t.closest('[data-seccion]')?.dataset.seccion;
    if (secc) { app.ui.sasSeccion = secc; return repintar(); }
    if (t.closest('[data-sas-hilar]')) {
      return bloquear(el, () => hacer(hilar({ character: ch(), pj, key: app.ui.sasHilarKey || el.querySelector('[data-sas-campo="sasHilarKey"]')?.value, n: Number(app.ui.sasHilarN) || 1, seed: semilla() }), { modo: 'hilar', titulo: 'Hilar', tiradaTitulo: 'Tirada de hilado' }), 'Algo salió mal en el taller.');
    }
    if (t.closest('[data-sas-tejer]')) {
      return bloquear(el, () => hacer(tejer({ character: ch(), pj, key: app.ui.sasTejerKey || el.querySelector('[data-sas-campo="sasTejerKey"]')?.value, piezas: Number(app.ui.sasTejerN) || 1, seed: semilla() }), { modo: 'tejer', titulo: 'Tejer', tiradaTitulo: 'Tirada de tejido' }), 'Algo salió mal en el taller.');
    }
    if (t.closest('[data-sas-tenir]')) {
      return bloquear(el, () => hacer(tenir({
        character: ch(), pj, key: app.ui.sasTenirKey || el.querySelector('[data-sas-campo="sasTenirKey"]')?.value,
        tinteKey: app.ui.sasTinteKey || el.querySelector('[data-sas-campo="sasTinteKey"]')?.value, piezas: Number(app.ui.sasTenirN) || 1, seed: semilla(),
      }), { modo: 'tenir', titulo: 'Teñir', tiradaTitulo: 'Tirada de tinte' }), 'Algo salió mal en el taller.');
    }
    const cos = t.closest('[data-sas-coser]')?.dataset.sasCoser;
    if (cos) return bloquear(el, () => hacerCoser(cos), 'Algo salió mal en el taller.');
    const rota = t.closest('[data-sas-rota]');
    if (rota) {
      const r = marcarRota(ch(), Number(rota.dataset.sasRota), rota.dataset.on === '1');
      if (r.error) return toast(r.error, { type: 'warning' });
      await app.commit(r.character, []);
      return repintar();
    }
    const rem = t.closest('[data-sas-remendar]')?.dataset.sasRemendar;
    if (rem !== undefined) return bloquear(el, () => hacer(remendar({ character: ch(), pj, index: Number(rem), seed: semilla() }), { modo: 'arreglo', titulo: 'Remendar', tiradaTitulo: 'Tirada de remiendo' }), 'No se pudo remendar.');
    const aju = t.closest('[data-sas-ajustar]')?.dataset.sasAjustar;
    if (aju !== undefined) {
      const raza = getRace(ch()?.race?.key)?.name ?? '';
      return bloquear(el, () => hacer(ajustar({ character: ch(), pj, index: Number(aju), seed: semilla(), raza }), { modo: 'arreglo', titulo: 'Ajustar', tiradaTitulo: 'Tirada de ajuste' }), 'No se pudo ajustar.');
    }
    const acep = t.closest('[data-sas-aceptar]')?.dataset.sasAceptar;
    if (acep) {
      const o = ofertasDelDia({ seed: pjId, dia: ctx.dia, patrones: pj.patrones, estado: est }).find((x) => x.id === acep);
      return bloquear(el, () => guardar(aceptar(est, o, ctx.dia)), 'No se pudo aceptar.');
    }
    const rech = t.closest('[data-sas-rechazar]')?.dataset.sasRechazar;
    if (rech) return bloquear(el, () => guardar(rechazar(est, rech, ctx.dia)), 'No se pudo rechazar.');
    const olv = t.closest('[data-sas-olvidar]')?.dataset.sasOlvidar;
    if (olv) return bloquear(el, () => guardar({ estado: { ...est, encargos: est.encargos.filter((e) => e.id !== olv) }, texto: 'Quitas el encargo vencido.' }), 'No se pudo quitar.');
    const ent = t.closest('[data-sas-entregar]')?.dataset.sasEntregar;
    if (ent) {
      const r = entregar(ch(), est, ent, ctx.dia);
      if (r.error) return toast(r.error, { type: 'warning' });
      return bloquear(el, () => aplicar(r, { modo: 'encargo', titulo: 'Encargo entregado', estadoBase: r.estado }), 'No se pudo entregar.');
    }
    const comp = t.closest('[data-sas-comprar]')?.dataset.sasComprar;
    if (comp) return bloquear(el, () => guardar(comprarEstacion(est, comp, { dineroCp: pj.dineroCp })), 'No se pudo comprar.');
    const alq = t.closest('[data-sas-alquilar]')?.dataset.sasAlquilar;
    if (alq) return bloquear(el, () => guardar(alquilarEstacion(est, alq, { dia: ctx.dia, dineroCp: pj.dineroCp })), 'No se pudo alquilar.');
    const mat = t.closest('[data-sas-material]');
    if (mat) return bloquear(el, () => comprarMat(mat.dataset.sasMaterial, Number(mat.dataset.n) || 1), 'No se pudo comprar.');
    const tin = t.closest('[data-sas-tinte]');
    if (tin) return bloquear(el, () => guardar(comprarTinte(est, tin.dataset.sasTinte, Number(tin.dataset.n) || 1, { dineroCp: pj.dineroCp })), 'No se pudo comprar.');
    // 2.39: experimentar, bordar, patronarios y el puesto de la Torre.
    if (t.closest('[data-sas-exp-poner]')) {
      const k = el.querySelector('[data-sas-exp-sel]')?.value;
      if (k) app.ui.sasExp = [...(app.ui.sasExp ?? []), k].slice(0, S.experimentar.max);
      return repintar();
    }
    const qx = t.closest('[data-sas-exp-quitar]')?.dataset.sasExpQuitar;
    if (qx !== undefined) { app.ui.sasExp = (app.ui.sasExp ?? []).filter((_, i) => i !== Number(qx)); return repintar(); }
    if (t.closest('.sas-exp > summary')) { app.ui.sasExpOpen = !t.closest('details').open; return undefined; }
    if (t.closest('[data-sas-experimentar]')) {
      return bloquear(el, async () => {
        const r = experimentar({ character: ch(), pj, keys: app.ui.sasExp ?? [], seed: semilla() });
        if (r.error) return toast(r.error, { type: 'warning' });
        const b = bloqueo(app, pj, r.horas);
        if (b) return toast(b, { type: 'warning' });
        if (r.descubre) app.ui.sasExp = [];
        return aplicar(r, { modo: 'experimentar', titulo: r.descubre ? 'Patrón descubierto' : 'Probar en la mesa', tiradaTitulo: 'Tirada de corte' });
      }, 'Algo salió mal en el taller.');
    }
    const bor = t.closest('[data-sas-bordar]')?.dataset.sasBordar;
    if (bor !== undefined) return pedirEmblema(Number(bor));
    const pat = t.closest('[data-sas-patronario]')?.dataset.sasPatronario;
    if (pat) return bloquear(el, () => guardar(comprarPatronario(est, pat, { dineroCp: pj.dineroCp, rangoIndice: pj.rango.indice, dm: pj.dm })), 'No se pudo comprar.');
    const tor = t.closest('[data-sas-torre]');
    if (tor) {
      const r = comprarTorre(ctx.piso, tor.dataset.sasTorre, Number(tor.dataset.n) || 1, { dineroCp: pj.dineroCp });
      if (r.error) return toast(r.error, { type: 'warning' });
      return bloquear(el, () => aplicar({ ...r, log: r.texto, horas: 0, xp: 0 }, { modo: 'compra', titulo: 'Puesto de la Torre' }), 'No se pudo comprar.');
    }
    if (t.closest('[data-ir-bolsa]')) return app.irA({ tab: 'bolsas', bolsa: OFICIO });
    const esp = t.closest('[data-especialidad]')?.dataset.especialidad;
    if (esp) return especialidadUI(app, OFICIO, meta, S.especialidades, esp, pj.rangoExtra);
    if (t.closest('[data-inspiracion]')) return inspiracionUI(app);
    if (t.closest('[data-a]')?.dataset.a === 'volver-lobby') return app.irA({ oficio: null });
    return undefined;
  };
  // Los puestos del taller también se eligen con el teclado.
  el.onkeydown = (ev) => {
    const e0 = ev.target.closest?.('.sas-est')?.dataset.estacion;
    if (e0 && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); ev.target.closest('.sas-est').dispatchEvent(new MouseEvent('click', { bubbles: true })); }
  };
  el.onchange = (ev) => {
    const t = ev.target;
    if (t.matches('[data-sas-juego]')) { activarPuntadas(t.checked); return; }
    const campo = t.closest('[data-sas-campo]')?.dataset.sasCampo;
    if (campo) { app.ui[campo] = t.value; repintar(); return; }
    const pz = t.closest('[data-sas-pieza]');
    if (pz) {
      const k = `sasPz-${pz.dataset.sasPieza}`;
      app.ui[k] = { ...(app.ui[k] ?? {}), [pz.dataset.slot]: t.value };
      repintar();
      return;
    }
    const ta = t.closest('[data-sas-talla]');
    if (ta) { app.ui[`sasTa-${ta.dataset.sasTalla}`] = t.value; repintar(); return; }
    const ex = t.closest('[data-sas-extra]');
    if (ex) { app.ui[`sasEx-${ex.dataset.sasExtra}`] = t.value; repintar(); }
  };
  el.oninput = null;
}

