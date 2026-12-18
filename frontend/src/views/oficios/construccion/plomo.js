// Minijuego «A plomo» (AgSt 2.55): la grúa pasea un sillar sobre el muro y
// hay que soltarlo cuando queda justo encima de la hilada de abajo. Lo que
// sobresale se cae y la hilada siguiente es más estrecha; si encaja perfecto,
// no se pierde nada. Da de −1 a +3 a la tirada; siempre se puede trabajar
// sin jugar (+0). Teclado: Espacio o Intro. Sin estilos en línea (CSP): el
// sillar se mueve cambiando atributos del SVG.
import { html, setHtml } from '../../../ui/dom.js';
import { openDialog } from '../../../ui/feedback.js';
import { planPlomo, soltar, bonoPlomo } from '../../../domain/oficios/construccion/plomo.js';

const reducido = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
const NS = 'http://www.w3.org/2000/svg';

/** Preferencia del jugador: ¿minijuego al trabajar? (por navegador) */
const CLAVE = 'agarias.construccion.plomo';
export function plomoActivo() {
  try { return globalThis.localStorage?.getItem(CLAVE) !== 'no'; } catch { return true; }
}
export function activarPlomo(on) {
  try { globalThis.localStorage?.setItem(CLAVE, on ? 'si' : 'no'); } catch { /* sin almacenamiento: queda en la sesión */ }
}

// Geometría del dibujo (unidades del viewBox).
const W = 320;
const H = 300;
const X0 = 24;
const ANCHO = W - X0 * 2;
const ALTO = 22;
const SUELO = 268;
const GANCHO = 46;
const px = (f) => X0 + f * ANCHO;

const MARCA = ['✕', '●', '★'];
const MIN_ANCHO = 0.55;

function rect(svg, { x, y, w, clase }) {
  const r = document.createElementNS(NS, 'rect');
  r.setAttribute('x', String(x));
  r.setAttribute('y', String(y));
  r.setAttribute('width', String(Math.max(0, w)));
  r.setAttribute('height', String(ALTO));
  r.setAttribute('rx', '2');
  r.setAttribute('class', clase);
  svg.appendChild(r);
  return r;
}

/** Juega una jornada de obra. → { bono, texto } (o null si se cerró). */
export function jugarPlomo({ titulo, cd, fuerza }) {
  const plan = planPlomo({ cd, fuerza });
  return openDialog({
    title: `🏗️ ${titulo}`,
    size: 'md',
    className: 'dialog--con-plomo',
    render(body, close) {
      setHtml(body, html`<div class="con-juego">
        <p class="muted"><small>La grúa pasea el sillar: suéltalo cuando quede justo encima de la hilada de abajo (toca «Soltar» o pulsa Espacio). Lo que sobresalga se cae. Lo derecho que quede el muro suma a la tirada (de −1 a +3).</small></p>
        <svg class="con-muro" viewBox="0 0 ${W} ${H}" role="img" aria-label="Muro en obra">
          <defs>
            <linearGradient id="con-cielo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b3a55"/><stop offset="1" stop-color="#6b7f99"/></linearGradient>
            <linearGradient id="con-piedra" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e3d6b8"/><stop offset="1" stop-color="#b49f78"/></linearGradient>
          </defs>
          <rect class="con-cielo" x="0" y="0" width="${W}" height="${H}"/>
          <rect class="con-suelo" x="0" y="${SUELO}" width="${W}" height="${H - SUELO}"/>
          <line class="con-pluma" x1="0" y1="16" x2="${W}" y2="16"/>
          <rect class="con-carro" data-carro x="0" y="10" width="26" height="12" rx="2"/>
          <line class="con-cable" data-cable x1="0" y1="22" x2="0" y2="${GANCHO}"/>
          <g data-muro></g>
          <rect class="con-sillar is-vivo" data-vivo x="0" y="${GANCHO}" width="10" height="${ALTO}" rx="2"/>
          <g data-caidas></g>
        </svg>
        <p class="car-juego__marcador" aria-live="polite"><span data-marcador></span></p>
        <button type="button" class="btn btn--gold btn--lg fj-accion" data-accion>Soltar</button>
        <div data-res class="fj-res-wrap"></div>
        <div class="dialog__actions"><button type="button" class="btn btn--ghost" data-saltar>Trabajar sin minijuego (+0)</button></div>
      </div>`);
      const muro = body.querySelector('[data-muro]');
      const caidas = body.querySelector('[data-caidas]');
      const vivo = body.querySelector('[data-vivo]');
      const carro = body.querySelector('[data-carro]');
      const cable = body.querySelector('[data-cable]');
      const marcador = body.querySelector('[data-marcador]');
      const boton = body.querySelector('[data-accion]');
      const puntos = [];
      // La base: una hilada de cimiento centrada.
      let base = { x: (1 - plan.ancho) / 2, ancho: plan.ancho };
      rect(muro, { x: px(base.x), y: SUELO - ALTO, w: base.ancho * ANCHO, clase: 'con-sillar is-cimiento' });
      let hiladas = 1;
      let ancho = base.ancho;
      let pos = 0;
      let dir = 1;
      let last = performance.now();
      let raf = 0;
      let jugando = true;
      let cayendo = false;
      const vel = plan.velocidad * (reducido() ? 0.6 : 1);

      const pintar = () => {
        marcador.textContent = Array.from({ length: plan.n }, (_, k) => (k < puntos.length ? MARCA[puntos[k]] : '○')).join(' ');
      };
      const colocarVivo = (y = GANCHO) => {
        const x = px(pos);
        vivo.setAttribute('x', String(x));
        vivo.setAttribute('y', String(y));
        vivo.setAttribute('width', String(ancho * ANCHO));
        const cx = x + (ancho * ANCHO) / 2;
        carro.setAttribute('x', String(cx - 13));
        cable.setAttribute('x1', String(cx));
        cable.setAttribute('x2', String(cx));
        cable.setAttribute('y2', String(y));
      };
      const parar = () => { jugando = false; cancelAnimationFrame(raf); };
      const terminar = () => {
        parar();
        boton.disabled = true;
        vivo.setAttribute('class', 'con-sillar is-oculto');
        body.querySelector('[data-saltar]')?.remove();
        const r = bonoPlomo(puntos);
        const res = body.querySelector('[data-res]');
        setHtml(res, html`<p class="fj-res ${r.bono > 0 ? 'is-ok' : r.bono < 0 ? 'is-ko' : ''}"><b>${r.texto}</b> · ${r.bono >= 0 ? `+${r.bono}` : `−${Math.abs(r.bono)}`} a la tirada</p>
          <button type="button" class="btn btn--gold" data-seguir>Terminar la jornada</button>`);
        const seguir = res.querySelector('[data-seguir]');
        seguir.focus();
        seguir.onclick = () => close({ bono: r.bono, texto: `A plomo: ${r.texto}` });
      };
      /** Un trozo que se cae del muro (se desliza hacia abajo y se desvanece por CSS). */
      const caer = (trozo, y) => {
        const r = rect(caidas, { x: px(trozo.x), y, w: trozo.ancho * ANCHO, clase: 'con-sillar is-cae' });
        setTimeout(() => r.remove(), 900);
      };
      const tick = (now) => {
        if (!jugando) return;
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        if (!cayendo) {
          const max = Math.max(0, 1 - ancho);
          pos += dir * vel * dt;
          if (pos >= max) { pos = max; dir = -1; }
          if (pos <= 0) { pos = 0; dir = 1; }
          colocarVivo();
        }
        raf = requestAnimationFrame(tick);
      };
      const asentar = () => {
        const yDestino = SUELO - ALTO * (hiladas + 1);
        const r = soltar(base, pos, ancho);
        puntos.push(r.puntos);
        if (r.cae) caer({ x: pos, ancho }, yDestino);
        else {
          rect(muro, { x: px(r.hilada.x), y: yDestino, w: r.hilada.ancho * ANCHO, clase: `con-sillar${r.puntos === 2 ? ' is-perfecto' : ''}` });
          if (r.recorte) caer(r.recorte, yDestino);
          base = r.hilada;
          // El sillar siguiente nunca baja de la mitad del primero: un mal tiro no arruina el resto.
          ancho = Math.max(r.hilada.ancho, plan.ancho * MIN_ANCHO);
          hiladas += 1;
        }
        pintar();
        if (puntos.length >= plan.n) return terminar();
        // El siguiente sillar sale por el lado contrario.
        pos = dir > 0 ? Math.max(0, 1 - ancho) : 0;
        dir = -dir;
        cayendo = false;
        colocarVivo();
        return undefined;
      };
      const golpe = () => {
        if (!jugando || cayendo || puntos.length >= plan.n) return;
        cayendo = true;
        const yDestino = SUELO - ALTO * (hiladas + 1);
        if (reducido()) return asentar();
        // Bajada rápida del sillar hasta su hilada.
        const t0 = performance.now();
        const bajar = (now) => {
          const k = Math.min(1, (now - t0) / 220);
          colocarVivo(GANCHO + (yDestino - GANCHO) * k * k);
          if (k < 1) requestAnimationFrame(bajar);
          else asentar();
        };
        requestAnimationFrame(bajar);
        return undefined;
      };
      boton.onclick = golpe;
      body.querySelector('[data-saltar]').onclick = () => { parar(); close({ bono: 0, texto: 'Sin minijuego' }); };
      pintar();
      colocarVivo();
      boton.focus();
      raf = requestAnimationFrame(tick);
      body.closest('dialog')?.addEventListener('close', parar, { once: true });
    },
  });
}
