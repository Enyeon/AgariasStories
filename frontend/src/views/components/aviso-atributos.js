// AgSt 2.49: antes de elegir la clase del nivel 1, un aviso para definir los
// atributos primero (tirarlos con el aleatorizador o escribir los que ya se
// tiraron o se acordaron en otro lado): la clase que conviene depende de ellos.
import { html } from '../../ui/dom.js';
import { ABILITY_KEYS, ABILITY_LABEL } from '../../domain/constants.js';

/** ¿Siguen todos los atributos base en 10 (sin tocar)? */
export const atributosSinDefinir = (character) => ABILITY_KEYS.every((k) => Number(character?.abilities?.[k] ?? 10) === 10);

/** El aviso. `irAResumen`: con un botón que lleva a la pestaña Resumen (en la ficha). */
export function avisoAtributos(character, { irAResumen = false } = {}) {
  const sinDefinir = atributosSinDefinir(character);
  const valores = ABILITY_KEYS.map((k) => `${ABILITY_LABEL[k].slice(0, 3)} ${character?.abilities?.[k] ?? 10}`).join(' · ');
  return html`<div class="callout ${sinDefinir ? 'callout--warning' : ''} aviso-atributos" role="note">
    <p><strong>🎲 Antes de elegir la clase, define tus atributos.</strong> Usa el aleatorizador (<b>Tirar 4d6</b> en el Resumen) o escribe las puntuaciones que ya tiraste o acordaste en otro lado (con tu DM, en papel…). La clase que más te conviene depende de ellos.</p>
    <p class="muted"><small>${sinDefinir ? 'Todavía están todos en 10. ' : 'Ahora: '}${valores}</small>${irAResumen ? html` <button type="button" class="link-btn" data-action="goto-tab" data-tab="resumen">Ir a los atributos</button>` : ''}</p>
  </div>`;
}
