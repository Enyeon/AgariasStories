// Pantalla del Alquimista (AgSt 1.84, fase E1). Tres mesas:
//   🧪 Extraer      un ingrediente de tus bolsas → un frasco de una de sus esencias
//   📜 Recetario    receta + frascos → pociones, venenos, aceites y elixires
//   🔬 Experimentar mezclar frascos sin receta: descubrir recetas (o un accidente)
// Hace falta un laboratorio (propio o la mesa alquilada del boticario) y
// suministros de alquimista. La lógica está en domain/oficios/alquimia.
import { html, setHtml } from '../../../ui/dom.js';
import { toast } from '../../../ui/feedback.js';
import { formatCp, pay } from '../../../domain/money.js';
import { HORAS_MAX } from '../../../domain/oficios/core/estado.js';
import { sacar } from '../../../domain/oficios/core/bolsas.js';
import { aplicarRecompensa, guardarEstado } from '../../../domain/oficios/core/recompensas.js';
import { ALQUIMIA as CFG, DEF_ALQUIMIA as DEF, ESENCIAS, RECETAS, PUREZAS, ingredientesDe, frascosDe, frascoDe } from '../../../domain/oficios/alquimia/datos.js';
import { perfilAlquimia } from '../../../domain/oficios/alquimia/perfil.js';
import { extraer, cdExtraer, preparar, elegirFrascos, horasTanda, puedePreparar, efectoDe, valorDosis, itemDePocion, experimentar, claveMezcla, alquilerCp } from '../../../domain/oficios/alquimia/acciones.js';
import { RANGOS } from '../../../domain/oficios/core/maestria.js';
import ITEMS from '../../../data/shop/items.json';
import { aplicarColores, signo, horasTxt, tirada as tiradaHtml } from '../comun.js';
import { tarjetaComprador } from '../bolsas.js';
import { inspiracionUI, lineaInspiracion, tarjetaMaestria, especialidadUI, bloquear } from '../lateral.js';
import { textoBloqueo, avisoOficio } from '../actividad.js';

const OFICIO = 'alquimia';
const LISTA = ITEMS.items ?? ITEMS;
const catalogo = (id) => LISTA.find((x) => x.id === id) ?? null;
const chip = (es, extra = '') => html`<span class="alq-esencia" data-c="${ESENCIAS[es]?.color}">${ESENCIAS[es]?.icono} ${ESENCIAS[es]?.nombre}${extra}</span>`;
/** Calidad de un ingrediente (la de su oficio). */
const CALIDAD_ING = { pobre: 'Pobre', comun: 'Común', fina: 'Fina', excepcional: 'Excepcional' };
const estadoDe = (character) => character.oficios?.estado?.[OFICIO] ?? { recetas: [], alquilado: 0, probadas: [] };

/** ¿Puede trabajar hoy? → '' o el motivo. */
function bloqueoDe(app, pj, practica, horas = 1) {
  const { character, ctx } = app.state;
  if (!pj.herramienta) return 'Necesitas suministros de alquimista (Casa de los Oficios de la Tienda).';
  if (practica) return '';
  if (pj.hp.actual <= 0) return 'Sin puntos de golpe no puedes trabajar: descansa primero (o practica).';
  if (app.actividadEnCurso()) return textoBloqueo(app);
  if (!pj.laboratorio && estadoDe(character).alquilado !== ctx.dia) return 'Necesitas un laboratorio: alquila la mesa del boticario por hoy o compra uno.';
  if (app.horasHoy().horas + horas > HORAS_MAX) return 'Hoy ya no te quedan horas: pasa el día (🌙 arriba) o vuelve mañana.';
  return '';
}

export function renderPantalla(el, app, meta) {
  const { character, sheet, ctx } = app.state;
  const pj = perfilAlquimia(character, sheet);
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
                <small class="muted">o compra un «${CFG.laboratorio.propio.nombre}» en la Casa de los Oficios.</small></p>`}
          ${pj.herramienta ? '' : html`<p class="ofi-warn">⚗️ Necesitas <b>suministros de alquimista</b> para trabajar.</p>`}
        </section>
        <div class="ofi-seg alq-mesas" role="tablist" aria-label="Mesa">
          <button type="button" role="tab" data-mesa="extraer" aria-selected="${mesa === 'extraer'}">🧪 Extraer</button>
          <button type="button" role="tab" data-mesa="recetario" aria-selected="${mesa === 'recetario'}">📜 Recetario</button>
          <button type="button" role="tab" data-mesa="experimentar" aria-selected="${mesa === 'experimentar'}">🔬 Experimentar</button>
        </div>
        ${mesa === 'extraer' ? vistaExtraer(app, pj, practica) : mesa === 'recetario' ? vistaRecetario(app, pj, practica) : vistaExperimentar(app, pj, practica)}
        ${app.ui.alqUltimo ? ultimo(app.ui.alqUltimo) : ''}
      </div>
      <aside class="min-side">${lateral(app, pj)}</aside>
    </div>`);
  aplicarColores(el);
  for (const f of el.querySelectorAll('.ofi-bar__fill[data-i]')) f.style.width = `${f.dataset.i}%`;
  conectar(el, app, meta, { pj, practica });
}

// ── Extraer ────────────────────────────────────────────────────────────

function vistaExtraer(app, pj, practica) {
  const lista = ingredientesDe(app.state.character);
  const selK = app.ui.alqIng;
  const sel = lista.find((x) => `${x.oficio}:${x.recurso}|${x.calidad}` === selK) ?? null;
  const esencia = sel?.esencias.includes(app.ui.alqEsencia) ? app.ui.alqEsencia : sel?.esencias[0];
  const bloqueo = bloqueoDe(app, pj, practica, CFG.extraer.horas);
  if (!lista.length) return html`<section class="card"><p>No tienes ingredientes con esencias en tus bolsas.</p><p class="muted"><small>Hierbas, hongos e insectos del Recolector; glándulas y aguijones de la Caza; hierbas de tu huerto; algunos peces, minerales y troncos especiales. El 📖 Libro de materiales te dice cuáles.</small></p></section>`;
  return html`<section class="card alq-panel">
    <h3>🧪 Extraer una esencia <small class="muted">· ${horasTxt(CFG.extraer.horas)} · gasta 1 unidad del ingrediente</small></h3>
    <ul class="alq-ings">${lista.map((x) => {
      const k = `${x.oficio}:${x.recurso}|${x.calidad}`;
      return html`<li><button type="button" class="alq-ing ${k === selK ? 'is-sel' : ''}" data-ing="${k}" aria-pressed="${k === selK}">
        <span><b>${x.nombre}</b> <small class="muted">${CALIDAD_ING[x.calidad] ?? x.calidad} · ×${x.n}</small></span>
        <span class="alq-ing__es">${x.esencias.map((e) => chip(e))}</span></button></li>`;
    })}</ul>
    ${sel ? html`<div class="alq-accion">
      <p>Esencia a sacar de <b>${sel.nombre.toLowerCase()}</b>:</p>
      <div class="alq-chips" role="radiogroup">${sel.esencias.map((e) => html`<button type="button" role="radio" class="chip-btn ${e === esencia ? 'is-on' : ''}" aria-checked="${e === esencia}" data-esencia="${e}">${ESENCIAS[e].icono} ${ESENCIAS[e].nombre}</button>`)}</div>
      <p class="muted"><small>d20 ${signo(pj.B)} contra CD ${cdExtraer(sel.oficio, sel.recurso)}. Fallar por poco da un frasco Turbio; con éxito sale con la calidad del ingrediente (mejor si sacas 5 o más de sobra; Perfecta con un 20).</small></p>
      ${avisoOficio(app, bloqueo)}
      <button type="button" class="btn btn--gold" data-f="extraer" ${bloqueo ? 'disabled' : ''}>🧪 Extraer ${ESENCIAS[esencia].nombre.toLowerCase()}</button>
    </div>` : html`<p class="muted">Elige un ingrediente.</p>`}
  </section>`;
}

// ── Recetario ──────────────────────────────────────────────────────────

function vistaRecetario(app, pj, practica) {
  const contenido = app.state.character.oficios?.bolsas?.alquimia?.contenido ?? {};
  const sel = pj.recetas.find((r) => r.id === app.ui.alqReceta) ?? null;
  const tanda = Math.max(1, Math.min(pj.tandaMax, Number(app.ui.alqTanda) || 1));
  const porFamilia = Object.entries(CFG.familias).map(([id, f]) => ({ id, f, rs: pj.recetas.filter((r) => r.familia === id) })).filter((x) => x.rs.length);
  const ocultas = RECETAS.length - pj.recetas.length;
  let detalle = '';
  if (sel) {
    const plan = elegirFrascos(contenido, sel, tanda);
    const horas = horasTanda(sel, tanda);
    const rangoOk = puedePreparar(pj, sel);
    const bloqueo = !rangoOk ? `Necesitas el rango ${RANGOS[sel.rango].nombre}.` : plan.faltan.length ? `Te faltan frascos: ${plan.faltan.map((e) => ESENCIAS[e].nombre.toLowerCase()).join(', ')}.` : bloqueoDe(app, pj, practica, horas);
    detalle = html`<div class="alq-accion">
      <h4>${sel.nombre}</h4>
      <p>${efectoDe(sel, 1, pj)} <small class="muted">(Común)</small></p>
      <p class="muted"><small>CD ${sel.cd} · ${horasTxt(horas)} · ${sel.esencias.map((e) => ESENCIAS[e].nombre).join(' + ')} por dosis.</small></p>
      <label class="field"><span class="field__label">Tanda (dosis): <b>${tanda}</b> <small class="muted">máx. ${pj.tandaMax} por tu rango</small></span>
        <input type="range" min="1" max="${pj.tandaMax}" value="${tanda}" data-tanda class="min-range" ${pj.tandaMax < 2 ? 'disabled' : ''}></label>
      ${plan.usos.length ? html`<p><small>Frascos: ${plan.usos.map((u) => html`${chip(u.recurso.replace('frasco-', ''), ` ×${u.n} ${PUREZAS[u.calidad].nombre}`)} `)}</small></p>` : ''}
      ${avisoOficio(app, bloqueo)}
      <button type="button" class="btn btn--gold" data-f="preparar" ${bloqueo ? 'disabled' : ''}>⚗️ Preparar ${tanda} dosis (${horasTxt(horas)})</button>
    </div>`;
  }
  return html`<section class="card alq-panel">
    <h3>📜 Recetario <small class="muted">· ${pj.recetas.length} conocidas${ocultas ? ` · ${ocultas} por descubrir experimentando` : ''}</small></h3>
    ${porFamilia.map(({ f, rs }) => html`<h4 class="alq-fam">${f.icono} ${f.nombre}</h4>
      <ul class="alq-recetas">${rs.map((r) => {
        const ok = puedePreparar(pj, r);
        return html`<li><button type="button" class="alq-receta ${r.id === sel?.id ? 'is-sel' : ''} ${ok ? '' : 'is-lock'}" data-receta="${r.id}" aria-pressed="${r.id === sel?.id}">
          <b>${r.nombre}</b> <small class="muted">CD ${r.cd} · ${horasTxt(r.horas)}${ok ? '' : ` · 🔒 ${RANGOS[r.rango].nombre}`}</small>
          <span class="alq-ing__es">${r.esencias.map((e) => chip(e))}</span></button></li>`;
      })}</ul>`)}
    ${detalle}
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
      ${frascos.length ? html`<ul>${frascos.map((f) => html`<li>${chip(f.esencia)} <small>${PUREZAS[f.calidad].nombre} ×${f.n}</small></li>`)}</ul>` : html`<p class="muted"><small>Vacía. Extrae esencias de tus ingredientes.</small></p>`}
      <p class="muted"><small>Vende o tira frascos desde la pestaña 🪨 Bolsas.</small></p>
    </section>
    ${lineaInspiracion(app.state.character)}
    ${tarjetaMaestria(app, OFICIO, pj, CFG.especialidades)}
    ${tarjetaComprador(app, OFICIO, { compacta: true })}`;
}

// ── Acciones ───────────────────────────────────────────────────────────

function conectar(el, app, meta, { pj, practica }) {
  const { character, sheet, ctx, pjId } = app.state;
  const rerender = () => renderPantalla(el, app, meta);
  const autor = pj.nombre;

  const guardarResultado = async (base, r, { modo, titulo, lotes = [], horas, estado, notas = '' }) => {
    const j = app.horasHoy();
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
    const esencia = ing.esencias.includes(app.ui.alqEsencia) ? app.ui.alqEsencia : ing.esencias[0];
    const j = app.horasHoy();
    const seed = practica ? `practica:${Date.now()}` : `${pjId}:${ctx.dia}:alq:extraer:${j.horas}:${ing.oficio}:${ing.recurso}`;
    const r = extraer({ pj, oficio: ing.oficio, recurso: ing.recurso, calidad: ing.calidad, esencia, seed, practica });
    if (r.error) return toast(r.error, { type: 'warning' });
    const base = structuredClone(character);
    if (!practica) {
      const b = base.oficios.bolsas[ing.oficio];
      b.contenido = sacar(b.contenido, ing.recurso, ing.calidad, 1).contenido;
    }
    await guardarResultado(base, r, { modo: 'extraer', titulo: `Extraer ${ESENCIAS[esencia].nombre.toLowerCase()}`, lotes: r.lote ? [r.lote] : [], horas: CFG.extraer.horas, notas: r.texto });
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
    const seed = practica ? `practica:${Date.now()}` : `${pjId}:${ctx.dia}:alq:preparar:${j.horas}:${receta.id}`;
    const r = preparar({ pj, receta, nivelFrascos: plan.nivel, tanda, seed, practica });
    if (r.error) return toast(r.error, { type: 'warning' });
    const base = structuredClone(character);
    const lineas = [];
    if (!practica) {
      const b = base.oficios.bolsas.alquimia;
      for (const u of plan.usos) b.contenido = sacar(b.contenido, u.recurso, u.calidad, u.n).contenido;
    }
    if (r.calidad !== null) {
      const cal = CFG.calidades[r.calidad];
      const valorCp = valorDosis(receta, r.calidad, catalogo);
      if (!practica) base.equipment.items.push(itemDePocion({ receta, calidad: r.calidad, n: tanda, valorCp, autor, dia: ctx.dia, pj }));
      lineas.push({ texto: `⚗️ ${tanda}× ${receta.nombre} (${cal.nombre}): ${efectoDe(receta, r.calidad, pj)} Valen ${formatCp(valorCp)} cada una.` });
    } else lineas.push({ texto: '💨 La mezcla se corta: pierdes los frascos.', malo: true });
    if (r.accidente) lineas.push({ texto: `⚠️ ${r.accidente.nombre}: ${r.accidente.texto}${r.dano ? ` (−${r.dano} PG)` : ''}`, malo: true });
    await guardarResultado(base, r, { modo: 'preparar', titulo: receta.nombre, horas: r.horas, notas: lineas.map((l) => l.texto).join(' ') });
    app.ui.alqUltimo = { titulo: receta.nombre, tirada: r.tirada, lineas: practica ? [...lineas, { texto: '🎯 Práctica: no se guarda.' }] : lineas };
    rerender();
    toast(r.calidad !== null ? `⚗️ ${tanda}× ${receta.nombre} (${CFG.calidades[r.calidad].nombre}) al inventario.` : 'La mezcla se cortó.', { type: r.calidad !== null ? 'success' : 'warning' });
    return undefined;
  }

  async function hacerExperimento() {
    const mezcla = (app.ui.alqMezcla ?? []).slice(0, pj.frascosExperimento);
    const j = app.horasHoy();
    const seed = practica ? `practica:${Date.now()}` : `${pjId}:${ctx.dia}:alq:exp:${j.horas}:${claveMezcla(mezcla)}`;
    const r = experimentar({ pj, esencias: mezcla, conocidas: pj.recetas.map((x) => x.id), seed, practica });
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
    app.ui.alqUltimo = { titulo: 'Experimento', tirada: r.tirada, lineas: practica ? [...lineas, { texto: '🎯 Práctica: no se guarda.' }] : lineas };
    if (r.aprende) { app.ui.alqMesa = 'recetario'; app.ui.alqReceta = r.receta.id; }
    rerender();
    toast(r.aprende ? `📜 Aprendes: ${r.receta.nombre}.` : lineas[0].texto, { type: r.aprende ? 'success' : 'info' });
  }

  el.onclick = async (ev) => {
    const t = ev.target;
    const mesa = t.closest('[data-mesa]')?.dataset.mesa;
    if (mesa) { app.ui.alqMesa = mesa; return rerender(); }
    const ing = t.closest('[data-ing]')?.dataset.ing;
    if (ing) { app.ui.alqIng = ing; app.ui.alqEsencia = null; return rerender(); }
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
    return undefined;
  };
  el.onchange = (ev) => {
    if (ev.target.matches('[data-tanda]')) { app.ui.alqTanda = Number(ev.target.value); rerender(); }
  };
}

