// Pestaña «🕊️ Pacificar» (Adaptado, nivel 1): calculadora de la tirada,
// Aura (jefes), Vínculos con cada criatura y Sellos de criaturas secretas.

import { html, raw } from '../../ui/dom.js';
import { toast, confirmDialog } from '../../ui/feedback.js';
import { sectionCard } from './common.js';
import {
  TIPOS, AURA, VINCULO, MULTIPLICADOR, CASILLAS_MAX, NIVEL_MAX,
  aura, ecos, objetivo, tirar, registrar, nivelVinculo, vecesParaVinculo, normalizePacificar,
} from '../../domain/pacificar.js';

const signo = (n) => (n >= 0 ? `+${n}` : `${n}`);
const persuasionDe = (sheet) => sheet.skills?.find((s) => s.name === 'Persuasión')?.bonus ?? 0;
const multTxt = (m) => (m === 1 ? '×1' : `×${String(m).replace('.', ',')}`);

/** Estado de la calculadora (sólo en pantalla). */
function calc(ctx) {
  ctx.ui.pacif ??= { criatura: '', nombre: '', tipo: 'normal', ca: '', herido: false, tirada: null };
  return ctx.ui.pacif;
}

export const pacificarVisible = ({ character, sheet }) => Boolean(sheet.pacifier) || (character.pacificar?.criaturas?.length ?? 0) > 0;

export function renderPacificar(ctx) {
  const p = ctx.character.pacificar ?? normalizePacificar(null);
  return html`<div class="stack pz">
    ${ctx.sheet.pacifier ? '' : html`<p class="callout">Pacificar es un rasgo del Adaptado (nivel 1). Aquí queda tu registro.</p>`}
    ${auraCard(p)}
    ${calcCard(ctx, p)}
    ${registroCard(ctx, p)}
    ${guiaCard()}
  </div>`;
}

// ── Aura ─────────────────────────────────────────────────────────────────
function auraCard(p) {
  const a = aura(p);
  const e = ecos(p);
  const cuadros = Array.from({ length: CASILLAS_MAX }, (_, i) => html`<i class="pz-ring__box ${i < a.casillas ? 'is-on' : ''} ${i >= 5 ? 'is-far' : ''}" aria-hidden="true"></i>`);
  return sectionCard({
    title: '🌸 Aura de calma',
    subtitle: a.nivel ? `Nivel ${a.nivel} · ${a.casillas} ${a.casillas === 1 ? 'casilla' : 'casillas'} (${a.pies} pies) a tu alrededor` : 'Pacifica a tu primer jefe para despertarla.',
    className: 'pz-aura',
    body: html`
      <div class="pz-aura__top">
        <div class="pz-aura__orb pz-aura__orb--${Math.min(5, Math.ceil(a.casillas / 2))}" aria-hidden="true"><span>${a.nivel || '—'}</span></div>
        <div class="pz-aura__stats">
          <p><b>👑 ${a.jefes}</b> ${a.jefes === 1 ? 'jefe pacificado' : 'jefes pacificados'}${e.sellos ? html` · <b>✦ ${e.sellos}</b> ${e.sellos === 1 ? 'sello secreto' : 'sellos secretos'}` : ''}</p>
          <div class="pz-ring" role="img" aria-label="Radio del aura: ${a.casillas} de ${CASILLAS_MAX} casillas">${cuadros}</div>
          <p class="muted"><small>${a.nivel >= NIVEL_MAX ? 'Aura al máximo.' : a.jefes < 5
            ? `Siguiente jefe: ${a.casillasSiguiente} casillas.`
            : `Siguiente jefe: nivel ${a.nivel + 1}${a.casillas < CASILLAS_MAX ? ` y ${a.casillasSiguiente} casillas` : ''}.`}</small></p>
        </div>
      </div>
      ${a.nivel ? html`<ol class="pz-perks">${a.beneficios.slice().reverse().map((b, i) => html`<li class="${i === 0 ? 'is-new' : ''}"><b>Nv ${b.nivel} · ${b.nombre}.</b> ${b.texto}</li>`)}</ol>` : ''}
      ${a.siguiente ? html`<p class="pz-next"><span class="badge">Próximo · Nv ${a.siguiente.nivel}</span> <b>${a.siguiente.nombre}:</b> ${a.siguiente.texto}</p>` : ''}
      ${e.sellos ? html`<div class="pz-echo">
        <span><b>✦ Ecos de calma:</b> ${e.libres} de ${e.max} (repites una tirada de Pacificar fallida; se recuperan con un descanso largo).</span>
        <span class="row"><button type="button" class="btn btn--ghost btn--sm" data-action="pz-eco" ${e.libres ? '' : raw('disabled')}>Usar un eco</button>
        <button type="button" class="btn btn--ghost btn--sm" data-action="pz-eco-reset" ${e.usados ? '' : raw('disabled')}>Descanso largo</button></span>
      </div>` : ''}`,
  });
}

// ── Calculadora ──────────────────────────────────────────────────────────
function calcCard(ctx, p) {
  const u = calc(ctx);
  const criatura = p.criaturas.find((x) => x.id === u.criatura) ?? null;
  const ca = criatura && u.ca === '' ? criatura.ca : Number(u.ca) || 0;
  const obj = ca ? objetivo({ ca, herido: u.herido, criatura, p, persuasion: persuasionDe(ctx.sheet) }) : null;
  const t = u.tirada;
  return sectionCard({
    title: '🕊️ Intentar pacificar',
    subtitle: 'Te dice qué número necesitas y lo anota si lo consigues.',
    className: 'pz-calc',
    body: html`<div class="pz-form">
      <label class="field"><span class="field__label">Criatura</span>
        <select class="select" data-pacif="criatura">
          <option value="">＋ Una nueva…</option>
          ${p.criaturas.map((x) => html`<option value="${x.id}" ${x.id === u.criatura ? raw('selected') : ''}>${TIPOS[x.tipo].icono} ${x.nombre} (CA ${x.ca}${x.veces ? ` · ${x.veces}×` : ''})</option>`)}
        </select></label>
      ${criatura ? '' : html`
        <label class="field"><span class="field__label">Nombre</span><input class="input" data-pacif="nombre" maxlength="80" value="${u.nombre}" placeholder="Ej.: Lobo alfa"></label>
        <label class="field"><span class="field__label">Tipo</span><select class="select" data-pacif="tipo">${Object.entries(TIPOS).map(([k, x]) => html`<option value="${k}" ${k === u.tipo ? raw('selected') : ''}>${x.icono} ${x.nombre}</option>`)}</select>
          <span class="field__hint">${TIPOS[u.tipo].texto}</span></label>`}
      <label class="field"><span class="field__label">CA de la criatura</span>
        <input class="input input--num" type="number" min="1" max="40" inputmode="numeric" data-pacif="ca" value="${u.ca === '' && criatura ? criatura.ca : u.ca}" placeholder="Ej.: 13">
        <span class="field__hint">La <b>Clase de Armadura</b> sale en su bloque de estadísticas («CA»). Si no la sabes, pregúntale al DM: «¿Qué CA tiene?».</span></label>
      <fieldset class="field pz-hp"><legend class="field__label">¿Cuánta vida le queda?</legend>
        <label class="pz-hp__opt ${u.herido ? '' : 'is-on'}"><input type="radio" name="pz-hp" data-pacif="herido" value="no" ${u.herido ? '' : raw('checked')}> Más de la mitad <small>CA ${multTxt(MULTIPLICADOR.entero)} · con desventaja</small></label>
        <label class="pz-hp__opt ${u.herido ? 'is-on' : ''}"><input type="radio" name="pz-hp" data-pacif="herido" value="si" ${u.herido ? raw('checked') : ''}> La mitad o menos <small>CA ${multTxt(MULTIPLICADOR.herido)} · tirada normal</small></label>
      </fieldset>
    </div>
    ${obj ? html`<div class="pz-target">
      <div class="pz-target__num"><small>Necesitas</small><b>${obj.cd}</b><small>o más</small></div>
      <div class="pz-target__how">
        <p>CA ${ca} ${multTxt(obj.multiplicador)} = <b>${obj.cd}</b> (redondeado). Tiras <b>d20 ${signo(obj.bono)}</b>${obj.desventaja ? html` con <b>desventaja</b> (dos d20, te quedas el menor)` : ''}.</p>
        <p class="muted"><small>${obj.partes.map((x) => `${x.nombre} ${signo(x.valor)}`).join(' · ')}${obj.vinculo ? ` · el Vínculo sólo vale con ${criatura.nombre}` : ''}. Un 20 natural siempre funciona; un 1, nunca.</small></p>
        ${t ? html`<p class="pz-roll ${t.exito ? 'is-ok' : 'is-ko'}" role="status">🎲 ${t.dados.join(' y ')}${t.dados.length > 1 ? ` → ${t.natural}` : ''} ${signo(obj.bono)} = <b>${t.total}</b> · ${t.exito ? '¡Se calma!' : 'No funciona.'}</p>` : ''}
        <div class="row">
          <button type="button" class="btn btn--primary" data-action="pz-tirar">🎲 Tirar</button>
          <button type="button" class="btn btn--gold" data-action="pz-exito" title="Anótalo si la pacificaste (también con dados de verdad)">✓ La pacifiqué</button>
        </div>
      </div>
    </div>` : html`<p class="muted pz-target pz-target--empty">Escribe la CA de la criatura para ver qué número necesitas.</p>`}`,
  });
}

// ── Registro y Vínculos ──────────────────────────────────────────────────
function registroCard(ctx, p) {
  if (!p.criaturas.length) return '';
  const lista = [...p.criaturas].sort((a, b) => b.veces - a.veces || a.nombre.localeCompare(b.nombre, 'es'));
  return sectionCard({
    title: '📖 Criaturas pacificadas',
    subtitle: 'Pacificar varias veces a la misma criatura crea un Vínculo: sólo con ella, cada vez es más fácil.',
    body: html`<ul class="pz-list" role="list">${lista.map((x) => {
      const v = nivelVinculo(x.veces);
      const hito = VINCULO.filter((h) => h.nivel <= v).at(-1);
      const falta = v >= NIVEL_MAX ? 0 : vecesParaVinculo(v) - x.veces;
      return html`<li class="pz-item pz-item--${x.tipo}">
        <span class="pz-item__icon" aria-hidden="true">${TIPOS[x.tipo].icono}</span>
        <div class="pz-item__main">
          <div><b>${x.nombre}</b> <span class="badge">${TIPOS[x.tipo].nombre}</span> <small class="muted">CA ${x.ca} · ${x.veces} ${x.veces === 1 ? 'vez' : 'veces'}</small></div>
          <div class="pz-bond"><span class="pz-bond__lvl">${v ? `Vínculo ${v}` : 'Sin vínculo'}</span>
            <i class="pz-bond__bar"><b style="width:${v >= NIVEL_MAX ? 100 : Math.round((1 - falta / (v ? 2 : 3)) * 100)}%"></b></i>
            <small class="muted">${v >= NIVEL_MAX ? 'Al máximo' : `${falta} más para el nivel ${v + 1}`}</small></div>
          ${v ? html`<small>+${v} a pacificarla${hito ? ` · ${hito.texto}` : ''}</small>` : ''}
        </div>
        ${ctx.readOnly ? '' : html`<span class="row pz-item__acts">
          <button type="button" class="btn btn--ghost btn--sm" data-action="pz-elegir" data-id="${x.id}">Elegir</button>
          <button type="button" class="icon-btn" data-action="pz-quitar" data-id="${x.id}" aria-label="Quitar ${x.nombre} del registro" title="Quitar">✕</button>
        </span>`}
      </li>`;
    })}</ul>`,
  });
}

function guiaCard() {
  return html`<details class="disclosure pz-guide" data-key="pz-guide"><summary>📖 Cómo funciona Pacificar</summary>
    <div class="disclosure__body rich">
      <p><b>La tirada.</b> d20 + Carisma (Persuasión) contra la CA de la criatura multiplicada: <b>×1,5 con desventaja</b> si tiene más de la mitad de su vida; <b>×1,3</b> (sin desventaja) si tiene la mitad o menos. Ejemplos: CA 6 → 9; CA 10 → 15 (o 13 si está herida).</p>
      <p><b>Aura.</b> Sólo los <b>jefes</b> la hacen crecer: 1 casilla por jefe hasta 5 casillas; después, cada jefe sube un nivel y +2 casillas (hasta 10). Los niveles siguen subiendo hasta el 20. El nivel 1 es narrativo; los demás dan mejoras.</p>
      <p><b>Vínculo.</b> A las 3 pacificaciones de la misma criatura aparece el Vínculo (+1); sube cada 2 más, hasta el 20. ${VINCULO.map((h) => `Nivel ${h.nivel}: ${h.texto.charAt(0).toLowerCase()}${h.texto.slice(1)}`).join(' ')}</p>
      <p><b>Criaturas secretas.</b> Las especiales y opcionales, que no cambian la historia, dan un <b>Sello</b>. Cada Sello es un <b>Eco de calma</b>: una vez por descanso largo repites una tirada de Pacificar fallida.</p>
      <p><b>Minijefes.</b> Puedes anotarlos, pero de momento no cuentan para el Aura.</p>
    </div></details>`;
}

// ── Acciones ─────────────────────────────────────────────────────────────
export const pacificarChanges = {
  pacif(ed, el) {
    const u = calc(ed);
    const k = el.dataset.pacif;
    if (k === 'herido') u.herido = el.value === 'si';
    else if (k === 'criatura') { u.criatura = el.value; u.ca = ''; }
    else u[k] = el.value;
    u.tirada = null;
    ed.rerender({ keepScroll: true, refocus: `[data-pacif="${k}"]` });
  },
};

function objetivoActual(ed) {
  const u = calc(ed);
  const p = ed.character.pacificar;
  const criatura = p.criaturas.find((x) => x.id === u.criatura) ?? null;
  const ca = criatura && u.ca === '' ? criatura.ca : Number(u.ca) || 0;
  return { u, p, criatura, ca, obj: ca ? objetivo({ ca, herido: u.herido, criatura, p, persuasion: persuasionDe(ed.sheet) }) : null };
}

export const pacificarActions = {
  'pz-tirar': (ed) => {
    const { u, obj } = objetivoActual(ed);
    if (!obj) return toast('Escribe la CA de la criatura.', { type: 'warning' });
    u.tirada = tirar(obj);
    ed.rerender({ keepScroll: true });
  },
  'pz-exito': (ed) => {
    const { u, criatura, ca } = objetivoActual(ed);
    if (!criatura && !u.nombre.trim()) return toast('Escribe el nombre de la criatura.', { type: 'warning' });
    if (!ca) return toast('Escribe la CA de la criatura.', { type: 'warning' });
    let r = null;
    ed.update((c) => {
      r = registrar(c.pacificar, { criaturaId: criatura?.id, nueva: { nombre: u.nombre, tipo: u.tipo, ca } });
      if (criatura && u.ca !== '') r.criatura.ca = ca;
      c.pacificar = r.p;
    }, { structural: true });
    Object.assign(u, { criatura: r.criatura.id, nombre: '', ca: '', tirada: null });
    ed.rerender({ keepScroll: true });
    const msgs = [`🕊️ ${r.criatura.nombre} se calma (${r.criatura.veces} ${r.criatura.veces === 1 ? 'vez' : 'veces'}).`];
    if (r.subeAura) msgs.push(`🌸 Aura: nivel ${r.subeAura.nivel}, ${r.subeAura.casillas} ${r.subeAura.casillas === 1 ? 'casilla' : 'casillas'}.`);
    if (r.subeVinculo) msgs.push(`💞 Vínculo ${r.subeVinculo} con ${r.criatura.nombre}.`);
    return toast(msgs.join(' '), { type: 'success' });
  },
  'pz-elegir': (ed, el) => {
    Object.assign(calc(ed), { criatura: el.dataset.id, ca: '', tirada: null });
    ed.rerender({ keepScroll: true });
    document.querySelector('.pz-calc')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  },
  'pz-quitar': async (ed, el) => {
    const x = ed.character.pacificar.criaturas.find((c) => c.id === el.dataset.id);
    if (!x) return;
    const ok = await confirmDialog({ title: `¿Quitar a ${x.nombre}?`, message: 'Se borra del registro con sus pacificaciones (y lo que sumaba al Aura o al Vínculo).', confirmLabel: 'Quitar', danger: true });
    if (!ok) return;
    if (calc(ed).criatura === x.id) calc(ed).criatura = '';
    ed.update((c) => { c.pacificar.criaturas = c.pacificar.criaturas.filter((y) => y.id !== x.id); }, { structural: true });
  },
  'pz-eco': (ed) => ed.update((c) => { c.pacificar.ecosUsados = (c.pacificar.ecosUsados ?? 0) + 1; }, { structural: true }),
  'pz-eco-reset': (ed) => ed.update((c) => { c.pacificar.ecosUsados = 0; }, { structural: true }),
};

export { AURA };
