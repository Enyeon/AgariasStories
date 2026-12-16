// Minijuego de encaje (AgSt 2.51): la espiga recorre la pieza y hay que
// encajarla cuando pasa por la mortaja. Da de −1 a +3 a la tirada de
// ensamblar; siempre se puede «ensamblar sin minijuego» (+0). Teclado:
// Espacio o Intro. Sin estilos en línea (CSP): la espiga se mueve por CSSOM.
import { html, setHtml } from '../../../ui/dom.js';
import { openDialog } from '../../../ui/feedback.js';
import { planEncaje, puntuar, bonoEncaje } from '../../../domain/oficios/carpinteria/encaje.js';

const reducido = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

/** Preferencia del jugador: ¿minijuego al ensamblar? (por navegador) */
const CLAVE = 'agarias.carpinteria.encaje';
export function encajeActivo() {
  try { return globalThis.localStorage?.getItem(CLAVE) !== 'no'; } catch { return true; }
}
export function activarEncaje(on) {
  try { globalThis.localStorage?.setItem(CLAVE, on ? 'si' : 'no'); } catch { /* sin almacenamiento: queda en la sesión */ }
}

const MARCA = ['✕', '●', '★'];

/** Juega el ensamblado de un patrón. → { bono, texto } (o null si se cerró). */
export function encajar({ titulo, cd, destreza, seed }) {
  const plan = planEncaje(seed, { cd, destreza });
  return openDialog({
    title: `🔨 ${titulo}`,
    size: 'md',
    className: 'dialog--car-encaje',
    render(body, close) {
      setHtml(body, html`<div class="car-juego">
        <p class="muted"><small>Encaja cada espiga cuando pase sobre la mortaja (toca «Encajar» o pulsa Espacio). Lo bien que encajes suma a la tirada (de −1 a +3).</small></p>
        <div class="car-pieza-juego" aria-hidden="true"><span class="car-mortaja"></span><span class="car-espiga"></span></div>
        <p class="car-juego__marcador" aria-live="polite"><span data-marcador></span></p>
        <button type="button" class="btn btn--gold btn--lg fj-accion" data-accion>Encajar</button>
        <div data-res class="fj-res-wrap"></div>
        <div class="dialog__actions"><button type="button" class="btn btn--ghost" data-saltar>Ensamblar sin minijuego (+0)</button></div>
      </div>`);
      const marca = body.querySelector('.car-mortaja');
      const espiga = body.querySelector('.car-espiga');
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
        const r = bonoEncaje(puntos);
        const res = body.querySelector('[data-res]');
        setHtml(res, html`<p class="fj-res ${r.bono > 0 ? 'is-ok' : r.bono < 0 ? 'is-ko' : ''}"><b>${r.texto}</b> · ${r.bono >= 0 ? `+${r.bono}` : `−${Math.abs(r.bono)}`} a la tirada</p>
          <button type="button" class="btn btn--gold" data-seguir>Terminar la obra</button>`);
        const seguir = res.querySelector('[data-seguir]');
        seguir.focus();
        seguir.onclick = () => close({ bono: r.bono, texto: `Encaje: ${r.texto}` });
      };
      const tick = (now) => {
        if (!vivo) return;
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        pos += dir * vel * dt;
        if (pos >= 1) { pos = 1; dir = -1; }
        if (pos <= 0) { pos = 0; dir = 1; }
        espiga.style.left = `${pos * 100}%`;
        raf = requestAnimationFrame(tick);
      };
      const golpe = () => {
        if (!vivo || i >= plan.n) return;
        puntos.push(puntuar(plan.objetivos[i], pos, plan.ancho));
        i += 1;
        espiga.classList.remove('is-golpe');
        void espiga.offsetWidth;
        espiga.classList.add('is-golpe');
        pintar();
        if (i >= plan.n) terminar();
      };
      boton.onclick = golpe;
      body.querySelector('[data-saltar]').onclick = () => { parar(); close({ bono: 0, texto: 'Sin minijuego' }); };
      pintar();
      boton.focus();
      raf = requestAnimationFrame(tick);
      body.closest('dialog')?.addEventListener('close', parar, { once: true });
    },
  });
}
