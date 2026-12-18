// Pantalla de la Forja (AgSt 1.60): diseñar lo que quieras, forjarlo por
// etapas con decisiones y llevarte la obra con su calidad y su valor.
//
//   ✏️ Diseñar   «¿Qué quieres fabricar?» → el intérprete propone y la
//                pantalla pregunta lo que falte (forma, tipo, función,
//                materiales, magia). La ficha del diseño se recalcula sola.
//   🔥 Taller    los proyectos en marcha: método de cada etapa, horas,
//                esperas, pifias, y la obra terminada (valor editable).
//   📜 Diseños   los planos guardados (editar = nueva versión).
//   🏆 Obras     lo último que salió del yunque.
import { textoBloqueo, avisoOficio } from '../actividad.js';
import { html, setHtml } from '../../../ui/dom.js';
import { toast, openDialog, confirmDialog } from '../../../ui/feedback.js';
import { formatCp, coinValues, displayCurrency } from '../../../domain/money.js';
import { HORAS_MAX, HORAS_DIA } from '../../../domain/oficios/core/estado.js';
import { aplicarRecompensa } from '../../../domain/oficios/core/recompensas.js';
import { RANGOS } from '../../../domain/oficios/core/maestria.js';
import {
  FORJA, DEF, FORMAS_FORJA, CATEGORIAS, GENERICAS, COMPONENTES, EFECTOS, RAREZAS, FUENTES_MAGIA, METODOS, DANOS, CONDICIONES,
  formaDe, efectoDe, efectoAplica, materialesPara, materialDe, NOMBRE_CALIDAD, CALIDADES_MAT, calidadDe,
} from '../../../domain/oficios/forja/datos.js';
import { interpretar } from '../../../domain/oficios/forja/interprete.js';
import { nuevoDiseno, normalizarDiseno, calcular, nombreSugerido, partesDe, viaDe, energiaArma } from '../../../domain/oficios/forja/diseno.js';
import { forjaDe } from '../../../domain/oficios/forja/estado.js';
import { perfilForja, herramientaPara } from '../../../domain/oficios/forja/perfil.js';
import {
  planMateriales, existenciasMaterial, talleres, iniciarProyecto, trabajarProyecto, horasEtapa, reponerMaterial,
  calidadFinal, valorObra, entregarObra, recogerChatarra, abandonarProyecto, montarTaller, guardarDiseno, borrarDiseno,
} from '../../../domain/oficios/forja/proyecto.js';
import { DAMAGE_LABEL } from '../../../domain/effects.js';
import { SABERES, saberesConocidos, saberDe, PRACTICA, PENALIZACION } from '../../../domain/oficios/forja/saberes.js';
import { aplicarColores, signo, tirada as tiradaHtml } from '../comun.js';
import { lineaInspiracion, inspiracionUI, bloquear } from '../lateral.js';
import { jugar, juegosActivos, activarJuegos } from './juegos.js';
import { juegoDe, JUEGOS } from '../../../domain/oficios/forja/juegos.js';
import { aprobacionDe } from '../../../domain/shop/forja-dm.js';
import { obrasEnInventario, ofertaObra, compradorDelDia, regateoDeHoy, venderObra, regatearObra, porcentaje } from '../../../domain/oficios/forja/venta.js';
import { moldesDe, aprenderPlano, repararMolde, moldeDeItem, MOLDES_CFG } from '../../../domain/oficios/forja/moldes.js';
import { planosDe } from '../../../domain/oficios/forja/proyecto.js';
import { vistaBiblioteca, mesaFabricacion, bloqueFundicion } from './biblioteca.js';
import { vistaDeshuesadero } from './deshuesadero.js';
import { vistaModificar } from './modificar.js';
import FORMAS_DATA from '../../../data/oficios/forja-formas.json';

const FORMAS_ENERGIA = FORMAS_DATA.energia;
import { modificar, opcionesModificar } from '../../../domain/oficios/forja/modificar.js';
import { desguazar } from '../../../domain/oficios/forja/desguace.js';
import { RAMAS, AJ, AJUSTES, ramaDe, esConstructo, faltaAjuste, cdAjuste, ajustarCuerpo, metalDisponible } from '../../../domain/oficios/forja/ajustes.js';
import { escenaForja, puestoActivo, PUESTOS } from './escena.js';
import { vistaArmamentistica, seleccionCartucho } from './armamentistica.js';
import { manualArmas } from '../../armas-fuego/manual.js';
import { hacerPolvora, hacerCartuchos, planCartucho, recetaPolvora, recetaCartucho } from '../../../domain/oficios/forja/armeria.js';
import { arquetipoCartucho } from '../../../domain/oficios/forja/arquetipos.js';

const TABS = [['disenar', '✏️ Diseñar'], ['taller', '🔥 Taller'], ['disenos', '📜 Diseños'], ['obras', '🏆 Obras'], ['armeria', '⚙️ Armamentística'], ['biblioteca', '📚 Biblioteca'], ['modificar', '🛠️ Modificar'], ['deshuesadero', '♻️ Deshuesadero']];
const VIA = { magia: '🔮 mágico', mecanismo: '⚙️ mecánico', oficio: '🔨 de oficio', ambos: '⚙️/🔮' };
const TIPOS = [['normal', 'Normal'], ['mecanico', 'Con componentes mecánicos'], ['especial', 'Especial (con un efecto)'], ['ambos', 'Mecánico y especial']];
const ESTADO_P = { trabajando: '🔥 En el yunque', esperando: '⏳ Reposando', reponer: '⚠️ Falta material', terminado: '🏁 Terminada', inutil: '💥 Inutilizable' };

const gp = () => coinValues(displayCurrency()).gp;
const insigniaJuego = (j) => html` <span class="badge" title="${JUEGOS[j].texto}">${JUEGOS[j].icono} ${JUEGOS[j].nombre}</span>`;
/** Ajustes del DM para la Forja de este mundo (alquiler y tiempo). */
const ajustesDe = (app) => app.state.ctx.forjaMundo?.ajustes ?? { alquilerCp: FORJA.taller.alquilado.cpPorDia, tiempo: 1 };
/** ¿Aprobó el DM los efectos inventados de este diseño? */
const aprobacion = (app, d) => aprobacionDe({ solicitudes: app.state.ctx.forjaMundo?.solicitudes ?? [] }, { charId: app.state.pjId, disenoId: d.id, otros: d.otros });
const jornadas = (h) => (h < 1 ? `${Math.round(h * 60)} minutos` : h <= HORAS_DIA ? `${h} h` : `${h} h (unas ${Math.ceil(h / HORAS_DIA)} jornadas de ${HORAS_DIA} h)`);
/** Opciones de cálculo con los moldes y los planos del PJ (1.99). */
const opc = (app, pj) => ({ rango: pj.rango.indice, saberes: pj.saberes, tiempo: ajustesDe(app).tiempo, moldes: moldesDe(app.state.character), planos: planosDe(app.state.character) });
const nombreX = (e) => (e.x ? (DAMAGE_LABEL[e.x] ?? e.x).toLowerCase() : '…');

export function renderPantalla(el, app, meta) {
  const { character, sheet, ctx, pjId } = app.state;
  const f = forjaDe(character);
  const pj = perfilForja(character, sheet, { maestros: ctx.torre?.maestros, charId: pjId });
  pj.saberes = saberesConocidos(character, { rangoIndice: pj.rango.indice, maestros: ctx.torre?.maestros, charId: pjId });
  app.ui.forjaTab ??= f.proyectos.length ? 'taller' : 'disenar';
  const tab = app.ui.forjaTab;
  setHtml(el, html`
    <div class="min-layout">
      <div class="min-main">
        <div class="min-nav">
          <button type="button" class="btn btn--ghost btn--sm" data-c="volver-lobby" data-oficio="">← Todos los oficios</button>
          <h2 class="min-title">${meta.icono} ${meta.nombre}</h2>
          <button type="button" class="btn btn--ghost btn--sm" data-guia="forja">📖 Guía</button>
          <button type="button" class="btn btn--ghost btn--sm" data-libro title="De dónde sale cada material y por qué algunos no van a la Forja">📖 Materiales</button>
        </div>
        ${ctx.puede ? '' : html`<p class="ofi-warn">🎯 ${ctx.razon} Puedes diseñar, pero no forjar.</p>`}
        <div class="fg-escena-wrap">${escenaForja({ sel: puestoActivo(tab, app.ui.forjaRama ?? 'pesada'), encendida: f.proyectos.some((p) => p.estado === 'trabajando'), obras: f.obras.length, propia: f.taller.montado === true, proyectos: f.proyectos.length })}</div>
        <div class="ofi-seg" role="tablist" aria-label="Forja">${TABS.map(([id, label]) => html`<button type="button" role="tab" data-ftab="${id}" aria-selected="${tab === id}">${label}${id === 'taller' && f.proyectos.length ? html` <small>${f.proyectos.length}</small>` : ''}</button>`)}</div>
        ${tab === 'disenar' ? vistaDisenar(app, pj) : tab === 'taller' ? vistaTaller(app, pj, f) : tab === 'disenos' ? vistaDisenos(app, pj, f) : tab === 'biblioteca' ? vistaBiblioteca(app, pj, f) : tab === 'deshuesadero' ? vistaDeshuesadero(app, pj) : tab === 'modificar' ? vistaModificar(app, pj) : tab === 'armeria' ? vistaArmamentistica(app, pj) : vistaObras(app, f)}
      </div>
      <aside class="min-side">${lateral(app, pj, f)}</aside>
    </div>`);
  aplicarColores(el);
  for (const b of el.querySelectorAll('[data-i]')) b.style.width = `${b.dataset.i}%`;
  // 2.47: el Manual de armas de fuego, dentro de la Armamentística.
  const manual = el.querySelector('[data-af-manual]');
  if (manual) manualArmas(manual);
  conectar(el, app, meta, pj);
}

// ── Lateral ─────────────────────────────────────────────────────────────

function lateral(app, pj, f) {
  const r = pj.rango;
  const montar = FORJA.taller.montar;
  return html`
    ${lineaInspiracion(app.state.character)}
    <section class="card min-rank-card">
      <h3>🏅 Forja: ${r.nombre}</h3>
      ${r.motivo ? html`<p class="ofi-origin">✦ <small>${r.motivo}</small></p>` : html`<p class="muted"><small>Sin relación con la forja: empiezas desde cero. Con ${FORJA.sinFormacion.xpNovato} XP de práctica (o un Maestro) llegas a Novato.</small></p>`}
      <div class="ofi-bar"><span class="ofi-bar__fill" data-i="${Math.round((r.progreso ?? 0) * 100)}"></span></div>
      <p class="muted"><small>${r.siguiente ? `${r.xp} / ${r.siguiente.xp} XP para ${r.siguiente.nombre}` : `${r.xp} XP · rango máximo`}</small></p>
      <ol class="min-ranks"><li class="${r.indice >= -1 ? 'is-on' : ''}">Sin formación</li>${RANGOS.map((x, i) => html`<li class="${i <= r.indice ? 'is-on' : ''}" title="${x.texto}">${x.nombre}</li>`)}</ol>
      <p class="muted"><small>Cómodo hasta: ${FORJA.niveles.filter((n) => n.comodo <= r.indice).at(-1)?.nombre ?? 'nada (todo te cuesta +2 a la CD)'}.</small></p>
    </section>
    ${tarjetaSaberes(app, pj, f)}
    <section class="card">
      <h3>🔥 Taller</h3>
      ${f.taller.montado ? html`<p>✅ Tienes tu forja montada. Trabajar allí es gratis (gasta carbón o leña de tus bolsas, o lo compras).</p>`
        : html`<p class="muted"><small>Tu propia forja: ${montar.requisitos.map((x) => `${x.n} ${x.recurso === 'estano' ? 'estaño' : x.recurso === 'carbon' ? 'carbón' : x.recurso}`).join(', ')} de Minería, o ${formatCp(montar.costoCp)}.</small></p>
          <div class="row"><button type="button" class="btn btn--ghost btn--sm" data-c="montar">Montarla con mis materiales</button><button type="button" class="btn btn--ghost btn--sm" data-c="montar-pagando">Pagar ${formatCp(montar.costoCp)}</button></div>`}
      <p class="muted"><small>O alquila una herrería: ${formatCp(ajustesDe(app).alquilerCp)} por día de trabajo (incluye las herramientas).</small></p>
      <p class="muted"><small>Herramientas: ${['forjado', 'mecanismo', 'optica', 'joyeria', 'cuero', 'talla'].map((p) => `${FORJA.procesos[p].nombre} ${herramientaPara(app.state.character, p) ? '✅' : '—'}`).join(' · ')}</small></p>
    </section>`;
}

/** Saberes: los que sabes, los que estás practicando y cómo aprender el resto. */
function tarjetaSaberes(app, pj, f) {
  const sabe = SABERES.filter((x) => pj.saberes.has(x.id));
  const practica = Object.entries(f.practica ?? {}).filter(([id]) => !pj.saberes.has(id) && saberDe(id));
  const proximos = SABERES.filter((x) => !pj.saberes.has(x.id) && x.rango <= Math.max(0, pj.rango.indice + 1)).slice(0, 6);
  return html`<section class="card forja-saberes-card">
    <h3>📚 Saberes <small class="muted">${sabe.length}/${SABERES.length}</small></h3>
    ${sabe.length ? html`<p class="forja-chips">${sabe.map((x) => html`<span class="badge" title="${x.texto}">${x.icono} ${x.nombre}</span>`)}</p>` : html`<p class="muted"><small>Todavía ninguno. Al llegar a Novato sabrás lo básico.</small></p>`}
    ${practica.length ? html`<p class="muted"><small>Practicando: ${practica.map(([id, n]) => `${saberDe(id).nombre} ${n}/${PRACTICA}`).join(' · ')}</small></p>` : ''}
    ${proximos.length ? html`<details><summary><small>Qué puedes aprender ahora</small></summary><ul class="forja-saberes">${proximos.map((x) => html`<li>${x.icono} ${x.nombre} <small class="muted">· ${x.rangoNombre} · ${x.texto}</small></li>`)}</ul></details>` : ''}
    <p class="muted"><small>Sin el saber puedes intentarlo igual (+${PENALIZACION.cd} a la CD por saber). Se aprende ${app.state.ctx.torre ? 'con un Maestro de forja del Gremio (pestaña «Maestros» de la Tienda) o ' : ''}practicando: ${PRACTICA} obras terminadas que lo pedían, si tu rango ya llega.</small></p>
  </section>`;
}

// ── Diseñar ─────────────────────────────────────────────────────────────

function borrador(app) {
  app.ui.forjaD ??= nuevoDiseno({});
  return app.ui.forjaD;
}

function tipoDe(d) {
  const mec = d.componentes.some((c) => COMPONENTES.find((x) => x.id === c)?.mecanico);
  const esp = d.efectos.length + d.otros.length > 0;
  return app_tipo(mec, esp);
}
const app_tipo = (mec, esp) => (mec && esp ? 'ambos' : mec ? 'mecanico' : esp ? 'especial' : 'normal');

function vistaDisenar(app, pj) {
  const d = borrador(app);
  const tipo = app.ui.forjaTipo ?? tipoDe(d);
  const forma = formaDe(d.forma, d.generica);
  const calc = forma ? calcular(d, opc(app, pj)) : null;
  const apr = aprobacion(app, d);
  const cand = app.ui.forjaCand ?? [];
  const entendido = app.ui.forjaEntendido ?? [];
  const ch = app.state.character;
  // 2.05: dos pestañas de un mismo oficio (herrería pesada y delicada).
  const rama = app.ui.forjaRama ?? (forma ? ramaDe(forma) : 'pesada');
  // 2.61: cada forma va a su rama (las armas finas y las armaduras ligeras, a la delicada).
  const grupos = Object.entries(CATEGORIAS).filter(([k]) => k !== 'otro').map(([k, c]) => [c, FORMAS_FORJA.filter((x) => x.categoria === k && ramaDe(x) === rama)]).filter(([, l]) => l.length);
  const efectos = EFECTOS.filter((e) => !forma || efectoAplica(e, forma.categoria));
  const partes = forma ? partesDe(d) : [];
  return html`<div class="forja-design">
    <div class="forja-ramas" role="tablist" aria-label="Rama de la herrería">${Object.entries(RAMAS).filter(([k]) => !k.startsWith('$')).map(([k, r]) => html`<button type="button" role="tab" class="forja-rama ${rama === k ? 'is-on' : ''}" data-frama="${k}" aria-selected="${rama === k}"><span aria-hidden="true">${r.icono}</span> ${r.nombre}<small>${r.texto}</small></button>`)}</div>
    ${rama === 'delicada' ? ajustarCuerpoHtml(app, pj) : ''}
    <section class="card forja-q">
      <label class="field__label" for="fj-texto"><b>¿Qué quieres fabricar?</b></label>
      <div class="forja-ask"><input id="fj-texto" class="input" data-fd="texto" maxlength="300" placeholder="Ej.: unas botas mecánicas que aumenten mi velocidad" value="${app.ui.forjaTexto ?? d.texto ?? ''}">
        <button type="button" class="btn btn--gold" data-c="entender">Entender</button></div>
      ${entendido.length ? html`<p class="forja-chips">${entendido.map((t) => html`<span class="badge">${t}</span>`)}</p>` : ''}
      ${cand.length > 1 && !forma ? html`<p><small>¿Cuál de estas?</small> ${cand.map((id) => html`<button type="button" class="chip-btn" data-forma="${id}">${formaDe(id)?.nombre}</button>`)}</p>` : ''}
      ${/\b(arco|ballesta)/i.test(app.ui.forjaTexto ?? d.texto ?? '') ? html`<p class="muted"><small>🏹 Los arcos y las ballestas ahora se hacen en la <b>🪚 Carpintería</b>. La Forja sigue con la lanza-ballesta y todo lo de la Armamentística.</small></p>` : ''}
    </section>

    <section class="card forja-q">
      <h3>1. ¿Qué es?</h3>
      <select class="select" data-fd="forma" aria-label="Forma del objeto">
        <option value="">— Elige —</option>
        ${grupos.map(([c, l]) => html`<optgroup label="${c.icono} ${c.nombre}">${l.map((x) => html`<option value="${x.id}" ${d.forma === x.id ? 'selected' : ''}>${x.nombre}</option>`)}</optgroup>`)}
        <option value="generica" ${d.forma === 'generica' ? 'selected' : ''}>✨ Otra cosa (la describo)</option>
      </select>
      ${d.forma === 'generica' ? html`<div class="forja-row">
        <input class="input" data-fd="g-nombre" maxlength="60" placeholder="¿Cómo se llama?" value="${d.generica?.nombre ?? ''}">
        <select class="select" data-fd="g-tamano" aria-label="Tamaño">${Object.entries(GENERICAS).map(([k, g]) => html`<option value="${k}" ${d.generica?.tamano === k ? 'selected' : ''}>Tamaño ${g.nombre}</option>`)}</select>
        <select class="select" data-fd="g-tipo" aria-label="Material principal">${['metal', 'madera', 'cuero', 'cristal', 'gema', 'hueso', 'piedra'].map((t) => html`<option value="${t}" ${d.generica?.tipo === t ? 'selected' : ''}>De ${t}</option>`)}</select>
      </div>` : ''}
    </section>

    ${forma ? html`
    <section class="card forja-q">
      <h3>2. ¿Qué tipo de ${forma.nombre.toLowerCase()} quieres fabricar?</h3>
      <div class="forja-tipos">${TIPOS.map(([id, label]) => html`<button type="button" class="chip-toggle ${tipo === id ? 'is-on' : ''}" data-tipo="${id}" aria-pressed="${tipo === id}">${label}</button>`)}</div>
    </section>

    ${forma.energia ? (() => {
      const en = energiaArma(forma, d.componentes);
      return html`<section class="card forja-q">
        <h3>⚡ Emisor y piezas de energía</h3>
        <p class="muted"><small>Hoy hace <b>${en.damage}</b> y gasta ${en.cargas} carga${en.cargas === 1 ? '' : 's'} de celda por disparo. Una ${forma.nombre.toLowerCase()} aguanta como mucho ${FORMAS_ENERGIA.topes[forma.energia.clase]}d${forma.energia.caras}.${en.topado ? ' Lo que pidas de más se pierde en calor.' : ''}</small></p>
        <div class="forja-checks">${COMPONENTES.filter((c) => c.soloEnergia).map((c) => html`<label class="check"><input type="checkbox" data-comp="${c.id}" ${d.componentes.includes(c.id) ? 'checked' : ''}> ${c.nombre} <small class="muted">+${c.pc} PC</small></label>`)}</div>
      </section>`;
    })() : ''}

    ${tipo === 'mecanico' || tipo === 'ambos' ? html`<section class="card forja-q">
      <h3>3. ¿Qué componentes lleva?</h3>
      <div class="forja-checks">${COMPONENTES.filter((c) => !c.soloEnergia).map((c) => html`<label class="check"><input type="checkbox" data-comp="${c.id}" ${d.componentes.includes(c.id) ? 'checked' : ''}> ${c.nombre} <small class="muted">+${c.pc} PC</small></label>`)}</div>
      <label class="field__label" for="fj-fun">¿Qué función cumple el mecanismo?</label>
      <input id="fj-fun" class="input" data-fd="funcion" maxlength="200" placeholder="Ej.: unos resortes en la suela que impulsan cada paso" value="${d.funcion}">
    </section>` : ''}

    ${tipo === 'especial' || tipo === 'ambos' ? html`<section class="card forja-q">
      <h3>${tipo === 'ambos' ? '4' : '3'}. ¿Qué función quieres que tenga?</h3>
      <div class="forja-checks">${efectos.map((e) => {
        const sel = d.efectos.find((x) => x.id === e.id);
        const via = viaDe(e, d);
        return html`<div class="forja-ef"><label class="check"><input type="checkbox" data-ef="${e.id}" ${sel ? 'checked' : ''}> ${e.nombre.replace('{x}', sel ? nombreX(sel) : '…')} <small class="muted">${VIA[via]}${e.rareza && via !== 'oficio' ? ` · ${RAREZAS[e.rareza].nombre.toLowerCase()}` : ''}</small></label>
          ${sel && e.parametro ? html`<select class="select select--sm" data-efx="${e.id}" aria-label="Tipo">${html`<option value="">— elige —</option>`}${Object.keys(e.parametro === 'dano' ? DANOS : CONDICIONES).map((k) => html`<option value="${k}" ${sel.x === k ? 'selected' : ''}>${e.parametro === 'dano' ? DAMAGE_LABEL[k] ?? k : k}</option>`)}</select>` : ''}
          <small class="muted forja-ef__txt">${e.texto.replaceAll('{x}', sel ? nombreX(sel) : '…')}</small></div>`;
      })}</div>
      <details class="forja-otro"><summary>Otro efecto (no está en la lista)</summary>
        <div class="forja-row"><input class="input" data-fd="otro-texto" maxlength="200" placeholder="Describe el efecto">
          <select class="select" data-fd="otro-rareza" aria-label="Rareza">${Object.entries(RAREZAS).map(([k, r]) => html`<option value="${k}" ${k === 'poco-comun' ? 'selected' : ''}>${r.nombre}</option>`)}</select>
          <select class="select" data-fd="otro-via" aria-label="Cómo se consigue"><option value="magia">🔮 Con magia</option><option value="mecanismo">⚙️ Con un mecanismo</option></select>
          <button type="button" class="btn btn--ghost btn--sm" data-c="otro-add">Añadir</button></div>
        <p class="muted"><small>El DM decide en la mesa cómo funciona exactamente; aquí cuenta para la dificultad, el tiempo y el valor.</small></p>
      </details>
      ${d.otros.length ? html`<ul class="forja-otros">${d.otros.map((o, i) => html`<li>${o.texto} <small class="muted">${o.via === 'magia' ? '🔮' : '⚙️'} ${RAREZAS[o.rareza].nombre.toLowerCase()}</small> <button type="button" class="icon-btn" data-otro-del="${i}" aria-label="Quitar">×</button></li>`)}</ul>` : ''}
    </section>` : ''}

    ${mesaFabricacion({ ch, partes, sel: app.ui.forjaMatSel ?? null, fundir: Boolean(calc?.fundicion?.activa), rasgos: calc?.rasgos ?? [] })}
    ${bloqueFundicion({ calc, ch })}
    <p class="muted forja-mesa__pie"><small>Los materiales salen de tus bolsas (Minería, Leñador, Cantera, Caza) o del inventario. Lo básico se puede comprar en la forja (1,5 × su valor). <button type="button" class="btn btn--ghost btn--sm" data-libro>📖 ¿De dónde sale cada material?</button></small></p>

    ${calc?.magia ? html`<section class="card forja-q">
      <h3>¿De dónde sale la magia?</h3>
      <div class="forja-tipos">${Object.entries(FUENTES_MAGIA).map(([k, fm]) => html`<button type="button" class="chip-toggle ${d.fuente === k ? 'is-on' : ''}" data-fuente="${k}" aria-pressed="${d.fuente === k}" ${k === 'propia' && !pj.lanzador ? 'disabled title="No lanzas conjuros"' : ''}>${fm.nombre}${fm.tiempo > 1 ? ` (×${fm.tiempo} tiempo)` : ''}</button>`)}</div>
      <p class="muted"><small>${d.fuente ? FUENTES_MAGIA[d.fuente].texto : 'Si no tienes acceso a la magia, usa un grimorio, un pergamino o un encantador: tarda un poco más.'}</small></p>
    </section>` : ''}

    <section class="card forja-q">
      <h3>Nombre</h3>
      <input class="input" data-fd="nombre" maxlength="80" placeholder="${nombreSugerido(d)}" value="${d.nombre}">
    </section>

    ${d.otros.length ? tarjetaAprobacion(apr) : ''}
    ${fichaDiseno(calc, d, pj)}
    <div class="row forja-actions">
      <button type="button" class="btn btn--ghost" data-c="guardar">💾 Guardar diseño</button>
      <button type="button" class="btn btn--gold" data-c="empezar" ${calc?.ok && app.state.ctx.puede && apr.estado === 'aprobada' ? '' : 'disabled'}>🔥 Empezar a forjar</button>
      <button type="button" class="btn btn--ghost" data-c="nuevo">Empezar otro diseño</button>
    </div>` : ''}
  </div>`;
}

/** La ficha del diseño: dificultad, tiempo, etapas, riesgos y valor (editable). */
function fichaDiseno(calc, d, pj) {
  if (!calc) return '';
  if (!calc.ok && !calc.forma) return html`<p class="ofi-warn">${calc.faltan.join(' ')}</p>`;
  const v = calc.valor;
  return html`<section class="card forja-ficha">
    <h3>📐 Ficha del diseño</h3>
    ${calc.faltan.length ? html`<p class="ofi-warn">${calc.faltan.join(' ')}</p>` : ''}
    <div class="forja-stats">
      <div><small>Complejidad</small><b>${calc.nivel.nombre}</b><small>${calc.pc} PC</small></div>
      <div><small>CD</small><b>${calc.cd}</b><small>${[calc.gap ? `+${calc.gap * FORJA.penalizacionNivel.cd} por tu rango` : '', calc.penSaberes ? `+${calc.penSaberes} por saberes` : ''].filter(Boolean).join(' · ') || 'a tu alcance'}</small></div>
      <div><small>Tiempo</small><b>${calc.horas < 1 ? `${Math.round(calc.horas * 60)} min` : `${calc.horas} h`}</b><small>${calc.horas > HORAS_DIA ? `≈ ${Math.ceil(calc.horas / HORAS_DIA)} jornadas` : 'en una jornada'}</small></div>
      <div><small>Tu rango</small><b>${pj.rango.nombre}</b><small>${calc.gap ? `${calc.gap} nivel${calc.gap > 1 ? 'es' : ''} por encima` : 'cómodo'}</small></div>
    </div>
    ${calc.saberes.length ? html`<h4>Saberes que pide</h4><ul class="forja-saberes">${calc.saberes.map((x) => html`<li class="${x.sabe ? 'is-ok' : 'is-ko'}">${x.sabe ? '✅' : '❌'} ${x.icono} <b>${x.nombre}</b> <small class="muted">· ${x.rangoNombre} · por ${x.motivo}${x.sabe ? '' : ` · +${PENALIZACION.cd} CD`}</small></li>`)}</ul>` : ''}
    <details><summary>De dónde sale la complejidad</summary><ul>${calc.desglose.map((x) => html`<li>${x.concepto}: +${x.pc} PC</li>`)}</ul></details>
    <h4>Etapas</h4>
    <ol class="forja-etapas">${calc.etapas.map((e) => html`<li>${e.nombre} <small class="muted">· ${jornadas(e.horas)} · CD ${e.cd}${e.esperaDias ? ` · luego reposa ${e.esperaDias} día${e.esperaDias > 1 ? 's' : ''}` : ''}${e.clave ? ' · etapa clave' : ''}</small></li>`)}</ol>
    ${calc.efectosTexto.length ? html`<h4>Qué hará</h4><ul>${calc.efectosTexto.map((t) => html`<li>${t}</li>`)}</ul>` : ''}
    ${calc.riesgos.length ? html`<h4>Riesgos</h4><ul class="forja-riesgos">${calc.riesgos.map((t) => html`<li>${t}</li>`)}</ul>` : ''}
    <h4>Valor</h4>
    <table class="ofi-table"><tbody>
      <tr><td>Materiales (calidad común)</td><td>${formatCp(v.materialesCp)}</td></tr>
      <tr><td>Mano de obra (${calc.horas} h de ${pj.rango.nombre.toLowerCase()})</td><td>${formatCp(v.manoObraCp)}</td></tr>
      ${v.magiaCp ? html`<tr><td>Efectos (magia o mecanismo)</td><td>${formatCp(v.magiaCp)}</td></tr>` : ''}
      ${v.catalogoCp ? html`<tr><td>Precio en la Tienda (referencia)</td><td>${formatCp(v.catalogoCp)}</td></tr>` : ''}
      <tr><th>Valor sugerido (calidad común)</th><th>${formatCp(v.sugeridoCp)}</th></tr>
    </tbody></table>
    <div class="forja-row"><label class="field__label" for="fj-valor">Tu precio (po), si quieres cambiarlo</label>
      <input id="fj-valor" type="number" class="input input--num" min="0" step="0.01" data-fd="valor" placeholder="${(v.sugeridoCp / gp()).toFixed(2)}" value="${d.valorCp ? (d.valorCp / gp()).toFixed(2) : ''}">
      <small class="muted">Vacío = el sugerido. La calidad final lo multiplica (Defectuoso ×0,5 … Obra maestra ×5).</small></div>
  </section>`;
}

/** 🔩 Ajustar el cuerpo (Herrería delicada, 2.05). */
function ajustarCuerpoHtml(app, pj) {
  const ch = app.state.character;
  const constructo = esConstructo(ch);
  return html`<details class="card forja-q forja-ajustes" ${app.ui.forjaAjOpen ? 'open' : ''}>
    <summary><b>🔩 Ajustar el cuerpo</b> <small class="muted">· para Forjados, Autómatas y otros cuerpos que no son orgánicos</small></summary>
    ${constructo ? '' : html`<p class="muted"><small>Tu PJ es de carne y hueso: lo suyo son los injertos del Alquimista. Esto es para cuerpos de metal y mecanismos.</small></p>`}
    <p class="muted"><small>Desde ${RANGOS[AJ.rangoMinimo].nombre}. ${AJ.horas} h · Destreza o Juego de Manos + herramientas de herrero. Gasta metal de tus bolsas (tienes ${metalDisponible(ch)}) y piezas mecánicas. Siempre trae un efecto secundario al azar; con un 1 o fallando por 5, el cuerpo la rechaza (2d6).</small></p>
    <ul class="forja-cat">${AJUSTES.map((a) => {
      const falta = faltaAjuste(ch, a, pj.rango.indice);
      return html`<li><span><b>${a.nombre}</b> <small class="muted">· ${RANGOS[a.rango].nombre} · CD ${cdAjuste(a)} · ${a.metal} metal + ${formatCp(a.piezasCp)}</small><br><small>${a.texto}</small>${falta.length ? html`<br><small class="ofi-warn">${falta[0]}</small>` : ''}</span>
        <button type="button" class="btn btn--gold btn--sm" data-ajustar="${a.id}" ${falta.length || !app.state.ctx.puede ? 'disabled' : ''}>🔩 Ajustar</button></li>`;
    })}</ul>
    <p class="muted"><small>Por ahora, sobre tu propio cuerpo. Queda como Rasgo en tu ficha y sus efectos se aplican solos.</small></p>
  </details>`;
}

function aplicarInterpretacion(app, texto) {
  const r = interpretar(texto);
  const d = nuevoDiseno({ id: app.ui.forjaD?.id, texto, forma: r.forma, componentes: r.componentes, efectos: r.efectos, ...(r.fundir ? { fundir: true } : {}) });
  // Materiales mencionados: a las partes de su tipo.
  if (d.forma) {
    for (const id of r.materiales) {
      const m = materialDe(id);
      for (const p of partesDe(d)) if (materialesPara(p.tipo).includes(m) && !d.materiales[p.id]) d.materiales[p.id] = id;
    }
  }
  app.ui.forjaD = d;
  if (d.forma) app.ui.forjaRama = ramaDe(formaDe(d.forma, d.generica));
  app.ui.forjaTexto = texto;
  app.ui.forjaCand = r.candidatas;
  app.ui.forjaTipo = app_tipo(r.mecanico, r.especial);
  app.ui.forjaEntendido = r.entendido.length ? r.entendido : ['No reconocí qué objeto es: elígelo en la lista o «Otra cosa».'];
}

// ── Taller ──────────────────────────────────────────────────────────────

function vistaTaller(app, pj, f) {
  if (!f.proyectos.length) return html`<div class="card"><p>No tienes nada en el yunque.</p><button type="button" class="btn btn--gold" data-ftab="disenar">✏️ Diseñar algo</button></div>`;
  const { ctx } = app.state;
  const j = app.horasHoy();
  const juegos = juegosActivos();
  const ocupado = Boolean(app.actividadEnCurso());
  return html`${ocupado ? avisoOficio(app, textoBloqueo(app)) : ''}<label class="check forja-juegos-toggle"><input type="checkbox" data-juegos ${juegos ? 'checked' : ''}> 🎮 Minijuegos al cerrar cada etapa <small class="muted">(temperatura, ritmo y calibrado: de −1 a +3 a la tirada)</small></label>
  <div class="forja-proyectos">${f.proyectos.map((p) => {
    const total = p.calc.etapas.reduce((t, e) => t + e.horas, 0);
    const hecho = p.calc.etapas.slice(0, p.etapa).reduce((t, e) => t + e.horas, 0) + Math.min(p.avance, p.calc.etapas[p.etapa]?.horas ?? 0);
    const e = p.calc.etapas[p.etapa];
    const bloqueado = p.avance > 0 || p.extra > 0;
    const metodo = p.metodo ?? app.ui[`fjMet-${p.id}`] ?? 'normal';
    const necesita = e ? horasEtapa(p, metodo) : 0;
    const libres = Math.max(0, HORAS_MAX - j.horas);
    const sugerido = Math.min(Math.max(0.25, necesita - p.avance), Math.max(0.25, HORAS_DIA - j.horas), libres || 0.25);
    const b = e ? pj.bono(e, { fuente: p.fuente, taller: p.taller }) : null;
    let cuerpo = '';
    if (p.estado === 'terminado') {
      const { calidad, media, tope } = calidadFinal(p, pj.rango.indice);
      const sug = valorObra(p, calidad);
      cuerpo = html`<div class="forja-fin" data-c="${calidad.color}">
        <p class="forja-cal">${'★'.repeat(calidad.estrellas)} <b>${calidad.nombre}</b> <small class="muted">(media ${media})</small></p>
        <p class="muted"><small>${calidad.texto}${tope ? ` ${tope}` : ''}${p.inesperado ? ` · ✨ ${p.inesperado}` : ''}</small></p>
        <div class="forja-row"><label class="field__label" for="fv-${p.id}">Valor (po)${p.calc.cantidad > 1 ? ' del lote' : ''}</label>
          <input id="fv-${p.id}" type="number" class="input input--num" min="0" step="0.01" data-valor="${p.id}" value="${(sug / gp()).toFixed(2)}">
          <small class="muted">Sugerido: ${formatCp(sug)}. Cámbialo si quieres.</small></div>
        <button type="button" class="btn btn--gold" data-entregar="${p.id}">🎁 Llevar al inventario</button></div>`;
    } else if (p.estado === 'inutil') {
      cuerpo = html`<p>La pieza quedó inutilizable. Recupera la chatarra: la mitad del material vuelve a tus bolsas (calidad pobre).</p><button type="button" class="btn btn--ghost" data-chatarra="${p.id}">♻️ Recoger la chatarra</button>`;
    } else if (p.estado === 'reponer') {
      cuerpo = html`<p>Una pifia echó a perder parte del material. Repónlo para seguir: <b>${formatCp(p.deudaCp)}</b>.</p><button type="button" class="btn btn--gold" data-reponer="${p.id}">Reponer</button>`;
    } else if (p.estado === 'esperando' && ctx.dia < p.esperaHasta) {
      cuerpo = html`<p>⏳ La pieza reposa hasta el día <b>${p.esperaHasta}</b> (hoy es el ${ctx.dia}). Mientras, puedes trabajar en otra cosa.</p>`;
    } else if (e) {
      cuerpo = html`
        <p><b>Etapa ${p.etapa + 1}/${p.calc.etapas.length}: ${e.nombre}</b>${e.clave ? html` <span class="badge">clave</span>` : ''}${juegoDe(e, formaDe(p.diseno?.forma, p.diseno?.generica)) && juegos ? insigniaJuego(juegoDe(e, formaDe(p.diseno?.forma, p.diseno?.generica))) : ''} <small class="muted">· CD ${e.cd + (METODOS[metodo]?.cd ?? 0)} · tu bono ${signo(b.total)} (${b.texto}) · ${p.avance}/${necesita} h</small></p>
        <div class="forja-metodos" role="radiogroup" aria-label="Método">${e.opciones.map((o) => {
          const m = METODOS[o.metodo];
          const on = metodo === o.metodo;
          return html`<button type="button" class="forja-metodo ${on ? 'is-on' : ''}" data-metodo="${o.metodo}" data-p="${p.id}" role="radio" aria-checked="${on}" ${bloqueado && !on ? 'disabled' : ''}>
            <b>${o.nombre}</b><small>${m.nombre}${m.cd ? ` · CD ${signo(m.cd)}` : ''}${m.tiempo !== 1 ? ` · tiempo ×${m.tiempo}` : ''}${m.q ? ` · calidad ${signo(m.q)}` : ''}${m.seguro ? ' · seguro' : ''}</small></button>`;
        })}</div>
        ${bloqueado ? html`<p class="muted"><small>El método de esta etapa ya está decidido.</small></p>` : ''}
        <div class="forja-row">
          <label class="field__label" for="fh-${p.id}">Horas</label>
          <input id="fh-${p.id}" type="number" class="input input--num" min="0.25" max="${libres}" step="0.25" data-horas="${p.id}" value="${sugerido}">
          <button type="button" class="btn btn--gold" data-trabajar="${p.id}" ${ctx.puede && libres > 0 && !ocupado ? '' : 'disabled'} title="${ocupado ? textoBloqueo(app) : ''}">🔨 Trabajar</button>
          <small class="muted">Te quedan ${libres} h hoy (${Math.max(0, HORAS_DIA - j.horas)} sin forzar).${p.taller === 'alquilado' && p.pagadoDia !== ctx.dia ? ` Hoy pagarás la herrería (${formatCp(p.alquilerCp ?? FORJA.taller.alquilado.cpPorDia)}).` : ''}</small>
        </div>`;
    }
    return html`<article class="card forja-proy">
      <header><h3>${p.nombre} <small class="muted">· ${ESTADO_P[p.estado]} · ${p.taller === 'alquilado' ? 'forja alquilada' : 'tu forja'}</small></h3>
        <div class="ofi-bar"><span class="ofi-bar__fill" data-i="${Math.round((hecho / Math.max(0.25, total)) * 100)}"></span></div>
        <p class="muted"><small>${Math.round(hecho * 4) / 4} / ${total} h · ${p.calc.etapas.map((x, i) => (i < p.etapa ? '●' : i === p.etapa ? '◐' : '○')).join(' ')}${p.fallos ? ` · ${p.fallos} fallo${p.fallos > 1 ? 's' : ''}` : ''}${p.pifias ? ` · ${p.pifias} pifia${p.pifias > 1 ? 's' : ''}` : ''}</small></p></header>
      ${cuerpo}
      ${p.log.length ? html`<details class="forja-log"><summary>Bitácora</summary><ol>${p.log.map((l) => html`<li><small class="muted">Día ${l.dia}</small> ${l.texto}</li>`)}</ol></details>` : ''}
      ${['terminado', 'inutil'].includes(p.estado) ? '' : html`<button type="button" class="btn btn--ghost btn--sm" data-abandonar="${p.id}">Abandonar</button>`}
    </article>`;
  })}</div>`;
}

// ── Diseños y obras ─────────────────────────────────────────────────────

function vistaDisenos(app, pj, f) {
  if (!f.disenos.length) return html`<div class="card"><p>Todavía no guardaste ningún diseño.</p></div>`;
  return html`<ul class="forja-lista">${f.disenos.map((d) => {
    const c = calcular(d, opc(app, pj));
    return html`<li class="card"><div><b>${d.nombre || nombreSugerido(d)}</b> <small class="muted">v${d.version}${c.ok ? ` · ${c.nivel.nombre} · ${c.pc} PC · ${jornadas(c.horas)}` : ` · ${c.faltan[0]}`}</small>
      ${d.texto ? html`<br><small class="muted">«${d.texto}»</small>` : ''}</div>
      <div class="row"><button type="button" class="btn btn--ghost btn--sm" data-editar="${d.id}">Editar</button><button type="button" class="btn btn--gold btn--sm" data-forjar="${d.id}" ${c.ok && app.state.ctx.puede ? '' : 'disabled'}>Forjar</button><button type="button" class="icon-btn icon-btn--danger" data-borrar="${d.id}" aria-label="Borrar ${d.nombre || 'diseño'}">×</button></div></li>`;
  })}</ul>`;
}

/** Aprobación del DM para los efectos inventados. */
function tarjetaAprobacion(apr) {
  const txt = {
    falta: 'Tus efectos inventados necesitan la aprobación del DM (que también fija su rareza). Guarda el diseño y pídela.',
    pendiente: 'Pedido al DM: esperando su respuesta.',
    aprobada: 'El DM lo aprobó. ¡A forjar!',
    rechazada: 'El DM lo rechazó. Cambia el efecto y vuelve a pedirlo.',
  }[apr.estado];
  const s = apr.solicitud;
  return html`<section class="card forja-q forja-aprob is-${apr.estado}">
    <h3>🎲 Efectos inventados · ${apr.estado === 'falta' ? 'sin pedir' : apr.estado}</h3>
    <p>${txt}</p>
    ${s?.rarezas ? html`<p class="muted"><small>Rareza fijada por el DM: ${s.rarezas.map((r) => RAREZAS[r]?.nombre ?? r).join(', ')}.</small></p>` : ''}
    ${s?.nota ? html`<p class="muted"><small>Nota del DM: «${s.nota}»</small></p>` : ''}
    ${['falta', 'rechazada'].includes(apr.estado) ? html`<button type="button" class="btn btn--gold btn--sm" data-c="pedir-dm">Pedir aprobación al DM</button>` : ''}
  </section>`;
}

function vistaObras(app, f) {
  const ch = app.state.character;
  const { ctx, pjId } = app.state;
  const obras = obrasEnInventario(ch);
  const comprador = compradorDelDia('forja', pjId, ctx.dia);
  const reg = regateoDeHoy(ch, ctx.dia);
  const historia = f.obras.length ? html`<h3>Últimas obras</h3><ul class="forja-lista">${f.obras.map((o) => {
    const c = calidadDe(o.calidad);
    return html`<li class="card" data-c="${c.color}"><div><b>${o.nombre}</b> <small class="muted">· día ${o.dia}</small></div><div><span class="forja-cal">${'★'.repeat(c.estrellas)} ${c.nombre}</span> · ${formatCp(o.valorCp)}</div></li>`;
  })}</ul>` : html`<div class="card"><p>Aún no terminaste ninguna obra.</p></div>`;
  return html`<section class="card forja-venta">
    <h3>💰 Vender tus obras</h3>
    <p>${comprador.raza.icono} <b>${comprador.nombre}</b> <small class="muted">· ${comprador.raza.nombre} · ${comprador.personalidad.nombre ?? ''} · ${comprador.experiencia.nombre ?? ''}</small></p>
    <p class="muted"><small>${FORJA.venta.texto}${reg ? ` Hoy regateaste: ${porcentaje(1 + reg) >= 0 ? '+' : ''}${porcentaje(1 + reg)} %.` : ''}</small></p>
    ${forjaDe(ch).regateo?.dia === ctx.dia ? '' : html`<button type="button" class="btn btn--ghost btn--sm" data-c="regatear" ${ctx.puede ? '' : 'disabled'}>🗣️ Regatear (una vez al día)</button>`}
    ${obras.length ? html`<table class="ofi-table"><thead><tr><th>Obra</th><th>Calidad</th><th>Ofrece</th><th></th></tr></thead><tbody>
      ${obras.map((o) => {
        const of = ofertaObra(o, comprador, reg);
        const cal = calidadDe(o.item.forja?.calidad ?? 'comun');
        return html`<tr><td>${o.item.name} <small class="muted">×${o.item.quantity}</small></td><td>${'★'.repeat(cal.estrellas)} ${cal.nombre}</td><td>${formatCp(of.unidadCp)}${o.item.quantity > 1 ? ' c/u' : ''} <small class="muted">(${porcentaje(of.mult) >= 0 ? '+' : ''}${porcentaje(of.mult)} %)</small></td>
          <td class="row"><button type="button" class="btn btn--gold btn--sm" data-vender="${o.index}" data-n="1" ${ctx.puede && of.unidadCp > 0 ? '' : 'disabled'}>Vender 1</button>${o.item.quantity > 1 ? html`<button type="button" class="btn btn--ghost btn--sm" data-vender="${o.index}" data-n="${o.item.quantity}" ${ctx.puede ? '' : 'disabled'}>Todo</button>` : ''}</td></tr>`;
      })}</tbody></table>` : html`<p class="muted">No llevas ninguna obra en el inventario.</p>`}
  </section>
  ${historia}`;
}

// ── Diálogos ────────────────────────────────────────────────────────────

/** Elegir taller, calidades y confirmar costes antes de empezar. → { taller, calidades } o null */
function dialogoEmpezar(app, d, pj) {
  const ch = app.state.character;
  const calc = calcular(d, opc(app, pj));
  const t = talleres(ch, calc, ajustesDe(app));
  const partes = partesDe(d).filter((p) => p.activa);
  let taller = t.propio.ok ? 'propio' : 'alquilado';
  const calidades = {};
  for (const p of partes) {
    const ex = existenciasMaterial(ch, p.material);
    calidades[p.id] = ['comun', 'fina', 'excepcional', 'pobre'].find((k) => ex[k] >= p.n) ?? 'comun';
  }
  return openDialog({
    title: `🔥 Forjar «${d.nombre || nombreSugerido(d)}»`,
    size: 'md',
    render(body, close) {
      const pintar = () => {
        const plan = planMateriales(ch, d, calidades);
        const magiaCp = calc.magia ? RAREZAS[calc.magia.rareza].costoCp * (d.fuente === 'tercero' ? 1 + FUENTES_MAGIA.tercero.costoMult : 1) : 0;
        setHtml(body, html`<div class="forja-start">
          <h4>¿Dónde?</h4>
          <label class="check"><input type="radio" name="fj-taller" value="propio" ${taller === 'propio' ? 'checked' : ''} ${t.propio.ok ? '' : 'disabled'}> Tu forja (gratis) ${t.propio.ok ? '' : html`<small class="muted">— ${t.propio.motivo}</small>`}</label>
          <label class="check"><input type="radio" name="fj-taller" value="alquilado" ${taller === 'alquilado' ? 'checked' : ''}> Forja alquilada (${formatCp(t.alquilado.cpPorDia)} por día de trabajo)</label>
          <h4>¿Con qué calidad de material?</h4>
          <table class="ofi-table"><tbody>${partes.map((p) => {
            const ex = existenciasMaterial(ch, p.material);
            return html`<tr><td>${p.nombre} ×${p.n}</td><td>${p.material.nombre}</td><td><select class="select select--sm" data-cal="${p.id}">${CALIDADES_MAT.map((k) => html`<option value="${k}" ${calidades[p.id] === k ? 'selected' : ''} ${ex[k] >= p.n || (k === 'comun' && p.material.compra) ? '' : 'disabled'}>${NOMBRE_CALIDAD[k]} (tienes ${ex[k]}${k === 'comun' && p.material.compra && ex[k] < p.n ? '; el resto se compra' : ''})</option>`)}</select></td></tr>`;
          })}</tbody></table>
          <p class="muted"><small>Mejor material, mejor calidad final: Pobre −1, Fina +1, Excepcional +2.</small></p>
          ${plan.faltan.length ? html`<p class="ofi-warn">Te faltan: ${plan.faltan.map((x) => `${x.n}× ${x.nombre}`).join(', ')}.</p>` : ''}
          <ul>
            ${plan.comprarCp ? html`<li>Comprar lo que falta: ${formatCp(plan.comprarCp)}</li>` : ''}
            ${magiaCp ? html`<li>Componentes de la magia${d.fuente === 'tercero' ? ' y el encantador' : ''}: ${formatCp(Math.round(magiaCp))}</li>` : ''}
            ${d.fuente === 'pergamino' ? html`<li>Se gasta un pergamino de tu inventario.</li>` : ''}
            ${calc.fundicion?.molde ? html`<li>🧱 ${calc.fundicion.molde.nombre} pierde ${calc.fundicion.molde.desgaste} de durabilidad${Number.isFinite(calc.fundicion.molde.dur) ? ` (queda en ${calc.fundicion.molde.dur - calc.fundicion.molde.desgaste}/${calc.fundicion.molde.max})` : ''}.</li>` : ''}
          </ul>
          <div class="dialog__actions"><button type="button" class="btn btn--ghost" data-v="no">Cancelar</button><button type="button" class="btn btn--gold" data-v="si" ${plan.faltan.length ? 'disabled' : ''}>Empezar</button></div>
        </div>`);
      };
      pintar();
      body.addEventListener('change', (e) => {
        if (e.target.name === 'fj-taller') taller = e.target.value;
        const k = e.target.dataset.cal;
        if (k) calidades[k] = e.target.value;
        pintar();
      });
      body.addEventListener('click', (e) => {
        const v = e.target.closest('[data-v]')?.dataset.v;
        if (v) close(v === 'si' ? { taller, calidades } : null);
      });
    },
  });
}

function dialogoResultado(titulo, textos, tiradas) {
  return openDialog({
    title: titulo,
    size: 'md',
    className: 'dialog--oficio-recompensa',
    render(body, close) {
      setHtml(body, html`<div class="ofi-reward">
        ${tiradas.map((t) => tiradaHtml(t, { titulo: t.etapa }))}
        <ul class="ofi-reward__events">${textos.map((t) => html`<li>${t}</li>`)}</ul>
        <div class="dialog__actions"><button type="button" class="btn btn--gold" data-v>Seguir</button></div></div>`);
      body.addEventListener('click', (e) => { if (e.target.closest('[data-v]')) close(); });
    },
  });
}

// ── Eventos ─────────────────────────────────────────────────────────────

function conectar(el, app, meta, pj) {
  // Siempre la vista viva: tras un commit, la pantalla se vuelve a montar en otro elemento (AgSt 1.96).
  const rerender = () => app.render();
  const { ctx, pjId } = app.state;
  const salvCon = () => app.state.sheet.saves?.find((s) => s.ability === 'constitucion')?.bonus ?? 0;

  async function guardar(d, { aviso = true } = {}) {
    const r = guardarDiseno(app.state.character, { ...d, nombre: d.nombre || nombreSugerido(d) }, { dia: ctx.dia });
    if (r.error) { toast(r.error, { type: 'warning' }); return null; }
    app.ui.forjaD = { ...r.diseno };
    await app.commit(r.character, [], { publicar: false });
    if (aviso) toast(`Diseño guardado (v${r.diseno.version}).`, { type: 'success' });
    return r.diseno;
  }

  async function empezar(d0) {
    const d = await guardar(d0, { aviso: false });
    if (!d) return;
    const op = await dialogoEmpezar(app, d, pj);
    if (!op) return;
    const apr = aprobacion(app, d);
    if (apr.estado !== 'aprobada') return toast('El DM tiene que aprobar tus efectos inventados antes de forjar.', { type: 'warning' });
    const r = iniciarProyecto(app.state.character, { diseno: d, taller: op.taller, calidades: op.calidades, dia: ctx.dia, rango: pj.rango.indice, lanzador: pj.lanzador, saberes: pj.saberes, aprobacion: apr.solicitud ? { rarezas: apr.solicitud.rarezas } : null, ajustes: ajustesDe(app) });
    if (r.error) return toast(r.error, { type: 'warning' });
    Object.assign(app.ui, { forjaTab: 'taller', forjaD: null, forjaEntendido: null, forjaCand: null, forjaTexto: '', forjaTipo: null });
    await app.commit(r.character, [{ kind: 'oficio', text: `🔨 Empieza a forjar «${r.proyecto.nombre}».`, visibility: 'privado' }]);
    toast(`¡Al yunque! ${r.gastoCp ? `Pagaste ${formatCp(r.gastoCp)}.` : ''}`, { type: 'success' });
  }

  async function trabajar(id) {
    // 1.82: como en los demás oficios, no se trabaja en el yunque con una veta o una salida a medias.
    if (app.actividadEnCurso()) return toast(textoBloqueo(app), { type: 'warning' });
    let horas = Number(el.querySelector(`[data-horas="${id}"]`)?.value) || 1;
    const juegos = juegosActivos() && ctx.puede;
    let bonoJuego = null;
    const textos = [];
    const tiradas = [];
    let ultimo = null;
    // Fase 3: el trabajo se para en cada etapa con minijuego; se juega y se sigue con las horas que sobran.
    for (let vuelta = 0; vuelta < 12; vuelta += 1) {
      const j = app.horasHoy();
      const p = forjaDe(app.state.character).proyectos.find((x) => x.id === id);
      if (!p) break;
      const metodo = p.metodo ?? app.ui[`fjMet-${id}`] ?? 'normal';
      const res = trabajarProyecto(app.state.character, {
        proyectoId: id, horas, metodo, dia: ctx.dia, horasHoy: j.horas, agotado: j.agotado,
        seed: `${pjId}|forja`, perfil: pj, salvacionCon: salvCon(), juegos, bonoJuego,
      });
      if (res.error) { if (!vuelta) toast(res.error, { type: 'warning' }); break; }
      ultimo = res;
      const rec = aplicarRecompensa(res.character, {
        oficio: 'forja', def: DEF, modo: 'trabajo', titulo: `${res.proyecto.nombre}`, lugar: res.proyecto.taller === 'alquilado' ? 'Forja alquilada' : 'Tu forja',
        lotes: [], xp: 0, dano: 0, gastoCp: res.gastoCp, horas: res.horasUsadas, horasInicio: j.horas, dia: ctx.dia, agotado: res.agotado,
        herramienta: res.herramienta, inspUsada: res.inspUsada, hpMax: app.state.sheet.hp.max, estado: forjaDe(res.character), notas: res.textos.join(' ').slice(0, 380),
      });
      await app.commit(rec.character, rec.events, { publicar: false });
      textos.push(...res.textos);
      tiradas.push(...res.tiradas);
      if (!res.esperaJuego) break;
      const e = res.proyecto.calc.etapas[res.proyecto.etapa];
      const met = res.proyecto.metodo ?? metodo;
      bonoJuego = await jugar(res.esperaJuego, { etapa: e, metodo: met, cd: e.cd + (METODOS[met]?.cd ?? 0), seed: `${pjId}|${id}|${res.proyecto.etapa}|${res.proyecto.intento}`, forma: formaDe(res.proyecto.diseno?.forma, res.proyecto.diseno?.generica) });
      if (!bonoJuego) { textos.push(`«${e.nombre}» queda lista: juega el minijuego (o tira sin él) cuando vuelvas a trabajar.`); break; }
      horas = res.horasSobran;
    }
    app.sincronizarFranja();
    if (!ultimo) return;
    if (tiradas.length || ultimo.terminado || ultimo.proyecto.estado !== 'trabajando') await dialogoResultado(`🔨 ${ultimo.proyecto.nombre}`, textos, tiradas);
    else if (textos.length) toast(textos.join(' '), { type: 'info' });
  }

  async function entregar(id) {
    const input = el.querySelector(`[data-valor="${id}"]`);
    const valorCp = input && input.value !== '' ? Math.round(Number(input.value) * gp()) : null;
    const antes = pj.rango;
    const res = entregarObra(app.state.character, { proyectoId: id, valorCp, dia: ctx.dia, rangoIndice: antes.indice, autor: app.state.character.identity?.name ?? '' });
    if (res.error) return toast(res.error, { type: 'warning' });
    const rec = aplicarRecompensa(res.character, {
      oficio: 'forja', def: DEF, modo: 'obra', titulo: `Obra: ${res.item.name}`, lugar: '', lotes: [], xp: res.xp, horas: 0, dia: ctx.dia,
      estado: forjaDe(res.character), notas: `Calidad ${res.calidad.nombre} · valor ${formatCp(res.valorCp)}.`,
    });
    await app.commit(rec.character, [...rec.events, { kind: 'oficio', text: `🔨 Termina «${res.item.name}» (${res.calidad.nombre}).`, visibility: 'privado' }]);
    const despues = perfilForja(app.state.character, app.state.sheet, { maestros: ctx.torre?.maestros, charId: pjId }).rango;
    await dialogoResultado(`🏁 ${res.item.name}`, [
      `${'★'.repeat(res.calidad.estrellas)} Calidad ${res.calidad.nombre}. ${res.calidad.texto}`,
      `Valor: ${formatCp(res.valorCp)}${res.item.quantity > 1 ? ' cada uno' : ''}. Ya está en tu inventario${res.item.effects?.length ? `; sus efectos cuentan mientras lo lleves ${res.item.requiresAttunement ? 'sintonizado' : 'equipado'}` : ''}.`,
      `+${res.xp} XP de forja.${despues.indice > antes.indice ? ` ¡Subes a ${despues.nombre}!` : ''}`,
      ...res.aprendidos.map((id) => `📚 A fuerza de práctica aprendes «${saberDe(id).nombre}».`),
      ...(moldeDeItem(res.item) ? [`🧱 Molde listo: durabilidad ${moldeDeItem(res.item).max}. Lo verás en 📚 Biblioteca → Moldes.`] : []),
      ...(res.descubiertos ?? []).map((x) => (x.tipo === 'especial' ? `🌟 ¡Descubrimiento! ${x.nombre}: ${x.texto}` : `🔹 Nueva variante: ${x.nombre}.`)),
    ], []);
  }

  el.onchange = (ev) => {
    const t = ev.target;
    if (t.matches('[data-juegos]')) { activarJuegos(t.checked); return rerender(); }
    // 2.47: Cartuchería (pólvora de la escopeta, punta).
    if (t.dataset.armSel) { seleccionCartucho(app)[t.dataset.armSel] = t.value; return rerender(); }
    // El buscador del Manual de armas de fuego lleva sus propios eventos.
    if (t.closest('[data-af-manual]')) return undefined;
    const d = app.ui.forjaD ? { ...app.ui.forjaD } : null;
    if (!d) return;
    const k = t.dataset.fd;
    if (k === 'texto') { app.ui.forjaTexto = t.value; return; }
    if (k === 'forma') {
      d.forma = t.value || null;
      if (d.forma === 'generica') d.generica = { tamano: 'mediano', tipo: 'metal', nombre: '' };
      d.materiales = {};
      d.efectos = d.efectos.filter((e) => !formaDe(d.forma, d.generica) || efectoAplica(efectoDe(e.id), formaDe(d.forma, d.generica).categoria));
    } else if (k === 'g-nombre') d.generica = { ...d.generica, nombre: t.value };
    else if (k === 'g-tamano') d.generica = { ...d.generica, tamano: t.value };
    else if (k === 'g-tipo') { d.generica = { ...d.generica, tipo: t.value }; d.materiales = {}; }
    else if (k === 'funcion') d.funcion = t.value;
    else if (k === 'nombre') d.nombre = t.value;
    else if (k === 'valor') {
      const v = Number(t.value);
      if (t.value === '' || !(v >= 0)) delete d.valorCp;
      else d.valorCp = Math.round(v * gp());
    } else if (t.dataset.comp) d.componentes = t.checked ? [...d.componentes, t.dataset.comp] : d.componentes.filter((c) => c !== t.dataset.comp);
    else if (t.dataset.ef) d.efectos = t.checked ? [...d.efectos, { id: t.dataset.ef }] : d.efectos.filter((e) => e.id !== t.dataset.ef);
    else if (t.dataset.efx) d.efectos = d.efectos.map((e) => (e.id === t.dataset.efx ? { id: e.id, ...(t.value ? { x: t.value } : {}) } : e));
    else if (t.dataset.mat) d.materiales = { ...d.materiales, [t.dataset.mat]: t.value };
    else if (t.dataset.opc) d.opcionales = t.checked ? [...d.opcionales, t.dataset.opc] : d.opcionales.filter((x) => x !== t.dataset.opc);
    else return;
    app.ui.forjaD = normalizarDiseno(d) ?? d;
    rerender();
  };

  // Mesa de fabricación (1.99): arrastrar un material a una parte.
  const ponerMaterial = (parte, matId) => {
    const d = app.ui.forjaD;
    if (!d) return false;
    const p = partesDe(d).find((x) => x.id === parte);
    const m = materialDe(matId);
    if (!p || !m) return false;
    if (!materialesPara(p.tipo).includes(m)) { toast(`${m.nombre} no sirve para «${p.nombre}».`, { type: 'warning' }); return false; }
    app.ui.forjaD = normalizarDiseno({ ...d, materiales: { ...d.materiales, [parte]: matId } }) ?? d;
    app.ui.forjaMatSel = null;
    rerender();
    return true;
  };
  el.ondragstart = (ev) => {
    const chip = ev.target.closest?.('[data-matchip]');
    if (chip) ev.dataTransfer.setData('text/plain', chip.dataset.matchip);
  };
  el.ondragover = (ev) => { if (ev.target.closest?.('[data-slot]')) ev.preventDefault(); };
  el.ondrop = (ev) => {
    const slot = ev.target.closest?.('[data-slot]');
    if (!slot) return;
    ev.preventDefault();
    ponerMaterial(slot.dataset.slot, ev.dataTransfer.getData('text/plain'));
  };

  async function reparar(index) {
    if (app.actividadEnCurso()) return toast(textoBloqueo(app), { type: 'warning' });
    const j = app.horasHoy();
    if (j.horas + MOLDES_CFG.reparar.horas > HORAS_MAX) return toast('No te quedan horas hoy para reparar un molde.', { type: 'warning' });
    const b = pj.bono({ atributo: MOLDES_CFG.reparar.atributo, proceso: 'forjado' });
    const r = repararMolde(app.state.character, { index, bono: b.total, seed: `${pjId}:${ctx.dia}:${j.horas}:molde:${index}`, pj: { inspiracion: pj.inspiracion } });
    if (r.error) return toast(r.error, { type: 'warning' });
    const rec = aplicarRecompensa(r.character, { inspUsada: r.inspUsada, oficio: 'forja', def: DEF, modo: 'reparar', titulo: 'Reparar un molde', lugar: '', lotes: [], xp: 0, horas: r.horas, horasInicio: j.horas, dia: ctx.dia, estado: forjaDe(r.character), notas: r.texto });
    await app.commit(rec.character, rec.events);
    return dialogoResultado('🔧 Reparar el molde', [r.texto], [{ ...r.tirada, etapa: `Reparar (${b.texto})` }]);
  }

  async function ajustar(id) {
    if (app.actividadEnCurso()) return toast(textoBloqueo(app), { type: 'warning' });
    const j = app.horasHoy();
    if (j.horas + AJ.horas > HORAS_MAX) return toast(`Ajustar el cuerpo lleva ${AJ.horas} h y no te quedan hoy.`, { type: 'warning' });
    const b = pj.bono({ atributo: 'destreza', proceso: 'mecanismo' });
    const r = ajustarCuerpo(app.state.character, { id, rangoIndice: pj.rango.indice, bono: b.total, seed: `${pjId}:${ctx.dia}:${j.horas}:ajuste:${id}`, pj: { inspiracion: pj.inspiracion }, autor: app.state.character.identity?.name ?? '', hpMax: app.state.sheet?.hp?.max ?? null });
    if (r.error) return toast(r.error, { type: 'warning' });
    const rec = aplicarRecompensa(r.character, { inspUsada: r.inspUsada, oficio: 'forja', def: DEF, modo: 'ajuste', titulo: 'Ajustar el cuerpo', lugar: '', lotes: [], xp: r.xp, horas: r.horas, horasInicio: j.horas, dia: ctx.dia, estado: forjaDe(r.character), notas: r.texto });
    await app.commit(rec.character, [...rec.events, ...(r.exito ? [{ kind: 'oficio', text: `🔩 ${r.texto}`, visibility: 'publico' }] : [])]);
    return dialogoResultado('🔩 Ajustar el cuerpo', [r.texto], [{ ...r.tirada, etapa: `Ajustar (${b.texto})` }]);
  }

  async function desguazarObjeto(index) {
    if (app.actividadEnCurso()) return toast(textoBloqueo(app), { type: 'warning' });
    const j = app.horasHoy();
    if (j.horas + 1 > HORAS_MAX) return toast('No te quedan horas hoy para desguazar.', { type: 'warning' });
    const b = pj.bono({ atributo: 'fuerza', proceso: 'forjado' });
    const nombre = app.state.character.equipment.items[index]?.name ?? 'el objeto';
    if (!(await confirmDialog({ title: 'Desguazar', message: `${nombre} se desarma para siempre (una unidad). ¿Seguro?`, confirmLabel: '♻️ Desguazar', danger: true }))) return undefined;
    const r = desguazar(app.state.character, { index, bono: b.total, seed: `${pjId}:${ctx.dia}:${j.horas}:desguace:${index}`, pj: { inspiracion: pj.inspiracion } });
    if (r.error) return toast(r.error, { type: 'warning' });
    const rec = aplicarRecompensa(r.character, { inspUsada: r.inspUsada, oficio: 'forja', def: DEF, modo: 'desguace', titulo: `Desguazar ${nombre}`, lugar: 'Deshuesadero', lotes: [], xp: 1, horas: r.horas, horasInicio: j.horas, dia: ctx.dia, estado: forjaDe(r.character), notas: r.texto });
    await app.commit(rec.character, rec.events);
    return dialogoResultado('♻️ Deshuesadero', [r.texto], [{ ...r.tirada, etapa: `Desguazar (${b.texto})` }]);
  }

  // 2.23: 🛠️ Modificar un arma.
  async function modificarArma(opcion) {
    if (app.actividadEnCurso()) return toast(textoBloqueo(app), { type: 'warning' });
    const index = app.ui.forjaMod;
    const o = opcionesModificar(app.state.character, index).find((x) => x.id === opcion);
    if (!o) return undefined;
    const j = app.horasHoy();
    if (j.horas + o.horas > HORAS_MAX) return toast(`No te quedan horas hoy (${o.horas} h).`, { type: 'warning' });
    const b = pj.bono({ atributo: 'fuerza', proceso: 'forjado' });
    const nombre = app.state.character.equipment.items[index]?.name ?? 'el arma';
    const r = modificar(app.state.character, { index, opcion, bono: b.total, seed: `${pjId}:${ctx.dia}:${j.horas}:mod:${index}:${opcion}`, pj: { inspiracion: pj.inspiracion } });
    if (r.error) return toast(r.error, { type: 'warning' });
    const apiladas0 = (Number(app.state.character.equipment.items[index]?.quantity) || 1) > 1;
    const rec = aplicarRecompensa(r.character, { inspUsada: r.inspUsada, oficio: 'forja', def: DEF, modo: 'modificar', titulo: `${r.opcion.nombre.replace(/^\S+\s/, '')}: ${nombre}`, lugar: 'Forja', lotes: [], xp: r.exito ? 2 : 1, horas: r.horas, horasInicio: j.horas, dia: ctx.dia, estado: forjaDe(r.character), notas: r.texto });
    await app.commit(rec.character, rec.events);
    // Si estaban apiladas, la trabajada queda sola justo después.
    if (apiladas0) app.ui.forjaMod = index + 1;
    return dialogoResultado('🛠️ Modificar', [r.texto], [{ ...r.tirada, etapa: `${r.opcion.nombre} (${b.texto})` }]);
  }

  async function estudiar(index) {
    if (app.actividadEnCurso()) return toast(textoBloqueo(app), { type: 'warning' });
    const j = app.horasHoy();
    if (j.horas + MOLDES_CFG.aprender.horas > HORAS_MAX) return toast('No te quedan horas hoy para estudiar un plano.', { type: 'warning' });
    const c = structuredClone(app.state.character);
    c.oficios ??= {};
    c.oficios.estado = { ...(c.oficios.estado ?? {}), forja: forjaDe(c) };
    const r = aprenderPlano(c, c.oficios.estado.forja, { index, rangoIndice: pj.rango.indice, dia: ctx.dia });
    if (r.error) return toast(r.error, { type: 'warning' });
    const rec = aplicarRecompensa(c, { oficio: 'forja', def: DEF, modo: 'estudiar', titulo: `Estudiar ${r.plano.nombre}`, lugar: '', lotes: [], xp: 0, horas: MOLDES_CFG.aprender.horas, horasInicio: j.horas, dia: ctx.dia, estado: c.oficios.estado.forja, notas: r.texto });
    await app.commit(rec.character, [...rec.events, { kind: 'oficio', text: `📜 Aprende «${r.plano.nombre}».`, visibility: 'privado' }]);
    return toast(r.texto, { type: 'success' });
  }

  // 2.47: 🧪 Polvorería.
  async function mezclarPolvora(id) {
    if (app.actividadEnCurso()) return toast(textoBloqueo(app), { type: 'warning' });
    const r0 = recetaPolvora(id);
    const j = app.horasHoy();
    if (j.horas + r0.horas > HORAS_MAX) return toast(`No te quedan horas hoy (${r0.horas} h).`, { type: 'warning' });
    const b = pj.bono({ atributo: 'inteligencia', proceso: 'mecanismo' });
    const seed = `${pjId}:${ctx.dia}:${j.horas}:polvora:${id}`;
    let juego = null;
    if (juegosActivos()) {
      juego = await jugar('dosificar', { etapa: { nombre: `Mezclar ${r0.nombre.toLowerCase()}` }, metodo: 'normal', cd: r0.cd, seed, mezcla: r0.mezcla });
      if (!juego) return undefined;
    }
    const r = hacerPolvora(app.state.character, { id, bono: b.total + (juego?.bono ?? 0), seed, pj: { inspiracion: pj.inspiracion }, rango: pj.rango.indice });
    if (r.error) return toast(r.error, { type: 'warning' });
    const rec = aplicarRecompensa(r.character, { inspUsada: r.inspUsada, oficio: 'forja', def: DEF, modo: 'polvora', titulo: `Mezclar ${r0.nombre.toLowerCase()}`, lugar: 'Armamentística', lotes: [], xp: r.exito ? 3 : 1, horas: r.horas, horasInicio: j.horas, dia: ctx.dia, estado: forjaDe(r.character), notas: r.texto });
    await app.commit(rec.character, rec.events);
    return dialogoResultado('🧪 Polvorería', [r.texto, ...(juego ? [`${juego.icono} ${juego.texto} (${juego.bono >= 0 ? '+' : ''}${juego.bono})`] : [])], [{ ...r.tirada, etapa: `Mezclar (${b.texto})` }]);
  }

  // 2.47: 🔩 Cartuchería.
  async function hacerLote() {
    if (app.actividadEnCurso()) return toast(textoBloqueo(app), { type: 'warning' });
    const sel = { ...seleccionCartucho(app) };
    const plan = planCartucho(app.state.character, sel, { rango: pj.rango.indice });
    if (plan.error) return toast(plan.error, { type: 'warning' });
    const j = app.horasHoy();
    if (j.horas + plan.horas > HORAS_MAX) return toast(`No te quedan horas hoy (${plan.horas} h).`, { type: 'warning' });
    const b = pj.bono({ atributo: 'destreza', proceso: 'mecanismo' });
    const seed = `${pjId}:${ctx.dia}:${j.horas}:cartucho:${sel.receta}:${sel.opcion}`;
    let juego = null;
    if (juegosActivos()) {
      juego = await jugar('ensamblado', { etapa: { nombre: `Montar ${plan.nombre.toLowerCase()}` }, metodo: 'normal', cd: plan.cd, seed, arquetipo: arquetipoCartucho(plan.municion.bala) });
      if (!juego) return undefined;
    }
    const r = hacerCartuchos(app.state.character, { ...sel, bono: b.total + (juego?.bono ?? 0), seed, pj: { inspiracion: pj.inspiracion }, rango: pj.rango.indice });
    if (r.error) return toast(r.error, { type: 'warning' });
    const rec = aplicarRecompensa(r.character, { inspUsada: r.inspUsada, oficio: 'forja', def: DEF, modo: 'cartuchos', titulo: `Cartuchos: ${plan.nombre}`, lugar: 'Armamentística', lotes: [], xp: r.exito ? 2 : 1, horas: r.horas, horasInicio: j.horas, dia: ctx.dia, estado: forjaDe(r.character), notas: r.texto });
    await app.commit(rec.character, rec.events);
    return dialogoResultado('🔩 Cartuchería', [r.texto, ...(juego ? [`${juego.icono} ${juego.texto} (${juego.bono >= 0 ? '+' : ''}${juego.bono})`] : [])], [{ ...r.tirada, etapa: `Hacer el lote (${b.texto})` }]);
  }

  el.onkeydown = (ev) => {
    const g = ev.target.closest?.('.fg-est');
    if (g && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); g.dispatchEvent(new MouseEvent('click', { bubbles: true })); }
  };
  el.onclick = async (ev) => {
    const t = ev.target;
    // 2.38: los puestos de la herrería llevan a su pestaña (y a su rama, al diseñar).
    const puesto = t.closest('[data-fg-puesto]')?.dataset.fgPuesto;
    if (puesto && PUESTOS[puesto]) {
      app.ui.forjaTab = PUESTOS[puesto].tab;
      if (PUESTOS[puesto].rama) app.ui.forjaRama = PUESTOS[puesto].rama;
      return rerender();
    }
    if (t.closest('[data-inspiracion]')) return inspiracionUI(app);
    const fbib = t.closest('[data-fbib]')?.dataset.fbib;
    if (fbib) { app.ui.forjaBib = fbib; return rerender(); }
    const chip = t.closest('[data-matchip]')?.dataset.matchip;
    if (chip) { app.ui.forjaMatSel = app.ui.forjaMatSel === chip ? null : chip; return rerender(); }
    const slot = t.closest('[data-slot]');
    if (slot && app.ui.forjaMatSel && !t.closest('select, input, label')) return ponerMaterial(slot.dataset.slot, app.ui.forjaMatSel);
    const fund = t.closest('[data-fundir]')?.dataset.fundir;
    if (fund && app.ui.forjaD) { app.ui.forjaD = normalizarDiseno({ ...app.ui.forjaD, fundir: fund === 'si' }) ?? app.ui.forjaD; return rerender(); }
    const usar = t.closest('[data-usar-molde]')?.dataset.usarMolde;
    if (usar) { Object.assign(app.ui, { forjaD: nuevoDiseno({ forma: usar, fundir: true }), forjaTab: 'disenar', forjaEntendido: null, forjaCand: null, forjaTexto: '', forjaTipo: null }); return rerender(); }
    const ir = t.closest('[data-ftab-ir]');
    if (ir?.dataset.forma) { Object.assign(app.ui, { forjaD: nuevoDiseno({ forma: ir.dataset.forma }), forjaTab: 'disenar', forjaEntendido: null, forjaCand: null, forjaTexto: '', forjaTipo: null }); return rerender(); }
    const rep = t.closest('[data-reparar]')?.dataset.reparar;
    if (rep !== undefined) return bloquear(el, () => reparar(Number(rep)), 'No se pudo reparar el molde.');
    const rama = t.closest('[data-frama]')?.dataset.frama;
    if (rama) { app.ui.forjaRama = rama; return rerender(); }
    const aj = t.closest('[data-ajustar]')?.dataset.ajustar;
    if (aj) return bloquear(el, () => ajustar(aj), 'No se pudo ajustar el cuerpo.');
    if (t.closest('.forja-ajustes > summary')) { app.ui.forjaAjOpen = !t.closest('details').open; return undefined; }
    const ms = t.closest('[data-mod-sel]')?.dataset.modSel;
    if (ms !== undefined) { app.ui.forjaMod = Number(ms); return rerender(); }
    const mo = t.closest('[data-modificar]')?.dataset.modificar;
    if (mo) return bloquear(el, () => modificarArma(mo), 'No se pudo modificar el arma.');
    const dz = t.closest('[data-desguazar]')?.dataset.desguazar;
    if (dz !== undefined) return bloquear(el, () => desguazarObjeto(Number(dz)), 'No se pudo desguazar.');
    const est = t.closest('[data-aprender-plano]')?.dataset.aprenderPlano;
    if (est !== undefined) return bloquear(el, () => estudiar(Number(est)), 'No se pudo estudiar el plano.');
    const ftab = t.closest('[data-ftab]')?.dataset.ftab;
    if (ftab) { app.ui.forjaTab = ftab; return rerender(); }
    // 2.47: ⚙️ Armamentística.
    const farm = t.closest('[data-farm]')?.dataset.farm;
    if (farm) { app.ui.forjaArm = farm; return rerender(); }
    const arec = t.closest('[data-arm-receta]')?.dataset.armReceta;
    if (arec) { Object.assign(seleccionCartucho(app), { receta: arec, opcion: 0, polvora: recetaCartucho(arec)?.polvora ?? seleccionCartucho(app).polvora }); return rerender(); }
    const aop = t.closest('[data-arm-opcion]')?.dataset.armOpcion;
    if (aop !== undefined) { seleccionCartucho(app).opcion = Number(aop); return rerender(); }
    const mezclar = t.closest('[data-arm-mezclar]')?.dataset.armMezclar;
    if (mezclar) return bloquear(el, () => mezclarPolvora(mezclar), 'No se pudo hacer la pólvora.');
    if (t.closest('[data-arm-cartuchos]')) return bloquear(el, () => hacerLote(), 'No se pudo hacer el lote.');
    const c = t.closest('[data-c]')?.dataset.c;
    const d = app.ui.forjaD;
    if (c === 'entender') {
      const texto = el.querySelector('[data-fd="texto"]')?.value ?? '';
      if (!texto.trim()) return toast('Escribe qué quieres fabricar.', { type: 'warning' });
      aplicarInterpretacion(app, texto.trim());
      return rerender();
    }
    if (c === 'pedir-dm' && d) {
      return bloquear(el, async () => {
        const g = await guardar(d, { aviso: false });
        if (!g) return;
        const r = await app.service.forjaSolicitar(pjId, { disenoId: g.id, nombre: g.nombre, otros: g.otros });
        if (r.error) return toast(r.error, { type: 'warning' });
        app.state.ctx.forjaMundo = r.forjaMundo;
        app.render();
        toast(r.message, { type: 'success' });
      }, 'No se pudo pedir la aprobación al DM.');
    }
    if (c === 'regatear') {
      const sk = (n) => app.state.sheet.skills.find((x) => x.name === n)?.bonus ?? 0;
      const bono = Math.max(sk('Persuasión'), sk('Engaño'));
      const comprador = compradorDelDia('forja', pjId, ctx.dia);
      const r = regatearObra(app.state.character, { comprador, bono, dia: ctx.dia, inspiracion: pj.inspiracion });
      if (r.error) return toast(r.error, { type: 'warning' });
      await app.commit(r.character, [], { publicar: false });
      return dialogoResultado('🗣️ Regateo', [r.texto, `Precio de hoy: ${porcentaje(1 + r.ajuste) >= 0 ? '+' : ''}${porcentaje(1 + r.ajuste)} %.`], [{ ...r.tirada, etapa: 'Regatear' }]);
    }
    const vd = t.closest('[data-vender]');
    if (vd) {
      return bloquear(el, async () => {
        const comprador = compradorDelDia('forja', pjId, ctx.dia);
        const r = venderObra(app.state.character, { index: Number(vd.dataset.vender), qty: Number(vd.dataset.n) || 1, comprador, dia: ctx.dia });
        if (r.error) return toast(r.error, { type: 'warning' });
        const rec = aplicarRecompensa(r.character, { oficio: 'forja', def: DEF, modo: 'venta', titulo: `Vende ${r.n}× ${r.nombre}`, lugar: comprador.nombre, lotes: [], xp: 0, horas: 0, dia: ctx.dia, ganaCp: r.cp, estado: forjaDe(r.character), notas: `${comprador.nombre} paga ${formatCp(r.cp)}.` });
        await app.commit(rec.character, rec.events);
        toast(`Vendes ${r.n}× ${r.nombre} por ${formatCp(r.cp)}.`, { type: 'success' });
      }, 'No se pudo vender.');
    }
    if (c === 'nuevo') { app.ui.forjaD = nuevoDiseno({}); app.ui.forjaEntendido = null; app.ui.forjaCand = null; app.ui.forjaTexto = ''; app.ui.forjaTipo = null; return rerender(); }
    if (c === 'guardar' && d) return bloquear(el, () => guardar(d));
    if (c === 'empezar' && d) return bloquear(el, () => empezar(d));
    if (c === 'montar' || c === 'montar-pagando') {
      const r = montarTaller(app.state.character, { pagando: c === 'montar-pagando' });
      if (r.error) return toast(r.error, { type: 'warning' });
      await app.commit(r.character, [{ kind: 'oficio', text: '🔨 Monta su propia forja.', visibility: 'privado' }]);
      return toast('¡Tu forja está lista!', { type: 'success' });
    }
    if (c === 'otro-add' && d) {
      const texto = el.querySelector('[data-fd="otro-texto"]')?.value?.trim();
      if (!texto) return toast('Describe el efecto.', { type: 'warning' });
      app.ui.forjaD = normalizarDiseno({ ...d, otros: [...d.otros, { texto, rareza: el.querySelector('[data-fd="otro-rareza"]').value, via: el.querySelector('[data-fd="otro-via"]').value }] });
      return rerender();
    }
    const od = t.closest('[data-otro-del]')?.dataset.otroDel;
    if (od !== undefined && d) { app.ui.forjaD = normalizarDiseno({ ...d, otros: d.otros.filter((_, i) => i !== Number(od)) }); return rerender(); }
    const fm = t.closest('[data-forma]')?.dataset.forma;
    if (fm && d) { app.ui.forjaD = normalizarDiseno({ ...d, forma: fm, materiales: {} }); app.ui.forjaCand = null; return rerender(); }
    const tipo = t.closest('[data-tipo]')?.dataset.tipo;
    if (tipo && d) {
      app.ui.forjaTipo = tipo;
      const mec = tipo === 'mecanico' || tipo === 'ambos';
      const esp = tipo === 'especial' || tipo === 'ambos';
      const comps = mec ? (d.componentes.some((x) => COMPONENTES.find((y) => y.id === x)?.mecanico) ? d.componentes : [...d.componentes, 'mecanismo-simple']) : d.componentes.filter((x) => !COMPONENTES.find((y) => y.id === x)?.mecanico);
      app.ui.forjaD = normalizarDiseno({ ...d, componentes: comps, ...(esp ? {} : { efectos: [], otros: [] }) });
      return rerender();
    }
    const fuente = t.closest('[data-fuente]')?.dataset.fuente;
    if (fuente && d) { app.ui.forjaD = normalizarDiseno({ ...d, fuente }); return rerender(); }
    const met = t.closest('[data-metodo]');
    if (met) { app.ui[`fjMet-${met.dataset.p}`] = met.dataset.metodo; return rerender(); }
    const tr = t.closest('[data-trabajar]')?.dataset.trabajar;
    if (tr) return bloquear(el, () => trabajar(tr), 'No se pudo trabajar en la obra.');
    const rp = t.closest('[data-reponer]')?.dataset.reponer;
    if (rp) {
      const r = reponerMaterial(app.state.character, rp);
      if (r.error) return toast(r.error, { type: 'warning' });
      return app.commit(r.character, [], { publicar: false });
    }
    const en = t.closest('[data-entregar]')?.dataset.entregar;
    if (en) return bloquear(el, () => entregar(en), 'No se pudo terminar la obra.');
    const cha = t.closest('[data-chatarra]')?.dataset.chatarra;
    if (cha) {
      const r = recogerChatarra(app.state.character, cha);
      if (r.error) return toast(r.error, { type: 'warning' });
      const rec = aplicarRecompensa(r.character, { oficio: 'forja', def: DEF, modo: 'chatarra', titulo: `Chatarra de ${r.proyecto.nombre}`, lotes: [], xp: r.xp, horas: 0, dia: ctx.dia, estado: forjaDe(r.character), notas: 'La pieza se perdió.' });
      await app.commit(rec.character, rec.events);
      return toast(`Recuperas ${r.devuelto.map((x) => `${x.n} ${x.recurso}`).join(', ') || 'nada'} (calidad pobre) y +${r.xp} XP.`, { type: 'info' });
    }
    const ab = t.closest('[data-abandonar]')?.dataset.abandonar;
    if (ab) {
      if (!(await confirmDialog({ title: 'Abandonar la obra', message: 'Se pierde todo lo invertido. ¿Seguro?', confirmLabel: 'Abandonar', danger: true }))) return;
      const r = abandonarProyecto(app.state.character, ab);
      if (r.error) return toast(r.error, { type: 'warning' });
      return app.commit(r.character, [], { publicar: false });
    }
    const ed = t.closest('[data-editar]')?.dataset.editar;
    if (ed) {
      const dd = forjaDe(app.state.character).disenos.find((x) => x.id === ed);
      Object.assign(app.ui, { forjaD: { ...dd }, forjaTab: 'disenar', forjaTexto: dd.texto, forjaEntendido: null, forjaCand: null, forjaTipo: null });
      return rerender();
    }
    const fj = t.closest('[data-forjar]')?.dataset.forjar;
    if (fj) {
      const dd = forjaDe(app.state.character).disenos.find((x) => x.id === fj);
      return bloquear(el, () => empezar(dd));
    }
    const bo = t.closest('[data-borrar]')?.dataset.borrar;
    if (bo) {
      if (!(await confirmDialog({ title: 'Borrar diseño', message: 'Las obras ya empezadas no cambian.', confirmLabel: 'Borrar', danger: true }))) return;
      return app.commit(borrarDiseno(app.state.character, bo).character, [], { publicar: false });
    }
    return undefined;
  };
}
