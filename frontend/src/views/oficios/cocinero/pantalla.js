// Pantalla del Cocinero (AgSt 2.31): la cocina medieval con sus puestos, las
// recetas, la mesa de experimentar, la despensa (comer) y el mercado
// (alquilar fogones, utensilios y recetarios). Toda la lógica está en
// domain/oficios/cocinero; aquí sólo se pinta y se guarda.
import { textoBloqueo, avisoOficio } from '../actividad.js';
import { html, setHtml } from '../../../ui/dom.js';
import { toast } from '../../../ui/feedback.js';
import { formatCp, pay } from '../../../domain/money.js';
import { HORAS_MAX } from '../../../domain/oficios/core/estado.js';
import { RANGOS as MAESTRIA } from '../../../domain/oficios/core/maestria.js';
import { aplicarRecompensa, guardarEstado, tirarDeBolsa, contenidoDe } from '../../../domain/oficios/core/recompensas.js';
import { cansancio } from '../../../domain/oficios/core/cansancio.js';
import { HORA_INICIO } from '../../../services/oficios.js';
import { COCINA as C, DEF, RANGOS, tecnica, cdReceta, leerPlato, textoEfecto, esBebida } from '../../../domain/oficios/cocinero/datos.js';
import { cocineroVacio } from '../../../domain/oficios/cocinero/estado.js';
import { perfilCocinero } from '../../../domain/oficios/cocinero/perfil.js';
import { ingredientesDisponibles, combustibleDisponible, motivoTecnica, planCombustible, elegirIngredientes, cocinar, experimentar, comer, comidaActiva, recipientesDisponibles, motivoRecipientes } from '../../../domain/oficios/cocinero/cocina.js';
import { alquilarCocina, comprarUtensilio, alquilarUtensilio, comprarRecetario, comprarLote, anotar } from '../../../domain/oficios/cocinero/compras.js';
import { aplicarColores, signo } from '../comun.js';
import { mostrarRecompensa } from '../recompensa.js';
import { trasRecompensa } from '../despues.js';
import { tarjetaComprador } from '../bolsas.js';
import { inspiracionUI, tarjetaMaestria, especialidadUI, bloquear } from '../lateral.js';
import { escenaCocina, escenaFogata } from './escena.js';

const OFICIO = 'cocinero';
const SECCIONES = [['recetas', '📖 Recetas'], ['experimentar', '🧪 Experimentar'], ['despensa', '🥘 Despensa'], ['mercado', '🛒 Mercado']];
const nombreTipo = (t) => `${C.tipos[t]?.icono ?? ''} ${C.tipos[t]?.nombre ?? t}`;

/** La cocina en la que está: la elegida si puede usarla; si no, la mejor que tenga. */
function cocinaActual(app, pj) {
  const quiere = app.ui.cocCocina;
  if (pj.cocinas.includes(quiere)) return quiere;
  return ['propia', 'alquilada', 'fogata'].find((c) => pj.cocinas.includes(c));
}

/** Hora del día (para la comida). */
const horaActual = (app) => Math.min(24, HORA_INICIO + app.horasHoy().horas);

export function renderPantalla(el, app, meta) {
  const { character, sheet, ctx } = app.state;
  const est = character.oficios?.estado?.[OFICIO] ?? cocineroVacio();
  const pj = perfilCocinero(character, sheet, est, { dia: ctx.dia, posada: ctx.posada === true });
  pj.agotado = app.horasHoy().agotado === true;
  const cocina = cocinaActual(app, pj);
  const sel = tecnica(app.ui.cocTec) ? app.ui.cocTec : '';
  const motivos = Object.fromEntries(Object.keys(C.tecnicas).map((t) => [t, motivoTecnica(t, cocina, pj)]));
  const fuel = combustibleDisponible(character);
  const seccion = SECCIONES.some(([id]) => id === app.ui.cocSeccion) ? app.ui.cocSeccion : 'recetas';
  const ahora = { dia: ctx.dia, hora: horaActual(app) };
  const comida = est.comida && comidaActiva(est.comida, ahora) ? est.comida : null;
  const bebida = est.bebida && comidaActiva(est.bebida, ahora) ? est.bebida : null;
  const solo = !ctx.puede;

  setHtml(el, html`
    <div class="min-layout">
      <div class="min-main">
        <div class="min-nav">
          <button type="button" class="btn btn--ghost btn--sm" data-a="volver-lobby">← Todos los oficios</button>
          <h2 class="min-title">${meta.icono} ${meta.nombre}</h2>
          <button type="button" class="btn btn--ghost btn--sm" data-guia="cocinero">📖 Guía</button>
        </div>
        ${solo ? html`<p class="ofi-warn">${ctx.razon} Puedes mirar tu cocina, pero no cocinar.</p>` : ''}
        ${pj.hp.actual <= 0 ? html`<p class="ofi-warn">Sin puntos de golpe no puedes cocinar: descansa primero.</p>` : ''}
        ${app.actividadEnCurso() ? avisoOficio(app, textoBloqueo(app)) : ''}
        <div class="coc-cocinas" role="radiogroup" aria-label="Dónde cocinas">
          ${Object.entries(C.cocinas).map(([id, k]) => {
            const tiene = pj.cocinas.includes(id);
            const extra = id === 'alquilada' && !tiene ? ` · ${formatCp(k.cpPorDia)} hoy` : id === 'propia' && !tiene ? ' · necesitas una Posada' : '';
            return html`<button type="button" role="radio" class="chip-toggle ${id === cocina ? 'is-on' : ''} ${tiene ? '' : 'is-locked'}" aria-checked="${id === cocina}" data-cocina="${id}" title="${k.texto}" ${id === 'propia' && !tiene ? 'disabled' : ''}>${k.icono} ${k.nombre}<small>${extra}</small></button>`;
          })}
        </div>
        <div class="coc-escena-wrap">${cocina === 'fogata' ? escenaFogata({ sel, motivos }) : escenaCocina({ sel, motivos, combustible: fuel.total, cocina })}</div>
        <p class="muted coc-ayuda"><small>${sel ? html`${C.tecnicas[sel].icono} <b>${C.tecnicas[sel].nombre}</b>: ${C.tecnicas[sel].texto} ${motivos[sel] ? html`<span class="coc-motivo">🔒 ${motivos[sel]}</span>` : ''} <button type="button" class="btn btn--ghost btn--sm" data-tecnica-todas>Ver todas</button>` : 'Toca un puesto de la cocina para ver sus recetas.'}</small></p>
        ${[['🍽️', 'Comida del día', comida], ['🍺', 'Bebida del día', bebida]].filter(([, , x]) => x).map(([icono, titulo, x]) => html`<p class="coc-comida">${icono} <b>${titulo}:</b> ${x.nombre} — ${x.efecto} <small class="muted">(hasta ${x.hasta.dia > ctx.dia ? `mañana a las ${x.hasta.hora}:00` : x.hasta.hora >= 24 ? 'el final del día' : `las ${x.hasta.hora}:00`})</small></p>`)}
        <div class="coc-tabs" role="tablist">${SECCIONES.map(([id, txt]) => html`<button type="button" role="tab" class="chip-toggle ${id === seccion ? 'is-on' : ''}" aria-selected="${id === seccion}" data-seccion="${id}">${txt}</button>`)}</div>
        <div data-coc-seccion>
          ${seccion === 'recetas' ? vistaRecetas(app, pj, est, { cocina, sel, motivos, fuel }) : ''}
          ${seccion === 'experimentar' ? vistaExperimentar(app, pj, { sel, motivos }) : ''}
          ${seccion === 'despensa' ? vistaDespensa(app) : ''}
          ${seccion === 'mercado' ? vistaMercado(app, pj, est) : ''}
        </div>
        ${est.diario.length ? html`<section class="card"><h4 class="min-sub">Diario de la cocina</h4>
          <ol class="min-log">${est.diario.slice(0, 10).map((l) => html`<li><span class="min-log__h">D${l.dia}</span> ${l.texto}</li>`)}</ol></section>` : ''}
      </div>
      <aside class="min-side">${lateral(app, pj, est)}</aside>
    </div>`);
  aplicarColores(el);
  for (const f of el.querySelectorAll('.ofi-bar__fill[data-i]')) f.style.width = `${f.dataset.i}%`;
  conectar(el, app, meta, { pj, est, cocina, sel });
}

/** Lo que bloquea cocinar (o '' si se puede). */
function bloqueo(app, pj, horas) {
  const { ctx } = app.state;
  if (!ctx.puede) return ctx.razon;
  if (pj.hp.actual <= 0) return 'Sin puntos de golpe no puedes cocinar.';
  if (app.actividadEnCurso()) return textoBloqueo(app);
  if (HORAS_MAX - app.horasHoy().horas < horas) return `No te quedan ${horas} horas hoy.`;
  return '';
}

// ── Recetas ───────────────────────────────────────────────────────────────

function vistaRecetas(app, pj, est, { cocina, sel, motivos, fuel }) {
  const { character } = app.state;
  const disp = ingredientesDisponibles(character);
  const lista = pj.recetas.filter((r) => !sel || r.tecnica === sel);
  const porDescubrir = C.recetas.filter((r) => r.fuente === 'descubrir' && !pj.recetas.includes(r)).length;
  const proximas = C.recetas.filter((r) => r.fuente === 'inicial' && (r.maestria ?? 0) === pj.rango.indice + 1);
  return html`<section class="coc-recetas">
    ${lista.length ? html`<div class="coc-grid">${lista.map((r) => tarjetaReceta(app, pj, r, { cocina, disp, motivo: motivos[r.tecnica], fuel }))}</div>`
      : html`<p class="muted">No conoces recetas ${sel ? `de ${C.tecnicas[sel].nombre.toLowerCase()}` : ''}. Experimenta para descubrirlas o compra un recetario en el Mercado.</p>`}
    <p class="muted"><small>📜 ${porDescubrir} ${porDescubrir === 1 ? 'receta se descubre' : 'recetas se descubren'} experimentando.${proximas.length ? ` Con la próxima maestría aprendes: ${proximas.map((r) => r.nombre).join(', ')}.` : ''}</small></p>
  </section>`;
}

function tarjetaReceta(app, pj, r, { cocina, disp, motivo, fuel }) {
  const t = C.tecnicas[r.tecnica];
  const elegidos = app.ui[`cocIng-${r.id}`] ?? {};
  const ing = elegirIngredientes(app.state.character, r, elegidos);
  const plan = planCombustible(r.tecnica, t.horas, cocina, fuel, pj);
  const tope = Math.min(r.tope, C.cocinas[cocina].tope);
  const bebida = esBebida(r);
  const razon = motivo || ing.error || plan.error || motivoRecipientes(app.state.character, r) || bloqueo(app, pj, t.horas);
  const efecto = C.efectos[r.efecto];
  return html`<article class="card coc-receta ${r.fuente === 'maestro' ? 'coc-receta--maestro' : ''}">
    <header><span class="coc-receta__icono" aria-hidden="true">${r.icono}</span><div><h4>${r.nombre}</h4>
      <small class="muted">${bebida ? '🍺 Bebida · ' : ''}${t.icono} ${t.nombre} · ${t.horas} h · CD ${cdReceta(r)} · ${r.fuente === 'maestro' ? '✨ Único' : html`de <b class="coc-rango coc-rango--${RANGOS[r.nivel]}">${RANGOS[r.nivel]}</b> a <b class="coc-rango coc-rango--${RANGOS[tope]}">${RANGOS[tope]}</b>`}</small></div></header>
    ${r.texto ? html`<p class="muted"><small>${r.texto}</small></p>` : ''}
    <ul class="coc-ings">${r.ingredientes.map((i, slot) => {
      const opciones = disp.filter((x) => x.tipo === i.tipo);
      const elegido = elegidos[slot] ?? ing.usados.find((u) => u.slot === slot)?.key ?? '';
      return html`<li><span>${i.n}× ${nombreTipo(i.tipo)}</span>
        ${opciones.length ? html`<select class="input input--sm" data-ing-receta="${r.id}" data-slot="${slot}" aria-label="${C.tipos[i.tipo].nombre} para ${r.nombre}">
          ${opciones.map((x) => html`<option value="${x.key}" ${x.key === elegido ? 'selected' : ''}>${x.nombre} · ${x.n}</option>`)}</select>` : html`<small class="coc-falta">no tienes</small>`}</li>`;
    })}</ul>
    <p class="coc-receta__efecto"><small>${efecto.icono} ${efecto.nombre}: ${textoEfecto(r.efecto, Math.min(tope, Math.max(r.nivel, 3)))} <span class="muted">(en rango ${RANGOS[Math.min(tope, Math.max(r.nivel, 3))]})</span> · ${r.porciones} ${r.porciones === 1 ? 'porción' : 'porciones'}</small></p>
    ${plan.tipo ? html`<p class="muted"><small>${C.combustible[plan.tipo].icono} Gasta ${plan.unidades} de ${C.combustible[plan.tipo].nombre.toLowerCase()}</small></p>` : ''}
    ${bebida ? html`<p class="muted"><small>🏺 Un recipiente por porción${['fermentado', 'destilado'].includes(r.categoria) ? ' · en loza fina, un rango más' : ''}</small></p>` : ''}
    <button type="button" class="btn btn--gold btn--sm" data-cocinar="${r.id}" ${razon ? 'disabled' : ''} title="${razon || `Preparar ${r.nombre}`}">${bebida ? '🍺 Preparar' : '🍳 Cocinar'}</button>
    ${razon ? html`<small class="coc-motivo">${razon}</small>` : ''}
  </article>`;
}

// ── Experimentar ──────────────────────────────────────────────────────────

function vistaExperimentar(app, pj, { sel, motivos }) {
  const disp = ingredientesDisponibles(app.state.character);
  const mesa = (app.ui.cocExp ?? []).filter((k) => disp.some((x) => x.key === k));
  const usadas = (k) => mesa.filter((x) => x === k).length;
  const t = sel ? C.tecnicas[sel] : null;
  const razon = !sel ? 'Elige una técnica: toca un puesto de la cocina.' : motivos[sel] || (mesa.length < C.experimentar.min ? `Pon al menos ${C.experimentar.min} ingredientes.` : '') || bloqueo(app, pj, t.horas);
  return html`<section class="card coc-exp">
    <p class="muted"><small>${C.experimentar.texto}</small></p>
    <div class="coc-mesa" aria-label="Mesa de experimentar">
      ${mesa.length ? mesa.map((k, i) => {
        const x = disp.find((d) => d.key === k);
        return html`<button type="button" class="coc-ficha" data-exp-quitar="${i}" title="Quitar">${C.tipos[x.tipo].icono} ${x.nombre} ✕</button>`;
      }) : html`<span class="muted">La mesa está vacía.</span>`}
    </div>
    <p>${t ? html`Técnica: <b>${t.icono} ${t.nombre}</b> (${t.horas} h)` : html`<span class="muted">Sin técnica: toca un puesto de la cocina.</span>`}</p>
    <button type="button" class="btn btn--gold btn--sm" data-experimentar ${razon ? 'disabled' : ''} title="${razon || 'Experimentar'}">🧪 Experimentar</button>
    ${razon ? html`<small class="coc-motivo">${razon}</small>` : ''}
    <h4 class="min-sub">Tus ingredientes</h4>
    ${disp.length ? html`<div class="coc-despensa-ing">${disp.map((x) => {
      const quedan = x.n - usadas(x.key);
      return html`<button type="button" class="coc-ficha ${x.unico ? 'coc-ficha--unico' : ''}" data-exp-poner="${x.key}" ${quedan > 0 && mesa.length < C.experimentar.max ? '' : 'disabled'}>${C.tipos[x.tipo].icono} ${x.nombre} <small>${quedan}</small></button>`;
    })}</div>` : html`<p class="muted">No tienes ingredientes: tráelos de Caza, Pesca, Ganadero, Agricultura o Recolector.</p>`}
  </section>`;
}

// ── Despensa ──────────────────────────────────────────────────────────────

function vistaDespensa(app) {
  const contenido = contenidoDe(app.state.character, OFICIO);
  const platos = Object.entries(contenido).map(([k, n]) => {
    const recurso = k.split('|')[0];
    const p = leerPlato(recurso);
    return p && n > 0 ? { recurso, n, p } : null;
  }).filter(Boolean).sort((a, b) => DEF.valorCp(b.recurso) - DEF.valorCp(a.recurso));
  return html`<section class="card">
    ${platos.length ? html`<ul class="coc-platos">${platos.map(({ recurso, n, p }) => {
      const rango = p.tipo === 'plato' ? p.rango : null;
      const efecto = p.tipo === 'unica' ? p.unica.texto : textoEfecto(p.receta.efecto, p.idx);
      return html`<li class="coc-plato ${p.tipo === 'unica' ? 'coc-plato--unica' : ''}">
        <span class="coc-plato__icono" aria-hidden="true">${p.tipo === 'unica' ? p.unica.icono : p.receta.icono}</span>
        <span class="coc-plato__txt"><b>${p.tipo === 'unica' ? p.unica.nombre : p.receta.nombre}</b> ${rango ? html`<b class="coc-rango coc-rango--${rango}">${rango}</b>` : html`<span class="badge badge--gold">Único</span>`} <small class="muted">× ${n} · ${formatCp(DEF.valorCp(recurso))} c/u</small><br><small>${efecto} · ${p.tipo === 'unica' ? '24 horas' : C.duracion[p.idx]}</small></span>
        <button type="button" class="btn btn--sm" data-comer="${recurso}">${p.tipo === 'plato' && esBebida(p.receta) ? '🍺 Beber' : '🍽️ Comer'}</button>
      </li>`;
    })}</ul>` : html`<p class="muted">Tu despensa está vacía: cocina algo.</p>`}
    <p class="muted"><small>Comer un plato lo convierte en tu <b>comida del día</b> y beber, en tu <b>bebida del día</b> (otro u otra la reemplaza). Para venderlo en la taberna o llevarlo como ración de viaje, abre la Despensa: <button type="button" class="btn btn--ghost btn--sm" data-ir-bolsa>🥘 Abrir la Despensa</button></small></p>
  </section>`;
}

// ── Mercado ───────────────────────────────────────────────────────────────

function vistaMercado(app, pj, est) {
  const { ctx } = app.state;
  const alquilada = est.alquiler?.cocina === ctx.dia;
  return html`<section class="card coc-mercado">
    <h4 class="min-sub">${C.cocinas.alquilada.icono} ${C.cocinas.alquilada.nombre}</h4>
    <p class="muted"><small>${C.cocinas.alquilada.texto}</small></p>
    <button type="button" class="btn btn--sm" data-alquilar="cocina" ${alquilada ? 'disabled' : ''}>${alquilada ? 'Alquilados hoy ✓' : `Alquilar hoy · ${formatCp(C.cocinas.alquilada.cpPorDia)}`}</button>
    <h4 class="min-sub">Utensilios</h4>
    <ul class="coc-utensilios">${Object.entries(C.utensilios).map(([id, u]) => {
      const tiene = est.utensilios?.[id];
      const hoy = pj.utensilios.has(id);
      return html`<li><span>${u.icono} <b>${u.nombre}</b> <small class="muted">${u.texto}</small></span>
        ${tiene ? html`<span class="badge badge--gold">Tuyo</span>` : html`
          <button type="button" class="btn btn--sm" data-comprar-ut="${id}">Comprar · ${formatCp(u.precioCp)}</button>
          <button type="button" class="btn btn--ghost btn--sm" data-alquilar="${id}" ${hoy ? 'disabled' : ''}>${hoy ? 'Lo tienes hoy ✓' : `Alquilar hoy · ${formatCp(u.alquilerCp)}`}</button>`}</li>`;
    })}</ul>
    <h4 class="min-sub">Bodega</h4>
    <p class="muted"><small>${C.recipientes.texto}</small></p>
    <ul class="coc-utensilios">${[['jarras', C.recipientes.jarras, '🏺'], ['agua', C.aguaTienda, '💧']].map(([id, cfg, icono]) => html`<li><span>${icono} <b>${cfg.nombre}</b> <small class="muted">tienes ${est[id] ?? 0}</small></span>
      <button type="button" class="btn btn--sm" data-lote="${id}">Comprar ${cfg.n} · ${formatCp(cfg.precioCp)}</button></li>`)}</ul>
    <h4 class="min-sub">Recetarios</h4>
    <ul class="coc-utensilios">${C.recetarios.map((r) => {
      const tiene = est.recetarios?.includes(r.id);
      const falta = pj.rango.indice < r.maestria;
      return html`<li><span>${r.icono} <b>${r.nombre}</b> <small class="muted">${r.recetas.map((id) => C.recetas.find((x) => x.id === id)?.nombre).join(', ')}${r.texto ? ` · ${r.texto}` : ''}</small></span>
        ${tiene ? html`<span class="badge badge--gold">Tuyo</span>` : html`<button type="button" class="btn btn--sm" data-recetario="${r.id}" ${falta ? 'disabled' : ''} title="${falta ? `Necesitas ser ${MAESTRIA[r.maestria]?.nombre ?? ''}` : ''}">${falta ? `🔒 Desde ${MAESTRIA[r.maestria]?.nombre ?? ''}` : `Comprar · ${formatCp(r.precioCp)}`}</button>`}</li>`;
    })}</ul>
  </section>`;
}

// ── Lateral ───────────────────────────────────────────────────────────────

function lateral(app, pj, est) {
  const d = pj.desglose;
  const comprados = Object.keys(est.utensilios ?? {});
  return html`
    <section class="card min-miner-card">
      <h3>🍲 ${pj.nombre}</h3>
      <div class="min-bonus"><b>${signo(pj.B)}</b><span>Bonificador de cocina<small>Sabiduría ${signo(d.sabiduria)}${d.competencia ? ` · competencia ${signo(d.competencia)}` : ''}${d.maestria ? ` · maestría ${signo(d.maestria)}` : ''}${d.cuchillos ? ` · cuchillos ${signo(d.cuchillos)}` : ''}</small></span></div>
      <dl class="ofi-dl">
        <dt>Recetas</dt><dd>${pj.recetas.length}</dd>
        <dt>Utensilios</dt><dd>${[...pj.utensilios].map((k) => C.utensilios[k]?.icono ?? (k === 'sarten' ? '🍳' : k === 'olla' ? '🍲' : '')).join(' ') || '—'}${comprados.length ? '' : html`<br><small class="muted">Ninguno comprado</small>`}</dd>
        <dt>Recipientes</dt><dd>${recipientesDisponibles(app.state.character).reduce((t, x) => t + x.n, 0)} <small class="muted">🏺</small></dd>
        <dt>Dinero</dt><dd>${formatCp(pj.dineroCp)}</dd>
      </dl>
      ${pj.competente ? '' : html`<p class="muted"><small>Con competencia en «Utensilios de cocinero» sumas tu BC.</small></p>`}
    </section>
    ${tarjetaMaestria(app, OFICIO, pj, C.especialidades)}
    ${tarjetaComprador(app, OFICIO, { compacta: true })}
    <p class="muted min-unit"><small>🍽️ ${C.unidad.nota}</small></p>`;
}

// ── Acciones ──────────────────────────────────────────────────────────────

function conectar(el, app, meta, { pj, est, cocina, sel }) {
  const { ctx, pjId, sheet } = app.state;
  const repintar = () => renderPantalla(el, app, meta);

  /** Paga y guarda un estado nuevo (sin horas). */
  async function pagarYGuardar(r) {
    if (r.error) return toast(r.error, { type: 'warning' });
    let c2 = guardarEstado(app.state.character, OFICIO, r.estado);
    if (r.gastoCp) {
      const p = pay(c2.equipment.coins, r.gastoCp);
      if (!p.ok) return toast('No te alcanza el dinero.', { type: 'warning' });
      c2 = { ...c2, equipment: { ...c2.equipment, coins: p.coins } };
    }
    await app.commit(c2, []);
    return toast(r.texto, { type: 'success' });
  }

  /** Saca de las bolsas lo gastado y aplica la recompensa. */
  async function aplicar(r, { modo, titulo }) {
    const j = app.horasHoy();
    let c1 = app.state.character;
    let estado = { ...est, tiradas: (est.tiradas ?? 0) + 1 };
    for (const g of r.gasta) {
      // 2.33: el agua y las jarras del Mercado se guardan en la cocina, no en una bolsa.
      if (g.oficio === 'tienda') {
        const campo = g.recurso === 'agua' ? 'agua' : 'jarras';
        estado = { ...estado, [campo]: Math.max(0, (estado[campo] ?? 0) - g.n) };
      } else c1 = tirarDeBolsa(c1, { oficio: g.oficio, recurso: g.recurso, calidad: g.calidad, n: g.n }).character;
    }
    if (r.descubre) estado = { ...estado, recetas: [...estado.recetas, r.descubre] };
    estado = anotar(estado, ctx.dia, r.log);
    const cans = cansancio({ pj, seed: `${pjId}:${ctx.dia}:coc`, desde: j.horas, hasta: j.horas + r.horas, agotado: j.agotado });
    const rec = aplicarRecompensa(c1, {
      oficio: OFICIO, def: DEF, rangoExtra: pj.rangoExtra, modo, titulo, lugar: C.cocinas[cocina].nombre,
      lotes: r.lotes, xp: r.xp, dano: 0, gastoCp: 0, horas: r.horas, horasInicio: j.horas, dia: ctx.dia, agotado: cans.agotado,
      estado, hpMax: sheet.hp.max, inspUsada: r.inspUsada, notas: r.log,
    });
    await app.commit(rec.character, rec.events);
    app.sincronizarFranja();
    if (cans.agotado && !j.agotado) toast('😩 Llevas demasiadas horas: quedas agotado (desventaja hasta mañana).', { type: 'warning' });
    const ir = await mostrarRecompensa({
      resumen: rec.resumen, def: DEF, oficio: meta, titulo, subtitulo: r.log, tono: r.arruinado ? 'malo' : 'bueno',
      tirada: r.tirada, tiradaTitulo: 'Tirada de cocina',
    });
    return trasRecompensa(app, OFICIO, ir, rec.resumen);
  }

  const semilla = () => `${pjId}:${ctx.dia}:${est.tiradas ?? 0}`;

  async function hacerReceta(id) {
    const r = cocinar({ character: app.state.character, pj, recetaId: id, cocinaId: cocina, elegidos: app.ui[`cocIng-${id}`] ?? {}, seed: semilla() });
    if (r.error) return toast(r.error, { type: 'warning' });
    const b = bloqueo(app, pj, r.horas);
    if (b) return toast(b, { type: 'warning' });
    return aplicar(r, { modo: 'cocinar', titulo: C.recetas.find((x) => x.id === id).nombre });
  }

  async function hacerExperimento() {
    const keys = app.ui.cocExp ?? [];
    const r = experimentar({ character: app.state.character, pj, tecnicaId: sel, cocinaId: cocina, keys, seed: semilla() });
    if (r.error) return toast(r.error, { type: 'warning' });
    const b = bloqueo(app, pj, r.horas);
    if (b) return toast(b, { type: 'warning' });
    app.ui.cocExp = [];
    return aplicar(r, { modo: 'experimentar', titulo: r.descubre ? 'Receta descubierta' : r.unica ? 'Un plato Único' : 'Experimento' });
  }

  async function comerPlato(recurso) {
    const r = comer(recurso, { dia: ctx.dia, hora: horaActual(app), seed: `${pjId}:${ctx.dia}:${est.tiradas ?? 0}:comer` });
    if (r.error) return toast(r.error, { type: 'warning' });
    const t = tirarDeBolsa(app.state.character, { oficio: OFICIO, recurso, calidad: 'comun', n: 1 });
    if (t.n !== 1) return toast('Ese plato ya no está en la despensa.', { type: 'warning' });
    const c2 = guardarEstado(t.character, OFICIO, anotar({ ...est, [r.slot]: r.comida }, ctx.dia, r.slot === 'bebida' ? `🍺 Bebes ${r.comida.nombre.toLowerCase()}.` : `🍽️ Comes ${r.comida.nombre.toLowerCase()}.`));
    const max = sheet.hp?.max ?? 0;
    const combat = { ...c2.combat };
    if (r.pgTemp) combat.tempHp = Math.max(Number(combat.tempHp) || 0, r.pgTemp);
    if (r.cura) combat.currentHp = Math.min(max, (combat.currentHp ?? max) + r.cura);
    await app.commit({ ...c2, combat }, [{ kind: 'oficio', text: `🍽️ ${r.texto}`.slice(0, 480), visibility: 'privado', data: { oficio: OFICIO, modo: 'comer' } }]);
    return toast(r.texto, { type: 'success', duration: 8000 });
  }

  function elegirTecnica(id) {
    app.ui.cocTec = app.ui.cocTec === id ? '' : id;
    if (app.ui.cocSeccion !== 'experimentar') app.ui.cocSeccion = 'recetas';
    repintar();
  }

  el.onclick = async (ev) => {
    const t = ev.target;
    const est0 = t.closest('.coc-est')?.dataset.tecnica;
    if (est0) return elegirTecnica(est0);
    if (t.closest('[data-tecnica-todas]')) { app.ui.cocTec = ''; return repintar(); }
    const coc = t.closest('[data-cocina]')?.dataset.cocina;
    if (coc) {
      if (pj.cocinas.includes(coc)) { app.ui.cocCocina = coc; return repintar(); }
      if (coc === 'alquilada') {
        app.ui.cocCocina = coc;
        return bloquear(el, () => pagarYGuardar(alquilarCocina(est, { dia: ctx.dia, dineroCp: pj.dineroCp })), 'No se pudo alquilar.');
      }
      return toast(motivoTecnica('hervir', coc, pj), { type: 'info' });
    }
    const secc = t.closest('[data-seccion]')?.dataset.seccion;
    if (secc) { app.ui.cocSeccion = secc; return repintar(); }
    const rec = t.closest('[data-cocinar]')?.dataset.cocinar;
    if (rec) return bloquear(el, () => hacerReceta(rec), 'Algo salió mal en la cocina.');
    const poner = t.closest('[data-exp-poner]')?.dataset.expPoner;
    if (poner) { app.ui.cocExp = [...(app.ui.cocExp ?? []), poner].slice(0, C.experimentar.max); return repintar(); }
    const quitar = t.closest('[data-exp-quitar]')?.dataset.expQuitar;
    if (quitar !== undefined) { app.ui.cocExp = (app.ui.cocExp ?? []).filter((_, i) => i !== Number(quitar)); return repintar(); }
    if (t.closest('[data-experimentar]')) return bloquear(el, hacerExperimento, 'Algo salió mal en la cocina.');
    const plato = t.closest('[data-comer]')?.dataset.comer;
    if (plato) return bloquear(el, () => comerPlato(plato), 'No se pudo comer.');
    if (t.closest('[data-ir-bolsa]')) return app.irA({ tab: 'bolsas', bolsa: OFICIO });
    const alq = t.closest('[data-alquilar]')?.dataset.alquilar;
    if (alq) {
      return bloquear(el, () => pagarYGuardar(alq === 'cocina' ? alquilarCocina(est, { dia: ctx.dia, dineroCp: pj.dineroCp }) : alquilarUtensilio(est, alq, { dia: ctx.dia, dineroCp: pj.dineroCp })), 'No se pudo alquilar.');
    }
    const ut = t.closest('[data-comprar-ut]')?.dataset.comprarUt;
    if (ut) return bloquear(el, () => pagarYGuardar(comprarUtensilio(est, ut, { dineroCp: pj.dineroCp })), 'No se pudo comprar.');
    const lote = t.closest('[data-lote]')?.dataset.lote;
    if (lote) return bloquear(el, () => pagarYGuardar(comprarLote(est, lote, { dineroCp: pj.dineroCp })), 'No se pudo comprar.');
    const libro = t.closest('[data-recetario]')?.dataset.recetario;
    if (libro) return bloquear(el, () => pagarYGuardar(comprarRecetario(est, libro, { dineroCp: pj.dineroCp, rangoIndice: pj.rango.indice })), 'No se pudo comprar.');
    const esp = t.closest('[data-especialidad]')?.dataset.especialidad;
    if (esp) return especialidadUI(app, OFICIO, meta, C.especialidades, esp, pj.rangoExtra);
    if (t.closest('[data-inspiracion]')) return inspiracionUI(app);
    if (t.closest('[data-a]')?.dataset.a === 'volver-lobby') return app.irA({ oficio: null });
    return undefined;
  };
  // Los puestos de la escena también se eligen con el teclado.
  el.onkeydown = (ev) => {
    const est0 = ev.target.closest?.('.coc-est')?.dataset.tecnica;
    if (est0 && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); elegirTecnica(est0); }
  };
  el.onchange = (ev) => {
    const s = ev.target.closest('[data-ing-receta]');
    if (!s) return;
    const k = `cocIng-${s.dataset.ingReceta}`;
    app.ui[k] = { ...(app.ui[k] ?? {}), [s.dataset.slot]: s.value };
    repintar();
  };
  el.oninput = null;
}
