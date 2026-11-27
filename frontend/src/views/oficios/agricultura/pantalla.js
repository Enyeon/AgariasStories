// Pantalla de Agricultura: tu huerto (Cultivar Yo), que crece con los días
// del mercado, y el jornal en granjas ajenas (Cultivar Rápido). Toda la
// lógica está en domain/oficios/agricultura; aquí sólo se pinta y se guarda.
import { html, setHtml } from '../../../ui/dom.js';
import { toast } from '../../../ui/feedback.js';
import { formatCp, pay } from '../../../domain/money.js';
import { HORAS_DIA, HORAS_MAX } from '../../../domain/oficios/core/estado.js';
import { aplicarRecompensa, guardarEstado } from '../../../domain/oficios/core/recompensas.js';
import { cansancio } from '../../../domain/oficios/core/cansancio.js';
import { AGRICULTURA as A, TIERRAS, DEF, tierra as tierraDe, cultivo as cultivoDe } from '../../../domain/oficios/agricultura/datos.js';
import { perfilAgricultor, aperosRotos } from '../../../domain/oficios/agricultura/perfil.js';
import { huertoDe, avanzar, faseDe, accionesDe, trabajar, precioAbono, diasParaCosecha } from '../../../domain/oficios/agricultura/huerto.js';
import { cultivarRapido, estimacion } from '../../../domain/oficios/agricultura/jornada.js';
import { aplicarColores, gema, signo, horasTxt } from '../comun.js';
import { mostrarRecompensa } from '../recompensa.js';
import { trasRecompensa } from '../despues.js';
import { tarjetaComprador } from '../bolsas.js';
import { tarjetaHerramienta, tarjetaMaestria, especialidadUI, repararUI, bloquear, esperar, animarTrabajo } from '../lateral.js';
import { planta } from './escenas.js';

const NOMBRES = { sabiduria: 'Sabiduría', constitucion: 'Constitución' };
const FASES = { vacia: 'Libre', semilla: 'Recién sembrada', brote: 'Brote', creciendo: 'Creciendo', madura: '¡Lista para cosechar!', marchita: 'Marchita' };
const BANDAS_TXT = {
  incidente: 'Un 1 natural: algo sale mal.',
  grave: 'Mala jornada: la tierra no ayuda.',
  fallo: 'Jornada floja, pero algo te pagan.',
  exito: 'Buena jornada de trabajo.',
  fina: 'Jornada excelente: te pagan con lo mejor.',
  hallazgo: '¡Un 20 natural! El dueño está encantado.',
};

export function renderPantalla(el, app, meta) {
  const { character, sheet, ctx } = app.state;
  const pj = perfilAgricultor(character, sheet);
  const est = character.oficios?.estado?.agricultura ?? { huerto: null };
  const h0 = huertoDe(est.huerto, pj, ctx.dia);

  // Los días que pasaron desde la última visita: el huerto crece (y sufre) solo.
  if (!est.huerto || h0.dia < ctx.dia || h0.parcelas.length !== (est.huerto?.parcelas?.length ?? 0)) {
    const { huerto, novedades } = avanzar(h0, ctx.dia);
    if (novedades.length) toast(`🌾 Pasaron ${ctx.dia - h0.dia} día(s) en tu huerto: ${novedades.length} ${novedades.length === 1 ? 'novedad' : 'novedades'}.`, { type: 'info' });
    app.commit(guardarEstado(character, 'agricultura', { ...est, huerto }), [], { publicar: false });
    return;
  }

  const practica = !ctx.puede || app.ui.practicaAgr === true;
  const modo = practica ? 'rapido' : app.ui.modoAgr ?? 'huerto';
  setHtml(el, html`
    <div class="min-layout">
      <div class="min-main">
        <div class="min-nav">
          <button type="button" class="btn btn--ghost btn--sm" data-a="volver-lobby">← Todos los oficios</button>
          <h2 class="min-title">${meta.icono} ${meta.nombre}</h2>
          <button type="button" class="btn btn--ghost btn--sm" data-guia="agricultura">📖 Guía</button>
          <button type="button" class="chip-toggle ${practica ? 'is-on' : ''}" data-a="practica" ${!ctx.puede ? 'disabled' : ''} title="La práctica sólo sirve para el jornal: no da botín ni maestría, pero tampoco cuesta horas.">🎯 Práctica</button>
        </div>
        <div class="agr-mouth" aria-hidden="true">${campo()}</div>
        <div class="ofi-seg" role="tablist" aria-label="Modo">
          <button type="button" role="tab" data-modo-a="huerto" aria-selected="${modo === 'huerto'}" ${practica ? 'disabled' : ''}>🌱 Mi huerto <small>cultivar yo</small></button>
          <button type="button" role="tab" data-modo-a="rapido" aria-selected="${modo === 'rapido'}">⏱️ Jornal <small>cultivar rápido</small></button>
        </div>
        ${modo === 'huerto' ? vistaHuerto(app, pj, h0) : vistaRapido(app, pj, practica)}
      </div>
      <aside class="min-side">${lateral(app, pj)}</aside>
    </div>`);
  aplicarColores(el);
  for (const f of el.querySelectorAll('.ofi-bar__fill[data-i]')) f.style.width = `${f.dataset.i}%`;
  conectar(el, app, meta, { pj, est, h0, practica });
}

function campo() {
  return html`<svg class="agr-header" viewBox="0 0 320 70" preserveAspectRatio="xMidYMax slice">
    <rect width="320" height="44" fill="#a8d0e8"/><circle cx="40" cy="16" r="10" fill="#fff3c4"/>
    <path d="M0 40 Q60 28 120 38 T240 34 T320 38 L320 46 L0 46 Z" fill="#7fa83a"/>
    <rect y="44" width="320" height="26" fill="#7a5a30"/>
    ${Array.from({ length: 8 }, (_, i) => html`<path d="M${i * 40} 52 Q${i * 40 + 20} 48 ${i * 40 + 40} 52" stroke="#5a3d20" fill="none" stroke-width="2"/>`)}
    <g class="agr-hdr-wheat">${Array.from({ length: 14 }, (_, i) => html`<g transform="translate(${12 + i * 22} 0)"><path d="M0 46 Q1 38 0 30" stroke="#b89a3a" stroke-width="1.2" fill="none"/>
      <ellipse cx="0" cy="28" rx="2" ry="4" fill="#e8c85a"/><ellipse cx="-2.5" cy="32" rx="1.6" ry="3" fill="#d8b04a" transform="rotate(-25 -2.5 32)"/><ellipse cx="2.5" cy="32" rx="1.6" ry="3" fill="#d8b04a" transform="rotate(25 2.5 32)"/></g>`)}</g>
    <g transform="translate(270 22)"><rect x="-14" y="6" width="28" height="18" fill="#c07a4a"/><path d="M-18 7 L0 -6 L18 7 Z" fill="#8a3a2a"/><rect x="-4" y="13" width="8" height="11" fill="#5a3a20"/></g>
  </svg>`;
}

// ── El huerto ─────────────────────────────────────────────────────────────

function vistaHuerto(app, pj, h) {
  const { ctx } = app.state;
  const j = app.horasHoy();
  const libres = Math.max(0, HORAS_MAX - j.horas);
  const sel = Math.max(0, Math.min(h.parcelas.length - 1, Number(app.ui.parcela) || 0));
  const p = h.parcelas[sel];
  const acc = accionesDe(h, sel, pj, { dia: ctx.dia, horasLibres: libres });
  const sinPg = pj.hp.actual <= 0;
  const otra = app.actividadEnCurso();
  const regadas = h.parcelas.filter((x) => x.cultivo && x.salud > 0 && x.regado === ctx.dia).length;
  const sembradas = h.parcelas.filter((x) => x.cultivo && x.salud > 0).length;
  return html`
    ${sinPg ? html`<p class="ofi-warn">Sin puntos de golpe no puedes trabajar: descansa primero.</p>` : ''}
    ${otra ? html`<p class="ofi-warn">Tienes ${otra.oficio === 'mineria' ? 'una veta' : 'una salida de pesca'} a medias: termínala antes de trabajar el huerto.</p>` : ''}
    <section class="card agr-garden">
      <header class="agr-garden__head">
        <div><h3>🌱 Tu huerto <small class="muted">· ${h.parcelas.length} parcelas</small></h3>
          <p class="muted"><small>Las plantas crecen un día cada vez que pasa el día del mercado. Si una noche no está regada, pierde salud. ${regadas}/${sembradas} regadas hoy.</small></p></div>
        <button type="button" class="btn btn--gold" data-accion-a="regar" ${acc.regar.ok && !sinPg && !otra ? '' : 'disabled'} title="${acc.regar.razon}">💧 Regar todo ${acc.regar.horas ? '(1 h)' : '(gratis)'}</button>
      </header>
      <div class="agr-grid" role="list">
        ${h.parcelas.map((x, i) => {
          const f = faseDe(x);
          const c = cultivoDe(x.cultivo);
          const faltan = diasParaCosecha(x);
          return html`<button type="button" role="listitem" class="agr-plot agr-plot--${f} ${i === sel ? 'is-sel' : ''}" data-parcela="${i}" aria-pressed="${i === sel}">
            ${planta(x)}
            <span class="agr-plot__name">${c ? c.nombre : `Parcela ${i + 1}`}</span>
            <span class="agr-plot__state">${f === 'creciendo' || f === 'brote' || f === 'semilla' ? `${faltan} ${faltan === 1 ? 'día' : 'días'}` : FASES[f]}</span>
            ${c ? html`<span class="agr-hearts" aria-label="Salud ${x.salud} de ${A.salud.max}">${Array.from({ length: A.salud.max }, (_, k) => html`<i class="${k < x.salud ? 'is-on' : ''}"></i>`)}</span>` : ''}
            ${c && f !== 'marchita' ? html`<span class="agr-plot__flags">${x.regado === ctx.dia || f === 'madura' ? '💧' : html`<b class="is-dry" title="Sin regar hoy">🏜️</b>`}${x.maleza ? `🌿${x.maleza > 1 ? x.maleza : ''}` : ''}${x.plaga ? '🐛' : ''}${x.abonada ? '🪣' : ''}</span>` : ''}
          </button>`;
        })}
      </div>
    </section>
    ${panelParcela(app, pj, h, sel, p, acc, sinPg || Boolean(otra))}
    ${h.log.length ? html`<section class="card"><h4 class="min-sub">Diario del huerto</h4>
      <ol class="min-log">${h.log.slice(0, 10).map((l) => html`<li class="${l.bueno ? 'is-good' : l.malo ? 'is-bad' : ''}"><span class="min-log__h">D${l.dia}</span> ${l.texto}</li>`)}</ol></section>` : ''}`;
}

function panelParcela(app, pj, h, i, p, acc, bloqueado) {
  const f = faseDe(p);
  const c = cultivoDe(p.cultivo);
  if (f === 'vacia') {
    const elegido = cultivoDe(app.ui.semilla) ? app.ui.semilla : null;
    return html`<section class="card agr-panel">
      <h3>🌱 Parcela ${i + 1}: libre</h3>
      <p class="muted"><small>Elige qué sembrar. Las semillas se pagan al sembrar. Tus aperos rinden bien hasta la tierra ${TIERRAS[Math.min(TIERRAS.length, pj.nivel) - 1]?.id ?? 'I'}; más allá, la cosecha da la mitad.</small></p>
      ${TIERRAS.map((t) => html`<div class="agr-land ${t.n > pj.nivel ? 'is-hard' : ''}">
        <p class="agr-land__name"><b>${t.id} · ${t.nombre}</b> <small class="muted">CD ${t.cd}${t.invernadero ? ' · sin heladas' : ''}${t.n > pj.nivel ? ' · ⚠️ tus aperos no dan para tanto' : ''}</small></p>
        <div class="agr-seeds">${t.lista.map((id) => {
          const s = cultivoDe(id);
          return html`<button type="button" class="agr-seed ${elegido === id ? 'is-sel' : ''}" data-semilla="${id}" ${pj.dineroCp < s.semillaCp ? 'disabled' : ''} aria-pressed="${elegido === id}">
            ${gema(s.color, s.brillo, { size: 20, forma: s.categoria })}
            <span><b>${s.nombre}</b><small>${s.dias} días · ${s.rendimiento} medidas · ${s.precio} PO c/u</small></span>
            <em>${formatCp(s.semillaCp)}</em>
          </button>`;
        })}</div>
      </div>`)}
      <div class="row"><button type="button" class="btn btn--gold" data-accion-a="sembrar" ${elegido && acc.sembrar.ok && !bloqueado ? '' : 'disabled'}>🌱 Sembrar ${elegido ? cultivoDe(elegido).nombre.toLowerCase() : ''} (1 h)</button></div>
    </section>`;
  }
  const t = tierraDe(c.tierra);
  const boton = (id, icono, texto) => html`<button type="button" class="min-action" data-accion-a="${id}" ${acc[id].ok && !bloqueado ? '' : 'disabled'} title="${acc[id].razon}">
    <span class="min-action__icon" aria-hidden="true">${icono}</span><span class="min-action__name">${texto.nombre} <small>${acc[id].horas ? '1 h' : ''}</small></span><span class="min-action__desc">${texto.desc}</span></button>`;
  return html`<section class="card agr-panel">
    <h3>${c.nombre} <small class="muted">· parcela ${i + 1} · tierra ${t.id}</small></h3>
    <p class="agr-panel__state"><span class="badge">${FASES[f]}</span> ${f !== 'marchita' && f !== 'madura' ? html`<span class="muted">Día ${p.crecimiento} de ${c.dias}</span>` : ''}
      ${p.evento ? html` <span class="badge ${A.eventos.find((e) => e.id === p.evento)?.bueno ? 'badge--accent' : 'badge--danger'}" title="${A.eventos.find((e) => e.id === p.evento)?.texto}">Anoche: ${A.eventos.find((e) => e.id === p.evento)?.nombre}</span>` : ''}</p>
    <div class="ofi-bar"><span class="ofi-bar__fill" data-i="${Math.round(Math.min(1, p.crecimiento / c.dias) * 100)}"></span></div>
    <div class="min-actions agr-actions">
      ${boton('desbrozar', '🌿', { nombre: 'Desbrozar', desc: p.maleza ? `Quita ${p.maleza} mata(s) de maleza (cada una resta 1 medida)` : 'Sin maleza' })}
      ${boton('abonar', '🪣', { nombre: 'Abonar', desc: `${formatCp(precioAbono(p))} · +1 medida y +1 a la cosecha` })}
      ${boton('tratar', '🐛', { nombre: 'Tratar la plaga', desc: `${pj.cuidado.fuente} ${signo(pj.cuidado.valor)} contra CD ${t.cd}${pj.ventajaPlagas ? ' con ventaja' : ''}` })}
      ${boton('cosechar', '🧺', { nombre: 'Cosechar', desc: `d20 ${signo(pj.B + pj.herramienta.bono + p.bonoCosecha + (p.abonada ? 1 : 0))} contra CD ${t.cd} · decide la calidad` })}
      ${f === 'marchita' ? boton('limpiar', '🧹', { nombre: 'Arrancar', desc: 'Deja la parcela libre' }) : ''}
    </div>
  </section>`;
}

// ── Jornal ────────────────────────────────────────────────────────────────

function vistaRapido(app, pj, practica) {
  const sel = tierraDe(app.ui.tierra) ?? TIERRAS[0];
  const j = app.horasHoy();
  const maxH = practica ? HORAS_DIA : Math.max(0, HORAS_MAX - j.horas);
  const h = Math.max(1, Math.min(maxH || 1, Number(app.ui.horasAgr) || Math.min(HORAS_DIA, Math.max(1, HORAS_DIA - j.horas)) || 1));
  const e = estimacion(pj, sel.id, h);
  const otra = !practica && app.actividadEnCurso();
  const bloqueado = (!practica && pj.hp.actual <= 0) || Boolean(otra);
  return html`
    <div class="min-surface">
      <ol class="min-shaft agr-lands" aria-label="Tierras">
        ${TIERRAS.map((t) => html`<li><button type="button" class="min-stratum agr-landbtn ${t.id === sel.id ? 'is-sel' : ''}" data-tierra="${t.id}" data-c="${t.color}" aria-pressed="${t.id === sel.id}">
          <span class="min-stratum__n">${t.id}</span>
          <span class="min-stratum__body"><b>${t.nombre}</b><small>CD ${t.cd}${t.n > pj.nivel ? ' · ⚠️ aperos justos' : ''}</small>
            <span class="min-stratum__ores">${t.lista.map((id) => html`<i data-c="${cultivoDe(id).color}" title="${cultivoDe(id).nombre}"></i>`)}</span></span>
        </button></li>`)}
      </ol>
      <div class="min-work">
        ${otra ? html`<p class="ofi-warn">Tienes una actividad a medias en otro oficio: termínala antes.</p>` : ''}
        <div class="card min-rapid">
          <h3>Jornal en ${sel.nombre.toLowerCase()} <small class="muted">· tierra ${sel.id}</small></h3>
          <p class="muted">Trabajas la tierra de otro y te pagan en especie. Una tirada para toda la jornada: d20 ${signo(pj.B)} contra CD ${sel.cd}. Nunca sale calidad Premiada: eso sólo pasa en tu huerto.</p>
          <label class="field"><span class="field__label">Horas de trabajo: <b data-horas-txt>${horasTxt(h)}</b></span>
            <input type="range" min="1" max="${Math.max(1, maxH)}" value="${h}" data-horas-a class="min-range" ${maxH < 1 ? 'disabled' : ''}></label>
          <div class="min-estimate">
            <span>≈ <b>${e.cargas}</b> medidas</span><span>≈ <b>${e.valorPo}</b> PO</span><span>Eficiencia <b>${Math.round(e.ef * 100)} %</b></span>
            ${practica ? '' : html`<span>+${A.xp.jornadaPorHoraYTierra * h * sel.n} XP</span>`}
          </div>
          <div class="min-rapid__run" data-run>
            <button type="button" class="btn btn--gold btn--lg" data-a="rapido" data-tierra-r="${sel.id}" ${bloqueado || maxH < 1 ? 'disabled' : ''}>⏱️ Trabajar ${horasTxt(h)}</button>
          </div>
        </div>
      </div>
    </div>`;
}

// ── Lateral ───────────────────────────────────────────────────────────────

function lateral(app, pj) {
  const d = pj.desglose;
  const t = pj.herramienta;
  return html`
    <section class="card min-miner-card">
      <h3>🌾 ${pj.nombre}</h3>
      <div class="min-bonus agr-bonus"><b>${signo(pj.B)}</b><span>Bonificador de agricultura<small>${NOMBRES[d.atributo]} ${signo(d.base)}${d.competencia ? ` · competencia ${signo(d.competencia)}` : ' · sin competencia (herramientas de granjero)'}${d.maestria ? ` · maestría ${signo(d.maestria)}` : ''}</small></span></div>
      <dl class="ofi-dl">
        <dt>Cuidar plagas</dt><dd>${pj.cuidado.fuente} ${signo(pj.cuidado.valor)}</dd>
        <dt>Parcelas</dt><dd>${pj.parcelas} (crecen con tu maestría)</dd>
        <dt>Salvaciones</dt><dd>DES ${signo(pj.salvacion.destreza)} · CON ${signo(pj.salvacion.constitucion)}</dd>
      </dl>
      ${pj.afinidades.length ? html`<div class="min-aff">${pj.afinidades.map((a) => html`<p><span class="badge badge--accent">${a.nombre}</span> <small class="muted">${a.texto}</small></p>`)}</div>` : ''}
    </section>
    ${tarjetaHerramienta({
      t, rotos: aperosRotos(app.state.character),
      detalle: `nivel ${pj.nivel} (tierras I–${TIERRAS[Math.min(TIERRAS.length, pj.nivel) - 1]?.id ?? 'I'})`,
      consejo: 'Compra una azada en la Tienda (Feria de Bertilda o Intendencia).',
    })}
    ${tarjetaMaestria(app, 'agricultura', pj, A.especialidades)}
    ${tarjetaComprador(app, 'agricultura', { compacta: true })}
    <p class="muted min-unit"><small>🧺 ${A.unidad.nota}</small></p>`;
}

// ── Acciones ──────────────────────────────────────────────────────────────

function conectar(el, app, meta, { pj, est, h0, practica }) {
  const { character, ctx, pjId, sheet } = app.state;
  const rerender = () => app.render();

  async function accion(id) {
    const j = app.horasHoy();
    const i = Math.max(0, Math.min(h0.parcelas.length - 1, Number(app.ui.parcela) || 0));
    const r = trabajar(h0, id, i, pj, {
      dia: ctx.dia, horasLibres: HORAS_MAX - j.horas, agotado: j.agotado,
      cultivoId: app.ui.semilla, seed: `${pjId}:${ctx.dia}`,
    });
    if (r.error) return toast(r.error, { type: 'warning' });
    if (id === 'sembrar') app.ui.semilla = null;
    const horasDespues = j.horas + r.horas;
    const cans = cansancio({ pj, seed: `${pjId}:${ctx.dia}:agr`, desde: j.horas, hasta: horasDespues, agotado: j.agotado });
    if (r.cosecha) {
      const c = cultivoDe(h0.parcelas[i].cultivo);
      const rec = aplicarRecompensa(character, {
        oficio: 'agricultura', def: DEF, rangoExtra: pj.rangoExtra, modo: 'cosecha', titulo: `Cosecha de ${c.nombre.toLowerCase()}`, lugar: `Tu huerto · tierra ${c.tierra}`,
        lotes: r.cosecha.lotes, xp: r.cosecha.xp, dano: 0, gastoCp: 0, horas: r.horas, horasInicio: j.horas, dia: ctx.dia, agotado: cans.agotado,
        herramienta: { index: pj.herramienta.index, muescas: 0 }, estado: { ...est, huerto: r.huerto }, hpMax: sheet.hp.max,
        notas: r.log,
      });
      await app.commit(rec.character, rec.events);
      app.sincronizarFranja();
      const ir = await mostrarRecompensa({
        resumen: rec.resumen, def: DEF, oficio: meta, titulo: `Cosecha de ${c.nombre.toLowerCase()}`,
        subtitulo: r.cosecha.flojo ? 'Tus aperos no daban para esta tierra: la cosecha rinde la mitad.' : 'La tierra te devuelve lo que le diste.',
        tono: r.cosecha.calidad === 'pobre' ? 'malo' : 'bueno', tirada: r.tirada, tiradaTitulo: 'Tirada de la cosecha',
      });
      return trasRecompensa(app, 'agricultura', ir, rec.resumen);
    }
    let c2 = guardarEstado(character, 'agricultura', { ...est, huerto: r.huerto }, { dia: ctx.dia, horas: horasDespues });
    if (cans.agotado && !j.agotado) { c2.oficios.jornada.agotado = true; toast('😩 Llevas demasiadas horas: quedas agotado (desventaja hasta mañana).', { type: 'warning' }); }
    if (r.gastoCp) {
      const paid = pay(c2.equipment.coins, r.gastoCp);
      if (!paid.ok) return toast('No te alcanza el dinero.', { type: 'warning' });
      c2 = { ...c2, equipment: { ...c2.equipment, coins: paid.coins } };
    }
    await app.commit(c2, []);
    app.sincronizarFranja();
    if (r.tirada) toast(r.log, { type: r.tirada.exito ? 'success' : 'warning' });
  }

  async function rapido(tierraId) {
    const j = app.horasHoy();
    const h = Math.trunc(Number(el.querySelector('[data-horas-a]')?.value) || 1);
    const seed = practica ? `practica:${Date.now()}` : `${pjId}:${ctx.dia}:agr-rapido:${j.horas}:${tierraId}`;
    const r = cultivarRapido({ pj, tierraId, horas: h, seed, horasHoy: practica ? 0 : j.horas, agotado: !practica && j.agotado, practica });
    if (r.error) return toast(r.error, { type: 'warning' });
    animarTrabajo(el.querySelector('[data-run]'), `Trabajando ${horasTxt(h)}…`, '🌾');
    await esperar(1400);
    const t = tierraDe(tierraId);
    const rec = aplicarRecompensa(character, {
      oficio: 'agricultura', def: DEF, rangoExtra: pj.rangoExtra, modo: 'jornada', titulo: `Jornal en ${t.nombre.toLowerCase()}`, lugar: `Tierra ${t.id}`,
      lotes: r.lotes, xp: r.xp, dano: r.dano, gastoCp: 0, horas: r.horas, horasInicio: j.horas, dia: ctx.dia, agotado: r.agotado,
      herramienta: { index: pj.herramienta.index, muescas: r.muescas }, hpMax: sheet.hp.max, practica,
      notas: r.eventos.map((x) => x.texto).join(' '),
    });
    if (practica) rerender();
    else { await app.commit(rec.character, rec.events); app.sincronizarFranja(); }
    const ir = await mostrarRecompensa({
      resumen: rec.resumen, def: DEF, oficio: meta, titulo: `Jornal en ${t.nombre.toLowerCase()}`,
      subtitulo: `${horasTxt(h)} de trabajo. ${BANDAS_TXT[r.banda]}`, tono: ['incidente', 'grave'].includes(r.banda) ? 'malo' : 'bueno',
      tirada: r.tirada, eventos: r.eventos,
    });
    await trasRecompensa(app, 'agricultura', ir, rec.resumen);
  }

  el.onclick = async (ev) => {
    const t = ev.target;
    const parcela = t.closest('[data-parcela]')?.dataset.parcela;
    if (parcela !== undefined) { app.ui.parcela = Number(parcela); return rerender(); }
    const semilla = t.closest('[data-semilla]')?.dataset.semilla;
    if (semilla) { app.ui.semilla = semilla; return rerender(); }
    const tierra = t.closest('[data-tierra]')?.dataset.tierra;
    if (tierra) { app.ui.tierra = tierra; return rerender(); }
    const modo = t.closest('[data-modo-a]')?.dataset.modoA;
    if (modo) { app.ui.modoAgr = modo; return rerender(); }
    const esp = t.closest('[data-especialidad]')?.dataset.especialidad;
    if (esp) return especialidadUI(app, 'agricultura', meta, A.especialidades, esp, pj.rangoExtra);
    const rep = t.closest('[data-reparar]');
    if (rep) return repararUI(app, Number(rep.dataset.reparar), Number(rep.dataset.precio));
    const acc = t.closest('[data-accion-a]')?.dataset.accionA;
    if (acc) return bloquear(el, () => accion(acc), 'Algo salió mal en el huerto.');
    const m = t.closest('[data-a]')?.dataset.a;
    if (m === 'volver-lobby') return app.irA({ oficio: null });
    if (m === 'practica') { app.ui.practicaAgr = !practica; return rerender(); }
    if (m === 'rapido') return bloquear(el, () => rapido(t.closest('[data-a]').dataset.tierraR));
    return undefined;
  };
  el.oninput = (ev) => {
    if (!ev.target.matches('[data-horas-a]')) return;
    const h = Number(ev.target.value);
    const txt = el.querySelector('[data-horas-txt]');
    if (txt) txt.textContent = horasTxt(h);
    const btn = el.querySelector('[data-a="rapido"]');
    if (btn) btn.textContent = `⏱️ Trabajar ${horasTxt(h)}`;
  };
  el.onchange = (ev) => {
    if (!ev.target.matches('[data-horas-a]')) return;
    app.ui.horasAgr = Number(ev.target.value);
    rerender();
  };
}
