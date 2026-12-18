// Pantalla de Pesca: el mapa de aguas, Pescar Yo (la salida) y Pescar Rápido
// (la jornada). Toda la lógica está en domain/oficios/pesca; aquí sólo se
// pinta y se guardan los pasos.
//
// La salida en curso se guarda en la ficha tras cada acción (recargar no
// cambia nada: las tiradas tienen semilla). La práctica vive sólo en memoria.
import { html, setHtml } from '../../../ui/dom.js';
import { formatCp } from '../../../domain/money.js';
import { toast } from '../../../ui/feedback.js';
import { HORAS_DIA, HORAS_MAX } from '../../../domain/oficios/core/estado.js';
import { aplicarRecompensa, guardarEstado } from '../../../domain/oficios/core/recompensas.js';
import { PESCA as P, ZONAS, DEF, zona as zonaDe, especie } from '../../../domain/oficios/pesca/datos.js';
import { pescaVacia } from '../../../domain/oficios/pesca/estado.js';
import { perfilPescador, canasRotas } from '../../../domain/oficios/pesca/perfil.js';
import { nuevaSalida, actuar, acciones, resultado, sobreResistencia, bonoPelea, POSTURAS, FINALES } from '../../../domain/oficios/pesca/lance.js';
import { pescarRapido, estimacion } from '../../../domain/oficios/pesca/jornada.js';
import { aplicarColores, gema, lote, signo, tirada as tiradaHtml, horasTxt } from '../comun.js';
import { mostrarRecompensa } from '../recompensa.js';
import { trasRecompensa } from '../despues.js';
import { tarjetaComprador } from '../bolsas.js';
import { inspiracionUI, tarjetaHerramienta, tarjetaMaestria, especialidadUI, repararUI, repararConjuroUI, bloquear, esperar, animarTrabajo, lineaLuz } from '../lateral.js';
import { textoBloqueo, avisoOficio } from '../actividad.js';
import { seGastaLuz } from '../../../domain/oficios/core/luz.js';
import { agua, muelle, colorTension } from './escenas.js';

/** En el abismo hace falta luz: ¿se gasta la del inventario? → índice del objeto o null. */
function luzSeGasta(pj, seed) {
  if (!seGastaLuz(pj.ilum, seed)) return null;
  toast(`🕯️ Tu ${pj.ilum.luz.nombre.toLowerCase()} se gastó.`, { type: 'info' });
  return pj.ilum.luz.index;
}

const MOTIVOS = {
  retirada: { texto: 'Vuelves a tierra con tu pesca.', tono: 'bueno' },
  inconsciente: { texto: 'Caes inconsciente y te sacan del agua con lo que llevabas.', tono: 'malo' },
};
const BANDAS_TXT = {
  incidente: 'Un 1 natural: algo sale mal.',
  grave: 'Mala jornada: los peces no quieren saber nada.',
  fallo: 'Jornada floja, pero algo sacas.',
  exito: 'Buena jornada de pesca.',
  fina: 'Jornada excelente: piezas grandes.',
  hallazgo: '¡Un 20 natural! Hallazgo en el agua.',
};
const ACCIONES = {
  lanzar: { icono: '🎣', nombre: 'Lanzar', horas: 1 },
  volver: { icono: '🏠', nombre: 'Volver a tierra', horas: 0 },
  recoger: { icono: '🌀', nombre: 'Recoger sedal', horas: 0 },
  tirar: { icono: '💪', nombre: 'Tirón fuerte', horas: 0 },
  aflojar: { icono: '〰️', nombre: 'Dar sedal', horas: 0 },
  cortar: { icono: '✂️', nombre: 'Cortar', horas: 0 },
};
const NOMBRES = { destreza: 'Destreza', sabiduria: 'Sabiduría' };

export function renderPantalla(el, app, meta) {
  const { character, sheet, ctx } = app.state;
  const pj = perfilPescador(character, sheet, { dia: app.state.ctx?.dia });
  const est = character.oficios?.estado?.pesca ?? pescaVacia();
  const real = est.escena && !est.escena.practica ? est.escena : null;
  const practica = !real && (!ctx.puede || app.ui.practicaPesca === true);
  const escena = app.ui.verFinPesca ?? real ?? (practica ? app.ui.salidaPractica ?? null : null);
  const modo = app.ui.modoPesca ?? 'salida';
  const anim = app.ui.animPesca ?? null;
  app.ui.animPesca = null;

  setHtml(el, html`
    <div class="min-layout">
      <div class="min-main">
        <div class="min-nav">
          <button type="button" class="btn btn--ghost btn--sm" data-p="volver-lobby">← Todos los oficios</button>
          <h2 class="min-title">${meta.icono} ${meta.nombre}</h2>
          <button type="button" class="btn btn--ghost btn--sm" data-guia="pesca">📖 Guía</button>
          <button type="button" class="chip-toggle ${practica ? 'is-on' : ''}" data-p="practica" ${real || !ctx.puede ? 'disabled' : ''} title="La práctica no da botín ni maestría, pero tampoco cuesta horas, PG ni dinero.">🎯 Práctica</button>
        </div>
        ${escena ? vistaSalida(escena, pj, app, anim) : vistaOrilla(app, pj, practica, modo)}
      </div>
      <aside class="min-side">${lateral(app, pj, escena)}</aside>
    </div>`);
  aplicarColores(el);
  for (const f of el.querySelectorAll('.ofi-bar__fill[data-i]')) f.style.width = `${f.dataset.i}%`;
  for (const f of el.querySelectorAll('[data-w]')) f.style.width = `${f.dataset.w}%`;
  conectar(el, app, meta, { pj, est, practica, escena });
}

// ── La orilla: zonas y modos ──────────────────────────────────────────────

function vistaOrilla(app, pj, practica, modo) {
  const sel = zonaDe(app.ui.zona) ?? ZONAS[0];
  const j = app.horasHoy();
  const sinHoras = !practica && j.horas >= HORAS_MAX;
  const sinPg = !practica && pj.hp.actual <= 0;
  const otra = !practica && app.actividadEnCurso();
  const bloqueo = sinPg ? 'Sin puntos de golpe no puedes salir a pescar: descansa primero (o practica).'
    : otra ? textoBloqueo(app)
      : sinHoras ? 'Hoy ya no te quedan fuerzas: pasa el día (🌙 arriba) o vuelve mañana.' : '';
  return html`
    <div class="min-mouth fish-mouth">${muelle()}</div>
    <div class="min-surface">
      <ol class="min-shaft fish-waters" aria-label="Zonas de pesca">
        ${ZONAS.map((z) => {
          const debil = z.n > pj.resistencia;
          return html`<li><button type="button" class="min-stratum fish-zone ${z.id === sel.id ? 'is-sel' : ''}" data-zona="${z.id}" data-c="${z.agua}" aria-pressed="${z.id === sel.id}">
            <span class="min-stratum__n">${z.id}</span>
            <span class="min-stratum__body">
              <b>${z.nombre}</b>
              <small>CD ${z.cd} · ${z.barca ? (pj.barco ? `en «${pj.barco.nombre}» (+${pj.barco.bono} a la picada)` : 'en barca') : 'desde la orilla'}${z.oscura ? ' · 🌑 hace falta luz' : ''}${debil ? ' · ⚠️ tu caña sufre aquí' : ''}</small>
              <span class="min-stratum__ores">${[...new Set(z.lista)].map((id) => html`<i data-c="${especie(id)?.brillo}" title="${especie(id)?.nombre}"></i>`)}</span>
            </span>
          </button></li>`;
        })}
      </ol>
      <div class="min-work">
        <div class="ofi-seg" role="tablist" aria-label="Modo">
          <button type="button" role="tab" data-modo-p="salida" aria-selected="${modo === 'salida'}">🎣 Pescar Yo <small>la salida</small></button>
          <button type="button" role="tab" data-modo-p="rapido" aria-selected="${modo === 'rapido'}">⏱️ Pescar Rápido <small>la jornada</small></button>
        </div>
        ${avisoOficio(app, bloqueo)}
        ${sel.oscura && pj.ilum.modo === 'oscuras' ? html`<p class="ofi-warn">🌑 En ${sel.nombre.toLowerCase()} no se ve nada: sin luz (antorcha, lámpara, linterna…) ni visión en la oscuridad, la picada y la jornada van con desventaja.</p>` : ''}
        ${modo === 'salida' ? panelSalida(app, pj, sel, practica, Boolean(bloqueo)) : panelRapido(app, pj, sel, practica, Boolean(bloqueo))}
      </div>
    </div>`;
}

function especiesDe(z) {
  return html`<div class="fish-species">${[...new Set(z.lista)].map((id) => {
    const sp = especie(id);
    return html`<span class="fish-sp" title="${sp.precio} PO por pieza Normal">${gema(sp.color, sp.brillo, { size: 22, forma: sp.categoria })} ${sp.nombre} <small>${'●'.repeat(sp.fuerza)}</small></span>`;
  })}</div>`;
}

function panelSalida(app, pj, z, practica, bloqueado) {
  const j = app.horasHoy();
  const debil = z.n > pj.resistencia;
  return html`<div class="card min-floor-card">
    <header><h3>${z.nombre} <small class="muted">· zona ${z.id}</small></h3>
      <p class="muted">${practica ? 'Salida de práctica: sin consecuencias.' : `Cada lance dura 1 hora. Te quedan ${Math.max(0, HORAS_MAX - j.horas)} h hoy (${Math.max(0, HORAS_DIA - j.horas)} sin forzar).`}</p></header>
    ${especiesDe(z)}
    <div class="min-prospect">
      <div>
        <p><b>🎣 Salir a pescar</b></p>
        <p class="muted"><small>La picada: ${pj.lectura.fuente} ${signo(pj.lectura.valor)} contra CD ${z.cd}${pj.ventajaLectura ? ' · con ventaja' : ''}. La pelea: ${signo(bonoPelea({ rota: false }, pj))} contra CD ${z.cd}. Tu sedal aguanta ${Math.max(2, pj.sedal - (debil ? 2 : 0))} de tensión${debil ? ' (−2: tu caña no está hecha para esta zona)' : ''}.</small></p>
      </div>
      <button type="button" class="btn btn--gold" data-p="salir" ${bloqueado || (!practica && j.horas + 1 > HORAS_MAX) ? 'disabled' : ''}>Salir a pescar</button>
    </div>
  </div>`;
}

function panelRapido(app, pj, z, practica, bloqueado) {
  const j = app.horasHoy();
  const maxH = practica ? HORAS_DIA : Math.max(0, HORAS_MAX - j.horas);
  const h = Math.max(1, Math.min(maxH || 1, Number(app.ui.horasPesca) || Math.min(HORAS_DIA, Math.max(1, HORAS_DIA - j.horas)) || 1));
  const e = estimacion(pj, z.id, h);
  const forzadas = practica ? 0 : Math.max(0, j.horas + h - HORAS_DIA) - Math.max(0, j.horas - HORAS_DIA);
  return html`<div class="card min-rapid">
    <h3>Jornada en ${z.nombre} <small class="muted">· zona ${z.id}</small></h3>
    <p class="muted">Una tirada para toda la jornada: d20 ${signo(pj.B)} contra CD ${z.cd}. Fallar nunca deja con las manos vacías, pero aquí no salen Trofeos: eso sólo pasa pescando tú.</p>
    ${especiesDe(z)}
    <label class="field"><span class="field__label">Horas de pesca: <b data-horas-txt>${horasTxt(h)}</b></span>
      <input type="range" min="1" max="${Math.max(1, maxH)}" value="${h}" data-horas-p class="min-range" ${maxH < 1 ? 'disabled' : ''}></label>
    <div class="min-estimate">
      <span>≈ <b>${e.cargas}</b> ${e.cargas === 1 ? 'pieza' : 'piezas'}</span>
      <span>≈ <b>${e.valorPo}</b> PO</span>
      <span>Eficiencia <b>${Math.round(e.ef * 100)} %</b></span>
      ${!practica ? html`<span>+${P.xp.jornadaPorHoraYZona * h * z.n} XP</span>` : ''}
    </div>
    ${z.n > pj.resistencia ? html`<p class="ofi-warn">Tu ${pj.herramienta.nombre.toLowerCase()} no está hecha para esta zona: rinde la mitad.</p>` : ''}
    ${forzadas > 0 ? html`<p class="ofi-warn">Fuerzas ${horasTxt(forzadas)} más allá de las 8: salvación de Constitución (${signo(pj.salvacion.constitucion)}) por cada una o quedas agotado.</p>` : ''}
    <div class="min-rapid__run" data-run>
      <button type="button" class="btn btn--gold btn--lg" data-p="rapido" data-zona-r="${z.id}" ${bloqueado || maxH < 1 ? 'disabled' : ''}>⏱️ Pescar ${horasTxt(h)}</button>
    </div>
  </div>`;
}

// ── La salida en curso ────────────────────────────────────────────────────

function vistaSalida(e, pj, app, anim) {
  const z = zonaDe(e.zona);
  if (e.fase === 'fin' && !app.ui.verFinPesca) {
    return html`<section class="card min-choice"><h3>La salida terminó</h3><p>${e.log[e.log.length - 1]?.texto ?? ''}</p>
      <button type="button" class="btn btn--gold" data-p="recoger-fin">Recoger la pesca</button></section>`;
  }
  const acc = e.fase === 'fin' ? {} : acciones(e);
  const p = e.pez;
  const horas = e.horasBase + e.horas;
  const ultima = [...e.log].reverse().find((l) => l.tirada && l.ronda === e.ronda);
  const desc = {
    lanzar: `1 hora · ${pj.lectura.fuente} ${signo(pj.lectura.valor + e.bonoPicada)} contra CD ${z.cd}${e.ventajaPicada || pj.ventajaLectura ? ' con ventaja' : ''}`,
    volver: 'Terminas la salida con lo pescado',
    recoger: `d20 ${signo(bonoPelea(e, pj))} contra CD ${z.cd} · acerca 1 (2 si está quieto) · tensión +1`,
    tirar: 'Acerca 2 (3 si está quieto) · tensión +2 aunque falles; +4 si corre',
    aflojar: 'Si corre: tensión −3 y lo cansa. Si no: se aleja 2 (y si sacude, puede soltarse)',
    cortar: 'Sueltas al pez y vuelves a esperar',
  };
  const visibles = e.fase === 'pelea' ? ['recoger', 'tirar', 'aflojar', 'cortar'] : ['lanzar', 'volver'];
  return html`<section class="min-dig">
    <header class="min-dig__head">
      <h3>🎣 ${z.nombre} <small class="muted">· zona ${z.id}${e.practica ? ' · 🎯 práctica' : ''}</small></h3>
      <p class="min-dig__tags">${sobreResistencia(e, pj) ? html`<span class="min-tag is-bad" title="La zona supera la resistencia de tu caña: el sedal aguanta 2 menos.">Caña al límite</span>` : ''}${e.ventajaPicada ? html` <span class="min-tag">Banco de peces: ventaja</span>` : ''}${e.bonoPicada ? html` <span class="min-tag">Calma: +${e.bonoPicada}</span>` : ''}</p>
    </header>
    <div class="min-scene-wrap fish-scene-wrap">${agua(e, anim)}</div>
    ${p ? html`<p class="fish-pose fish-pose--${p.postura}" role="status" aria-live="polite">
      <span class="fish-pose__icon" aria-hidden="true">${POSTURAS[p.postura]?.icono}</span>
      <span><b>El pez: ${POSTURAS[p.postura]?.nombre}</b><small>${POSTURAS[p.postura]?.texto}</small></span></p>
    <div class="fish-fight">
      <div class="fish-meter"><span>Tensión del sedal</span>
        <div class="fish-meter__bar ${p.tension / p.tensionMax >= 0.85 ? 'is-bad' : p.tension / p.tensionMax >= 0.6 ? 'is-warn' : ''}"><span data-w="${Math.min(100, Math.round((p.tension / p.tensionMax) * 100))}" data-c="${colorTension(p.tension, p.tensionMax)}"></span></div>
        <small>${p.tension}/${p.tensionMax} · si pasa de ${p.tensionMax}, se rompe</small></div>
      <div class="fish-meter"><span>Distancia</span>
        <div class="fish-track">${Array.from({ length: p.distanciaInicial + 2 }, (_, i) => html`<i class="${i < p.distancia ? 'is-on' : ''}"></i>`)}</div>
        <small>${p.distancia} hasta la orilla</small></div>
      <div class="fish-meter"><span>Fuerza del pez</span>
        <b class="fish-force">${'●'.repeat(Math.min(7, p.fuerza))}<span class="muted">${'○'.repeat(Math.max(0, 5 - p.fuerza))}</span></b>
        <small>${p.aguante ? `aguante ${p.aguante}` : 'agotado: ya no tira'}</small></div>
    </div>` : ''}
    <div class="min-stats fish-stats">
      <div class="min-stat"><span>Capturas</span><b>${e.capturas.reduce((t, l) => t + l.n, 0)}</b><small>${e.trofeos ? `🏆 ${e.trofeos} · ` : ''}${e.perdidos} ${e.perdidos === 1 ? 'escapado' : 'escapados'}</small></div>
      <div class="min-stat ${!e.practica && horas > HORAS_DIA ? 'is-warn' : ''}"><span>Hora</span><b>${e.practica ? e.horas : horas}</b><small>${e.practica ? 'práctica' : `de ${HORAS_DIA} (máx. ${HORAS_MAX})`}</small></div>
      <div class="min-stat ${!e.practica && pj.hp.actual - e.dano <= pj.hp.max / 3 ? 'is-bad' : ''}"><span>PG</span><b>${e.practica ? '—' : Math.max(0, pj.hp.actual - e.dano)}</b><small>${e.dano ? `−${e.dano} en esta salida` : `de ${pj.hp.max}`}</small></div>
    </div>
    ${e.agotado ? html`<p class="ofi-warn">😩 Estás agotado: desventaja en las tiradas.</p>` : ''}
    ${ultima ? html`<div class="min-lastroll ${anim ? 'is-new' : ''}">${tiradaHtml(ultima.tirada)}</div>` : ''}
    <div class="min-actions fish-actions">
      ${visibles.map((id) => {
        const a = ACCIONES[id];
        return html`<button type="button" class="min-action min-action--${id}" data-accion-p="${id}" ${acc[id]?.ok ? '' : 'disabled'} title="${acc[id]?.razon || ''}">
          <span class="min-action__icon" aria-hidden="true">${a.icono}</span>
          <span class="min-action__name">${a.nombre}${a.horas ? html` <small>1 h</small>` : ''}</span>
          <span class="min-action__desc">${acc[id]?.ok || !acc[id]?.razon ? desc[id] : acc[id].razon}</span>
        </button>`;
      })}
    </div>
    ${e.capturas.length ? html`<div class="min-haul"><span class="muted">En la cesta:</span> ${resultado(e).lotes.map((l) => lote(l, DEF))}</div>` : ''}
    ${e.peces?.length ? html`<div class="fish-results"><span class="muted">Tus peces:</span>
      <ol>${e.peces.map((x, i) => {
        const f = FINALES[x.final] ?? FINALES.cansado;
        const nombre = x.final === 'capturado' ? `${especie(x.especie)?.nombre ?? 'Pez'}${x.calidad === 'excepcional' ? ' 🏆' : ''}` : x.fuerza >= 5 ? 'Algo enorme' : x.fuerza >= 3 ? 'Un pez con fuerza' : 'Un pez';
        return html`<li class="fish-result fish-result--${x.final === 'capturado' ? 'ok' : 'ko'} ${i === e.peces.length - 1 && anim ? 'is-new' : ''}" title="Hora ${x.ronda}">
          <span aria-hidden="true">${f.icono}</span> <b>${nombre}</b> <small>${f.texto}</small></li>`;
      })}</ol></div>` : ''}
    ${e.objetos?.length ? html`<div class="fish-results fish-results--junk"><span class="muted">Enganchado:</span>
      <ol>${e.objetos.map((o) => html`<li class="fish-result ${o.bueno ? 'fish-result--gem' : 'fish-result--junk'}" title="${o.desc}"><b>${o.nombre}</b>${o.bueno ? html` <small>¡bueno!</small>` : ''}</li>`)}</ol></div>` : ''}
    <ol class="min-log" aria-live="polite">
      ${[...e.log].reverse().slice(0, 8).map((l, i) => html`<li class="${l.bueno ? 'is-good' : l.malo ? 'is-bad' : ''} ${i === 0 && anim ? 'is-new' : ''}"><span class="min-log__h">${l.ronda ? `H${l.ronda}` : '·'}</span> ${l.texto}</li>`)}
    </ol>
  </section>`;
}

// ── Lateral: el pescador ──────────────────────────────────────────────────

function lateral(app, pj, escena) {
  const d = pj.desglose;
  const t = pj.herramienta;
  return html`
    <section class="card min-miner-card">
      <h3>🎣 ${pj.nombre}</h3>
      <div class="min-bonus fish-bonus"><b>${signo(pj.B)}</b><span>Bonificador de pesca<small>${NOMBRES[d.atributo]} ${signo(d.base)}${d.competencia ? ` · competencia ${signo(d.competencia)}` : ' · sin competencia con aparejos de pesca'}${d.maestria ? ` · maestría ${signo(d.maestria)}` : ''}</small></span></div>
      <dl class="ofi-dl">
        <dt>Leer el agua</dt><dd>${pj.lectura.fuente} ${signo(pj.lectura.valor)}</dd>
        <dt>Sedal</dt><dd>aguanta ${pj.sedal} de tensión</dd>
        <dt>Salvaciones</dt><dd>FUE ${signo(pj.salvacion.fuerza)} · CON ${signo(pj.salvacion.constitucion)}</dd>
      </dl>
      ${lineaLuz(pj)}
      <p class="muted"><small>La luz sólo hace falta en las zonas oscuras (el abismo marino).</small></p>
      ${pj.afinidades.length ? html`<div class="min-aff">${pj.afinidades.map((a) => html`<p><span class="badge badge--accent">${a.nombre}</span> <small class="muted">${a.texto}</small></p>`)}</div>` : ''}
    </section>
    ${tarjetaHerramienta({
      ficha: app.state.character,
      t, escena, rotos: canasRotas(app.state.character),
      detalle: `resistencia ${t.resistencia}${pj.resistencia > t.resistencia ? ` (+${pj.resistencia - t.resistencia})` : ''} (zonas ${ZONAS[0].id}–${ZONAS[Math.min(ZONAS.length, pj.resistencia) - 1]?.id ?? 'I'} sin problemas)`,
      consejo: 'Compra una caña en la Tienda (Almacén de la Gaviota).',
    })}
    ${tarjetaMaestria(app, 'pesca', pj, P.especialidades)}
    ${tarjetaComprador(app, 'pesca', { compacta: true })}
    <p class="muted min-unit"><small>🐟 ${P.unidad.nota}</small></p>`;
}

// ── Acciones ──────────────────────────────────────────────────────────────

function conectar(el, app, meta, { pj, est, practica, escena }) {
  const { character, ctx, pjId, sheet } = app.state;
  const rerender = () => app.render();
  const guardarSalida = (e) => {
    if (e?.practica) { app.ui.salidaPractica = e; rerender(); return Promise.resolve(); }
    return app.commit(guardarEstado(character, 'pesca', { ...est, escena: e }), [], { publicar: false });
  };

  async function finalizar(e) {
    const res = resultado(e);
    const motivo = MOTIVOS[res.motivo] ?? MOTIVOS.retirada;
    const z = zonaDe(e.zona);
    const titulo = `Salida a ${z.nombre.toLowerCase()}`;
    let r;
    if (e.practica) {
      app.ui.salidaPractica = null;
      r = aplicarRecompensa(character, { oficio: 'pesca', def: DEF, practica: true, lotes: res.lotes, hpMax: sheet.hp.max });
      r.resumen.dano = e.dano;
      rerender();
    } else {
      r = aplicarRecompensa(character, {
      inspUsada: e?.inspUsada,
        oficio: 'pesca', def: DEF, rangoExtra: pj.rangoExtra, modo: 'salida', titulo, lugar: `Zona ${z.id}`,
        lotes: res.lotes, xp: res.xp, dano: res.dano, gastoCp: 0, horas: res.horas, horasInicio: e.horasBase,
        dia: e.dia, agotado: e.agotado, herramienta: { index: pj.herramienta.index, muescas: res.muescas },
        luzGastada: z.oscura ? luzSeGasta(pj, `${e.seed}:luz`) : null,
        estado: { ...est, escena: null }, hpMax: sheet.hp.max,
        notas: `${motivo.texto} ${res.capturas} capturas${res.perdidos ? `, ${res.perdidos} escapados` : ''}.${res.objetos.length ? ` Enganchado: ${res.objetos.map((o) => o.nombre.toLowerCase()).join(', ')}.` : ''}`,
      });
      // Lo enganchado (basura o tesoro) va directo al inventario.
      for (const o of res.objetos) {
        r.character.equipment.items.push({
          name: o.nombre, quantity: 1, weight: o.peso || undefined,
          notes: `${o.desc}${o.valorCp ? ` Valor aproximado: ${formatCp(o.valorCp)}.` : ''} (Pescado en ${z.nombre.toLowerCase()}, día ${e.dia}.)`,
        });
      }
      await app.commit(r.character, r.events);
      app.sincronizarFranja();
    }
    const ir = await mostrarRecompensa({
      resumen: r.resumen, def: DEF, oficio: meta, titulo,
      subtitulo: `${motivo.texto}${res.capturas ? ` ${res.capturas} ${res.capturas === 1 ? 'captura' : 'capturas'}` : ''}${res.perdidos ? `, ${res.perdidos} ${res.perdidos === 1 ? 'se escapó' : 'se escaparon'}` : ''}.${res.objetos.length ? ` Al inventario: ${res.objetos.map((o) => o.nombre.toLowerCase()).join(', ')}.` : ''}`,
      tono: motivo.tono,
    });
    await trasRecompensa(app, 'pesca', ir, r.resumen);
  }

  async function jugar(accion) {
    const next = actuar(escena, accion, pj);
    if (JSON.stringify(next) === JSON.stringify(escena)) return;
    app.ui.animPesca = { tipo: accion };
    if (next.fase === 'fin' && next.ronda === 0) {
      // Volver sin haber lanzado: no hay nada que recoger.
      if (next.practica) { app.ui.salidaPractica = null; return rerender(); }
      return app.commit(guardarEstado(character, 'pesca', { ...est, escena: null }), [], { publicar: false });
    }
    if (next.fase === 'fin') {
      app.ui.verFinPesca = next;
      if (next.practica) rerender();
      else await guardarSalida(next);
      await esperar(next.fin?.motivo === 'retirada' ? 300 : 1100);
      app.ui.verFinPesca = null;
      return finalizar(next);
    }
    return guardarSalida(next);
  }

  async function rapido(zonaId) {
    const j = app.horasHoy();
    const h = Math.trunc(Number(el.querySelector('[data-horas-p]')?.value) || 1);
    const seed = practica ? `practica:${Date.now()}` : `${pjId}:${ctx.dia}:pesca-rapido:${j.horas}:${app.marcaTirada()}:${zonaId}`;
    const r = pescarRapido({ pj, zonaId, horas: h, seed, horasHoy: practica ? 0 : j.horas, agotado: !practica && j.agotado, practica });
    if (r.error) return toast(r.error, { type: 'warning' });
    animarTrabajo(el.querySelector('[data-run]'), `Pescando ${horasTxt(h)}…`, '🎣');
    await esperar(1400);
    const z = zonaDe(zonaId);
    const rec = aplicarRecompensa(character, {
      inspUsada: r?.inspUsada,
      oficio: 'pesca', def: DEF, rangoExtra: pj.rangoExtra, modo: 'jornada', titulo: `Jornada en ${z.nombre.toLowerCase()}`, lugar: `Zona ${z.id}`,
      lotes: r.lotes, xp: r.xp, dano: r.dano, gastoCp: 0, horas: r.horas, horasInicio: j.horas, dia: ctx.dia, agotado: r.agotado,
      luzGastada: !practica && z.oscura ? luzSeGasta(pj, `${seed}:luz`) : null,
      herramienta: { index: pj.herramienta.index, muescas: r.muescas }, hpMax: sheet.hp.max, practica,
      notas: r.eventos.map((x) => x.texto).join(' '),
    });
    if (practica) rerender();
    else { await app.commit(rec.character, rec.events); app.sincronizarFranja(); }
    const ir = await mostrarRecompensa({
      resumen: rec.resumen, def: DEF, oficio: meta, titulo: `Jornada en ${z.nombre.toLowerCase()}`,
      subtitulo: `${horasTxt(h)} de pesca. ${BANDAS_TXT[r.banda]}`, tono: ['incidente', 'grave'].includes(r.banda) ? 'malo' : 'bueno',
      tirada: r.tirada, eventos: r.eventos,
    });
    await trasRecompensa(app, 'pesca', ir, rec.resumen);
  }

  el.onclick = async (ev) => {
    const t = ev.target;
    const zona = t.closest('[data-zona]')?.dataset.zona;
    if (zona) { app.ui.zona = zona; return rerender(); }
    const modo = t.closest('[data-modo-p]')?.dataset.modoP;
    if (modo) { app.ui.modoPesca = modo; return rerender(); }
    const esp = t.closest('[data-especialidad]')?.dataset.especialidad;
    if (esp) return especialidadUI(app, 'pesca', meta, P.especialidades, esp, pj.rangoExtra);
    if (t.closest('[data-inspiracion]')) return inspiracionUI(app);
    const rc = t.closest('[data-reparar-conjuro]');
    if (rc) return repararConjuroUI(app, Number(rc.dataset.repararConjuro));
    const rep = t.closest('[data-reparar]');
    if (rep) return repararUI(app, Number(rep.dataset.reparar), Number(rep.dataset.precio));
    const accion = t.closest('[data-accion-p]')?.dataset.accionP;
    if (accion) return bloquear(el, () => jugar(accion), 'Algo salió mal en el agua.');
    const m = t.closest('[data-p]')?.dataset.p;
    if (!m) return;
    if (m === 'volver-lobby') return app.irA({ oficio: null });
    if (m === 'practica') { app.ui.practicaPesca = !practica; app.ui.salidaPractica = null; return rerender(); }
    if (m === 'recoger-fin') return bloquear(el, () => finalizar(escena));
    if (m === 'salir') {
      const j = app.horasHoy();
      const z = zonaDe(app.ui.zona) ?? ZONAS[0];
      const seed = practica ? `practica:${Date.now()}` : `${pjId}:${ctx.dia}:pesca:${z.id}:${j.horas}:${app.marcaTirada()}`;
      const e = nuevaSalida({ seed, zonaId: z.id, dia: ctx.dia, horasBase: practica ? 0 : j.horas, agotado: !practica && j.agotado, practica });
      if (e.error) return toast(e.error, { type: 'warning' });
      return bloquear(el, () => guardarSalida(e));
    }
    if (m === 'rapido') return bloquear(el, () => rapido(t.closest('[data-p]').dataset.zonaR));
  };
  el.oninput = (ev) => {
    if (!ev.target.matches('[data-horas-p]')) return;
    const h = Number(ev.target.value);
    const txt = el.querySelector('[data-horas-txt]');
    if (txt) txt.textContent = horasTxt(h);
    const btn = el.querySelector('[data-p="rapido"]');
    if (btn) btn.textContent = `⏱️ Pescar ${horasTxt(h)}`;
  };
  el.onchange = (ev) => {
    if (!ev.target.matches('[data-horas-p]')) return;
    app.ui.horasPesca = Number(ev.target.value);
    rerender();
  };
}
