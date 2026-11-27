// Pantalla de Minería: el pozo de estratos, Minar Yo (la Veta) y Minar Rápido
// (la Jornada). Toda la lógica está en domain/oficios/mineria; aquí sólo se
// pinta y se guardan los pasos.
//
// La veta en curso se guarda en la ficha tras cada acción (recargar la página
// no cambia nada: las tiradas tienen semilla). La práctica vive sólo en memoria.
import { html, setHtml } from '../../../ui/dom.js';
import { openDialog, toast } from '../../../ui/feedback.js';
import { formatCp } from '../../../domain/money.js';
import { HORAS_DIA, HORAS_MAX } from '../../../domain/oficios/core/estado.js';
import { RANGOS, especialidadPendiente } from '../../../domain/oficios/core/maestria.js';
import { aplicarRecompensa, guardarEstado, elegirEspecialidad, repararHerramienta } from '../../../domain/oficios/core/recompensas.js';
import { MINERIA as M, ESTRATOS, DEF, estrato, mineral, perfil as perfilDef, rasgo as rasgoDef } from '../../../domain/oficios/mineria/datos.js';
import { mineriaVacia } from '../../../domain/oficios/mineria/estado.js';
import { perfilMinero, picosRotos, MUESCAS_MAX } from '../../../domain/oficios/mineria/perfil.js';
import {
  prospectar, elegirFrente, retomar, actuar, acciones, resultado, aplicarAPisos, anotarFrente,
  pisoDe, intentosHoy, frentesDelPiso, nucleoVisible, cdDe, sobreDureza, reservasAprox,
} from '../../../domain/oficios/mineria/veta.js';
import { minarRapido, estimacion } from '../../../domain/oficios/mineria/jornada.js';
import { aplicarColores, gema, lote, signo, tirada as tiradaHtml, horasTxt } from '../comun.js';
import { mostrarRecompensa } from '../recompensa.js';
import { tarjetaComprador } from '../bolsas.js';
import { galeria, bocamina } from './escenas.js';

const reducido = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const esperar = (ms) => new Promise((res) => { setTimeout(res, reducido() ? 0 : ms); });

const MOTIVOS = {
  retirada: { texto: 'Sales de la galería a tiempo, con todo lo extraído.', tono: 'bueno' },
  agotada: { texto: '¡Veta agotada! No queda ni una esquirla.', tono: 'bueno' },
  derrumbe: { texto: '¡Derrumbe! Escapas con lo que llevabas encima; la veta queda sellada.', tono: 'malo' },
  inconsciente: { texto: 'Caes inconsciente y te sacan de la galería con lo que llevabas.', tono: 'malo' },
};
const BANDAS_TXT = {
  incidente: 'Un 1 natural: algo sale mal.',
  grave: 'Mala jornada: la roca no colabora.',
  fallo: 'Jornada floja, pero algo sacas.',
  exito: 'Buena jornada de trabajo.',
  fina: 'Jornada excelente: material de calidad.',
  hallazgo: '¡Un 20 natural! Hallazgo en la galería.',
};
const ACCIONES = {
  controlado: { icono: '⛏️', nombre: 'Golpe controlado', horas: 1 },
  fuerte: { icono: '💥', nombre: 'Golpe fuerte', horas: 1 },
  leer: { icono: '👁️', nombre: 'Leer la roca', horas: 1 },
  apuntalar: { icono: '🪵', nombre: 'Apuntalar', horas: 1 },
  instinto: { icono: '✨', nombre: 'Seguir el instinto', horas: 0 },
  retirarse: { icono: '🚪', nombre: 'Retirarse', horas: 0 },
};

/** Primer piso de un estrato al que se puede bajar. */
const accesible = (est, pisoMax) => !pisoMax || est.pisos[0] <= pisoMax;

export function renderPantalla(el, app, meta) {
  const { character, sheet, ctx } = app.state;
  const pj = perfilMinero(character, sheet);
  const est = character.oficios?.estado?.mineria ?? mineriaVacia();
  const real = est.escena && !est.escena.practica ? est.escena : null;
  const practica = !real && (!ctx.puede || app.ui.practica === true);
  // `verFin`: el último golpe se ve un instante antes del resumen (no se guarda).
  const escena = app.ui.verFin ?? real ?? (practica ? app.ui.escenaPractica ?? null : null);
  const modo = app.ui.modo ?? 'veta';
  const anim = app.ui.anim ?? null;
  app.ui.anim = null;

  setHtml(el, html`
    <div class="min-layout">
      <div class="min-main">
        <div class="min-nav">
          <button type="button" class="btn btn--ghost btn--sm" data-m="volver">← Todos los oficios</button>
          <h2 class="min-title">${meta.icono} ${meta.nombre}</h2>
          <button type="button" class="chip-toggle ${practica ? 'is-on' : ''}" data-m="practica" ${real || !ctx.puede ? 'disabled' : ''} title="La práctica no da botín ni maestría, pero tampoco cuesta horas, PG ni dinero.">🎯 Práctica</button>
        </div>
        ${escena ? vistaEscena(escena, pj, app, anim) : vistaSuperficie(app, pj, est, practica, modo)}
      </div>
      <aside class="min-side">${lateral(app, pj, escena)}</aside>
    </div>`);
  aplicarColores(el);
  for (const f of el.querySelectorAll('.ofi-bar__fill[data-i]')) f.style.width = `${f.dataset.i}%`;
  conectar(el, app, meta, { pj, est, practica, escena });
}

// ── Superficie: pozo, pisos y modos ───────────────────────────────────────

function vistaSuperficie(app, pj, est, practica, modo) {
  const { ctx } = app.state;
  const sel = estrato(app.ui.estrato) ?? ESTRATOS.find((e) => accesible(e, ctx.pisoMax)) ?? ESTRATOS[0];
  const j = app.horasHoy();
  const sinHoras = !practica && j.horas >= HORAS_MAX;
  const sinPg = !practica && pj.hp.actual <= 0;
  const bloqueo = sinPg ? 'Sin puntos de golpe no puedes bajar a la mina: descansa primero (o practica).'
    : sinHoras ? 'Hoy ya no te quedan fuerzas: vuelve mañana (cuando avance el día del mercado).' : '';
  return html`
    <div class="min-mouth">${bocamina()}</div>
    <div class="min-surface">
      <ol class="min-shaft" aria-label="Estratos de la mina">
        ${ESTRATOS.map((e) => {
          const abierto = accesible(e, ctx.pisoMax);
          const duro = e.n > pj.herramienta.dureza;
          return html`<li><button type="button" class="min-stratum ${e.id === sel.id ? 'is-sel' : ''}" data-estrato="${e.id}" data-c="${e.color}" ${abierto ? '' : 'disabled'} aria-pressed="${e.id === sel.id}">
            <span class="min-stratum__n">${e.id}</span>
            <span class="min-stratum__body">
              <b>${e.nombre}</b>
              <small>Pisos ${e.pisos[0]}–${e.pisos[1]} · CD ${e.cd}${duro ? ' · ⚠️ roca dura para tu pico' : ''}</small>
              <span class="min-stratum__ores">${e.lista.map((id) => html`<i data-c="${mineral(id)?.color}" title="${mineral(id)?.nombre}"></i>`)}</span>
            </span>
            ${abierto ? '' : html`<span class="min-stratum__lock" title="Más allá del piso ${ctx.pisoMax} de Lord 100">🔒</span>`}
          </button></li>`;
        })}
      </ol>
      <div class="min-work">
        <div class="ofi-seg" role="tablist" aria-label="Modo">
          <button type="button" role="tab" data-modo="veta" aria-selected="${modo === 'veta'}">⛏️ Minar Yo <small>la veta</small></button>
          <button type="button" role="tab" data-modo="rapido" aria-selected="${modo === 'rapido'}">⏱️ Minar Rápido <small>la jornada</small></button>
        </div>
        ${bloqueo ? html`<p class="ofi-warn">${bloqueo}</p>` : ''}
        ${modo === 'veta' ? panelVeta(app, pj, est, sel, practica, Boolean(bloqueo)) : panelRapido(app, pj, sel, practica, Boolean(bloqueo))}
      </div>
    </div>`;
}

function panelVeta(app, pj, est, sel, practica, bloqueado) {
  const { ctx, pjId } = app.state;
  const max = ctx.pisoMax ? Math.min(sel.pisos[1], ctx.pisoMax) : sel.pisos[1];
  const piso = Math.max(sel.pisos[0], Math.min(max, Number(app.ui.piso) || sel.pisos[0]));
  const info = pisoDe(est, piso, pjId);
  const intentos = practica ? 0 : intentosHoy(info, ctx.dia);
  const libres = practica ? 3 : Math.max(0, info.total - info.descubiertas);
  const conocidos = practica ? [] : frentesDelPiso(est, piso);
  const j = app.horasHoy();
  const pisos = [];
  for (let p = sel.pisos[0]; p <= sel.pisos[1]; p += 1) pisos.push(p);
  return html`
    <div class="min-floors" role="group" aria-label="Pisos del estrato ${sel.id}">
      ${pisos.map((p) => {
        const known = !practica && est.pisos?.[p];
        const n = known ? known.frentes.length : 0;
        return html`<button type="button" class="min-floor ${p === piso ? 'is-sel' : ''}" data-piso="${p}" ${p > max ? 'disabled' : ''} aria-pressed="${p === piso}">
          ${p}${n ? html`<i class="min-floor__dot" title="${n} frente(s) conocido(s)">${n}</i>` : known && known.descubiertas >= known.total ? html`<i class="min-floor__done" title="Sin vetas por descubrir">✓</i>` : ''}
        </button>`;
      })}
    </div>
    <div class="card min-floor-card">
      <header><h3>Piso ${piso} <small class="muted">· ${sel.nombre}</small></h3>
        <p class="muted">${practica ? 'Galería de práctica: 3 vetas, sin consecuencias.' : est.pisos?.[piso] ? `Vetas por descubrir: ${libres} de ${info.total}.` : 'Sin explorar.'}</p></header>
      <div class="min-prospect">
        <div>
          <p><b>🔦 Prospectar</b> <span class="muted">(1 hora)</span></p>
          <p class="muted"><small>${pj.prospeccion.fuente} ${signo(pj.prospeccion.valor)} contra CD ${sel.cd + 2 * intentos}${intentos ? ` (+${2 * intentos} por volver a buscar hoy)` : ''}${pj.ventajaProspeccion ? ' · con ventaja' : ''}${j.agotado && !practica ? ' · con desventaja (agotado)' : ''}. Cuanto mejor la tirada, más frentes y más información.</small></p>
        </div>
        <button type="button" class="btn btn--gold" data-m="prospectar" data-piso-p="${piso}" ${bloqueado || !libres || (!practica && j.horas + 1 > HORAS_MAX) ? 'disabled' : ''}>${libres ? 'Prospectar' : 'Sin vetas nuevas'}</button>
      </div>
      ${conocidos.length ? html`<h4 class="min-sub">Frentes conocidos</h4>
        <div class="min-fronts">${conocidos.map((f) => tarjetaFrente(f, {
          boton: f.sellada
            ? html`<button type="button" class="btn btn--ghost btn--sm" data-m="retomar" data-frente="${f.id}" data-desescombrar="1" ${bloqueado || j.horas + HORAS_DIA + 1 > HORAS_MAX ? 'disabled' : ''} title="Una jornada entera (8 h) apartando escombros.">🪨 Desescombrar (8 h)</button>`
            : html`<button type="button" class="btn btn--gold btn--sm" data-m="retomar" data-frente="${f.id}" ${bloqueado ? 'disabled' : ''}>⛏️ Retomar</button>`,
        }))}</div>` : ''}
    </div>`;
}

function panelRapido(app, pj, sel, practica, bloqueado) {
  const j = app.horasHoy();
  const maxH = practica ? HORAS_DIA : Math.max(0, HORAS_MAX - j.horas);
  const h = Math.max(1, Math.min(maxH || 1, Number(app.ui.horas) || Math.min(HORAS_DIA, Math.max(1, HORAS_DIA - j.horas)) || 1));
  const est = estimacion(pj, sel.id, h);
  const forzadas = practica ? 0 : Math.max(0, j.horas + h - HORAS_DIA) - Math.max(0, j.horas - HORAS_DIA);
  return html`
    <div class="card min-rapid">
      <h3>Jornada en ${sel.nombre} <small class="muted">· estrato ${sel.id}</small></h3>
      <p class="muted">Una tirada para toda la jornada: d20 ${signo(pj.B)} contra CD ${sel.cd}. Fallar nunca deja con las manos vacías, pero aquí no hay núcleos ni calidad Excepcional: eso sólo sale en la veta.</p>
      <label class="field"><span class="field__label">Horas de trabajo: <b data-horas-txt>${horasTxt(h)}</b></span>
        <input type="range" min="1" max="${Math.max(1, maxH)}" value="${h}" data-horas class="min-range" ${maxH < 1 ? 'disabled' : ''}></label>
      <div class="min-estimate">
        <span>≈ <b>${est.cargas}</b> ${est.cargas === 1 ? 'carga' : 'cargas'}</span>
        <span>≈ <b>${est.valorPo}</b> PO</span>
        <span>Eficiencia <b>${Math.round(est.ef * 100)} %</b></span>
        ${!practica ? html`<span>+${M.xp.jornadaPorHoraYEstrato * h * sel.n} XP</span>` : ''}
      </div>
      ${sobreDureza({ frente: { estrato: sel.id }, rota: false }, pj) ? html`<p class="ofi-warn">Tu ${pj.herramienta.nombre.toLowerCase()} no puede con esta roca: rinde la mitad.</p>` : ''}
      ${forzadas > 0 ? html`<p class="ofi-warn">Fuerzas ${horasTxt(forzadas)} más allá de las 8: salvación de Constitución (${signo(pj.salvacion.constitucion)}) por cada una o quedas agotado.</p>` : ''}
      <div class="min-rapid__run" data-run>
        <button type="button" class="btn btn--gold btn--lg" data-m="rapido" data-estrato-r="${sel.id}" ${bloqueado || maxH < 1 ? 'disabled' : ''}>⏱️ Trabajar ${horasTxt(h)}</button>
      </div>
    </div>`;
}

/** Tarjeta de un frente con lo que se sabe de él. */
function tarjetaFrente(f, { boton = '' } = {}) {
  const sabe = (k) => f.revela.includes(k) || f.revela.includes('exacto');
  const p = perfilDef(f.perfil);
  const m = mineral(f.mineral);
  const rg = rasgoDef(f.rasgo);
  return html`<article class="min-front ${f.sellada ? 'is-sealed' : ''} ${f.madre ? 'is-mother' : ''}" data-c="${f.oculto ? '#777' : p.color}">
    <div class="min-front__gem">${sabe('mineral') ? gema(m?.color, m?.brillo, { size: 40, forma: m?.categoria }) : html`<span class="min-front__q">?</span>`}</div>
    <div class="min-front__body">
      <h4>${sabe('mineral') ? m?.nombre : 'Mineral desconocido'} ${f.madre ? html`<span class="badge badge--gold">Veta madre</span>` : ''} ${f.sellada ? html`<span class="badge badge--danger">Sellada</span>` : ''}</h4>
      <p class="min-front__tags">
        <span class="min-tag" title="${p.nota}">${f.oculto ? '❓ Perfil incierto' : `${p.icono} ${p.nombre}`}</span>
        ${sabe('reservas') ? html`<span class="min-tag">Reservas: ${f.revela.includes('exacto') ? f.reservas : reservasAprox(f.reservas)}</span>` : ''}
        ${sabe('rasgo') ? html`<span class="min-tag ${rg.peligro ? 'is-bad' : ''}" title="${rg.texto}">${rg.nombre}</span>` : ''}
        ${f.trabajada ? html`<span class="min-tag">Trabajada · Estabilidad ${f.estabilidad}</span>` : ''}
      </p>
      ${sabe('rasgo') && f.rasgo !== 'limpia' ? html`<p class="muted"><small>${rg.texto}</small></p>` : ''}
    </div>
    ${boton ? html`<div class="min-front__act">${boton}</div>` : ''}
  </article>`;
}

// ── La veta en curso ──────────────────────────────────────────────────────

function vistaEscena(e, pj, app, anim) {
  if (e.fase === 'eleccion') {
    return html`<section class="card min-choice">
      <h3>🔦 Prospección del piso ${e.piso} <small class="muted">· ${estrato(e.estrato).nombre}${e.practica ? ' · práctica' : ''}</small></h3>
      ${tiradaHtml(e.prospeccion?.tirada, { titulo: 'Prospección' })}
      <p>${e.log[e.log.length - 1]?.texto ?? ''}</p>
      <div class="min-fronts">${e.frentes.map((f, i) => tarjetaFrente(f, { boton: html`<button type="button" class="btn btn--gold btn--sm" data-m="elegir" data-i="${i}">⛏️ Excavar</button>` }))}</div>
      <p class="muted"><small>Los frentes que no excaves quedan anotados en el piso para otro día.</small></p>
      <button type="button" class="btn btn--ghost" data-m="abandonar">↩ Volver a la superficie</button>
    </section>`;
  }
  if (e.fase === 'fin' && !app.ui.verFin) {
    return html`<section class="card min-choice"><h3>La veta terminó</h3><p>${e.log[e.log.length - 1]?.texto ?? ''}</p>
      <button type="button" class="btn btn--gold" data-m="recoger">Recoger lo extraído</button></section>`;
  }
  const f = e.frente;
  const acc = e.fase === 'fin' ? {} : acciones(e, pj);
  const visible = nucleoVisible(e, pj);
  const objetivo = visible && f.nucleo > 0 && f.reservas > 0 ? (app.ui.objetivo ?? 'veta') : (f.reservas > 0 ? 'veta' : 'nucleo');
  const horas = e.horasBase + e.horas;
  const max = f.estabilidadInicial + 1;
  const ultimaTirada = [...e.log].reverse().find((l) => l.tirada && l.ronda === e.ronda);
  const m = mineral(f.mineral);
  const H = e.rota ? M.herramientas[0] : pj.herramienta;
  const desc = {
    controlado: `d20 ${signo(pj.B)} contra CD ${cdDe(e)} · 1d4${H.bono ? ` ${signo(H.bono)}` : ''} cargas`,
    fuerte: `×1,5 cargas${pj.golpeFuerteExtra ? ` ${signo(pj.golpeFuerteExtra)}` : ''} · si fallas, Estabilidad −1`,
    leer: `${pj.prospeccion.fuente} ${signo(pj.prospeccion.valor)} contra CD ${cdDe(e)} · ventaja en 2 golpes`,
    apuntalar: pj.esp.has('entibador') ? `Sin tirada · Estabilidad +2 · ${e.practica ? 'gratis' : formatCp(M.entibo.precioPc)}` : `${pj.apuntalar.fuente} ${signo(pj.apuntalar.valor)} contra CD 10 · Estabilidad +1 · ${e.practica ? 'gratis' : formatCp(M.entibo.precioPc)}`,
    instinto: 'Una vez por veta: ventaja en el próximo golpe (y +1 carga si aciertas el camino)',
    retirarse: 'Sales con todo lo extraído',
  };
  return html`<section class="min-dig">
    <header class="min-dig__head">
      <h3>${gema(m?.color, m?.brillo, { size: 26, forma: m?.categoria })} ${f.madre ? 'Veta madre' : 'Veta'} de ${m?.nombre} <small class="muted">· piso ${e.piso}${e.practica ? ' · 🎯 práctica' : ''}</small></h3>
      <p class="min-dig__tags"><span class="min-tag" data-c="${perfilDef(f.perfil).color}">${perfilDef(f.perfil).icono} ${perfilDef(f.perfil).nombre}</span>${f.rasgo !== 'limpia' ? html` <span class="min-tag ${rasgoDef(f.rasgo).peligro ? 'is-bad' : ''}" title="${rasgoDef(f.rasgo).texto}">${rasgoDef(f.rasgo).nombre}</span>` : ''}${sobreDureza(e, pj) ? html` <span class="min-tag is-bad" title="La roca supera la dureza de tu herramienta: cada golpe rinde la mitad y un 1 natural la parte.">Roca demasiado dura</span>` : ''}</p>
    </header>
    <div class="min-scene-wrap">${galeria(e, pj, anim)}</div>
    <div class="min-stats">
      <div class="min-stat"><span>Reservas</span><b>${f.reservas}</b><small>de ${f.reservasIniciales}</small></div>
      <div class="min-stat ${f.estabilidad <= 1 ? 'is-bad' : f.estabilidad <= 2 ? 'is-warn' : ''}"><span>Estabilidad</span><b class="min-pips">${Array.from({ length: max }, (_, i) => html`<i class="${i < f.estabilidad ? 'is-on' : ''}"></i>`)}</b><small>${f.estabilidad}/${max}</small></div>
      <div class="min-stat ${visible && f.nucleo ? 'is-core' : ''}"><span>Núcleo</span><b>${visible ? `✦ ${f.nucleo}` : '?'}</b><small>${visible ? 'Excepcional' : 'a la mitad de las reservas'}</small></div>
      <div class="min-stat ${!e.practica && horas > HORAS_DIA ? 'is-warn' : ''}"><span>Hora</span><b>${e.practica ? e.horas : horas}</b><small>${e.practica ? 'práctica' : `de ${HORAS_DIA} (máx. ${HORAS_MAX})`}</small></div>
      <div class="min-stat ${!e.practica && pj.hp.actual - e.dano <= pj.hp.max / 3 ? 'is-bad' : ''}"><span>PG</span><b>${e.practica ? '—' : Math.max(0, pj.hp.actual - e.dano)}</b><small>${e.dano ? `−${e.dano} en esta veta` : `de ${pj.hp.max}`}</small></div>
    </div>
    ${e.presagio && e.presagio.ronda === e.ronda + 1 ? html`<p class="min-omen ${e.presagio.evento ? 'is-bad' : ''}">${e.presagio.evento ? '⚠️ Presientes que la próxima hora traerá problemas.' : '🍃 Presientes que la próxima hora será tranquila.'}</p>` : ''}
    ${e.agotado ? html`<p class="ofi-warn">😩 Estás agotado: desventaja en las tiradas.</p>` : ''}
    ${ultimaTirada ? html`<div class="min-lastroll ${anim ? 'is-new' : ''}">${tiradaHtml(ultimaTirada.tirada)}</div>` : ''}

    ${visible && f.nucleo > 0 && f.reservas > 0 ? html`<div class="ofi-seg ofi-seg--sm" role="radiogroup" aria-label="Dónde golpear">
      <button type="button" role="radio" data-objetivo="veta" aria-checked="${objetivo === 'veta'}">🪨 Golpear la veta</button>
      <button type="button" role="radio" data-objetivo="nucleo" aria-checked="${objetivo === 'nucleo'}">✦ Golpear el núcleo</button>
    </div>` : ''}

    <div class="min-actions">
      ${Object.entries(ACCIONES).map(([id, a]) => html`<button type="button" class="min-action min-action--${id}" data-accion="${id}" ${acc[id]?.ok ? '' : 'disabled'} title="${acc[id]?.razon || ''}">
        <span class="min-action__icon" aria-hidden="true">${a.icono}</span>
        <span class="min-action__name">${a.nombre}${a.horas ? html` <small>1 h</small>` : ''}</span>
        <span class="min-action__desc">${acc[id]?.ok || !acc[id]?.razon ? desc[id] : acc[id].razon}</span>
      </button>`)}
    </div>
    ${app.ui.instinto && !e.instinto.usado ? html`<div class="card min-instinct">
      <p><b>✨ ¿Por dónde te dice el instinto?</b></p>
      ${e.instinto.opciones.map((o, i) => html`<button type="button" class="btn btn--ghost btn--block" data-instinto="${i}">${o}</button>`)}
    </div>` : ''}

    ${e.extraido.length ? html`<div class="min-haul"><span class="muted">Llevas:</span> ${resultado(e).lotes.map((l) => lote(l, DEF))}</div>` : ''}
    <ol class="min-log" aria-live="polite">
      ${[...e.log].reverse().slice(0, 8).map((l, i) => html`<li class="${l.bueno ? 'is-good' : l.malo ? 'is-bad' : ''} ${i === 0 && anim ? 'is-new' : ''}"><span class="min-log__h">${l.ronda ? `H${l.ronda}` : '·'}</span> ${l.texto}</li>`)}
    </ol>
  </section>`;
}

// ── Lateral: el minero ────────────────────────────────────────────────────

function lateral(app, pj, escena = null) {
  const { character } = app.state;
  const rango = pj.rango;
  const pendiente = especialidadPendiente(character, 'mineria');
  const rotos = picosRotos(character);
  const t = pj.herramienta;
  // Las muescas de la veta en curso se ven ya (se apuntan en la ficha al terminar).
  const muescas = Math.min(MUESCAS_MAX, t.muescas + (escena?.muescas ?? 0));
  const d = pj.desglose;
  const NOMBRES = { fuerza: 'Fuerza', constitucion: 'Constitución' };
  return html`
    <section class="card min-miner-card">
      <h3>⛏️ ${pj.nombre}</h3>
      <div class="min-bonus"><b>${signo(pj.B)}</b><span>Bonificador de minería<small>${NOMBRES[d.atributo]} ${signo(d.base)}${d.competencia ? ` · competencia ${signo(d.competencia)}` : ' · sin competencia con herramientas de minero'}${d.maestria ? ` · maestría ${signo(d.maestria)}` : ''}</small></span></div>
      <dl class="ofi-dl">
        <dt>Prospección</dt><dd>${pj.prospeccion.fuente} ${signo(pj.prospeccion.valor)}</dd>
        <dt>Apuntalar</dt><dd>${pj.apuntalar.fuente} ${signo(pj.apuntalar.valor)}</dd>
        <dt>Salvaciones</dt><dd>DES ${signo(pj.salvacion.destreza)} · CON ${signo(pj.salvacion.constitucion)}</dd>
      </dl>
      ${pj.afinidades.length ? html`<div class="min-aff">${pj.afinidades.map((a) => html`<p><span class="badge badge--accent">${a.nombre}</span> <small class="muted">${a.texto}</small></p>`)}</div>` : ''}
    </section>
    <section class="card min-tool-card">
      <h3>🛠️ Herramienta</h3>
      <p><b>${t.nombreItem ?? t.nombre}</b> <span class="muted">· ${signo(t.bono)} · dureza ${t.dureza} (hasta el estrato ${ESTRATOS[Math.min(ESTRATOS.length, t.dureza) - 1]?.id ?? 'I'})</span></p>
      ${t.id === 'improvisada' ? html`<p class="muted"><small>${t.nota} Compra un pico en la Tienda (Puesto de Piedra de Thrain).</small></p>`
        : html`<p class="min-notches" aria-label="${muescas} de ${MUESCAS_MAX} muescas">${Array.from({ length: MUESCAS_MAX }, (_, i) => html`<i class="${i < muescas ? 'is-on' : ''}"></i>`)} <small class="muted">${escena?.rota ? '¡Roto en esta veta! Sigues con lo que tengas a mano.' : `${muescas}/${MUESCAS_MAX} muescas · a la tercera se rompe`}</small></p>`}
      ${rotos.map((r) => html`<p class="min-broken">💔 ${r.nombre} roto <button type="button" class="btn btn--ghost btn--sm" data-m="reparar" data-index="${r.index}" data-precio="${r.def.precio}" ${r.def.precio ? '' : 'disabled'}>Reparar (${formatCp(Math.round(r.def.precio * 25))})</button></p>`)}
    </section>
    <section class="card min-rank-card">
      <h3>🏅 Maestría: ${rango.nombre}</h3>
      <div class="ofi-bar"><span class="ofi-bar__fill" data-i="${Math.round(rango.progreso * 100)}"></span></div>
      <p class="muted"><small>${rango.siguiente ? `${rango.xp} / ${rango.siguiente.xp} XP para ${rango.siguiente.nombre}` : `${rango.xp} XP · rango máximo`}</small></p>
      <ol class="min-ranks">${RANGOS.map((r, i) => html`<li class="${i <= rango.indice ? 'is-on' : ''}" title="${r.texto}">${r.nombre}</li>`)}</ol>
      ${pj.especialidades.length ? html`<p>${pj.especialidades.map((id) => html`<span class="badge badge--gold" title="${M.especialidades[id]?.texto}">${M.especialidades[id]?.icono} ${M.especialidades[id]?.nombre}</span> `)}</p>` : ''}
      ${pendiente ? html`<div class="min-spec">
        <p><b>Elige una especialidad</b></p>
        ${Object.entries(M.especialidades).filter(([id]) => !pj.esp.has(id)).map(([id, s]) => html`<button type="button" class="min-spec__opt" data-especialidad="${id}"><span aria-hidden="true">${s.icono}</span><b>${s.nombre}</b><small>${s.texto}</small></button>`)}
      </div>` : ''}
    </section>
    ${tarjetaComprador(app, 'mineria', { compacta: true })}
    <p class="muted min-unit"><small>📦 ${M.unidad.nota}</small></p>`;
}

// ── Acciones ──────────────────────────────────────────────────────────────

function conectar(el, app, meta, { pj, est, practica, escena }) {
  const { character, ctx, pjId, sheet } = app.state;
  const rerender = () => app.render();
  const guardarEscena = (e, estado = est) => {
    if (e?.practica) { app.ui.escenaPractica = e; rerender(); return Promise.resolve(); }
    return app.commit(guardarEstado(character, 'mineria', { ...estado, escena: e }), [], { publicar: false });
  };

  async function finalizar(e) {
    const res = resultado(e);
    const motivo = MOTIVOS[res.motivo] ?? MOTIVOS.retirada;
    const m = mineral(e.frente?.mineral);
    let r;
    if (e.practica) {
      app.ui.escenaPractica = null;
      r = aplicarRecompensa(character, { oficio: 'mineria', def: DEF, practica: true, lotes: res.lotes, hpMax: sheet.hp.max });
      r.resumen.dano = e.dano;
      rerender();
    } else {
      const estado = { ...aplicarAPisos(est, e), escena: null };
      r = aplicarRecompensa(character, {
        oficio: 'mineria', def: DEF, modo: 'veta', titulo: `Veta de ${m?.nombre ?? 'mineral'}`,
        lugar: `Piso ${e.piso} · estrato ${e.estrato}`, lotes: res.lotes, xp: res.xp, dano: res.dano,
        gastoCp: res.gastoCp, horas: res.horas, dia: e.dia, agotado: e.agotado,
        herramienta: { index: pj.herramienta.index, muescas: res.muescas }, estado, hpMax: sheet.hp.max,
        notas: motivo.texto,
      });
      await app.commit(r.character, r.events);
    }
    const ir = await mostrarRecompensa({ resumen: r.resumen, def: DEF, oficio: meta, titulo: `Veta de ${m?.nombre ?? 'mineral'}`, subtitulo: motivo.texto, tono: motivo.tono });
    if (ir === 'bolsa') app.irA({ tab: 'bolsas' });
  }

  async function jugar(accion, opts) {
    const e = escena;
    const next = actuar(e, accion, pj, opts);
    if (next === e || JSON.stringify(next) === JSON.stringify(e)) return;
    app.ui.anim = { tipo: accion, ronda: next.ronda };
    app.ui.instinto = false;
    if (next.fase === 'fin') {
      // Se ve el último golpe un instante antes del resumen.
      // Se guarda ya terminada: recargar no deja repetir el último golpe.
      app.ui.verFin = next;
      if (next.practica) rerender();
      else await guardarEscena(next);
      await esperar(1100);
      app.ui.verFin = null;
      return finalizar(next);
    }
    return guardarEscena(next);
  }

  async function rapido(estratoId) {
    const j = app.horasHoy();
    const h = Math.trunc(Number(el.querySelector('[data-horas]')?.value) || 1);
    const seed = practica ? `practica:${Date.now()}` : `${pjId}:${ctx.dia}:rapido:${j.horas}:${estratoId}`;
    const r = minarRapido({ pj, estratoId, horas: h, seed, horasHoy: practica ? 0 : j.horas, agotado: !practica && j.agotado, practica });
    if (r.error) return toast(r.error, { type: 'warning' });
    // Un momento de trabajo: el pico baja y la jornada avanza.
    const run = el.querySelector('[data-run]');
    if (run) {
      setHtml(run, html`<div class="min-working" role="status"><span class="min-working__pick" aria-hidden="true">⛏️</span><span>Trabajando ${horasTxt(h)}…</span><span class="ofi-bar"><span class="ofi-bar__fill min-working__bar"></span></span></div>`);
      requestAnimationFrame(() => { const b = run.querySelector('.min-working__bar'); if (b) b.style.width = '100%'; });
    }
    await esperar(1400);
    const sel = estrato(estratoId);
    const estado = practica ? undefined : anotarFrente(est, r.indicio);
    const rec = aplicarRecompensa(character, {
      oficio: 'mineria', def: DEF, modo: 'jornada', titulo: `Jornada en ${sel.nombre}`, lugar: `Estrato ${sel.id}`,
      lotes: r.lotes, xp: r.xp, dano: r.dano, gastoCp: r.gastoCp, horas: r.horas, dia: ctx.dia, agotado: r.agotado,
      herramienta: { index: pj.herramienta.index, muescas: r.muescas }, estado, hpMax: sheet.hp.max, practica,
      notas: r.eventos.map((x) => x.texto).join(' '),
    });
    if (practica) rerender();
    else await app.commit(rec.character, rec.events);
    const ir = await mostrarRecompensa({
      resumen: rec.resumen, def: DEF, oficio: meta, titulo: `Jornada en ${sel.nombre}`,
      subtitulo: `${horasTxt(h)} de trabajo. ${BANDAS_TXT[r.banda]}`, tono: ['incidente', 'grave'].includes(r.banda) ? 'malo' : 'bueno',
      tirada: r.tirada, eventos: r.eventos,
    });
    if (ir === 'bolsa') app.irA({ tab: 'bolsas' });
  }

  el.onclick = async (ev) => {
    const t = ev.target;
    const est2 = t.closest('[data-estrato]')?.dataset.estrato;
    if (est2) { app.ui.estrato = est2; app.ui.piso = estrato(est2).pisos[0]; return rerender(); }
    const piso = t.closest('[data-piso]')?.dataset.piso;
    if (piso) { app.ui.piso = Number(piso); return rerender(); }
    const modo = t.closest('[data-modo]')?.dataset.modo;
    if (modo) { app.ui.modo = modo; return rerender(); }
    const obj = t.closest('[data-objetivo]')?.dataset.objetivo;
    if (obj) { app.ui.objetivo = obj; return rerender(); }
    const esp = t.closest('[data-especialidad]')?.dataset.especialidad;
    if (esp) return especialidad(app, esp);
    const accion = t.closest('[data-accion]')?.dataset.accion;
    if (accion) {
      if (accion === 'instinto') { app.ui.instinto = !app.ui.instinto; return rerender(); }
      const f = escena.frente;
      const objetivo = nucleoVisible(escena, pj) && f.nucleo > 0 && f.reservas > 0 ? (app.ui.objetivo ?? 'veta') : 'veta';
      return bloquear(el, () => jugar(accion, { objetivo }));
    }
    const ins = t.closest('[data-instinto]')?.dataset.instinto;
    if (ins !== undefined) return bloquear(el, () => jugar('instinto', { eleccion: Number(ins) }));

    const m = t.closest('[data-m]')?.dataset.m;
    if (!m) return;
    if (m === 'volver') return app.irA({ oficio: null });
    if (m === 'recoger') return bloquear(el, () => finalizar(escena));
    if (m === 'practica') { app.ui.practica = !practica; app.ui.escenaPractica = null; return rerender(); }
    if (m === 'reparar') {
      const b = t.closest('[data-m]');
      const r = repararHerramienta(character, Number(b.dataset.index), Number(b.dataset.precio));
      if (r.error) return toast(r.error, { type: 'warning' });
      await app.commit(r.character, []);
      return toast(`Pico reparado por ${formatCp(r.coste)}.`, { type: 'success' });
    }
    if (m === 'prospectar') {
      const j = app.horasHoy();
      const sel = estrato(app.ui.estrato) ?? ESTRATOS.find((x) => accesible(x, ctx.pisoMax));
      const p = prospectar({ estado: est, pj, estratoId: sel.id, piso: Number(t.closest('[data-m]').dataset.pisoP), seedPj: pjId, dia: ctx.dia, horasBase: practica ? 0 : j.horas, agotado: !practica && j.agotado, practica });
      if (p.error) return toast(p.error, { type: 'warning' });
      app.ui.anim = { tipo: 'prospectar' };
      return bloquear(el, () => guardarEscena(p.escena, p.estado));
    }
    if (m === 'elegir') {
      const f = escena.frentes[Number(t.closest('[data-i]').dataset.i)];
      // Los frentes no elegidos ya están anotados en el piso (prospectar los guarda).
      return bloquear(el, () => guardarEscena(elegirFrente(escena, f, pj)));
    }
    if (m === 'abandonar') {
      if (escena.practica) { app.ui.escenaPractica = null; return rerender(); }
      return bloquear(el, () => app.commit(guardarEstado(character, 'mineria', { ...est, escena: null }, { dia: escena.dia, horas: escena.horasBase + escena.horas }), [], { publicar: true }));
    }
    if (m === 'retomar') {
      const b = t.closest('[data-m]');
      const f = Object.values(est.pisos ?? {}).flatMap((x) => x.frentes).find((x) => x.id === b.dataset.frente);
      if (!f) return toast('Ese frente ya no está.', { type: 'warning' });
      const j = app.horasHoy();
      const e = retomar({ frente: f, pj, seedPj: pjId, dia: ctx.dia, horasBase: j.horas, agotado: j.agotado, desescombrar: b.dataset.desescombrar === '1' });
      return bloquear(el, () => guardarEscena(e));
    }
    if (m === 'rapido') return bloquear(el, () => rapido(t.closest('[data-m]').dataset.estratoR));
  };
  // El deslizador cambia el texto al momento; la estimación, al soltarlo.
  el.oninput = (ev) => {
    if (!ev.target.matches('[data-horas]')) return;
    const h = Number(ev.target.value);
    const txt = el.querySelector('[data-horas-txt]');
    if (txt) txt.textContent = horasTxt(h);
    const btn = el.querySelector('[data-m="rapido"]');
    if (btn) btn.textContent = `⏱️ Trabajar ${horasTxt(h)}`;
  };
  el.onchange = (ev) => {
    if (!ev.target.matches('[data-horas]')) return;
    app.ui.horas = Number(ev.target.value);
    rerender();
  };
}

/** Evita dobles clics mientras se resuelve una acción. */
let ocupado = false;
async function bloquear(el, fn) {
  if (ocupado) return;
  ocupado = true;
  el.classList.add('is-busy');
  try { await fn(); } catch (err) { toast(err?.userMessage ?? 'Algo salió mal en la mina.', { type: 'error' }); console.error(err); } finally {
    ocupado = false;
    el.classList.remove('is-busy');
  }
}

async function especialidad(app, id) {
  const s = M.especialidades[id];
  const ok = await openDialog({
    title: `${s.icono} ${s.nombre}`,
    size: 'sm',
    render(body, close) {
      setHtml(body, html`<p class="dialog__message">${s.texto}</p><p class="muted">La especialidad es para siempre.</p>
        <div class="dialog__actions"><button type="button" class="btn btn--ghost" data-v="no">Pensarlo</button><button type="button" class="btn btn--gold" data-v="si" autofocus>Elegir</button></div>`);
      body.addEventListener('click', (e) => { const v = e.target.closest('[data-v]')?.dataset.v; if (v) close(v === 'si'); });
    },
  });
  if (!ok) return;
  const r = elegirEspecialidad(app.state.character, 'mineria', id);
  if (r.error) return toast(r.error, { type: 'warning' });
  await app.commit(r.character, [{ kind: 'oficio', text: `⛏️ Se especializa en minería: ${s.nombre}.`, visibility: 'privado' }]);
  toast(`Ahora eres ${s.nombre.toLowerCase()}.`, { type: 'success' });
}

