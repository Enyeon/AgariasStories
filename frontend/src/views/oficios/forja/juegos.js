// Minijuegos de la Forja (AgSt 1.63, fase 3). Al cerrar una etapa, antes de
// la tirada: temperatura (parar en el color justo), ritmo (golpear a tiempo)
// o calibrado (ajustar tres diales). Dan de −1 a +3 a esa tirada; siempre se
// puede «tirar sin minijuego» (+0). Teclado: Espacio o Intro para actuar.
import { html, setHtml } from '../../../ui/dom.js';
import { openDialog } from '../../../ui/feedback.js';
import {
  JUEGOS, bonoDeJuego, dificultad, zonaTemperatura, puntosTemperatura, puntosGolpe, objetivosCalibrado, puntosCalibrado, media,
} from '../../../domain/oficios/forja/juegos.js';

const reducido = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
const lento = () => (reducido() ? 0.6 : 1);

/** Preferencia del jugador: ¿minijuegos al cerrar cada etapa? (por navegador) */
const CLAVE = 'agarias.forja.juegos';
export function juegosActivos() {
  try { return globalThis.localStorage?.getItem(CLAVE) !== 'no'; } catch { return true; }
}
export function activarJuegos(on) {
  try { globalThis.localStorage?.setItem(CLAVE, on ? 'si' : 'no'); } catch { /* sin almacenamiento: queda en la sesión */ }
}

/**
 * Juega el minijuego de una etapa. → { juego, bono, texto, icono } o null si se cerró.
 * opts = { etapa, metodo, cd, seed }
 */
export function jugar(tipo, opts) {
  const j = JUEGOS[tipo];
  return openDialog({
    title: `${j.icono} ${opts.etapa.nombre}`,
    size: 'md',
    className: 'dialog--forja-juego',
    render(body, close) {
      let parar = () => {};
      const terminar = (puntos, extra = '') => {
        parar();
        body.querySelector('[data-saltar]')?.remove();
        const r = bonoDeJuego(puntos);
        const res = body.querySelector('[data-res]');
        setHtml(res, html`<p class="fj-res ${r.bono > 0 ? 'is-ok' : r.bono < 0 ? 'is-ko' : ''}"><b>${r.texto}</b> ${extra} · ${r.bono > 0 ? `+${r.bono}` : r.bono} a la tirada</p>
          <button type="button" class="btn btn--gold" data-seguir autofocus>Tirar</button>`);
        res.querySelector('[data-seguir]').focus();
        res.querySelector('[data-seguir]').onclick = () => close({ juego: tipo, icono: j.icono, bono: r.bono, texto: `${j.nombre}: ${r.texto}` });
      };
      setHtml(body, html`<div class="fj-juego">
        <p class="muted"><small>${j.texto} Lo bien que lo hagas suma a la tirada (de −1 a +3).</small></p>
        <div data-zona></div>
        <div data-res class="fj-res-wrap"></div>
        <div class="dialog__actions"><button type="button" class="btn btn--ghost" data-saltar>Tirar sin minijuego (+0)</button></div>
      </div>`);
      body.querySelector('[data-saltar]').onclick = () => { parar(); close({ juego: tipo, icono: j.icono, bono: 0, texto: `${j.nombre}: sin jugar` }); };
      const zona = body.querySelector('[data-zona]');
      const dif = dificultad(opts.cd);
      if (tipo === 'temperatura') parar = temperatura(zona, { ...opts, dif }, terminar);
      else if (tipo === 'ritmo') parar = ritmo(zona, { ...opts, dif }, terminar);
      else parar = calibrado(zona, { ...opts, dif }, terminar);
      // Si se cierra el diálogo, se para la animación.
      const dlg = body.closest('dialog');
      dlg?.addEventListener('close', () => parar(), { once: true });
    },
  });
}

/** El termómetro: un marcador va y viene; hay que pararlo dentro de la zona del método. */
function temperatura(el, { metodo, cd, dif }, terminar) {
  const z = zonaTemperatura(metodo, cd);
  setHtml(el, html`<div class="fj-termo" aria-hidden="true"><span class="fj-termo__zona"></span><span class="fj-termo__marca"></span></div>
    <p class="fj-termo__leyenda"><small>Negro · rojo · <b>rojo cereza</b> · naranja · amarillo · <b>blanco</b></small></p>
    <button type="button" class="btn btn--gold btn--lg fj-accion" data-accion>¡Ahora!</button>`);
  const zEl = el.querySelector('.fj-termo__zona');
  zEl.style.left = `${z.desde * 100}%`;
  zEl.style.width = `${(z.hasta - z.desde) * 100}%`;
  const marca = el.querySelector('.fj-termo__marca');
  const vel = (0.35 + dif * 0.55) * lento();
  let pos = 0;
  let dir = 1;
  let last = performance.now();
  let raf = 0;
  let vivo = true;
  const tick = (now) => {
    if (!vivo) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    pos += dir * vel * dt;
    if (pos >= 1) { pos = 1; dir = -1; }
    if (pos <= 0) { pos = 0; dir = 1; }
    marca.style.left = `${pos * 100}%`;
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  const boton = el.querySelector('[data-accion]');
  boton.focus();
  boton.onclick = () => {
    if (!vivo) return;
    vivo = false;
    cancelAnimationFrame(raf);
    boton.disabled = true;
    terminar(puntosTemperatura(pos, z), pos < z.desde ? '(frío)' : pos > z.hasta ? '(demasiado caliente)' : '(en su punto)');
  };
  return () => { vivo = false; cancelAnimationFrame(raf); };
}

/** El martillo: cinco golpes; cada anillo se cierra sobre el yunque y hay que golpear justo entonces. */
function ritmo(el, { cd, dif }, terminar) {
  const golpes = 5;
  const intervalo = (1100 - dif * 350) / lento();
  setHtml(el, html`<div class="fj-ritmo" aria-hidden="true"><span class="fj-ritmo__yunque"></span><span class="fj-ritmo__anillo"></span></div>
    <p class="fj-ritmo__marcador" aria-live="polite"><span data-golpes></span></p>
    <button type="button" class="btn btn--gold btn--lg fj-accion" data-accion>¡Golpe!</button>`);
  const anillo = el.querySelector('.fj-ritmo__anillo');
  const marcador = el.querySelector('[data-golpes]');
  const inicio = performance.now() + 700;
  const objetivos = Array.from({ length: golpes }, (_, i) => inicio + (i + 1) * intervalo);
  const puntos = Array(golpes).fill(null);
  let raf = 0;
  let vivo = true;
  const pintar = () => { marcador.textContent = puntos.map((p) => (p === null ? '○' : p >= 0.95 ? '★' : p > 0 ? '●' : '✕')).join(' '); };
  pintar();
  const fin = () => {
    vivo = false;
    cancelAnimationFrame(raf);
    el.querySelector('[data-accion]').disabled = true;
    const aciertos = puntos.filter((p) => p >= 0.95).length;
    terminar(media(puntos.map((p) => p ?? 0)), `(${aciertos}/${golpes} golpes perfectos)`);
  };
  const tick = (now) => {
    if (!vivo) return;
    const i = puntos.findIndex((p, k) => p === null && now <= objetivos[k] + intervalo / 2);
    // Golpes que se pasaron sin tocar: fallo.
    objetivos.forEach((t, k) => { if (puntos[k] === null && now > t + intervalo / 2) { puntos[k] = 0; pintar(); } });
    if (puntos.every((p) => p !== null)) return fin();
    if (i >= 0) {
      const falta = objetivos[i] - now;
      const escala = Math.max(1, 1 + Math.max(0, falta) / intervalo * 1.6);
      anillo.style.transform = `translate(-50%, -50%) scale(${escala.toFixed(3)})`;
      anillo.style.opacity = falta < -60 ? '0.3' : '1';
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  const boton = el.querySelector('[data-accion]');
  boton.focus();
  boton.onclick = () => {
    if (!vivo) return;
    const now = performance.now();
    let k = -1;
    let mejor = Infinity;
    objetivos.forEach((t, x) => { if (puntos[x] === null && Math.abs(now - t) < mejor) { mejor = Math.abs(now - t); k = x; } });
    if (k < 0 || mejor > intervalo / 2) return;
    puntos[k] = puntosGolpe(now - objetivos[k], cd);
    el.querySelector('.fj-ritmo').classList.remove('is-golpe');
    void el.offsetWidth;
    el.querySelector('.fj-ritmo').classList.add('is-golpe');
    pintar();
    if (puntos.every((p) => p !== null)) fin();
  };
  return () => { vivo = false; cancelAnimationFrame(raf); };
}

/** Tres diales con su punto escondido; la aguja dice lo cerca que estás. Hay poco tiempo. */
function calibrado(el, { cd, dif, seed }, terminar) {
  const objetivos = objetivosCalibrado(`${seed}|${cd}`);
  const segundos = Math.round((14 - dif * 5) / lento());
  setHtml(el, html`<div class="fj-calib">
    <div class="fj-calib__aguja" aria-hidden="true"><span></span></div>
    ${objetivos.map((_, i) => html`<label class="fj-calib__dial"><span>Dial ${i + 1}</span><input type="range" min="0" max="100" value="50" data-dial="${i}" aria-label="Dial ${i + 1}"></label>`)}
    <p class="fj-calib__tiempo" aria-live="polite"><span data-t>${segundos}</span> s</p>
  </div>
  <button type="button" class="btn btn--gold btn--lg fj-accion" data-accion>Fijar</button>`);
  const diales = [...el.querySelectorAll('[data-dial]')];
  const aguja = el.querySelector('.fj-calib__aguja span');
  const leer = () => diales.map((d) => Number(d.value));
  const mostrar = () => { aguja.style.width = `${Math.round(puntosCalibrado(leer(), objetivos, cd) * 100)}%`; };
  mostrar();
  for (const d of diales) d.addEventListener('input', mostrar);
  diales[0].focus();
  let quedan = segundos;
  let vivo = true;
  const tEl = el.querySelector('[data-t]');
  const fijar = () => {
    if (!vivo) return;
    vivo = false;
    clearInterval(timer);
    for (const d of diales) d.disabled = true;
    el.querySelector('[data-accion]').disabled = true;
    terminar(puntosCalibrado(leer(), objetivos, cd), `(${Math.round(puntosCalibrado(leer(), objetivos, cd) * 100)} % de precisión)`);
  };
  const timer = setInterval(() => {
    quedan -= 1;
    tEl.textContent = String(Math.max(0, quedan));
    if (quedan <= 0) fijar();
  }, 1000);
  el.querySelector('[data-accion]').onclick = fijar;
  return () => { vivo = false; clearInterval(timer); };
}
