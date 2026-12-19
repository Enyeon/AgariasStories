// Pantalla del Ganadero: el terreno con su corral y los animales (mapa con
// un puntito por animal), las tareas del día, el Tratante de ganado y el
// diario. Toda la lógica está en domain/oficios/ganadero; aquí sólo se pinta
// y se guarda.
import { textoBloqueo, avisoOficio } from '../actividad.js';
import { html, setHtml } from '../../../ui/dom.js';
import { toast, confirmDialog } from '../../../ui/feedback.js';
import { formatCp, pay } from '../../../domain/money.js';
import { HORAS_MAX } from '../../../domain/oficios/core/estado.js';
import { aplicarRecompensa, guardarEstado } from '../../../domain/oficios/core/recompensas.js';
import { cansancio } from '../../../domain/oficios/core/cansancio.js';
import { textoTirada } from '../../../domain/oficios/core/dados.js';
import { GANADERO as G, DEF, REGIONES, especie, region as regionDe, especiesDeAqui, cdDe } from '../../../domain/oficios/ganadero/datos.js';
import { ganaderoVacio } from '../../../domain/oficios/ganadero/estado.js';
import { perfilGanadero } from '../../../domain/oficios/ganadero/perfil.js';
import {
  corralDe, avanzar, accionesDe, trabajar, comprarAnimal, comprarForraje, venderAnimal, precioVenta, soltar, renombrar, calidadAnimal, calidadesEnVenta,
  lugaresUsados, porAlimentar, consumoDiario, estadoDe, piezasPendientes, hayGuardian, racionesDe, atendido,
  esCria, fertil, diasParto, diasCrecer, traerDeCaza, pasarACriatura, hayDeRaza, robarCria,
} from '../../../domain/oficios/ganadero/corral.js';
import { vivosDeCaza, sacarVivo, forrajeDisponible, alPajar } from '../../../domain/oficios/ganadero/fuentes.js';
import { PORTES, porteDe, atributosDe, textoAtributos, principalDe } from '../../../domain/oficios/ganadero/atributos.js';
import { addCompanion } from '../../../domain/companions.js';
import { guardianDeFicha } from '../../../domain/oficios/domesticador/campo.js';
import { pisoDe } from '../../../domain/lord100/atlas.js';
import { aplicarColores, signo } from '../comun.js';
import { mostrarRecompensa } from '../recompensa.js';
import { trasRecompensa } from '../despues.js';
import { tarjetaComprador } from '../bolsas.js';
import { inspiracionUI, tarjetaMaestria, especialidadUI, bloquear } from '../lateral.js';
import { terrenoSvg, animarTerreno, leyenda } from './terreno.js';

const OFICIO = 'ganadero';
const ESTADOS = { sano: 'Sano', descuidado: 'Descuidado', enfermo: 'Enfermo', grave: '¡Abandonado!' };
const USOS = { montura: '🐎 Montura', guardian: '🛡️ Guardián', companero: '🐾 Compañero' };
const GORDURA = ['Flaco', 'Normal', 'Lustroso', 'Gordo'];
const SEXO = { h: '♀', m: '♂' };
const SEXO_TXT = { h: 'hembra', m: 'macho' };

/** Dónde está la granja: el piso (Lord 100) o la región (Agarias). */
function lugarDe(ctx, est) {
  const piso = ctx.torre || ctx.enTorre ? ctx.piso ?? ctx.pisoMax ?? 1 : null;
  return piso ? { piso, region: null, nombre: `Piso ${piso} · ${pisoDe(piso)?.nombre ?? ''}` } : { piso: null, region: est.region, nombre: regionDe(est.region)?.nombre ?? 'Agarias' };
}

export function renderPantalla(el, app, meta) {
  const { character, sheet, ctx } = app.state;
  const pj = perfilGanadero(character, sheet, { establos: ctx.establos ?? 0, corralExtra: ctx.corralExtra ?? 0 });
  const est = character.oficios?.estado?.[OFICIO] ?? ganaderoVacio();

  // Los días que pasaron desde la última visita: los animales viven (y sufren) solos.
  if (!est.corral || (est.corral.dia ?? ctx.dia) < ctx.dia) {
    const { corral, novedades } = avanzar(corralDe(est.corral, ctx.dia), ctx.dia, { pastor: pj.esp.has('pastor'), lugares: pj.lugares, guardianExtra: guardianDeFicha(character) });
    if (novedades.length) toast(`🐄 Pasaron ${ctx.dia - (est.corral?.dia ?? ctx.dia)} día(s) en tu granja: ${novedades.length} ${novedades.length === 1 ? 'novedad' : 'novedades'}. Míralas en el diario.`, { type: 'info', duration: 7000 });
    app.commit(guardarEstado(character, OFICIO, { ...est, corral }), [], { publicar: false });
    return;
  }
  const c = est.corral;
  const lugar = lugarDe(ctx, est);
  const oferta = especiesDeAqui(lugar);
  const solo = !ctx.puede;

  setHtml(el, html`
    <div class="min-layout">
      <div class="min-main">
        <div class="min-nav">
          <button type="button" class="btn btn--ghost btn--sm" data-a="volver-lobby">← Todos los oficios</button>
          <h2 class="min-title">${meta.icono} ${meta.nombre}</h2>
          <button type="button" class="btn btn--ghost btn--sm" data-guia="ganadero">📖 Guía</button>
        </div>
        ${solo ? html`<p class="ofi-warn">${ctx.razon} Puedes mirar tu granja, pero no trabajar en ella.</p>` : ''}
        ${pj.hp.actual <= 0 ? html`<p class="ofi-warn">Sin puntos de golpe no puedes trabajar: descansa primero.</p>` : ''}
        ${app.actividadEnCurso() ? avisoOficio(app, textoBloqueo(app)) : ''}
        ${lugar.piso ? html`<p class="gan-lugar">🗼 Tu granja en el <b>${lugar.nombre}</b> <small class="muted">· el Tratante vende lo que se cría en los biomas de este piso</small></p>`
          : html`<div class="gan-regiones" role="radiogroup" aria-label="Región de tu granja">${REGIONES.map((r) => html`<button type="button" role="radio" class="chip-toggle ${r.id === est.region ? 'is-on' : ''}" aria-checked="${r.id === est.region}" data-region="${r.id}">${r.icono} ${r.nombre}</button>`)}</div>`}
        <div data-terreno>${vistaTerreno(app, pj, c)}</div>
        <div data-panel>${panelAnimal(app, pj, c)}</div>
        ${vistaTratante(app, pj, c, oferta, lugar)}
        ${vistaFuentes(app, pj, c)}
        ${vistaRobo(app, pj, c, oferta)}
        ${c.log.length ? html`<section class="card"><h4 class="min-sub">Diario de la granja</h4>
          <ol class="min-log">${c.log.slice(0, 12).map((l) => html`<li class="${l.bueno ? 'is-good' : l.malo ? 'is-bad' : ''}"><span class="min-log__h">D${l.dia}</span> ${l.texto}</li>`)}</ol></section>` : ''}
      </div>
      <aside class="min-side">${lateral(app, pj, c)}</aside>
    </div>`);
  pintado(el);
  el._ganParar?.();
  el._ganParar = animarTerreno(el.querySelector('.gan-mapa'), c);
  conectar(el, app, meta, { pj, est, c, oferta, lugar });
}

function pintado(root) {
  aplicarColores(root);
  for (const f of root.querySelectorAll('.ofi-bar__fill[data-i]')) f.style.width = `${f.dataset.i}%`;
}

const lugaresDeTxt = (a) => {
  const l = esCria(a) ? Math.max(1, Math.floor(especie(a.especie).lugares / 2)) : especie(a.especie).lugares;
  return `${l} ${l === 1 ? 'lugar' : 'lugares'}`;
};

/** Cuidar a los animales quita el remordimiento (ya pasó la desventaja). */
function sinRemordimiento(estado, quitar) {
  if (!quitar || !estado.remordimiento) return estado;
  const resto = { ...estado };
  delete resto.remordimiento;
  return resto;
}

const elegido = (app, c) => c.animales.findIndex((a) => a.id === app.ui.ganSel);

/** Lo que bloquea trabajar (o '' si se puede). */
function bloqueo(app, pj) {
  if (!app.state.ctx.puede) return app.state.ctx.razon;
  if (pj.hp.actual <= 0) return 'Sin puntos de golpe no puedes trabajar.';
  if (app.actividadEnCurso()) return textoBloqueo(app);
  return '';
}

// ── El terreno y las tareas del día ────────────────────────────────────────

function vistaTerreno(app, pj, c) {
  const { ctx } = app.state;
  const j = app.horasHoy();
  const acc = accionesDe(c, pj, { dia: ctx.dia, horasLibres: HORAS_MAX - j.horas, sel: elegido(app, c) });
  const bl = bloqueo(app, pj);
  const pa = porAlimentar(c, ctx.dia);
  const consumo = consumoDiario(c);
  const usados = lugaresUsados(c);
  const sueltos = c.animales.filter((a) => a.suelto).length;
  const porCuidar = c.animales.filter((a) => a.cuidado !== ctx.dia);
  const cd = porCuidar.length ? Math.max(...porCuidar.map((a) => cdDe(especie(a.especie)))) : null;
  const pend = piezasPendientes(c);
  const boton = (id, icono, nombre, desc) => html`<button type="button" class="min-action" data-tarea="${id}" ${acc[id].ok && !bl ? '' : 'disabled'} title="${bl || acc[id].razon}">
    <span class="min-action__icon" aria-hidden="true">${icono}</span><span class="min-action__name">${nombre} <small>1 h</small></span><span class="min-action__desc">${desc}</span></button>`;
  return html`<section class="card gan-terreno">
    <header class="gan-terreno__head">
      <div><h3>🐑 Tu terreno <small class="muted">· corral ${usados}/${pj.lugares} lugares${sueltos ? ` · ${sueltos} ${sueltos === 1 ? 'suelto' : 'sueltos'}` : ''}</small></h3>
        <p class="muted"><small>🌾 Forraje: <b>${c.forraje}</b> ${c.forraje === 1 ? 'ración' : 'raciones'}${consumo ? ` · comen ${consumo} al día (${Math.floor(c.forraje / consumo)} ${Math.floor(c.forraje / consumo) === 1 ? 'día' : 'días'})` : ''}${sueltos && !hayGuardian(c) && !guardianDeFicha(app.state.character) && !pj.esp.has('pastor') ? ' · ⚠️ sin guardián (un perro o un lobo domado en tu Campo de domador): un suelto con hambre o sin atender puede escaparse' : ''}</small></p></div>
      ${c.animales.length ? html`<div class="gan-terreno__btns">
        <button type="button" class="btn btn--ghost btn--sm" data-soltar-todos="1" ${c.animales.every((a) => a.suelto) || bl ? 'disabled' : ''}>🌿 Soltar a todos</button>
        <button type="button" class="btn btn--ghost btn--sm" data-soltar-todos="0" ${c.animales.every((a) => !a.suelto) || bl ? 'disabled' : ''}>🏚️ Encerrar a todos</button>
      </div>` : ''}
    </header>
    <div class="gan-mapa-wrap">${terrenoSvg(c, app.ui.ganSel)}
      ${c.animales.length ? '' : html`<p class="gan-mapa__vacio">Tu terreno está vacío: compra tus primeros animales al Tratante, abajo.</p>`}</div>
    ${leyenda(c)}
    ${c.animales.length ? html`<div class="min-actions gan-tareas">
      ${boton('alimentar', '🌾', 'Alimentar', pa.lista.length ? `${pa.lista.length} sin comer hoy · ${pa.raciones} raciones` : 'Todos comieron hoy')}
      ${boton('cuidar', '🤲', 'Cuidar', porCuidar.length ? `${porCuidar.length} sin cuidar hoy · ${pj.desglose.fuente} ${signo(pj.B)} contra CD ${cd}${pj.esp.has('mano-firme') ? ' con ventaja' : ''}` : 'Ya los cuidaste hoy')}
      ${boton('recoger', '🧺', 'Recoger', pend ? `${pend} ${pend === 1 ? 'pieza lista' : 'piezas listas'} para la despensa` : 'Nada listo todavía')}
    </div>` : ''}
    ${c.animales.length ? html`<ul class="gan-lista" role="list">${c.animales.map((a) => fichaAnimal(app, a))}</ul>` : ''}
  </section>`;
}

function fichaAnimal(app, a) {
  const { dia } = app.state.ctx;
  const e = especie(a.especie);
  const est = estadoDe(a);
  const pend = Object.values(a.pendiente).reduce((s, n) => s + n, 0);
  const comio = !racionesDe(a) || a.comido === dia;
  return html`<li><button type="button" class="gan-animal gan-animal--${est} ${a.id === app.ui.ganSel ? 'is-sel' : ''}" data-sel="${a.id}" aria-pressed="${a.id === app.ui.ganSel}">
    <span class="gan-animal__icono" aria-hidden="true"><i data-c="${e.color}"></i>${e.icono}</span>
    <span class="gan-animal__txt"><b>${a.raza ? html`<span title="De raza">🏅</span> ` : ''}${porteDe(a) !== 'comun' ? html`<span title="${PORTES[porteDe(a)].nombre}">${PORTES[porteDe(a)].icono}</span> ` : ''}${a.nombre}${calidadAnimal(a) ? html` <small class="gan-cal-estrellas" title="${G.calidades[calidadAnimal(a)].nombre}">${'★'.repeat(G.calidades[calidadAnimal(a)].estrellas)}</small>` : ''} <span class="gan-sexo" title="${SEXO_TXT[a.sexo]}">${SEXO[a.sexo]}</span></b><small>${e.nombre}${esCria(a) ? ' · cría' : ''} · ${a.suelto ? '🌿 suelto' : '🏚️ corral'} · ${GORDURA[a.gordura]}</small></span>
    <span class="gan-animal__flags">${est !== 'sano' ? html`<span class="badge ${est === 'descuidado' ? '' : 'badge--danger'}">${ESTADOS[est]}</span>` : ''}${comio ? '' : html`<span title="No comió hoy">🍽️</span>`}${a.cuidado === dia ? '' : html`<span title="Sin cuidar hoy">🤲</span>`}${pend ? html`<span title="Listo para recoger">🧺${pend}</span>` : ''}${a.prenada != null ? html`<span title="Espera crías: faltan ${diasParto(a, dia)} días">🤰${diasParto(a, dia)}</span>` : ''}${esCria(a) ? html`<span title="Cría: crece en ${diasCrecer(a, dia)} días">🐣${diasCrecer(a, dia)}</span>` : ''}${a.asustada ? html`<span class="badge badge--danger" title="Asustada: aliméntala y cuídala ${a.asustada} noche(s) más o morirá">😨${a.asustada}</span>` : ''}</span>
  </button></li>`;
}

/** Panel del animal elegido: datos, soltar, vender, sacrificar. */
function panelAnimal(app, pj, c) {
  const i = elegido(app, c);
  if (i < 0) return '';
  const a = c.animales[i];
  const e = especie(a.especie);
  const { dia } = app.state.ctx;
  const j = app.horasHoy();
  const acc = accionesDe(c, pj, { dia, horasLibres: HORAS_MAX - j.horas, sel: i });
  const bl = bloqueo(app, pj);
  const est = estadoDe(a);
  const pend = Object.entries(a.pendiente);
  const prods = e.productos.map((p) => `${G.recursos[p.recurso].nombre.toLowerCase()} (${p.n}${p.cada === 1 ? ' al día' : ` cada ${p.cada} días`}${a.prod[p.recurso] ? `; lleva ${a.prod[p.recurso]}` : ''})`);
  return html`<section class="card gan-panel">
    <header class="gan-panel__head">
      <h3>${e.icono} <input class="input gan-panel__nombre" data-nombre maxlength="40" value="${a.nombre}" aria-label="Nombre del animal"> <small class="muted">${e.nombre}</small></h3>
      <button type="button" class="icon-btn" data-sel="" aria-label="Cerrar">✕</button>
    </header>
    <p class="gan-panel__badges"><span class="badge ${est === 'sano' ? 'badge--accent' : 'badge--danger'}">${ESTADOS[est]}</span>
      <span class="badge">${a.suelto ? '🌿 Suelto por el terreno' : '🏚️ En el corral'}</span>
      ${e.uso ? html`<span class="badge">${USOS[e.uso]}</span>` : ''}
      <span class="badge">${SEXO[a.sexo]} ${SEXO_TXT[a.sexo]}</span>
      ${esCria(a) ? html`<span class="badge badge--accent">🐣 Cría · adulto en ${diasCrecer(a, dia)} días</span>` : ''}
      ${a.prenada != null ? html`<span class="badge badge--accent">🤰 Crías en ${diasParto(a, dia)} días${a.espera ? ' · ¡necesita lugar!' : ''}</span>` : ''}
      ${a.origen === 'caza' ? html`<span class="badge">🪤 De la Caza</span>` : ''}
      ${a.origen === 'robo' ? html`<span class="badge">🌲 Robada</span>` : ''}
      ${a.raza ? html`<span class="badge badge--gold" title="${G.raza.nota}">🏅 De raza</span>` : ''}
      ${porteDe(a) !== 'comun' ? html`<span class="badge badge--gold" title="${G.porte.texto}">${PORTES[porteDe(a)].icono} ${PORTES[porteDe(a)].nombre}</span>` : ''}
      ${calidadAnimal(a) ? html`<span class="badge" title="${G.calidadAnimal.texto}">${'★'.repeat(G.calidades[calidadAnimal(a)].estrellas)} ${G.calidades[calidadAnimal(a)].nombre}</span>` : ''}
      ${a.asustada ? html`<span class="badge badge--danger">😨 Asustada: ${a.asustada} ${a.asustada === 1 ? 'noche' : 'noches'} más de comida y cuidado o muere</span>` : ''}
      <span class="badge">${lugaresDeTxt(a)}</span></p>
    <dl class="ofi-dl">
      ${atributosDe(a) ? html`<dt>Atributos</dt><dd>${textoAtributos(atributosDe(a))}${porteDe(a) !== 'comun' ? html`<br><small class="muted">${PORTES[porteDe(a)].nombre}: su ${['Fuerza', 'Destreza', 'Constitución', 'Inteligencia', 'Sabiduría', 'Carisma'][principalDe(e.bloque.atributos)]} es mucho más alta que la de su especie, y tiene más PG.</small>` : ''}</dd>` : ''}
      <dt>Gordura</dt><dd><span class="gan-gordura" aria-label="${GORDURA[a.gordura]}">${Array.from({ length: G.gordura.max }, (_, k) => html`<i class="${k < a.gordura ? 'is-on' : ''}"></i>`)}</span> ${GORDURA[a.gordura]}</dd>
      <dt>Hoy</dt><dd>${!racionesDe(a) ? 'No come forraje' : a.comido === dia ? 'Comió' : html`<b>Sin comer</b> (${racionesDe(a)} raciones${a.suelto && e.pasta ? ', pasta' : ''})`} · ${a.cuidado === dia ? 'cuidado' : atendido(a, dia) ? 'atendido' : html`<b>sin atender</b>`}</dd>
      <dt>Descuido</dt><dd>${a.descuido ? `${a.descuido} ${a.descuido === 1 ? 'noche' : 'noches'}` : 'Ninguno'}</dd>
      <dt>Cuidarlo</dt><dd>CD ${cdDe(e)} · lo próximo que dé sale ${DEF.calidad(a.enfermo ? 'pobre' : a.trato).nombre.toLowerCase()}</dd>
      <dt>Produce</dt><dd>${esCria(a) ? 'Nada todavía: es una cría.' : prods.length ? prods.join(', ') : 'Nada: se cría para engordar, montar o acompañar.'}</dd>
      <dt>Crías</dt><dd>${!e.cria ? 'No cría en el corral.' : esCria(a) ? 'Cuando sea adulto.' : a.prenada != null ? `Nacen en ${diasParto(a, dia)} días (${e.cria.camada[0]}–${e.cria.camada[1]}).` : fertil(a) ? `Listo para criar si hay ${a.sexo === 'h' ? 'un macho' : 'una hembra'} lustroso de su especie.` : `Para criar necesita estar sano, atendido y lustroso (gordura ${G.crias.gordura}+).`}</dd>
      ${pend.length ? html`<dt>Para recoger</dt><dd>${pend.map(([r, n]) => `${n} × ${G.recursos[r].nombre.toLowerCase()}`).join(', ')}</dd>` : ''}
      ${e.texto ? html`<dt>Nota</dt><dd>${e.texto}</dd>` : ''}
    </dl>
    <div class="gan-panel__acciones">
      <button type="button" class="btn btn--ghost" data-soltar="${a.suelto ? 0 : 1}" ${bl ? 'disabled' : ''}>${a.suelto ? '🏚️ Encerrar en el corral' : '🌿 Soltar por el terreno'}</button>
      <button type="button" class="btn btn--ghost" data-vender ${bl ? 'disabled' : ''} title="El Tratante paga más si está gordo; la mitad si está enfermo.">💰 Vender (${formatCp(precioVenta(a))})</button>
      ${e.bloque ? html`<button type="button" class="btn btn--ghost" data-criatura ${bl || esCria(a) ? 'disabled' : ''} title="${esCria(a) ? 'Todavía es una cría.' : `Pasa a «Criaturas» de tu ficha como ${e.uso === 'montura' ? 'montura' : e.uso ? 'compañero' : 'mascota'}.`}">🐾 A tus Criaturas</button>` : ''}
      ${e.sacrificio.length ? html`<button type="button" class="btn btn--danger" data-tarea="sacrificar" ${acc.sacrificar.ok && !bl ? '' : 'disabled'} title="${bl || acc.sacrificar.razon}">🔪 Sacrificar (1 h)</button>` : ''}
    </div>
  </section>`;
}

// ── El Tratante de ganado ──────────────────────────────────────────────────

function vistaTratante(app, pj, c, oferta, lugar) {
  const libres = pj.lugares - lugaresUsados(c);
  const bl = bloqueo(app, pj);
  return html`<section class="card gan-tratante">
    <h3>🤝 Tratante de ganado <small class="muted">· ${lugar.nombre}</small></h3>
    ${oferta.length ? html`<ul class="gan-oferta" role="list">${oferta.map((e) => {
      // 2.35: los cerdos se compran por calidad (De concurso, sólo algunos días).
      const cals = calidadesEnVenta(e.id, app.state.ctx.dia);
      const cal = cals.includes(app.ui[`ganCal-${e.id}`]) ? app.ui[`ganCal-${e.id}`] : cals.length ? 'comun' : null;
      const precio = Math.round(e.precio * 100 * (cal ? G.calidades[cal].mult : 1));
      const razon = bl || (e.lugares > libres ? `No cabe: ocupa ${e.lugares} ${e.lugares === 1 ? 'lugar' : 'lugares'} y te ${libres === 1 ? 'queda 1' : `quedan ${libres}`}.` : pj.dineroCp < precio ? 'No te alcanza el dinero.' : '');
      return html`<li class="gan-oferta__item">
        <span class="gan-animal__icono" aria-hidden="true"><i data-c="${e.color}"></i>${e.icono}</span>
        <span class="gan-oferta__txt"><b>${e.nombre}</b><small>${e.lugares} ${e.lugares === 1 ? 'lugar' : 'lugares'} · ${e.comida ? `${e.comida} ${e.comida === 1 ? 'ración' : 'raciones'}/día` : 'no come forraje'} · CD ${cdDe(e)}${e.uso ? ` · ${USOS[e.uso]}` : ''}${e.productos.length ? ` · ${e.productos.map((p) => G.recursos[p.recurso].nombre.toLowerCase()).join(', ')}` : ''}</small></span>
        <span class="gan-oferta__comprar">${cal ? html`<select class="input input--sm gan-cal" data-cal-oferta="${e.id}" aria-label="Calidad de ${e.nombre}" title="${G.calidadAnimal.texto}">${cals.map((k) => html`<option value="${k}" ${k === cal ? 'selected' : ''}>${'★'.repeat(G.calidades[k].estrellas)} ${G.calidades[k].nombre}</option>`)}</select>` : ''}<b>${formatCp(precio)}</b>${['h', 'm'].map((sx) => html`<button type="button" class="btn btn--ghost btn--sm gan-sexo-btn gan-sexo-btn--${sx}" data-comprar="${e.id}" data-sexo="${sx}" ${cal ? html`data-cal="${cal}"` : ''} ${razon ? 'disabled' : ''} title="${razon || `Comprar ${SEXO_TXT[sx]}`}" aria-label="Comprar ${e.nombre} ${SEXO_TXT[sx]}">${SEXO[sx]}</button>`)}</span>
        ${hayDeRaza(e.id, app.state.ctx.dia) ? ofertaRaza(app, pj, e, razon) : ''}
      </li>`;
    })}</ul>`
      : html`<p class="muted">En este piso no hay criaturas que se puedan criar: el Tratante no vende animales aquí. Los que ya tienes siguen contigo.</p>`}
    <div class="gan-forraje">
      <span>🌾 Forraje <small class="muted">(${formatCp(G.forraje.precioCp)} la ración · tienes ${c.forraje})</small></span>
      ${G.forraje.packs.map((n) => html`<button type="button" class="btn btn--ghost btn--sm" data-forraje="${n}" ${bl || pj.dineroCp < n * G.forraje.precioCp || c.forraje >= G.forraje.max ? 'disabled' : ''}>+${n} (${formatCp(n * G.forraje.precioCp)})</button>`)}
    </div>
  </section>`;
}

/** Presas vivas de la Caza y forraje del huerto o de la Tienda. */
function vistaFuentes(app, pj, c) {
  const vivos = vivosDeCaza(app.state.character);
  const forraje = forrajeDisponible(app.state.character);
  const bl = bloqueo(app, pj);
  const libres = pj.lugares - lugaresUsados(c);
  return html`<section class="card gan-fuentes">
    <h3>🎒 De tus otros oficios</h3>
    <h4 class="min-sub">🪤 Presas vivas de tu Caza</h4>
    ${vivos.length ? html`<ul class="gan-oferta" role="list">${vivos.map((v) => {
      const e = especie(v.especie.id);
      const razon = bl || (e.lugares > libres ? 'No cabe en tu corral.' : '');
      return html`<li class="gan-oferta__item">
        <span class="gan-animal__icono" aria-hidden="true"><i data-c="${e.color}"></i>${e.icono}</span>
        <span class="gan-oferta__txt"><b>${v.nombre} ×${v.n}</b><small>Se cría como ${e.nombre.toLowerCase()} · ${e.lugares} ${e.lugares === 1 ? 'lugar' : 'lugares'} · llega flaco y sin atender</small></span>
        <span class="gan-oferta__comprar">${['h', 'm'].map((sx) => html`<button type="button" class="btn btn--ghost btn--sm gan-sexo-btn gan-sexo-btn--${sx}" data-vivo="${v.recurso}|${v.calidad}" data-sexo="${sx}" ${razon ? 'disabled' : ''} title="${razon || `Al corral (${SEXO_TXT[sx]})`}" aria-label="Llevar ${v.nombre} al corral como ${SEXO_TXT[sx]}">${SEXO[sx]} Al corral</button>`)}</span>
      </li>`;
    })}</ul>` : html`<p class="muted"><small>Si cazas un animal vivo que se pueda criar (cabras, jabalíes, cocodrilos…), aparece aquí para llevarlo al corral. Los lobos, osos y demás criaturas salvajes van al Domesticador.</small></p>`}
    <h4 class="min-sub">🌾 Forraje para el pajar</h4>
    ${forraje.length ? html`<ul class="gan-oferta" role="list">${forraje.map((f) => html`<li class="gan-oferta__item">
        <span class="gan-animal__icono" aria-hidden="true">${f.fuente === 'huerto' ? '🧺' : '🎒'}</span>
        <span class="gan-oferta__txt"><b>${f.nombre} ×${f.n}</b><small>${f.fuente === 'huerto' ? `De tu bolsa de cosecha (${DEF_AGR_CAL(f.calidad)})` : 'De tu inventario'} · ${f.raciones} ${f.raciones === 1 ? 'ración' : 'raciones'} cada ${f.fuente === 'huerto' ? 'medida' : 'uno'}</small></span>
        <button type="button" class="btn btn--ghost btn--sm" data-pajar="${f.id}" ${bl || c.forraje >= G.forraje.max ? 'disabled' : ''}>Al pajar (+${Math.min(f.n * f.raciones, G.forraje.max - c.forraje)})</button>
      </li>`)}</ul>` : html`<p class="muted"><small>Las hortalizas y cereales de tu huerto, o el «Forraje (1 día)» de la Tienda, también sirven: aparecen aquí.</small></p>`}
  </section>`;
}
const DEF_AGR_CAL = (cal) => ({ pobre: 'mustia', comun: 'buena', fina: 'selecta', excepcional: 'premiada' }[cal] ?? cal);

/** Hoy el Tratante tiene un ejemplar de raza de esta especie. */
function ofertaRaza(app, pj, e, razonBase) {
  const precio = Math.round(e.precio * 100 * G.raza.precioCompra);
  const razon = razonBase && !/dinero/.test(razonBase) ? razonBase : pj.dineroCp < precio ? 'No te alcanza el dinero.' : '';
  return html`<span class="gan-oferta__raza" title="${G.raza.nota}"><span>🏅 Hoy, uno <b>de raza</b></span>
    <span class="gan-oferta__comprar"><b>${formatCp(precio)}</b>${['h', 'm'].map((sx) => html`<button type="button" class="btn btn--ghost btn--sm gan-sexo-btn gan-sexo-btn--${sx}" data-comprar="${e.id}" data-sexo="${sx}" data-raza="1" ${razon ? 'disabled' : ''} title="${razon || `Comprar ${SEXO_TXT[sx]} de raza`}" aria-label="Comprar ${e.nombre} ${SEXO_TXT[sx]} de raza">${SEXO[sx]}</button>`)}</span></span>`;
}

/** Robar crías a las criaturas salvajes de aquí (2 h, con su coste moral). */
function vistaRobo(app, pj, c, oferta) {
  const objetivos = oferta.filter((e) => e.cria);
  if (!objetivos.length) return '';
  const j = app.horasHoy();
  const bl = bloqueo(app, pj) || (HORAS_MAX - j.horas < G.robo.horas ? 'No te quedan horas hoy.' : '');
  const libres = pj.lugares - lugaresUsados(c);
  return html`<section class="card gan-robo">
    <h3>🌲 Crías salvajes</h3>
    <p class="muted"><small>${G.robo.nota} La cría llega asustada: necesita ${G.robo.asustada} noches seguidas de comida y cuidado, o muere.</small></p>
    ${pj.remordimiento ? html`<p class="ofi-warn">😔 Cargas con remordimiento: la próxima vez que cuides a tus animales lo harás con desventaja.</p>` : ''}
    <ul class="gan-oferta" role="list">${objetivos.map((e) => {
      const mitad = Math.max(1, Math.floor(e.lugares / 2));
      const razon = bl || (mitad > libres ? 'No tienes lugar para una cría.' : '');
      return html`<li class="gan-oferta__item">
        <span class="gan-animal__icono" aria-hidden="true"><i data-c="${e.color}"></i>${e.icono}</span>
        <span class="gan-oferta__txt"><b>${e.nombre}</b><small>${pj.robo.fuente} ${signo(pj.robo.valor)} contra CD ${cdDe(e) + G.robo.cdExtra} · si fallas, la madre ataca (${e.nivel}${G.robo.dano})</small></span>
        <button type="button" class="btn btn--ghost btn--sm" data-robar="${e.id}" ${razon ? 'disabled' : ''} title="${razon}">Robar una cría (${G.robo.horas} h)</button>
      </li>`;
    })}</ul>
  </section>`;
}

// ── Lateral ───────────────────────────────────────────────────────────────

function lateral(app, pj, c) {
  const d = pj.desglose;
  return html`
    <section class="card min-miner-card">
      <h3>🐄 ${pj.nombre}</h3>
      <div class="min-bonus"><b>${signo(pj.B)}</b><span>Bonificador para cuidar<small>${d.fuente} ${signo(d.base)}${d.maestria ? ` · maestría ${signo(d.maestria)}` : ''}</small></span></div>
      <dl class="ofi-dl">
        <dt>Corral</dt><dd>${lugaresUsados(c)} de ${pj.lugares} lugares${pj.establos ? html`<br><small class="muted">🐎 ${pj.establos} ${pj.establos === 1 ? 'establo' : 'establos'} en tus Terrenos (+${pj.establos * G.establo.lugares + (app.state.ctx.corralExtra ?? 0)})</small>` : ''}</dd>
        <dt>Animales</dt><dd>${c.animales.length}</dd>
        <dt>Dinero</dt><dd>${formatCp(pj.dineroCp)}</dd>
      </dl>
    </section>
    ${tarjetaMaestria(app, OFICIO, pj, G.especialidades)}
    ${tarjetaComprador(app, OFICIO, { compacta: true })}
    <p class="muted min-unit"><small>🥛 ${G.unidad.nota}</small></p>`;
}

// ── Acciones ──────────────────────────────────────────────────────────────

function conectar(el, app, meta, { pj, est, c, oferta }) {
  const { character, ctx, pjId, sheet } = app.state;
  const intento = () => est.tiradas ?? 0;
  const conTirada = (estado) => ({ ...estado, tiradas: intento() + 1 });

  /** Guarda el corral (y el dinero si hay gasto) sin horas. */
  async function guardarCorral(corral, { gastoCp = 0, mensaje = '', tipo = 'success' } = {}) {
    let c2 = guardarEstado(app.state.character, OFICIO, { ...est, corral });
    if (gastoCp) {
      const paid = pay(c2.equipment.coins, gastoCp);
      if (!paid.ok) return toast('No te alcanza el dinero.', { type: 'warning' });
      c2 = { ...c2, equipment: { ...c2.equipment, coins: paid.coins } };
    }
    await app.commit(c2, []);
    if (mensaje) toast(mensaje, { type: tipo });
    return undefined;
  }

  async function tarea(id) {
    const j = app.horasHoy();
    const sel = elegido(app, c);
    const animal = c.animales[sel];
    if (id === 'sacrificar') {
      const ok = await confirmDialog({ title: `🔪 Sacrificar a ${animal.nombre}`, message: `Obtienes sus partes (${especie(animal.especie).sacrificio.map(([r]) => G.recursos[r].nombre.toLowerCase()).join(', ')}) y lo que tuviera para recoger. No se puede deshacer.`, confirmLabel: 'Sacrificar', danger: true });
      if (!ok) return undefined;
    }
    const r = trabajar(c, id, pj, { dia: ctx.dia, horasLibres: HORAS_MAX - j.horas, agotado: j.agotado, seed: `${pjId}:${ctx.dia}:${intento()}`, sel });
    if (r.error) return toast(r.error, { type: 'warning' });
    const horasDespues = j.horas + r.horas;
    const cans = cansancio({ pj, seed: `${pjId}:${ctx.dia}:gan`, desde: j.horas, hasta: horasDespues, agotado: j.agotado });
    if (id === 'alimentar') {
      const c2 = guardarEstado(character, OFICIO, { ...est, corral: r.corral }, { dia: ctx.dia, horas: horasDespues });
      if (cans.agotado && !j.agotado) { c2.oficios.jornada.agotado = true; toast('😩 Llevas demasiadas horas: quedas agotado (desventaja hasta mañana).', { type: 'warning' }); }
      await app.commit(c2, []);
      app.sincronizarFranja();
      return toast(r.log, { type: r.log.includes('⚠️') ? 'warning' : 'success' });
    }
    if (id === 'sacrificar') app.ui.ganSel = null;
    const titulo = { cuidar: 'Cuidar el ganado', recoger: 'Recoger del corral', sacrificar: `Sacrificio: ${animal?.nombre ?? ''}` }[id];
    const rec = aplicarRecompensa(character, {
      oficio: OFICIO, def: DEF, rangoExtra: pj.rangoExtra, modo: id, titulo, lugar: 'Tu granja',
      lotes: r.lotes, xp: r.xp, dano: r.dano, gastoCp: 0, horas: r.horas, horasInicio: j.horas, dia: ctx.dia, agotado: cans.agotado,
      estado: conTirada(sinRemordimiento({ ...est, corral: r.corral }, id === 'cuidar')), hpMax: sheet.hp.max, inspUsada: r.inspUsada, notas: r.log,
    });
    await app.commit(rec.character, rec.events);
    app.sincronizarFranja();
    if (id === 'cuidar') {
      return toast(`${r.log} ${textoTirada(r.tirada)} · +${rec.resumen.xp?.ganada ?? r.xp} XP`, { type: r.dano ? 'warning' : r.tirada.exito ? 'success' : 'info', duration: 7000 });
    }
    const ir = await mostrarRecompensa({
      resumen: rec.resumen, def: DEF, oficio: meta, titulo, subtitulo: r.log, tono: 'bueno',
    });
    return trasRecompensa(app, OFICIO, ir, rec.resumen);
  }

  async function robar(especieId) {
    const e = especie(especieId);
    const ok = await confirmDialog({ title: `🌲 Robar una cría de ${e.nombre.toLowerCase()}`, message: `${G.robo.nota} Te lleva ${G.robo.horas} horas.`, confirmLabel: 'Intentarlo', danger: true });
    if (!ok) return undefined;
    const j = app.horasHoy();
    const r = robarCria(c, especieId, pj, { dia: ctx.dia, horasLibres: HORAS_MAX - j.horas, agotado: j.agotado, seed: `${pjId}:${ctx.dia}:${intento()}`, objetivos: oferta.filter((x) => x.cria) });
    if (r.error) return toast(r.error, { type: 'warning' });
    const horasDespues = j.horas + r.horas;
    const cans = cansancio({ pj, seed: `${pjId}:${ctx.dia}:gan`, desde: j.horas, hasta: horasDespues, agotado: j.agotado });
    const rec = aplicarRecompensa(character, {
      oficio: OFICIO, def: DEF, rangoExtra: pj.rangoExtra, modo: 'robo', titulo: `Robar una cría (${e.nombre.toLowerCase()})`, lugar: 'En la naturaleza',
      lotes: [], xp: r.xp, dano: r.dano, gastoCp: 0, horas: r.horas, horasInicio: j.horas, dia: ctx.dia, agotado: cans.agotado,
      estado: conTirada({ ...est, corral: r.corral }), hpMax: sheet.hp.max, inspUsada: r.inspUsada, notas: r.log,
    });
    // El coste moral: la Inspiración si la tiene; si no, remordimiento.
    const c2 = rec.character;
    let moral;
    if (c2.combat?.inspiration) { c2.combat.inspiration = false; moral = 'Pierdes tu Inspiración: no te sientes orgulloso de esto.'; }
    else { c2.oficios.estado[OFICIO] = { ...c2.oficios.estado[OFICIO], remordimiento: true }; moral = 'Cargas con remordimiento: la próxima vez que cuides a tus animales, tendrás desventaja.'; }
    if (r.cria) app.ui.ganSel = r.corral.animales.at(-1).id;
    await app.commit(c2, rec.events);
    app.sincronizarFranja();
    return toast(`${r.log} ${textoTirada(r.tirada)}. 😔 ${moral}`, { type: r.cria && !r.dano ? 'success' : 'warning', duration: 9000 });
  }

  async function vender() {
    const i = elegido(app, c);
    const a = c.animales[i];
    if (!a) return undefined;
    const ok = await confirmDialog({ title: `💰 Vender a ${a.nombre}`, message: `El Tratante te da ${formatCp(precioVenta(a))}${Object.keys(a.pendiente).length ? ' (y lo que tenía para recoger va a tu despensa)' : ''}.`, confirmLabel: 'Vender' });
    if (!ok) return undefined;
    const r = venderAnimal(c, i, { dia: ctx.dia });
    if (r.error) return toast(r.error, { type: 'warning' });
    app.ui.ganSel = null;
    const j = app.horasHoy();
    const rec = aplicarRecompensa(character, {
      oficio: OFICIO, def: DEF, rangoExtra: pj.rangoExtra, modo: 'venta', titulo: `Venta: ${a.nombre}`, lugar: 'Tratante de ganado',
      lotes: r.lotes, xp: 0, dano: 0, gastoCp: 0, ganaCp: r.ganaCp, horas: 0, horasInicio: j.horas, dia: ctx.dia, agotado: j.agotado,
      estado: { ...est, corral: r.corral }, hpMax: sheet.hp.max, notas: r.log,
    });
    await app.commit(rec.character, rec.events);
    return toast(`💰 Vendiste a ${a.nombre} por ${formatCp(r.ganaCp)}.`, { type: 'success' });
  }

  async function aCriaturas() {
    const i = elegido(app, c);
    const a = c.animales[i];
    if (!a) return undefined;
    const ok = await confirmDialog({ title: `🐾 ${a.nombre} se va contigo`, message: 'Sale del corral y pasa a «Criaturas» de tu ficha, con su bloque de estadísticas. No vuelve al corral.', confirmLabel: 'Llevármelo' });
    if (!ok) return undefined;
    const r = pasarACriatura(c, i, { dia: ctx.dia });
    if (r.error) return toast(r.error, { type: 'warning' });
    const res = addCompanion(guardarEstado(app.state.character, OFICIO, { ...est, corral: r.corral }), r.companion);
    if (res.errors.length) return toast(res.errors.join(' '), { type: 'warning' });
    app.ui.ganSel = null;
    await app.commit(res.character, []);
    return toast(r.log, { type: 'success' });
  }

  const zona = (sel, contenido) => {
    const z = el.querySelector(sel);
    if (!z) return;
    setHtml(z, contenido);
    pintado(z);
  };
  /** Elegir un animal sólo repinta el terreno y el panel (no la ficha). */
  function elegir(id) {
    app.ui.ganSel = id || null;
    zona('[data-terreno]', vistaTerreno(app, pj, c));
    zona('[data-panel]', panelAnimal(app, pj, c));
    el._ganParar?.();
    el._ganParar = animarTerreno(el.querySelector('.gan-mapa'), c);
    if (id) el.querySelector('[data-panel]')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }

  el.onclick = async (ev) => {
    const t = ev.target;
    const punto = t.closest('.gan-punto')?.dataset.id;
    if (punto) return elegir(punto === app.ui.ganSel ? null : punto);
    const sel = t.closest('[data-sel]');
    if (sel) return elegir(sel.dataset.sel === app.ui.ganSel ? null : sel.dataset.sel);
    const reg = t.closest('[data-region]')?.dataset.region;
    if (reg && reg !== est.region) {
      return bloquear(el, () => app.commit(guardarEstado(app.state.character, OFICIO, { ...est, region: reg }), []), 'No se pudo cambiar la región.');
    }
    const tar = t.closest('[data-tarea]')?.dataset.tarea;
    if (tar) return bloquear(el, () => tarea(tar), 'Algo salió mal en la granja.');
    const comprar = t.closest('[data-comprar]')?.dataset.comprar;
    if (comprar) {
      return bloquear(el, async () => {
        const b = t.closest('[data-comprar]');
        const r = comprarAnimal(c, comprar, pj, { dia: ctx.dia, oferta, sexo: b.dataset.sexo, raza: b.dataset.raza === '1', cal: b.dataset.cal || 'comun' });
        if (r.error) return toast(r.error, { type: 'warning' });
        app.ui.ganSel = r.corral.animales.at(-1).id;
        return guardarCorral(r.corral, { gastoCp: r.gastoCp, mensaje: `${r.log} Llega comido y atendido por hoy.` });
      }, 'No se pudo comprar.');
    }
    const forraje = t.closest('[data-forraje]')?.dataset.forraje;
    if (forraje) {
      return bloquear(el, async () => {
        const r = comprarForraje(c, Number(forraje), pj);
        if (r.error) return toast(r.error, { type: 'warning' });
        return guardarCorral(r.corral, { gastoCp: r.gastoCp, mensaje: `🌾 Compras ${r.n} raciones de forraje.` });
      }, 'No se pudo comprar.');
    }
    const todos = t.closest('[data-soltar-todos]')?.dataset.soltarTodos;
    if (todos !== undefined) return bloquear(el, () => guardarCorral(soltar(c, 'todos', todos === '1')), 'No se pudo.');
    const uno = t.closest('[data-soltar]')?.dataset.soltar;
    if (uno !== undefined) return bloquear(el, () => guardarCorral(soltar(c, elegido(app, c), uno === '1')), 'No se pudo.');
    if (t.closest('[data-vender]')) return bloquear(el, vender, 'No se pudo vender.');
    if (t.closest('[data-criatura]')) return bloquear(el, aCriaturas, 'No se pudo.');
    const robo = t.closest('[data-robar]')?.dataset.robar;
    if (robo) return bloquear(el, () => robar(robo), 'Algo salió mal.');
    const vivo = t.closest('[data-vivo]');
    if (vivo) {
      return bloquear(el, async () => {
        const [recurso, calidad] = vivo.dataset.vivo.split('|');
        const v = vivosDeCaza(app.state.character).find((x) => x.recurso === recurso && x.calidad === calidad);
        if (!v) return toast('Esa presa ya no está en tu morral.', { type: 'warning' });
        const r = traerDeCaza(c, v.especie.id, pj, { dia: ctx.dia, sexo: vivo.dataset.sexo, calidad });
        if (r.error) return toast(r.error, { type: 'warning' });
        const c1 = sacarVivo(app.state.character, v);
        if (!c1) return toast('Esa presa ya no está en tu morral.', { type: 'warning' });
        app.ui.ganSel = r.corral.animales.at(-1).id;
        await app.commit(guardarEstado(c1, OFICIO, { ...est, corral: r.corral }), []);
        return toast(r.log, { type: 'success', duration: 7000 });
      }, 'No se pudo llevar al corral.');
    }
    const pajar = t.closest('[data-pajar]')?.dataset.pajar;
    if (pajar) {
      return bloquear(el, async () => {
        const r = alPajar(app.state.character, c, pajar);
        if (r.error) return toast(r.error, { type: 'warning' });
        await app.commit(guardarEstado(r.character, OFICIO, { ...est, corral: r.corral }), []);
        return toast(`🌾 ${r.unidades} × ${r.nombre.toLowerCase()} al pajar: +${r.raciones} raciones.`, { type: 'success' });
      }, 'No se pudo llevar al pajar.');
    }
    const esp = t.closest('[data-especialidad]')?.dataset.especialidad;
    if (esp) return especialidadUI(app, OFICIO, meta, G.especialidades, esp, pj.rangoExtra);
    if (t.closest('[data-inspiracion]')) return inspiracionUI(app);
    if (t.closest('[data-a]')?.dataset.a === 'volver-lobby') return app.irA({ oficio: null });
    return undefined;
  };
  el.onchange = (ev) => {
    const calOferta = ev.target.closest?.('[data-cal-oferta]');
    if (calOferta) {
      app.ui[`ganCal-${calOferta.dataset.calOferta}`] = calOferta.value;
      return renderPantalla(el, app, meta);
    }
    if (!ev.target.matches('[data-nombre]')) return;
    const i = elegido(app, c);
    const nuevo = renombrar(c, i, ev.target.value);
    if (nuevo !== c) bloquear(el, () => guardarCorral(nuevo), 'No se pudo renombrar.');
  };
  el.oninput = null;
}
