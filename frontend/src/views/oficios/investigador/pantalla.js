// Pantalla del Investigador (AgSt 1.81): elige dónde investigar hoy (una zona
// del piso en la Torre o un lugar del mundo), con qué habilidad, y tira una
// vez al día. Lo relevante va a la bandeja del DM; el diario guarda rumores,
// incidentes y lo que el DM decidió de cada hallazgo. La lógica está en
// domain/oficios/investigador.
import { html, setHtml } from '../../../ui/dom.js';
import { toast } from '../../../ui/feedback.js';
import { HORAS_MAX } from '../../../domain/oficios/core/estado.js';
import { aplicarRecompensa, guardarEstado } from '../../../domain/oficios/core/recompensas.js';
import { INVESTIGADOR as CFG, DEF_INVESTIGADOR as DEF, lugares } from '../../../domain/oficios/investigador/datos.js';
import { perfilInvestigador } from '../../../domain/oficios/investigador/perfil.js';
import { investigar, yaInvestigo, entradaDiario } from '../../../domain/oficios/investigador/investigar.js';
import { DIARIO_MAX } from '../../../domain/oficios/investigador/estado.js';
import { ESTADOS_HALLAZGO } from '../../../domain/shop/investigacion-dm.js';
import { pisoDe } from '../../../domain/lord100/atlas.js';
import { aplicarColores, gema, signo, horasTxt } from '../comun.js';
import { mostrarRecompensa } from '../recompensa.js';
import { trasRecompensa } from '../despues.js';
import { tarjetaComprador } from '../bolsas.js';
import { inspiracionUI, lineaInspiracion, tarjetaMaestria, especialidadUI, bloquear, esperar, animarTrabajo } from '../lateral.js';
import { textoBloqueo, avisoOficio } from '../actividad.js';

const OFICIO = 'investigador';
const BANDAS = {
  incidente: 'Un 1 natural: algo sale mal.',
  fallo: 'Un día sin suerte.',
  exito: 'Algo encuentras.',
  relevante: '¡Un hallazgo relevante!',
};

function pisoActual(app) {
  const max = app.state.ctx.pisoMax;
  if (!max) return null;
  // 2.30: el piso donde está el PJ (el mismo para todos los oficios y la Tienda).
  const p = Math.trunc(Number(app.state.ctx.piso) || max);
  return Math.max(1, Math.min(max, p));
}

const estadoDe = (character) => character.oficios?.estado?.[OFICIO] ?? { ultimoDia: 0, diario: [] };

export function renderPantalla(el, app, meta) {
  const { character, sheet, ctx } = app.state;
  const pj = perfilInvestigador(character, sheet);
  const practica = !ctx.puede || app.ui[`practica-${OFICIO}`] === true;
  const piso = pisoActual(app);
  const lista = lugares(piso);
  const lugar = lista.find((l) => l.id === app.ui[`lugar-${OFICIO}`]) ?? lista[0];
  const hab = pj.habilidades[app.ui[`hab-${OFICIO}`]] ? app.ui[`hab-${OFICIO}`] : pj.mejor;
  const est = estadoDe(character);
  const bloqueo = bloqueoDe(app, pj, practica);

  setHtml(el, html`
    <div class="min-layout">
      <div class="min-main">
        <div class="min-nav">
          <button type="button" class="btn btn--ghost btn--sm" data-f="volver-lobby">← Todos los oficios</button>
          <h2 class="min-title">${meta.icono} ${meta.nombre}</h2>
          <button type="button" class="btn btn--ghost btn--sm" data-guia="${OFICIO}">📖 Guía</button>
          <button type="button" class="chip-toggle ${practica ? 'is-on' : ''}" data-f="practica" ${!ctx.puede ? 'disabled' : ''} title="La práctica no da hallazgos ni maestría, pero tampoco cuesta horas ni el día.">🎯 Práctica</button>
        </div>
        ${piso ? html`<section class="card faena-piso"><p><b>🗼 Piso ${piso} · ${pisoDe(piso)?.nombre ?? ''}</b>
          ${ctx.pisoMax > 1 ? html` <label class="faena-piso__sel">Investigas en el piso <select class="select select--sm" data-piso-i>${Array.from({ length: ctx.pisoMax }, (_, i) => html`<option value="${i + 1}" ${i + 1 === piso ? 'selected' : ''}>${i + 1}</option>`)}</select></label>` : ''}</p>
          <p class="muted"><small>Investigas en una zona del piso. La dificultad y lo que encuentras dependen de lo alto que está.</small></p></section>` : ''}
        <div class="min-surface">
          <ol class="min-shaft faena-zonas" aria-label="Lugares">
            ${lista.map((l) => html`<li><button type="button" class="min-stratum ${l.id === lugar.id ? 'is-sel' : ''}" data-lugar="${l.id}" aria-pressed="${l.id === lugar.id}">
              <span class="min-stratum__n">${piso ? '🔎' : l.id}</span>
              <span class="min-stratum__body"><b>${l.nombre}</b><small>CD ${l.cd}</small></span></button></li>`)}
          </ol>
          <div class="min-work">
            ${avisoOficio(app, bloqueo)}
            <div class="card min-floor-card">
              <header><h3>${lugar.nombre} <small class="muted">· CD ${lugar.cd}</small></h3>${lugar.texto ? html`<p class="muted">${lugar.texto}</p>` : ''}</header>
              <p class="muted"><small>Lo que suele aparecer:</small></p>
              <div class="fish-species">${lugar.lista.map(([id]) => { const r = DEF.recurso(id); return html`<span class="fish-sp" title="${r.texto}">${gema(r.color, r.brillo, { size: 22 })} ${r.nombre} <small>${r.precio} PO</small></span>`; })}</div>
              <div class="ofi-seg inv-hab" role="radiogroup" aria-label="Habilidad">
                ${Object.values(pj.habilidades).map((h) => html`<button type="button" role="radio" data-hab="${h.id}" aria-checked="${h.id === hab}" title="${h.texto}">${h.icono} ${h.nombre} <small>${signo(h.valor)}${h.ventaja ? ` · ventaja (${h.objeto.toLowerCase()})` : ''}</small></button>`)}
              </div>
              <p class="muted"><small>Una tirada al día: d20 ${signo(pj.habilidades[hab].valor)} contra CD ${lugar.cd}${pj.habilidades[hab].ventaja ? ', con ventaja' : ` (con ${pj.habilidades[hab].objeto.toLowerCase()} irías con ventaja)`}. Gasta ${horasTxt(CFG.horas)} de tu jornada.</small></p>
              <ul class="inv-tabla muted">
                <li><small>✔️ Éxito: chatarra o curiosidades que se venden, o un rumor (puede ser falso).</small></li>
                <li><small>⭐ Éxito por 5 o más (a veces) o 20 natural: algo relevante — un mapa, un material raro, una entrada o una pista. Lo decide el DM.</small></li>
                <li><small>⚠️ 1 natural: una trampa vieja o un mal día.</small></li>
              </ul>
              <div class="min-rapid__run" data-run><button type="button" class="btn btn--gold btn--lg" data-f="investigar" ${bloqueo ? 'disabled' : ''}>🔎 ${CFG.verbo.trabajar} (${horasTxt(CFG.horas)})</button></div>
            </div>
            ${diario(app, est)}
          </div>
        </div>
      </div>
      <aside class="min-side">${lateral(app, pj)}</aside>
    </div>`);
  aplicarColores(el);
  for (const f of el.querySelectorAll('.ofi-bar__fill[data-i]')) f.style.width = `${f.dataset.i}%`;
  conectar(el, app, meta, { pj, practica, piso, lugar, hab });
}

function bloqueoDe(app, pj, practica) {
  if (practica) return '';
  const { character, ctx } = app.state;
  if (pj.hp.actual <= 0) return 'Sin puntos de golpe no puedes investigar: descansa primero (o practica).';
  if (app.actividadEnCurso()) return textoBloqueo(app);
  if (yaInvestigo(character, ctx.dia)) return 'Hoy ya investigaste: vuelve mañana (🌙 pasa el día arriba). Mientras tanto, puedes practicar.';
  if (app.horasHoy().horas + CFG.horas > HORAS_MAX) return `Hoy no te quedan ${horasTxt(CFG.horas)} libres: vuelve mañana.`;
  return '';
}

/** El diario: rumores, incidentes y hallazgos (con lo que decidió el DM). */
function diario(app, est) {
  const hall = new Map((app.state.ctx.investigacion ?? []).map((x) => [x.id, x]));
  if (!est.diario?.length) return html`<section class="card inv-diario"><h4>📓 Diario de investigación</h4><p class="muted">Todavía nada. Lo que oigas y encuentres quedará aquí.</p></section>`;
  return html`<section class="card inv-diario"><h4>📓 Diario de investigación</h4>
    <ul>${est.diario.map((d) => {
      const w = d.solicitud ? hall.get(d.solicitud) : null;
      const e = w ? ESTADOS_HALLAZGO[w.estado] : null;
      return html`<li class="inv-diario__item inv-diario__item--${d.tipo}">
        <p><span aria-hidden="true">${d.icono}</span> <b>${d.titulo}</b> <small class="muted">· día ${d.dia}${d.lugar ? ` · ${d.lugar}` : ''}</small></p>
        <p><small>${d.texto}</small></p>
        ${d.tipo === 'relevante' ? (w ? html`<p class="inv-dm inv-dm--${w.estado}"><small>${e.icono} <b>${e.nombre}</b>${w.nota ? html` · DM: «${w.nota}»` : ''}</small></p>`
          : html`<p class="ofi-warn"><small>📨 ${d.enviado ? 'Enviado al DM (todavía no se ve la respuesta).' : 'No llegó a la bandeja del DM.'}</small> <button type="button" class="btn btn--ghost btn--sm" data-reenviar="${d.id}">📨 ${d.enviado ? 'Volver a enviar' : 'Enviar al DM'}</button></p>`) : ''}
      </li>`;
    })}</ul>
    <p class="muted"><small>Se guardan las últimas ${DIARIO_MAX} entradas. Los rumores pueden ser falsos; los hallazgos los confirma el DM.</small></p></section>`;
}

function lateral(app, pj) {
  return html`
    <section class="card min-miner-card">
      <h3>🔎 ${pj.nombre}</h3>
      <dl class="ofi-dl">
        ${Object.values(pj.habilidades).map((h) => html`<dt>${h.icono} ${h.nombre}</dt><dd>${signo(h.valor)}${h.ventaja ? ` · ventaja (${h.objeto.toLowerCase()})` : ''}</dd>`)}
      </dl>
      <p class="muted"><small>Tu habilidad de la ficha${pj.rango.bono ? ` + maestría ${signo(pj.rango.bono)}` : ''}${pj.efectos.bono ? ` + ${signo(pj.efectos.bono)} (especialidad o raza)` : ''}. La lupa da ventaja en Investigación y el catalejo en Percepción.</small></p>
      ${pj.afinidades.length ? html`<div class="min-aff">${pj.afinidades.map((a) => html`<p><span class="badge badge--accent">${a.nombre}</span> <small class="muted">${a.texto}</small></p>`)}</div>` : ''}
    </section>
    ${lineaInspiracion(app.state.character)}
    ${tarjetaMaestria(app, OFICIO, pj, CFG.especialidades)}
    ${tarjetaComprador(app, OFICIO, { compacta: true })}
    <p class="muted min-unit"><small>📦 ${CFG.unidad.nota}</small></p>`;
}

function conectar(el, app, meta, { pj, practica, piso, lugar, hab }) {
  const { character, sheet, ctx, pjId } = app.state;
  // Siempre la vista viva: tras un commit, la pantalla se vuelve a montar en otro elemento (AgSt 1.96).
  const rerender = () => app.render();

  /** Manda un hallazgo del diario a la bandeja del DM y lo marca como enviado. */
  async function enviar(c, entrada) {
    const res = await app.service.investigacionEnviar(pjId, { id: entrada.id, dia: entrada.dia, lugar: entrada.lugar, clase: entrada.clase, titulo: entrada.titulo, texto: entrada.texto });
    if (res.error) { toast(`No se pudo enviar al DM: ${res.error} Puedes reintentarlo desde el diario.`, { type: 'warning' }); return c; }
    ctx.investigacion = res.investigacion;
    const e = estadoDe(c);
    const diarioNuevo = e.diario.map((d) => (d.id === entrada.id ? { ...d, enviado: true, solicitud: entrada.id } : d));
    const c2 = guardarEstado(c, OFICIO, { ...e, diario: diarioNuevo });
    await app.commit(c2, [], { publicar: false });
    return c2;
  }

  async function dia() {
    const j = app.horasHoy();
    const seed = practica ? `practica:${Date.now()}` : `${pjId}:${ctx.dia}:${OFICIO}:${lugar.id}`;
    const r = investigar({ pj, habilidad: hab, lugar, seed, practica });
    animarTrabajo(el.querySelector('[data-run]'), 'Investigando…', meta.icono);
    await esperar(1200);
    const sitio = piso ? `Piso ${piso} · ${lugar.nombre}` : lugar.nombre;
    const est = estadoDe(character);
    const entrada = practica ? null : entradaDiario(r, { dia: ctx.dia, lugar: sitio, id: `inv-${pjId}-${ctx.dia}`.slice(0, 100) });
    const titulo = `${CFG.verbo.jornada} · ${lugar.nombre.toLowerCase()}`;
    const rec = aplicarRecompensa(character, {
      inspUsada: r.inspUsada, oficio: OFICIO, def: DEF, rangoExtra: pj.rangoExtra, modo: 'dia', titulo, lugar: sitio,
      lotes: r.lotes, xp: r.xp, dano: r.dano, horas: CFG.horas, horasInicio: j.horas, dia: ctx.dia, hpMax: sheet.hp.max, practica,
      estado: { ultimoDia: ctx.dia, diario: (entrada ? [entrada, ...est.diario] : est.diario).slice(0, DIARIO_MAX) },
      notas: r.eventos.map((x) => x.texto).join(' '),
    });
    if (practica) rerender();
    else {
      await app.commit(rec.character, rec.events);
      app.sincronizarFranja();
      if (entrada?.tipo === 'relevante') await enviar(rec.character, entrada);
    }
    const ir = await mostrarRecompensa({
      resumen: rec.resumen, def: DEF, oficio: meta, titulo, subtitulo: `${horasTxt(CFG.horas)}. ${BANDAS[r.banda]}`,
      tono: r.banda === 'incidente' ? 'malo' : 'bueno', tirada: r.tirada, tiradaTitulo: `Tirada de ${pj.habilidades[hab].nombre}`, eventos: r.eventos,
    });
    return trasRecompensa(app, OFICIO, ir, rec.resumen);
  }

  el.onclick = async (ev) => {
    const t = ev.target;
    const l = t.closest('[data-lugar]')?.dataset.lugar;
    if (l) { app.ui[`lugar-${OFICIO}`] = l; return rerender(); }
    const h = t.closest('[data-hab]')?.dataset.hab;
    if (h) { app.ui[`hab-${OFICIO}`] = h; return rerender(); }
    const esp = t.closest('[data-especialidad]')?.dataset.especialidad;
    if (esp) return especialidadUI(app, OFICIO, meta, CFG.especialidades, esp, pj.rangoExtra);
    if (t.closest('[data-inspiracion]')) return inspiracionUI(app);
    const re = t.closest('[data-reenviar]')?.dataset.reenviar;
    if (re) {
      const entrada = estadoDe(character).diario.find((d) => d.id === re);
      if (entrada) return bloquear(el, async () => { const c = await enviar(character, entrada); if (c !== character) toast('Enviado a la bandeja del DM.', { type: 'success' }); });
      return undefined;
    }
    const m = t.closest('[data-f]')?.dataset.f;
    if (!m) return undefined;
    if (m === 'volver-lobby') return app.irA({ oficio: null });
    if (m === 'practica') { app.ui[`practica-${OFICIO}`] = !practica; return rerender(); }
    if (m === 'investigar') return bloquear(el, dia);
    return undefined;
  };
  el.onchange = (ev) => {
    if (ev.target.matches('[data-piso-i]')) { app.ui[`lugar-${OFICIO}`] = null; app.irAPiso(Number(ev.target.value)); }
  };
}
