// Pantalla de Caza: cacería (rastrear, acechar, abatir o capturar vivo) y
// caza de recompensas (tablón de contratos, pistas, captura y cobro).
// La salida en curso se guarda en la ficha tras cada acción.
import { html, setHtml } from '../../../ui/dom.js';
import { toast } from '../../../ui/feedback.js';
import { HORAS_MAX, HORAS_DIA } from '../../../domain/oficios/core/estado.js';
import { aplicarRecompensa, guardarEstado } from '../../../domain/oficios/core/recompensas.js';
import { CAZA, ZONAS, DEF, zonaCaza } from '../../../domain/oficios/caza/datos.js';
import { perfilCaza } from '../../../domain/oficios/caza/perfil.js';
import { cazaVacia } from '../../../domain/oficios/caza/estado.js';
import { nuevaSalida, accionCaceria, accionContrato, resultadoCaza, presasDeZona, tablon, veredicto } from '../../../domain/oficios/caza/caceria.js';
import { pisoDe } from '../../../domain/lord100/atlas.js';
import { bloqueoPorEvento } from '../../../domain/lord100/eventos.js';
import { aplicarColores, signo, tirada as tiradaHtml, horasTxt } from '../comun.js';
import { mostrarRecompensa } from '../recompensa.js';
import { trasRecompensa } from '../despues.js';
import { tarjetaComprador } from '../bolsas.js';
import { lineaInspiracion, inspiracionUI, tarjetaMaestria, especialidadUI, bloquear } from '../lateral.js';
import { textoBloqueo, avisoOficio } from '../actividad.js';

const TIPO = { menor: 'Caza menor', mayor: 'Caza mayor', depredador: '⚠️ Peligrosa', jefe: '👑 Dominante del piso' };

export function renderPantalla(el, app, meta) {
  const { character, sheet, ctx } = app.state;
  const pj = perfilCaza(character, sheet);
  const est = character.oficios?.estado?.caza ?? cazaVacia();
  const real = est.escena && !est.escena.practica ? est.escena : null;
  const practica = !real && (!ctx.puede || app.ui.practicaCaza === true);
  const escena = real ?? (practica ? app.ui.salidaCaza ?? null : null);
  const modo = app.ui.modoCaza ?? 'caceria';
  const piso = ctx.piso ?? ctx.pisoMax ?? null;

  setHtml(el, html`
    <div class="min-layout">
      <div class="min-main">
        <div class="min-nav">
          <button type="button" class="btn btn--ghost btn--sm" data-c="volver-lobby">← Todos los oficios</button>
          <h2 class="min-title">${meta.icono} ${meta.nombre}</h2>
          <button type="button" class="btn btn--ghost btn--sm" data-guia="caza">📖 Guía</button>
          <button type="button" class="chip-toggle ${practica ? 'is-on' : ''}" data-c="practica" ${real || !ctx.puede ? 'disabled' : ''}>🎯 Práctica</button>
        </div>
        ${escena ? vistaEscena(escena, pj) : html`
          <div class="ofi-seg" role="tablist" aria-label="Modo">
            <button type="button" role="tab" data-modo-c="caceria" aria-selected="${modo === 'caceria'}">🏹 Cacería <small>presas vivas o muertas</small></button>
            <button type="button" role="tab" data-modo-c="contratos" aria-selected="${modo === 'contratos'}">📜 Recompensas <small>el tablón</small></button>
          </div>
          ${avisoOficio(app, aviso(app, pj, practica))}
          ${modo === 'caceria' ? vistaCotos(app, pj, practica, piso) : vistaTablon(app, pj, est, practica, piso)}`}
      </div>
      <aside class="min-side">${lateral(app, pj, escena)}</aside>
    </div>`);
  aplicarColores(el);
  for (const f of el.querySelectorAll('.ofi-bar__fill[data-i]')) f.style.width = `${f.dataset.i}%`;
  conectar(el, app, meta, { pj, est, practica, escena, piso });
}

function aviso(app, pj, practica) {
  const j = app.horasHoy();
  // 2.68: en un Piso Muerto no hay presas ni buscados.
  const ev = bloqueoPorEvento(app.state.ctx.torre?.lord100, app.state.ctx.piso ?? app.state.ctx.pisoMax, 'caza');
  if (ev) return ev;
  if (!practica && pj.hp.actual <= 0) return 'Sin puntos de golpe no puedes salir a cazar: descansa primero (o practica).';
  if (!practica && app.actividadEnCurso()) return textoBloqueo(app);
  if (!practica && j.horas >= HORAS_MAX) return 'Hoy ya no te quedan fuerzas: pasa el día (🌙 arriba) o vuelve mañana.';
  return '';
}

function vistaCotos(app, pj, practica, piso) {
  const sel = zonaCaza(app.ui.zonaCaza) ?? ZONAS[0];
  const lista = presasDeZona(sel.id, piso);
  const j = app.horasHoy();
  return html`<div class="min-surface">
    <ol class="min-shaft" aria-label="Cotos de caza">${ZONAS.map((z) => html`<li><button type="button" class="min-stratum ${z.id === sel.id ? 'is-sel' : ''}" data-zona-c="${z.id}" aria-pressed="${z.id === sel.id}">
      <span class="min-stratum__n">${z.id}</span><span class="min-stratum__body"><b>${z.nombre}</b><small>CD ${z.cd}</small></span></button></li>`)}</ol>
    <div class="min-work"><div class="card min-floor-card">
      <header><h3>${sel.nombre} <small class="muted">· coto ${sel.id} · CD ${sel.cd}</small></h3><p class="muted">${sel.texto}</p></header>
      ${piso && lista.some((p) => p.piso) ? html`<p class="muted"><small>🗼 Piso ${piso} · ${pisoDe(piso)?.nombre}: también rondan sus criaturas.</small></p>` : ''}
      <ul class="caza-presas">${lista.map((p) => html`<li><span class="caza-presa__icon" aria-hidden="true">${p.icono}</span><b>${p.nombre}</b> <small class="muted">${TIPO[p.tipo]}${p.vivo ? ` · viva ${p.vivo} PO` : ' · no se captura viva'}</small></li>`)}</ul>
      <p class="muted"><small>Rastrear: ${pj.rastreo.fuente} ${signo(pj.rastreo.valor)} · Acechar: ${pj.acecho.fuente} ${signo(pj.acecho.valor)} · Abatir: ${pj.punteria.fuente} ${signo(pj.punteria.valor)} · Capturar: ${signo(pj.captura.valor)} (${pj.trampas.con.length ? pj.trampas.con.join(', ') : 'sin lazo, red ni trampa'}).</small></p>
      <div class="min-prospect"><div><p><b>🏹 Salir a cazar</b></p><p class="muted"><small>${practica ? 'Práctica: sin consecuencias.' : `Cada rastreo dura 1 hora. Te quedan ${Math.max(0, HORAS_MAX - j.horas)} h hoy (${Math.max(0, HORAS_DIA - j.horas)} sin forzar).`}</small></p></div>
        <button type="button" class="btn btn--gold" data-c="salir" ${aviso(app, pj, practica) ? 'disabled' : ''}>Salir a cazar</button></div>
    </div></div>
  </div>`;
}

function vistaTablon(app, pj, est, practica, piso) {
  const { ctx, pjId } = app.state;
  const hechos = est.hechos?.dia === ctx.dia ? est.hechos.ids : [];
  const lista = tablon({ pjId, dia: ctx.dia, nivel: pj.nivel, piso });
  return html`<div class="card caza-tablon">
    <h3>📜 Tablón de recompensas <small class="muted">· día ${ctx.dia}</small></h3>
    <p class="muted"><small>Cada día hay tres contratos. Cobras más si lo traes vivo; algunos sólo pagan vivo. No todos los buscados son culpables: investiga antes de decidir.</small></p>
    <ul class="caza-contratos">${lista.map((c) => html`<li class="caza-contrato ${hechos.includes(c.id) ? 'is-done' : ''}">
      <div><b>SE BUSCA: ${c.objetivo}</b> <small class="muted">${c.raza}</small><br><small>${c.texto} · zona ${c.zona} (CD ${zonaCaza(c.zona).cd})</small></div>
      <div class="caza-contrato__pago"><b>${c.pagoVivo} PO</b> vivo<br><small>${c.soloVivo ? 'sólo vivo' : `${c.pagoMuerto} PO muerto`}</small></div>
      <button type="button" class="btn btn--gold btn--sm" data-contrato="${c.id}" ${hechos.includes(c.id) || aviso(app, pj, practica) ? 'disabled' : ''}>${hechos.includes(c.id) ? 'Hecho' : 'Aceptar'}</button>
    </li>`)}</ul>
  </div>`;
}

function vistaEscena(e, pj) {
  const z = zonaCaza(e.zona);
  const c = e.contrato;
  const p = e.presa;
  const ult = [...e.log].reverse().find((x) => x.tirada)?.tirada;
  const acciones = c ? accionesContrato(c, e) : accionesCaceria(p, pj, e);
  return html`<section class="card caza-escena">
    <header><h3>${c ? `📜 ${c.objetivo}` : `🏹 ${z.nombre}`} <small class="muted">· ${e.practica ? 'práctica' : `${horasTxt(e.horas)} fuera`} · ${e.dano ? `−${e.dano} PG` : 'sin heridas'}</small></h3>
      ${c ? html`<p class="muted"><small>${c.texto} · ${c.pagoVivo} PO vivo${c.soloVivo ? ' (sólo vivo)' : ` · ${c.pagoMuerto} PO muerto`} · pistas: ${c.pistas.length}</small></p>` : ''}
      ${c && veredicto(c) ? html`<p class="caza-veredicto">🧭 ${veredicto(c)}</p>` : ''}</header>
    ${p ? html`<div class="caza-encuentro"><span class="caza-presa__icon" aria-hidden="true">${p.icono}</span><div><b>${p.nombre}</b><br><small class="muted">${TIPO[p.tipo]}${p.dano ? ` · si falla, ataca (${p.dano})` : ''}${e.ventaja ? ' · ✅ tienes ventaja' : ''}</small></div></div>` : ''}
    ${ult ? tiradaHtml(ult) : ''}
    <div class="caza-acciones">${acciones.map((a) => html`<button type="button" class="btn ${a.primaria ? 'btn--gold' : 'btn--ghost'}" data-accion-c="${a.id}" ${a.off ? 'disabled' : ''} title="${a.titulo ?? ''}">${a.texto}</button>`)}</div>
    <ol class="caza-log">${[...e.log].reverse().slice(0, 12).map((x) => html`<li class="${x.bueno ? 'is-good' : x.malo ? 'is-bad' : ''}">${x.texto}</li>`)}</ol>
  </section>`;
}

function accionesCaceria(p, pj, e) {
  const sinHora = !e.practica && e.horasBase + e.horas + 1 > HORAS_MAX;
  if (!p) return [{ id: 'rastrear', texto: `👣 Rastrear (1 h) ${signo(pj.rastreo.valor)}`, primaria: true, off: sinHora }, { id: 'volver', texto: '🏠 Volver con lo cazado' }];
  const capturable = p.vivo && pj.trampas.tipos.has(p.tipo);
  return [
    { id: 'acechar', texto: `🤫 Acechar ${signo(pj.acecho.valor)}`, off: e.ventaja },
    { id: 'abatir', texto: `🏹 Abatir ${signo(pj.punteria.valor)}`, primaria: true },
    { id: 'capturar', texto: `🪤 Capturar vivo ${signo(pj.captura.valor)}`, off: !capturable, titulo: !p.vivo ? 'No se puede capturar viva.' : capturable ? 'CD +2. Vale más viva.' : 'Te falta un lazo, una red o una trampa adecuada.' },
    { id: 'soltar', texto: '🍃 Dejarla ir' },
  ];
}

function accionesContrato(c, e) {
  const sinHora = !e.practica && e.horasBase + e.horas + 1 > HORAS_MAX;
  if (c.estado === 'buscar') return [{ id: 'investigar', texto: '🔍 Investigar (1 h)', off: sinHora }, { id: 'rastrear', texto: '👣 Rastrear (1 h)', primaria: true, off: sinHora }, { id: 'abandonar', texto: '🏠 Abandonar el contrato' }];
  if (c.estado === 'encontrado') return [{ id: 'rendicion', texto: '🗣️ Pedir que se rinda', off: c.resistio }, { id: 'reducir', texto: '💪 Reducirlo', primaria: true }, { id: 'matar', texto: '⚔️ Matarlo' }, { id: 'dejar', texto: '🕊️ Dejarlo ir' }];
  if (c.estado === 'vivo' || c.estado === 'muerto') return [{ id: 'entregar', texto: `💰 Entregarlo (${c.estado === 'vivo' ? c.pagoVivo : c.pagoMuerto} PO)`, primaria: true }, { id: 'dejar', texto: '🕊️ Dejarlo ir' }];
  return [{ id: 'volver', texto: '🏠 Volver', primaria: true }];
}

function lateral(app, pj, escena) {
  return html`
    <section class="card min-miner-card">
      <h3>🏹 ${pj.nombre}</h3>
      <dl class="ofi-dl">
        <dt>Rastrear</dt><dd>${pj.rastreo.fuente} ${signo(pj.rastreo.valor)}</dd>
        <dt>Acechar</dt><dd>${pj.acecho.fuente} ${signo(pj.acecho.valor)}</dd>
        <dt>Abatir</dt><dd>${pj.punteria.fuente} + competencia ${signo(pj.punteria.valor)}</dd>
        <dt>Capturar</dt><dd>${signo(pj.captura.valor)} · ${pj.trampas.con.length ? pj.trampas.con.join(', ') : 'sin lazo, red ni trampa'}</dd>
        <dt>Investigar</dt><dd>${signo(pj.investigacion.valor)}</dd>
        <dt>Rendición</dt><dd>${pj.labia.fuente} ${signo(pj.labia.valor)}</dd>
      </dl>
      ${pj.afinidades.length ? html`<div class="min-aff">${pj.afinidades.map((a) => html`<p><span class="badge badge--accent">${a.nombre}</span> <small class="muted">${a.texto}</small></p>`)}</div>` : ''}
    </section>
    ${lineaInspiracion(app.state.character, escena)}
    ${tarjetaMaestria(app, 'caza', pj, CAZA.especialidades)}
    ${tarjetaComprador(app, 'caza', { compacta: true })}
    <p class="muted min-unit"><small>📦 ${CAZA.unidad.nota}</small></p>`;
}

function conectar(el, app, meta, { pj, est, practica, escena, piso }) {
  const { character, sheet, ctx, pjId } = app.state;
  // Siempre la vista viva: tras un commit, la pantalla se vuelve a montar en otro elemento (AgSt 1.96).
  const rerender = () => app.render();

  async function guardar(e) {
    if (e.practica) { app.ui.salidaCaza = e; return rerender(); }
    return app.commit(guardarEstado(character, 'caza', { ...est, escena: e }), [], { publicar: false });
  }

  async function finalizar(e) {
    const res = resultadoCaza(e);
    const c = e.contrato;
    const hechos = est.hechos?.dia === ctx.dia ? est.hechos.ids : [];
    const titulo = c ? `Contrato: ${c.objetivo}` : `Cacería en ${zonaCaza(e.zona).nombre.toLowerCase()}`;
    if (e.practica) { app.ui.salidaCaza = null; rerender(); }
    const rec = aplicarRecompensa(character, {
      inspUsada: e.inspUsada, oficio: 'caza', def: DEF, rangoExtra: pj.rangoExtra, modo: c ? 'contrato' : 'caceria', titulo, lugar: `${piso ? `Piso ${piso} · ` : ''}zona ${e.zona}`,
      lotes: res.lotes, xp: res.xp, dano: res.dano, gastoCp: 0, ganaCp: res.ganaCp, horas: res.horas, horasInicio: e.horasBase, dia: e.dia, agotado: e.agotado,
      hpMax: sheet.hp.max, practica: e.practica, notas: res.notas,
      estado: { escena: null, hechos: { dia: ctx.dia, ids: c ? [...new Set([...hechos, c.id])] : hechos } },
    });
    if (!e.practica) { await app.commit(rec.character, rec.events); app.sincronizarFranja(); app.presionar(e.piso, res.presion); }
    const ir = await mostrarRecompensa({ resumen: rec.resumen, def: DEF, oficio: meta, titulo, subtitulo: res.notas || (res.lotes.length ? 'Vuelves con lo cazado.' : 'Vuelves con las manos vacías.'), tono: res.lotes.length || res.ganaCp ? 'bueno' : 'neutro', eventos: [] });
    await trasRecompensa(app, 'caza', ir, rec.resumen);
  }

  async function jugar(accion) {
    if (accion === 'volver' || accion === 'abandonar') return finalizar({ ...escena, fin: escena.fin ?? 'volver' });
    const r = escena.contrato ? accionContrato(escena, accion, pj) : accionCaceria(escena, accion, pj);
    if (r.error) return toast(r.error, { type: 'warning' });
    const e = r.escena;
    const hpLeft = pj.hp.actual - e.dano;
    if (!e.practica && hpLeft <= 0) { toast('Caes inconsciente: te traen de vuelta con lo que llevabas.', { type: 'warning' }); return finalizar(e); }
    if (e.fin) return finalizar(e);
    return guardar(e);
  }

  el.onclick = async (ev) => {
    const t = ev.target;
    const z = t.closest('[data-zona-c]')?.dataset.zonaC;
    if (z) { app.ui.zonaCaza = z; return rerender(); }
    const m2 = t.closest('[data-modo-c]')?.dataset.modoC;
    if (m2) { app.ui.modoCaza = m2; return rerender(); }
    const esp = t.closest('[data-especialidad]')?.dataset.especialidad;
    if (esp) return especialidadUI(app, 'caza', meta, CAZA.especialidades, esp, pj.rangoExtra);
    if (t.closest('[data-inspiracion]')) return inspiracionUI(app);
    const acc = t.closest('[data-accion-c]')?.dataset.accionC;
    if (acc) return bloquear(el, () => jugar(acc), 'Algo salió mal en la cacería.');
    const cid = t.closest('[data-contrato]')?.dataset.contrato;
    const j = app.horasHoy();
    const muerto = (cid || t.closest('[data-c="salir"]')) && aviso(app, pj, practica);
    if (muerto) return toast(muerto, { type: 'warning' });
    if (cid) {
      const c = tablon({ pjId, dia: ctx.dia, nivel: pj.nivel, piso }).find((x) => x.id === cid);
      const seed = practica ? `practica:${Date.now()}` : `${pjId}:${ctx.dia}:caza:${cid}`;
      const r = nuevaSalida({ modo: 'contrato', seed, dia: ctx.dia, horasBase: practica ? 0 : j.horas, practica, agotado: !practica && j.agotado, piso, contrato: c });
      if (r.error) return toast(r.error, { type: 'warning' });
      return bloquear(el, () => guardar(r.escena));
    }
    const m = t.closest('[data-c]')?.dataset.c;
    if (m === 'volver-lobby') return app.irA({ oficio: null });
    if (m === 'practica') { app.ui.practicaCaza = !practica; app.ui.salidaCaza = null; return rerender(); }
    if (m === 'salir') {
      const zona = zonaCaza(app.ui.zonaCaza) ?? ZONAS[0];
      const seed = practica ? `practica:${Date.now()}` : `${pjId}:${ctx.dia}:caza:${zona.id}:${j.horas}:${app.marcaTirada()}`;
      const r = nuevaSalida({ modo: 'caceria', zonaId: zona.id, seed, dia: ctx.dia, horasBase: practica ? 0 : j.horas, practica, agotado: !practica && j.agotado, piso });
      if (r.error) return toast(r.error, { type: 'warning' });
      return bloquear(el, () => guardar(r.escena));
    }
    return undefined;
  };
}
