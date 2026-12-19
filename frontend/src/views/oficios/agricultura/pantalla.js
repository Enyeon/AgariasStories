// Pantalla de Agricultura: tu huerto (Cultivar Yo), que crece con los días
// del mercado, y el jornal en granjas ajenas (Cultivar Rápido). Toda la
// lógica está en domain/oficios/agricultura; aquí sólo se pinta y se guarda.
import { textoBloqueo, avisoOficio } from '../actividad.js';
import { html, setHtml } from '../../../ui/dom.js';
import { openDialog, toast, confirmDialog } from '../../../ui/feedback.js';
import { formatCp, pay } from '../../../domain/money.js';
import { HORAS_DIA, HORAS_MAX } from '../../../domain/oficios/core/estado.js';
import { aplicarRecompensa, guardarEstado } from '../../../domain/oficios/core/recompensas.js';
import { cansancio } from '../../../domain/oficios/core/cansancio.js';
import { AGRICULTURA as A, TIERRAS, DEF, tierra as tierraDe, cultivo as cultivoDe } from '../../../domain/oficios/agricultura/datos.js';
import { perfilAgricultor, aperosRotos } from '../../../domain/oficios/agricultura/perfil.js';
import { MEDIOS, TIPOS_SEMILLA, mediaDeTierra, tipoDeTierra, idPropio, normFicha, registrarSemillas, semillasEnInventario, gastarSemilla, necesitaRiego } from '../../../domain/oficios/agricultura/semillas.js';
import { huertoDe, avanzar, faseDe, accionesDe, trabajar, precioAbono, diasParaCosecha, torreDe, aptoTorre, regadaEl, multTorre } from '../../../domain/oficios/agricultura/huerto.js';
import { cultivarRapido, estimacion } from '../../../domain/oficios/agricultura/jornada.js';
import { aplicarColores, gema, signo, horasTxt } from '../comun.js';
import { mostrarRecompensa } from '../recompensa.js';
import { trasRecompensa } from '../despues.js';
import { tarjetaComprador } from '../bolsas.js';
import { inspiracionUI, tarjetaHerramienta, tarjetaMaestria, especialidadUI, repararUI, repararConjuroUI, bloquear, esperar, animarTrabajo } from '../lateral.js';
import { planta } from './escenas.js';
import { RANGOS } from '../../../domain/oficios/core/maestria.js';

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
  registrarSemillas(est.semillas);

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
        <div data-vista>${modo === 'huerto' ? vistaHuerto(app, pj, h0, est) : vistaRapido(app, pj, practica)}</div>
      </div>
      <aside class="min-side">${lateral(app, pj)}</aside>
    </div>`);
  pintado(el);
  conectar(el, app, meta, { pj, est, h0, practica });
}

/** Colores y barras de lo recién pintado (CSSOM: sin estilos en línea). */
function pintado(root) {
  aplicarColores(root);
  for (const f of root.querySelectorAll('.ofi-bar__fill[data-i]')) f.style.width = `${f.dataset.i}%`;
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

/** Lo que hace falta para pintar el huerto por partes sin recalcularlo todo. */
function datosHuerto(app, pj, h, est) {
  const { ctx } = app.state;
  const j = app.horasHoy();
  const libres = Math.max(0, HORAS_MAX - j.horas);
  const sel = Math.max(0, Math.min(h.parcelas.length - 1, Number(app.ui.parcela) || 0));
  const fichas = est?.semillas ?? {};
  return {
    ctx, sel, p: h.parcelas[sel], fichas,
    acc: accionesDe(h, sel, pj, { dia: ctx.dia, horasLibres: libres }),
    bloqueado: pj.hp.actual <= 0 || Boolean(app.actividadEnCurso()),
    inventario: semillasEnInventario(app.state.character, fichas),
  };
}

/**
 * La semilla elegida: una de la tabla (id del cultivo) o una del inventario
 * («inv:<clave>»). → { id, cultivo, inv?, ficha? } o null
 */
function semillaElegida(app, d) {
  const v = app.ui.semilla;
  if (typeof v !== 'string') return null;
  if (v.startsWith('inv:')) {
    const inv = d.inventario.find((x) => x.clave === v.slice(4));
    if (!inv?.ficha) return null;
    const id = idPropio(inv.ficha);
    return { id, cultivo: cultivoDe(id), inv, ficha: inv.ficha };
  }
  const c = cultivoDe(v);
  return c && !c.propio ? { id: v, cultivo: c } : null;
}

function botonSembrar(app, pj, d) {
  const e = semillaElegida(app, d);
  const libre = d.p && faseDe(d.p) === 'vacia';
  const caro = e && !e.inv && pj.dineroCp < e.cultivo.semillaCp;
  const razon = !libre ? 'Elige una parcela libre.' : !e ? 'Elige abajo qué sembrar.' : caro ? 'No te alcanza para las semillas.' : d.acc.sembrar.razon;
  const ok = libre && e && !caro && d.acc.sembrar.ok && !d.bloqueado;
  return html`<button type="button" class="btn btn--gold" data-accion-a="sembrar" ${ok ? '' : 'disabled'} title="${ok ? '' : razon}">🌱 Sembrar${e && libre ? ` ${e.cultivo.nombre.toLowerCase()}` : ''} (1 h)</button>`;
}

function vistaHuerto(app, pj, h, est) {
  const d = datosHuerto(app, pj, h, est);
  const { ctx, sel, acc } = d;
  const otra = app.actividadEnCurso();
  const regables = h.parcelas.filter((x) => x.cultivo && x.salud > 0 && necesitaRiego(x));
  const regadas = regables.filter((x) => regadaEl(x, ctx.dia)).length;
  return html`
    ${pj.hp.actual <= 0 ? html`<p class="ofi-warn">Sin puntos de golpe no puedes trabajar: descansa primero.</p>` : ''}
    ${otra ? avisoOficio(app, textoBloqueo(app)) : ''}
    <section class="card agr-garden">
      <header class="agr-garden__head">
        <div><h3>🌱 Tu huerto <small class="muted">· ${h.parcelas.length} parcelas</small></h3>
          <p class="muted"><small>Las plantas crecen un día cada vez que pasa el día del mercado. Si una noche no está regada, pierde salud. ${regadas}/${regables.length} regadas hoy.</small></p></div>
        <div class="agr-garden__btns">
          <button type="button" class="btn btn--gold" data-accion-a="regar" ${acc.regar.ok && !d.bloqueado ? '' : 'disabled'} title="${acc.regar.razon}">💧 Regar todo ${acc.regar.horas ? '(1 h)' : '(gratis)'}</button>
          <span data-sembrar>${botonSembrar(app, pj, d)}</span>
        </div>
      </header>
      <div class="agr-grid" role="list">
        ${h.parcelas.map((x, i) => {
          const f = faseDe(x);
          const c = cultivoDe(x.cultivo);
          const faltan = diasParaCosecha(x);
          const seca = c && f !== 'madura' && necesitaRiego(x) && !regadaEl(x, ctx.dia);
          return html`<button type="button" role="listitem" class="agr-plot agr-plot--${f} ${x.torre ? 'has-torre' : ''} ${i === sel ? 'is-sel' : ''}" data-parcela="${i}" aria-pressed="${i === sel}">
            ${planta(x)}
            <span class="agr-plot__name">${c ? c.nombre : `Parcela ${i + 1}`}</span>
            <span class="agr-plot__state">${f === 'creciendo' || f === 'brote' || f === 'semilla' ? `${faltan} ${faltan === 1 ? 'día' : 'días'}` : FASES[f]}</span>
            ${c ? html`<span class="agr-hearts" aria-label="Salud ${x.salud} de ${A.salud.max}">${Array.from({ length: A.salud.max }, (_, k) => html`<i class="${k < x.salud ? 'is-on' : ''}"></i>`)}</span>` : ''}
            ${c && f !== 'marchita' ? html`<span class="agr-plot__flags">${seca ? html`<b class="is-dry" title="Sin regar hoy">🏜️</b>` : necesitaRiego(x) ? '💧' : html`<span title="${MEDIOS[x.medio]?.nombre ?? ''}: no hace falta regarla">${MEDIOS[x.medio]?.icono ?? '🌱'}</span>`}${x.maleza ? `🌿${x.maleza > 1 ? x.maleza : ''}` : ''}${x.plaga ? '🐛' : ''}${x.abonada ? '🪣' : ''}</span>` : ''}
            ${x.torre ? html`<span class="agr-plot__torre" title="${torreDe(x.torre).nombre}">🪴${x.torre > 1 ? '×3' : '×2'}</span>` : ''}
          </button>`;
        })}
      </div>
    </section>
    <div data-panel>${panelParcela(app, pj, h, d)}</div>
    ${h.log.length ? html`<section class="card"><h4 class="min-sub">Diario del huerto</h4>
      <ol class="min-log">${h.log.slice(0, 10).map((l) => html`<li class="${l.bueno ? 'is-good' : l.malo ? 'is-bad' : ''}"><span class="min-log__h">D${l.dia}</span> ${l.texto}</li>`)}</ol></section>` : ''}`;
}

/** Grupos de semillas abiertos (se recuerdan mientras estás en la página). */
function abiertos(app, d) {
  if (!app.ui.agrAbiertos) {
    const e = semillaElegida(app, d);
    app.ui.agrAbiertos = { inv: true, [e && !e.inv ? e.cultivo.tierra : 'I']: true };
  }
  return app.ui.agrAbiertos;
}

const infoCultivo = (c) => `${c.dias} días · ${c.rendimiento} medidas · ${c.precio} PO c/u`;

function tarjetaInventario(app, x) {
  const id = `inv:${x.clave}`;
  const elegido = app.ui.semilla === id;
  const c = x.ficha ? cultivoDe(idPropio(x.ficha)) : null;
  const m = x.ficha ? MEDIOS[x.ficha.medio] : null;
  return html`<div class="agr-seedbox">
    <button type="button" class="agr-seed ${elegido ? 'is-sel' : ''} ${c ? '' : 'is-new'}" data-semilla="${id}" aria-pressed="${elegido}">
      ${c ? gema(c.color, c.brillo, { size: 20, forma: c.categoria }) : html`<span class="agr-seed__q" aria-hidden="true">❔</span>`}
      <span><b>${x.nombre}</b><small>${c
        ? `${c.nombre} · tierra ${c.tierra} · ${infoCultivo(c)} · ${m.icono} ${m.nombre.toLowerCase()}${x.ficha.riego ? '' : ' · no se riega'}`
        : 'Sin ficha: pide los datos a tu DM y rellénala.'}</small></span>
      <em>×${x.n}</em>
    </button>
    ${c ? html`<button type="button" class="icon-btn agr-seedbox__edit" data-ficha="${x.clave}" title="Editar la ficha" aria-label="Editar la ficha de ${x.nombre}">✏️</button>` : ''}
  </div>`;
}

/** La columna de goteo de una parcela libre: instalarla, mejorarla o quitarla (2.64). */
function cajaTorre(pj, p, acc, bloqueado) {
  const T = A.torre;
  const actual = torreDe(p.torre ?? 0);
  const sig = acc.torre.siguiente;
  const bloqueadaRango = sig && (pj.rango?.indice ?? 0) < sig.rango;
  if (!actual && bloqueadaRango) {
    return html`<p class="agr-torre agr-torre--lock"><span aria-hidden="true">🪴</span><small><b>Columnas de goteo</b>: desde el rango ${RANGOS[sig.rango]?.nombre ?? sig.rango} podrás poner caños con cántaro en tus parcelas y cosechar el doble de plantas pequeñas en el mismo sitio.</small></p>`;
  }
  return html`<div class="agr-torre">
    ${columnaSvg(p.torre ?? 0)}
    <div class="agr-torre__txt">
      <b>${actual ? `🪴 ${actual.nombre} (cosecha ×${actual.mult})` : '🪴 Columna de goteo'}</b>
      <small>${actual ? actual.texto : sig.texto} ${T.nota}</small>
      <div class="agr-torre__btns">
        ${sig ? html`<button type="button" class="btn btn--gold btn--sm" data-accion-a="torre" ${acc.torre.ok && !bloqueado ? '' : 'disabled'} title="${acc.torre.razon}">${actual ? 'Mejorar a' : 'Instalar'} ${sig.nombre.toLowerCase()} · ${formatCp(sig.precioCp)} · 1 h</button>` : ''}
        ${actual ? html`<button type="button" class="btn btn--ghost btn--sm" data-accion-a="quitarTorre" ${acc.quitarTorre.ok && !bloqueado ? '' : 'disabled'} title="${acc.quitarTorre.razon}">🧱 Quitar</button>` : ''}
      </div>
      ${sig && !acc.torre.ok && acc.torre.razon ? html`<small class="muted">${acc.torre.razon}</small>` : ''}
    </div>
  </div>`;
}

/** Dibujo de la columna: caño inclinado contra la cerca, con su cántaro arriba. */
function columnaSvg(nivel) {
  const ancho = nivel > 1 ? 16 : 11;
  return html`<svg class="agr-torre__svg" viewBox="0 0 90 90" aria-hidden="true">
    <rect x="0" y="0" width="90" height="70" class="agr-torre__cerca"/>
    <path d="M0 18 H90 M0 44 H90" class="agr-torre__liston"/>
    <path d="M4 86 Q45 80 86 86 L86 90 L4 90 Z" class="agr-soil"/>
    <line x1="22" y1="82" x2="62" y2="22" stroke-width="${ancho}" class="agr-torre__cano ${nivel ? '' : 'is-fantasma'}"/>
    <path d="M56 22 h12 l-2 -14 q-4 -6 -8 0 z" class="agr-torre__cantaro ${nivel ? '' : 'is-fantasma'}"/>
    ${nivel ? [0, 1, 2, 3, 4].map((k) => html`<circle cx="${26 + k * 8}" cy="${76 - k * 12}" r="${nivel > 1 ? 4.5 : 3.6}" class="agr-torre__mata"/>`) : ''}
  </svg>`;
}

function panelParcela(app, pj, h, d) {
  const { sel: i, p, acc, bloqueado } = d;
  const f = faseDe(p);
  const c = cultivoDe(p.cultivo);
  if (f === 'vacia') {
    const e = semillaElegida(app, d);
    const ab = abiertos(app, d);
    return html`<section class="card agr-panel">
      <h3>🌱 Parcela ${i + 1}: libre</h3>
      ${cajaTorre(pj, p, acc, bloqueado)}
      <p class="muted"><small>Elige qué sembrar y pulsa «Sembrar» arriba. Las semillas de la lista se pagan al sembrar; las de tu inventario se gastan (1 por parcela). Tus aperos rinden bien hasta la tierra ${TIERRAS[Math.min(TIERRAS.length, pj.nivel) - 1]?.id ?? 'I'}; más allá, la cosecha da la mitad.</small></p>
      ${d.inventario.length ? html`<details class="agr-land agr-land--inv" data-grupo="inv" ${ab.inv ? 'open' : ''}>
        <summary class="agr-land__name"><b>🎒 Semillas de tu inventario</b> <small class="muted">${d.inventario.length} ${d.inventario.length === 1 ? 'tipo' : 'tipos'}</small></summary>
        <div class="agr-seeds">${d.inventario.map((x) => tarjetaInventario(app, x))}</div>
      </details>` : ''}
      ${TIERRAS.map((t) => html`<details class="agr-land ${t.n > pj.nivel ? 'is-hard' : ''}" data-grupo="${t.id}" ${ab[t.id] ? 'open' : ''}>
        <summary class="agr-land__name"><b>${t.id} · ${t.nombre}</b> <small class="muted">CD ${t.cd}${t.invernadero ? ' · sin heladas' : ''}${t.n > pj.nivel ? ' · ⚠️ tus aperos no dan para tanto' : ''}</small>
          <span class="agr-land__mini" aria-hidden="true">${t.lista.map((id) => html`<i data-c="${cultivoDe(id).color}"></i>`)}</span></summary>
        <div class="agr-seeds">${t.lista.map((id) => {
          const s = cultivoDe(id);
          const elegido = e?.id === id;
          const noCabe = p.torre && !aptoTorre(id);
          return html`<button type="button" class="agr-seed ${elegido ? 'is-sel' : ''}" data-semilla="${id}" ${pj.dineroCp < s.semillaCp || noCabe ? 'disabled' : ''} aria-pressed="${elegido}" title="${noCabe ? 'No cabe en la columna de goteo' : ''}">
            ${gema(s.color, s.brillo, { size: 20, forma: s.categoria })}
            <span><b>${s.nombre}</b><small>${infoCultivo(s)}</small></span>
            <em>${formatCp(s.semillaCp)}</em>
          </button>`;
        })}</div>
      </details>`)}
    </section>`;
  }
  const t = tierraDe(c.tierra);
  const boton = (id, icono, texto) => html`<button type="button" class="min-action" data-accion-a="${id}" ${acc[id].ok && !bloqueado ? '' : 'disabled'} title="${acc[id].razon}">
    <span class="min-action__icon" aria-hidden="true">${icono}</span><span class="min-action__name">${texto.nombre} <small>${acc[id].horas ? '1 h' : ''}</small></span><span class="min-action__desc">${texto.desc}</span></button>`;
  const m = MEDIOS[p.medio] ?? MEDIOS.tierra;
  return html`<section class="card agr-panel">
    <h3>${c.nombre} <small class="muted">· parcela ${i + 1} · tierra ${t.id}</small></h3>
    <p class="agr-panel__state"><span class="badge">${FASES[f]}</span> ${f !== 'marchita' && f !== 'madura' ? html`<span class="muted">Día ${p.crecimiento} de ${c.dias}</span>` : ''}
      ${c.propio ? html`<span class="badge" title="${m.texto}">${m.icono} ${m.nombre}${p.riego ? '' : ' · no se riega'}</span>` : ''}
      ${p.torre ? html`<span class="badge badge--accent" title="${A.torre.nota}">🪴 ${torreDe(p.torre).nombre} · cosecha ×${multTorre(p)}</span>` : ''}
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

// ── Ficha de una semilla del inventario ───────────────────────────────────

const ROMANOS = TIERRAS.map((t) => t.id);
const TIPO_TXT = { hortaliza: 'Hortaliza', cereal: 'Cereal', fruta: 'Fruta', hierba: 'Hierba', rareza: 'Rareza', unico: 'Único' };

/** Pide la ficha de una semilla (con lo que diga el DM). → ficha o null */
function pedirFicha(semilla) {
  const previa = semilla.ficha;
  const sugerido = semilla.nombre.replace(/^\s*(semillas?|simientes?|bulbos?|esquejes?|esporas?)\s+(de(l)?\s+)?/i, '').trim();
  const nombre0 = previa?.nombre ?? (sugerido ? sugerido.charAt(0).toUpperCase() + sugerido.slice(1) : '');
  const nivel0 = previa?.nivel ?? 1;
  return openDialog({
    title: `🌱 Ficha: ${semilla.nombre}`,
    size: 'md',
    render(body, close) {
      setHtml(body, html`<form class="agr-ficha" novalidate>
        <p class="muted"><small>Pídele estos datos a tu DM. La ficha se guarda: la próxima semilla igual ya no te la pregunta.</small></p>
        <label class="field"><span class="field__label">¿Qué planta da?</span>
          <input class="input" name="nombre" maxlength="40" required value="${nombre0}" placeholder="p. ej. Flor lunar"></label>
        <label class="field"><span class="field__label">¿Qué tipo de semilla es?</span>
          <select class="select" name="tipo">${TIPOS_SEMILLA.map((x) => html`<option value="${x}" ${x === (previa?.tipo ?? tipoDeTierra(nivel0)) ? 'selected' : ''}>${TIPO_TXT[x]}</option>`)}</select></label>
        <fieldset class="field agr-ficha__row"><legend class="field__label">¿Se riega?</legend>
          <label><input type="radio" name="riego" value="si" ${previa?.riego === false ? '' : 'checked'}> Sí</label>
          <label><input type="radio" name="riego" value="no" ${previa?.riego === false ? 'checked' : ''}> No</label></fieldset>
        <label class="field"><span class="field__label">¿Dónde se planta?</span>
          <select class="select" name="medio">${Object.entries(MEDIOS).map(([k, m]) => html`<option value="${k}" ${k === (previa?.medio ?? 'tierra') ? 'selected' : ''}>${m.icono} ${m.nombre}</option>`)}</select>
          <small class="muted" data-medio-txt>${MEDIOS[previa?.medio ?? 'tierra'].texto}</small></label>
        <label class="field"><span class="field__label">Nivel (rareza)</span>
          <select class="select" name="nivel">${TIERRAS.map((t) => html`<option value="${t.n}" ${t.n === nivel0 ? 'selected' : ''}>${t.id} · ${t.nombre}</option>`)}</select></label>
        <p class="agr-ficha__prev" data-prev></p>
        <div class="dialog__actions"><button type="button" class="btn btn--ghost" data-v="no">Cancelar</button><button type="submit" class="btn btn--gold">Guardar ficha</button></div>
      </form>`);
      const form = body.querySelector('form');
      let tipoTocado = Boolean(previa);
      const prev = () => {
        const b = mediaDeTierra(Number(form.nivel.value));
        setHtml(body.querySelector('[data-prev]'), html`Tierra ${ROMANOS[Number(form.nivel.value) - 1]}: CD ${b.cd} · ${b.dias} días · ${b.rendimiento} medidas · <b>se vende a ${b.precio} PO</b> la medida · la semilla vale ${formatCp(b.semillaCp)}.`);
        body.querySelector('[data-medio-txt]').textContent = MEDIOS[form.medio.value]?.texto ?? '';
      };
      prev();
      form.addEventListener('change', (e) => {
        if (e.target.name === 'tipo') tipoTocado = true;
        if (e.target.name === 'nivel' && !tipoTocado) form.tipo.value = tipoDeTierra(Number(form.nivel.value));
        prev();
      });
      form.addEventListener('click', (e) => { if (e.target.closest('[data-v="no"]')) close(null); });
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const ficha = normFicha({
          nombre: form.nombre.value, tipo: form.tipo.value, riego: form.riego.value !== 'no', medio: form.medio.value, nivel: Number(form.nivel.value),
        });
        if (!ficha) { toast('Escribe qué planta da la semilla.', { type: 'warning' }); form.nombre.focus(); return; }
        close(ficha);
      });
      form.nombre.focus();
    },
  });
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
        ${otra ? avisoOficio(app, textoBloqueo(app)) : ''}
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
      ficha: app.state.character,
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

  // Repintar sólo un trozo (sin rehacer toda la página): elegir parcela,
  // semilla, tierra o modo no cambia la ficha, sólo lo que se ve.
  const zona = (sel, contenido) => {
    const z = el.querySelector(sel);
    if (!z) return false;
    setHtml(z, contenido);
    pintado(z);
    return true;
  };
  const modoActual = () => (practica ? 'rapido' : app.ui.modoAgr ?? 'huerto');
  const pintarVista = () => zona('[data-vista]', modoActual() === 'huerto' ? vistaHuerto(app, pj, h0, est) : vistaRapido(app, pj, practica));
  const marcar = (attr, valor) => {
    for (const b of el.querySelectorAll(`[${attr}]`)) {
      const on = b.getAttribute(attr) === String(valor);
      b.classList.toggle('is-sel', on);
      b.setAttribute('aria-pressed', String(on));
    }
  };
  function elegirParcela(i) {
    app.ui.parcela = i;
    marcar('data-parcela', i);
    const d = datosHuerto(app, pj, h0, est);
    zona('[data-panel]', panelParcela(app, pj, h0, d));
    zona('[data-sembrar]', botonSembrar(app, pj, d));
  }
  function elegirSemilla(id) {
    app.ui.semilla = id;
    marcar('data-semilla', id);
    zona('[data-sembrar]', botonSembrar(app, pj, datosHuerto(app, pj, h0, est)));
  }

  /** Rellena (o corrige) la ficha de una semilla del inventario y la elige. */
  async function ficha(clave) {
    const inv = semillasEnInventario(app.state.character, est.semillas ?? {}).find((x) => x.clave === clave);
    if (!inv) return toast('Esa semilla ya no está en tu inventario.', { type: 'warning' });
    const f = await pedirFicha(inv);
    if (!f) return undefined;
    registrarSemillas({ [clave]: f });
    app.ui.semilla = `inv:${clave}`;
    const c2 = guardarEstado(app.state.character, 'agricultura', { ...est, semillas: { ...(est.semillas ?? {}), [clave]: f } });
    await app.commit(c2, []);
    return toast(`📝 Ficha guardada: ${f.nombre}.`, { type: 'success' });
  }

  async function accion(id) {
    const j = app.horasHoy();
    const i = Math.max(0, Math.min(h0.parcelas.length - 1, Number(app.ui.parcela) || 0));
    const elegida = id === 'sembrar' ? semillaElegida(app, datosHuerto(app, pj, h0, est)) : null;
    if (id === 'sembrar' && !elegida) return toast('Elige qué sembrar.', { type: 'warning' });
    if (id === 'quitarTorre' && !(await confirmDialog({ title: '🧱 Quitar la columna', message: 'Se desmonta y no se devuelve el dinero.', confirmLabel: 'Quitar', danger: true }))) return undefined;
    const r = trabajar(h0, id, i, pj, {
      dia: ctx.dia, horasLibres: HORAS_MAX - j.horas, agotado: j.agotado,
      cultivoId: elegida?.id ?? null, cuidado: elegida?.ficha ?? null, seed: `${pjId}:${ctx.dia}`,
    });
    if (r.error) return toast(r.error, { type: 'warning' });
    if (id === 'sembrar' && !elegida.inv) app.ui.semilla = null;
    const horasDespues = j.horas + r.horas;
    const cans = cansancio({ pj, seed: `${pjId}:${ctx.dia}:agr`, desde: j.horas, hasta: horasDespues, agotado: j.agotado });
    if (r.cosecha) {
      const c = cultivoDe(h0.parcelas[i].cultivo);
      const rec = aplicarRecompensa(character, {
        oficio: 'agricultura', def: DEF, rangoExtra: pj.rangoExtra, modo: 'cosecha', titulo: `Cosecha de ${c.nombre.toLowerCase()}`, lugar: `Tu huerto · tierra ${c.tierra}`,
        lotes: r.cosecha.lotes, xp: r.cosecha.xp, dano: 0, gastoCp: 0, horas: r.horas, horasInicio: j.horas, dia: ctx.dia, agotado: cans.agotado,
        herramienta: { index: pj.herramienta.index, muescas: r.muescas ?? 0 }, estado: { ...est, huerto: r.huerto }, hpMax: sheet.hp.max, inspUsada: r.inspUsada,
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
    let c2 = guardarEstado(character, 'agricultura', { ...est, huerto: r.huerto, ...(r.inspUsada ? { inspUsada: true } : {}) }, { dia: ctx.dia, horas: horasDespues });
    if (r.semillaPropia) {
      if (!gastarSemilla(c2, elegida.inv.clave)) return toast('Esa semilla ya no está en tu inventario.', { type: 'warning' });
      if (elegida.inv.n <= 1) app.ui.semilla = null;
    }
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
    const seed = practica ? `practica:${Date.now()}` : `${pjId}:${ctx.dia}:agr-rapido:${j.horas}:${app.marcaTirada()}:${tierraId}`;
    const r = cultivarRapido({ pj, tierraId, horas: h, seed, horasHoy: practica ? 0 : j.horas, agotado: !practica && j.agotado, practica });
    if (r.error) return toast(r.error, { type: 'warning' });
    animarTrabajo(el.querySelector('[data-run]'), `Trabajando ${horasTxt(h)}…`, '🌾');
    await esperar(1400);
    const t = tierraDe(tierraId);
    const rec = aplicarRecompensa(character, {
      inspUsada: r?.inspUsada,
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
    if (parcela !== undefined) return elegirParcela(Number(parcela));
    const fichaDe = t.closest('[data-ficha]')?.dataset.ficha;
    if (fichaDe) return bloquear(el, () => ficha(fichaDe), 'No se pudo guardar la ficha.');
    const semilla = t.closest('[data-semilla]')?.dataset.semilla;
    if (semilla) {
      // Una semilla del inventario sin ficha: primero la ficha.
      if (semilla.startsWith('inv:') && !est.semillas?.[semilla.slice(4)]) return bloquear(el, () => ficha(semilla.slice(4)), 'No se pudo guardar la ficha.');
      return elegirSemilla(semilla);
    }
    const grupo = t.closest('summary')?.parentElement?.dataset.grupo;
    if (grupo) { const ab = app.ui.agrAbiertos ?? {}; ab[grupo] = !t.closest('details').open; app.ui.agrAbiertos = ab; return undefined; }
    const tierra = t.closest('[data-tierra]')?.dataset.tierra;
    if (tierra) { app.ui.tierra = tierra; return pintarVista(); }
    const modo = t.closest('[data-modo-a]')?.dataset.modoA;
    if (modo) {
      app.ui.modoAgr = modo;
      for (const b of el.querySelectorAll('[data-modo-a]')) b.setAttribute('aria-selected', String(b.dataset.modoA === modo));
      return pintarVista();
    }
    const esp = t.closest('[data-especialidad]')?.dataset.especialidad;
    if (esp) return especialidadUI(app, 'agricultura', meta, A.especialidades, esp, pj.rangoExtra);
    if (t.closest('[data-inspiracion]')) return inspiracionUI(app);
    const rc = t.closest('[data-reparar-conjuro]');
    if (rc) return repararConjuroUI(app, Number(rc.dataset.repararConjuro));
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
    pintarVista();
  };
}
