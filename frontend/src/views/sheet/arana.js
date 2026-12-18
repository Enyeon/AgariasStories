// Gráfica de araña de los atributos (AgSt 2.61): un botón 🕸️ junto al título
// «Atributos» del Resumen abre un diálogo con los seis atributos del PJ (la
// puntuación total, con su modificador). También en sólo lectura.
import { html, setHtml } from '../../ui/dom.js';
import { openDialog } from '../../ui/feedback.js';
import { ABILITIES } from '../../domain/constants.js';

const TAM = 360;
const C = TAM / 2;
const R = 118;
const signo = (n) => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);

/** El botón que va junto al título. */
export const botonArana = () => html`<button type="button" class="icon-btn arana-btn" data-ver-arana title="Ver Gráfica" aria-label="Ver Gráfica">🕸️</button>`;

/** Punto del eje i (0 = arriba, en el sentido del reloj) a una distancia r. */
function punto(i, r) {
  const a = -Math.PI / 2 + (i * 2 * Math.PI) / ABILITIES.length;
  return [C + r * Math.cos(a), C + r * Math.sin(a)];
}
const xy = ([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`;

/** Los datos de la gráfica: [{ key, short, label, total, modifier }] y la escala (múltiplo de 5, al menos 20). */
export function datosArana(sheet) {
  const filas = ABILITIES.map((a) => ({ ...a, total: Number(sheet?.scores?.[a.key]?.total) || 0, modifier: Number(sheet?.scores?.[a.key]?.modifier) || 0 }));
  const max = Math.max(20, Math.ceil(Math.max(...filas.map((f) => f.total)) / 5) * 5);
  return { filas, max };
}

/** El SVG de la gráfica. */
export function svgArana(sheet, nombre = '') {
  const { filas, max } = datosArana(sheet);
  const anillos = [];
  for (let v = 5; v <= max; v += 5) anillos.push(v);
  const radio = (v) => (Math.max(0, Math.min(max, v)) / max) * R;
  const forma = filas.map((f, i) => xy(punto(i, radio(f.total)))).join(' ');
  return html`<svg class="arana" viewBox="0 0 ${TAM} ${TAM}" role="img" aria-label="Gráfica de araña de los atributos${nombre ? ` de ${nombre}` : ''}">
    <g class="arana__red">
      ${anillos.map((v) => html`<polygon points="${filas.map((_, i) => xy(punto(i, radio(v)))).join(' ')}" class="${v === 10 ? 'is-media' : ''}"></polygon>`)}
      ${filas.map((_, i) => html`<line x1="${C}" y1="${C}" x2="${punto(i, R)[0].toFixed(1)}" y2="${punto(i, R)[1].toFixed(1)}"></line>`)}
      ${anillos.map((v) => html`<text class="arana__escala" x="${C + 4}" y="${(C - radio(v) + 11).toFixed(1)}">${v}</text>`)}
    </g>
    <polygon class="arana__forma" points="${forma}"></polygon>
    ${filas.map((f, i) => {
      const [x, y] = punto(i, radio(f.total));
      const [lx, ly] = punto(i, R + 30);
      const ancla = Math.abs(lx - C) < 8 ? 'middle' : lx > C ? 'start' : 'end';
      return html`<g class="arana__punto" tabindex="0" aria-label="${f.label}: ${f.total} (${signo(f.modifier)})">
        <circle class="arana__hit" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="14"></circle>
        <circle class="arana__dot" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5"></circle>
        <title>${f.label}: ${f.total} (${signo(f.modifier)})</title>
        <text class="arana__eje" x="${lx.toFixed(1)}" y="${(ly - 2).toFixed(1)}" text-anchor="${ancla}">${f.short}</text>
        <text class="arana__valor" x="${lx.toFixed(1)}" y="${(ly + 13).toFixed(1)}" text-anchor="${ancla}">${f.total} (${signo(f.modifier)})</text>
      </g>`;
    })}
  </svg>`;
}

/** Abre el diálogo con la gráfica y una tabla con los mismos datos. */
export function abrirArana(character, sheet) {
  const nombre = String(character?.identity?.name ?? '').trim();
  const { filas } = datosArana(sheet);
  const fuerte = [...filas].sort((a, b) => b.total - a.total)[0];
  const debil = [...filas].sort((a, b) => a.total - b.total)[0];
  return openDialog({
    title: `🕸️ Atributos${nombre ? ` de ${nombre}` : ''}`,
    size: 'md',
    render(el) {
      setHtml(el, html`<div class="arana-wrap">
        ${svgArana(sheet, nombre)}
        <p class="small muted arana__resumen">Su punto fuerte es <b>${fuerte.label}</b> (${fuerte.total}) y el más flojo, <b>${debil.label}</b> (${debil.total}). El anillo marcado es el 10, la media de una persona común.</p>
        <details class="arana__tabla"><summary>Ver como tabla</summary>
          <table class="fx-table"><thead><tr><th scope="col">Atributo</th><th scope="col" class="num">Puntuación</th><th scope="col" class="num">Modificador</th></tr></thead>
          <tbody>${filas.map((f) => html`<tr><td>${f.label}</td><td class="num">${f.total}</td><td class="num">${signo(f.modifier)}</td></tr>`)}</tbody></table>
        </details>
      </div>`);
    },
  });
}
