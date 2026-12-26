// 👻 Día Fantasma (AgSt 2.43): sólo el DM. Un trabajador autónomo hace N días
// de un oficio con sus reglas reales (domain/alianzas/dia-fantasma.js) y, tras
// revisar el resultado, el DM lo entrega en un inventario de una Alianza.
//
// Nada entra antes de confirmar. La entrega lleva el requestId de la
// simulación: tocar «Confirmar» dos veces o reintentar no la duplica, y el
// servidor vuelve a comprobar que quien entrega es el DM.

import { html, raw, setHtml, formatDate } from '../ui/dom.js';
import { toast, confirmDialog } from '../ui/feedback.js';
import { nuevoRequestId } from '../domain/alianzas/movimientos.js';
import { CONTENEDORES } from '../domain/alianzas/casillas.js';
import { textoClan } from '../domain/clanes.js';

const BANDA = {
  incidente: { icon: '💥', label: 'Incidente', cls: 'is-bad' },
  grave: { icon: '⚠️', label: 'Mal día', cls: 'is-bad' },
  fallo: { icon: '➖', label: 'Flojo', cls: 'is-low' },
  exito: { icon: '✔️', label: 'Buen día', cls: 'is-ok' },
  fina: { icon: '✨', label: 'Muy buen día', cls: 'is-good' },
  hallazgo: { icon: '💎', label: 'Hallazgo', cls: 'is-great' },
};
const CALIDAD = { pobre: 'Pobre', comun: 'Común', fina: 'Fina', excepcional: 'Excepcional' };
const POR_CASILLA = 100; // materiales: pilas de ×100 (agarias.slot_rule)

let motorPromise = null;
const motor = () => (motorPromise ??= import('../domain/alianzas/dia-fantasma.js'));

export function createFantasmaPanel({ id, alianzas, store, money, isDm }) {
  const st = {
    oficio: null, actividad: null, dias: 7, horas: 8, experiencia: 'oficial',
    allianceId: null, containerId: null,
    sim: null, requestId: null, busy: false, error: null, hecho: null,
    historial: null,
    // 2.50: calculadora de experiencia (independiente de la entrega).
    calc: { oficio: null, actividad: null, dias: 7, horas: 8, xp: 0 },
  };
  let root = null;
  let m = null;

  const data = () => store.data ?? { alliances: [], containers: [] };
  const alianzasDe = () => data().alliances;
  const inventarios = (aid) => data().containers.filter((c) => c.allianceId === aid);
  const libres = (c) => Math.max(0, (c.slotsItems ?? 0) - (c.used?.objeto ?? 0));
  const aceptaMat = (c) => !c.accepts || c.accepts.includes('material');

  function asegurarSeleccion() {
    const ofs = m?.oficiosFantasma() ?? [];
    if (!ofs.some((o) => o.id === st.oficio)) st.oficio = ofs[0]?.id ?? null;
    const of = ofs.find((o) => o.id === st.oficio);
    if (of && !of.actividades.some((a) => a.id === st.actividad)) st.actividad = of.actividades[0]?.id ?? null;
    if (!alianzasDe().some((a) => a.allianceId === st.allianceId)) st.allianceId = alianzasDe()[0]?.allianceId ?? null;
    const invs = inventarios(st.allianceId);
    if (!invs.some((c) => c.containerId === st.containerId)) st.containerId = (invs.find(aceptaMat) ?? invs[0])?.containerId ?? null;
  }

  /** Casillas de objetos que harían falta (cada material: pilas de 100, sumando a lo que ya hay). */
  function casillasNecesarias(sim, c) {
    if (!sim || !c) return 0;
    let n = 0;
    for (const l of sim.lotes) {
      const ya = (c.stacks ?? []).find((s) => s.item?.ref === l.ref);
      const antes = ya ? Math.ceil(ya.qty / POR_CASILLA) : 0;
      n += Math.ceil(((ya?.qty ?? 0) + l.n) / POR_CASILLA) - antes;
    }
    return n;
  }

  async function cargarHistorial() {
    if (!st.allianceId) { st.historial = []; return; }
    try {
      const rows = await alianzas.ledger(id, { allianceId: st.allianceId, limit: 100 });
      st.historial = (rows ?? []).filter((r) => r.action === 'dia_fantasma').slice(0, 8);
    } catch {
      st.historial = [];
    }
    paint();
  }

  function simular() {
    st.error = null;
    st.hecho = null;
    const r = m.simular({ oficio: st.oficio, actividad: st.actividad, dias: st.dias, horas: st.horas, experiencia: st.experiencia, semilla: Math.floor(Math.random() * 1e9) + 1 });
    if (r.error) { st.error = r.error; st.sim = null; } else { st.sim = r; st.requestId = nuevoRequestId(); }
    paint();
  }

  async function confirmar() {
    const a = alianzasDe().find((x) => x.allianceId === st.allianceId);
    const c = inventarios(st.allianceId).find((x) => x.containerId === st.containerId);
    // Un segundo toque (mientras se confirma o se entrega) no hace nada.
    if (!st.sim || !a || !c || st.busy) return;
    st.busy = true;
    const ofNombre = m.oficiosFantasma().find((o) => o.id === st.oficio)?.nombre ?? st.oficio;
    const ok = await confirmDialog({
      title: 'Confirmar la entrega',
      message: `Entrarán ${st.sim.unidades} unidades (${st.sim.lotes.length} materiales) de ${ofNombre} en «${c.name}» de «${a.name}». Quedará en su registro.`,
      confirmLabel: 'Entregar',
    });
    if (!ok) { st.busy = false; return; }
    paint();
    try {
      const res = await alianzas.entregarFantasma(id, {
        requestId: st.requestId, containerId: c.containerId, oficio: st.oficio, dias: st.sim.dias,
        lines: m.lineasEntrega(st.sim),
        detalle: { oficioNombre: ofNombre, actividad: st.sim.actividad, experiencia: st.sim.experiencia, horas: st.sim.horas, semilla: st.sim.semilla, valorCp: st.sim.valorCp },
      });
      st.hecho = { unidades: res?.units ?? st.sim.unidades, alianza: a.name, inventario: c.name };
      st.sim = null;
      st.requestId = null;
      toast(`Entregado en «${c.name}».`, { type: 'success' });
      await store.load();
      await cargarHistorial();
    } catch (err) {
      st.error = err?.userMessage ?? 'No se pudo entregar.';
      toast(st.error, { type: 'error' });
    }
    st.busy = false;
    paint();
  }

  function resultados() {
    const s = st.sim;
    if (!s) return '';
    const c = inventarios(st.allianceId).find((x) => x.containerId === st.containerId);
    const necesita = casillasNecesarias(s, c);
    const cabe = c && aceptaMat(c) && necesita <= libres(c);
    return html`<section class="card fx-result" aria-live="polite">
      <header class="fx-result__head">
        <h3 class="al-h3">📋 Resultado de la simulación</h3>
        <p class="small muted">${s.dias} día${s.dias === 1 ? '' : 's'} · ${s.horas} h por día · trabajador ${s.experiencia} · ${s.herramienta ?? 'herramienta improvisada'}</p>
      </header>
      <div class="fx-stats">
        <div class="fx-stat"><span class="fx-stat__v">${s.unidades}</span><span class="fx-stat__l">unidades</span></div>
        <div class="fx-stat"><span class="fx-stat__v">${money(s.valorCp)}</span><span class="fx-stat__l">valor de tasación</span></div>
        <div class="fx-stat"><span class="fx-stat__v">${s.lotes.length}</span><span class="fx-stat__l">materiales</span></div>
        <div class="fx-stat ${s.incidentes ? 'is-bad' : ''}"><span class="fx-stat__v">${s.incidentes}</span><span class="fx-stat__l">incidentes</span></div>
        <div class="fx-stat ${s.hallazgos ? 'is-great' : ''}"><span class="fx-stat__v">${s.hallazgos}</span><span class="fx-stat__l">hallazgos</span></div>
        <div class="fx-stat is-xp" title="La experiencia del oficio que daría a un PJ trabajar esos días"><span class="fx-stat__v">✨ ${s.xp}</span><span class="fx-stat__l">XP del oficio</span></div>
        ${s.roturas ? html`<div class="fx-stat is-bad"><span class="fx-stat__v">${s.roturas}</span><span class="fx-stat__l">herramienta rota</span></div>` : ''}
      </div>
      <ol class="fx-days" aria-label="Día por día">${s.porDia.map((d) => html`<li class="fx-day ${BANDA[d.banda]?.cls ?? ''}" title="Día ${d.dia}: ${BANDA[d.banda]?.label ?? d.banda} · ${d.unidades} u.">
        <span class="fx-day__n">${d.dia}</span><span aria-hidden="true">${BANDA[d.banda]?.icon ?? '·'}</span><span class="fx-day__u">${d.unidades}</span></li>`)}</ol>
      <div class="fx-table-wrap"><table class="fx-table">
        <thead><tr><th scope="col">Material</th><th scope="col">Calidad</th><th scope="col" class="num">Cantidad</th><th scope="col" class="num">Valor</th></tr></thead>
        <tbody>${s.lotes.map((l) => html`<tr><td>🪨 ${l.nombre}</td><td><span class="fx-cal fx-cal--${l.calidad}">${CALIDAD[l.calidad] ?? l.calidad}</span></td>
          <td class="num">×${l.n}</td><td class="num">${money(l.n * l.unitCp)}</td></tr>`)}</tbody>
      </table></div>
      <p class="small ${cabe ? 'muted' : 'fx-warn'}">${!c ? 'Elige un inventario de destino.'
        : !aceptaMat(c) ? `«${c.name}» no admite materiales: elige otro inventario.`
          : `Ocupará ${necesita} casilla${necesita === 1 ? '' : 's'} de objetos; «${c.name}» tiene ${libres(c)} libre${libres(c) === 1 ? '' : 's'}.${cabe ? '' : ' No cabe: libera sitio, elige otro inventario o simula menos días.'}`}</p>
      <div class="row fx-actions">
        <button type="button" class="btn btn--gold" data-fx="confirmar" ${!cabe || st.busy ? raw('disabled') : ''}>${st.busy ? 'Entregando…' : '✔ Confirmar entrega'}</button>
        <button type="button" class="btn btn--ghost" data-fx="simular">🎲 Simular de nuevo</button>
        <button type="button" class="btn btn--ghost" data-fx="descartar">Descartar</button>
      </div>
    </section>`;
  }

  /** 2.50: 🧮 cuánta experiencia del oficio dan X días (para dársela a un PJ). */
  function calculadora(ofs) {
    const k = st.calc;
    if (!ofs.some((o) => o.id === k.oficio)) k.oficio = ofs[0]?.id ?? null;
    const of = ofs.find((o) => o.id === k.oficio);
    if (of && !of.actividades.some((a) => a.id === k.actividad)) k.actividad = of.actividades[0]?.id ?? null;
    const r = of && k.actividad ? m.calcularXp({ oficio: k.oficio, actividad: k.actividad, dias: k.dias, horas: k.horas, xpInicial: k.xp }) : null;
    const sel = (v, cur) => (v === cur ? raw('selected') : '');
    return html`<section class="card fx-calc">
      <h3 class="al-h3">🧮 Calculadora de experiencia</h3>
      <p class="small muted">Cuánta experiencia del oficio ganaría un PJ trabajando esos días (la de las jornadas, sin contar la suerte). Para dársela, usa «⚒️ XP de oficios» en las Herramientas rápidas del DM.</p>
      <div class="fx-form">
        <label class="field"><span class="field__label">Oficio</span>
          <select class="select" data-fx-c="oficio">${ofs.map((o) => html`<option value="${o.id}" ${sel(o.id, k.oficio)}>${o.icono} ${o.nombre}</option>`)}</select></label>
        <label class="field"><span class="field__label">Dónde trabaja</span>
          <select class="select" data-fx-c="actividad">${(of?.actividades ?? []).map((a) => html`<option value="${a.id}" ${sel(a.id, k.actividad)}>${a.nombre}</option>`)}</select></label>
        <label class="field"><span class="field__label">Días</span>
          <input class="input" type="number" min="1" max="${m.DIAS_MAX}" value="${k.dias}" data-fx-c="dias" inputmode="numeric"></label>
        <label class="field"><span class="field__label">Horas por día</span>
          <input class="input" type="number" min="1" max="8" value="${k.horas}" data-fx-c="horas" inputmode="numeric"></label>
        <label class="field"><span class="field__label">XP que ya tiene (opcional)</span>
          <input class="input" type="number" min="0" max="1000000" step="10" value="${k.xp}" data-fx-c="xp" inputmode="numeric"></label>
      </div>
      ${r?.error ? html`<p class="small fx-warn">${r.error}</p>` : r ? html`<div class="fx-stats">
        <div class="fx-stat is-xp"><span class="fx-stat__v">✨ ${r.xp}</span><span class="fx-stat__l">XP en ${r.dias} día${r.dias === 1 ? '' : 's'}</span></div>
        <div class="fx-stat"><span class="fx-stat__v">${r.porDia}</span><span class="fx-stat__l">XP por día</span></div>
        <div class="fx-stat fx-stat--ancho ${r.sube ? 'is-great' : ''}"><span class="fx-stat__v">${r.antes.nombre} → ${r.despues.nombre}</span><span class="fx-stat__l">${r.despues.xp} XP en total${r.despues.siguiente ? ` · faltan ${r.despues.siguiente.xp - r.despues.xp} para ${r.despues.siguiente.nombre}` : ''}</span></div>
      </div>` : ''}
    </section>`;
  }

  function paint() {
    if (!root) return;
    if (!isDm()) { setHtml(root, html`<p class="callout">El Día Fantasma es sólo para el DM.</p>`); return; }
    if (!m) { setHtml(root, html`<div class="loading" role="status"><span class="spinner"></span> Preparando los oficios…</div>`); return; }
    asegurarSeleccion();
    const ofs = m.oficiosFantasma();
    const of = ofs.find((o) => o.id === st.oficio);
    const invs = inventarios(st.allianceId);
    const sel = (v, cur) => (v === cur ? raw('selected') : '');
    setHtml(root, html`<section class="card fx-panel">
      <header class="fx-hero">
        <span class="fx-hero__icon" aria-hidden="true">👻</span>
        <div><h2 class="al-name">Día Fantasma</h2>
          <p class="small muted">Un trabajador autónomo hace el oficio por ti durante los días que elijas, con las mismas tiradas, zonas, calidades, incidentes y desgaste de herramienta que los Oficios. Revisas el resultado y decides si entra en el Clan.</p></div>
      </header>
      ${!alianzasDe().length ? html`<div class="al-emptybox"><span aria-hidden="true">🛡️</span><p>Primero crea un Clan: el Día Fantasma entrega en sus inventarios.</p></div>` : html`
      <form class="fx-form" data-fx-form>
        <label class="field"><span class="field__label">Oficio</span>
          <select class="select" data-fx-f="oficio">${ofs.map((o) => html`<option value="${o.id}" ${sel(o.id, st.oficio)}>${o.icono} ${o.nombre}</option>`)}</select></label>
        <label class="field"><span class="field__label">Dónde trabaja</span>
          <select class="select" data-fx-f="actividad">${(of?.actividades ?? []).map((a) => html`<option value="${a.id}" ${sel(a.id, st.actividad)}>${a.nombre}</option>`)}</select></label>
        <label class="field"><span class="field__label">Días</span>
          <input class="input" type="number" min="1" max="${m.DIAS_MAX}" value="${st.dias}" data-fx-f="dias" inputmode="numeric"></label>
        <label class="field"><span class="field__label">Horas por día</span>
          <input class="input" type="number" min="1" max="8" value="${st.horas}" data-fx-f="horas" inputmode="numeric"></label>
        <fieldset class="field fx-exp"><legend class="field__label">Trabajador</legend>
          <div class="chips">${m.TRABAJADORES.map((t) => html`<button type="button" class="chip-toggle ${st.experiencia === t.id ? 'is-on' : ''}" aria-pressed="${st.experiencia === t.id}" data-fx="exp" data-v="${t.id}" title="${t.texto}">${t.label}</button>`)}</div>
          <span class="small muted">${m.TRABAJADORES.find((t) => t.id === st.experiencia)?.texto ?? ''}</span></fieldset>
        <label class="field"><span class="field__label">Clan que recibe</span>
          <select class="select" data-fx-f="allianceId">${alianzasDe().map((a) => html`<option value="${a.allianceId}" ${sel(a.allianceId, st.allianceId)}>${a.emblem?.icon ?? '🛡️'} ${a.name}</option>`)}</select></label>
        <label class="field"><span class="field__label">Inventario</span>
          ${invs.length ? html`<select class="select" data-fx-f="containerId">${invs.map((c) => html`<option value="${c.containerId}" ${sel(c.containerId, st.containerId)}>${CONTENEDORES[c.kind]?.icon ?? '🧺'} ${c.name} · ${libres(c)} libres${aceptaMat(c) ? '' : ' · no admite materiales'}</option>`)}</select>`
            : html`<span class="small fx-warn">Este Clan no tiene inventarios: créale uno en su sección «Inventarios».</span>`}</label>
        <div class="fx-go"><button type="button" class="btn btn--primary" data-fx="simular" ${of && st.actividad ? '' : raw('disabled')}>▶ Simular ${st.dias} día${st.dias === 1 ? '' : 's'}</button></div>
      </form>
      <p class="small muted">Oficios con jornada automática: ${ofs.map((o) => `${o.icono} ${o.nombre}`).join(' · ')}. La Caza, la Investigación y los de fabricación necesitan decisiones o insumos y no se simulan. La experiencia del trabajador (nivel, atributos, rango y herramienta) es una estimación propia.</p>`}
      ${st.error ? html`<p class="callout callout--warning">${st.error}</p>` : ''}
      ${st.hecho ? html`<p class="callout callout--success">✔ Entraron ${st.hecho.unidades} unidades en «${st.hecho.inventario}» de «${st.hecho.alianza}». Quedó en su registro.</p>` : ''}
    </section>
    ${resultados()}
    ${calculadora(ofs)}
    <section class="card fx-history">
      <h3 class="al-h3">🗂️ Últimas entregas${st.allianceId ? ` a «${alianzasDe().find((a) => a.allianceId === st.allianceId)?.name ?? ''}»` : ''}</h3>
      ${st.historial == null ? html`<p class="small muted">Cargando…</p>`
        : st.historial.length ? html`<ul class="al-feed" role="list">${st.historial.map((r) => html`<li><span class="muted small">${r.day != null ? `Día ${r.day} · ` : ''}${formatDate(r.at)}</span> — ${textoClan(r.text)}</li>`)}</ul>`
          : html`<p class="small muted">Todavía no hubo entregas del Día Fantasma.</p>`}
    </section>`);
  }

  function onClick(e) {
    const b = e.target.closest('[data-fx]');
    if (!b || !root.contains(b)) return;
    if (b.dataset.fx === 'simular') simular();
    else if (b.dataset.fx === 'confirmar') confirmar();
    else if (b.dataset.fx === 'descartar') { st.sim = null; st.requestId = null; paint(); }
    else if (b.dataset.fx === 'exp') { st.experiencia = b.dataset.v; st.sim = null; paint(); }
  }

  function onChange(e) {
    const k = e.target.dataset?.fxC;
    if (k) {
      const v = e.target.value;
      if (k === 'dias') st.calc.dias = Math.max(1, Math.min(m.DIAS_MAX, Math.trunc(Number(v)) || 1));
      else if (k === 'horas') st.calc.horas = Math.max(1, Math.min(8, Math.trunc(Number(v)) || 8));
      else if (k === 'xp') st.calc.xp = Math.max(0, Math.min(1_000_000, Math.trunc(Number(v)) || 0));
      else st.calc[k] = v;
      paint();
      return;
    }
    const f = e.target.dataset?.fxF;
    if (!f) return;
    const v = e.target.value;
    if (f === 'dias') st.dias = Math.max(1, Math.min(m.DIAS_MAX, Math.trunc(Number(v)) || 1));
    else if (f === 'horas') st.horas = Math.max(1, Math.min(8, Math.trunc(Number(v)) || 8));
    else st[f] = v;
    // Cambiar qué se simula invalida el resultado; cambiar el destino, no.
    if (['oficio', 'actividad', 'dias', 'horas'].includes(f)) { st.sim = null; st.requestId = null; }
    if (f === 'allianceId') { st.containerId = null; st.historial = null; cargarHistorial(); }
    paint();
  }

  return {
    async mount(el) {
      root = el;
      el.addEventListener('click', onClick);
      el.addEventListener('change', onChange);
      paint();
      if (!m) { m = await motor(); paint(); }
      if (st.historial == null) cargarHistorial();
    },
    paint,
  };
}
