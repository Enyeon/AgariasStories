// Pantalla común de los oficios de faena (Leñador, Cantera, Alfarería):
// las seis zonas (bosques, canteras, obras), «Tarea a mano» (1 hora, con
// técnica y lectura) y la jornada (varias horas, una tirada). La lógica está
// en domain/oficios/faena; aquí sólo se pinta y se guarda.
import { html, setHtml } from '../../../ui/dom.js';
import { formatCp } from '../../../domain/money.js';
import { toast } from '../../../ui/feedback.js';
import { HORAS_DIA, HORAS_MAX } from '../../../domain/oficios/core/estado.js';
import { aplicarRecompensa, guardarEstado } from '../../../domain/oficios/core/recompensas.js';
import { dados } from '../../../domain/oficios/core/dados.js';
import { perfilFaena, herramientasRotas } from '../../../domain/oficios/faena/perfil.js';
import { trabajar, estimacion, objetivoDe, pctBuscado } from '../../../domain/oficios/faena/trabajo.js';
import { planInsumos, gastarInsumos } from '../../../domain/oficios/faena/insumos.js';
import { pisoDe, recursosDePiso } from '../../../domain/lord100/atlas.js';
import { troncosDisponibles, pctTexto } from '../../../domain/oficios/faena/troncos.js';
import { estadoPiso } from '../../../domain/lord100/torre.js';
import { bloqueoPorEvento, eventoDePiso } from '../../../domain/lord100/eventos.js';
import { aplicarColores, gema, lote, signo, tirada as tiradaHtml, horasTxt } from '../comun.js';
import { mostrarRecompensa } from '../recompensa.js';
import { trasRecompensa } from '../despues.js';
import { tarjetaComprador } from '../bolsas.js';
import { inspiracionUI, tarjetaHerramienta, tarjetaMaestria, especialidadUI, repararUI, repararConjuroUI, bloquear, esperar, animarTrabajo } from '../lateral.js';
import { textoBloqueo, avisoOficio } from '../actividad.js';
import { DEFS } from '../registro.js';

const BANDAS_TXT = {
  incidente: 'Un 1 natural: algo sale mal.',
  grave: 'Mala jornada.',
  fallo: 'Jornada floja, pero algo sacas.',
  exito: 'Buena jornada.',
  fina: 'Jornada excelente: piezas de calidad.',
  hallazgo: '¡Un hallazgo!',
};

/** Piso de Lord 100 donde trabaja el PJ (elegido hasta el alcanzado) o null. */
function pisoActual(app) {
  const max = app.state.ctx.pisoMax;
  if (!max) return null;
  // 2.30: el piso donde está el PJ (el mismo para todos los oficios y la Tienda).
  const p = Math.trunc(Number(app.state.ctx.piso) || max);
  return Math.max(1, Math.min(max, p));
}

export function renderFaena(el, app, meta, oficio) {
  const def = DEFS[oficio];
  const cfg = def.cfg;
  const { character, sheet, ctx } = app.state;
  const pj = perfilFaena(character, sheet, cfg);
  const est = character.oficios?.estado?.[oficio] ?? {};
  const practica = !ctx.puede || app.ui[`practica-${oficio}`] === true;
  const sel = def.zona(app.ui[`zona-${oficio}`]) ?? cfg.zonas[0];
  const modo = app.ui[`modo-${oficio}`] ?? 'tarea';
  const tecnica = cfg.tecnicas[app.ui[`tecnica-${oficio}`]] ? app.ui[`tecnica-${oficio}`] : 'normal';
  const piso = pisoActual(app);

  setHtml(el, html`
    <div class="min-layout">
      <div class="min-main">
        <div class="min-nav">
          <button type="button" class="btn btn--ghost btn--sm" data-f="volver-lobby">← Todos los oficios</button>
          <h2 class="min-title">${meta.icono} ${meta.nombre}</h2>
          <button type="button" class="btn btn--ghost btn--sm" data-guia="${oficio}">📖 Guía</button>
          ${cfg.insumos?.length ? html`<button type="button" class="btn btn--ghost btn--sm" data-libro title="Materiales que vienen de otros oficios">📖 Materiales</button>` : ''}
          <button type="button" class="chip-toggle ${practica ? 'is-on' : ''}" data-f="practica" ${!ctx.puede ? 'disabled' : ''} title="La práctica no da botín ni maestría, pero tampoco cuesta horas, PG ni dinero.">🎯 Práctica</button>
        </div>
        ${piso ? bannerPiso(app, cfg, piso) : ''}
        <div class="min-surface">
          <ol class="min-shaft faena-zonas" aria-label="${cfg.verbo.zonas}">
            ${cfg.zonas.map((z) => html`<li><button type="button" class="min-stratum ${z.id === sel.id ? 'is-sel' : ''}" data-zona-f="${z.id}" aria-pressed="${z.id === sel.id}">
              <span class="min-stratum__n">${z.id}</span>
              <span class="min-stratum__body"><b>${z.nombre}</b>
                <small>CD ${z.cd}${z.n > pj.herramienta.dureza ? ` · ⚠️ tu ${pj.herramienta.nombre.toLowerCase()} no da para más` : ''}</small>
                <span class="min-stratum__ores">${z.lista.map(([id]) => html`<i data-c="${def.recurso(id)?.brillo}" title="${def.nombreDe(id)}"></i>`)}</span>
              </span></button></li>`)}
          </ol>
          <div class="min-work">
            <div class="ofi-seg" role="tablist" aria-label="Modo">
              <button type="button" role="tab" data-modo-f="tarea" aria-selected="${modo === 'tarea'}">✋ ${cfg.verbo.tarea} <small>1 hora</small></button>
              <button type="button" role="tab" data-modo-f="jornada" aria-selected="${modo === 'jornada'}">⏱️ ${cfg.verbo.jornada} <small>varias horas</small></button>
            </div>
            ${avisoOficio(app, bloqueo(app, pj, practica, piso, oficio))}
            <div class="card min-floor-card">
              <header><h3>${sel.nombre} <small class="muted">· ${cfg.verbo.zona} ${sel.id} · CD ${sel.cd}</small></h3><p class="muted">${sel.texto}</p></header>
              <div class="fish-species">${sel.lista.map(([id]) => { const r = def.recurso(id); return html`<span class="fish-sp" title="${r.precio} PO por ${cfg.unidad.singular} Común">${gema(r.color, r.brillo, { size: 22 })} ${r.nombre} <small>${r.precio} PO</small></span>`; })}</div>
              ${troncosZona(app, cfg, def, sel, piso)}
              ${objetivoHtml(app, cfg, def, sel, piso, oficio)}
              ${tecnicas(cfg, tecnica, oficio)}
              ${modo === 'tarea' ? panelTarea(app, cfg, pj, sel, est, practica, oficio, piso) : panelJornada(app, def, pj, sel, practica, tecnica, oficio, piso)}
            </div>
            ${app.ui[`ultima-${oficio}`] ? ultimaTarea(app.ui[`ultima-${oficio}`], def) : ''}
          </div>
        </div>
      </div>
      <aside class="min-side">${lateral(app, cfg, pj, oficio)}</aside>
    </div>`);
  aplicarColores(el);
  for (const f of el.querySelectorAll('.ofi-bar__fill[data-i]')) f.style.width = `${f.dataset.i}%`;
  conectar(el, app, meta, { def, cfg, pj, est, practica, oficio, tecnica, piso });
}

function bloqueo(app, pj, practica, piso = null, oficio = null) {
  const j = app.horasHoy();
  // 2.68: un evento del piso (el Piso Muerto) puede impedir el oficio, también la práctica.
  const ev = bloqueoPorEvento(app.state.ctx.torre?.lord100, piso, oficio);
  if (ev) return ev;
  const otra = !practica && app.actividadEnCurso();
  if (!practica && pj.hp.actual <= 0) return 'Sin puntos de golpe no puedes trabajar: descansa primero (o practica).';
  if (otra) return textoBloqueo(app);
  if (!practica && j.horas >= HORAS_MAX) return 'Hoy ya no te quedan fuerzas: pasa el día (🌙 arriba) o vuelve mañana.';
  return '';
}

/** Explotación del piso (Lord 100) con el estado que trae el contexto, o null fuera de la Torre. */
function explotacionDe(app, piso) {
  const t = app.state.ctx.torre;
  if (!piso || !t) return null;
  const e = estadoPiso({ lord100: t.lord100, day: app.state.ctx.dia }, piso);
  return { ie: e.ie, nombre: e.estado.nombre, icono: e.estado.icono, produccion: e.produccion, perdidos: e.perdidos, confianza: e.confianzaNivel };
}

/** Aviso del evento del piso (2.68). */
function eventoBanner(app, piso) {
  const ev = eventoDePiso(app.state.ctx.torre?.lord100, piso);
  return ev ? html`<p class="ofi-warn"><b>${ev.icono} ${ev.nombre}.</b> ${ev.texto}</p>` : '';
}

function bannerPiso(app, cfg, piso) {
  const p = pisoDe(piso);
  const ex = explotacionDe(app, piso);
  const max = app.state.ctx.pisoMax;
  const rec = recursosDePiso(piso, cfg.lord100);
  return html`<section class="card faena-piso">
    <p><b>🗼 Piso ${piso} · ${p?.nombre ?? ''}</b> <button type="button" class="btn btn--ghost btn--sm" data-atlas>Ver ficha</button>
      ${max > 1 ? html` <label class="faena-piso__sel">Trabajas en el piso <select class="select select--sm" data-piso-f>${Array.from({ length: max }, (_, i) => html`<option value="${i + 1}" ${i + 1 === piso ? 'selected' : ''}>${i + 1}</option>`)}</select></label>` : ''}</p>
    ${eventoBanner(app, piso)}
    ${ex ? html`<p class="faena-piso__estado"><small title="Explotación del piso: cuanto más se explota, menos da. Talar o extraer a destajo y sacar el recurso único suben la presión.">${ex.icono} ${ex.nombre} (IE ${ex.ie}) · producción ${Math.round(ex.produccion * 100)} %</small> <small title="Confianza de la gente del piso">${ex.confianza.icono} Confianza ${ex.confianza.nombre.toLowerCase()}</small></p>` : ''}
    ${rec.length ? html`<p class="muted"><small>Aquí también sacas: ${rec.map((x) => `${x.nombre}${x.nivel === 'unico' ? (ex?.perdidos.includes(x.nombre) ? ' (perdido para siempre)' : ex?.ie >= 3 ? ' (agotado: no aparece con IE 3 o más)' : ' ✨ (único: sólo con un hallazgo)') : x.nivel === 'escaso' ? ' (escaso)' : ''}`).join(' · ')}.</small></p>`
      : html`<p class="muted"><small>Este piso no tiene recursos propios para este oficio: trabajas con lo de siempre.</small></p>`}
  </section>`;
}

/** Troncos especiales que pueden salir en esta zona (y este piso). */
function troncosZona(app, cfg, def, zona, piso) {
  if (!cfg.troncos) return '';
  const lista = troncosDisponibles(cfg, { zona, piso, lord100: app.state.ctx.torre?.lord100 });
  if (!lista.length) return html`<p class="muted faena-troncos"><small>🌲 Troncos especiales: ${piso ? 'ninguno en este piso para esta zona.' : 'adéntrate más en el bosque para encontrarlos.'}</small></p>`;
  return html`<details class="faena-troncos"><summary><small>🌲 Troncos especiales posibles aquí (${lista.length})</small></summary>
    <ul>${lista.map((t) => { const r = def.recurso(t.recurso); return html`<li><small>${gema(r.color, r.brillo, { size: 14 })} <b>${r.nombre}</b> · ${pctTexto(t.pct)} por tala${t.haces > 1 ? ` · ${t.haces} haces` : ''} · ${r.precio} PO${r.texto ? html` <span class="muted">· ${r.texto}</span>` : ''}</small></li>`; })}</ul>
    <p class="muted"><small>Se tira una vez por tala con éxito (el doble de probabilidad con un hallazgo). ${piso ? 'En la Torre dependen del piso; el DM puede abrir o cerrar cada tronco.' : 'Fuera de la Torre son troncos raros de ver.'}</small></p>
  </details>`;
}

/** 2.51 (Leñador): qué talar. → el objetivo vigente para la zona y el piso. */
function objetivoActual(app, cfg, zona, piso, oficio) {
  const troncos = cfg.troncos ? troncosDisponibles(cfg, { zona, piso, lord100: app.state.ctx.torre?.lord100 }) : [];
  return { troncos, obj: objetivoDe(cfg, zona, app.ui[`objetivo-${oficio}`], troncos) };
}

function objetivoHtml(app, cfg, def, zona, piso, oficio) {
  if (!cfg.objetivo) return '';
  const { troncos, obj } = objetivoActual(app, cfg, zona, piso, oficio);
  const sel = obj ? (obj.tipo === 'madera' ? obj.id : obj.tronco.recurso) : '';
  const o = cfg.objetivo;
  const texto = !obj ? 'Talas lo que vaya saliendo en este bosque.'
    : obj.tipo === 'madera' ? `Buscas ${def.nombreDe(obj.id).toLowerCase()}: sale en ${o.madera.pct} de cada 100 unidades; el resto, lo que dé el bosque.`
      : `Buscas ${def.nombreDe(obj.tronco.recurso).toLowerCase()}: CD +${o.raro.cd}, la tala rinde la mitad, y lo encuentras en el ${pctTexto(pctBuscado(cfg, obj.tronco))} de las talas con éxito (en vez del ${pctTexto(obj.tronco.pct)}).`;
  return html`<div class="faena-objetivo">
    <label class="faena-objetivo__sel">🎯 Qué talar <select class="select select--sm" data-objetivo-f>
      <option value="" ${sel ? '' : 'selected'}>Lo que salga</option>
      <optgroup label="Maderas de este bosque">${zona.lista.map(([id]) => html`<option value="${id}" ${id === sel ? 'selected' : ''}>${def.nombreDe(id)}</option>`)}</optgroup>
      ${troncos.length ? html`<optgroup label="🌲 Árboles raros${piso ? ` del piso ${piso}` : ''}">${troncos.map((t) => html`<option value="${t.recurso}" ${t.recurso === sel ? 'selected' : ''}>${def.nombreDe(t.recurso)} · ${pctTexto(pctBuscado(cfg, t))}</option>`)}</optgroup>` : ''}
    </select></label>
    <small class="muted">${texto}${!troncos.length ? ` ${piso ? 'En este piso no crece ningún árbol raro para este bosque.' : 'Los árboles raros aparecen más adentro del bosque.'}` : ''}</small>
  </div>`;
}

function tecnicas(cfg, tecnica, oficio) {
  return html`<div class="faena-tec" role="group" aria-label="Técnica">${Object.entries(cfg.tecnicas).map(([id, t]) => html`<button type="button" class="chip-btn ${id === tecnica ? 'is-on' : ''}" data-tecnica-f="${id}" aria-pressed="${id === tecnica}" title="${t.texto}">${t.nombre}</button>`)}
    <small class="muted">${cfg.tecnicas[tecnica].texto}</small><span data-o="${oficio}" hidden></span></div>`;
}

function insumosHtml(app, cfg, h, practica) {
  if (!cfg.insumos?.length) return '';
  if (practica) return html`<p class="muted"><small>En práctica no se gastan insumos.</small></p>`;
  const plan = planInsumos(app.state.character, cfg, h);
  return html`<p class="faena-insumos"><small>🧺 Gasta: ${cfg.insumos.map((ins) => {
    const usa = plan.usos.filter((u) => u.insumo === ins.id).reduce((t, u) => t + u.n, 0);
    const falta = plan.faltan.find((f) => f.insumo === ins.id);
    return `${ins.porHora * h} de ${ins.nombre.toLowerCase()} (${usa ? `${usa} de tus bolsas` : ''}${usa && falta ? ' + ' : ''}${falta ? `${falta.n} comprad${falta.n === 1 ? 'o' : 'os'}: ${formatCp(falta.cp)}` : ''})`;
  }).join(' · ')}</small></p>`;
}

function panelTarea(app, cfg, pj, z, est, practica, oficio, piso) {
  const j = app.horasHoy();
  const cd = z.cd + (objetivoActual(app, cfg, z, piso, oficio).obj?.tipo === 'raro' ? cfg.objetivo.raro.cd : 0);
  const leido = app.ui[`leido-${oficio}`] === true;
  return html`<div class="min-prospect">
    <div>
      <p><b>✋ ${cfg.verbo.tarea}</b> <small class="muted">(1 hora)</small></p>
      <p class="muted"><small>d20 ${signo(pj.B)} contra CD ${cd}${pj.efectos.ventaja ? ' · con ventaja (tu raza)' : ''}${est.lectura ? ' · ✅ con ventaja (lo leíste)' : ''}. ${practica ? 'Práctica: sin consecuencias.' : `Te quedan ${Math.max(0, HORAS_MAX - j.horas)} h hoy.`}</small></p>
      ${insumosHtml(app, cfg, 1, practica)}
    </div>
    <div class="row">
      <button type="button" class="btn btn--ghost" data-f="leer" ${est.lectura || leido ? 'disabled' : ''} title="${cfg.pericia.texto}: ${pj.pericia.fuente} ${signo(pj.pericia.valor)} contra CD ${z.cd}. Si aciertas, la próxima tarea va con ventaja. No gasta horas.">🔍 ${cfg.pericia.texto}</button>
      <button type="button" class="btn btn--gold" data-f="tarea" ${bloqueo(app, pj, practica, piso, oficio) || (!practica && j.horas + 1 > HORAS_MAX) ? 'disabled' : ''}>${cfg.verbo.trabajar} 1 hora</button>
    </div>
  </div>`;
}

function panelJornada(app, def, pj, z, practica, tecnica, oficio, piso) {
  const cfg = def.cfg;
  const j = app.horasHoy();
  const maxH = practica ? HORAS_DIA : Math.max(0, HORAS_MAX - j.horas);
  const h = Math.max(1, Math.min(maxH || 1, Number(app.ui[`horas-${oficio}`]) || Math.min(HORAS_DIA, Math.max(1, HORAS_DIA - j.horas)) || 1));
  const obj = objetivoActual(app, cfg, z, piso, oficio).obj;
  const n = estimacion(def, pj, z.id, h, tecnica, obj);
  const valor = Math.round(n * z.lista.reduce((t, [id, p]) => t + def.recurso(id).precio * p, 0) / z.lista.reduce((t, [, p]) => t + p, 0) * 10) / 10;
  const forzadas = practica ? 0 : Math.max(0, j.horas + h - HORAS_DIA) - Math.max(0, j.horas - HORAS_DIA);
  return html`<div class="min-rapid">
    <p class="muted">Una tirada para toda la jornada: d20 ${signo(pj.B)} contra CD ${z.cd + (obj?.tipo === 'raro' ? cfg.objetivo.raro.cd : 0)}.</p>
    <label class="field"><span class="field__label">Horas: <b data-horas-txt>${horasTxt(h)}</b></span>
      <input type="range" min="1" max="${Math.max(1, maxH)}" value="${h}" data-horas-f class="min-range" ${maxH < 1 ? 'disabled' : ''}></label>
    <div class="min-estimate"><span>≈ <b>${n}</b> ${n === 1 ? cfg.unidad.singular : cfg.unidad.plural}</span><span>≈ <b>${valor}</b> PO</span>${!practica ? html`<span>+${cfg.xp.jornadaPorHoraYZona * h * z.n} XP</span>` : ''}</div>
    ${insumosHtml(app, cfg, h, practica)}
    ${forzadas > 0 ? html`<p class="ofi-warn">Fuerzas ${horasTxt(forzadas)} más allá de las 8: salvación de Constitución (${signo(pj.salvacion.constitucion)}) por cada una o quedas agotado.</p>` : ''}
    <div class="min-rapid__run" data-run><button type="button" class="btn btn--gold btn--lg" data-f="jornada" ${bloqueo(app, pj, practica, piso, oficio) || maxH < 1 ? 'disabled' : ''}>⏱️ ${cfg.verbo.trabajar} ${horasTxt(h)}</button></div>
  </div>`;
}

function ultimaTarea(u, def) {
  return html`<section class="card faena-ultima">
    <h4>Última tarea</h4>
    ${tiradaHtml(u.tirada, { titulo: u.titulo })}
    ${u.lotes.length ? html`<p>${u.lotes.map((l) => lote(l, def, { conValor: true }))}</p>` : html`<p class="muted">Nada que guardar.</p>`}
    ${u.eventos.map((x) => html`<p class="${x.malo ? 'ofi-warn' : 'muted'}"><small>${x.texto}</small></p>`)}
  </section>`;
}

function lateral(app, cfg, pj, oficio) {
  const t = pj.herramienta;
  const d = pj.desglose;
  return html`
    <section class="card min-miner-card">
      <h3>${{ lenador: '🪓', cantera: '🪨', recolector: '🍄' }[cfg.id] ?? '🏺'} ${pj.nombre}</h3>
      <div class="min-bonus"><b>${signo(pj.B)}</b><span>Bonificador del oficio<small>${d.habilidad ? `${d.habilidad} ${signo(d.valorHabilidad)} (mejor que ${d.nombreAtributo} + herramienta)` : `${d.nombreAtributo} ${signo(d.base)}${d.competencia ? ` · competencia ${signo(d.competencia)}` : ' · sin competencia'}`}${d.maestria ? ` · maestría ${signo(d.maestria)}` : ''}</small></span></div>
      <dl class="ofi-dl">
        <dt>${cfg.pericia.texto}</dt><dd>${pj.pericia.fuente} ${signo(pj.pericia.valor)}</dd>
        <dt>Salvaciones</dt><dd>DES ${signo(pj.salvacion.destreza)} · CON ${signo(pj.salvacion.constitucion)}</dd>
      </dl>
      ${pj.afinidades.length ? html`<div class="min-aff">${pj.afinidades.map((a) => html`<p><span class="badge badge--accent">${a.nombre}</span> <small class="muted">${a.texto}</small></p>`)}</div>` : ''}
    </section>
    ${tarjetaHerramienta({ ficha: app.state.character, t, rotos: herramientasRotas(cfg, app.state.character), detalle: `nivel ${t.dureza} (${cfg.verbo.zonas.toLowerCase()} I–${cfg.zonas[Math.min(cfg.zonas.length, t.dureza) - 1]?.id ?? 'I'})`, consejo: 'Cómprala en la Casa de los Oficios de la Tienda.' })}
    ${tarjetaMaestria(app, oficio, pj, cfg.especialidades)}
    ${tarjetaComprador(app, oficio, { compacta: true })}
    <p class="muted min-unit"><small>📦 ${cfg.unidad.nota}</small></p>`;
}

function conectar(el, app, meta, { def, cfg, pj, est, practica, oficio, tecnica, piso }) {
  const { character, sheet, ctx, pjId } = app.state;
  // Siempre la vista viva: tras un commit, la pantalla se vuelve a montar en otro elemento (AgSt 1.96).
  const rerender = () => app.render();

  async function trabajo(horas, modo) {
    const no = bloqueoPorEvento(ctx.torre?.lord100, piso, oficio);
    if (no) return toast(no, { type: 'warning' });
    const j = app.horasHoy();
    const z = def.zona(app.ui[`zona-${oficio}`]) ?? cfg.zonas[0];
    const { troncos, obj } = objetivoActual(app, cfg, z, piso, oficio);
    const objetivo = obj ? (obj.tipo === 'madera' ? obj.id : obj.tronco.recurso) : null;
    const seed = practica ? `practica:${Date.now()}` : `${pjId}:${ctx.dia}:${oficio}:${j.horas}:${app.marcaTirada()}:${z.id}:${modo}${objetivo ? `:${objetivo}` : ''}`;
    const plan = practica ? { usos: [], faltan: [], pagarCp: 0 } : planInsumos(character, cfg, horas);
    if (plan.pagarCp > pj.dineroCp) return toast(`No te alcanza para los insumos (${formatCp(plan.pagarCp)}).`, { type: 'warning' });
    const explotacion = explotacionDe(app, piso);
    const r = trabajar({ def, pj, zonaId: z.id, horas, seed, horasHoy: practica ? 0 : j.horas, agotado: !practica && j.agotado, practica, tecnica, piso, ventajaExtra: modo === 'tarea' && Boolean(est.lectura), explotacion, troncos, objetivo });
    if (r.error) return toast(r.error, { type: 'warning' });
    if (modo === 'jornada') { animarTrabajo(el.querySelector('[data-run]'), `${cfg.verbo.trabajar}: ${horasTxt(horas)}…`, meta.icono); await esperar(1300); }
    const base = practica ? character : gastarInsumos(structuredClone(character), plan);
    const titulo = `${modo === 'tarea' ? cfg.verbo.tarea : cfg.verbo.jornada} · ${z.nombre.toLowerCase()}`;
    const rec = aplicarRecompensa(base, {
      inspUsada: r.inspUsada, oficio, def, rangoExtra: pj.rangoExtra, modo, titulo, lugar: `${piso ? `Piso ${piso} · ` : ''}${cfg.verbo.zona} ${z.id}`,
      lotes: r.lotes, xp: modo === 'tarea' && !practica ? cfg.xp.tareaBase + cfg.xp.tareaPorZona * z.n : r.xp, dano: r.dano, gastoCp: plan.pagarCp, horas: r.horas, horasInicio: j.horas, dia: ctx.dia, agotado: r.agotado,
      herramienta: { index: pj.herramienta.index, muescas: r.muescas }, hpMax: sheet.hp.max, practica,
      estado: modo === 'tarea' && est.lectura ? {} : undefined,
      notas: r.eventos.map((x) => x.texto).join(' '),
    });
    app.ui[`leido-${oficio}`] = false;
    if (modo === 'tarea') {
      app.ui[`ultima-${oficio}`] = { tirada: r.tirada, titulo: `${z.nombre} · ${cfg.tecnicas[tecnica].nombre}`, lotes: rec.resumen.lotes, eventos: r.eventos };
      if (practica) return rerender();
      await app.commit(rec.character, rec.events);
      app.sincronizarFranja();
      app.presionar(piso, r.presion);
      return toast(`${BANDAS_TXT[r.banda]} ${rec.resumen.lotes.length ? `+${rec.resumen.lotes.reduce((t, l) => t + l.n, 0)} ${cfg.unidad.plural}.` : ''}`, { type: ['incidente', 'grave'].includes(r.banda) ? 'warning' : 'success' });
    }
    if (practica) rerender();
    else { await app.commit(rec.character, rec.events); app.sincronizarFranja(); app.presionar(piso, r.presion); }
    const ir = await mostrarRecompensa({ resumen: rec.resumen, def, oficio: meta, titulo, subtitulo: `${horasTxt(horas)}. ${BANDAS_TXT[r.banda]}`, tono: ['incidente', 'grave'].includes(r.banda) ? 'malo' : 'bueno', tirada: r.tirada, eventos: r.eventos });
    return trasRecompensa(app, oficio, ir, rec.resumen);
  }

  async function leer() {
    const z = def.zona(app.ui[`zona-${oficio}`]) ?? cfg.zonas[0];
    const t = dados(`${pjId}:${ctx.dia}:${oficio}:leer:${app.horasHoy().horas}:${z.id}`).prueba(pj.pericia.valor, z.cd);
    app.ui[`leido-${oficio}`] = true;
    if (!t.exito) { toast(`${cfg.pericia.texto}: ${t.total} contra CD ${z.cd}. No sacas nada en claro.`, { type: 'warning' }); return rerender(); }
    if (practica) { toast('¡Bien leído! (en práctica no se guarda)', { type: 'success' }); return rerender(); }
    await app.commit(guardarEstado(character, oficio, { ...est, lectura: 1 }), [], { publicar: false });
    return toast(`${cfg.pericia.texto}: ${t.total} contra CD ${z.cd}. La próxima tarea va con ventaja.`, { type: 'success' });
  }

  el.onclick = async (ev) => {
    const t = ev.target;
    const z = t.closest('[data-zona-f]')?.dataset.zonaF;
    if (z) { app.ui[`zona-${oficio}`] = z; return rerender(); }
    const m2 = t.closest('[data-modo-f]')?.dataset.modoF;
    if (m2) { app.ui[`modo-${oficio}`] = m2; return rerender(); }
    const tec = t.closest('[data-tecnica-f]')?.dataset.tecnicaF;
    if (tec) { app.ui[`tecnica-${oficio}`] = tec; return rerender(); }
    const esp = t.closest('[data-especialidad]')?.dataset.especialidad;
    if (esp) return especialidadUI(app, oficio, meta, cfg.especialidades, esp, pj.rangoExtra);
    if (t.closest('[data-inspiracion]')) return inspiracionUI(app);
    const rc = t.closest('[data-reparar-conjuro]');
    if (rc) return repararConjuroUI(app, Number(rc.dataset.repararConjuro));
    const rep = t.closest('[data-reparar]');
    if (rep) return repararUI(app, Number(rep.dataset.reparar), Number(rep.dataset.precio));
    const m = t.closest('[data-f]')?.dataset.f;
    if (!m) return undefined;
    if (m === 'volver-lobby') return app.irA({ oficio: null });
    if (m === 'practica') { app.ui[`practica-${oficio}`] = !practica; return rerender(); }
    if (m === 'leer') return bloquear(el, leer);
    if (m === 'tarea') return bloquear(el, () => trabajo(1, 'tarea'));
    if (m === 'jornada') return bloquear(el, () => trabajo(Math.trunc(Number(el.querySelector('[data-horas-f]')?.value) || 1), 'jornada'));
    return undefined;
  };
  el.oninput = (ev) => {
    if (!ev.target.matches('[data-horas-f]')) return;
    const txt = el.querySelector('[data-horas-txt]');
    if (txt) txt.textContent = horasTxt(Number(ev.target.value));
  };
  el.onchange = (ev) => {
    if (ev.target.matches('[data-horas-f]')) { app.ui[`horas-${oficio}`] = Number(ev.target.value); rerender(); }
    if (ev.target.matches('[data-piso-f]')) { app.irAPiso(Number(ev.target.value)); }
    if (ev.target.matches('[data-objetivo-f]')) { app.ui[`objetivo-${oficio}`] = ev.target.value || null; rerender(); }
  };
}

export const renderPantallaDe = (oficio) => ({ renderPantalla: (el, app, meta) => renderFaena(el, app, meta, oficio) });
