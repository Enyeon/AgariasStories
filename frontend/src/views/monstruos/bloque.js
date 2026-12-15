// Bloque de estadísticas de una criatura (AgSt 2.41): lo usan el Manual de
// monstruos y los enemigos de las campañas. Lo que agregó el generador lleva
// `ajuste: true` y se marca como «ajustado».

import { html } from '../../ui/dom.js';
import { desafioTexto, modificador, conSigno } from '../../domain/monstruos.js';
import './monstruos.css';

const ATR = [['fue', 'FUE'], ['des', 'DES'], ['con', 'CON'], ['int', 'INT'], ['sab', 'SAB'], ['car', 'CAR']];

export const parrafos = (t) => String(t ?? '').split('\n').filter((p) => p.trim()).map((p) => html`<p>${p}</p>`);

function fila(etiqueta, valor) {
  return valor ? html`<div class="basics__row"><dt>${etiqueta}</dt><dd>${valor}</dd></div>` : '';
}

function seccion(titulo, items, intro) {
  if (!items?.length) return '';
  return html`<h2 class="statblock__title">${titulo}</h2>
    ${intro ? html`<p class="muted">${intro}</p>` : ''}
    ${items.map((r) => {
      const [primero, ...resto] = String(r.texto).split('\n');
      return html`<div class="mon-item ${r.ajuste ? 'mon-item--ajuste' : ''}"><p>${r.ajuste ? html`<span class="badge badge--accent" title="Agregado por el generador (estimación propia)">ajustado</span> ` : ''}${r.nombre ? html`<strong><em>${r.nombre}.</em></strong> ` : ''}${primero}</p>${resto.filter((p) => p.trim()).map((p) => html`<p>${p}</p>`)}</div>`;
    })}`;
}

export function bloqueHtml(c) {
  return html`<div class="statblock mon-statblock">
    <dl class="basics basics--compact">
      ${fila('Clase de armadura', `${c.ca}${c.caNota ? ` (${c.caNota})` : ''}`)}
      ${fila('Puntos de golpe', `${c.pg}${c.dadosPg ? ` (${c.dadosPg})` : ''}`)}
      ${fila('Velocidad', c.velocidad)}
      ${fila('Iniciativa', Number.isFinite(c.iniciativa) ? conSigno(c.iniciativa) : '')}
    </dl>
    <div class="statblock__abilities">${ATR.map(([k, l]) => html`<div><span>${l}</span><strong>${c.atributos[k]}</strong><small>${conSigno(modificador(c.atributos[k]))}</small></div>`)}</div>
    <dl class="basics basics--compact">
      ${fila('Tiradas de salvación', c.salvaciones)}
      ${fila('Habilidades', c.habilidades)}
      ${fila('Vulnerabilidades al daño', c.vulnerabilidades)}
      ${fila('Resistencias al daño', c.resistencias)}
      ${fila('Inmunidades al daño', c.inmunidades)}
      ${fila('Inmunidades a estados', c.inmunidadesEstados)}
      ${fila('Sentidos', c.sentidos)}
      ${fila('Idiomas', c.idiomas)}
      ${fila('Desafío', c.base ? `${c.base.vd} de la base: ${c.base.nombre} (${c.base.px.toLocaleString('es-AR')} PX)` : desafioTexto(c))}
      ${c.base && c.xpEfectiva ? fila('Con los ajustes', `≈ ${c.xpEfectiva.toLocaleString('es-AR')} PX (estimación)`) : ''}
    </dl>
    ${seccion('Rasgos', c.rasgos)}
    ${seccion('Acciones', c.acciones)}
    ${seccion('Reacciones', c.reacciones)}
    ${seccion('Acciones legendarias', c.legendarias, c.legendariasIntro)}
    ${c.variante ? html`<h2 class="statblock__title">Variante: ${c.variante.nombre}</h2><div class="mon-item">${parrafos(c.variante.texto)}</div>` : ''}
  </div>`;
}
