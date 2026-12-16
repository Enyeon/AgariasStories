// Pantalla de la Ciclotecnia (AgSt 2.07).
//   ⭕ Mesa       la hoja de borrador a la izquierda y la lista de círculos a
//                la derecha (en el móvil, un cajón abajo). Sin guías: el
//                jugador experimenta hasta encontrar algo que funcione.
//                «Probar» gasta horas, tinta arcana, el soporte y energía.
//   📖 Grimorios  Fracasos y Éxitos de cada grimorio (30 páginas).
// La lógica está en domain/oficios/ciclotecnia.
import { html, setHtml } from '../../../ui/dom.js';
import { toast, confirmDialog } from '../../../ui/feedback.js';
import { HORAS_MAX } from '../../../domain/oficios/core/estado.js';
import { aplicarRecompensa } from '../../../domain/oficios/core/recompensas.js';
import { RANGOS } from '../../../domain/oficios/core/maestria.js';
import { DEF } from '../../../domain/oficios/ciclotecnia/datos.js';
import { CICLO, CIRCULOS, circuloDe, claseDe, hojaVacia, normalizarHoja, colocar, quitar, quitarMejora, mover, enRuta, canonica, anillosBase, lugarPermitido, nivelDe, ocupados, capacidadDe, enlazar, desenlazar, alternarConexiones, etiquetaDe, kDe, esPosicion, quitarCanal, condicionar, recorrer, quitarAnillo, ANILLOS, diagramar, quitarDiagramado, reanclar } from '../../../domain/oficios/ciclotecnia/hoja.js';
import { evaluar } from '../../../domain/oficios/ciclotecnia/evaluar.js';
import { esPersonajeDm } from '../../../domain/oficios/core/dm.js';
import { cicloDe } from '../../../domain/oficios/ciclotecnia/estado.js';
import { perfilCiclo } from '../../../domain/oficios/ciclotecnia/perfil.js';
import { opcionesEnergia } from '../../../domain/oficios/ciclotecnia/energia.js';
import { probar, costosDe, cantidadDe, objetoDe, pasarASoporte } from '../../../domain/oficios/ciclotecnia/acciones.js';
import { asegurarCiclo } from '../../../domain/oficios/ciclotecnia/regalos.js';
import { comprarGuia } from '../../../domain/oficios/ciclotecnia/maestro.js';
import { grimoriosDe, grimorioN, tituloGrimorio, anotar, pasarPagina, editarPagina, libres, PAGINAS, quitarPagina, repetidas, quitarRepetidas } from '../../../domain/oficios/ciclotecnia/grimorio.js';
import { tirada as tiradaHtml, horasTxt } from '../comun.js';
import { lineaInspiracion, bloquear } from '../lateral.js';
import { textoBloqueo } from '../actividad.js';
import { dibujarHoja, ordenEnergia } from './dibujo.js';
import { libroHtml } from './libro.js';
import { fichaCirculo, arbolHtml, conexionesHtml, evaluacionDm } from './ficha.js';
import { pistaDe, textoPista } from '../../../domain/oficios/ciclotecnia/descripcion.js';
import { guiaHtml, aprendidoHtml, gruposCanon } from './guia-ciclo.js';
import { sabeDe, conoceDiseno, desbloqueado, descubiertos } from '../../../domain/oficios/ciclotecnia/saberes.js';
import { circulosHtml, manejarCirculos } from './circulos.js';
import { candidatosDiagrama, panelDiagramar, diagramaHtml, anclaDeClave } from './diagrama.js';

/** Lo que tarda en verse el resultado de Probar: la hoja se llena antes (2.16). */
const ESPERA_MS = 5500;
const OFICIO = 'ciclotecnia';
const CAP = CICLO.capacidad;
const TINTA = CICLO.costos.tinta;

/**
 * ¿Lo deja poner la Mesa? → '' o el motivo. Los niveles (base → círculo →
 * círculo 2) son un límite de la Mesa; la capacidad real es oculta: se deja
 * uno de más para descubrirla fallando.
 */
/** Migas de pan de la lupa: Base › EX-05 › IN-03 (cada una enfoca ese nivel). */
function migas(hoja, foco) {
  const pasos = [];
  for (let i = 0; i < foco.length; i += 1) {
    if (foco[i] === 'centro') pasos.push(foco.slice(0, i + 1));
    else if (typeof foco[i] === 'string') { pasos.push(foco.slice(0, i + 2)); i += 1; }
  }
  return html`<nav class="cc-migas" aria-label="Niveles">
    <button type="button" class="cc-comp" data-cc-ir='[]'>Base</button>
    ${pasos.map((r) => { const n = enRuta(hoja, r); return html`› <button type="button" class="cc-comp ${JSON.stringify(r) === JSON.stringify(foco) ? 'is-foco' : ''}" data-cc-ir='${JSON.stringify(r)}'><span lang="und-Runr">${kDe(n)}</span>${etiquetaDe(n)}</button>`; })}
  </nav>`;
}

/** La condición de una Condicional: siempre algo de la propia hoja (2.11). */
function condicionHtml(hoja, e) {
  const opciones = [{ id: 'base', et: 'Base' }, ...recorrer(hoja).map((x) => ({ id: x.nodo.id, et: `${etiquetaDe(x.nodo)} ${kDe(x.nodo)}` }))];
  return html`<label class="cc-campo">Pasa
    <select class="select select--sm" data-cc-si="tipo">${[['activo', 'cuando se activa'], ['inactivo', 'si no está activo'], ['cargas', 'cuando junta']].map(([v, t]) => html`<option value="${v}" ${v === e.si?.tipo ? 'selected' : ''}>${t}</option>`)}</select></label>
    <select class="select select--sm" data-cc-si="ref" aria-label="Qué círculo">${opciones.map((o) => html`<option value="${o.id}" ${o.id === e.si?.ref ? 'selected' : ''}>${o.et}</option>`)}</select>
    ${e.si?.tipo === 'cargas' ? html`<select class="select select--sm" data-cc-si="n" aria-label="Cuántas cargas">${[1, 2, 3, 4, 5, 6].map((n) => html`<option value="${n}" ${n === e.si.n ? 'selected' : ''}>${n} carga${n === 1 ? '' : 's'}</option>`)}</select>` : ''}`;
}

function motivoNoCabe(hoja, donde, c = null) {
  if (donde.lugar === 'canal' || ANILLOS.includes(donde.lugar)) return '';
  if (c === 'vacio' && !(donde.ruta.length === 0 && donde.lugar === 'dentro')) return 'El Vacío sólo va dentro del círculo del base.';
  if (donde.lugar === 'mejora') {
    if (!donde.ruta.length) return (hoja.mejoras ?? 0) < CICLO.mejorasMax + 1 ? '' : 'El base ya no admite más anillos.';
    return (enRuta(hoja, donde.ruta)?.mejoras ?? 0) < 2 ? '' : 'Ese círculo ya no admite más anillos.';
  }
  if (donde.lugar === 'base') return '';
  if (!lugarPermitido(hoja, donde, c)) {
    return nivelDe(donde.ruta) >= CAP.niveles + 1 ? 'Ese círculo es el último nivel: no admite nada más.' : 'A ese círculo sólo se le pueden montar Externos sobre su línea.';
  }
  if (!donde.ruta.length) {
    if (donde.lugar === 'dentro') return hoja.dentro.length < CAP.porAnilloBase * anillosBase(hoja) + CAP.margenMesa ? '' : 'Dentro del base ya no cabe nada más.';
    if (donde.lugar === 'piso') return (hoja.piso?.length ?? 0) < CAP.piso + CAP.margenMesa ? '' : 'Sobre el piso ya no cabe nada más.';
    return '';
  }
  const n = enRuta(hoja, donde.ruta);
  return ocupados(n) < capacidadDe(n) + CAP.margenMesa ? '' : 'Ahí ya no cabe nada más.';
}

function bloqueoDe(app, horas) {
  const { ctx, sheet, character } = app.state;
  if (!ctx.puede) return ctx.razon;
  if ((character.combat?.currentHp ?? sheet.hp.max) <= 0) return 'Sin puntos de golpe no puedes trabajar: descansa primero.';
  if (app.actividadEnCurso()) return textoBloqueo(app);
  if (app.horasHoy().horas + horas > HORAS_MAX) return 'Hoy ya no te quedan horas: pasa el día (🌙 arriba) o vuelve mañana.';
  return '';
}

export function renderPantalla(el, app, meta) {
  const { character, sheet } = app.state;
  // La primera vez: el Grimorio I (y número para los comprados en la Tienda).
  // 2.22: el Grimorio de lo cotidiano de regalo, y los diseños descubiertos escritos en un grimorio.
  const prueba = structuredClone(character);
  const seguro = app.ui.cicloAsegurando ? { cambio: false } : asegurarCiclo(prueba, { dia: app.state.ctx?.dia ?? 0 });
  if (seguro.cambio) {
    app.ui.cicloAsegurando = true;
    setHtml(el, html`<p class="card" role="status">📖 Preparando tu grimorio…</p>`);
    app.commit(prueba, seguro.eventos.map((text) => ({ kind: 'oficio', text, visibility: 'privado' })), { publicar: false })
      .catch((err) => { console.error(err); toast('No se pudo preparar el grimorio.', { type: 'error' }); })
      .finally(() => { app.ui.cicloAsegurando = false; app.render(); });
    return;
  }
  const est = cicloDe(character);
  const pj = perfilCiclo(character, sheet);
  app.ui.cicloTab ??= 'mesa';
  app.ui.cicloHoja ??= normalizarHoja(est.hoja);
  const tab = app.ui.cicloTab;
  // La hoja se llena de energía (2.16): tras Probar o con «⚡ Ver la energía». Va por reloj,
  // así otro repintado en medio no la corta ni la reinicia.
  app.ui.cicloAnimando = tab === 'mesa' && (app.ui.cicloAnimFin ?? 0) > Date.now();
  setHtml(el, html`
    <div class="min-layout cc">
      <div class="min-main">
        <div class="min-nav">
          <button type="button" class="btn btn--ghost btn--sm" data-c="volver-lobby" data-oficio="">← Todos los oficios</button>
          <h2 class="min-title">${meta.icono} ${meta.nombre}</h2>
          <button type="button" class="btn btn--ghost btn--sm" data-guia="ciclotecnia">📖 Guía</button>
        </div>
        <div class="ofi-seg" role="tablist" aria-label="Ciclotecnia">
          <button type="button" role="tab" data-cc-tab="mesa" aria-selected="${tab === 'mesa'}">⭕ Mesa</button>
          <button type="button" role="tab" data-cc-tab="grimorios" aria-selected="${tab === 'grimorios'}">📖 Grimorios</button>
          <button type="button" role="tab" data-cc-tab="guia" aria-selected="${tab === 'guia'}">📘 Tu Guía</button>
        </div>
        ${tab === 'mesa' ? vistaMesa(app, pj, est) : tab === 'guia' ? guiaHtml(character, est.saberes) : tab === 'circulos' ? html`<p><button type="button" class="btn btn--ghost btn--sm" data-cc-tab="grimorios">← Volver al Grimorio</button></p>${circulosHtml(app)}` : vistaGrimorios(app, est)}
      </div>
      <aside class="min-side">${lateral(app, pj, est)}</aside>
    </div>`);
  for (const b of el.querySelectorAll('[data-i]')) b.style.width = `${b.dataset.i}%`;
  for (const b of el.querySelectorAll('[data-espera]')) b.style.animationDelay = `${b.dataset.espera}ms`;
  if (app.ui.cicloAnimando) { app.ui.cicloAnimando = false; energizar(el, app); }
  conectar(el, app, meta, pj);
}

// ── Lateral ─────────────────────────────────────────────────────────────

function lateral(app, pj, est) {
  const r = pj.rango;
  const { character } = app.state;
  const gs = grimoriosDe(character);
  return html`
    ${lineaInspiracion(character)}
    <section class="card min-rank-card">
      <h3>🏅 Ciclotecnia: ${r.nombre}</h3>
      <div class="ofi-bar"><span class="ofi-bar__fill" data-i="${Math.round((r.progreso ?? 0) * 100)}"></span></div>
      <p class="muted"><small>${r.siguiente ? `${r.xp} / ${r.siguiente.xp} XP para ${r.siguiente.nombre}` : `${r.xp} XP · rango máximo`}</small></p>
      <ol class="min-ranks">${RANGOS.map((x, i) => html`<li class="${i <= r.indice ? 'is-on' : ''}" title="${x.texto}">${x.nombre}</li>`)}</ol>
      <p class="muted"><small>Tu tirada: ${pj.texto} (${pj.bono >= 0 ? '+' : ''}${pj.bono}). El rango sólo ayuda a trazar y a entender: lo que funciona, funciona igual lo trace quien lo trace.</small></p>
      ${pj.utiles ? '' : html`<p class="muted"><small>Con útiles de calígrafo o de cartógrafo (y competencia) sumas tu bono de competencia.</small></p>`}
    </section>
    <section class="card">
      <h3>🧪 Suministros</h3>
      <p>${TINTA.nombre}: <b>${cantidadDe(character, TINTA)}</b></p>
      ${CICLO.soportes.filter((s) => !s.sinObjeto).map((s) => html`<p>${s.nombre}: <b>${cantidadDe(character, s)}</b></p>`)}
      <p class="muted"><small>Se compran en la Tienda. Un intento gasta tinta según los círculos y el soporte que elijas.</small></p>
    </section>
    <section class="card">
      <h3>📖 Grimorios</h3>
      ${gs.map((g) => html`<p>${g.nombre} <small class="muted">· ${g.paginas.length}/${PAGINAS}</small>${g.n === est.activo ? html` <span class="badge">anotas aquí</span>` : ''}</p>`)}
      <p class="muted"><small>Un grimorio lleno se guarda en tu inventario («📖 Abrir» en la ficha). Para seguir anotando, compra otro en la Tienda.</small></p>
    </section>`;
}

// ── Mesa ────────────────────────────────────────────────────────────────

/** Los «Quitar» del círculo base: sus ᛰ, sus ᛚ, sus anillos y (conBase) el base mismo. */
function quitarDelBase(hoja, { conBase = false } = {}) {
  if (!hoja.base) return '';
  return html`${hoja.mejoras ? html`<button type="button" class="btn btn--ghost btn--sm" data-cc-basemejora>Quitar un ᛰ del base</button>` : ''}
    ${hoja.canales ? html`<button type="button" class="btn btn--ghost btn--sm" data-cc-sincanal>Quitar un ᛚ Canal (${hoja.canales})</button>` : ''}
    ${ANILLOS.filter((a) => hoja[a]).map((a) => html`<button type="button" class="btn btn--ghost btn--sm" data-cc-sinanillo="${a}">Quitar ${circuloDe(a)?.k} ${circuloDe(a)?.nombre}</button>`)}
    ${conBase ? html`<button type="button" class="btn btn--ghost btn--sm" data-cc-quitar-base title="Quita el Tema base y todo lo que lleva (con «Deshacer» lo recuperas)">Quitar el base ${kDe({ c: hoja.base })}</button>` : ''}`;
}

function vistaMesa(app, pj, est) {
  const { character, sheet } = app.state;
  const hoja = app.ui.cicloHoja;
  const sel = app.ui.cicloSel ?? null;
  const foco = app.ui.cicloFoco ?? null;
  const ult = est.ultimo;
  const mismaHoja = ult && canonica(ult.hoja) === canonica(hoja);
  const culpable = mismaHoja ? ult.res.culpable : null;
  const paradas = mismaHoja ? ult.paradas ?? [] : [];
  const grande = Boolean(app.ui.cicloGrande);
  const dib = dibujarHoja(hoja, { sel, foco, culpable, paradas, interactivo: true, energia: Boolean(app.ui.cicloAnimando), desde: app.ui.cicloDesde, etiquetas: grande });
  app.ui.cicloDib = dib;
  const cost = costosDe(hoja);
  const ops = opcionesEnergia(character, sheet, cost.unidades);
  app.ui.cicloEnergia = ops.find((o) => o.id === app.ui.cicloEnergia && o.ok)?.id ?? ops.find((o) => o.ok)?.id ?? ops[0]?.id ?? null;
  app.ui.cicloSoporte ??= CICLO.soportes[0].id;
  const faltas = [];
  if (!ops.length) faltas.push('No tienes ninguna fuente de energía (espacios de conjuro, Energía del Taller o Canalizar Divinidad). Pide a alguien que te preste la suya… o espera a los objetos con cargas.');
  if (cantidadDe(character, TINTA) < cost.tinta) faltas.push(`Te falta ${TINTA.nombre.toLowerCase()} (${cost.tinta}).`);
  const sop = CICLO.soportes.find((s) => s.id === app.ui.cicloSoporte);
  if (!sop.sinObjeto && objetoDe(character, sop) < 0) faltas.push(`No tienes ${sop.nombre.toLowerCase()}.`);
  if (sop.permanente && !(app.ui.cicloDonde ?? '').trim()) faltas.push('Escribe dónde lo trazas.');
  const bloqueo = bloqueoDe(app, cost.horas);
  const puede = hoja.base && cost.circulos > 0 && !faltas.length && !bloqueo && ops.find((o) => o.id === app.ui.cicloEnergia)?.ok;
  const focoEnlace = foco?.[0] === 'enlace' ? hoja.enlaces?.[foco[1]] ?? null : null;
  const fn = foco && !focoEnlace ? enRuta(hoja, foco) : null;
  // 2.36: tocar el círculo base (sin nada elegido) muestra sus «Quitar».
  const focoBase = Boolean(app.ui.cicloFocoBase && hoja.base && !foco);
  const lupa = fn ? dibujarHoja(hoja, { sel, foco, culpable, paradas, interactivo: true, lupa: foco, desde: app.ui.cicloDesde }) : null;
  const esCarretera = circuloDe(sel)?.clase === 'carretera';
  const dm = esPersonajeDm(character);
  // 2.21: «🔗 Diagramar» aparece cuando hay algún círculo que encaja.
  const cands = hoja.base ? candidatosDiagrama(character, est.saberes, hoja) : [];
  const encajan = cands.filter((c) => !c.motivo).length;
  if (!encajan) app.ui.cicloDiag = false;
  // 2.44: si sólo le faltan carreteras para ser un diseño, una pista.
  const pista = pistaDe(hoja, { conoce: (t) => dm || t.tipo === 'cotidiano' || (est.saberes?.disenos ?? []).includes(t.id) });

  return html`
    <div class="cc-mesa ${grande ? 'is-grande' : ''}">
      <section class="cc-hoja" aria-label="Hoja de borrador">
        <div class="cc-hoja__cab">
          <h3>Hoja de borrador <small class="muted">· gratis: nada se gasta hasta «Probar»</small></h3>
          <span class="row"><small class="muted">${hoja.base ? `${cost.circulos} círculos` : 'vacía'}</small>
            <button type="button" class="btn btn--ghost btn--sm" data-cc-ver-energia ${hoja.base ? '' : 'disabled'} title="Mira cómo la energía llena la hoja, pulso a pulso (no gasta nada)">⚡ Ver la energía</button>
            ${encajan ? html`<button type="button" class="btn btn--ghost btn--sm" data-cc-diagramar aria-pressed="${Boolean(app.ui.cicloDiag)}" title="Hay ${encajan} círculo${encajan === 1 ? '' : 's'} que encaja${encajan === 1 ? '' : 'n'} con esta hoja: apóyalo sobre uno de sus Externos">🔗 Diagramar</button>` : ''}
            <button type="button" class="btn btn--ghost btn--sm" data-cc-grande aria-pressed="${grande}" title="Hoja más grande, con la identidad de cada círculo">${grande ? '🗗 Reducir' : '⛶ Ampliar'}</button></span>
        </div>
        <div class="cc-papel-hoja">${dib.svg}</div>
        ${app.ui.cicloDiag ? panelDiagramar(app, hoja, cands) : ''}
        ${diagramaHtml(hoja, { paradas })}
        <p class="cc-ayuda muted"><small>${esCarretera
          ? (app.ui.cicloDesde ? `Ahora toca el círculo al que llega la carretera ${circuloDe(sel)?.k}.` : `Carretera ${circuloDe(sel)?.k}: toca el círculo de donde sale (el carácter del base también vale).`)
          : sel === 'canal' && hoja.base ? 'Toca la hoja para enchufar un ᛚ Canal al base: es la entrada de la energía.'
          : ANILLOS.includes(sel) && hoja.base ? `Toca la hoja para trazar ${circuloDe(sel)?.k} ${circuloDe(sel)?.nombre} alrededor del base.`
          : sel
            ? (hoja.base ? `Toca un hueco «+» (en el centro, sobre la línea o dentro) o un círculo para ponerle ${circuloDe(sel)?.k}.` : 'Primero, un Tema base: toca el círculo grande.')
            : 'Elige un círculo de la lista. Toca uno de la hoja para verlo con la lupa, moverlo o quitarlo; toca una carretera para quitarla.'}</small></p>
        ${sel && hoja.base && !esCarretera && !['canal', 'mejora', ...ANILLOS].includes(sel) && claseDe(sel) !== 'tema' ? html`<div class="cc-barra" role="group" aria-label="Dónde va al tocar un círculo">
          ${esPosicion(sel) ? html`<label class="cc-campo">Dirección
            <select class="select select--sm" data-cc-dir>${CICLO.posiciones.map((d) => html`<option value="${d.k}" ${d.k === (app.ui.cicloDir ?? '前') ? 'selected' : ''}>ᛥ+${d.runa} · ${d.nombre}</option>`)}</select></label>` : html`<label class="cc-campo">Al tocar un círculo, ponerlo
            <select class="select select--sm" data-cc-lugar>${[['linea', 'sobre su línea (Externo)'], ['dentro', 'dentro (Interno)'], ['centro', 'en su centro (Interno)']].map(([v, t]) => html`<option value="${v}" ${v === (app.ui.cicloLugar ?? 'linea') ? 'selected' : ''}>${t}</option>`)}</select></label>`}
        </div>` : ''}
        ${focoEnlace ? html`<div class="cc-foco" role="group" aria-label="Carretera elegida">
          <span class="cc-foco__k">${circuloDe(focoEnlace.tipo)?.k}</span>
          ${focoEnlace.tipo === 'condicional' ? condicionHtml(hoja, focoEnlace) : ''}
          <button type="button" class="btn btn--ghost btn--sm" data-cc-quitar-enlace>Quitar carretera</button>
          <button type="button" class="btn btn--ghost btn--sm" data-cc-soltar>Listo</button>
        </div>` : ''}
        ${lupa ? html`<div class="cc-lupa"><p class="cc-lupa__tit">🔍 Lupa <small class="muted">· nivel ${nivelDe(foco)}</small></p>${migas(hoja, foco)}<div class="cc-papel-hoja">${lupa.svg}</div></div>` : ''}
        ${fn ? fichaCirculo(hoja, foco, evaluar(hoja)) : ''}
        ${fn ? html`<div class="cc-foco" role="group" aria-label="Círculo elegido ${etiquetaDe(fn)}">
          <span class="cc-foco__k">${kDe(fn)}</span>
          <button type="button" class="btn btn--ghost btn--sm" data-cc-mover="-1" ${Number.isInteger(foco.at(-1)) ? '' : 'disabled'}>◀ Antes</button>
          <button type="button" class="btn btn--ghost btn--sm" data-cc-mover="1" ${Number.isInteger(foco.at(-1)) ? '' : 'disabled'}>Después ▶</button>
          ${fn.mejoras ? html`<button type="button" class="btn btn--ghost btn--sm" data-cc-sinmejora>Quitar ᛰ</button>` : ''}
          <button type="button" class="btn btn--ghost btn--sm" data-cc-quitar>Quitar</button>
          <button type="button" class="btn btn--ghost btn--sm" data-cc-soltar>Listo</button>
          ${hoja.base ? html`<span class="cc-foco__base" role="group" aria-label="Círculo base"><small class="muted">Base ${kDe({ c: hoja.base })}:</small>${quitarDelBase(hoja, { conBase: true })}</span>` : ''}
        </div>` : ''}
        ${focoBase ? html`<div class="cc-foco" role="group" aria-label="Círculo base">
          <span class="cc-foco__k">${kDe({ c: hoja.base })}</span>
          <small class="muted">Círculo base · ${circuloDe(hoja.base)?.nombre}. Para cambiar el Tema, elige el otro y toca el base.</small>
          ${quitarDelBase(hoja, { conBase: true })}
          <button type="button" class="btn btn--ghost btn--sm" data-cc-soltar>Listo</button>
        </div>` : ''}
        <div class="cc-barra">
          <button type="button" class="btn btn--ghost btn--sm" data-cc-deshacer ${(app.ui.cicloUndo ?? []).length ? '' : 'disabled'}>Deshacer</button>
          <button type="button" class="btn btn--ghost btn--sm" data-cc-limpiar ${hoja.base ? '' : 'disabled'}>Limpiar hoja</button>
          ${focoBase || fn ? '' : quitarDelBase(hoja)}
        </div>
        ${dm ? html`<div class="cc-barra" role="group" aria-label="Trazos canon (DM)">
          <label class="cc-campo">📜 Trazos canon (DM)
            <select class="select select--sm" data-cc-canon-sel>${gruposCanon().map(([titulo, lista]) => html`<optgroup label="${titulo} (${lista.length})">${lista.map((t) => html`<option value="${t.id}" ${t.id === app.ui.cicloCanon ? 'selected' : ''}>${t.nombre}${t.incompleto ? ' (incompleto)' : ''}</option>`)}</optgroup>`)}</select></label>
          <button type="button" class="btn btn--ghost btn--sm" data-cc-canon>Llevar a la Mesa</button>
        </div>` : ''}
        ${arbolHtml(hoja, foco)}
        ${conexionesHtml(hoja, { dm })}
        ${pista ? html`<p class="cc-pista"><small>${textoPista(pista)}</small></p>` : ''}
        ${dm ? evaluacionDm(hoja, evaluar(hoja)) : ''}
        <div class="cc-probar">
          <label class="cc-campo">Soporte
            <select class="select select--sm" data-cc-soporte>${CICLO.soportes.map((s) => html`<option value="${s.id}" ${s.id === app.ui.cicloSoporte ? 'selected' : ''}>${s.nombre}${s.sinObjeto ? '' : ` (${cantidadDe(character, s)})`}</option>`)}</select></label>
          ${sop.permanente ? html`<label class="cc-campo">¿Dónde?
            <input class="input input--sm" type="text" maxlength="80" data-cc-donde value="${app.ui.cicloDonde ?? ''}" placeholder="La puerta de mi casa"></label>` : ''}
          <label class="cc-campo">Energía (${cost.unidades})
            <select class="select select--sm" data-cc-energia ${ops.length ? '' : 'disabled'}>${ops.length ? ops.map((o) => html`<option value="${o.id}" ${o.id === app.ui.cicloEnergia ? 'selected' : ''} ${o.ok ? '' : 'disabled'}>${o.nombre}${o.detalle ? ` · ${o.detalle}` : ''}${o.ok ? '' : ` — ${o.motivo}`}</option>`) : html`<option>Sin fuentes</option>`}</select></label>
          <button type="button" class="btn btn--gold" data-cc-probar ${puede ? '' : 'disabled'}>⭕ Probar · ${horasTxt(cost.horas)}, ${cost.tinta} tinta</button>
        </div>
        ${hoja.base && cost.circulos ? html`<p class="muted"><small>${cost.diagramados ? `Trazar por partes: ${cost.partes.map((p) => `${p.nombre} CD ${p.cd}`).join(' · ')} · Unir: CD ${cost.cdUnir}` : `Trazar: CD ${cost.cdTrazar}`}${cost.incoherentes ? ` (sube: hay piezas que no tienen sentido)` : ''} · Entender un fallo: CD ${cost.cdEntender}</small></p>` : ''}
        ${bloqueo ? html`<p class="ofi-warn">${bloqueo}</p>` : faltas.map((f) => html`<p class="ofi-warn">${f}</p>`)}
        ${ult ? resultado(app, est, ult) : ''}
      </section>
      ${paleta(app, sel, dm, est.saberes)}
    </div>`;
}

function paleta(app, sel, dm, saberes) {
  const { character } = app.state;
  const titulo = (x) => (sabeDe(character, saberes, x.id) === 'exito' ? `${x.nombre}: ${x.para}` : `${x.nombre}: aún no sabes qué hace`);
  // Los círculos de función desconocida (ᛯ ᛯ) sólo los traza el Personaje DM (2.10).
  const deGrupo = (g) => (g.id === 'desconocido' ? CIRCULOS.filter((x) => x.desconocido) : CIRCULOS.filter((x) => x.clase === g.id && !x.desconocido && desbloqueado(character, saberes, x.id)));
  // 2.36: algunos círculos se revelan al descubrir diseños.
  const ocultos = CIRCULOS.filter((x) => !desbloqueado(character, saberes, x.id));
  const proximo = ocultos.reduce((m, x) => Math.min(m, x.requiere), Infinity);
  // 2.37: en el celular la lista se pliega en una barra para no tapar la hoja.
  const abierta = Boolean(app.ui.cicloPaleta);
  const elegido = sel ? circuloDe(sel) : null;
  return html`<aside class="cc-paleta ${abierta ? 'is-abierta' : ''}" aria-label="Lista de círculos">
    <button type="button" class="cc-paleta__barra" data-cc-paleta aria-expanded="${abierta}">
      <span>◯ Círculos</span>
      <span class="cc-paleta__sel">${elegido ? html`<span lang="und-Runr">${elegido.k}</span> ${elegido.nombre}` : html`<small class="muted">ninguno elegido</small>`}</span>
      <span aria-hidden="true">${abierta ? '▾' : '▴'}</span>
    </button>
    <div class="cc-paleta__lista">
    ${CICLO.grupos.filter((g) => dm || !g.soloDm).map((g) => html`<div class="cc-grupo">
      <h4>${g.nombre}</h4>
      <div class="cc-chips">${deGrupo(g).map((x) => html`<button type="button" class="cc-chip ${sel === x.id ? 'is-sel' : ''} ${sabeDe(character, saberes, x.id) === 'exito' ? 'is-sabido' : ''}" data-cc-circ="${x.id}" aria-pressed="${sel === x.id}" title="${titulo(x)}"><span class="cc-chip__k" lang="und-Runr">${x.k}</span><small>${x.nombre}</small></button>`)}</div>
    </div>`)}
    ${ocultos.length ? html`<p class="cc-oculto muted"><small>🔒 Hay ${ocultos.length} círculo${ocultos.length === 1 ? '' : 's'} más que todavía no ves. El próximo aparece cuando hayas descubierto ${proximo} diseño${proximo === 1 ? '' : 's'} (llevas ${descubiertos(saberes)}).</small></p>` : ''}
    <p class="muted"><small>Sin descripciones: descubre qué hace cada uno probando. Lo que un trazo bien hecho te enseña queda en «📘 Tu Guía».</small></p>
    </div>
  </aside>`;
}

function resultado(app, est, u) {
  const t = app.ui.cicloTiradas;
  const r = u.res;
  const icono = r.tipo === 'exito' ? '✅' : CICLO.fallos[r.tipo]?.icono ?? '⚪';
  const gs = grimoriosDe(app.state.character);
  const activo = grimorioN(app.state.character, est.activo) ?? gs.find((g) => libres(g) > 0) ?? gs[0];
  const resta = Math.round((app.ui.cicloEsperaHasta ?? 0) - Date.now());
  const espera = resta > 0;
  return html`${espera ? html`<p class="cc-espera" aria-hidden="true" data-espera="${Math.max(0, resta - 100)}">⚡ La energía recorre la hoja…</p>` : ''}<div class="cc-res ${u.exito ? 'is-ok' : 'is-ko'} ${espera ? 'is-espera' : ''}" ${espera ? `data-espera="${resta}"` : ''} role="status">
    <h4>${icono} Último intento (día ${u.dia})</h4>
    ${t?.partes ? html`${t.partes.map((p) => tiradaHtml(p, { titulo: `Trazar · ${p.nombre}` }))}${t.union ? tiradaHtml(t.union, { titulo: 'Unir el diagrama' }) : ''}` : t?.trazo ? tiradaHtml(t.trazo, { titulo: 'Trazar' }) : ''}
    ${t?.entender ? tiradaHtml(t.entender, { titulo: 'Entender el fallo' }) : ''}
    <p>${r.texto}</p>
    ${aprendidoHtml(u.aprendido)}
    <p class="muted"><small>Gasto: ${u.gasto}</small></p>
    ${u.anotado ? html`<p class="muted"><small>📖 Anotado.</small></p>` : html`<div class="cc-anotar">
      <label class="cc-campo">Nombre <input class="input input--sm" type="text" maxlength="80" data-cc-nombre placeholder="${u.exito ? 'Mi primer escudo' : 'Lo que intentaba'}"></label>
      <label class="cc-campo">Nota <input class="input input--sm" type="text" maxlength="400" data-cc-nota placeholder="¿Qué crees que pasó?"></label>
      <label class="cc-campo">En <select class="select select--sm" data-cc-en>${gs.map((g) => html`<option value="${g.n}" ${g.n === activo?.n ? 'selected' : ''} ${libres(g) > 0 ? '' : 'disabled'}>${g.nombre} (${libres(g)} libres)</option>`)}</select></label>
      <button type="button" class="btn btn--gold btn--sm" data-cc-anotar>📖 Anotar en ${u.exito ? 'Éxitos' : 'Fracasos'}</button>
      <button type="button" class="btn btn--ghost btn--sm" data-cc-descartar>Descartar</button>
    </div>`}
  </div>`;
}

// ── Grimorios ───────────────────────────────────────────────────────────

function vistaGrimorios(app, est) {
  const { character } = app.state;
  const gs = grimoriosDe(character);
  if (!gs.length) return html`<p class="card">No tienes grimorios.</p>`;
  app.ui.cicloVer = gs.find((g) => g.n === app.ui.cicloVer)?.n ?? est.activo ?? gs[0].n;
  const g = grimorioN(character, app.ui.cicloVer) ?? gs[0];
  const rep = repetidas(character).length;
  return html`<section class="card">
    <div class="row">
      <label class="cc-campo">Grimorio <select class="select select--sm" data-cc-ver>${gs.map((x) => html`<option value="${x.n}" ${x.n === g.n ? 'selected' : ''}>${x.nombre} (${x.paginas.length}/${PAGINAS})</option>`)}</select></label>
      ${g.n === est.activo ? html`<span class="badge">anotas aquí</span>` : html`<button type="button" class="btn btn--ghost btn--sm" data-cc-activo="${g.n}">Anotar aquí</button>`}
      ${rep ? html`<button type="button" class="btn btn--ghost btn--sm" data-cl-repetidas title="El mismo diseño anotado más de una vez en la misma sección, en cualquiera de tus grimorios: se queda el primero">🧹 Quitar ${rep} repetida${rep === 1 ? '' : 's'}</button>` : ''}
    </div>
    ${libroHtml(g, { seccion: app.ui.cicloSec ?? 'exito', idx: app.ui.cicloPag ?? 0, editable: true, accion: app.ui.cicloAccion ?? null, dm: esPersonajeDm(character), otros: gs.filter((x) => x.n !== g.n).map((x) => ({ n: x.n, nombre: x.nombre })), soportes: CICLO.soportes.map((s) => ({ id: s.id, nombre: s.nombre, ok: Boolean(s.sinObjeto) || objetoDe(character, s) >= 0 })), tinta: cantidadDe(character, TINTA) >= CICLO.grimorio.copiarTinta })}
  </section>`;
}

// ── Energizado ──────────────────────────────────────────────────────────

function energizar(el, app) {
  const svg = el.querySelector('.cc-svg--energia');
  const dib = app.ui.cicloDib;
  if (!svg || !dib) return;
  const orden = ordenEnergia(app.ui.cicloHoja, dib.nodos, dib.lanes);
  // 2.16: la hoja se llena en unos 5 s, sea cual sea su tamaño; al final, lo que estalla.
  const max = Math.max(1, ...[...orden.values()].filter((p) => p < 99));
  const por = Math.min(0.8, 4.4 / max);
  const va = (Date.now() - (app.ui.cicloAnimInicio ?? Date.now())) / 1000; // si se repintó en medio, sigue donde iba
  svg.style.setProperty('--boom', `${(max * por + 0.9 - va).toFixed(2)}s`);
  for (const x of svg.querySelectorAll('[data-n]')) {
    const paso = orden.get(Number(x.dataset.n)) ?? 3;
    x.style.setProperty('--d', paso >= 99 ? '9999s' : `${(paso * por - va).toFixed(2)}s`);
    x.style.setProperty('--r', `${Math.floor(Math.random() * 360)}deg`);
  }
  requestAnimationFrame(() => svg.classList.add('is-on'));
}

// ── Eventos ─────────────────────────────────────────────────────────────

function conectar(el, app, meta, pj) {
  const { character, sheet, ctx, pjId } = app.state;
  const rerender = () => app.render();
  const animar = (ms) => { app.ui.cicloAnimInicio = Date.now(); app.ui.cicloAnimFin = Date.now() + ms + 1500; };
  const cambiar = (nueva) => {
    app.ui.cicloUndo = [...(app.ui.cicloUndo ?? []), app.ui.cicloHoja].slice(-30);
    app.ui.cicloHoja = nueva;
    rerender();
  };

  const poner = (donde) => {
    const c = app.ui.cicloSel;
    if (!c) return;
    const hoja = app.ui.cicloHoja;
    let d = donde;
    if (circuloDe(c)?.clase === 'tema' && !hoja.base) d = { ruta: [], lugar: 'base' };
    if (c === 'mejora' && d.lugar !== 'mejora') d = { ruta: d.ruta, lugar: 'mejora' };
    if (c === 'canal') d = { ruta: [], lugar: 'canal' };
    if (ANILLOS.includes(c)) d = { ruta: [], lugar: c };
    const no = esPosicion(c) ? (lugarPermitido(hoja, d, c) ? '' : 'Ese círculo es el último nivel: no admite nada más.') : motivoNoCabe(hoja, d, c);
    if (no) return toast(no, { type: 'warning' });
    cambiar(colocar(hoja, c, d, { dir: app.ui.cicloDir }));
    return undefined;
  };

  async function hacerProbar() {
    const hoja = app.ui.cicloHoja;
    const est = cicloDe(character);
    const cost = costosDe(hoja);
    const b = bloqueoDe(app, cost.horas);
    if (b) return toast(b, { type: 'warning' });
    const j = app.horasHoy();
    const r = probar(character, sheet, { hoja, soporte: app.ui.cicloSoporte, energia: app.ui.cicloEnergia, perfil: pj, seed: `${pjId}:${ctx.dia}:${est.intentos}`, dia: ctx.dia, lugar: app.ui.cicloDonde ?? '' });
    if (r.error) return toast(r.error, { type: 'warning' });
    r.estado.hoja = hoja;
    r.estado.ultimo.dia = ctx.dia;
    const rec = aplicarRecompensa(r.character, {
      oficio: OFICIO, def: DEF, modo: 'probar', titulo: r.evaluacion.canon && r.exito ? r.evaluacion.canon.nombre : 'Probar un círculo', lugar: '',
      lotes: [], xp: r.xp, dano: r.dano, horas: r.horas, horasInicio: j.horas, dia: ctx.dia, hpMax: sheet.hp.max, estado: r.estado, notas: r.res.texto.slice(0, 380),
    });
    await app.commit(rec.character, [...rec.events, ...r.eventos]);
    app.sincronizarFranja();
    app.ui.cicloTiradas = r.tiradas;
    app.ui.cicloSel = null;
    app.ui.cicloFoco = null;
    // 2.16: siempre se ve cómo se llena la hoja (5–6 s) antes del resultado.
    animar(ESPERA_MS);
    app.ui.cicloEsperaHasta = Date.now() + ESPERA_MS;
    rerender();
    setTimeout(() => toast(r.exito ? '⭕ ¡Funciona!' : r.res.texto, { type: r.exito ? 'success' : 'info' }), ESPERA_MS);
    return undefined;
  }

  async function hacerAnotar() {
    const est = cicloDe(app.state.character);
    const u = est.ultimo;
    if (!u || u.anotado) return undefined;
    const n = Number(el.querySelector('[data-cc-en]')?.value) || est.activo;
    const c = structuredClone(app.state.character);
    const a = anotar(c, n, {
      tipo: u.exito ? 'exito' : 'fracaso', nombre: el.querySelector('[data-cc-nombre]')?.value ?? '', nota: el.querySelector('[data-cc-nota]')?.value ?? '',
      dia: u.dia, hoja: u.hoja, res: u.res, gasto: u.gasto,
    });
    if (a.error) return toast(a.error, { type: 'warning' });
    c.oficios.estado.ciclotecnia = { ...est, activo: n, ultimo: { ...u, anotado: true } };
    await app.commit(c, [], { publicar: false });
    rerender();
    toast(`📖 Anotado en el ${tituloGrimorio(c, n)}.`, { type: 'success' });
    return undefined;
  }

  async function guardarCiclo(c, msg) {
    await app.commit(c, [], { publicar: false });
    rerender();
    if (msg) toast(msg, { type: 'success' });
  }

  el.onchange = (ev) => {
    const t = ev.target;
    if (manejarCirculos(app, el, ev)) return;
    if (t.matches('[data-cc-soporte]')) { app.ui.cicloSoporte = t.value; rerender(); }
    if (t.matches('[data-cc-donde]')) { app.ui.cicloDonde = t.value; rerender(); }
    if (t.matches('[data-cc-energia]')) { app.ui.cicloEnergia = t.value; rerender(); }
    if (t.matches('[data-cc-canon-sel]')) app.ui.cicloCanon = t.value;
    if (t.matches('[data-cc-lugar]')) app.ui.cicloLugar = t.value;
    if (t.matches('[data-cc-dir]')) app.ui.cicloDir = t.value;
    if (t.matches('[data-cc-si]')) {
      const f = app.ui.cicloFoco;
      const k = t.dataset.ccSi;
      if (f?.[0] === 'enlace') cambiar(condicionar(app.ui.cicloHoja, f[1], { [k]: k === 'n' ? Number(t.value) : t.value }));
    }
    if (t.matches('[data-cc-ver]')) { app.ui.cicloVer = Number(t.value); app.ui.cicloPag = 0; rerender(); }
    if (t.matches('[data-cc-dg-cand]')) app.ui.cicloDgCand = t.value;
    if (t.matches('[data-cc-dg-ancla]')) app.ui.cicloDgAncla = t.value;
    if (t.matches('[data-cc-dg-union]')) app.ui.cicloDgUnion = t.value;
    if (t.matches('[data-cc-dg-reanclar]')) cambiar(reanclar(app.ui.cicloHoja, Number(t.dataset.ccDgReanclar), { ancla: anclaDeClave(t.value) }));
    if (t.matches('[data-cc-dg-reunion]')) cambiar(reanclar(app.ui.cicloHoja, Number(t.dataset.ccDgReunion), { union: t.value }));
  };
  el.onkeydown = (ev) => {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.closest('[data-cc-hueco],[data-cc-nodo],[data-cc-enlace]')) { ev.preventDefault(); ev.target.dispatchEvent(new MouseEvent('click', { bubbles: true })); }
  };
  el.onclick = (ev) => {
    const t = ev.target;
    if (manejarCirculos(app, el, ev)) return undefined;
    const tab = t.closest('[data-cc-tab]')?.dataset.ccTab;
    if (tab) { app.ui.cicloTab = tab; return rerender(); }
    const circ = t.closest('[data-cc-circ]')?.dataset.ccCirc;
    if (t.closest('[data-cc-paleta]')) { app.ui.cicloPaleta = !app.ui.cicloPaleta; return rerender(); }
    // Al elegir, la lista se pliega (en el celular) para que se vea la hoja.
    if (circ) { app.ui.cicloSel = app.ui.cicloSel === circ ? null : circ; app.ui.cicloDesde = null; app.ui.cicloPaleta = false; return rerender(); }
    const enl = t.closest('[data-cc-enlace]')?.dataset.ccEnlace;
    if (enl !== undefined && !app.ui.cicloSel) { const r = ['enlace', Number(enl)]; app.ui.cicloFoco = JSON.stringify(app.ui.cicloFoco) === JSON.stringify(r) ? null : r; return rerender(); }
    if (t.closest('[data-cc-quitar-enlace]')) { const f = app.ui.cicloFoco; app.ui.cicloFoco = null; return cambiar(desenlazar(app.ui.cicloHoja, f[1])); }
    const ir = t.closest('[data-cc-ir]')?.dataset.ccIr;
    if (ir) { const r = JSON.parse(ir); app.ui.cicloFoco = r.length ? r : null; return rerender(); }
    if (t.closest('[data-cc-ver-energia]')) { animar(ESPERA_MS); app.ui.cicloFoco = null; return rerender(); }
    if (t.closest('[data-cc-grande]')) { app.ui.cicloGrande = !app.ui.cicloGrande; return rerender(); }
    // 2.21: Diagramar.
    if (t.closest('[data-cc-diagramar]')) { app.ui.cicloDiag = !app.ui.cicloDiag; return rerender(); }
    if (t.closest('[data-cc-dg-hacer]')) {
      const hoja = app.ui.cicloHoja;
      const c = candidatosDiagrama(character, cicloDe(character).saberes, hoja).find((x) => x.key === app.ui.cicloDgCand && !x.motivo);
      const ancla = anclaDeClave(app.ui.cicloDgAncla);
      if (!c || !ancla) return toast('Elige qué círculo diagramar y dónde se apoya.', { type: 'warning' });
      const nueva = diagramar(hoja, c.hoja, { ancla, union: app.ui.cicloDgUnion, nombre: c.nombre });
      if (nueva === hoja) return toast('No encaja ahí.', { type: 'warning' });
      app.ui.cicloDiag = false;
      toast(`🔗 ${c.nombre} diagramado.`, { type: 'success' });
      return cambiar(nueva);
    }
    const dgQ = t.closest('[data-cc-dg-quitar]')?.dataset.ccDgQuitar;
    if (dgQ !== undefined) return cambiar(quitarDiagramado(app.ui.cicloHoja, Number(dgQ)));
    const dgM = t.closest('[data-cc-dg-mesa]')?.dataset.ccDgMesa;
    if (dgM !== undefined) {
      const d = app.ui.cicloHoja.diagrama?.[Number(dgM)];
      if (!d) return undefined;
      app.ui.cicloFoco = null;
      toast('📐 En la Mesa queda sólo ese círculo. «Deshacer» trae el diagrama de vuelta.', { type: 'info' });
      return cambiar(normalizarHoja(d.hoja));
    }
    const dis = t.closest('[data-cc-diseno]')?.dataset.ccDiseno;
    if (dis) {
      const tr = CICLO.canon.find((x) => x.id === dis);
      if (!tr || !conoceDiseno(character, cicloDe(character).saberes, dis)) return undefined;
      app.ui.cicloTab = 'mesa';
      app.ui.cicloFoco = null;
      app.ui.cicloSel = null;
      toast(`📐 ${tr.nombre} en la Mesa: pruébalo cuando quieras.`, { type: 'info' });
      return cambiar(normalizarHoja(tr.hoja));
    }
    if (t.closest('[data-cc-cxdesc]')) return cambiar(alternarConexiones(app.ui.cicloHoja));
    if (t.closest('[data-cc-canon]')) {
      const id = el.querySelector('[data-cc-canon-sel]')?.value ?? app.ui.cicloCanon;
      const tr = CICLO.canon.find((x) => x.id === id);
      if (!tr || !esPersonajeDm(character)) return undefined;
      app.ui.cicloCanon = id;
      app.ui.cicloFoco = null;
      app.ui.cicloSel = null;
      return cambiar(normalizarHoja(tr.hoja));
    }
    const hueco = t.closest('[data-cc-hueco]')?.dataset.ccHueco;
    if (hueco) return poner(JSON.parse(hueco));
    const nodo = t.closest('[data-cc-nodo]')?.dataset.ccNodo;
    if (nodo) {
      const ruta = JSON.parse(nodo);
      const sel = app.ui.cicloSel;
      const n = ruta.length ? enRuta(app.ui.cicloHoja, ruta) : null;
      if (sel && claseDe(sel) === 'carretera') {
        // Carretera: primero de dónde sale, después adónde llega.
        const id = ruta.length ? n?.id : 'base';
        if (!id) return undefined;
        if (!app.ui.cicloDesde || app.ui.cicloDesde === id) { app.ui.cicloDesde = app.ui.cicloDesde === id ? null : id; return rerender(); }
        const desde = app.ui.cicloDesde;
        app.ui.cicloDesde = null;
        return cambiar(enlazar(app.ui.cicloHoja, sel, desde, id));
      }
      if (!ruta.length) {
        // 2.36: sin nada elegido, tocar el base lo enfoca (sus «Quitar»).
        if (sel || !app.ui.cicloHoja.base) return undefined;
        app.ui.cicloFoco = null;
        app.ui.cicloFocoBase = !app.ui.cicloFocoBase;
        return rerender();
      }
      app.ui.cicloFocoBase = false;
      if (sel) {
        // Con un círculo elegido: va donde dice «Al tocar un círculo» (2.11: ningún círculo tiene lugar fijo).
        const pref = app.ui.cicloLugar ?? 'linea';
        const lugar = sel === 'mejora' ? 'mejora' : esPosicion(sel) ? 'dentro' : pref === 'centro' && n?.centro ? 'dentro' : pref;
        return poner({ ruta, lugar });
      }
      app.ui.cicloFoco = JSON.stringify(app.ui.cicloFoco) === nodo ? null : ruta;
      return rerender();
    }
    const mov = t.closest('[data-cc-mover]')?.dataset.ccMover;
    if (mov) {
      const f = app.ui.cicloFoco;
      const nueva = mover(app.ui.cicloHoja, f, Number(mov));
      if (nueva !== app.ui.cicloHoja) { app.ui.cicloFoco = [...f.slice(0, -1), f.at(-1) + Number(mov)]; cambiar(nueva); }
      return undefined;
    }
    if (t.closest('[data-cc-quitar]')) { const f = app.ui.cicloFoco; app.ui.cicloFoco = null; return cambiar(quitar(app.ui.cicloHoja, f)); }
    if (t.closest('[data-cc-sinmejora]')) return cambiar(quitarMejora(app.ui.cicloHoja, app.ui.cicloFoco));
    if (t.closest('[data-cc-basemejora]')) return cambiar(quitarMejora(app.ui.cicloHoja, []));
    if (t.closest('[data-cc-sincanal]')) return cambiar(quitarCanal(app.ui.cicloHoja));
    const sinA = t.closest('[data-cc-sinanillo]')?.dataset.ccSinanillo;
    if (sinA) return cambiar(quitarAnillo(app.ui.cicloHoja, sinA));
    const guia = t.closest('[data-cc-guia-comprar]')?.dataset.ccGuiaComprar;
    if (guia) {
      return bloquear(el, async () => {
        const r = comprarGuia(app.state.character, guia, { dia: ctx.dia });
        if (r.error) return toast(r.error, { type: 'warning' });
        await app.commit(r.character, r.eventos);
        rerender();
        toast(r.texto, { type: 'success' });
        return undefined;
      });
    }
    if (t.closest('[data-cc-soltar]')) { app.ui.cicloFoco = null; app.ui.cicloFocoBase = false; return rerender(); }
    if (t.closest('[data-cc-quitar-base]')) { app.ui.cicloFoco = null; app.ui.cicloFocoBase = false; return cambiar(hojaVacia()); }
    if (t.closest('[data-cc-deshacer]')) {
      const u = app.ui.cicloUndo ?? [];
      if (!u.length) return undefined;
      app.ui.cicloHoja = u.at(-1);
      app.ui.cicloUndo = u.slice(0, -1);
      app.ui.cicloFoco = null;
      return rerender();
    }
    if (t.closest('[data-cc-limpiar]')) { app.ui.cicloFoco = null; return cambiar(hojaVacia()); }
    if (t.closest('[data-cc-probar]')) return bloquear(el, hacerProbar);
    if (t.closest('[data-cc-anotar]')) return bloquear(el, hacerAnotar);
    if (t.closest('[data-cc-descartar]')) {
      const c = structuredClone(character);
      c.oficios.estado.ciclotecnia = { ...cicloDe(character), ultimo: null };
      return bloquear(el, () => guardarCiclo(c));
    }
    const act = t.closest('[data-cc-activo]')?.dataset.ccActivo;
    if (act) {
      const c = structuredClone(character);
      c.oficios.estado.ciclotecnia = { ...cicloDe(character), activo: Number(act) };
      return bloquear(el, () => guardarCiclo(c, `Anotarás en el ${tituloGrimorio(character, Number(act))}.`));
    }
    // El libro.
    const sec = t.closest('[data-cl-sec]')?.dataset.clSec;
    if (sec) { app.ui.cicloSec = sec; app.ui.cicloPag = 0; app.ui.cicloAccion = null; return rerender(); }
    const pag = t.closest('[data-cl-pag]')?.dataset.clPag;
    if (pag) { app.ui.cicloPag = Math.max(0, (app.ui.cicloPag ?? 0) + Number(pag)); app.ui.cicloAccion = null; return rerender(); }
    // 2.49: la Mesa de trabajo del grimorio (abre o cierra los campos de una opción).
    const accion = t.closest('[data-cl-accion]')?.dataset.clAccion;
    if (accion) { app.ui.cicloAccion = app.ui.cicloAccion === accion ? null : accion; return rerender(); }
    const g = app.ui.cicloVer;
    const guardar = t.closest('[data-cl-guardar]')?.dataset.clGuardar;
    if (guardar) {
      const c = structuredClone(character);
      editarPagina(c, g, guardar, { nombre: el.querySelector('[data-cl-nombre]')?.value ?? '', nota: el.querySelector('[data-cl-nota]')?.value ?? '' });
      app.ui.cicloAccion = null;
      return bloquear(el, () => guardarCiclo(c, 'Página guardada.'));
    }
    // 2.49: el DM escribe qué hace un diseño que nadie conocía.
    const efId = t.closest('[data-cl-efecto-guardar]')?.dataset.clEfectoGuardar;
    if (efId) {
      if (!esPersonajeDm(character)) return undefined;
      const c = structuredClone(character);
      const texto = el.querySelector('[data-cl-efecto]')?.value ?? '';
      editarPagina(c, g, efId, { efecto: texto });
      app.ui.cicloAccion = null;
      return bloquear(el, () => guardarCiclo(c, texto.trim() ? 'Efecto guardado: la página ya dice qué hace.' : 'Efecto borrado.'));
    }
    // 2.22: pasar una página de Éxitos a un soporte (sin tirada) → al inventario.
    const pasarId = t.closest('[data-cl-pasar]')?.dataset.clPasar;
    if (pasarId) {
      const pagina = grimorioN(character, g)?.paginas.find((x) => x.id === pasarId);
      const r = pasarASoporte(character, { pagina, soporte: el.querySelector('[data-cl-soporte]')?.value, lugar: el.querySelector('[data-cl-lugar]')?.value ?? '', dia: app.state.ctx?.dia ?? 0 });
      if (r.error) return toast(r.error, { type: 'warning' });
      return bloquear(el, async () => {
        await app.commit(r.character, [{ kind: 'oficio', text: `📜 Pasa «${r.item.circulo.nombre}» a ${r.sop.id === 'lugar' ? 'un lugar fijo' : r.sop.nombre.toLowerCase()} (${r.tinta} tinta).`, visibility: 'privado' }], { publicar: false });
        rerender();
        toast(`📜 «${r.item.name}» está en tu inventario.`, { type: 'success' });
      });
    }
    const quitarId = t.closest('[data-cl-quitar]')?.dataset.clQuitar;
    if (quitarId) {
      const p = grimorioN(character, g)?.paginas.find((x) => x.id === quitarId);
      if (!p) return undefined;
      return bloquear(el, async () => {
        const ok = await confirmDialog({ title: '🗑️ Quitar la página', message: `«${p.nombre || 'Sin nombre'}» se arranca del ${tituloGrimorio(character, g)} y se borra para siempre. ¿Seguro?`, confirmLabel: 'Quitar para siempre', danger: true });
        if (!ok) return undefined;
        const c = structuredClone(character);
        const r = quitarPagina(c, g, quitarId);
        if (r.error) return toast(r.error, { type: 'warning' });
        app.ui.cicloPag = Math.max(0, (app.ui.cicloPag ?? 0) - 1);
        return guardarCiclo(c, 'Página quitada.');
      });
    }
    if (t.closest('[data-cl-repetidas]')) {
      const rep = repetidas(character);
      if (!rep.length) return undefined;
      return bloquear(el, async () => {
        const ok = await confirmDialog({ title: '🧹 Quitar repetidas', message: `Hay ${rep.length} página${rep.length === 1 ? '' : 's'} con un diseño que ya tienes anotado en la misma sección (${rep.map((x) => `${tituloGrimorio(character, x.n)}: «${x.nombre || 'sin nombre'}»`).slice(0, 6).join(', ')}${rep.length > 6 ? '…' : ''}). Se queda la primera de cada una y las demás se borran para siempre.`, confirmLabel: 'Quitar repetidas', danger: true });
        if (!ok) return undefined;
        const c = structuredClone(character);
        const n = quitarRepetidas(c);
        app.ui.cicloPag = 0;
        return guardarCiclo(c, `${n} página${n === 1 ? '' : 's'} repetida${n === 1 ? '' : 's'} quitada${n === 1 ? '' : 's'}.`);
      });
    }
    const mesa = t.closest('[data-cl-mesa]')?.dataset.clMesa;
    if (mesa) {
      const p = grimorioN(character, g)?.paginas.find((x) => x.id === mesa);
      if (p) { app.ui.cicloUndo = [...(app.ui.cicloUndo ?? []), app.ui.cicloHoja]; app.ui.cicloHoja = normalizarHoja(p.hoja); app.ui.cicloTab = 'mesa'; app.ui.cicloFoco = null; }
      return rerender();
    }
    const mv = t.closest('[data-cl-mover]')?.dataset.clMover;
    const cp = t.closest('[data-cl-copiar]')?.dataset.clCopiar;
    if (mv || cp) {
      const a = Number(el.querySelector('[data-cl-destino]')?.value);
      const c = structuredClone(character);
      if (cp) {
        if (cantidadDe(c, TINTA) < CICLO.grimorio.copiarTinta) return toast(`Copiar gasta ${CICLO.grimorio.copiarTinta} de tinta arcana.`, { type: 'warning' });
      }
      const r = pasarPagina(c, { de: g, a, id: mv ?? cp, copiar: Boolean(cp) });
      if (r.error) return toast(r.error, { type: 'warning' });
      if (cp) {
        // La tinta de la copia.
        let falta = CICLO.grimorio.copiarTinta;
        for (let i = c.equipment.items.length - 1; i >= 0 && falta > 0; i -= 1) {
          const it = c.equipment.items[i];
          if (it.circulo || !(it.ref === TINTA.ref || new RegExp(TINTA.patron, 'i').test(it.name ?? ''))) continue;
          const usa = Math.min(Number(it.quantity) || 0, falta);
          falta -= usa;
          if ((Number(it.quantity) || 0) - usa > 0) it.quantity -= usa; else c.equipment.items.splice(i, 1);
        }
      }
      if (mv) app.ui.cicloPag = Math.max(0, (app.ui.cicloPag ?? 0) - 1);
      return bloquear(el, () => guardarCiclo(c, mv ? `Página movida al ${tituloGrimorio(character, a)}.` : `Página copiada al ${tituloGrimorio(character, a)}.`));
    }
    return undefined;
  };
}

