// Minijuegos de la Artesanía (AgSt 2.63): uno por taller.
//   · Despensa — «El punto justo»: el calor sube solo; aparta del fuego cuando
//     la aguja esté en la franja buena (3 veces).
//   · Banco de tallar — «Seguir la veta»: lleva la gubia por la veta mientras
//     avanza la pieza (ratón, dedo o flechas).
// Dan un puntaje de 0 a 1 → de −1 a +3 a la tirada. Siempre se puede trabajar
// sin jugar (+0). Lo que se mueve se mueve desde JS (el.style, atributos SVG):
// nada de estilos en línea en el HTML (CSP).
import { html, setHtml } from '../../../ui/dom.js';
import { openDialog } from '../../../ui/feedback.js';
import { ART as A, tallerDe } from '../../../domain/oficios/artesania/datos.js';
import { bonoDeJuego } from '../../../domain/oficios/domesticador/juegos.js';

const signo = (n) => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);
const TEXTO = { '-1': 'se torció', 0: 'ni bien ni mal', 1: 'bien', 2: 'muy bien', 3: '¡perfecto!' };

/** Preferencia del jugador: ¿minijuego al elaborar? (por navegador) */
const CLAVE = 'agarias.artesania.juego';
export function juegoActivo() {
  try { return globalThis.localStorage?.getItem(CLAVE) !== 'no'; } catch { return true; }
}
export function activarJuego(on) {
  try { globalThis.localStorage?.setItem(CLAVE, on ? 'si' : 'no'); } catch { /* sin almacenamiento */ }
}

/** Dificultad de 0 a 1 según el nivel de la receta (0 → 0, 4 → 1). */
export const dificultad = (nivel) => Math.max(0, Math.min(1, (Number(nivel) || 0) / 4));

/** Juega el minijuego del taller de la receta. → { bono, texto } (o null si se cerró). */
export function jugarArtesania({ rec }) {
  const taller = tallerDe(rec) ?? A.talleres.despensa;
  const j = taller.juego;
  const juego = j.id === 'veta' ? veta : punto;
  return openDialog({
    title: `${taller.icono} ${j.titulo}: ${rec.nombre}`,
    size: 'md',
    className: 'dialog--art-juego',
    render(body, close) {
      setHtml(body, html`<div class="dom-juego art-juego art-juego--${j.id}">
        <p class="muted"><small>${j.texto} Lo bien que lo hagas suma a la tirada (de −1 a +3).</small></p>
        <div class="dom-juego__zona art-juego__zona" data-zona></div>
        <p class="dom-juego__estado" data-estado aria-live="polite"></p>
        <div class="dom-juego__pie">
          <button type="button" class="btn btn--ghost btn--sm" data-saltar>Trabajar sin minijuego (+0)</button>
          <button type="button" class="btn btn--gold" data-seguir hidden>Seguir</button>
        </div>
      </div>`);
      const zona = body.querySelector('[data-zona]');
      const estadoEl = body.querySelector('[data-estado]');
      const seguir = body.querySelector('[data-seguir]');
      const dialog = body.closest('dialog') ?? body;
      const teclas = new Map();
      const onKey = (ev) => {
        const f = teclas.get(`${ev.type}:${ev.key}`);
        if (!f) return;
        ev.preventDefault();
        f(ev);
      };
      dialog.addEventListener('keydown', onKey);
      dialog.addEventListener('keyup', onKey);
      const ctx = {
        zona,
        rec,
        dif: dificultad(rec.nivel),
        vivo: () => body.isConnected,
        estado: (t) => { estadoEl.textContent = t; },
        tecla: (tipo, key, f) => teclas.set(`${tipo}:${key}`, f),
        fin: (puntos, detalle = '') => {
          const bono = bonoDeJuego(puntos);
          estadoEl.textContent = `${detalle ? `${detalle} · ` : ''}${TEXTO[bono]}: ${signo(bono)} a la tirada.`;
          seguir.hidden = false;
          seguir.focus();
          seguir.onclick = () => close({ bono, texto: `${j.titulo}: ${TEXTO[bono]} (${signo(bono)})` });
        },
      };
      const parar = juego(ctx);
      body.querySelector('[data-saltar]').onclick = () => { parar?.(); close({ bono: 0, texto: 'Sin minijuego' }); };
    },
  });
}

/** Bucle de animación que se corta solo al cerrar el diálogo. → parar() */
function bucle(ctx, paso) {
  let raf = 0;
  let antes = performance.now();
  let activo = true;
  const tick = (ahora) => {
    if (!activo || !ctx.vivo()) return;
    const dt = Math.min(0.05, (ahora - antes) / 1000);
    antes = ahora;
    if (paso(dt) === false) { activo = false; return; }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return () => { activo = false; cancelAnimationFrame(raf); };
}

// ── El punto justo (Despensa) ─────────────────────────────────────────────

/** Puntaje de una ronda: dentro de la franja, de 0,5 (borde) a 1 (centro); cerca, algo; quemado, 0. */
export function puntoRonda(pos, bajo, ancho) {
  if (pos >= 100) return 0;
  const centro = bajo + ancho / 2;
  const d = Math.abs(pos - centro);
  if (d <= ancho / 2) return 1 - (d / (ancho / 2)) * 0.5;
  return Math.max(0, 0.35 - (d - ancho / 2) / 25);
}

function punto(ctx) {
  const ancho = 22 - 10 * ctx.dif;
  const rondas = 3;
  setHtml(ctx.zona, html`<div class="art-punto">
    <div class="art-punto__olla" data-olla aria-hidden="true">${ctx.rec.icono}<i class="art-punto__vapor"></i></div>
    <div class="art-punto__termo"><i class="art-punto__franja" data-franja></i><b class="art-punto__aguja" data-aguja></b></div>
    <div class="art-punto__btns"><button type="button" class="btn btn--primary" data-parar>🔥 ¡Apartar del fuego! (Espacio)</button><span data-ronda>1/3</span></div>
  </div>`);
  const franja = ctx.zona.querySelector('[data-franja]');
  const aguja = ctx.zona.querySelector('[data-aguja]');
  const olla = ctx.zona.querySelector('[data-olla]');
  const rondaEl = ctx.zona.querySelector('[data-ronda]');
  let ronda = 0;
  let pos = 0;
  let vel = 0;
  let bajo = 0;
  let espera = 0;
  const puntos = [];
  const nueva = () => {
    bajo = 35 + Math.random() * (55 - ancho);
    pos = 0;
    vel = 18 + 22 * ctx.dif + Math.random() * 8;
    franja.style.bottom = `${bajo}%`;
    franja.style.height = `${ancho}%`;
    rondaEl.textContent = `${ronda + 1}/${rondas}`;
    olla.classList.remove('is-quemado', 'is-justo');
  };
  const cerrarRonda = () => {
    const p = puntoRonda(pos, bajo, ancho);
    puntos.push(p);
    olla.classList.toggle('is-justo', p >= 0.5);
    olla.classList.toggle('is-quemado', pos >= 100);
    ctx.estado(pos >= 100 ? '¡Se quemó!' : p >= 0.85 ? '¡En su punto!' : p >= 0.5 ? 'Bien.' : 'Fuera de punto.');
    ronda += 1;
    espera = 0.9;
  };
  const parar = () => { if (espera <= 0 && ronda < rondas) cerrarRonda(); };
  ctx.zona.querySelector('[data-parar]').onclick = parar;
  ctx.tecla('keydown', ' ', parar);
  nueva();
  ctx.estado('Mira cómo sube el calor…');
  return bucle(ctx, (dt) => {
    if (espera > 0) {
      espera -= dt;
      if (espera <= 0) {
        if (ronda >= rondas) {
          const media = puntos.reduce((t, p) => t + p, 0) / rondas;
          ctx.fin(media, `${puntos.filter((p) => p >= 0.5).length} de ${rondas} en su punto`);
          return false;
        }
        nueva();
        ctx.estado('Otra vez…');
      }
      return true;
    }
    // Sube cada vez más rápido, con algún tirón.
    vel += (6 + 10 * ctx.dif) * dt;
    pos = Math.min(100, pos + vel * dt * (0.85 + 0.3 * Math.random()));
    aguja.style.bottom = `${pos}%`;
    if (pos >= 100) cerrarRonda();
    return true;
  });
}

// ── Seguir la veta (Banco de tallar) ──────────────────────────────────────

const W = 320;
const H = 170;
const X0 = 90;
/**
 * Altura de la veta en x para un desplazamiento (suma de ondas). Con
 * dificultad baja es una curva suave y ancha; las ondas cortas (los nudos
 * de la madera) sólo aparecen en las piezas difíciles.
 */
export function alturaVeta(x, desp, fases, dif = 0) {
  const u = x + desp;
  return H / 2 + (24 + 14 * dif) * Math.sin(u / 60 + fases[0]) + (4 + 16 * dif) * Math.sin(u / 23 + fases[1]) + 7 * dif * dif * Math.sin(u / 10 + fases[2]);
}

/** Ajustes de «Seguir la veta» según la dificultad: velocidad (px/s), margen (px) y gracia inicial (s). */
export function ajustesVeta(dif = 0) {
  return { velocidad: 22 + 58 * dif * dif, margen: 18 - 8 * dif, gracia: 1.5, total: 10 };
}

function veta(ctx) {
  const aj = ajustesVeta(ctx.dif);
  const tol = aj.margen;
  const total = aj.total;
  const fases = [Math.random() * 6, Math.random() * 6, Math.random() * 6];
  setHtml(ctx.zona, html`<div class="art-veta">
    <svg class="art-veta__svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="La pieza avanza: mantén la gubia sobre la veta">
      <rect class="art-veta__pieza" x="0" y="0" width="${W}" height="${H}" rx="10"></rect>
      <path class="art-veta__linea art-veta__linea--ancha" data-ancha d=""></path>
      <path class="art-veta__linea" data-linea d=""></path>
      <path class="art-veta__corte" data-corte d=""></path>
      <g data-gubia><circle class="art-veta__gubia" r="7"></circle><path class="art-veta__mango" d="M0 0 L-26 -18"></path></g>
    </svg>
    <div class="art-veta__btns">
      <button type="button" class="btn btn--ghost btn--sm" data-arriba aria-label="Subir la gubia">▲</button>
      <button type="button" class="btn btn--ghost btn--sm" data-abajo aria-label="Bajar la gubia">▼</button>
      <span data-tiempo>${total}</span>
    </div>
  </div>`);
  const svg = ctx.zona.querySelector('svg');
  const linea = ctx.zona.querySelector('[data-linea]');
  const ancha = ctx.zona.querySelector('[data-ancha]');
  const corte = ctx.zona.querySelector('[data-corte]');
  const gubia = ctx.zona.querySelector('[data-gubia]');
  const tiempo = ctx.zona.querySelector('[data-tiempo]');
  ancha.setAttribute('stroke-width', String(tol * 2));
  let y = H / 2;
  let objetivo = null;
  let mueve = 0;
  let desp = 0;
  let t = 0;
  let dentro = 0;
  const rastro = [];
  svg.addEventListener('pointermove', (e) => {
    const r = svg.getBoundingClientRect();
    if (r.height) objetivo = ((e.clientY - r.top) / r.height) * H;
  });
  svg.addEventListener('pointerdown', (e) => {
    const r = svg.getBoundingClientRect();
    if (r.height) objetivo = ((e.clientY - r.top) / r.height) * H;
  });
  const boton = (sel, dir, key) => {
    const b = ctx.zona.querySelector(sel);
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); objetivo = null; mueve = dir; });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => { if (mueve === dir) mueve = 0; });
    ctx.tecla('keydown', key, () => { objetivo = null; mueve = dir; });
    ctx.tecla('keyup', key, () => { if (mueve === dir) mueve = 0; });
  };
  boton('[data-arriba]', -1, 'ArrowUp');
  boton('[data-abajo]', 1, 'ArrowDown');
  ctx.estado('Prepárate: coloca la gubia sobre la veta…');
  const camino = () => {
    const pts = [];
    for (let x = 0; x <= W; x += 6) pts.push(`${x === 0 ? 'M' : 'L'}${x} ${alturaVeta(x, desp, fases, ctx.dif).toFixed(1)}`);
    return pts.join(' ');
  };
  let gracia = aj.gracia;
  return bucle(ctx, (dt) => {
    if (objetivo !== null) y += Math.max(-220 * dt, Math.min(220 * dt, objetivo - y));
    else y += mueve * 150 * dt;
    y = Math.max(8, Math.min(H - 8, y));
    // Unos instantes quietos para colocarse antes de que avance la pieza.
    if (gracia > 0) {
      gracia -= dt;
      if (gracia <= 0) ctx.estado('¡Ya! Sigue la veta oscura con la gubia.');
    } else {
      t += dt;
      desp += aj.velocidad * dt;
    }
    const d = camino();
    linea.setAttribute('d', d);
    ancha.setAttribute('d', d);
    const ok = Math.abs(y - alturaVeta(X0, desp, fases, ctx.dif)) <= tol;
    if (ok && gracia <= 0) dentro += dt;
    rastro.push(y);
    if (rastro.length > 40) rastro.shift();
    corte.setAttribute('d', rastro.map((yy, i) => `${i ? 'L' : 'M'}${(X0 - (rastro.length - 1 - i) * 2).toFixed(1)} ${yy.toFixed(1)}`).join(' '));
    gubia.setAttribute('transform', `translate(${X0} ${y.toFixed(1)})`);
    gubia.classList.toggle('is-fuera', !ok);
    tiempo.textContent = String(Math.max(0, Math.ceil(total - t)));
    if (t >= total) { ctx.fin(dentro / total, `Sobre la veta el ${Math.round((dentro / total) * 100)} % del tiempo`); return false; }
    return true;
  });
}
