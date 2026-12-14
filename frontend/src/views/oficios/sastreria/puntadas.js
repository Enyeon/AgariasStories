// Minijuego de puntadas (AgSt 2.37): la aguja recorre la costura y hay que
// dar cada puntada cuando pasa por la marca. Da de −1 a +3 a la tirada de
// coser; siempre se puede «coser sin minijuego» (+0). Teclado: Espacio o
// Intro. Sin estilos en línea (CSP): la aguja se mueve por CSSOM.
import { html, setHtml } from '../../../ui/dom.js';
import { openDialog } from '../../../ui/feedback.js';
import { planPuntadas, puntuar, bonoPuntadas } from '../../../domain/oficios/sastreria/puntadas.js';

const reducido = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

/** Preferencia del jugador: ¿minijuego al coser? (por navegador) */
const CLAVE = 'agarias.sastreria.puntadas';
export function puntadasActivas() {
  try { return globalThis.localStorage?.getItem(CLAVE) !== 'no'; } catch { return true; }
}
export function activarPuntadas(on) {
  try { globalThis.localStorage?.setItem(CLAVE, on ? 'si' : 'no'); } catch { /* sin almacenamiento: queda en la sesión */ }
}

const MARCA = ['✕', '●', '★'];

/** Juega la costura de un patrón. → { bono, texto } (o null si se cerró). */
export function coser({ titulo, cd, destreza, seed }) {
  const plan = planPuntadas(seed, { cd, destreza });
  return openDialog({
    title: `🪡 ${titulo}`,
    size: 'md',
    className: 'dialog--sas-puntadas',
    render(body, close) {
      setHtml(body, html`<div class="sas-juego">
        <p class="muted"><small>Da cada puntada cuando la aguja pase por la marca dorada (toca «Puntada» o pulsa Espacio). Lo bien que cosas suma a la tirada (de −1 a +3).</small></p>
        <div class="sas-costura" aria-hidden="true"><span class="sas-costura__marca"></span><span class="sas-costura__aguja">🪡</span></div>
        <p class="sas-juego__marcador" aria-live="polite"><span data-marcador></span></p>
        <button type="button" class="btn btn--gold btn--lg fj-accion" data-accion>Puntada</button>
        <div data-res class="fj-res-wrap"></div>
        <div class="dialog__actions"><button type="button" class="btn btn--ghost" data-saltar>Coser sin minijuego (+0)</button></div>
      </div>`);
      const marca = body.querySelector('.sas-costura__marca');
      const aguja = body.querySelector('.sas-costura__aguja');
      const marcador = body.querySelector('[data-marcador]');
      const boton = body.querySelector('[data-accion]');
      const puntos = [];
      let i = 0;
      let pos = 0;
      let dir = 1;
      let last = performance.now();
      let raf = 0;
      let vivo = true;
      const vel = plan.velocidad * (reducido() ? 0.6 : 1);
      const pintar = () => {
        marcador.textContent = Array.from({ length: plan.n }, (_, k) => (k < puntos.length ? MARCA[puntos[k]] : '○')).join(' ');
        if (i < plan.n) {
          marca.style.left = `${(plan.objetivos[i] - plan.ancho / 2) * 100}%`;
          marca.style.width = `${plan.ancho * 100}%`;
        }
      };
      const parar = () => { vivo = false; cancelAnimationFrame(raf); };
      const terminar = () => {
        parar();
        boton.disabled = true;
        body.querySelector('[data-saltar]')?.remove();
        const r = bonoPuntadas(puntos);
        const res = body.querySelector('[data-res]');
        setHtml(res, html`<p class="fj-res ${r.bono > 0 ? 'is-ok' : r.bono < 0 ? 'is-ko' : ''}"><b>${r.texto}</b> · ${r.bono > 0 ? `+${r.bono}` : r.bono} a la tirada</p>
          <button type="button" class="btn btn--gold" data-seguir>Terminar la prenda</button>`);
        const seguir = res.querySelector('[data-seguir]');
        seguir.focus();
        seguir.onclick = () => close({ bono: r.bono, texto: `Puntadas: ${r.texto}` });
      };
      const tick = (now) => {
        if (!vivo) return;
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        pos += dir * vel * dt;
        if (pos >= 1) { pos = 1; dir = -1; }
        if (pos <= 0) { pos = 0; dir = 1; }
        aguja.style.left = `${pos * 100}%`;
        raf = requestAnimationFrame(tick);
      };
      const puntada = () => {
        if (!vivo || i >= plan.n) return;
        puntos.push(puntuar(plan.objetivos[i], pos, plan.ancho));
        i += 1;
        pintar();
        if (i >= plan.n) terminar();
      };
      // El botón ya responde a Espacio e Intro (es un <button>).
      boton.onclick = puntada;
      body.querySelector('[data-saltar]').onclick = () => { parar(); close({ bono: 0, texto: 'Sin minijuego' }); };
      pintar();
      boton.focus();
      raf = requestAnimationFrame(tick);
      body.closest('dialog')?.addEventListener('close', parar, { once: true });
    },
  });
}
