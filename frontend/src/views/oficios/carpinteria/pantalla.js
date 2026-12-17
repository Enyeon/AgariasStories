// Pantalla de la Carpintería (AgSt 2.51): el taller con sus puestos
// (secadero, caballetes, banco y torno), las obras (ensamblar, con el
// minijuego de encaje) y el mercado. Toda la lógica está en
// domain/oficios/carpinteria; aquí sólo se pinta y se guarda.
import './carpinteria.css';
import { textoBloqueo, avisoOficio } from '../actividad.js';
import { html, setHtml } from '../../../ui/dom.js';
import { toast } from '../../../ui/feedback.js';
import { formatCp, pay } from '../../../domain/money.js';
import { HORAS_MAX } from '../../../domain/oficios/core/estado.js';
import { MUESCAS_MAX } from '../../../domain/oficios/core/herramienta.js';
import { aplicarRecompensa, guardarEstado, tirarDeBolsa, contenidoDe } from '../../../domain/oficios/core/recompensas.js';
import { cansancio } from '../../../domain/oficios/core/cansancio.js';
import { CARP as C, DEF, patron, leer, armaBase, efectoMadera } from '../../../domain/oficios/carpinteria/datos.js';
import { carpinteriaVacia, anotar } from '../../../domain/oficios/carpinteria/estado.js';
import { perfilCarpintero, herramientasRotasCarp } from '../../../domain/oficios/carpinteria/perfil.js';
import { materialesDe, secar, recogerSecado, aserrar, cepillar, ensamblar, acabar, motivoPatron, cdAserrar, cdCepillar, tablasPorHaz, diasSecado, elegirPiezas, maderaPrincipal } from '../../../domain/oficios/carpinteria/taller.js';
import { comprarEstacion, alquilarEstacion, insumosTienda, comprarInsumo, herramientasTienda, comprarHerramienta } from '../../../domain/oficios/carpinteria/compras.js';
import { aplicarColores, signo } from '../comun.js';
import { mostrarRecompensa } from '../recompensa.js';
import { trasRecompensa } from '../despues.js';
import { tarjetaComprador } from '../bolsas.js';
import { inspiracionUI, tarjetaMaestria, especialidadUI, bloquear, repararUI, repararConjuroUI, puedeReparar } from '../lateral.js';
import { ofertasDelDia, aceptar, rechazar, entregar, textoEncargo, vencidos, obraPara } from '../../../domain/oficios/carpinteria/encargos.js';
import { escenaTaller } from './escena.js';
import { encajar, encajeActivo, activarEncaje } from './encaje.js';

const OFICIO = 'carpinteria';
const SECCIONES = [['taller', '🪵 Taller'], ['obras', '🔨 Obras'], ['encargos', '📜 Encargos'], ['mercado', '🛒 Mercado']];
const opcion = (m, sel) => html`<option value="${m.key}" ${m.key === sel ? 'selected' : ''}>${m.nombre} · ${m.n}</option>`;

export function renderPantalla(el, app, meta) {
  const { character, sheet, ctx } = app.state;
  const est = character.oficios?.estado?.[OFICIO] ?? carpinteriaVacia();
  const pj = perfilCarpintero(character, sheet, est, { dia: ctx.dia });
  pj.agotado = app.horasHoy().agotado === true;
  const mats = materialesDe(character);
  const motivos = Object.fromEntries(Object.keys(C.estaciones).map((k) => [k, pj.estaciones.has(k) ? '' : 'Cómpralo o alquílalo en el Mercado']));
  const sel = C.estaciones[app.ui.carEst] ? app.ui.carEst : '';
  const seccion = SECCIONES.some(([id]) => id === app.ui.carSeccion) ? app.ui.carSeccion : 'taller';
  const listos = est.secando.filter((x) => x.listo <= ctx.dia).length;
  const ultima = mats.find((m) => m.etapa === 'obra');
  const solo = !ctx.puede;

  setHtml(el, html`
    <div class="min-layout">
      <div class="min-main">
        <div class="min-nav">
          <button type="button" class="btn btn--ghost btn--sm" data-a="volver-lobby">← Todos los oficios</button>
          <h2 class="min-title">${meta.icono} ${meta.nombre}</h2>
          <button type="button" class="btn btn--ghost btn--sm" data-guia="carpinteria">📖 Guía</button>
        </div>
        ${solo ? html`<p class="ofi-warn">${ctx.razon} Puedes mirar tu taller, pero no trabajar.</p>` : ''}
        ${pj.hp.actual <= 0 ? html`<p class="ofi-warn">Sin puntos de golpe no puedes trabajar: descansa primero.</p>` : ''}
        ${app.actividadEnCurso() ? avisoOficio(app, textoBloqueo(app)) : ''}
        <div class="car-escena-wrap">${escenaTaller({ sel, motivos, secando: est.secando.length, listos, obra: ultima?.obra?.patron.icono ?? '' })}</div>
        <div class="sas-puestos" role="group" aria-label="Puestos del taller">${Object.entries(C.estaciones).map(([id, e]) => html`<button type="button" class="chip-toggle ${sel === id ? 'is-on' : ''}" data-puesto="${id}" aria-pressed="${sel === id}">${motivos[id] ? '🔒 ' : ''}${e.icono} ${e.nombre}${id === 'secadero' && listos ? html` <span class="badge badge--gold">${listos}</span>` : ''}</button>`)}</div>
        <p class="muted coc-ayuda"><small>${sel ? html`${C.estaciones[sel].icono} <b>${C.estaciones[sel].nombre}</b>: ${C.estaciones[sel].texto} ${motivos[sel] ? html`<span class="coc-motivo">🔒 ${motivos[sel]}</span>` : ''}` : 'Toca un puesto del taller: el secadero seca la madera, en los caballetes se asierra, en el banco se cepilla, se ensambla y se da el acabado, y el torno tornea las piezas redondas.'}</small></p>
        <div class="coc-tabs" role="tablist">${SECCIONES.map(([id, txt]) => html`<button type="button" role="tab" class="chip-toggle ${id === seccion ? 'is-on' : ''}" aria-selected="${id === seccion}" data-seccion="${id}">${txt}${id === 'encargos' && est.encargos.length ? html` <span class="badge">${est.encargos.length}</span>` : ''}</button>`)}</div>
        <div data-car-seccion>
          ${seccion === 'taller' ? vistaTaller(app, pj, est, mats, sel) : ''}
          ${seccion === 'obras' ? vistaObras(app, pj, mats) : ''}
          ${seccion === 'encargos' ? vistaEncargos(app, pj, est) : ''}
          ${seccion === 'mercado' ? vistaMercado(app, pj, est) : ''}
        </div>
        ${est.diario.length ? html`<section class="card"><h4 class="min-sub">Diario del taller</h4>
          <ol class="min-log">${est.diario.slice(0, 10).map((l) => html`<li><span class="min-log__h">D${l.dia}</span> ${l.texto}</li>`)}</ol></section>` : ''}
      </div>
      <aside class="min-side">${lateral(app, pj, est)}</aside>
    </div>`);
  aplicarColores(el);
  for (const f of el.querySelectorAll('.ofi-bar__fill[data-i]')) f.style.width = `${f.dataset.i}%`;
  conectar(el, app, meta, { pj, est });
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
  ? html`<select class="select select--sm" data-car-campo="${campo}">${lista.map((m) => opcion(m, sel))}</select>`
  : html`<span class="muted"><small>${vacio}</small></span>`);
const selectN = (campo, max, n, nombre) => html`<label class="sas-n">${nombre} <select class="select select--sm" data-car-campo="${campo}">${Array.from({ length: max }, (_, i) => html`<option value="${i + 1}" ${i + 1 === n ? 'selected' : ''}>${i + 1}</option>`)}</select></label>`;
const rasgos = (m) => html`<span class="car-rasgos" title="Dureza, flexibilidad y peso de la madera">🪨 ${m.dureza} · 🎋 ${m.flex} · ⚖️ ×${String(m.peso).replace('.', ',')}${m.noble ? ' · ✨ noble' : ''}</span>`;
const herrTxt = (h) => `${h.nombreItem ?? h.nombre} (${signo(h.bono)}, dureza ${h.dureza})`;

// ── Taller: secar, aserrar, cepillar, acabar ──────────────────────────────

function vistaTaller(app, pj, est, mats, sel) {
  const { ctx } = app.state;
  if (sel === 'secadero') {
    const haces = mats.filter((m) => m.etapa === 'haz');
    const k = valor(app, 'carSecarKey', haces);
    const n = numero(app, 'carSecarN', C.secar.max);
    const lleno = est.secando.length >= C.secar.lotes;
    const razon = !haces.length ? 'No tienes madera del Leñador.' : lleno ? `El secadero está lleno (${C.secar.lotes} pilas).` : bloqueo(app, pj, C.secar.horas);
    const listos = est.secando.filter((x) => x.listo <= ctx.dia);
    return html`<section class="card sas-proceso"><h4 class="min-sub">🌬️ Secar <small class="muted">· ${C.secar.texto} (${diasSecado(pj)} día${diasSecado(pj) === 1 ? '' : 's'})</small></h4>
      <div class="sas-fila">${selectCampo('carSecarKey', haces, k, 'No tienes madera: tálala en el Leñador (la leña seca no sirve).')} ${selectN('carSecarN', C.secar.max, n, 'Haces')}</div>
      <button type="button" class="btn btn--gold" data-car-secar ${razon ? 'disabled' : ''} title="${razon}">Apilar · ${C.secar.horas} h</button>
      ${razon ? html`<p class="muted"><small>${razon}</small></p>` : ''}
      <h4 class="min-sub">En el secadero <small class="muted">(${est.secando.length}/${C.secar.lotes} pilas)</small></h4>
      ${est.secando.length ? html`<ul class="car-pilas">${est.secando.map((x) => {
        const listo = x.listo <= ctx.dia;
        const nombre = mats.find((m) => m.recurso === x.madera)?.madera?.nombre ?? DEF.nombreDe(`seca-${C.maderas[x.madera]?.cod}`).replace(/^Madera seca de /, '');
        return html`<li class="${listo ? 'is-listo' : ''}">${listo ? '✅' : '⏳'} ${x.n} × ${nombre} <small class="muted">(${C.calidades[x.calidad].nombre.toLowerCase()}) · ${listo ? 'seca' : `lista el día ${x.listo}`}</small></li>`;
      })}</ul>
        <button type="button" class="btn btn--sm" data-car-recoger ${listos.length ? '' : 'disabled'}>${listos.length ? `Recoger lo seco (${listos.length})` : 'Nada seco todavía'}</button>` : html`<p class="muted">Vacío.</p>`}
    </section>`;
  }
  if (sel === 'caballetes') {
    const secas = mats.filter((m) => m.etapa === 'seca');
    const k = valor(app, 'carAserrarKey', secas);
    const n = numero(app, 'carAserrarN', C.aserrar.max);
    const m = secas.find((x) => x.key === k)?.madera;
    const razon = !secas.length ? 'No tienes madera seca: sécala primero.' : bloqueo(app, pj, C.aserrar.horas * n);
    const h = pj.herramientas.sierra;
    return html`<section class="card sas-proceso"><h4 class="min-sub">🪚 Aserrar <small class="muted">· ${C.aserrar.texto}</small></h4>
      <div class="sas-fila">${selectCampo('carAserrarKey', secas, k, 'No tienes madera seca.')} ${selectN('carAserrarN', C.aserrar.max, n, 'Haces')}</div>
      ${m ? html`<p class="muted"><small>${rasgos(m)} · d20 ${signo(pj.Bfuerza + h.bono)} (Fuerza) contra CD ${cdAserrar(m)} · ${n * tablasPorHaz(pj)} tablas · con ${herrTxt(h)}${m.dureza > h.dureza ? html` <span class="coc-motivo">⚠️ madera más dura que tu sierra: desventaja</span>` : ''}</small></p>` : ''}
      <button type="button" class="btn btn--gold" data-car-aserrar ${razon ? 'disabled' : ''} title="${razon}">Aserrar · ${C.aserrar.horas * n} h</button>
      ${razon ? html`<p class="muted"><small>${razon}</small></p>` : ''}</section>`;
  }
  if (sel === 'banco') {
    const tablas = mats.filter((m) => m.etapa === 'tabla');
    const k = valor(app, 'carCepKey', tablas);
    const n = numero(app, 'carCepN', C.cepillar.max);
    const m = tablas.find((x) => x.key === k)?.madera;
    const razon = !tablas.length ? 'No tienes tablas aserradas.' : bloqueo(app, pj, C.cepillar.horas);
    const h = pj.herramientas.garlopa;
    const obras = mats.filter((x) => x.etapa === 'obra' && !x.obra.acabado);
    const acabs = mats.filter((x) => x.acabado);
    const ko = valor(app, 'carObraKey', obras);
    const ka = valor(app, 'carAcabKey', acabs);
    const razonA = !obras.length ? 'No tienes obras sin acabado en el Banco.' : !acabs.length ? 'No tienes con qué darle el acabado.' : bloqueo(app, pj, C.acabar.horas);
    return html`<section class="card sas-proceso"><h4 class="min-sub">🪒 Cepillar <small class="muted">· ${C.cepillar.texto}</small></h4>
      <div class="sas-fila">${selectCampo('carCepKey', tablas, k, 'No tienes tablas: asiérralas en los caballetes.')} ${selectN('carCepN', C.cepillar.max, n, 'Tablas')}</div>
      ${m ? html`<p class="muted"><small>${rasgos(m)} · d20 ${signo(pj.B + h.bono)} contra CD ${cdCepillar(m)} · con ${herrTxt(h)}${m.dureza > h.dureza ? html` <span class="coc-motivo">⚠️ madera más dura que tu garlopa: desventaja</span>` : ''}</small></p>` : ''}
      <button type="button" class="btn btn--gold" data-car-cepillar ${razon ? 'disabled' : ''} title="${razon}">Cepillar · ${C.cepillar.horas} h</button>
      ${razon ? html`<p class="muted"><small>${razon}</small></p>` : ''}
      <p class="muted"><small>Para ensamblar una obra, ve a <button type="button" class="btn btn--ghost btn--sm" data-seccion="obras">🔨 Obras</button>.</small></p>
    </section>
    <section class="card sas-proceso"><h4 class="min-sub">🍯 Acabado <small class="muted">· ${C.acabar.texto}</small></h4>
      <div class="sas-fila">${selectCampo('carObraKey', obras, ko, 'No tienes obras sin acabado.')} ${selectCampo('carAcabKey', acabs, ka, 'Sin barniz, laca, cera ni tinte.')}</div>
      <p class="car-acabados">${Object.values(C.acabados).map((a) => html`<span class="badge" title="${a.texto}">${a.icono} ${a.nombre} · ×${String(a.valor).replace('.', ',')}</span>`)}</p>
      <button type="button" class="btn btn--gold" data-car-acabar ${razonA ? 'disabled' : ''} title="${razonA}">Dar el acabado · ${C.acabar.horas} h</button>
      ${razonA ? html`<p class="muted"><small>${razonA}</small></p>` : ''}
    </section>`;
  }
  if (sel === 'torno') {
    return html`<section class="card"><p>${pj.estaciones.has('torno') ? '🌀 El torno está listo.' : html`🔒 No tienes torno. <button type="button" class="btn btn--sm" data-seccion="mercado">🛒 Ir al Mercado</button>`} Las piezas con 🌀 (patas, mangos, ruedas, cuencos, bastones…) pasan por él al ensamblarlas.</p></section>`;
  }
  return html`<section class="card"><p class="muted">Toca un puesto del taller para trabajar en él. Para ensamblar, ve a <button type="button" class="btn btn--ghost btn--sm" data-seccion="obras">🔨 Obras</button>.</p>
    <ol class="sas-camino"><li>🪓 Haz de madera (Leñador)</li><li>🌬️ Madera seca</li><li>🪚 Tablas</li><li>🪒 Tablas cepilladas</li><li>🔨 Obra</li><li>🍯 Acabado</li></ol>
    <p class="muted"><small>Cada madera tiene dureza (🪨), flexibilidad (🎋) y peso (⚖️). Las tablas duras sirven para lo que recibe golpes; las flexibles, para arcos y ballestas; las nobles, para los muebles finos. Los troncos especiales le pasan su propiedad a la obra.</small></p></section>`;
}

// ── Obras ─────────────────────────────────────────────────────────────────

function vistaObras(app, pj, mats) {
  const ocultos = C.patrones.filter((p) => !pj.patrones.some((x) => x.id === p.id));
  return html`<section class="card sas-patrones">
    <label class="sas-juego-toggle"><input type="checkbox" data-car-juego ${encajeActivo() ? 'checked' : ''}> Minijuego de encaje al ensamblar (suma de −1 a +3)</label>
    ${Object.entries(C.categoriasPatron).map(([cat, info]) => {
      const lista = pj.patrones.filter((p) => p.categoria === cat || (cat === 'arma' && p.categoria === 'escudo'));
      return lista.length ? html`<h4 class="min-sub">${info.icono} ${info.nombre}</h4><div class="sas-lista">${lista.map((p) => tarjetaPatron(app, pj, mats, p))}</div>` : '';
    })}
    ${ocultos.length ? html`<p class="muted"><small>🔒 Te faltan ${ocultos.length} patrones: se aprenden al subir de maestría.</small></p>` : ''}
  </section>`;
}

function tarjetaPatron(app, pj, mats, p) {
  const elegidos = app.ui[`carPz-${p.id}`] ?? {};
  const razon = motivoPatron(app.state.character, pj, p.id, elegidos) || bloqueo(app, pj, p.horas);
  const ing = elegirPiezas(app.state.character, p, elegidos);
  const m = ing.usados ? maderaPrincipal(ing.usados) : null;
  const arma = armaBase(p);
  const ef = m ? efectoMadera(p, m) : null;
  const marcas = [p.torno ? '🌀 torno' : '', p.talla ? `🔪 gubias${pj.herramientas.gubias.index < 0 ? ' (no tienes: desventaja)' : ''}` : '', p.cap ? `🧰 guarda ${p.cap}` : ''].filter(Boolean);
  return html`<article class="sas-patron">
    <header><span class="sas-patron__icono">${p.icono}</span><div><b>${p.nombre}</b><br>
      <small class="muted">${p.horas} h · CD ${p.cd} · ${formatCp(p.valor * 100)}+ (común)${arma ? ` · ${arma.damage}` : ''}${marcas.length ? ` · ${marcas.join(' · ')}` : ''}</small></div></header>
    ${p.nota ? html`<p class="muted"><small>${p.nota}</small></p>` : ''}
    <ul class="sas-piezas">${p.piezas.map((pz, i) => {
      const lista = mats.filter((x) => x.tipos.includes(pz.tipo));
      return html`<li><span>${C.tipos[pz.tipo].icono} ${pz.n} × ${C.tipos[pz.tipo].nombre.toLowerCase()}</span>
        ${lista.length ? html`<select class="select select--sm" data-car-pieza="${p.id}" data-slot="${i}"><option value="">Lo mejor que tengas</option>${lista.map((x) => html`<option value="${x.key}" ${elegidos[i] === x.key ? 'selected' : ''}>${x.nombre} · ${x.n}</option>`)}</select>` : html`<small class="coc-motivo">No tienes</small>`}</li>`;
    })}</ul>
    ${m ? html`<p class="muted"><small>Saldría de <b>${m.nombre}</b> ${rasgos(m)}${ef.textos.length ? ` · ${ef.textos.join(' ')}` : ''}</small></p>` : ''}
    <button type="button" class="btn btn--gold btn--sm" data-car-ensamblar="${p.id}" ${razon ? 'disabled' : ''} title="${razon}">🔨 Ensamblar · ${p.horas} h</button>
    ${razon ? html`<p class="muted"><small>${razon}</small></p>` : ''}
  </article>`;
}

// ── Encargos (2.52) ───────────────────────────────────────────────────────

function vistaEncargos(app, pj, est) {
  const { ctx, pjId, character } = app.state;
  const { vigentes, vencidos: idos } = vencidos(est, ctx.dia);
  const ofertas = ofertasDelDia({ seed: pjId, dia: ctx.dia, patrones: pj.patrones, estado: est });
  const lleno = est.encargos.length >= C.encargos.max;
  return html`<section class="card sas-encargos">
    <h4 class="min-sub">Tus encargos <small class="muted">(${est.encargos.length}/${C.encargos.max})</small></h4>
    ${est.encargos.length ? html`<ul class="sas-encargos__lista">
      ${vigentes.map((e) => {
        const tiene = obraPara(character, e);
        return html`<li><span><b>${e.cliente}</b>: ${textoEncargo(e)}<br><small class="muted">Paga ${formatCp(e.pagoCp)} · ${e.hasta === ctx.dia ? 'vence hoy' : `hasta el día ${e.hasta}`}</small></span>
          <button type="button" class="btn btn--gold btn--sm" data-car-entregar="${e.id}" ${tiene ? '' : 'disabled'} title="${tiene ? '' : 'No tienes esa obra en el Banco'}">${tiene ? 'Entregar' : 'Falta la obra'}</button></li>`;
      })}
      ${idos.map((e) => html`<li class="is-vencido"><span><b>${e.cliente}</b>: ${textoEncargo(e)}<br><small class="muted">El plazo venció: se fue sin pagar.</small></span>
        <button type="button" class="btn btn--ghost btn--sm" data-car-olvidar="${e.id}">Quitar</button></li>`)}
    </ul>` : html`<p class="muted">No tienes encargos.</p>`}
    <h4 class="min-sub">Clientes de hoy</h4>
    ${ofertas.length ? html`<ul class="sas-encargos__lista">${ofertas.map((o) => html`<li><span><b>${o.cliente}</b> quiere ${textoEncargo(o)}<br><small class="muted">Paga ${formatCp(o.pagoCp)} · plazo hasta el día ${o.hasta}</small></span>
      <span class="sas-acciones"><button type="button" class="btn btn--sm" data-car-aceptar="${o.id}" ${lleno ? 'disabled' : ''} title="${lleno ? 'Ya tienes demasiados encargos' : ''}">Aceptar</button>
      <button type="button" class="btn btn--ghost btn--sm" data-car-rechazar="${o.id}">Rechazar</button></span></li>`)}</ul>`
      : html`<p class="muted">Hoy no viene nadie más. Mañana, otros clientes.</p>`}
    <p class="muted"><small>Pagan bastante más que el Carpintero del gremio, y un 20 % más por cada calidad por encima de lo pedido. Si el plazo vence, el cliente se va sin pagar.</small></p>
  </section>`;
}

// ── Mercado ───────────────────────────────────────────────────────────────

function vistaMercado(app, pj, est) {
  const { ctx } = app.state;
  const inv = app.state.character.equipment.items;
  return html`<section class="card coc-mercado">
    <h4 class="min-sub">Puestos del taller</h4>
    <ul class="coc-utensilios">${Object.entries(C.estaciones).filter(([, e]) => !e.fija).map(([id, e]) => {
      const tiene = est.estaciones?.[id];
      const hoy = est.alquiler?.[id] === ctx.dia;
      return html`<li><span>${e.icono} <b>${e.nombre}</b> <small class="muted">${e.texto}</small></span>
        ${tiene ? html`<span class="badge badge--gold">Tuyo</span>` : html`
          <button type="button" class="btn btn--sm" data-car-comprar="${id}">Comprar · ${formatCp(e.precioCp)}</button>
          <button type="button" class="btn btn--ghost btn--sm" data-car-alquilar="${id}" ${hoy ? 'disabled' : ''}>${hoy ? 'Lo tienes hoy ✓' : `Alquilar hoy · ${formatCp(e.alquilerCp)}`}</button>`}</li>`;
    })}</ul>
    <p class="muted"><small>El secadero, los caballetes y el banco los tienes siempre.</small></p>
    <h4 class="min-sub">Herramientas</h4>
    <ul class="coc-utensilios">${herramientasTienda().map((h) => {
      const tiene = inv.some((it) => it.ref === h.id && (Number(it.quantity) || 0) > 0);
      return html`<li><span>${h.icono} <b>${h.nombre}</b> <small class="muted">${signo(h.bono)} · madera hasta dureza ${h.dureza}${tiene ? ' · ya tienes una' : ''}</small></span>
        <button type="button" class="btn btn--sm" data-car-herr="${h.id}">Comprar · ${formatCp(h.precioCp)}</button></li>`;
    })}</ul>
    <p class="muted"><small>${pj.competente ? '' : 'Con competencia en «Herramientas de carpintero» sumas tu BC. '}Las «Herramientas de carpintero» (en la Tienda) sirven de sierra, garlopa y gubias básicas.</small></p>
    <h4 class="min-sub">Herrajes, cuerdas y acabados</h4>
    <ul class="coc-utensilios">${insumosTienda().map((x) => html`<li><span>${x.icono} <b>${x.nombre}</b> <small class="muted">${x.texto ? `${x.texto} · ` : ''}tienes ${est.insumos?.[x.id] ?? 0}</small></span>
      <span class="sas-acciones"><button type="button" class="btn btn--sm" data-car-insumo="${x.id}" data-n="1">1 · ${formatCp(x.precioCp)}</button>
      <button type="button" class="btn btn--ghost btn--sm" data-car-insumo="${x.id}" data-n="5">5 · ${formatCp(x.precioCp * 5)}</button></span></li>`)}</ul>
    <p class="muted"><small>También sirven: hierro, cobre o estaño de la Minería (herrajes), lino de la Agricultura (cuerda), cuero de la Caza y del Ganadero, astas y colmillos de la Caza (hueso), resina del Recolector (barniz) y cera del Ganadero.</small></p>
  </section>`;
}

// ── Lateral ───────────────────────────────────────────────────────────────

function lateral(app, pj, est) {
  const d = pj.desglose;
  const banco = Object.entries(contenidoDe(app.state.character, OFICIO)).filter(([, n]) => n > 0).map(([k, n]) => ({ recurso: k.split('|')[0], calidad: k.split('|')[1], n }));
  const cuenta = (tipo) => banco.filter((x) => leer(x.recurso)?.tipo === tipo).reduce((t, x) => t + x.n, 0);
  const obras = banco.filter((x) => leer(x.recurso)?.tipo === 'obra');
  const rotos = herramientasRotasCarp(app.state.character);
  const conjuro = puedeReparar(app.state.character);
  return html`
    <section class="card min-miner-card">
      <h3>🪚 ${pj.nombre}</h3>
      <div class="min-bonus"><b>${signo(pj.B)}</b><span>Bonificador de carpintería<small>Destreza ${signo(d.destreza)}${d.competencia ? ` · competencia ${signo(d.competencia)}` : ''}${d.maestria ? ` · maestría ${signo(d.maestria)}` : ''}${d.mueble ? ` · banco de trabajo ${signo(d.mueble)}` : ''} · al aserrar, Fuerza: ${signo(pj.Bfuerza)}</small></span></div>
      <dl class="ofi-dl">
        <dt>Patrones</dt><dd>${pj.patrones.length} de ${C.patrones.length}</dd>
        <dt>Puestos</dt><dd>${[...pj.estaciones].map((k) => C.estaciones[k].icono).join(' ')}</dd>
        <dt>Banco</dt><dd>🌬️ ${cuenta('seca')} · 🪚 ${cuenta('tabla')} · 🪵 ${cuenta('cep')} · 🔨 ${cuenta('obra')}</dd>
        <dt>Secadero</dt><dd>${est.secando.length}/${C.secar.lotes} pilas</dd>
        <dt>Dinero</dt><dd>${formatCp(pj.dineroCp)}</dd>
      </dl>
      ${obras.length ? html`<ul class="sas-prendas">${obras.slice(0, 6).map((x) => html`<li>${leer(x.recurso).patron.icono} ${DEF.nombreMaterial(x.recurso, x.calidad)}${x.n > 1 ? ` × ${x.n}` : ''}</li>`)}</ul>` : ''}
      <button type="button" class="btn btn--ghost btn--sm" data-ir-bolsa>🪵 Abrir el Banco</button>
    </section>
    <section class="card min-tool-card">
      <h3>🛠️ Herramientas</h3>
      <ul class="car-herrs">${Object.values(pj.herramientas).map((h) => html`<li>
        <span>${C.herramientas[h.familia].icono} <b>${h.nombreItem ?? h.nombre}</b> <small class="muted">· ${signo(h.bono)} · dureza ${h.dureza}</small></span>
        ${h.id === 'improvisada' ? html`<small class="muted">${h.nota}</small>` : html`<span class="min-notches" aria-label="${h.muescas} de ${MUESCAS_MAX} muescas">${Array.from({ length: MUESCAS_MAX }, (_, i) => html`<i class="${i < h.muescas ? 'is-on' : ''}"></i>`)}</span>`}
      </li>`)}</ul>
      <p class="muted"><small>Cada 1 natural mella la herramienta que usabas; con ${MUESCAS_MAX} muescas se rompe. Si la madera es más dura que la herramienta, vas con desventaja.</small></p>
      ${rotos.map((r) => html`<p class="min-broken">💔 ${r.nombre} roto <button type="button" class="btn btn--ghost btn--sm" data-reparar="${r.index}" data-precio="${r.def.precio ?? 0}" ${r.def.precio ? '' : 'disabled'}>Reparar (${formatCp(Math.round((r.def.precio ?? 0) * 25))})</button>${conjuro ? html`<button type="button" class="btn btn--ghost btn--sm" data-reparar-conjuro="${r.index}">✨ Reparar (truco)</button>` : ''}</p>`)}
    </section>
    ${tarjetaMaestria(app, OFICIO, pj, C.especialidades)}
    ${tarjetaComprador(app, OFICIO, { compacta: true })}
    <p class="muted min-unit"><small>🪵 ${C.unidad.nota}</small></p>`;
}

// ── Acciones ──────────────────────────────────────────────────────────────

function conectar(el, app, meta, { pj, est }) {
  const { ctx, pjId, sheet } = app.state;
  const repintar = () => renderPantalla(el, app, meta);
  const semilla = () => `${pjId}:${ctx.dia}:${est.tiradas ?? 0}`;
  const ch = () => app.state.character;
  const campo = (k) => app.ui[k] || el.querySelector(`[data-car-campo="${k}"]`)?.value;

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

  /** Saca lo gastado y aplica la recompensa (con la muesca de la herramienta, si la hubo). */
  async function aplicar(r, { modo, titulo, tiradaTitulo = 'Tirada de carpintería' }) {
    const j = app.horasHoy();
    let c1 = ch();
    let estado = { ...(r.estado ?? est), tiradas: (est.tiradas ?? 0) + 1 };
    for (const g of r.gasta ?? []) {
      if (g.oficio === 'tienda') estado = { ...estado, insumos: { ...estado.insumos, [g.recurso]: Math.max(0, (estado.insumos?.[g.recurso] ?? 0) - g.n) } };
      else c1 = tirarDeBolsa(c1, { oficio: g.oficio, recurso: g.recurso, calidad: g.calidad, n: g.n }).character;
    }
    estado = anotar(estado, ctx.dia, r.log);
    const horas = r.horas ?? 0;
    const cans = horas ? cansancio({ pj, seed: `${pjId}:${ctx.dia}:car`, desde: j.horas, hasta: j.horas + horas, agotado: j.agotado }) : { agotado: j.agotado };
    const rec = aplicarRecompensa(c1, {
      oficio: OFICIO, def: DEF, rangoExtra: pj.rangoExtra, modo, titulo, lugar: 'Taller',
      lotes: r.lotes ?? [], xp: r.xp ?? 0, dano: 0, gastoCp: 0, ganaCp: r.pagoCp ?? 0, horas, horasInicio: j.horas, dia: ctx.dia, agotado: cans.agotado,
      estado, hpMax: sheet.hp.max, inspUsada: r.inspUsada, notas: r.log,
      ...(r.herramienta ? { herramienta: r.herramienta } : {}),
    });
    await app.commit(rec.character, rec.events);
    app.sincronizarFranja();
    if (cans.agotado && !j.agotado) toast('😩 Llevas demasiadas horas: quedas agotado (desventaja hasta mañana).', { type: 'warning' });
    if (r.herramienta) toast('🪚 Pifia: tu herramienta gana una muesca.', { type: 'warning' });
    if (!r.tirada) return toast(r.log, { type: 'success', duration: 7000 });
    const ir = await mostrarRecompensa({
      resumen: rec.resumen, def: DEF, oficio: meta, titulo, subtitulo: [r.log, r.aviso].filter(Boolean).join(' '), tono: r.arruinado ? 'malo' : 'bueno',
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

  async function hacerEnsamblar(id) {
    const p = patron(id);
    const elegidos = app.ui[`carPz-${id}`] ?? {};
    const motivo = motivoPatron(ch(), pj, id, elegidos) || bloqueo(app, pj, p.horas);
    if (motivo) return toast(motivo, { type: 'warning' });
    let bono = 0;
    let texto = '';
    if (encajeActivo()) {
      const j = await encajar({ titulo: p.nombre, cd: p.cd, destreza: pj.desglose.destreza, seed: `${semilla()}:${id}` });
      if (!j) return undefined;
      bono = j.bono;
      texto = j.texto;
    }
    const r = ensamblar({ character: ch(), pj, patronId: id, elegidos, bono, seed: semilla() });
    if (texto && !r.error) r.log = `${r.log} (${texto.toLowerCase()})`;
    return hacer(r, { modo: 'ensamblar', titulo: p.nombre, tiradaTitulo: 'Tirada de ensamblado' });
  }

  el.onclick = async (ev) => {
    const t = ev.target;
    const estacion = t.closest('.car-est')?.dataset.estacion ?? t.closest('[data-puesto]')?.dataset.puesto;
    if (estacion) {
      app.ui.carEst = app.ui.carEst === estacion ? '' : estacion;
      app.ui.carSeccion = 'taller';
      return repintar();
    }
    const secc = t.closest('[data-seccion]')?.dataset.seccion;
    if (secc) { app.ui.carSeccion = secc; return repintar(); }
    if (t.closest('[data-car-secar]')) {
      return bloquear(el, () => hacer(secar({ character: ch(), pj, estado: est, key: campo('carSecarKey'), n: Number(app.ui.carSecarN) || 1, dia: ctx.dia }), { modo: 'secar', titulo: 'Al secadero' }), 'Algo salió mal en el taller.');
    }
    if (t.closest('[data-car-recoger]')) {
      const r = recogerSecado(est, ctx.dia);
      return bloquear(el, () => hacer(r, { modo: 'recoger', titulo: 'Madera seca' }), 'Algo salió mal en el taller.');
    }
    if (t.closest('[data-car-aserrar]')) {
      return bloquear(el, () => hacer(aserrar({ character: ch(), pj, key: campo('carAserrarKey'), n: Number(app.ui.carAserrarN) || 1, seed: semilla() }), { modo: 'aserrar', titulo: 'Aserrar', tiradaTitulo: 'Tirada de aserrado (Fuerza)' }), 'Algo salió mal en el taller.');
    }
    if (t.closest('[data-car-cepillar]')) {
      return bloquear(el, () => hacer(cepillar({ character: ch(), pj, key: campo('carCepKey'), n: Number(app.ui.carCepN) || 1, seed: semilla() }), { modo: 'cepillar', titulo: 'Cepillar', tiradaTitulo: 'Tirada de cepillado' }), 'Algo salió mal en el taller.');
    }
    if (t.closest('[data-car-acabar]')) {
      return bloquear(el, () => hacer(acabar({ character: ch(), pj, obraKey: campo('carObraKey'), acabadoKey: campo('carAcabKey'), seed: semilla() }), { modo: 'acabar', titulo: 'Acabado', tiradaTitulo: 'Tirada de acabado' }), 'Algo salió mal en el taller.');
    }
    const ens = t.closest('[data-car-ensamblar]')?.dataset.carEnsamblar;
    if (ens) return bloquear(el, () => hacerEnsamblar(ens), 'Algo salió mal en el taller.');
    const acep = t.closest('[data-car-aceptar]')?.dataset.carAceptar;
    if (acep) {
      const o = ofertasDelDia({ seed: pjId, dia: ctx.dia, patrones: pj.patrones, estado: est }).find((x) => x.id === acep);
      return bloquear(el, () => guardar(aceptar(est, o, ctx.dia)), 'No se pudo aceptar.');
    }
    const rech = t.closest('[data-car-rechazar]')?.dataset.carRechazar;
    if (rech) return bloquear(el, () => guardar(rechazar(est, rech, ctx.dia)), 'No se pudo rechazar.');
    const olv = t.closest('[data-car-olvidar]')?.dataset.carOlvidar;
    if (olv) return bloquear(el, () => guardar({ estado: { ...est, encargos: est.encargos.filter((e) => e.id !== olv) }, texto: 'Quitas el encargo vencido.' }), 'No se pudo quitar.');
    const ent = t.closest('[data-car-entregar]')?.dataset.carEntregar;
    if (ent) {
      const r = entregar(ch(), est, ent, ctx.dia);
      if (r.error) return toast(r.error, { type: 'warning' });
      return bloquear(el, () => aplicar(r, { modo: 'encargo', titulo: 'Encargo entregado' }), 'No se pudo entregar.');
    }
    const comp = t.closest('[data-car-comprar]')?.dataset.carComprar;
    if (comp) return bloquear(el, () => guardar(comprarEstacion(est, comp, { dineroCp: pj.dineroCp })), 'No se pudo comprar.');
    const alq = t.closest('[data-car-alquilar]')?.dataset.carAlquilar;
    if (alq) return bloquear(el, () => guardar(alquilarEstacion(est, alq, { dia: ctx.dia, dineroCp: pj.dineroCp })), 'No se pudo alquilar.');
    const ins = t.closest('[data-car-insumo]');
    if (ins) return bloquear(el, () => guardar(comprarInsumo(est, ins.dataset.carInsumo, Number(ins.dataset.n) || 1, { dineroCp: pj.dineroCp })), 'No se pudo comprar.');
    const herr = t.closest('[data-car-herr]')?.dataset.carHerr;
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
  el.onkeydown = (ev) => {
    const e0 = ev.target.closest?.('.car-est')?.dataset.estacion;
    if (e0 && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); ev.target.closest('.car-est').dispatchEvent(new MouseEvent('click', { bubbles: true })); }
  };
  el.onchange = (ev) => {
    const t = ev.target;
    if (t.matches('[data-car-juego]')) { activarEncaje(t.checked); return; }
    const c = t.closest('[data-car-campo]')?.dataset.carCampo;
    if (c) { app.ui[c] = t.value; repintar(); return; }
    const pz = t.closest('[data-car-pieza]');
    if (pz) {
      const k = `carPz-${pz.dataset.carPieza}`;
      app.ui[k] = { ...(app.ui[k] ?? {}), [pz.dataset.slot]: t.value };
      repintar();
    }
  };
  el.oninput = null;
}
