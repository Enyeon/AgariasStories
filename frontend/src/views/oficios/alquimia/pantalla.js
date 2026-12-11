// Pantalla del Alquimista (AgSt 1.84, fase E1). Tres mesas:
//   🧪 Extraer      un ingrediente de tus bolsas → un frasco de una de sus esencias
//   📜 Recetario    receta + frascos → pociones, venenos, aceites y elixires
//   🔬 Experimentar mezclar frascos sin receta: descubrir recetas (o un accidente)
// Hace falta un laboratorio (propio o la mesa alquilada del boticario) y
// suministros de alquimista. La lógica está en domain/oficios/alquimia.
// E2 (AgSt 1.85): en el Recetario también se estudian recetarios y copias,
// se proponen recetas inventadas al DM y el inventor copia las suyas.
import { html, setHtml } from '../../../ui/dom.js';
import { toast } from '../../../ui/feedback.js';
import { formatCp, pay, coinsInCp } from '../../../domain/money.js';
import { HORAS_MAX } from '../../../domain/oficios/core/estado.js';
import { sacar } from '../../../domain/oficios/core/bolsas.js';
import { aplicarRecompensa, guardarEstado } from '../../../domain/oficios/core/recompensas.js';
import { ALQUIMIA as CFG, DEF_ALQUIMIA as DEF, ESENCIAS, RECETAS, PUREZAS, ingredientesDe, frascosDe, frascoDe, recetaDe } from '../../../domain/oficios/alquimia/datos.js';
import { perfilAlquimia } from '../../../domain/oficios/alquimia/perfil.js';
import { librosDe, estudiar, hojaDe, copiaDeReceta, alcanzaReceta } from '../../../domain/oficios/alquimia/ensenanza.js';
import { ESTADOS_RECETA, ESTADOS_PROYECTO, ESTADOS_INJERTO } from '../../../domain/shop/alquimia-dm.js';
import { extraer, cdExtraer, preparar, elegirFrascos, horasTanda, puedePreparar, efectoDe, valorDosis, itemDePocion, experimentar, claveMezcla, alquilerCp, reactivosCp, diasReposo } from '../../../domain/oficios/alquimia/acciones.js';
import { RANGOS } from '../../../domain/oficios/core/maestria.js';
import ITEMS from '../../../data/shop/items.json';
import { aplicarColores, signo, horasTxt, tirada as tiradaHtml } from '../comun.js';
import { tarjetaComprador } from '../bolsas.js';
import { inspiracionUI, lineaInspiracion, tarjetaMaestria, especialidadUI, bloquear } from '../lateral.js';
import { textoBloqueo, avisoOficio } from '../actividad.js';
import { dondeSuministros } from './donde.js';
import { BIO, HUECOS, HUECO_IDS, especieBio, partesDe, vitalesDe, caducadasDe, recursoVital, disenar, crear, vinculoDe } from '../../../domain/oficios/alquimia/biomancia.js';
import { createCompanion } from '../../../domain/schema.js';
import { aplicarCaducidad, proximoVencimiento, DIAS_VITAL } from '../../../domain/oficios/alquimia/caducidad.js';
import { MOD, INJERTOS, injertoDe, disenarInjerto, realizarInjerto, secundarioAzar, rasgoInjerto, rasgoVinculo } from '../../../domain/oficios/alquimia/modificar.js';

const OFICIO = 'alquimia';
const PUREZA_ORDEN = Object.keys(PUREZAS);
const LISTA = ITEMS.items ?? ITEMS;
const catalogo = (id) => LISTA.find((x) => x.id === id) ?? null;
const chip = (es, extra = '') => (/^vital-/.test(es)
  ? html`<span class="alq-esencia" data-c="#c03050">🩸 ${recursoVital(es)?.nombre ?? 'Esencia vital'}${extra}</span>`
  : es === 'vital' ? html`<span class="alq-esencia" data-c="#c03050">🩸 Esencia vital${extra}</span>`
    : html`<span class="alq-esencia" data-c="${ESENCIAS[es]?.color}">${ESENCIAS[es]?.icono} ${ESENCIAS[es]?.nombre}${extra}</span>`);
/** Calidad de un ingrediente (la de su oficio). */
const CALIDAD_ING = { pobre: 'Pobre', comun: 'Común', fina: 'Fina', excepcional: 'Excepcional' };
const estadoDe = (character) => character.oficios?.estado?.[OFICIO] ?? { recetas: [], alquilado: 0, probadas: [] };

/** ¿Puede trabajar hoy? → '' o el motivo. */
function bloqueoDe(app, pj, practica, horas = 1) {
  const { character, ctx } = app.state;
  // Sin suministros se puede practicar (no gasta ni da nada): así se aprende a usar la mesa.
  if (practica) return '';
  if (!pj.herramienta) return `Necesitas suministros de alquimista. ${dondeSuministros(ctx).texto} Mientras tanto, puedes usar 🎯 Práctica.`;
  if (pj.hp.actual <= 0) return 'Sin puntos de golpe no puedes trabajar: descansa primero (o practica).';
  if (app.actividadEnCurso()) return textoBloqueo(app);
  if (!pj.laboratorio && estadoDe(character).alquilado !== ctx.dia) return 'Necesitas un laboratorio: alquila la mesa del boticario por hoy o compra uno.';
  if (app.horasHoy().horas + horas > HORAS_MAX) return 'Hoy ya no te quedan horas: pasa el día (🌙 arriba) o vuelve mañana.';
  return '';
}

const mundoDe = (app) => app.state.ctx.alquimiaMundo ?? null;
const VITAL_CHIP = '🩸';
/** ¿Biomancia activa en la campaña? (la enciende el DM) */
const bioActiva = (app) => mundoDe(app)?.biomancia?.activa === true;
/** ¿Puede sacar la esencia vital de este ingrediente? */
const puedeVital = (app, pj, ing) => Boolean(ing?.vital) && bioActiva(app) && pj.rango.indice >= BIO.rangoMinimo;

export function renderPantalla(el, app, meta) {
  const { character, sheet, ctx, pjId } = app.state;
  // Las esencias vitales caducan (1.93): se fechan y, si vencieron, salen de la Estantería.
  const cad = aplicarCaducidad(character, ctx.dia);
  if (cad.cambio && !app.ui.alqCaducando) {
    app.ui.alqCaducando = true;
    const n = cad.vencidos.reduce((t, v) => t + v.n, 0);
    const texto = n ? `🩸 Se echan a perder ${n} esencia${n === 1 ? '' : 's'} vital${n === 1 ? '' : 'es'}: ${cad.vencidos.map((v) => `${recursoVital(v.recurso)?.nombre ?? v.recurso} ×${v.n}`).join(', ')}. Quedan como frascos de esencia caducada.` : '';
    Promise.resolve(app.commit(cad.character, texto ? [{ kind: 'oficio', text: texto, visibility: 'publico' }] : []))
      .catch((err) => toast(err?.message ?? 'No se pudo guardar.', { type: 'error' }))
      .finally(() => { app.ui.alqCaducando = false; });
    if (texto) toast(texto, { type: 'warning' });
  }
  const pj = perfilAlquimia(character, sheet, { mundo: mundoDe(app), charId: pjId });
  const practica = !ctx.puede || app.ui[`practica-${OFICIO}`] === true;
  const mesa = app.ui.alqMesa ?? 'extraer';
  const est = estadoDe(character);
  const alquilada = est.alquilado === ctx.dia;

  setHtml(el, html`
    <div class="min-layout">
      <div class="min-main">
        <div class="min-nav">
          <button type="button" class="btn btn--ghost btn--sm" data-f="volver-lobby">← Todos los oficios</button>
          <h2 class="min-title">${meta.icono} ${meta.nombre}</h2>
          <button type="button" class="btn btn--ghost btn--sm" data-guia="${OFICIO}">📖 Guía</button>
          <button type="button" class="btn btn--ghost btn--sm" data-libro title="De dónde sale cada ingrediente">📖 Materiales</button>
          <button type="button" class="chip-toggle ${practica ? 'is-on' : ''}" data-f="practica" ${!ctx.puede ? 'disabled' : ''} title="La práctica no gasta ingredientes, frascos, horas ni dinero, y no da nada.">🎯 Práctica</button>
        </div>
        <section class="card alq-lab">
          ${pj.laboratorio ? html`<p>🏠 <b>Tu laboratorio</b> <small class="muted">· alambiques, hornillo y matraces en tu alojamiento.</small></p>`
            : alquilada ? html`<p>🏪 <b>Mesa del boticario alquilada</b> <small class="muted">· hasta que acabe el día ${ctx.dia}.</small></p>`
              : html`<p>🏪 <b>Sin laboratorio.</b> <small class="muted">${CFG.laboratorio.alquilado.texto}</small>
                <button type="button" class="btn btn--gold btn--sm" data-f="alquilar" ${practica || !ctx.puede ? 'disabled' : ''}>Alquilar hoy (${formatCp(alquilerCp())})</button>
                <small class="muted">o compra un «${CFG.laboratorio.propio.nombre}» ${dondeSuministros(ctx).torre ? 'en la tienda «Suministros de oficios» del mismo piso que los suministros' : 'en la Casa de los Oficios'}.</small></p>`}
          ${alambiquesHtml(app, pj)}
          ${pj.herramienta ? '' : html`<p class="ofi-warn">⚗️ Necesitas <b>suministros de alquimista</b> para extraer, preparar y experimentar. ${dondeSuministros(ctx).texto} Sin ellos puedes practicar, estudiar recetarios e inventar recetas. <button type="button" class="btn btn--ghost btn--sm" data-guia="${OFICIO}">📖 Más en la Guía</button></p>`}
        </section>
        <div class="ofi-seg alq-mesas" role="tablist" aria-label="Mesa">
          <button type="button" role="tab" data-mesa="extraer" aria-selected="${mesa === 'extraer'}">🧪 Extraer</button>
          <button type="button" role="tab" data-mesa="recetario" aria-selected="${mesa === 'recetario'}">📜 Recetario</button>
          <button type="button" role="tab" data-mesa="experimentar" aria-selected="${mesa === 'experimentar'}">🔬 Experimentar</button>
          <button type="button" role="tab" data-mesa="biomancia" aria-selected="${mesa === 'biomancia'}">🧬 Biomancia</button>
        </div>
        ${app.ui.alqUltimo ? ultimo(app.ui.alqUltimo) : ''}
        ${mesa === 'extraer' ? vistaExtraer(app, pj, practica) : mesa === 'recetario' ? vistaRecetario(app, pj, practica) : mesa === 'biomancia' ? vistaBiomancia(app, pj, practica) : vistaExperimentar(app, pj, practica)}
      </div>
      <aside class="min-side">${lateral(app, pj)}</aside>
    </div>`);
  aplicarColores(el);
  for (const f of el.querySelectorAll('.ofi-bar__fill[data-i]')) f.style.width = `${f.dataset.i}%`;
  conectar(el, app, meta, { pj, practica });
  // 2.25: buscador y filtro de ingredientes (sin repintar).
  filtrarIngredientes(el, app);
  const buscar = el.querySelector('[data-alq-buscar]');
  if (buscar) buscar.oninput = () => { app.ui.alqBuscar = buscar.value; filtrarIngredientes(el, app); };
  // Un resultado nuevo se trae a la vista (en el Recetario quedaba lejos).
  if (app.ui.alqVer) { app.ui.alqVer = false; requestAnimationFrame(() => el.querySelector('.faena-ultima')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })); }
}

// ── Extraer ────────────────────────────────────────────────────────────

function vistaExtraer(app, pj, practica) {
  const lista = ingredientesDe(app.state.character);
  const selK = app.ui.alqIng;
  const sel = lista.find((x) => `${x.oficio}:${x.recurso}|${x.calidad}` === selK) ?? null;
  const opciones = sel ? [...sel.esencias, ...(puedeVital(app, pj, sel) ? ['vital'] : [])] : [];
  const esencia = opciones.includes(app.ui.alqEsencia) ? app.ui.alqEsencia : opciones[0];
  const nombreEs = (e) => (e === 'vital' ? `${VITAL_CHIP} ${recursoVital(`vital-${sel.vital}`)?.nombre ?? 'Esencia vital'}` : `${ESENCIAS[e].icono} ${ESENCIAS[e].nombre}`);
  const bloqueo = bloqueoDe(app, pj, practica, CFG.extraer.horas);
  if (!lista.length) return html`<section class="card"><p>No tienes ingredientes con esencias en tus bolsas.</p><p class="muted"><small>Hierbas, hongos e insectos del Recolector; glándulas y aguijones de la Caza; hierbas de tu huerto; algunos peces, minerales y troncos especiales. El 📖 Libro de materiales te dice cuáles.</small></p></section>`;
  // 2.25: con muchos ingredientes, la acción va arriba (junto al último resultado) y la lista
  // se busca, se filtra por esencia y se agrupa por origen. El filtro no repinta (no pierde el foco).
  const presentes = [...new Set(lista.flatMap((x) => x.esencias))].filter((e) => ESENCIAS[e]).sort((a, b) => ESENCIAS[a].nombre.localeCompare(ESENCIAS[b].nombre, 'es'));
  const grupos = [...new Set(lista.map((x) => x.oficio))].map((o) => ({ o, items: lista.filter((x) => x.oficio === o) }));
  const accion = sel ? html`<div class="alq-accion">
      <p>Esencia a sacar de <b>${sel.nombre.toLowerCase()}</b> <small class="muted">(${CALIDAD_ING[sel.calidad] ?? sel.calidad} · te quedan ${sel.n})</small>:</p>
      <div class="alq-chips" role="radiogroup">${opciones.map((e) => html`<button type="button" role="radio" class="chip-btn ${e === esencia ? 'is-on' : ''}" aria-checked="${e === esencia}" data-esencia="${e}">${nombreEs(e)}</button>`)}</div>
      ${sel.vital && !opciones.includes('vital') ? html`<p class="muted"><small>🧬 De esta sangre también se saca su esencia vital para la Biomancia (desde ${RANGOS[BIO.rangoMinimo].nombre}, si el DM la activó).</small></p>` : ''}
      <p class="muted"><small>d20 ${signo(pj.B)} contra CD ${cdExtraer(sel.oficio, sel.recurso) + (esencia === 'vital' ? CFG.biomancia.cdVital : 0)}. Fallar por poco da un frasco Turbio; con éxito sale con la calidad del ingrediente (mejor si sacas 5 o más de sobra; Perfecta con un 20).</small></p>
      ${avisoOficio(app, bloqueo)}
      <div class="row"><button type="button" class="btn btn--gold" data-f="extraer" ${bloqueo ? 'disabled' : ''}>🧪 Extraer ${esencia === 'vital' ? 'esencia vital' : ESENCIAS[esencia].nombre.toLowerCase()}</button>
        <button type="button" class="btn btn--ghost btn--sm" data-ing="">Elegir otro</button></div>
    </div>` : html`<p class="muted">Elige un ingrediente de la lista.</p>`;
  return html`<section class="card alq-panel">
    <h3>🧪 Extraer una esencia <small class="muted">· ${horasTxt(CFG.extraer.horas)} · gasta 1 unidad del ingrediente</small></h3>
    ${accion}
    <div class="alq-filtros">
      <input type="search" class="input input--sm" data-alq-buscar placeholder="🔎 Buscar ingrediente…" aria-label="Buscar ingrediente" value="${app.ui.alqBuscar ?? ''}">
      <div class="alq-chips" role="group" aria-label="Filtrar por esencia">${presentes.map((e) => html`<button type="button" class="chip-btn ${app.ui.alqFiltro === e ? 'is-on' : ''}" aria-pressed="${app.ui.alqFiltro === e}" data-alq-filtro="${e}">${ESENCIAS[e].icono} ${ESENCIAS[e].nombre}</button>`)}</div>
      <small class="muted" data-alq-cuenta></small>
    </div>
    ${grupos.map((g) => html`<details class="alq-grupo" open data-alq-grupo>
      <summary>${ORIGEN[g.o] ?? g.o} <small class="muted">(${g.items.length})</small></summary>
      <ul class="alq-ings alq-ings--compacta">${g.items.map((x) => {
        const k = `${x.oficio}:${x.recurso}|${x.calidad}`;
        return html`<li data-alq-item data-nombre="${sinTildes(x.nombre)}" data-es="${x.esencias.join(' ')}"><button type="button" class="alq-ing ${k === selK ? 'is-sel' : ''}" data-ing="${k}" aria-pressed="${k === selK}">
          <span><b>${x.nombre}</b> <small class="muted">${CALIDAD_ING[x.calidad] ?? x.calidad} · ×${x.n}</small></span>
          <span class="alq-ing__es">${x.esencias.map((e) => chip(e))}</span></button></li>`;
      })}</ul>
    </details>`)}
  </section>`;
}

const ORIGEN = { recolector: '🌿 Recolector', caza: '🏹 Caza', agricultura: '🌾 Huerto', pesca: '🎣 Pesca', mineria: '⛏️ Minería', lenador: '🪓 Leñador', cantera: '🪨 Cantera', investigador: '🔎 Investigador', ganadero: '🐄 Ganadero' };
const sinTildes = (t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Aplica la búsqueda y el filtro de esencia a la lista de ingredientes (sin repintar). */
function filtrarIngredientes(el, app) {
  const q = sinTildes(app.ui.alqBuscar ?? '').trim();
  const f = app.ui.alqFiltro ?? '';
  let n = 0;
  let total = 0;
  for (const li of el.querySelectorAll('[data-alq-item]')) {
    total += 1;
    const ok = (!q || li.dataset.nombre.includes(q)) && (!f || li.dataset.es.split(' ').includes(f));
    li.hidden = !ok;
    if (ok) n += 1;
  }
  for (const g of el.querySelectorAll('[data-alq-grupo]')) g.hidden = ![...g.querySelectorAll('[data-alq-item]')].some((li) => !li.hidden);
  const cuenta = el.querySelector('[data-alq-cuenta]');
  if (cuenta) cuenta.textContent = q || f ? `${n} de ${total}` : `${total} ingredientes`;
}

// ── Recetario ──────────────────────────────────────────────────────────

function vistaRecetario(app, pj, practica) {
  const contenido = app.state.character.oficios?.bolsas?.alquimia?.contenido ?? {};
  const sel = pj.recetas.find((r) => r.id === app.ui.alqReceta) ?? null;
  const tanda = Math.max(1, Math.min(pj.tandaMax, Number(app.ui.alqTanda) || 1));
  const porFamilia = Object.entries(CFG.familias).map(([id, f]) => ({ id, f, rs: pj.recetas.filter((r) => r.familia === id) })).filter((x) => x.rs.length);
  const sabidas = new Set(pj.recetas.map((r) => r.id));
  const ocultas = RECETAS.filter((r) => !sabidas.has(r.id)).length;
  let detalle = '';
  if (sel) {
    const plan = elegirFrascos(contenido, sel, tanda);
    const horas = horasTanda(sel, tanda);
    const rangoOk = puedePreparar(pj, sel);
    const reactivos = reactivosCp(sel, tanda, catalogo);
    const reposo = diasReposo(sel, tanda, pj.rango.indice, catalogo);
    const libres = pj.alambiques - alambiquesDe(app.state.character).length;
    const bloqueo = !rangoOk ? `Necesitas el rango ${RANGOS[sel.rango].nombre}.`
      : plan.faltan.length ? `Te faltan frascos: ${plan.faltan.map((e) => (e === 'vital' ? 'una esencia vital (de la sangre de una presa)' : ESENCIAS[e].nombre.toLowerCase())).join(', ')}.`
        : !practica && libres <= 0 ? `Tus alambiques están ocupados (${pj.alambiques}). Embotella lo que esté listo o espera.`
          : !practica && coinsInCp(app.state.character.equipment.coins) < reactivos ? `Los reactivos cuestan ${formatCp(reactivos)} y no te alcanza.`
            : bloqueoDe(app, pj, practica, horas);
    detalle = html`<div class="alq-accion">
      <h4>${sel.nombre}</h4>
      <p>${efectoDe(sel, 1, pj)} <small class="muted">(Común)</small></p>
      <p class="muted"><small>CD ${sel.cd} · ${horasTxt(horas)} en la mesa · ${sel.esencias.map((e) => ESENCIAS[e].nombre).join(' + ')}${sel.vital ? ' + 1 esencia vital' : ''} por dosis.</small></p>
      <p><small>🧂 Reactivos: <b>${formatCp(reactivos)}</b> · ⏳ Reposa <b>${reposo} día${reposo === 1 ? '' : 's'}</b> en el alambique antes de embotellar.</small></p>
      <label class="field"><span class="field__label">Tanda (dosis): <b>${tanda}</b> <small class="muted">máx. ${pj.tandaMax} por tu rango</small></span>
        <input type="range" min="1" max="${pj.tandaMax}" value="${tanda}" data-tanda class="min-range" ${pj.tandaMax < 2 ? 'disabled' : ''}></label>
      ${plan.usos.length ? html`<p><small>Frascos: ${plan.usos.map((u) => html`${chip(u.recurso.replace('frasco-', ''), ` ×${u.n} ${PUREZAS[u.calidad].nombre}`)} `)}</small></p>` : ''}
      ${avisoOficio(app, bloqueo)}
      <button type="button" class="btn btn--gold" data-f="preparar" ${bloqueo ? 'disabled' : ''}>⚗️ Preparar ${tanda} dosis (${horasTxt(horas)} + ${reposo} d)</button>
    </div>`;
  }
  return html`<section class="card alq-panel">
    <h3>📜 Recetario <small class="muted">· ${pj.recetas.length} conocidas${ocultas ? ` · ${ocultas} por descubrir experimentando` : ''}</small></h3>
    ${porFamilia.map(({ f, rs }) => html`<h4 class="alq-fam">${f.icono} ${f.nombre}</h4>
      <ul class="alq-recetas">${rs.map((r) => {
        const ok = puedePreparar(pj, r);
        return html`<li><button type="button" class="alq-receta ${r.id === sel?.id ? 'is-sel' : ''} ${ok ? '' : 'is-lock'}" data-receta="${r.id}" aria-pressed="${r.id === sel?.id}">
          <b>${r.nombre}</b>${r.inventada ? html` <span class="badge" title="Receta inventada${r.autorNombre ? ` por ${r.autorNombre}` : ''}">✍️</span>` : ''} <small class="muted">CD ${r.cd} · ${horasTxt(r.horas)}${ok ? '' : ` · 🔒 ${RANGOS[r.rango].nombre}`}</small>
          <span class="alq-ing__es">${r.esencias.map((e) => chip(e))}${r.vital ? chip('vital') : ''}</span></button></li>`;
      })}</ul>`)}
    ${detalle}
  </section>
  ${seccionLibros(app, pj, practica)}
  ${seccionInventar(app, pj)}`;
}

// ── Alambiques (1.94) ──────────────────────────────────────────────────

const alambiquesDe = (character) => character?.oficios?.estado?.alquimia?.alambiques ?? [];

function alambiquesHtml(app, pj) {
  const { character, ctx } = app.state;
  const lista = alambiquesDe(character);
  return html`<div class="alq-alambiques">
    <p><small>⚗️ <b>Alambiques:</b> ${lista.length}/${pj.alambiques} en uso${pj.laboratorio ? '' : html` <span class="muted">(con laboratorio propio, ${CFG.preparar.alambiques.propio})</span>`}</small></p>
    ${lista.length ? html`<ul class="alq-inventadas">${lista.map((a) => html`<li>
      <p><b>${a.n}× ${a.nombre}</b> <small class="muted">· ${CFG.calidades[a.calidad]?.nombre}</small></p>
      ${ctx.dia >= a.listo ? html`<button type="button" class="btn btn--gold btn--sm" data-embotellar="${a.id}">🍶 Embotellar</button>` : html`<p><small>⏳ Listo el día <b>${a.listo}</b> (hoy es ${ctx.dia}).</small></p>`}
    </li>`)}</ul>` : ''}
  </div>`;
}

// ── Aprender recetas (E2) ──────────────────────────────────────────────

function seccionLibros(app, pj, practica) {
  const libros = librosDe(app.state.character, mundoDe(app));
  const sabe = new Set(pj.recetas.map((r) => r.id));
  const h = CFG.ensenanza.estudiar.horas;
  const bloqueo = practica ? 'En práctica no se aprende nada.' : bloqueoEstudio(app, pj, h);
  return html`<section class="card alq-panel">
    <h3>📚 Recetarios <small class="muted">· estudiar: ${horasTxt(h)}, el libro no se gasta</small></h3>
    ${libros.length ? html`<ul class="alq-libros">${libros.map((l) => {
      const nuevas = l.recetas.filter((r) => !sabe.has(r.id));
      return html`<li>
        <p><b>${l.icono} ${l.nombre}</b>${l.falta ? html` <small class="ofi-warn">esa receta no existe en esta campaña</small>` : ''}</p>
        <p><small>${l.recetas.map((r) => html`<span class="alq-libro-receta ${sabe.has(r.id) ? 'is-ok' : alcanzaReceta(pj, r) ? '' : 'is-lock'}">${sabe.has(r.id) ? '✅' : alcanzaReceta(pj, r) ? '📜' : '🔒'} ${r.nombre}</span> `)}</small></p>
        <button type="button" class="btn btn--sm" data-estudiar="${l.index}" ${bloqueo || !nuevas.length ? 'disabled' : ''}>${nuevas.length ? `Estudiar (${horasTxt(h)})` : 'Ya lo sabes todo'}</button>
      </li>`;
    })}</ul>${bloqueo ? avisoOficio(app, bloqueo) : ''}`
      : html`<p class="muted"><small>No tienes recetarios. Se compran en la Casa de los Oficios (grupo ⚗️ Alquimista). En la Torre, el <b>Maestro alquimista</b> del Gremio de cada piso enseña recetas. Las recetas que inventa otro alquimista se aprenden con la copia que te dé.</small></p>`}
    <p class="muted"><small>Aprendes las recetas de hasta un rango por encima del tuyo; prepararlas pide su rango.</small></p>
  </section>`;
}

/** Estudiar o copiar: sin otra actividad, con PG y con horas (no hace falta laboratorio). */
function bloqueoEstudio(app, pj, horas) {
  if (pj.hp.actual <= 0) return 'Sin puntos de golpe no puedes trabajar: descansa primero.';
  if (app.actividadEnCurso()) return textoBloqueo(app);
  if (app.horasHoy().horas + horas > HORAS_MAX) return 'Hoy ya no te quedan horas: pasa el día (🌙 arriba) o vuelve mañana.';
  return '';
}

function seccionInventar(app, pj) {
  const { ctx, pjId } = app.state;
  const I = CFG.inventadas;
  const mias = (mundoDe(app)?.inventadas ?? []).filter((x) => x.charId === pjId).slice().reverse();
  const f = app.ui.alqInv ?? {};
  const es = (f.esencias ?? []).slice(0, I.esencias[1]);
  const conHoja = hojaDe(app.state.character) >= 0;
  const hc = CFG.ensenanza.copiar.horas;
  const bloqueoCopia = bloqueoEstudio(app, pj, hc);
  return html`<section class="card alq-panel">
    <h3>✍️ Inventar una receta</h3>
    <p class="muted"><small>Propón una mezcla de ${I.esencias[0]} a ${I.esencias[1]} esencias y qué hace. El DM decide si existe y fija su rango, CD, tiempo y valor. Sólo la sabes tú: otros alquimistas pueden descubrirla experimentando o estudiando una copia que les des.</small></p>
    ${ctx.puede ? html`<div class="alq-inventar">
      <label class="field"><span class="field__label">Nombre</span><input class="input" data-inv="nombre" maxlength="${I.nombreMax}" value="${f.nombre ?? ''}" placeholder="Tónico de la niebla"></label>
      <label class="field"><span class="field__label">Familia</span><select class="select" data-inv="familia">${Object.entries(CFG.familias).map(([id, x]) => html`<option value="${id}" ${(f.familia ?? 'utilidad') === id ? 'selected' : ''}>${x.icono} ${x.nombre}</option>`)}</select></label>
      <div class="field"><span class="field__label">Esencias (${es.length}/${I.esencias[1]})</span>
        <div class="alq-chips">${Object.entries(ESENCIAS).map(([id, e]) => html`<button type="button" class="chip-btn" data-inv-es="${id}" ${es.length >= I.esencias[1] ? 'disabled' : ''} title="Añadir">${e.icono} ${e.nombre}</button>`)}</div>
        <div class="alq-mesa">${es.length ? es.map((e, i) => html`<button type="button" class="alq-esencia alq-esencia--btn" data-c="${ESENCIAS[e].color}" data-inv-quitar="${i}" title="Quitar">${ESENCIAS[e].icono} ${ESENCIAS[e].nombre} ✕</button>`) : html`<span class="muted">Elige las esencias.</span>`}</div></div>
      <label class="field"><span class="field__label">Efecto</span><textarea class="textarea" rows="3" data-inv="efecto" maxlength="${I.efectoMax}" placeholder="Al beberla, durante 1 hora…">${f.efecto ?? ''}</textarea></label>
      <label class="field"><span class="field__label">Nota para el DM <small class="muted">(opcional)</small></span><input class="input" data-inv="nota" maxlength="300" value="${f.nota ?? ''}" placeholder="De dónde sale la idea, qué ingrediente la inspira…"></label>
      <button type="button" class="btn btn--primary btn--sm" data-f="proponer">📮 Enviar al DM</button>
    </div>` : html`<p class="muted"><small>${ctx.razon || 'Ahora no puedes proponer recetas.'}</small></p>`}
    ${mias.length ? html`<h4>Tus recetas inventadas</h4><ul class="alq-inventadas">${mias.map((x) => html`<li>
      <p><b>${x.nombre}</b> <small class="muted">· ${x.esencias.map((e) => ESENCIAS[e]?.nombre ?? e).join(' + ')} · día ${x.dia}</small> <span class="badge">${ESTADOS_RECETA[x.estado]?.icono} ${ESTADOS_RECETA[x.estado]?.nombre}</span></p>
      ${x.estado === 'aprobada' ? html`<p><small>${RANGOS[x.rango]?.nombre} · CD ${x.cd} · ${horasTxt(x.horas)} · ${formatCp(x.valorCp)} la dosis. ${x.efecto}</small></p>` : html`<p><small class="muted">${x.efecto}</small></p>`}
      ${x.respuesta ? html`<p><small>🎲 DM: «${x.respuesta}»</small></p>` : ''}
      ${x.estado === 'aprobada' ? html`<button type="button" class="btn btn--ghost btn--sm" data-copiar="${x.id}" ${!conHoja || bloqueoCopia || !ctx.puede ? 'disabled' : ''} title="${conHoja ? 'Escribe la receta en una hoja para dársela a otro PJ' : 'Necesitas una hoja de papel o un pergamino'}">✍️ Copiar en una hoja (${horasTxt(hc)})</button>` : ''}
    </li>`)}</ul>${!conHoja && mias.some((x) => x.estado === 'aprobada') ? html`<p class="muted"><small>Para copiar una receta necesitas una hoja de papel o un pergamino (Tienda).</small></p>` : ''}` : ''}
  </section>`;
}

// ── Experimentar ───────────────────────────────────────────────────────

function vistaExperimentar(app, pj, practica) {
  const frascos = frascosDe(app.state.character);
  const mesa = (app.ui.alqMezcla ?? []).slice(0, pj.frascosExperimento);
  const total = {};
  for (const f of frascos) total[f.esencia] = (total[f.esencia] ?? 0) + f.n;
  const usados = {};
  for (const e of mesa) usados[e] = (usados[e] ?? 0) + 1;
  const est = estadoDe(app.state.character);
  const probada = mesa.length >= 2 && est.probadas.includes(claveMezcla(mesa));
  const conocida = mesa.length >= 2 && pj.recetas.some((r) => claveMezcla(r.esencias) === claveMezcla(mesa));
  const bloqueo = mesa.length < 2 ? 'Pon al menos 2 frascos en la mesa.' : bloqueoDe(app, pj, practica, CFG.experimentar.horas);
  return html`<section class="card alq-panel">
    <h3>🔬 Experimentar <small class="muted">· ${horasTxt(CFG.experimentar.horas)} · CD ${CFG.experimentar.cd} · hasta ${pj.frascosExperimento} frascos</small></h3>
    <p class="muted"><small>Mezcla frascos sin receta. Si la mezcla es una receta que no conoces y aciertas, la aprendes (y te sale una dosis). Si no es nada, se pierden los frascos… y con mala suerte, algo estalla.</small></p>
    ${Object.keys(total).length ? html`<div class="alq-chips">${Object.entries(total).map(([e, n]) => html`<button type="button" class="chip-btn" data-poner="${e}" ${(usados[e] ?? 0) >= n || mesa.length >= pj.frascosExperimento ? 'disabled' : ''} title="Poner en la mesa">${ESENCIAS[e].icono} ${ESENCIAS[e].nombre} <small>×${n - (usados[e] ?? 0)}</small></button>`)}</div>`
      : html`<p>No tienes frascos: extrae esencias primero.</p>`}
    <div class="alq-mesa" aria-label="Mesa de mezclas">
      ${mesa.length ? mesa.map((e, i) => html`<button type="button" class="alq-esencia alq-esencia--btn" data-c="${ESENCIAS[e].color}" data-quitar="${i}" title="Quitar">${ESENCIAS[e].icono} ${ESENCIAS[e].nombre} ✕</button>`) : html`<span class="muted">La mesa está vacía.</span>`}
    </div>
    ${conocida ? html`<p class="muted"><small>📜 Esa mezcla ya la conoces: prepárala desde el Recetario.</small></p>` : probada ? html`<p class="muted"><small>🧪 Ya probaste esta mezcla y no salió nada.</small></p>` : ''}
    ${avisoOficio(app, mesa.length < 2 ? '' : bloqueo)}
    <button type="button" class="btn btn--gold" data-f="experimentar" ${bloqueo || conocida ? 'disabled' : ''}>🔬 Mezclar</button>
  </section>`;
}

// ── Biomancia (E3) ─────────────────────────────────────────────────────

/** Bloque de una criatura (para ver lo que nació). */
function bloqueHtml(b) {
  const A = ['FUE', 'DES', 'CON', 'INT', 'SAB', 'CAR'];
  return html`<div class="alq-bloque">
    <p><b>${b.nombre}</b> <small class="muted">· ${b.tam} · VD ${b.vd}</small></p>
    <p><small>CA ${b.ca} · ${b.pg} PG · ${b.vel}${b.sentidos ? ` · ${b.sentidos}` : ''}</small></p>
    <p class="alq-car">${Object.values(b.abilities).map((v, i) => html`<span><small>${A[i]}</small> <b>${v}</b></span>`)}</p>
    ${b.rasgos.length ? html`<ul class="alq-bloque__lista">${b.rasgos.map((x) => html`<li><b>${x.n}.</b> ${x.t}</li>`)}</ul>` : ''}
    ${b.acciones.length ? html`<p><small><b>Acciones</b></small></p><ul class="alq-bloque__lista">${b.acciones.map((x) => html`<li><b>${x.n}.</b> ${x.t}</li>`)}</ul>` : ''}
  </div>`;
}

function vistaBiomancia(app, pj, practica) {
  const { ctx, pjId, character } = app.state;
  const B = mundoDe(app)?.biomancia ?? { activa: false, proyectos: [] };
  const mios = B.proyectos.filter((p) => p.charId === pjId).slice().reverse();
  if (!B.activa && !mios.length) {
    return html`<section class="card alq-panel"><h3>🧬 Biomancia</h3>
      <p>Crear vida con <b>esencias vitales</b> (de la sangre de las presas) y un <b>cuerpo</b> armado con partes de criaturas.</p>
      <p class="ofi-warn">Está desactivada en esta campaña. El DM la activa en Tienda → 🌍 Mundo → ⚗️ Alquimia.</p>
      <p class="muted"><small>Mientras tanto, la Caza ya te da la sangre y una parte de cada presa que abates. Se abre en ${RANGOS[BIO.rangoMinimo].nombre}.</small></p></section>`;
  }
  const lista = html`${mios.length ? html`<section class="card alq-panel"><h3>Tus proyectos</h3><ul class="alq-inventadas">${mios.map((p) => proyectoHtml(app, pj, p, practica))}</ul></section>` : ''}`;
  if (!B.activa) return html`<section class="card alq-panel"><h3>🧬 Biomancia</h3><p class="ofi-warn">El DM desactivó la Biomancia: no puedes empezar proyectos nuevos.</p></section>${lista}`;
  if (pj.rango.indice < BIO.rangoMinimo) return html`<section class="card alq-panel"><h3>🧬 Biomancia</h3><p>🔒 Se abre en <b>${RANGOS[BIO.rangoMinimo].nombre}</b> (eres ${pj.rango.nombre}).</p><p class="muted"><small>Ve juntando sangre y partes de presas (Caza): sacarás sus esencias vitales cuando llegues.</small></p></section>${lista}`;

  const f = app.ui.bio ?? {};
  const partes = partesDe(character);
  const vitales = vitalesDe(character);
  const elegidas = f.partes ?? {};
  const vs = (f.vitales ?? []).filter((p) => vitales.some((v) => v.presa === p));
  const maxV = Math.max(1, BIO.vitalesMax[pj.rango.indice] ?? 1);
  const d = disenar({ partes: elegidas, vitales: vs }, pj.rango.indice);
  const opciones = (h) => [...new Map(partes.filter((x) => x.hueco === h).map((x) => [x.presa, x])).values()];
  return html`<section class="card alq-panel">
    <h3>🧬 Crear vida <small class="muted">· proyecto con el DM</small></h3>
    <p class="muted"><small>1) Arma el cuerpo con partes de tu bolsa de Caza y elige hasta ${maxV} esencia${maxV === 1 ? '' : 's'} vital${maxV === 1 ? '' : 'es'}. 2) Envíalo al DM. 3) Cuando lo apruebe, empiézalo (${horasTxt(BIO.horas)}, gasta las piezas) y espera la gestación. 4) Al nacer, el DM la revisa y se vuelve tu vínculo… o una abominación.</small></p>
    <label class="field"><span class="field__label">Nombre</span><input class="input" data-bio="nombre" maxlength="60" value="${f.nombre ?? ''}" placeholder="Quimera del pantano"></label>
    <div class="alq-huecos">${HUECO_IDS.map((h) => html`<label class="field"><span class="field__label">${HUECOS[h].nombre}${HUECOS[h].obligatorio ? '' : html` <small class="muted">(opcional)</small>`}</span>
      <select class="select" data-bio-hueco="${h}"><option value="">${opciones(h).length ? '— Ninguna —' : '— No tienes —'}</option>${opciones(h).map((x) => html`<option value="${x.presa}" ${elegidas[h] === x.presa ? 'selected' : ''}>${x.nombre} (×${partes.filter((y) => y.recurso === x.recurso).reduce((t, y) => t + y.n, 0)})</option>`)}</select></label>`)}</div>
    <div class="field"><span class="field__label">Esencias vitales (${vs.length}/${maxV})</span>
      ${vitales.length ? html`<div class="alq-chips">${[...new Map(vitales.map((v) => [v.presa, v])).values()].map((v) => html`<button type="button" class="chip-btn ${vs.includes(v.presa) ? 'is-on' : ''}" aria-pressed="${vs.includes(v.presa)}" data-bio-vital="${v.presa}">${VITAL_CHIP} ${v.nombre}</button>`)}</div>`
        : html`<p class="muted"><small>No tienes esencias vitales: extrae la de una sangre de presa en 🧪 Extraer.</small></p>`}</div>
    ${d.torso ? html`<div class="alq-accion">
      <p><b>Así saldría</b> <small class="muted">(las características varían ±2 al nacer)</small></p>
      <p><small>${d.tamNombre} · CA ~${d.ca} · ~${d.pg} PG · ${d.vel} · VD ${d.vd}${d.sobreTope ? html` <span class="ofi-warn">(tu tope es VD ${d.vdTope}: tirarás con desventaja)</span>` : ''}</small></p>
      <p class="alq-car">${d.base.map((v, i) => html`<span><small>${['FUE', 'DES', 'CON', 'INT', 'SAB', 'CAR'][i]}</small> <b>${v}</b></span>`)}</p>
      ${d.rasgos.length ? html`<p><small><b>Del cuerpo:</b> ${d.rasgos.map((x) => x.t).join(' · ')}</small></p>` : ''}
      ${d.repertorio.length ? html`<p><small><b>Habilidades posibles</b> (salen de 1 a 5 según la tirada): ${d.repertorio.map((x) => x.n).join(', ')}.</small></p>` : ''}
      <p><small>Inestabilidad ${d.inestabilidad} · <b>CD ${d.cd}</b> · gestación ${d.gestacion} día${d.gestacion === 1 ? '' : 's'}.</small></p>
    </div>` : ''}
    ${d.errores.length ? html`<p class="muted"><small>${d.errores.join(' ')}</small></p>` : ''}
    <button type="button" class="btn btn--primary btn--sm" data-f="bio-proponer" ${d.errores.length || practica || !ctx.puede ? 'disabled' : ''}>📮 Enviar el proyecto al DM</button>
  </section>${lista}${vistaInjertos(app, pj, practica)}`;
}

// ── Injertos (E4) ──────────────────────────────────────────────────────

function vistaInjertos(app, pj, practica) {
  const { ctx, pjId, character } = app.state;
  const mios = (mundoDe(app)?.injertos ?? []).filter((x) => x.charId === pjId).slice().reverse();
  const lista = mios.length ? html`<h4>Tus injertos</h4><ul class="alq-inventadas">${mios.map((x) => injertoHtml(app, pj, x, practica))}</ul>` : '';
  if (pj.rango.indice < MOD.rangoMinimo) {
    return html`<section class="card alq-panel"><h3>🩹 Injertos permanentes</h3><p>🔒 Se abren en <b>${RANGOS[MOD.rangoMinimo].nombre}</b>. Mientras tanto, los <b>mutágenos</b> del Recetario dan mutaciones temporales.</p>${lista}</section>`;
  }
  const f = app.ui.inj ?? {};
  const inj = injertoDe(f.injerto) ?? null;
  const partes = inj ? [...new Map(partesDe(character).filter((x) => x.hueco === inj.hueco).map((x) => [x.presa, x])).values()] : [];
  const vitales = [...new Map(vitalesDe(character).map((v) => [v.presa, v])).values()];
  const d = inj ? disenarInjerto({ injerto: inj.id, parte: f.parte, vital: f.vital }, pj.rango.indice) : null;
  const tipo = f.tipo ?? 'yo';
  const vinculos = character.companions ?? [];
  const errObjetivo = tipo === 'vinculo' && !vinculos.some((v) => v.id === f.vinculoId) ? 'Elige el vínculo.' : '';
  return html`<section class="card alq-panel">
    <h3>🩹 Injertos permanentes <small class="muted">· con el DM</small></h3>
    <p class="muted"><small>Gastan una parte de presa del hueco que piden y una esencia vital. Siempre traen un efecto secundario (sale al azar; el DM puede cambiarlo). Se pueden hacer a ti, a uno de tus vínculos o a otro PJ que acepte la oferta en su pantalla de Oficios.</small></p>
    <label class="field"><span class="field__label">Injerto</span><select class="select" data-inj="injerto"><option value="">— Elige —</option>${INJERTOS.map((x) => html`<option value="${x.id}" ${f.injerto === x.id ? 'selected' : ''}>${x.nombre} (${CFG.biomancia.huecos[x.hueco].nombre.toLowerCase()})${pj.rango.indice < x.rango ? ` · 🔒 ${RANGOS[x.rango].nombre}` : ''}</option>`)}</select></label>
    ${inj ? html`<p><small>${inj.texto}</small></p>
      <div class="alq-huecos">
        <label class="field"><span class="field__label">${CFG.biomancia.huecos[inj.hueco].nombre} de…</span><select class="select" data-inj="parte"><option value="">${partes.length ? '— Elige —' : '— No tienes —'}</option>${partes.map((x) => html`<option value="${x.presa}" ${f.parte === x.presa ? 'selected' : ''}>${x.nombre}</option>`)}</select></label>
        <label class="field"><span class="field__label">Esencia vital</span><select class="select" data-inj="vital"><option value="">${vitales.length ? '— Elige —' : '— No tienes —'}</option>${vitales.map((x) => html`<option value="${x.presa}" ${f.vital === x.presa ? 'selected' : ''}>${x.nombre}</option>`)}</select></label>
      </div>
      <fieldset class="field"><legend class="field__label">¿A quién?</legend><div class="alq-chips">
        ${[['yo', 'A mí'], ['vinculo', 'A un vínculo'], ['otro', 'A otro PJ']].map(([k, l]) => html`<button type="button" class="chip-btn ${tipo === k ? 'is-on' : ''}" aria-pressed="${tipo === k}" data-inj-tipo="${k}">${l}</button>`)}</div></fieldset>
      ${tipo === 'vinculo' ? html`<label class="field"><span class="field__label">Vínculo</span><select class="select" data-inj="vinculoId"><option value="">${vinculos.length ? '— Elige —' : '— No tienes vínculos —'}</option>${vinculos.map((v) => html`<option value="${v.id}" ${f.vinculoId === v.id ? 'selected' : ''}>${v.name || 'Sin nombre'}</option>`)}</select></label>` : ''}
      ${tipo === 'otro' ? html`<label class="field"><span class="field__label">Para quién <small class="muted">(lo ve en la oferta)</small></span><input class="input" data-inj="para" maxlength="80" value="${f.para ?? ''}" placeholder="Nombre del PJ"></label>` : ''}
      ${d && !d.errores.length ? html`<p><small>CD ${d.cd} · ${horasTxt(d.horas)} cuando el DM lo apruebe.</small></p>` : ''}
      ${d?.errores.length ? html`<p class="muted"><small>${d.errores.join(' ')}</small></p>` : ''}
      ${errObjetivo ? html`<p class="muted"><small>${errObjetivo}</small></p>` : ''}
      <button type="button" class="btn btn--primary btn--sm" data-f="inj-proponer" ${!d || d.errores.length || errObjetivo || practica || !ctx.puede ? 'disabled' : ''}>📮 ${tipo === 'otro' ? 'Publicar la oferta' : 'Enviar al DM'}</button>` : ''}
    ${lista}
  </section>`;
}

function injertoHtml(app, pj, x, practica) {
  const e = ESTADOS_INJERTO[x.estado] ?? { icono: '', nombre: x.estado };
  const quien = x.objetivo?.tipo === 'yo' ? 'a ti' : x.objetivo?.tipo === 'vinculo' ? `a ${x.objetivo.nombre || 'tu vínculo'}` : x.targetName ? `a ${x.targetName}` : `oferta${x.objetivo?.nombre ? ` para ${x.objetivo.nombre}` : ''}`;
  const bloqueo = x.estado === 'aprobada' ? (practica ? 'En práctica no se hace nada.' : bloqueoDe(app, pj, false, MOD.horas)) : '';
  return html`<li>
    <p><b>${x.nombre}</b> <span class="badge">${e.icono} ${e.nombre}</span> <small class="muted">· ${quien}</small></p>
    <p><small>${x.texto}${x.secundario ? html` <span class="muted">Secundario: ${x.secundario.n}.</span>` : ''}</small></p>
    ${x.nota ? html`<p><small>🎲 DM: «${x.nota}»</small></p>` : ''}
    ${x.estado === 'aprobada' ? html`${avisoOficio(app, bloqueo)}<button type="button" class="btn btn--gold btn--sm" data-inj-hacer="${x.id}" ${bloqueo ? 'disabled' : ''}>🩹 Hacer el injerto (${horasTxt(MOD.horas)})</button>` : ''}
    ${['oferta', 'propuesta', 'aprobada'].includes(x.estado) ? html`<button type="button" class="btn btn--ghost btn--sm" data-inj-retirar="${x.id}">Retirar</button>` : ''}
  </li>`;
}


function proyectoHtml(app, pj, p, practica) {
  const { ctx } = app.state;
  const e = ESTADOS_PROYECTO[p.estado] ?? { icono: '', nombre: p.estado };
  const partesTxt = HUECO_IDS.filter((h) => p.partes?.[h]).map((h) => `${HUECOS[h].nombre}: ${especieBio(p.partes[h])?.nombre ?? p.partes[h]}`).join(' · ');
  const horas = BIO.horas;
  const bloqueo = p.estado === 'aprobada' ? (practica ? 'En práctica no se empieza nada.' : bloqueoDe(app, pj, false, horas)) : '';
  const b = p.resultado?.bloque;
  return html`<li>
    <p><b>${p.nombre}</b> <span class="badge">${e.icono} ${e.nombre}</span> <small class="muted">· día ${p.dia}</small></p>
    <p><small class="muted">${partesTxt}${p.vitales?.length ? ` · ${VITAL_CHIP} ${p.vitales.map((v) => especieBio(v)?.nombre ?? v).join(' + ')}` : ''}</small></p>
    ${p.nota ? html`<p><small>🎲 DM: «${p.nota}»</small></p>` : ''}
    ${p.estado === 'aprobada' ? html`${avisoOficio(app, bloqueo)}<button type="button" class="btn btn--gold btn--sm" data-bio-comenzar="${p.id}" ${bloqueo ? 'disabled' : ''}>🧬 Empezar (${horasTxt(horas)})</button>` : ''}
    ${p.estado === 'gestando' ? (ctx.dia >= p.listo ? html`<button type="button" class="btn btn--gold btn--sm" data-bio-nacer="${p.id}">🐣 Ver el nacimiento</button>` : html`<p><small>Nace el día <b>${p.listo}</b> (hoy es ${ctx.dia}).</small></p>`) : ''}
    ${['revision', 'lista', 'vinculada', 'abominacion', 'enemigo'].includes(p.estado) && b ? html`<details ${p.estado === 'lista' ? 'open' : ''}><summary>${p.estado === 'abominacion' || p.estado === 'enemigo' ? '💀 Lo que nació' : '🐣 La criatura'}</summary>${bloqueHtml(b)}</details>` : ''}
    ${p.estado === 'lista' ? html`<button type="button" class="btn btn--gold btn--sm" data-bio-recibir="${p.id}">🤝 Recibir a ${b?.nombre ?? p.nombre}</button>` : ''}
  </li>`;
}

function ultimo(u) {
  return html`<section class="card faena-ultima"><h4>Último resultado · ${u.titulo}</h4>
    ${tiradaHtml(u.tirada, { titulo: u.titulo })}
    ${u.lineas.map((l) => html`<p class="${l.malo ? 'ofi-warn' : ''}"><small>${l.texto}</small></p>`)}</section>`;
}

function lateral(app, pj) {
  const frascos = frascosDe(app.state.character);
  const d = pj.desglose;
  return html`
    <section class="card min-miner-card">
      <h3>⚗️ ${pj.nombre}</h3>
      <div class="min-bonus"><b>${signo(pj.B)}</b><span>Bonificador de alquimia<small>INT ${signo(d.inteligencia)}${d.competencia ? ` · competencia ${signo(d.competencia)}` : ' · sin competencia'}${d.maestria ? ` · maestría ${signo(d.maestria)}` : ''}${d.herramienta ? ` · herramienta ${signo(d.herramienta)}` : ''}${d.afinidad ? ` · raza ${signo(d.afinidad)}` : ''}</small></span></div>
      <dl class="ofi-dl">
        <dt>Herramienta</dt><dd>${pj.herramienta?.nombre ?? '—'}</dd>
        <dt>Tanda máxima</dt><dd>${pj.tandaMax} dosis</dd>
        <dt>Experimentos</dt><dd>hasta ${pj.frascosExperimento} frascos</dd>
      </dl>
      ${pj.afinidades.map((a) => html`<p><span class="badge badge--accent">${a.nombre}</span> <small class="muted">${a.texto}</small></p>`)}
    </section>
    <section class="card alq-estanteria"><h3>🧪 Estantería</h3>
      ${frascos.length ? html`<ul>${frascos.map((f) => html`<li>${chip(f.esencia)} <small>${PUREZAS[f.calidad].nombre} ×${f.n}</small></li>`)}</ul>` : vitalesDe(app.state.character).length ? '' : html`<p class="muted"><small>Vacía. Extrae esencias de tus ingredientes.</small></p>`}
      ${vitalesDe(app.state.character).length ? html`<ul>${vitalesDe(app.state.character).map((v) => {
        const d = proximoVencimiento(app.state.character.oficios?.estado?.alquimia?.vitales, v.recurso, v.calidad, app.state.ctx.dia) ?? DIAS_VITAL;
        return html`<li>${VITAL_CHIP} ${v.nombre} <small>${PUREZAS[v.calidad]?.nombre ?? v.calidad} ×${v.n}</small> <small class="${d <= 2 ? 'ofi-warn' : 'muted'}">· ${d <= 1 ? 'se pierde mañana' : `caduca en ${d} días`}</small></li>`;
      })}</ul>` : ''}
      ${caducadasDe(app.state.character).length ? html`<details><summary><small>🫙 Frascos de esencia caducada (${caducadasDe(app.state.character).reduce((t, c) => t + c.n, 0)})</small></summary><ul>${caducadasDe(app.state.character).map((c) => html`<li><small>${c.nombre} · ${PUREZAS[c.calidad]?.nombre ?? c.calidad} ×${c.n}</small></li>`)}</ul><p class="muted"><small>Ya no sirven para Biomancia, pero guárdalos: servirán para otros experimentos.</small></p></details>` : ''}
      <p class="muted"><small>Vende o tira frascos desde la pestaña 🪨 Bolsas.</small></p>
    </section>
    ${lineaInspiracion(app.state.character)}
    ${tarjetaMaestria(app, OFICIO, pj, CFG.especialidades)}
    ${tarjetaComprador(app, OFICIO, { compacta: true })}`;
}

// ── Acciones ───────────────────────────────────────────────────────────

function conectar(el, app, meta, { pj, practica }) {
  const { character, sheet, ctx, pjId } = app.state;
  // Siempre la vista viva: tras un commit, la pantalla se vuelve a montar en otro elemento (AgSt 1.96).
  const rerender = () => app.render();
  const autor = pj.nombre;

  // 2.25: cada tirada lleva el número de intento en la semilla (no se repite aunque el reloj no avance).
  const intento = () => estadoDe(app.state.character).tiradas ?? 0;
  const guardarResultado = async (base, r, { modo, titulo, lotes = [], horas, estado, notas = '' }) => {
    const j = app.horasHoy();
    if (!practica) {
      const tiradas = intento() + 1;
      base.oficios ??= {};
      base.oficios.estado = { ...(base.oficios.estado ?? {}), [OFICIO]: { ...estadoDe(base), tiradas } };
      if (estado) estado = { ...estado, tiradas };
    }
    const rec = aplicarRecompensa(base, {
      inspUsada: r.inspUsada, oficio: OFICIO, def: DEF, rangoExtra: pj.rangoExtra, modo, titulo, lugar: pj.laboratorio ? 'Tu laboratorio' : 'Mesa del boticario',
      lotes, xp: r.xp, dano: r.dano, horas, horasInicio: j.horas, dia: ctx.dia, hpMax: sheet.hp.max, practica, estado, notas,
    });
    if (!practica) { await app.commit(rec.character, rec.events); app.sincronizarFranja(); }
    return rec;
  };

  async function alquilar() {
    const p = pay(character.equipment.coins, alquilerCp());
    if (!p.ok) return toast(`No te alcanza: la mesa cuesta ${formatCp(alquilerCp())} por día.`, { type: 'warning' });
    const c = structuredClone(character);
    c.equipment.coins = p.coins;
    await app.commit(guardarEstado(c, OFICIO, { ...estadoDe(c), alquilado: ctx.dia }), [{ kind: 'oficio', text: `⚗️ Alquila la mesa del boticario (${formatCp(alquilerCp())}).`, visibility: 'privado' }]);
    toast('Mesa alquilada hasta que acabe el día.', { type: 'success' });
  }

  async function hacerExtraccion() {
    const ing = ingredientesDe(character).find((x) => `${x.oficio}:${x.recurso}|${x.calidad}` === app.ui.alqIng);
    if (!ing) return toast('Elige un ingrediente.', { type: 'warning' });
    const esencia = [...ing.esencias, ...(puedeVital(app, pj, ing) ? ['vital'] : [])].includes(app.ui.alqEsencia) ? app.ui.alqEsencia : ing.esencias[0];
    const j = app.horasHoy();
    const seed = practica ? `practica:${Date.now()}` : `${pjId}:${ctx.dia}:alq:extraer:${j.horas}:${ing.oficio}:${ing.recurso}:${intento()}`;
    const r = extraer({ pj, oficio: ing.oficio, recurso: ing.recurso, calidad: ing.calidad, esencia, seed, practica });
    if (r.error) return toast(r.error, { type: 'warning' });
    const base = structuredClone(character);
    if (!practica) {
      const b = base.oficios.bolsas[ing.oficio];
      b.contenido = sacar(b.contenido, ing.recurso, ing.calidad, 1).contenido;
    }
    await guardarResultado(base, r, { modo: 'extraer', titulo: `Extraer ${esencia === 'vital' ? 'esencia vital' : ESENCIAS[esencia].nombre.toLowerCase()}`, lotes: r.lote ? [r.lote] : [], horas: CFG.extraer.horas, notas: r.texto });
    app.ui.alqVer = true;
    app.ui.alqUltimo = { titulo: `Extraer de ${ing.nombre.toLowerCase()}`, tirada: r.tirada, lineas: [{ texto: `${r.lote ? '🧪' : '💨'} ${r.texto}${practica ? ' (práctica: no se guarda)' : ''}`, malo: !r.lote }, ...(r.dano ? [{ texto: `−${r.dano} PG.`, malo: true }] : [])] };
    if (ing.n <= 1) app.ui.alqIng = null;
    rerender();
    toast(r.lote ? `🧪 ${r.texto}` : r.texto, { type: r.lote ? 'success' : 'warning' });
  }

  async function hacerPreparacion() {
    const receta = pj.recetas.find((x) => x.id === app.ui.alqReceta);
    if (!receta) return undefined;
    const tanda = Math.max(1, Math.min(pj.tandaMax, Number(app.ui.alqTanda) || 1));
    const contenido = character.oficios?.bolsas?.alquimia?.contenido ?? {};
    const plan = elegirFrascos(contenido, receta, tanda);
    if (plan.faltan.length) return toast('Te faltan frascos para esa tanda.', { type: 'warning' });
    const j = app.horasHoy();
    const seed = practica ? `practica:${Date.now()}` : `${pjId}:${ctx.dia}:alq:preparar:${j.horas}:${receta.id}:${intento()}`;
    const r = preparar({ pj, receta, nivelFrascos: plan.nivel, tanda, seed, practica });
    if (r.error) return toast(r.error, { type: 'warning' });
    const base = structuredClone(character);
    const lineas = [];
    if (!practica) {
      const b = base.oficios.bolsas.alquimia;
      for (const u of plan.usos) b.contenido = sacar(b.contenido, u.recurso, u.calidad, u.n).contenido;
    }
    const reposo = diasReposo(receta, tanda, pj.rango.indice, catalogo);
    if (!practica) {
      // Reactivos (1.94): se pagan al empezar, salga como salga.
      const p = pay(base.equipment.coins, reactivosCp(receta, tanda, catalogo));
      if (!p.ok) return toast('No te alcanza para los reactivos.', { type: 'warning' });
      base.equipment.coins = p.coins;
    }
    if (r.calidad !== null) {
      const cal = CFG.calidades[r.calidad];
      const valorCp = valorDosis(receta, r.calidad, catalogo);
      if (!practica) {
        const est = estadoDe(base);
        base.oficios.estado.alquimia = { ...est, alambiques: [...(est.alambiques ?? []), { id: `alb-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, receta: receta.id, nombre: receta.nombre, calidad: r.calidad, n: tanda, valorCp, inicio: ctx.dia, listo: ctx.dia + reposo }] };
      }
      lineas.push({ texto: `⚗️ ${tanda}× ${receta.nombre} (${cal.nombre}) al alambique: estará lista el día ${ctx.dia + reposo}. ${efectoDe(receta, r.calidad, pj)} Valen ${formatCp(valorCp)} cada una.` });
    } else lineas.push({ texto: '💨 La mezcla se corta: pierdes los frascos y los reactivos.', malo: true });
    if (r.accidente) lineas.push({ texto: `⚠️ ${r.accidente.nombre}: ${r.accidente.texto}${r.dano ? ` (−${r.dano} PG)` : ''}`, malo: true });
    await guardarResultado(base, r, { modo: 'preparar', titulo: receta.nombre, horas: r.horas, notas: lineas.map((l) => l.texto).join(' ') });
    app.ui.alqVer = true;
    app.ui.alqUltimo = { titulo: receta.nombre, tirada: r.tirada, lineas: practica ? [...lineas, { texto: '🎯 Práctica: no se guarda.' }] : lineas };
    rerender();
    toast(r.calidad !== null ? `⚗️ ${tanda}× ${receta.nombre} (${CFG.calidades[r.calidad].nombre}) reposa en el alambique hasta el día ${ctx.dia + reposo}.` : 'La mezcla se cortó.', { type: r.calidad !== null ? 'success' : 'warning' });
    return undefined;
  }

  async function hacerExperimento() {
    const mezcla = (app.ui.alqMezcla ?? []).slice(0, pj.frascosExperimento);
    const j = app.horasHoy();
    const seed = practica ? `practica:${Date.now()}` : `${pjId}:${ctx.dia}:alq:exp:${j.horas}:${claveMezcla(mezcla)}:${intento()}`;
    const r = experimentar({ pj, esencias: mezcla, conocidas: pj.recetas.map((x) => x.id), seed, practica, mundo: mundoDe(app) });
    if (r.error) return toast(r.error, { type: 'warning' });
    const base = structuredClone(character);
    const est = estadoDe(base);
    const nuevo = { ...est, recetas: [...est.recetas], probadas: [...est.probadas] };
    const lineas = [];
    if (!practica) {
      // Se gasta un frasco por esencia, el de peor pureza primero.
      const b = base.oficios.bolsas.alquimia;
      for (const e of mezcla) {
        const cal = Object.keys(PUREZAS).find((c) => (b.contenido[`${frascoDe(e)}|${c}`] ?? 0) > 0);
        if (cal) b.contenido = sacar(b.contenido, frascoDe(e), cal, 1).contenido;
      }
    }
    if (r.aprende) {
      nuevo.recetas.push(r.receta.id);
      lineas.push({ texto: `📜 ¡Receta nueva! ${r.receta.nombre}: ${r.receta.esencias.map((e) => ESENCIAS[e].nombre).join(' + ')}. Te sale una dosis Común.` });
      if (!practica) base.equipment.items.push(itemDePocion({ receta: r.receta, calidad: 1, n: 1, valorCp: valorDosis(r.receta, 1, catalogo), autor, dia: ctx.dia, pj }));
    } else if (r.casi) lineas.push({ texto: '✨ La mezcla reacciona: aquí hay algo, pero se te escapa. Vuelve a intentarlo.' });
    else if (r.receta) lineas.push({ texto: '📜 Esa mezcla ya la conoces.' });
    else {
      lineas.push({ texto: '💨 Nada útil: ninguna receta usa esta mezcla.', malo: true });
      nuevo.probadas.push(claveMezcla(mezcla));
    }
    if (r.accidente) lineas.push({ texto: `⚠️ ${r.accidente.nombre}: ${r.accidente.texto}${r.dano ? ` (−${r.dano} PG)` : ''}`, malo: true });
    await guardarResultado(base, r, { modo: 'experimentar', titulo: 'Experimento', horas: CFG.experimentar.horas, estado: practica ? undefined : nuevo, notas: lineas.map((l) => l.texto).join(' ') });
    app.ui.alqMezcla = [];
    app.ui.alqVer = true;
    app.ui.alqUltimo = { titulo: 'Experimento', tirada: r.tirada, lineas: practica ? [...lineas, { texto: '🎯 Práctica: no se guarda.' }] : lineas };
    if (r.aprende) { app.ui.alqMesa = 'recetario'; app.ui.alqReceta = r.receta.id; }
    rerender();
    toast(r.aprende ? `📜 Aprendes: ${r.receta.nombre}.` : lineas[0].texto, { type: r.aprende ? 'success' : 'info' });
  }

  async function hacerEstudio(index) {
    const libro = librosDe(character, mundoDe(app)).find((l) => l.index === index);
    const r = estudiar({ pj, libro, conocidas: pj.recetas.map((x) => x.id) });
    if (r.error) return toast(r.error, { type: 'warning' });
    const est = estadoDe(character);
    const lineas = [{ texto: `📚 Estudias «${libro.nombre}» y aprendes: ${r.aprende.map((x) => x.nombre).join(', ')}.` }];
    if (r.grandes.length) lineas.push({ texto: `🔒 Todavía te queda grande: ${r.grandes.map((x) => `${x.nombre} (${RANGOS[x.rango]?.nombre})`).join(', ')}.` });
    await guardarResultado(structuredClone(character), { xp: r.xp, dano: 0 }, { modo: 'estudiar', titulo: libro.nombre, horas: r.horas, estado: { ...est, recetas: [...new Set([...est.recetas, ...r.aprende.map((x) => x.id)])] }, notas: lineas.map((l) => l.texto).join(' ') });
    app.ui.alqVer = true;
    app.ui.alqUltimo = { titulo: `Estudiar ${libro.nombre}`, tirada: null, lineas };
    rerender();
    toast(`📚 Aprendes ${r.aprende.length} receta${r.aprende.length === 1 ? '' : 's'}.`, { type: 'success' });
    return undefined;
  }

  async function hacerCopia(id) {
    const receta = pj.recetas.find((x) => x.id === id && x.inventada && x.autor === pjId);
    if (!receta) return toast('Sólo puedes copiar las recetas que inventaste.', { type: 'warning' });
    const base = structuredClone(character);
    const i = hojaDe(base);
    if (i < 0) return toast('Necesitas una hoja de papel o un pergamino.', { type: 'warning' });
    base.equipment.items[i].quantity -= 1;
    if (base.equipment.items[i].quantity <= 0) base.equipment.items.splice(i, 1);
    base.equipment.items.push(copiaDeReceta(receta, autor));
    const texto = `✍️ Copias «${receta.nombre}» en una hoja: ya puedes dársela a otro alquimista.`;
    await guardarResultado(base, { xp: CFG.ensenanza.copiar.xp, dano: 0 }, { modo: 'copiar', titulo: receta.nombre, horas: CFG.ensenanza.copiar.horas, notas: texto });
    app.ui.alqVer = true;
    app.ui.alqUltimo = { titulo: 'Copiar receta', tirada: null, lineas: [{ texto }] };
    rerender();
    toast(texto, { type: 'success' });
    return undefined;
  }

  async function proponer() {
    const f = app.ui.alqInv ?? {};
    const id = `inv-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const res = await app.service.alquimiaProponer(pjId, { id, dia: ctx.dia, nombre: f.nombre, familia: f.familia ?? 'utilidad', esencias: f.esencias ?? [], efecto: f.efecto, nota: f.nota });
    if (res.error) return toast(res.error, { type: 'warning' });
    ctx.alquimiaMundo = res.alquimiaMundo;
    app.ui.alqInv = {};
    rerender();
    toast(res.message, { type: 'success' });
    return undefined;
  }

  async function embotellar(id) {
    const a = alambiquesDe(character).find((x) => x.id === id);
    if (!a || ctx.dia < a.listo) return undefined;
    const receta = recetaDe(a.receta, mundoDe(app)) ?? { id: a.receta, nombre: a.nombre, familia: 'utilidad', efecto: '', p: null };
    const c = structuredClone(character);
    const est = estadoDe(c);
    c.oficios.estado.alquimia = { ...est, alambiques: est.alambiques.filter((x) => x.id !== id) };
    c.equipment.items.push(itemDePocion({ receta, calidad: a.calidad, n: a.n, valorCp: a.valorCp, autor, dia: ctx.dia, pj }));
    await app.commit(c, [{ kind: 'oficio', text: `🍶 Embotella ${a.n}× ${a.nombre} (${CFG.calidades[a.calidad]?.nombre}).`, visibility: 'publico' }]);
    rerender();
    toast(`🍶 ${a.n}× ${a.nombre} al inventario.`, { type: 'success' });
    return undefined;
  }

  // ── Biomancia ──
  const bioRes = (res) => {
    if (res.error) { toast(res.error, { type: 'warning' }); return false; }
    ctx.alquimiaMundo = res.alquimiaMundo;
    return true;
  };

  async function bioProponer() {
    const f = app.ui.bio ?? {};
    const d = disenar({ partes: f.partes ?? {}, vitales: f.vitales ?? [] }, pj.rango.indice);
    if (d.errores.length) return toast(d.errores[0], { type: 'warning' });
    const id = `bio-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const res = await app.service.alquimiaBiomancia(pjId, 'proponer', {
      id, dia: ctx.dia, nombre: f.nombre, partes: f.partes, vitales: f.vitales,
      resumen: { cd: d.cd, vd: d.vd, inestabilidad: d.inestabilidad, gestacion: d.gestacion, tam: d.tamNombre, especies: d.especies, base: d.base, repertorio: d.repertorio.map((x) => x.n) },
    });
    if (!bioRes(res)) return undefined;
    app.ui.bio = {};
    rerender();
    toast(res.message, { type: 'success' });
    return undefined;
  }

  /** Busca en las bolsas las piezas de un proyecto (las mejores primero). → { usos, nivelVital } o { error } */
  function piezas(p) {
    const caza = character.oficios?.bolsas?.caza?.contenido ?? {};
    const alq = character.oficios?.bolsas?.alquimia?.contenido ?? {};
    const mejor = (cont, recurso) => [...PUREZA_ORDEN].reverse().find((c) => (cont[`${recurso}|${c}`] ?? 0) > 0);
    const usos = [];
    for (const [h, presa] of Object.entries(p.partes ?? {})) {
      const rec = `parte-${h}-${presa}`;
      const c = mejor(caza, rec);
      if (!c) return { error: `Te falta: ${HUECOS[h]?.nombre.toLowerCase()} de ${especieBio(presa)?.nombre.toLowerCase() ?? presa}.` };
      usos.push({ bolsa: 'caza', recurso: rec, calidad: c });
    }
    let suma = 0;
    for (const presa of p.vitales ?? []) {
      const rec = `vital-${presa}`;
      const c = mejor(alq, rec);
      if (!c) return { error: `Te falta la esencia de ${especieBio(presa)?.nombre.toLowerCase() ?? presa}.` };
      usos.push({ bolsa: 'alquimia', recurso: rec, calidad: c });
      suma += PUREZAS[c]?.nivel ?? 1;
    }
    return { usos, nivelVital: (p.vitales?.length ? suma / p.vitales.length : 1) };
  }

  async function bioComenzar(id) {
    const p = (mundoDe(app)?.biomancia?.proyectos ?? []).find((x) => x.id === id);
    if (!p) return undefined;
    const pz = piezas(p);
    if (pz.error) return toast(pz.error, { type: 'warning' });
    const d = disenar({ partes: p.partes, vitales: p.vitales }, pj.rango.indice);
    const r = crear({ pj, diseno: d, nombre: p.nombre, nivelVital: pz.nivelVital, seed: `${pjId}:${ctx.dia}:biomancia:${p.id}` });
    if (r.error) return toast(r.error, { type: 'warning' });
    // Primero el mundo (comprueba que sigue aprobado); después se gastan las piezas.
    const res = await app.service.alquimiaBiomancia(pjId, 'comenzar', { id, listo: ctx.dia + d.gestacion, resultado: { resultado: r.resultado, potencia: r.potencia ?? 0, perfecta: Boolean(r.perfecta), defecto: r.defecto ?? null, bloque: r.bloque ?? null, tirada: { natural: r.tirada.natural, total: r.tirada.total, cd: r.tirada.cd } } });
    if (!bioRes(res)) return undefined;
    const base = structuredClone(character);
    for (const u of pz.usos) {
      const b = base.oficios.bolsas[u.bolsa];
      b.contenido = sacar(b.contenido, u.recurso, u.calidad, 1).contenido;
    }
    const texto = `🧬 Empiezas «${p.nombre}»: nace el día ${ctx.dia + d.gestacion}. Hasta entonces no sabrás cómo salió.`;
    await guardarResultado(base, { xp: r.xp, dano: 0, inspUsada: r.inspUsada }, { modo: 'biomancia', titulo: p.nombre, horas: BIO.horas, notas: texto });
    app.ui.alqVer = true;
    app.ui.alqUltimo = { titulo: `Biomancia: ${p.nombre}`, tirada: null, lineas: [{ texto }] };
    rerender();
    toast(texto, { type: 'success' });
    return undefined;
  }

  async function bioNacer(id) {
    const res = await app.service.alquimiaBiomancia(pjId, 'nacer', { id, dia: ctx.dia });
    if (!bioRes(res)) return undefined;
    app.ui.alqVer = true;
    app.ui.alqUltimo = { titulo: 'Nacimiento', tirada: null, lineas: [{ texto: res.message, malo: !/nace!/.test(res.message) }] };
    rerender();
    toast(res.message, { type: /nace!/.test(res.message) ? 'success' : 'warning' });
    return undefined;
  }

  async function bioRecibir(id) {
    const p = (mundoDe(app)?.biomancia?.proyectos ?? []).find((x) => x.id === id);
    if (!p?.resultado?.bloque) return undefined;
    const res = await app.service.alquimiaBiomancia(pjId, 'recibir', { id });
    if (!bioRes(res)) return undefined;
    const c = structuredClone(character);
    c.companions = [...(c.companions ?? []), createCompanion(vinculoDe(p.resultado.bloque, { ref: p.ref ?? null }))];
    await app.commit(c, [{ kind: 'oficio', text: `🧬 ${p.resultado.bloque.nombre}, creada por Biomancia, es ahora su vínculo.`, visibility: 'publico' }]);
    rerender();
    toast(res.message, { type: 'success' });
    return undefined;
  }

  // ── Injertos ──
  async function injProponer() {
    const f = app.ui.inj ?? {};
    const d = disenarInjerto({ injerto: f.injerto, parte: f.parte, vital: f.vital }, pj.rango.indice);
    if (d.errores.length) return toast(d.errores[0], { type: 'warning' });
    const tipo = f.tipo ?? 'yo';
    const v = (character.companions ?? []).find((x) => x.id === f.vinculoId);
    if (tipo === 'vinculo' && !v) return toast('Elige el vínculo.', { type: 'warning' });
    const id = `inj-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const res = await app.service.alquimiaBiomancia(pjId, 'injerto-proponer', {
      id, dia: ctx.dia, injerto: d.injerto.id, parte: f.parte, vital: f.vital, nombre: d.nombre, texto: d.texto, cd: d.cd,
      objetivo: { tipo, ...(tipo === 'vinculo' ? { vinculoId: v.id, nombre: v.name } : {}), ...(tipo === 'otro' ? { nombre: f.para ?? '' } : {}) },
      secundario: secundarioAzar(`${pjId}:${id}`),
    });
    if (!bioRes(res)) return undefined;
    app.ui.inj = {};
    rerender();
    toast(res.message, { type: 'success' });
    return undefined;
  }

  async function injHacer(id) {
    const x = (mundoDe(app)?.injertos ?? []).find((y) => y.id === id);
    if (!x) return undefined;
    const caza = character.oficios?.bolsas?.caza?.contenido ?? {};
    const alq = character.oficios?.bolsas?.alquimia?.contenido ?? {};
    const inj = injertoDe(x.injerto);
    const mejor = (cont, recurso) => [...PUREZA_ORDEN].reverse().find((c) => (cont[`${recurso}|${c}`] ?? 0) > 0);
    const recParte = `parte-${inj?.hueco}-${x.parte}`;
    const recVital = `vital-${x.vital}`;
    const cParte = mejor(caza, recParte);
    const cVital = mejor(alq, recVital);
    if (!cParte || !cVital) return toast(`Te falta ${!cParte ? 'la parte' : 'la esencia vital'} para este injerto.`, { type: 'warning' });
    const d = disenarInjerto({ injerto: x.injerto, parte: x.parte, vital: x.vital }, pj.rango.indice);
    const propio = x.objetivo?.tipo === 'yo';
    const r = realizarInjerto({ pj, diseno: d, seed: `${pjId}:${ctx.dia}:injerto:${x.id}`, propio });
    if (r.error) return toast(r.error, { type: 'warning' });
    const aplicaYa = r.exito && x.objetivo?.tipo !== 'otro';
    const res = await app.service.alquimiaBiomancia(pjId, 'injerto-realizar', { id, exito: r.exito, aplicado: aplicaYa });
    if (!bioRes(res)) return undefined;
    const base = structuredClone(character);
    base.oficios.bolsas.caza.contenido = sacar(base.oficios.bolsas.caza.contenido, recParte, cParte, 1).contenido;
    base.oficios.bolsas.alquimia.contenido = sacar(base.oficios.bolsas.alquimia.contenido, recVital, cVital, 1).contenido;
    if (aplicaYa && x.objetivo.tipo === 'yo') base.traits = [...(base.traits ?? []), rasgoInjerto({ nombre: x.nombre, texto: x.texto, efectos: inj?.efectos ?? [], secundario: x.secundario, autor })];
    if (aplicaYa && x.objetivo.tipo === 'vinculo') {
      const v = (base.companions ?? []).find((c) => c.id === x.objetivo.vinculoId);
      const rv = rasgoVinculo({ nombre: x.nombre, texto: x.texto, secundario: x.secundario });
      if (v?.custom) v.custom.traits = [...(v.custom.traits ?? []), rv];
      else if (v) v.notes = `${v.notes ? `${v.notes}\n` : ''}${rv.name}: ${rv.text}`.slice(0, 4000);
    }
    const lineas = [{ texto: res.message, malo: !r.exito }];
    if (r.rechazo) lineas.push({ texto: `⚠️ Rechazo: el cuerpo no lo acepta${r.dano ? ` (−${r.dano} PG)` : ''}.`, malo: true });
    await guardarResultado(base, { xp: r.xp, dano: r.dano, inspUsada: r.inspUsada }, { modo: 'injerto', titulo: x.nombre, horas: MOD.horas, notas: lineas.map((l) => l.texto).join(' ') });
    app.ui.alqVer = true;
    app.ui.alqUltimo = { titulo: `Injerto: ${x.nombre}`, tirada: r.tirada, lineas };
    rerender();
    toast(res.message, { type: r.exito ? 'success' : 'warning' });
    return undefined;
  }

  async function injRetirar(id) {
    const res = await app.service.alquimiaBiomancia(pjId, 'injerto-retirar', { id });
    if (!bioRes(res)) return undefined;
    rerender();
    toast(res.message, { type: 'info' });
    return undefined;
  }

  el.onclick = async (ev) => {
    const t = ev.target;
    const emb = t.closest('[data-embotellar]')?.dataset.embotellar;
    if (emb) return bloquear(el, () => embotellar(emb));
    const it = t.closest('[data-inj-tipo]')?.dataset.injTipo;
    if (it) { (app.ui.inj ??= {}).tipo = it; return rerender(); }
    const ih = t.closest('[data-inj-hacer]')?.dataset.injHacer;
    if (ih) return bloquear(el, () => injHacer(ih));
    const ir = t.closest('[data-inj-retirar]')?.dataset.injRetirar;
    if (ir) return bloquear(el, () => injRetirar(ir));
    const bv = t.closest('[data-bio-vital]')?.dataset.bioVital;
    if (bv) {
      const f = (app.ui.bio ??= {});
      const maxV = Math.max(1, BIO.vitalesMax[pj.rango.indice] ?? 1);
      const cur = f.vitales ?? [];
      f.vitales = cur.includes(bv) ? cur.filter((x) => x !== bv) : [...cur, bv].slice(-maxV);
      return rerender();
    }
    const bc = t.closest('[data-bio-comenzar]')?.dataset.bioComenzar;
    if (bc) return bloquear(el, () => bioComenzar(bc));
    const bn = t.closest('[data-bio-nacer]')?.dataset.bioNacer;
    if (bn) return bloquear(el, () => bioNacer(bn));
    const br = t.closest('[data-bio-recibir]')?.dataset.bioRecibir;
    if (br) return bloquear(el, () => bioRecibir(br));
    const invEs = t.closest('[data-inv-es]')?.dataset.invEs;
    if (invEs) { const f = (app.ui.alqInv ??= {}); f.esencias = [...(f.esencias ?? []), invEs].slice(0, CFG.inventadas.esencias[1]); return rerender(); }
    const invQ = t.closest('[data-inv-quitar]')?.dataset.invQuitar;
    if (invQ !== undefined) { const f = (app.ui.alqInv ??= {}); f.esencias = (f.esencias ?? []).filter((_, i) => i !== Number(invQ)); return rerender(); }
    const est = t.closest('[data-estudiar]')?.dataset.estudiar;
    if (est !== undefined) return bloquear(el, () => hacerEstudio(Number(est)));
    const cop = t.closest('[data-copiar]')?.dataset.copiar;
    if (cop) return bloquear(el, () => hacerCopia(cop));
    const mesa = t.closest('[data-mesa]')?.dataset.mesa;
    if (mesa) { app.ui.alqMesa = mesa; return rerender(); }
    const filtro = t.closest('[data-alq-filtro]')?.dataset.alqFiltro;
    if (filtro) {
      app.ui.alqFiltro = app.ui.alqFiltro === filtro ? '' : filtro;
      for (const b of el.querySelectorAll('[data-alq-filtro]')) { const on = b.dataset.alqFiltro === app.ui.alqFiltro; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); }
      return filtrarIngredientes(el, app);
    }
    const ing = t.closest('[data-ing]')?.dataset.ing;
    if (ing !== undefined) {
      app.ui.alqIng = ing || null;
      app.ui.alqEsencia = null;
      rerender();
      // La acción queda arriba: se trae a la vista al elegir.
      if (ing) requestAnimationFrame(() => document.querySelector('.alq-accion')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
      return undefined;
    }
    const es = t.closest('[data-esencia]')?.dataset.esencia;
    if (es) { app.ui.alqEsencia = es; return rerender(); }
    const rc = t.closest('[data-receta]')?.dataset.receta;
    if (rc) { app.ui.alqReceta = rc; app.ui.alqTanda = 1; return rerender(); }
    const poner = t.closest('[data-poner]')?.dataset.poner;
    if (poner) { app.ui.alqMezcla = [...(app.ui.alqMezcla ?? []), poner].slice(0, pj.frascosExperimento); return rerender(); }
    const quitar = t.closest('[data-quitar]')?.dataset.quitar;
    if (quitar !== undefined) { app.ui.alqMezcla = (app.ui.alqMezcla ?? []).filter((_, i) => i !== Number(quitar)); return rerender(); }
    const esp = t.closest('[data-especialidad]')?.dataset.especialidad;
    if (esp) return especialidadUI(app, OFICIO, meta, CFG.especialidades, esp, pj.rangoExtra);
    if (t.closest('[data-inspiracion]')) return inspiracionUI(app);
    const m = t.closest('[data-f]')?.dataset.f;
    if (!m) return undefined;
    if (m === 'volver-lobby') return app.irA({ oficio: null });
    if (m === 'practica') { app.ui[`practica-${OFICIO}`] = !practica; return rerender(); }
    if (m === 'alquilar') return bloquear(el, alquilar);
    if (m === 'extraer') return bloquear(el, hacerExtraccion);
    if (m === 'preparar') return bloquear(el, hacerPreparacion);
    if (m === 'experimentar') return bloquear(el, hacerExperimento);
    if (m === 'proponer') return bloquear(el, proponer);
    if (m === 'bio-proponer') return bloquear(el, bioProponer);
    if (m === 'inj-proponer') return bloquear(el, injProponer);
    return undefined;
  };
  // Los campos del formulario de invención se guardan al escribir (sin repintar).
  el.oninput = (ev) => {
    const k = ev.target.dataset?.inv;
    if (k) (app.ui.alqInv ??= {})[k] = ev.target.value;
    if (ev.target.dataset?.bio === 'nombre') (app.ui.bio ??= {}).nombre = ev.target.value;
    if (ev.target.dataset?.inj === 'para') (app.ui.inj ??= {}).para = ev.target.value;
  };
  el.onchange = (ev) => {
    if (ev.target.matches('[data-tanda]')) { app.ui.alqTanda = Number(ev.target.value); rerender(); }
    const k = ev.target.dataset?.inv;
    if (k) (app.ui.alqInv ??= {})[k] = ev.target.value;
    const ik = ev.target.dataset?.inj;
    if (ik && ik !== 'para') {
      const f = (app.ui.inj ??= {});
      f[ik] = ev.target.value || undefined;
      if (ik === 'injerto') f.parte = undefined;
      rerender();
      return;
    }
    const h = ev.target.dataset?.bioHueco;
    if (h) {
      const f = (app.ui.bio ??= {});
      f.partes = { ...(f.partes ?? {}) };
      if (ev.target.value) f.partes[h] = ev.target.value; else delete f.partes[h];
      rerender();
    }
  };
}

