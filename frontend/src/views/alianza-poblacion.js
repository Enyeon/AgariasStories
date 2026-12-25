// Población y acontecimientos de una Alianza (AgSt 1.72, Fase 6): secciones de la
// tarjeta de la Alianza, la bandeja del DM y sus diálogos. Las acciones las maneja
// el panel (campaign-alianzas.js) con data-al="…".

import { html, raw, setHtml } from '../ui/dom.js';
import { openDialog } from '../ui/feedback.js';
import { shortName } from '../domain/names.js';
import { tipoTrabajo, rindeAlDia, JORNADAS_ALIANZA } from '../domain/alianzas/trabajo.js';
import {
    OFICIOS, EXPERIENCIAS, REPUTACIONES, REPUTACION_LABEL, TIPOS, RESULTADOS, POBLACION, salarioDe, rangoProduccion, balanceMes,
    cupos, candidato, modoPoblacion, puedeResolver, eventoTirado, textoEfecto,
} from '../domain/alianzas/poblacion.js';

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

/** Una persona de la lista. */
function personRow(a, p, { canDismiss, isDm, money, canShift = false, day = 0 }) {
    const of = OFICIOS[p.oficio];
    const r = rangoProduccion(p);
    // 2.76: los recolectores y constructores trabajan solos cada día.
    const trabajo = ['recluta', 'contratado'].includes(p.kind) ? tipoTrabajo(p.oficio) : null;
    let detail;
    if (p.kind === 'habitante') detail = plural(p.count, 'persona', 'personas');
    else if (p.kind === 'pnj') detail = [p.funcion, p.guardian ? '🛡️ Guardián' : null, p.ref ? `📖 ${p.ref}` : null, p.salaryCp ? `${money(p.salaryCp)}/mes` : null].filter(Boolean).join(' · ');
    else detail = `${of ? `${of.icon} ${of.label}` : p.oficio} · ${EXPERIENCIAS[p.exp] ?? p.exp} · ${money(p.salaryCp)}/mes${r.max ? ` · produce ${money(r.min)}–${money(r.max)}` : ''}${trabajo === 'recursos' ? ` · materiales por ~${money(rindeAlDia(p))}/día` : ''}${trabajo === 'obras' ? ' · adelanta las obras' : ''}${trabajo && p.tiredUntil >= day ? ' · 😮‍💨 cansado (hoy 4 h)' : ''}`;
    return html`<li class="pop-row">
      <span class="pop-row__name" title="${p.name}">${TIPOS[p.kind]?.icon ?? '👤'} ${shortName(p.name, 36)}</span>
      <small class="muted">${detail}</small>
      ${trabajo ? html`<select class="select select--sm" data-al-jornada="${a.allianceId}" data-p="${p.personId}" aria-label="Jornada de ${p.name}" ${canShift ? '' : raw('disabled title="La cambia el DM, el Líder o la administración"')}>${Object.entries(JORNADAS_ALIANZA).map(([h, t]) => html`<option value="${h}" ${Number(h) === (p.jornada ?? 8) ? raw('selected') : ''}>${t}</option>`)}</select>` : ''}
      ${p.kind === 'pnj' && isDm ? html`<button type="button" class="btn btn--ghost btn--sm" data-al="npc-edit" data-a="${a.allianceId}" data-p="${p.personId}">✏️</button>` : ''}
      ${p.kind !== 'habitante' && (p.kind === 'pnj' ? isDm : canDismiss) ? html`<button type="button" class="btn btn--ghost btn--sm" data-al="dismiss" data-a="${a.allianceId}" data-p="${p.personId}">${p.kind === 'pnj' ? 'Quitar' : 'Despedir'}</button>` : ''}
    </li>`;
}

/** Sección «🏘️ Población». `info`: lo que devuelve el servidor para esta Alianza. */
export function poblacionSection(a, info, { isDm, actingPc, money, open }) {
    if (!info) return '';
    const modo = modoPoblacion(a, actingPc, { esDm: isDm });
    const b = balanceMes(info);
    const c = cupos(a.level, info.people);
    // 2.53: reclutas y contratados tienen su propia sección («🧑‍🔧 Reclutas»).
    const groups = ['habitante', 'pnj'].map((k) => [k, info.people.filter((p) => p.kind === k)]).filter(([, l]) => l.length);
    const free = Math.max(0, info.capacity - info.occupants);
    return html`<details class="al-section" id="al-pop-${a.allianceId}" data-al-open="pop:${a.allianceId}" ${open ? raw('open') : ''}>
      <summary>🏘️ Población (${info.occupants}/${info.capacity})</summary>
      <p class="row">
        ${isDm ? html`<label class="small">Reputación <select class="select select--sm" data-al-rep="${a.allianceId}">${REPUTACIONES.map((r) => html`<option value="${r}" ${r === info.reputation ? raw('selected') : ''}>${REPUTACION_LABEL[r]}</option>`)}</select></label>`
          : html`<span class="badge" title="Decide los impuestos y si llegan familias">⭐ Reputación ${REPUTACION_LABEL[info.reputation] ?? info.reputation}</span>`}
        <span class="badge" title="Viviendas libres (casas, viviendas, Sede…)">🛏️ ${plural(free, 'plaza libre', 'plazas libres')}</span>
        <span class="badge">🛡️ Guardianes ${c.guardianes.usados}/${c.guardianes.max}</span>
        ${info.debtCp ? html`<span class="badge badge--warning" title="Se paga primero con lo que entre cada mes">💸 Deuda ${money(info.debtCp)}</span>` : ''}
      </p>
      <p class="small">Cada mes (30 días): impuestos ${money(b.impuestos)} · producción ${money(b.prodMin)}–${money(b.prodMax)} · salarios ${money(b.salarios)} →
        <strong>${b.netoMin === b.netoMax ? money(b.netoMin) : `${money(b.netoMin)} a ${money(b.netoMax)}`}</strong>${info.peopleDay != null ? html` <span class="muted">(próximas cuentas: día ${info.peopleDay + POBLACION.mes})</span>` : ''}</p>
      ${groups.length ? groups.map(([k, l]) => html`<h4 class="pop-h4">${TIPOS[k].icon} ${TIPOS[k].label} (${l.reduce((s, p) => s + p.count, 0)})</h4>
        <ul class="pop-list" role="list">${l.map((p) => personRow(a, p, { canDismiss: Boolean(modo), isDm, money }))}</ul>`)
        : html`<p class="small muted">${info.capacity ? 'Todavía no vive nadie. Cuando haya plazas libres llegarán familias.' : 'Sin viviendas: construye una Casa, una Vivienda o la Sede en un terreno de la Alianza.'}</p>`}
      ${isDm ? html`<div class="row"><button type="button" class="btn btn--ghost btn--sm" data-al="npc-new" data-a="${a.allianceId}">＋ PNJ</button></div>` : ''}
      <p class="small muted">Habitantes: pagan impuestos según la reputación. Los reclutas y contratados están en su propia sección.</p>
    </details>`;
}

/** Sección «🧑‍🔧 Reclutas» (2.53): reclutas y contratados, con sus cupos y botones. */
export function reclutasSection(a, info, { isDm, actingPc, money, open, day = 0 }) {
    if (!info) return '';
    const modo = modoPoblacion(a, actingPc, { esDm: isDm });
    const yo = (a?.members ?? []).find((x) => x.pcId === actingPc);
    const canShift = isDm || yo?.role === 'lider' || yo?.role === 'admin';
    const c = cupos(a.level, info.people);
    const groups = ['recluta', 'contratado'].map((k) => [k, info.people.filter((p) => p.kind === k)]).filter(([, l]) => l.length);
    const salarios = info.people.filter((p) => p.kind === 'recluta' || p.kind === 'contratado').reduce((t, p) => t + (p.salaryCp ?? 0), 0);
    const free = Math.max(0, info.capacity - info.occupants);
    return html`<details class="al-section" id="al-rec-${a.allianceId}" data-al-open="rec:${a.allianceId}" ${open ? raw('open') : ''}>
      <summary>🧑‍🔧 Reclutas <span class="al-count">${c.reclutas.usados}/${c.reclutas.max}</span></summary>
      <p class="row">
        <span class="badge" title="Los limita el nivel de la Alianza">🧑‍🔧 Reclutas ${c.reclutas.usados}/${c.reclutas.max}</span>
        <span class="badge" title="Sin límite de nivel">🤝 Contratados ${info.people.filter((p) => p.kind === 'contratado').reduce((t, p) => t + p.count, 0)}</span>
        <span class="badge" title="Viviendas libres: cada recluta o contratado ocupa una">🛏️ ${plural(free, 'plaza libre', 'plazas libres')}</span>
        ${salarios ? html`<span class="badge" title="Lo que cobran entre todos cada mes">💰 ${money(salarios)}/mes</span>` : ''}
      </p>
      ${groups.length ? groups.map(([k, l]) => html`<h4 class="pop-h4">${TIPOS[k].icon} ${TIPOS[k].label} (${l.reduce((s, p) => s + p.count, 0)})</h4>
        <ul class="pop-list" role="list">${l.map((p) => personRow(a, p, { canDismiss: Boolean(modo), isDm, money, canShift, day }))}</ul>`)
        : html`<p class="small muted">Todavía no hay reclutas ni contratados.${modo ? '' : ' Los suma quien administra la Alianza.'}</p>`}
      ${modo ? html`<div class="row"><button type="button" class="btn btn--ghost btn--sm" data-al="recruit" data-a="${a.allianceId}" data-k="recluta" ${c.reclutas.usados >= c.reclutas.max ? raw('disabled title="La Alianza ya tiene todos los reclutas que permite su nivel"') : ''}>＋ Reclutar</button>
        <button type="button" class="btn btn--ghost btn--sm" data-al="recruit" data-a="${a.allianceId}" data-k="contratado">＋ Contratar</button></div>` : ''}
      <p class="small muted">Reclutas: limitados por el nivel, leales (si no se les paga, la Alianza se endeuda). Contratados: sin límite, cobran ×${POBLACION.contratadoMult} y se van si no cobran.</p>
      <p class="small muted">Cada día que pasa, los leñadores, canteros, mineros, granjeros, pescadores y cazadores dejan sus materiales en el almacén de la Alianza, y los constructores adelantan sus obras (como un jugador: la mitad de los días entre todos y 2 por persona y día). Trabajan 8 h, o 12 h si se elige: rinden más, pero pueden cansarse y al día siguiente trabajar sólo 4 h. Cada uno ocupa una plaza de vivienda.</p>
    </details>`;
}

/** Tarjeta de un acontecimiento. */
export function eventCard(a, ev, { isDm, actingPc, money, showAlliance = false }) {
    const can = puedeResolver(a, actingPc, ev, { esDm: isDm });
    const outcomes = ev.decide === 'alianza' ? ['aceptar', 'rechazar'] : ['exito', 'parcial', 'fracaso'];
    const status = { oculto: '🙈 En tu bandeja (no lo ven)', abierto: ev.decide === 'alianza' ? '⏳ Espera la decisión de la Alianza' : '⏳ En juego', resuelto: `${RESULTADOS[ev.outcome]?.icon ?? '✔️'} ${RESULTADOS[ev.outcome]?.label ?? ev.outcome}` }[ev.status] ?? ev.status;
    return html`<li class="al-proposal ${ev.status !== 'resuelto' ? 'is-open' : ''}">
      <p><strong>${ev.icon} ${ev.title}</strong>${showAlliance ? html` <small class="muted">· ${a.name}</small>` : ''}</p>
      ${ev.body ? html`<p class="small">${ev.body}</p>` : ''}
      ${ev.test && ev.status !== 'resuelto' ? html`<p class="small muted">🎲 ${ev.test}</p>` : ''}
      <p class="small muted">${status}${ev.day != null ? ` · día ${ev.day}` : ''}${ev.result ? ` · ${ev.result}` : ''}</p>
      ${can && ev.effects ? html`<ul class="small pop-effects">${outcomes.map((o) => html`<li>${RESULTADOS[o].icon} ${RESULTADOS[o].label}: ${textoEfecto(ev.effects[o], money)}</li>`)}</ul>` : ''}
      ${can ? html`<div class="row">
        ${isDm && ev.status === 'oculto' ? html`<button type="button" class="btn btn--primary btn--sm" data-al="ev-show" data-e="${ev.eventId}">👁️ Mostrar a la Alianza</button>` : ''}
        ${outcomes.map((o) => html`<button type="button" class="btn btn--ghost btn--sm" data-al="ev-resolve" data-a="${a.allianceId}" data-e="${ev.eventId}" data-o="${o}">${RESULTADOS[o].icon} ${RESULTADOS[o].label}</button>`)}
        ${isDm ? html`<button type="button" class="btn btn--ghost btn--sm" data-al="ev-discard" data-e="${ev.eventId}">Descartar</button>` : ''}
      </div>` : ''}
    </li>`;
}

/** Sección «📣 Acontecimientos». */
export function eventosSection(a, info, ctx) {
    if (!info) return '';
    const open = info.events.filter((e) => e.status !== 'resuelto');
    const done = info.events.filter((e) => e.status === 'resuelto');
    return html`<details class="al-section" id="al-ev-${a.allianceId}" data-al-open="ev:${a.allianceId}" ${open.length || ctx.open ? raw('open') : ''}>
      <summary>📣 Acontecimientos ${open.length ? html`<span class="badge badge--warning">${open.length}</span>` : ''}</summary>
      ${open.length ? html`<ul class="al-proposals" role="list">${open.map((e) => eventCard(a, e, ctx))}</ul>` : html`<p class="small muted">Nada en curso.</p>`}
      ${ctx.isDm ? html`<div class="row">
        <button type="button" class="btn btn--primary btn--sm" data-al="ev-roll" data-a="${a.allianceId}">🎲 Tirar evento (d20)</button>
        <button type="button" class="btn btn--ghost btn--sm" data-al="ev-new" data-a="${a.allianceId}">＋ Evento propio</button></div>` : ''}
      ${done.length ? html`<details><summary class="small">Resueltos en los últimos 30 días (${done.length})</summary><ul class="al-proposals" role="list">${done.map((e) => eventCard(a, e, ctx))}</ul></details>` : ''}
    </details>`;
}

/** Bandeja del DM: lo que espera una decisión suya, de todas las Alianzas. */
export function bandejaDm(alliances, people, ctx) {
    const items = [];
    for (const a of alliances) {
        const info = people?.find((x) => x.allianceId === a.allianceId);
        for (const ev of info?.events ?? []) if (ev.status === 'oculto' || (ev.status === 'abierto' && ev.decide === 'dm')) items.push([a, ev]);
    }
    if (!items.length) return '';
    return html`<section class="card stack al-card pop-inbox">
      <h2 class="card__title">📥 Bandeja del DM (${items.length})</h2>
      <p class="small muted">Acontecimientos guardados o en juego que resuelves tú. Las llegadas de familias las decide la Alianza.</p>
      <ul class="al-proposals" role="list">${items.map(([a, ev]) => eventCard(a, ev, { ...ctx, showAlliance: true }))}</ul>
    </section>`;
}

function formDialog({ title, body, size = 'sm', buttons, onRender }) {
    return openDialog({
        title,
        size,
        render(el, close) {
            setHtml(el, html`<form class="stack camp-form" data-f>${body}
              <div class="dialog__footer"><button type="button" class="btn btn--ghost" data-dialog-close>Cancelar</button>${buttons}</div></form>`);
            const form = el.querySelector('[data-f]');
            form.addEventListener('submit', (e) => {
                e.preventDefault();
                if (form.reportValidity()) close({ fd: new FormData(form), action: e.submitter?.value ?? 'ok' });
            });
            onRender?.(form);
        },
    });
}

/** Reclutar o contratar: candidato al azar, editable. → { name, oficio, exp } o null */
export async function recruitDialog(kind, { money }) {
    const c = candidato();
    const res = await formDialog({
        title: kind === 'recluta' ? '＋ Reclutar' : '＋ Contratar',
        body: html`
          <div class="field"><label class="field__label" for="pop-name">Nombre</label>
            <div class="row"><input id="pop-name" class="input" name="name" required maxlength="60" value="${c.name}"><button type="button" class="btn btn--ghost btn--sm" data-reroll title="Otro nombre">🎲</button></div></div>
          <div class="field"><label class="field__label" for="pop-of">Oficio</label>
            <select id="pop-of" class="select" name="oficio">${POBLACION.oficios.map((o) => html`<option value="${o.id}" ${o.id === c.oficio ? raw('selected') : ''}>${o.icon} ${o.label}${o.produce ? '' : o.recursos ? ' (materiales cada día)' : o.obras ? ' (adelanta obras)' : ' (no produce dinero)'}</option>`)}</select></div>
          <div class="field"><label class="field__label" for="pop-exp">Experiencia</label>
            <select id="pop-exp" class="select" name="exp">${Object.entries(EXPERIENCIAS).map(([k, l]) => html`<option value="${k}" ${k === c.exp ? raw('selected') : ''}>${l} — ${money(salarioDe(kind, k))}/mes</option>`)}</select></div>
          <p class="small muted" data-pop-hint></p>`,
        buttons: html`<button class="btn btn--primary" value="ok">${kind === 'recluta' ? 'Reclutar' : 'Contratar'}</button>`,
        onRender(form) {
            const hint = () => {
                const p = { kind, oficio: form.oficio.value, salaryCp: salarioDe(kind, form.exp.value) };
                const r = rangoProduccion(p);
                const t = tipoTrabajo(p.oficio);
                if (t) {
                    form.querySelector('[data-pop-hint]').textContent = t === 'recursos'
                        ? `Cobra ${money(p.salaryCp)} al mes. Cada día deja materiales de su oficio en el almacén de la Alianza (unos ${money(rindeAlDia({ ...p, jornada: 8 }))} al día con 8 h). Necesita una plaza de vivienda.`
                        : `Cobra ${money(p.salaryCp)} al mes. Cada día trabaja solo en las obras de la Alianza y las adelanta. Necesita una plaza de vivienda.`;
                    return;
                }
                form.querySelector('[data-pop-hint]').textContent = r.max
                    ? `Cobra ${money(p.salaryCp)} al mes y aporta entre ${money(r.min)} y ${money(r.max)} (techo ×${POBLACION.produccion.max}). Necesita una plaza de vivienda.`
                    : `Cobra ${money(p.salaryCp)} al mes; su oficio no da dinero, pero ayuda en lo que el DM narre (defensa, salud, papeles). Necesita una plaza de vivienda.`;
            };
            form.addEventListener('change', hint);
            form.querySelector('[data-reroll]').addEventListener('click', () => { form.name.value = candidato().name; });
            hint();
        },
    });
    if (!res) return null;
    return { name: String(res.fd.get('name') ?? '').trim(), oficio: String(res.fd.get('oficio')), exp: String(res.fd.get('exp')) };
}

/** DM: crear o editar un PNJ. → { name, funcion, guardian, ref, salaryPo } o null */
export async function npcDialog(p = null, { poValue = 100 } = {}) {
    const res = await formDialog({
        title: p ? `✏️ ${shortName(p.name, 30)}` : '＋ PNJ de la Alianza',
        body: html`
          <div class="field"><label class="field__label" for="pnj-n">Nombre</label><input id="pnj-n" class="input" name="name" required maxlength="60" value="${p?.name ?? ''}"></div>
          <div class="field"><label class="field__label" for="pnj-f">Función</label><input id="pnj-f" class="input" name="funcion" maxlength="60" placeholder="Guardián del portón, administradora, sacerdote…" value="${p?.funcion ?? ''}"></div>
          <label class="row small"><input type="checkbox" name="guardian" ${p?.guardian ? raw('checked') : ''}> 🛡️ Es Guardián (los limita el nivel)</label>
          <div class="field"><label class="field__label" for="pnj-r">Criatura u hoja (opcional)</label><input id="pnj-r" class="input" name="ref" maxlength="120" placeholder="Nombre de la criatura Homebrew" value="${p?.ref ?? ''}"></div>
          <div class="field"><label class="field__label" for="pnj-s">Salario al mes (po)</label><input id="pnj-s" class="input" type="number" name="salary" min="0" step="1" value="${p ? Math.round((p.salaryCp ?? 0) / poValue) : 0}"></div>`,
        buttons: html`<button class="btn btn--primary" value="ok">Guardar</button>`,
    });
    if (!res) return null;
    const fd = res.fd;
    return { name: String(fd.get('name') ?? '').trim(), funcion: String(fd.get('funcion') ?? ''), guardian: fd.get('guardian') === 'on', ref: String(fd.get('ref') ?? ''), salaryCp: Math.max(0, Math.round(Number(fd.get('salary')) || 0)) * poValue };
}

/**
 * DM: tirar (o escribir) un acontecimiento, revisarlo y elegir si se guarda o se muestra.
 * → { event, status: 'oculto' | 'abierto' } o null
 */
export async function eventDialog({ nivel, roll = true, poValue = 100 }) {
    let ev = roll ? eventoTirado(1 + Math.floor(Math.random() * 20), nivel) : { kind: 'propio', icon: '📣', title: '', body: '', test: '', decide: 'dm', effects: { exito: {}, parcial: {}, fracaso: {} } };
    const effRow = (o) => {
        const e = ev.effects[o] ?? {};
        return html`<fieldset class="pop-fx"><legend>${RESULTADOS[o].icon} ${RESULTADOS[o].label}</legend>
          <label class="small">Tesoro (po) <input class="input input--sm" type="number" name="${o}-po" step="1" value="${e.tesoroCp ? Math.round(e.tesoroCp / poValue) : 0}"></label>
          <label class="small">Habitantes <input class="input input--sm" type="number" name="${o}-hab" min="-20" max="20" step="1" value="${e.habitantes ?? 0}"></label>
          <label class="small">Reputación <select class="select select--sm" name="${o}-rep">${[[-1, '↓ baja'], [0, '= igual'], [1, '↑ sube']].map(([v, l]) => html`<option value="${v}" ${v === (e.reputacion ?? 0) ? raw('selected') : ''}>${l}</option>`)}</select></label>
          <label class="small">Nota <input class="input input--sm" name="${o}-nota" maxlength="200" value="${e.nota ?? ''}"></label></fieldset>`;
    };
    const res = await openDialog({
        title: roll ? `🎲 d20 = ${ev.d20}` : '＋ Acontecimiento',
        size: 'md',
        render(el, close) {
            const paint = () => {
                setHtml(el, html`<form class="stack camp-form" data-f>
                  ${roll ? html`<p class="small muted">${ev.tipo === 'amenaza' ? '⚠️ Amenaza' : ev.tipo === 'oportunidad' ? '✨ Oportunidad' : '🗣️ Social'} · ajusta lo que quieras antes de guardarlo.</p>` : ''}
                  <div class="field"><label class="field__label" for="ev-t">Título</label><input id="ev-t" class="input" name="title" required maxlength="120" value="${ev.title}"></div>
                  <div class="field"><label class="field__label" for="ev-b">Qué pasa</label><textarea id="ev-b" class="input" name="body" rows="3" maxlength="1000">${ev.body}</textarea></div>
                  <div class="field"><label class="field__label" for="ev-p">Prueba</label><input id="ev-p" class="input" name="test" maxlength="200" value="${ev.test}"></div>
                  ${['exito', 'parcial', 'fracaso'].map(effRow)}
                  <p class="small muted">Ningún resultado baja el nivel de la Alianza ni deja su Tesoro en negativo.</p>
                  <div class="dialog__footer">
                    ${roll ? html`<button type="button" class="btn btn--ghost" data-reroll>🎲 Otra tirada</button>` : ''}
                    <button class="btn btn--ghost" value="oculto">📥 Guardar en mi bandeja</button>
                    <button class="btn btn--primary" value="abierto">👁️ Mostrar a la Alianza</button>
                  </div></form>`);
                const form = el.querySelector('[data-f]');
                form.querySelector('[data-reroll]')?.addEventListener('click', () => { ev = eventoTirado(1 + Math.floor(Math.random() * 20), nivel); paint(); });
                form.addEventListener('submit', (e) => {
                    e.preventDefault();
                    if (!form.reportValidity()) return;
                    const fd = new FormData(form);
                    const effects = {};
                    for (const o of ['exito', 'parcial', 'fracaso']) {
                        const x = {};
                        const po = Math.round(Number(fd.get(`${o}-po`)) || 0);
                        const hab = Math.round(Number(fd.get(`${o}-hab`)) || 0);
                        const rep = Math.sign(Number(fd.get(`${o}-rep`)) || 0);
                        const nota = String(fd.get(`${o}-nota`) ?? '').trim();
                        if (po) x.tesoroCp = po * poValue;
                        if (hab) x.habitantes = Math.max(-20, Math.min(20, hab));
                        if (rep) x.reputacion = rep;
                        if (nota) x.nota = nota.slice(0, 200);
                        effects[o] = x;
                    }
                    close({ status: e.submitter?.value === 'abierto' ? 'abierto' : 'oculto', event: { ...ev, title: String(fd.get('title')).trim(), body: String(fd.get('body') ?? ''), test: String(fd.get('test') ?? ''), effects } });
                });
            };
            paint();
        },
    });
    return res ?? null;
}
