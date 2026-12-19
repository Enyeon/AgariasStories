// Pantalla del Domesticador (AgSt 2.62): el Campo con sus criaturas (mapa,
// soltar y encerrar, comida y cuidado como en el Ganadero), la DOMA de las
// salvajes con un minijuego por familia, las JAULAS de las indomables, el
// Tratante de bestias y las presas vivas de la Caza. La lógica está en
// domain/oficios/domesticador; aquí sólo se pinta y se guarda.
import { textoBloqueo, avisoOficio } from '../actividad.js';
import { html, setHtml } from '../../../ui/dom.js';
import { toast, confirmDialog } from '../../../ui/feedback.js';
import { formatCp, pay, receiveCoins } from '../../../domain/money.js';
import { HORAS_MAX } from '../../../domain/oficios/core/estado.js';
import { aplicarRecompensa, guardarEstado, meterEnBolsa, tirarDeBolsa } from '../../../domain/oficios/core/recompensas.js';
import { cansancio } from '../../../domain/oficios/core/cansancio.js';
import { textoTirada } from '../../../domain/oficios/core/dados.js';
import { GANADERO as G, DEF as DEF_GAN, REGIONES, especie, region as regionDe } from '../../../domain/oficios/ganadero/datos.js';
import { DEF as DEF_CAZA } from '../../../domain/oficios/caza/datos.js';
import { DOM, DEF, FAMILIAS, indomable, especiesDeAqui, cdDoma, sesionesDe } from '../../../domain/oficios/domesticador/datos.js';
import { domesticadorVacio } from '../../../domain/oficios/domesticador/estado.js';
import { perfilDomesticador } from '../../../domain/oficios/domesticador/perfil.js';
import {
  campoVacio, avanzarCampo, esSalvaje, guardianDomado, motivoDoma, domar, comprarSalvaje, traerSalvaje, enjaular, precioCriatura, venderCriatura,
  criaturaAFicha, precioJaula, liberar, venderJaula, matarJaula, vivosParaDomar,
} from '../../../domain/oficios/domesticador/campo.js';
import {
  accionesDe, trabajar, comprarForraje, soltar, renombrar, lugaresUsados, porAlimentar, consumoDiario, estadoDe, piezasPendientes, racionesDe, atendido, esCria, diasCrecer, diasParto,
} from '../../../domain/oficios/ganadero/corral.js';
import { forrajeDisponible, alPajar } from '../../../domain/oficios/ganadero/fuentes.js';
import { PORTES, porteDe, atributosDe, textoAtributos } from '../../../domain/oficios/ganadero/atributos.js';
import { addCompanion } from '../../../domain/companions.js';
import { pisoDe } from '../../../domain/lord100/atlas.js';
import { aplicarColores, signo } from '../comun.js';
import { mostrarRecompensa } from '../recompensa.js';
import { trasRecompensa } from '../despues.js';
import { inspiracionUI, tarjetaMaestria, especialidadUI, bloquear } from '../lateral.js';
import { terrenoSvg, animarTerreno, leyenda } from '../ganadero/terreno.js';
import { jugarDoma, juegoActivo, activarJuego } from './juegos.js';

const OFICIO = 'domesticacion';
const ESTADOS = { sano: 'Sano', descuidado: 'Descuidado', enfermo: 'Enfermo', grave: '¡Abandonado!' };
const USOS = { montura: '🐎 Montura', guardian: '🛡️ Guardián', companero: '🐾 Compañero' };
const GORDURA = ['Flaco', 'Normal', 'Lustroso', 'Gordo'];
const SEXO = { h: '♀', m: '♂' };
const SEXO_TXT = { h: 'hembra', m: 'macho' };

function lugarDe(ctx, est) {
  const piso = ctx.torre || ctx.enTorre ? ctx.piso ?? ctx.pisoMax ?? 1 : null;
  return piso ? { piso, region: null, nombre: `Piso ${piso} · ${pisoDe(piso)?.nombre ?? ''}` } : { piso: null, region: est.region, nombre: regionDe(est.region)?.nombre ?? 'Agarias' };
}

export function renderPantalla(el, app, meta) {
  const { character, sheet, ctx } = app.state;
  const pj = perfilDomesticador(character, sheet, { establos: ctx.establos ?? 0 });
  const est = character.oficios?.estado?.[OFICIO] ?? domesticadorVacio();

  // Los días que pasaron: las criaturas viven solas y las enjauladas comen.
  if (!est.campo || (est.campo.dia ?? ctx.dia) < ctx.dia) {
    const r = avanzarCampo({ ...est, campo: est.campo ?? campoVacio(ctx.dia) }, ctx.dia, pj);
    if (r.novedades.length) toast(`🐾 Pasaron ${ctx.dia - (est.campo?.dia ?? ctx.dia)} día(s) en tu Campo: ${r.novedades.length} ${r.novedades.length === 1 ? 'novedad' : 'novedades'}. Míralas en el diario.`, { type: 'info', duration: 7000 });
    app.commit(guardarEstado(character, OFICIO, r.estado), [], { publicar: false });
    return;
  }
  const c = est.campo;
  const lugar = lugarDe(ctx, est);
  const oferta = especiesDeAqui(lugar);
  const solo = !ctx.puede;

  setHtml(el, html`
    <div class="min-layout">
      <div class="min-main">
        <div class="min-nav">
          <button type="button" class="btn btn--ghost btn--sm" data-a="volver-lobby">← Todos los oficios</button>
          <h2 class="min-title">${meta.icono} ${meta.nombre}</h2>
          <button type="button" class="btn btn--ghost btn--sm" data-guia="domesticacion">📖 Guía</button>
        </div>
        ${solo ? html`<p class="ofi-warn">${ctx.razon} Puedes mirar tu Campo, pero no trabajar en él.</p>` : ''}
        ${pj.hp.actual <= 0 ? html`<p class="ofi-warn">Sin puntos de golpe no puedes trabajar: descansa primero.</p>` : ''}
        ${app.actividadEnCurso() ? avisoOficio(app, textoBloqueo(app)) : ''}
        ${lugar.piso ? html`<p class="gan-lugar">🗼 Tu Campo en el <b>${lugar.nombre}</b> <small class="muted">· el Tratante de bestias vende las criaturas de los biomas de este piso</small></p>`
          : html`<div class="gan-regiones" role="radiogroup" aria-label="Región de tu Campo">${REGIONES.map((r) => html`<button type="button" role="radio" class="chip-toggle ${r.id === est.region ? 'is-on' : ''}" aria-checked="${r.id === est.region}" data-region="${r.id}">${r.icono} ${r.nombre}</button>`)}</div>`}
        <div data-terreno>${vistaCampo(app, pj, c)}</div>
        <div data-panel>${panelCriatura(app, pj, c)}</div>
        ${vistaJaulas(app, pj, est)}
        ${vistaTratante(app, pj, c, oferta, lugar)}
        ${vistaFuentes(app, pj, est)}
        ${c.log.length ? html`<section class="card"><h4 class="min-sub">Diario del Campo</h4>
          <ol class="min-log">${c.log.slice(0, 12).map((l) => html`<li class="${l.bueno ? 'is-good' : l.malo ? 'is-bad' : ''}"><span class="min-log__h">D${l.dia}</span> ${l.texto}</li>`)}</ol></section>` : ''}
      </div>
      <aside class="min-side">${lateral(app, pj, est)}</aside>
    </div>`);
  pintado(el);
  el._domParar?.();
  el._domParar = animarTerreno(el.querySelector('.gan-mapa'), c);
  conectar(el, app, meta, { pj, est, c, oferta });
}

function pintado(root) {
  aplicarColores(root);
  for (const f of root.querySelectorAll('.ofi-bar__fill[data-i]')) f.style.width = `${f.dataset.i}%`;
}

const elegido = (app, c) => c.animales.findIndex((a) => a.id === app.ui.domSel);

function bloqueo(app, pj) {
  if (!app.state.ctx.puede) return app.state.ctx.razon;
  if (pj.hp.actual <= 0) return 'Sin puntos de golpe no puedes trabajar.';
  if (app.actividadEnCurso()) return textoBloqueo(app);
  return '';
}

// ── El Campo ──────────────────────────────────────────────────────────

function vistaCampo(app, pj, c) {
  const { ctx } = app.state;
  const j = app.horasHoy();
  const acc = accionesDe(c, pj, { dia: ctx.dia, horasLibres: HORAS_MAX - j.horas, sel: elegido(app, c) });
  const bl = bloqueo(app, pj);
  const pa = porAlimentar(c, ctx.dia);
  const consumo = consumoDiario(c);
  const usados = lugaresUsados(c);
  const domadas = c.animales.filter((a) => !esSalvaje(a));
  const sueltos = c.animales.filter((a) => a.suelto).length;
  const porCuidar = c.animales.filter((a) => a.cuidado !== ctx.dia);
  const salvajes = c.animales.length - domadas.length;
  const pend = piezasPendientes(c);
  const boton = (id, icono, nombre, desc) => html`<button type="button" class="min-action" data-tarea="${id}" ${acc[id].ok && !bl ? '' : 'disabled'} title="${bl || acc[id].razon}">
    <span class="min-action__icon" aria-hidden="true">${icono}</span><span class="min-action__name">${nombre} <small>1 h</small></span><span class="min-action__desc">${desc}</span></button>`;
  return html`<section class="card gan-terreno">
    <header class="gan-terreno__head">
      <div><h3>🏞️ Tu Campo <small class="muted">· ${usados}/${pj.lugares} lugares${salvajes ? ` · ${salvajes} sin domar` : ''}${sueltos ? ` · ${sueltos} ${sueltos === 1 ? 'suelta' : 'sueltas'}` : ''}</small></h3>
        <p class="muted"><small>🍖 Comida: <b>${c.forraje}</b> ${c.forraje === 1 ? 'ración' : 'raciones'}${consumo ? ` · tus criaturas comen ${consumo} al día` : ''}${(est0(app).jaulas ?? []).length ? ` y las enjauladas ${(est0(app).jaulas).reduce((s, x) => s + indomable(x.especie).comida, 0)} (solas)` : ''}${sueltos && !guardianDomado(c) ? ' · ⚠️ sin guardián domado: una suelta con hambre o sin atender puede irse' : ''}</small></p></div>
      ${domadas.length ? html`<div class="gan-terreno__btns">
        <button type="button" class="btn btn--ghost btn--sm" data-soltar-todos="1" ${domadas.every((a) => a.suelto) || bl ? 'disabled' : ''}>🌿 Soltar a las domadas</button>
        <button type="button" class="btn btn--ghost btn--sm" data-soltar-todos="0" ${c.animales.every((a) => !a.suelto) || bl ? 'disabled' : ''}>🏚️ Encerrar a todas</button>
      </div>` : ''}
    </header>
    <div class="gan-mapa-wrap">${terrenoSvg(c, app.ui.domSel)}
      ${c.animales.length ? '' : html`<p class="gan-mapa__vacio">Tu Campo está vacío: compra una criatura al Tratante de bestias o trae una presa viva de tu Caza.</p>`}</div>
    ${leyenda(c)}
    ${c.animales.length ? html`<div class="min-actions gan-tareas">
      ${boton('alimentar', '🍖', 'Alimentar', pa.lista.length ? `${pa.lista.length} sin comer hoy · ${pa.raciones} raciones` : 'Todas comieron hoy')}
      ${boton('cuidar', '🤲', 'Cuidar', porCuidar.length ? `${porCuidar.length} sin cuidar hoy · ${pj.desglose.fuente} ${signo(pj.B)}` : 'Ya las cuidaste hoy')}
      ${boton('recoger', '🧺', 'Recoger', pend ? `${pend} ${pend === 1 ? 'pieza lista' : 'piezas listas'} (a la despensa del Ganadero)` : 'Nada listo todavía')}
    </div>` : ''}
    ${c.animales.length ? html`<ul class="gan-lista" role="list">${c.animales.map((a) => fichaCriatura(app, a))}</ul>` : ''}
  </section>`;
}
const est0 = (app) => app.state.character.oficios?.estado?.[OFICIO] ?? domesticadorVacio();

function fichaCriatura(app, a) {
  const { dia } = app.state.ctx;
  const e = especie(a.especie);
  const est = estadoDe(a);
  const comio = !racionesDe(a) || a.comido === dia;
  const s = a.salvaje;
  return html`<li><button type="button" class="gan-animal gan-animal--${est} ${a.id === app.ui.domSel ? 'is-sel' : ''}" data-sel="${a.id}" aria-pressed="${a.id === app.ui.domSel}">
    <span class="gan-animal__icono" aria-hidden="true"><i data-c="${e.color}"></i>${e.icono}</span>
    <span class="gan-animal__txt"><b>${porteDe(a) !== 'comun' ? html`<span title="${PORTES[porteDe(a)].nombre}">${PORTES[porteDe(a)].icono}</span> ` : ''}${a.nombre} <span class="gan-sexo" title="${SEXO_TXT[a.sexo]}">${SEXO[a.sexo]}</span></b><small>${e.nombre}${esCria(a) ? ' · cría' : ''} · ${s ? `🔥 sin domar · confianza ${s.confianza}/${sesionesDe(e)}` : `${a.suelto ? '🌿 suelta' : '🏚️ encerrada'} · ${GORDURA[a.gordura]}`}</small></span>
    <span class="gan-animal__flags">${est !== 'sano' ? html`<span class="badge ${est === 'descuidado' ? '' : 'badge--danger'}">${ESTADOS[est]}</span>` : ''}${comio ? '' : html`<span title="No comió hoy">🍽️</span>`}${a.cuidado === dia ? '' : html`<span title="Sin cuidar hoy">🤲</span>`}${s && s.sesion !== dia ? html`<span title="Puede tener su sesión de doma hoy">🤝</span>` : ''}${esCria(a) ? html`<span title="Cría: crece en ${diasCrecer(a, dia)} días">🐣${diasCrecer(a, dia)}</span>` : ''}${a.prenada != null ? html`<span title="Espera crías: faltan ${diasParto(a, dia)} días">🤰${diasParto(a, dia)}</span>` : ''}</span>
  </button></li>`;
}

/** Panel de la criatura elegida: la doma (si es salvaje) o soltar, vender, llevar contigo. */
function panelCriatura(app, pj, c) {
  const i = elegido(app, c);
  if (i < 0) return '';
  const a = c.animales[i];
  const e = especie(a.especie);
  const fam = FAMILIAS[e.familia];
  const { dia } = app.state.ctx;
  const j = app.horasHoy();
  const acc = accionesDe(c, pj, { dia, horasLibres: HORAS_MAX - j.horas, sel: i });
  const bl = bloqueo(app, pj);
  const est = estadoDe(a);
  const s = a.salvaje;
  const falta = sesionesDe(e);
  const motivo = s ? bl || motivoDoma(a, { dia, horasLibres: HORAS_MAX - j.horas }) : '';
  return html`<section class="card gan-panel">
    <header class="gan-panel__head">
      <h3>${e.icono} <input class="input gan-panel__nombre" data-nombre maxlength="40" value="${a.nombre}" aria-label="Nombre de la criatura"> <small class="muted">${e.nombre}</small></h3>
      <button type="button" class="icon-btn" data-sel="" aria-label="Cerrar">✕</button>
    </header>
    <p class="gan-panel__badges">${s ? html`<span class="badge badge--danger">🔥 Sin domar</span>` : html`<span class="badge badge--accent">🫶 Domada</span>`}
      <span class="badge ${est === 'sano' ? '' : 'badge--danger'}">${ESTADOS[est]}</span>
      ${e.uso ? html`<span class="badge">${USOS[e.uso]}</span>` : ''}
      <span class="badge">${fam.icono} ${fam.nombre}</span>
      <span class="badge">${SEXO[a.sexo]} ${SEXO_TXT[a.sexo]}</span>
      ${a.origen === 'caza' ? html`<span class="badge">🪤 De la Caza</span>` : ''}
      ${porteDe(a) !== 'comun' ? html`<span class="badge badge--gold">${PORTES[porteDe(a)].icono} ${PORTES[porteDe(a)].nombre}</span>` : ''}
      ${esCria(a) ? html`<span class="badge badge--accent">🐣 Cría · adulta en ${diasCrecer(a, dia)} días</span>` : ''}</p>
    ${s ? html`<div class="dom-doma">
      <div class="dom-doma__barra" title="Confianza ${s.confianza} de ${falta}">${Array.from({ length: falta }, (_, k) => html`<i class="${k < s.confianza ? 'is-on' : ''}"></i>`)}</div>
      <p><small>Confianza <b>${s.confianza}/${falta}</b> · miedo <b>${s.miedo}</b> · CD ${cdDoma(e, pj.esp) + s.miedo} (${pj.desglose.fuente} ${signo(pj.B)}${pj.esp.has('susurrador') ? ', con ventaja' : ''}) · minijuego: <b>${fam.titulo}</b></small></p>
      <div class="dom-doma__acciones">
        <button type="button" class="btn btn--gold" data-domar ${motivo ? 'disabled' : ''} title="${motivo}">🤝 Sesión de doma (1 h)</button>
        <label class="dom-doma__juego"><input type="checkbox" data-juego ${juegoActivo() ? 'checked' : ''}> Con minijuego</label>
      </div>
      ${motivo ? html`<p class="muted"><small>${motivo}</small></p>` : ''}
      <p class="muted"><small>${DOM.doma.nota}</small></p>
    </div>` : ''}
    <dl class="ofi-dl">
      ${atributosDe(a) ? html`<dt>Atributos</dt><dd>${textoAtributos(atributosDe(a))}</dd>` : ''}
      <dt>Gordura</dt><dd>${GORDURA[a.gordura]}</dd>
      <dt>Hoy</dt><dd>${!racionesDe(a) ? 'No come' : a.comido === dia ? 'Comió' : html`<b>Sin comer</b> (${racionesDe(a)} raciones)`} · ${a.cuidado === dia ? 'cuidada' : atendido(a, dia) ? 'atendida' : html`<b>sin atender</b>`}</dd>
      ${e.productos.length ? html`<dt>Da</dt><dd>${e.productos.map((p) => `${G.recursos[p.recurso].nombre.toLowerCase()} (${p.n} cada ${p.cada} días)`).join(', ')} <small class="muted">· a la despensa del Ganadero</small></dd>` : ''}
      ${e.texto ? html`<dt>Nota</dt><dd>${e.texto}</dd>` : ''}
    </dl>
    <div class="gan-panel__acciones">
      ${s ? '' : html`<button type="button" class="btn btn--ghost" data-soltar="${a.suelto ? 0 : 1}" ${bl ? 'disabled' : ''}>${a.suelto ? '🏚️ Encerrar' : '🌿 Soltar por el Campo'}</button>`}
      <button type="button" class="btn btn--ghost" data-vender ${bl ? 'disabled' : ''} title="${s ? 'Sin domar vale la mitad.' : 'Paga más si está gorda; la mitad si está enferma.'}">💰 Vender (${formatCp(precioCriatura(a))})</button>
      ${e.bloque && !s ? html`<button type="button" class="btn btn--ghost" data-criatura ${bl || esCria(a) ? 'disabled' : ''} title="${esCria(a) ? 'Todavía es una cría.' : `Pasa a «Criaturas» de tu ficha como ${e.uso === 'montura' ? 'montura' : 'compañero'}.`}">🐾 A tus Criaturas</button>` : ''}
      ${e.sacrificio.length ? html`<button type="button" class="btn btn--danger" data-tarea="sacrificar" ${acc.sacrificar.ok && !bl ? '' : 'disabled'} title="${bl || acc.sacrificar.razon}">🔪 Sacrificar (1 h)</button>` : ''}
    </div>
  </section>`;
}

// ── Las jaulas ────────────────────────────────────────────────────────

function vistaJaulas(app, pj, est) {
  const jaulas = est.jaulas ?? [];
  const bl = bloqueo(app, pj);
  return html`<section class="card dom-jaulas">
    <h3>🔒 Jaulas <small class="muted">· ${jaulas.length}/${pj.jaulas}</small></h3>
    <p class="muted"><small>Las indomables no se doman: se enjaulan. ${DOM.jaulas.nota}${pj.esp.has('carcelero') ? ' Con Carcelero, no escapan.' : ''}</small></p>
    ${jaulas.length ? html`<ul class="dom-jaulas__lista" role="list">${jaulas.map((j) => {
      const e = indomable(j.especie);
      return html`<li class="dom-jaula ${j.hambre ? 'is-hambre' : ''}">
        <span class="dom-jaula__barrotes" aria-hidden="true"><i data-c="${e.color}"></i>${e.icono}</span>
        <span class="dom-jaula__txt"><b>${j.nombre}</b><small>${e.texto} · come ${e.comida} al día${j.hambre ? ` · ⚠️ ${j.hambre} ${j.hambre === 1 ? 'noche' : 'noches'} con hambre` : ''}</small></span>
        <span class="dom-jaula__acc">
          <button type="button" class="btn btn--ghost btn--sm" data-jaula="liberar" data-j="${j.id}" ${bl ? 'disabled' : ''}>🕊️ Liberar</button>
          <button type="button" class="btn btn--ghost btn--sm" data-jaula="vender" data-j="${j.id}" ${bl ? 'disabled' : ''}>💰 ${formatCp(precioJaula(j))}</button>
          <button type="button" class="btn btn--danger btn--sm" data-jaula="matar" data-j="${j.id}" ${bl ? 'disabled' : ''} title="Sus piezas van a tu morral de Caza: ${e.partes.map(([r, n]) => `${n} × ${DEF_CAZA.nombreDe(r).toLowerCase()}`).join(', ')}">🔪 Matar (1 h)</button>
        </span>
      </li>`;
    })}</ul>` : html`<p class="muted"><small>No tienes ninguna enjaulada. Si tu Caza atrapa viva a una criatura indomable (ankheg, oso lechuza, wyvern…), puedes traerla aquí.</small></p>`}
  </section>`;
}

// ── El Tratante de bestias ────────────────────────────────────────────

function vistaTratante(app, pj, c, oferta, lugar) {
  const libres = pj.lugares - lugaresUsados(c);
  const bl = bloqueo(app, pj);
  return html`<section class="card gan-tratante">
    <h3>🤝 Tratante de bestias <small class="muted">· ${lugar.nombre}</small></h3>
    <p class="muted"><small>Vende criaturas salvajes, sin domar: llegan comidas y atendidas por hoy.</small></p>
    ${oferta.length ? html`<ul class="gan-oferta" role="list">${oferta.map((e) => {
      const precio = Math.round(e.precio * 100);
      const razon = bl || (e.lugares > libres ? `No cabe: ocupa ${e.lugares} ${e.lugares === 1 ? 'lugar' : 'lugares'}.` : pj.dineroCp < precio ? 'No te alcanza el dinero.' : '');
      return html`<li class="gan-oferta__item">
        <span class="gan-animal__icono" aria-hidden="true"><i data-c="${e.color}"></i>${e.icono}</span>
        <span class="gan-oferta__txt"><b>${e.nombre}</b><small>${FAMILIAS[e.familia].icono} ${FAMILIAS[e.familia].titulo} · ${e.lugares} ${e.lugares === 1 ? 'lugar' : 'lugares'} · ${e.comida} raciones/día · CD ${cdDoma(e, pj.esp)} · ${sesionesDe(e)} de confianza${e.uso ? ` · ${USOS[e.uso]}` : ''}</small></span>
        <span class="gan-oferta__comprar"><b>${formatCp(precio)}</b>${['h', 'm'].map((sx) => html`<button type="button" class="btn btn--ghost btn--sm gan-sexo-btn gan-sexo-btn--${sx}" data-comprar="${e.id}" data-sexo="${sx}" ${razon ? 'disabled' : ''} title="${razon || `Comprar ${SEXO_TXT[sx]}`}" aria-label="Comprar ${e.nombre} ${SEXO_TXT[sx]}">${SEXO[sx]}</button>`)}</span>
      </li>`;
    })}</ul>` : html`<p class="muted">Aquí no hay criaturas que se puedan domar.</p>`}
    <div class="gan-forraje">
      <span>🍖 Comida <small class="muted">(${formatCp(G.forraje.precioCp)} la ración · tienes ${c.forraje})</small></span>
      ${G.forraje.packs.map((n) => html`<button type="button" class="btn btn--ghost btn--sm" data-forraje="${n}" ${bl || pj.dineroCp < n * G.forraje.precioCp || c.forraje >= G.forraje.max ? 'disabled' : ''}>+${n} (${formatCp(n * G.forraje.precioCp)})</button>`)}
    </div>
  </section>`;
}

/** Presas vivas de la Caza y comida del huerto. */
function vistaFuentes(app, pj, est) {
  const c = est.campo;
  const vivos = vivosParaDomar(app.state.character);
  const forraje = forrajeDisponible(app.state.character);
  const bl = bloqueo(app, pj);
  const libres = pj.lugares - lugaresUsados(c);
  const jaulasLibres = pj.jaulas - (est.jaulas ?? []).length;
  return html`<section class="card gan-fuentes">
    <h3>🎒 De tus otros oficios</h3>
    <h4 class="min-sub">🪤 Presas vivas de tu Caza</h4>
    ${vivos.length ? html`<ul class="gan-oferta" role="list">${vivos.map((v) => {
      if (v.tipo === 'indomable') {
        const razon = bl || (jaulasLibres <= 0 ? 'No te quedan jaulas libres.' : '');
        return html`<li class="gan-oferta__item">
          <span class="gan-animal__icono" aria-hidden="true"><i data-c="${v.ref.color}"></i>${v.ref.icono}</span>
          <span class="gan-oferta__txt"><b>${v.nombre} ×${v.n}</b><small>⛓️ Indomable: sólo puede ir a una jaula</small></span>
          <button type="button" class="btn btn--ghost btn--sm" data-vivo="${v.recurso}|${v.calidad}" data-tipo="jaula" ${razon ? 'disabled' : ''} title="${razon}">🔒 A una jaula</button>
        </li>`;
      }
      const e = v.ref;
      const razon = bl || (e.lugares > libres ? 'No cabe en tu Campo.' : '');
      return html`<li class="gan-oferta__item">
        <span class="gan-animal__icono" aria-hidden="true"><i data-c="${e.color}"></i>${e.icono}</span>
        <span class="gan-oferta__txt"><b>${v.nombre} ×${v.n}</b><small>Se doma como ${e.nombre.toLowerCase()} (${FAMILIAS[e.familia].titulo}) · llega asustada y sin comer</small></span>
        <span class="gan-oferta__comprar">${['h', 'm'].map((sx) => html`<button type="button" class="btn btn--ghost btn--sm gan-sexo-btn gan-sexo-btn--${sx}" data-vivo="${v.recurso}|${v.calidad}" data-tipo="campo" data-sexo="${sx}" ${razon ? 'disabled' : ''} title="${razon || `Al Campo (${SEXO_TXT[sx]})`}" aria-label="Llevar ${v.nombre} al Campo como ${SEXO_TXT[sx]}">${SEXO[sx]} Al Campo</button>`)}</span>
      </li>`;
    })}</ul>` : html`<p class="muted"><small>Si tu Caza atrapa viva una criatura salvaje (lobos, linces, osos, grifos…) o una indomable, aparece aquí.</small></p>`}
    <h4 class="min-sub">🌾 Comida del huerto o de la Tienda</h4>
    ${forraje.length ? html`<ul class="gan-oferta" role="list">${forraje.map((f) => html`<li class="gan-oferta__item">
        <span class="gan-animal__icono" aria-hidden="true">${f.fuente === 'huerto' ? '🧺' : '🎒'}</span>
        <span class="gan-oferta__txt"><b>${f.nombre} ×${f.n}</b><small>${f.raciones} ${f.raciones === 1 ? 'ración' : 'raciones'} cada ${f.fuente === 'huerto' ? 'medida' : 'uno'}</small></span>
        <button type="button" class="btn btn--ghost btn--sm" data-pajar="${f.id}" ${bl || c.forraje >= G.forraje.max ? 'disabled' : ''}>A la comida (+${Math.min(f.n * f.raciones, G.forraje.max - c.forraje)})</button>
      </li>`)}</ul>` : html`<p class="muted"><small>Lo que coseches en tu huerto, o el «Forraje (1 día)» de la Tienda, también sirve: aparece aquí.</small></p>`}
  </section>`;
}

// ── Lateral ───────────────────────────────────────────────────────────

function lateral(app, pj, est) {
  const d = pj.desglose;
  const c = est.campo;
  return html`
    <section class="card min-miner-card">
      <h3>🐾 ${pj.nombre}</h3>
      <div class="min-bonus"><b>${signo(pj.B)}</b><span>Bonificador para domar y cuidar<small>${d.fuente} ${signo(d.base)}${d.maestria ? ` · maestría ${signo(d.maestria)}` : ''}</small></span></div>
      <dl class="ofi-dl">
        <dt>Campo</dt><dd>${lugaresUsados(c)} de ${pj.lugares} lugares${pj.establos ? html`<br><small class="muted">🐎 ${pj.establos} ${pj.establos === 1 ? 'establo' : 'establos'} en tus Terrenos (+${pj.establos * DOM.campo.porEstablo} lugares, +${pj.establos * DOM.jaulas.porEstablo} jaulas)</small>` : ''}</dd>
        <dt>Criaturas</dt><dd>${c.animales.filter((a) => !esSalvaje(a)).length} domadas · ${c.animales.filter(esSalvaje).length} sin domar</dd>
        <dt>Jaulas</dt><dd>${(est.jaulas ?? []).length} de ${pj.jaulas}</dd>
        <dt>Dinero</dt><dd>${formatCp(pj.dineroCp)}</dd>
      </dl>
      ${guardianDomado(c) ? html`<p class="muted"><small>🛡️ Tu guardián domado también cuida el corral del Ganadero.</small></p>` : ''}
    </section>
    ${tarjetaMaestria(app, OFICIO, pj, DOM.especialidades)}
    <p class="muted min-unit"><small>🐾 ${DOM.unidad.nota}</small></p>`;
}

// ── Acciones ──────────────────────────────────────────────────────────

/** Mete lotes en una bolsa de otro oficio (todo o nada). → character o { error } */
function aBolsa(character, oficio, def, lotes) {
  let ch = character;
  for (const l of lotes) {
    const r = meterEnBolsa(ch, { oficio, def, recurso: l.recurso, calidad: l.calidad, n: l.n });
    if (r.error) return { error: r.error };
    ch = r.character;
  }
  return ch;
}

function conectar(el, app, meta, { pj, est, c, oferta }) {
  const { character, ctx, pjId, sheet } = app.state;
  const intento = () => est.tiradas ?? 0;
  const conTirada = (estado) => ({ ...estado, tiradas: intento() + 1 });

  async function guardarCampo(estado, { gastoCp = 0, ganaCp = 0, mensaje = '', tipo = 'success', base = null } = {}) {
    let c2 = guardarEstado(base ?? app.state.character, OFICIO, estado);
    if (gastoCp) {
      const paid = pay(c2.equipment.coins, gastoCp);
      if (!paid.ok) return toast('No te alcanza el dinero.', { type: 'warning' });
      c2 = { ...c2, equipment: { ...c2.equipment, coins: paid.coins } };
    }
    if (ganaCp) c2 = { ...c2, equipment: { ...c2.equipment, coins: receiveCoins(c2.equipment.coins, ganaCp) } };
    await app.commit(c2, []);
    if (mensaje) toast(mensaje, { type: tipo });
    return undefined;
  }

  /** Recompensa con horas (xp, daño); los lotes van a otra bolsa antes. */
  async function conHoras({ modo, titulo, r, estado, lotes = [], oficioLotes = 'ganadero', ganaCp = 0, mensaje, tono = 'success', mostrar = false }) {
    const j = app.horasHoy();
    let base = character;
    if (lotes.length) {
      const b = aBolsa(base, oficioLotes, oficioLotes === 'caza' ? DEF_CAZA : DEF_GAN, lotes);
      if (b.error) return toast(b.error, { type: 'warning' });
      base = b;
    }
    const horasDespues = j.horas + (r.horas ?? 0);
    const cans = cansancio({ pj, seed: `${pjId}:${ctx.dia}:dom`, desde: j.horas, hasta: horasDespues, agotado: j.agotado });
    const rec = aplicarRecompensa(base, {
      oficio: OFICIO, def: DEF, rangoExtra: pj.rangoExtra, modo, titulo, lugar: 'Tu Campo',
      lotes: [], xp: r.xp ?? 0, dano: r.dano ?? 0, gastoCp: 0, ganaCp, horas: r.horas ?? 0, horasInicio: j.horas, dia: ctx.dia, agotado: cans.agotado,
      estado: conTirada(estado), hpMax: sheet.hp.max, inspUsada: r.inspUsada, notas: r.log,
    });
    await app.commit(rec.character, rec.events);
    app.sincronizarFranja();
    if (mostrar) {
      const ir = await mostrarRecompensa({ resumen: rec.resumen, def: DEF, oficio: meta, titulo, subtitulo: r.log, tono: 'bueno' });
      return trasRecompensa(app, OFICIO, ir, rec.resumen);
    }
    return toast(`${mensaje ?? r.log}${r.tirada ? ` ${textoTirada(r.tirada)}` : ''}${rec.resumen.xp?.ganada ? ` · +${rec.resumen.xp.ganada} XP` : ''}`, { type: tono, duration: 7000 });
  }

  async function tarea(id) {
    const j = app.horasHoy();
    const sel = elegido(app, c);
    const animal = c.animales[sel];
    if (id === 'sacrificar') {
      const ok = await confirmDialog({ title: `🔪 Sacrificar a ${animal.nombre}`, message: 'Sus partes van a la despensa del Ganadero. No se puede deshacer.', confirmLabel: 'Sacrificar', danger: true });
      if (!ok) return undefined;
    }
    const r = trabajar(c, id, pj, { dia: ctx.dia, horasLibres: HORAS_MAX - j.horas, agotado: j.agotado, seed: `${pjId}:${ctx.dia}:${intento()}:dom`, sel });
    if (r.error) return toast(r.error, { type: 'warning' });
    if (id === 'alimentar') {
      const c2 = guardarEstado(character, OFICIO, { ...est, campo: r.corral }, { dia: ctx.dia, horas: j.horas + r.horas });
      await app.commit(c2, []);
      app.sincronizarFranja();
      return toast(r.log, { type: r.log.includes('⚠️') ? 'warning' : 'success' });
    }
    if (id === 'sacrificar') app.ui.domSel = null;
    const titulo = { cuidar: 'Cuidar a las criaturas', recoger: 'Recoger del Campo', sacrificar: `Sacrificio: ${animal?.nombre ?? ''}` }[id];
    return conHoras({ modo: id, titulo, r, estado: { ...est, campo: r.corral }, lotes: r.lotes, tono: r.dano ? 'warning' : 'success' });
  }

  async function sesion() {
    const i = elegido(app, c);
    const a = c.animales[i];
    if (!a) return undefined;
    const j = app.horasHoy();
    const no = motivoDoma(a, { dia: ctx.dia, horasLibres: HORAS_MAX - j.horas });
    if (no) return toast(no, { type: 'warning' });
    let bono = 0;
    let textoJuego = '';
    if (juegoActivo()) {
      const res = await jugarDoma({ animal: a, especie: especie(a.especie), seed: `${pjId}:${ctx.dia}:${intento()}` });
      if (!res) return undefined;
      bono = res.bono;
      textoJuego = res.texto;
    }
    const r = domar(c, i, pj, { dia: ctx.dia, horasLibres: HORAS_MAX - j.horas, agotado: j.agotado, seed: `${pjId}:${ctx.dia}:${intento()}`, bonoJuego: bono });
    if (r.error) return toast(r.error, { type: 'warning' });
    if (r.escapo) app.ui.domSel = null;
    return conHoras({
      modo: 'domar', titulo: `Doma: ${a.nombre}`, r, estado: { ...est, campo: r.campo },
      mensaje: `${textoJuego ? `${textoJuego}. ` : ''}${r.log}`, tono: r.domada ? 'success' : r.escapo || r.dano ? 'warning' : 'info', mostrar: r.domada,
    });
  }

  async function vender() {
    const i = elegido(app, c);
    const a = c.animales[i];
    if (!a) return undefined;
    const ok = await confirmDialog({ title: `💰 Vender a ${a.nombre}`, message: `El Tratante de bestias te da ${formatCp(precioCriatura(a))}.`, confirmLabel: 'Vender' });
    if (!ok) return undefined;
    const r = venderCriatura(c, i, { dia: ctx.dia });
    if (r.error) return toast(r.error, { type: 'warning' });
    app.ui.domSel = null;
    return conHoras({ modo: 'venta', titulo: `Venta: ${a.nombre}`, r: { horas: 0, xp: 0, log: r.log }, estado: { ...est, campo: r.corral }, lotes: r.lotes, ganaCp: r.ganaCp, mensaje: `💰 Vendiste a ${a.nombre} por ${formatCp(r.ganaCp)}.` });
  }

  async function aCriaturas() {
    const i = elegido(app, c);
    const a = c.animales[i];
    if (!a) return undefined;
    const ok = await confirmDialog({ title: `🐾 ${a.nombre} se va contigo`, message: 'Sale del Campo y pasa a «Criaturas» de tu ficha, con su bloque de estadísticas. No vuelve al Campo.', confirmLabel: 'Llevármela' });
    if (!ok) return undefined;
    const r = criaturaAFicha(c, i, { dia: ctx.dia });
    if (r.error) return toast(r.error, { type: 'warning' });
    const res = addCompanion(guardarEstado(app.state.character, OFICIO, { ...est, campo: r.corral }), r.companion);
    if (res.errors.length) return toast(res.errors.join(' '), { type: 'warning' });
    app.ui.domSel = null;
    await app.commit(res.character, []);
    return toast(r.log, { type: 'success' });
  }

  async function jaula(accion, id) {
    const j0 = (est.jaulas ?? []).find((x) => x.id === id);
    if (!j0) return undefined;
    if (accion === 'liberar') {
      const r = liberar(est, id, { dia: ctx.dia });
      return r.error ? toast(r.error, { type: 'warning' }) : guardarCampo(r.estado, { mensaje: r.log });
    }
    if (accion === 'vender') {
      const ok = await confirmDialog({ title: `💰 Vender a ${j0.nombre}`, message: `El Tratante de bestias te da ${formatCp(precioJaula(j0))}.`, confirmLabel: 'Vender' });
      if (!ok) return undefined;
      const r = venderJaula(est, id, { dia: ctx.dia });
      return r.error ? toast(r.error, { type: 'warning' }) : guardarCampo(r.estado, { ganaCp: r.ganaCp, mensaje: r.log });
    }
    const ok = await confirmDialog({ title: `🔪 Matar a ${j0.nombre}`, message: 'Sus piezas van a tu morral de Caza. No se puede deshacer.', confirmLabel: 'Matar', danger: true });
    if (!ok) return undefined;
    const j = app.horasHoy();
    const r = matarJaula(est, id, { dia: ctx.dia, horasLibres: HORAS_MAX - j.horas });
    if (r.error) return toast(r.error, { type: 'warning' });
    return conHoras({ modo: 'matar', titulo: `Matar a ${j0.nombre}`, r, estado: r.estado, lotes: r.lotes, oficioLotes: 'caza', mensaje: `${r.log} Van a tu morral de Caza: ${r.lotes.map((l) => `${l.n} × ${DEF_CAZA.nombreDe(l.recurso).toLowerCase()}`).join(', ')}.` });
  }

  async function traerVivo(btn) {
    const [recurso, calidad] = btn.dataset.vivo.split('|');
    const v = vivosParaDomar(app.state.character).find((x) => x.recurso === recurso && x.calidad === calidad);
    if (!v) return toast('Esa presa ya no está en tu morral.', { type: 'warning' });
    const t = tirarDeBolsa(app.state.character, { oficio: 'caza', recurso, calidad, n: 1 });
    if (!t.n) return toast('Esa presa ya no está en tu morral.', { type: 'warning' });
    const sin = t.character;
    if (btn.dataset.tipo === 'jaula') {
      const r = enjaular(est, v.ref.id, pj, { dia: ctx.dia, calidad });
      if (r.error) return toast(r.error, { type: 'warning' });
      return guardarCampo(r.estado, { base: sin, mensaje: r.log });
    }
    const r = traerSalvaje(c, v.ref.id, pj, { dia: ctx.dia, sexo: btn.dataset.sexo, calidad });
    if (r.error) return toast(r.error, { type: 'warning' });
    app.ui.domSel = r.campo.animales.at(-1).id;
    return guardarCampo({ ...est, campo: r.campo }, { base: sin, mensaje: r.log });
  }

  const zona = (sel, contenido) => {
    const z = el.querySelector(sel);
    if (!z) return;
    setHtml(z, contenido);
    pintado(z);
  };
  function elegir(id) {
    app.ui.domSel = id || null;
    zona('[data-terreno]', vistaCampo(app, pj, c));
    zona('[data-panel]', panelCriatura(app, pj, c));
    el._domParar?.();
    el._domParar = animarTerreno(el.querySelector('.gan-mapa'), c);
    if (id) el.querySelector('[data-panel]')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }

  el.onclick = async (ev) => {
    const t = ev.target;
    const punto = t.closest('.gan-punto')?.dataset.id;
    if (punto) return elegir(punto === app.ui.domSel ? null : punto);
    const sel = t.closest('[data-sel]');
    if (sel) return elegir(sel.dataset.sel === app.ui.domSel ? null : sel.dataset.sel);
    const reg = t.closest('[data-region]')?.dataset.region;
    if (reg && reg !== est.region) return bloquear(el, () => app.commit(guardarEstado(app.state.character, OFICIO, { ...est, region: reg }), []), 'No se pudo cambiar la región.');
    const tar = t.closest('[data-tarea]')?.dataset.tarea;
    if (tar) return bloquear(el, () => tarea(tar), 'Algo salió mal en el Campo.');
    if (t.closest('[data-domar]')) return bloquear(el, sesion, 'Algo salió mal en la doma.');
    const comprar = t.closest('[data-comprar]')?.dataset.comprar;
    if (comprar) {
      return bloquear(el, async () => {
        const r = comprarSalvaje(c, comprar, pj, { dia: ctx.dia, oferta, sexo: t.closest('[data-comprar]').dataset.sexo });
        if (r.error) return toast(r.error, { type: 'warning' });
        app.ui.domSel = r.campo.animales.at(-1).id;
        return guardarCampo({ ...est, campo: r.campo }, { gastoCp: r.gastoCp, mensaje: `${r.log} Llega comida y atendida por hoy: ya puedes tener su primera sesión.` });
      }, 'No se pudo comprar.');
    }
    const forraje = t.closest('[data-forraje]')?.dataset.forraje;
    if (forraje) {
      return bloquear(el, async () => {
        const r = comprarForraje(c, Number(forraje), pj);
        if (r.error) return toast(r.error, { type: 'warning' });
        return guardarCampo({ ...est, campo: r.corral }, { gastoCp: r.gastoCp, mensaje: `🍖 Compras ${r.n} raciones de comida.` });
      }, 'No se pudo comprar.');
    }
    const todos = t.closest('[data-soltar-todos]')?.dataset.soltarTodos;
    if (todos !== undefined) {
      // Las sin domar nunca se sueltan.
      const nuevo = soltar(c, 'todos', todos === '1');
      nuevo.animales.forEach((a) => { if (esSalvaje(a)) a.suelto = false; });
      return bloquear(el, () => guardarCampo({ ...est, campo: nuevo }), 'No se pudo.');
    }
    const uno = t.closest('[data-soltar]')?.dataset.soltar;
    if (uno !== undefined) return bloquear(el, () => guardarCampo({ ...est, campo: soltar(c, elegido(app, c), uno === '1') }), 'No se pudo.');
    if (t.closest('[data-vender]')) return bloquear(el, vender, 'No se pudo vender.');
    if (t.closest('[data-criatura]')) return bloquear(el, aCriaturas, 'No se pudo.');
    const jb = t.closest('[data-jaula]');
    if (jb) return bloquear(el, () => jaula(jb.dataset.jaula, jb.dataset.j), 'No se pudo.');
    const vivo = t.closest('[data-vivo]');
    if (vivo) return bloquear(el, () => traerVivo(vivo), 'No se pudo traer.');
    const pajar = t.closest('[data-pajar]')?.dataset.pajar;
    if (pajar) {
      return bloquear(el, async () => {
        const r = alPajar(app.state.character, c, pajar);
        if (r.error) return toast(r.error, { type: 'warning' });
        return guardarCampo({ ...est, campo: r.corral }, { base: r.character, mensaje: `🍖 ${r.unidades} × ${r.nombre.toLowerCase()} a la comida: +${r.raciones} raciones.` });
      }, 'No se pudo.');
    }
    const esp = t.closest('[data-especialidad]')?.dataset.especialidad;
    if (esp) return especialidadUI(app, OFICIO, meta, DOM.especialidades, esp, pj.rangoExtra);
    if (t.closest('[data-inspiracion]')) return inspiracionUI(app);
    if (t.closest('[data-a]')?.dataset.a === 'volver-lobby') return app.irA({ oficio: null });
    return undefined;
  };
  el.onchange = (ev) => {
    if (ev.target.matches('[data-juego]')) { activarJuego(ev.target.checked); return undefined; }
    if (!ev.target.matches('[data-nombre]')) return undefined;
    const i = elegido(app, c);
    const nuevo = renombrar(c, i, ev.target.value);
    if (nuevo !== c) bloquear(el, () => guardarCampo({ ...est, campo: nuevo }), 'No se pudo renombrar.');
    return undefined;
  };
  el.oninput = null;
}
