// Guía «Paso a paso: cómo crear tu PJ» (AgSt 2.61), en /guia-pj. Se llega
// desde «Tus personajes», los «Primeros pasos» de la ficha y la Referencia de
// reglas. Sólo texto: cada paso dice en qué pestaña y qué botón tocar.
import { html, setHtml } from '../ui/dom.js';

const PASOS = [
  {
    icono: '🧝', titulo: 'Crea el personaje',
    donde: 'Personajes',
    texto: html`En <b>Personajes</b>, toca <b>＋ Nuevo personaje</b>. Se abre su ficha, que se guarda sola en este navegador (también sin conexión).`,
  },
  {
    icono: '✍️', titulo: 'Ponle nombre',
    donde: 'Ficha › Resumen',
    texto: html`En la pestaña <b>Resumen</b>, escribe el <b>Nombre del personaje</b> y elige su <b>Alineamiento</b>. Hasta 40 letras se ve entero en todas partes.`,
  },
  {
    icono: '🎲', titulo: 'Reparte los atributos',
    donde: 'Ficha › Resumen › Atributos',
    texto: html`Escribe la puntuación <b>Base</b> de los seis atributos (la que te diga tu DM: compra de puntos, la serie fija o tiradas). Antes del nivel 1 también puedes tocar <b>🎲 Tirar 4d6</b>. Las bonificaciones de la raza, el trasfondo y las dotes se suman solas. Con el botón <b>🕸️</b> ves la gráfica de tus atributos.`,
  },
  {
    icono: '🧬', titulo: 'Elige la raza',
    donde: 'Ficha › Progresión',
    texto: html`En <b>Progresión</b>, toca <b>Elegir raza</b>. Después completa lo que pida debajo: la <b>bonificación racial</b> (qué atributos suben), los <b>idiomas</b> y, si la tiene, la <b>dote racial</b>. Lo que falta se marca en amarillo.`,
  },
  {
    icono: '📜', titulo: 'Elige el trasfondo',
    donde: 'Ficha › Progresión › Trasfondo',
    texto: html`Toca <b>Elegir trasfondo</b> (oficiales, de Agarias o del Homebrew de tu campaña) o <b>✎ Crear el mío</b>. Te puede dar habilidades, una dote, equipo y aumentos de atributo: elige lo que te pregunte.`,
  },
  {
    icono: '⚔️', titulo: 'Sube a nivel 1 eligiendo la clase',
    donde: 'Ficha › Progresión',
    texto: html`Toca <b>↑ Nivel 1: elegir clase</b> (hace falta tener raza). Elige la clase y lo que pida el nivel 1. Más adelante, el mismo botón dice <b>Subir de nivel</b>, y puedes mezclar clases (multiclase).`,
  },
  {
    icono: '🔴', titulo: 'Completa lo pendiente',
    donde: 'Pestañas con un punto',
    texto: html`Una pestaña con un <b>punto</b> tiene elecciones por hacer: las <b>competencias de clase</b> en <b>Rasgos</b>, los <b>trucos y conjuros</b> en <b>Conjuros</b> (si lanzas conjuros) o los esquemas del <b>Taller</b>. Cuando no queda ningún punto, la ficha está completa.`,
  },
  {
    icono: '🎒', titulo: 'Equípalo',
    donde: 'Ficha › Equipo · Tienda',
    texto: html`En <b>Equipo</b> está lo que te dio la clase y el trasfondo, y tus monedas. Para comprar más, ve a la <a href="/tienda" data-link>🛒 Tienda</a> con tu personaje elegido.`,
  },
  {
    icono: '📖', titulo: 'Cuenta su historia',
    donde: 'Ficha › Historia',
    texto: html`En <b>Historia</b> escribe su aspecto, personalidad, ideales, vínculos y defectos. No cambia números, pero le da vida en la mesa.`,
  },
  {
    icono: '🏰', titulo: 'Únete a la campaña de tu DM',
    donde: 'Campañas · Ficha › Campaña',
    texto: html`Abre el <b>enlace de invitación</b> que te pase tu DM (o pégalo en <a href="/campanas" data-link>🏰 Campañas</a> › Unirse). Después, en la pestaña <b>Campaña</b> de la ficha, toca <b>Vincular</b> y espera a que el DM apruebe tu PJ.`,
  },
  {
    icono: '💾', titulo: 'Llévalo a otro dispositivo',
    donde: 'Personajes',
    texto: html`Tu PJ vive en este navegador. Para guardarlo aparte o usarlo en otro dispositivo, toca <b>⤓</b> en su tarjeta (exporta un .json) y en el otro, <b>⤒ Importar .json</b>. En una campaña, la copia en línea se sincroniza sola.`,
  },
];

export function mountGuiaPj(container) {
  const page = document.createElement('section');
  page.className = 'page guia-pj';
  container.append(page);
  setHtml(page, html`
    <header class="page-header">
      <div><p class="eyebrow"><a href="/" data-link>← Tus personajes</a></p>
        <h1>Cómo crear tu PJ, paso a paso</h1>
        <p>De la ficha en blanco a un personaje listo para jugar en Agarias. Se hace todo en esta página: no necesitas papel.</p></div>
      <div class="page-header__actions"><a class="btn btn--primary" href="/" data-link>＋ Ir a crear mi personaje</a></div>
    </header>
    <ol class="guia-pj__pasos" role="list">
      ${PASOS.map((p, i) => html`<li class="guia-pj__paso card">
        <span class="guia-pj__n" aria-hidden="true">${i + 1}</span>
        <div class="guia-pj__cuerpo">
          <h2 class="guia-pj__titulo"><span aria-hidden="true">${p.icono}</span> ${p.titulo}</h2>
          <p class="guia-pj__donde">📍 ${p.donde}</p>
          <p>${p.texto}</p>
        </div>
      </li>`)}
    </ol>
    <section class="callout callout--accent guia-pj__tips">
      <p><strong>Consejos</strong></p>
      <ul>
        <li>Si dudas en un paso, pasa el ratón por encima (o mantén el dedo) de un atributo, un rasgo o un botón: casi todo tiene una explicación.</li>
        <li>Antes de elegir, pregúntale a tu DM qué reglas usa la campaña (cómo se reparten los atributos, qué razas y clases se permiten, el Homebrew).</li>
        <li>Las reglas de combate, las condiciones y los estados de Agarias están en <a href="/referencia" data-link>📖 Reglas</a>.</li>
      </ul>
    </section>`);
  return null;
}
