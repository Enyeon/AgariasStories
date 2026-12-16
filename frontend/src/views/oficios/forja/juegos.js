// Minijuegos de la Forja (AgSt 1.63, fase 3). Al cerrar una etapa, antes de
// la tirada: temperatura (parar en el color justo), ritmo (golpear a tiempo)
// o calibrado (ajustar tres diales). Dan de −1 a +3 a esa tirada; siempre se
// puede «tirar sin minijuego» (+0). Teclado: Espacio o Intro para actuar.
import { html, setHtml } from '../../../ui/dom.js';
import { openDialog } from '../../../ui/feedback.js';
import {
  JUEGOS, bonoDeJuego, dificultad, zonaTemperatura, puntosTemperatura, puntosGolpe, objetivosCalibrado, puntosCalibrado, media,
  partidaEnsamblado, encaja, puntosEnsamblado, reglasDosificar, puntosDosificar,
} from '../../../domain/oficios/forja/juegos.js';
import { arquetipoDe } from '../../../domain/oficios/forja/arquetipos.js';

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
 * opts = { etapa, metodo, cd, seed, forma?, arquetipo?, mezcla? }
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
      else if (tipo === 'ensamblado') parar = ensamblado(zona, { ...opts, dif }, terminar);
      else if (tipo === 'dosificar') parar = dosificar(zona, { ...opts, dif }, terminar);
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

// ── 2.47: Ensamblado ───────────────────────────────────────────────────

const SVGNS = 'http://www.w3.org/2000/svg';
/** Una figura del plano como elemento SVG. */
function figura(p, clase) {
  let el;
  if (p.rect) {
    el = document.createElementNS(SVGNS, 'rect');
    const [x, y, w, h] = p.rect;
    Object.entries({ x, y, width: w, height: h, rx: 3 }).forEach(([k, v]) => el.setAttribute(k, v));
  } else if (p.circle) {
    el = document.createElementNS(SVGNS, 'circle');
    const [cx, cy, r] = p.circle;
    Object.entries({ cx, cy, r }).forEach(([k, v]) => el.setAttribute(k, v));
  } else {
    el = document.createElementNS(SVGNS, 'polygon');
    el.setAttribute('points', p.poly);
  }
  el.setAttribute('class', clase);
  return el;
}
/** Caja de una figura (para dibujar la pieza sola en la bandeja). */
function caja(p) {
  if (p.rect) return p.rect;
  if (p.circle) { const [cx, cy, r] = p.circle; return [cx - r, cy - r, r * 2, r * 2]; }
  const xs = p.poly.split(' ').map((q) => q.split(',').map(Number));
  const minX = Math.min(...xs.map((q) => q[0])); const minY = Math.min(...xs.map((q) => q[1]));
  return [minX, minY, Math.max(...xs.map((q) => q[0])) - minX, Math.max(...xs.map((q) => q[1])) - minY];
}
function miniatura(p) {
  const svg = document.createElementNS(SVGNS, 'svg');
  const [x, y, w, h] = caja(p);
  const m = 4;
  svg.setAttribute('viewBox', `${x - m} ${y - m} ${Math.max(w, 8) + m * 2} ${Math.max(h, 8) + m * 2}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'fj-ens__mini');
  svg.append(figura(p, `fj-p fj-p--${p.color}`));
  return svg;
}

/**
 * Plano punteado + bandeja de piezas: eliges una pieza y tocas su lugar en el
 * plano. Van en orden (el cajón antes que el cañón…) y algunas piezas sobran.
 * Teclado: Tab por las piezas y las ranuras, Intro o Espacio para elegir.
 */
function ensamblado(el, { cd, seed, forma, arquetipo }, terminar) {
  const partida = partidaEnsamblado(arquetipo ?? arquetipoDe(forma) ?? 'mecanismo', { cd, seed });
  const limite = Math.round(partida.segundos / lento());
  setHtml(el, html`<div class="fj-ens">
    <p class="fj-ens__titulo"><b>Plano: ${partida.nombre}</b> <span class="muted">· <span data-t>${limite}</span> s · errores: <span data-err>0</span></span></p>
    <div class="fj-ens__plano" data-plano></div>
    <p class="fj-ens__aviso" aria-live="polite" data-aviso>Elige una pieza de la bandeja.</p>
    <div class="fj-ens__bandeja" role="group" aria-label="Piezas" data-bandeja></div>
  </div>`);
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('viewBox', '0 0 400 160');
  svg.setAttribute('class', 'fj-ens__svg');
  svg.setAttribute('role', 'group');
  svg.setAttribute('aria-label', `Plano de ${partida.nombre}`);
  const ranuras = new Map();
  for (const r of partida.ranuras) {
    const g = document.createElementNS(SVGNS, 'g');
    g.setAttribute('tabindex', '0');
    g.setAttribute('role', 'button');
    g.setAttribute('aria-label', `Lugar ${r.orden} del plano`);
    g.setAttribute('class', 'fj-ens__ranura');
    g.dataset.ranura = r.id;
    g.append(figura(r, 'fj-ens__hueco'));
    svg.append(g);
    ranuras.set(r.id, g);
  }
  el.querySelector('[data-plano]').append(svg);
  const bandeja = el.querySelector('[data-bandeja]');
  for (const p of partida.piezas) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'fj-ens__pieza';
    b.dataset.pieza = p.id;
    b.append(miniatura(p));
    const t = document.createElement('span');
    t.textContent = p.nombre;
    b.append(t);
    bandeja.append(b);
  }
  const aviso = el.querySelector('[data-aviso]');
  const errEl = el.querySelector('[data-err]');
  const tEl = el.querySelector('[data-t]');
  const puestas = [];
  let sel = null;
  let errores = 0;
  let vivo = true;
  const t0 = performance.now();
  const timer = setInterval(() => {
    const s = Math.round((performance.now() - t0) / 1000);
    tEl.textContent = String(limite - s);
    tEl.parentElement.classList.toggle('is-tarde', s > limite);
  }, 250);
  const error = (txt) => {
    errores += 1;
    errEl.textContent = String(errores);
    aviso.textContent = txt;
    el.querySelector('.fj-ens').classList.remove('is-error');
    void el.offsetWidth;
    el.querySelector('.fj-ens').classList.add('is-error');
  };
  const elegir = (b) => {
    if (!vivo || b.disabled) return;
    bandeja.querySelectorAll('.is-sel').forEach((x) => x.classList.remove('is-sel'));
    sel = b.dataset.pieza;
    b.classList.add('is-sel');
    aviso.textContent = `${partida.piezas.find((p) => p.id === sel).nombre}: ¿dónde va?`;
  };
  const poner = (g) => {
    if (!vivo) return;
    if (!sel) { aviso.textContent = 'Primero elige una pieza de la bandeja.'; return; }
    const r = encaja(partida, sel, g.dataset.ranura, puestas);
    const pieza = partida.piezas.find((p) => p.id === sel);
    if (!r.ok) {
      error(r.motivo === 'sobra' ? `«${pieza.nombre}» no es de este plano: sobra.` : r.motivo === 'orden' ? `Todavía no: antes va «${r.antes.nombre}».` : `«${pieza.nombre}» no va ahí.`);
      return;
    }
    puestas.push(pieza.id);
    g.replaceChildren(figura(pieza, `fj-p fj-p--${pieza.color} fj-p--puesta`));
    g.classList.add('is-puesta');
    g.removeAttribute('tabindex');
    const b = bandeja.querySelector(`[data-pieza="${pieza.id}"]`);
    b.disabled = true;
    b.classList.remove('is-sel');
    sel = null;
    aviso.textContent = `«${pieza.nombre}» encaja.`;
    if (puestas.length === partida.ranuras.length) {
      vivo = false;
      clearInterval(timer);
      const s = Math.round((performance.now() - t0) / 1000);
      bandeja.querySelectorAll('button').forEach((x) => { x.disabled = true; });
      el.querySelector('.fj-ens').classList.add('is-listo');
      terminar(puntosEnsamblado({ errores, segundos: s, limite }), `(${s} s, ${errores} error${errores === 1 ? '' : 'es'})`);
    }
  };
  bandeja.addEventListener('click', (e) => { const b = e.target.closest('[data-pieza]'); if (b) elegir(b); });
  svg.addEventListener('click', (e) => { const g = e.target.closest('[data-ranura]'); if (g && !g.classList.contains('is-puesta')) poner(g); });
  svg.addEventListener('keydown', (e) => {
    const g = e.target.closest('[data-ranura]');
    if (g && (e.key === 'Enter' || e.key === ' ') && !g.classList.contains('is-puesta')) { e.preventDefault(); poner(g); }
  });
  bandeja.querySelector('button')?.focus();
  return () => { vivo = false; clearInterval(timer); };
}

// ── 2.47: Dosificar ────────────────────────────────────────────────────

/**
 * El bol: cada ingrediente se vierte mientras mantienes apretado (ratón, dedo
 * o Espacio) y se fija al soltar. La marca dice hasta dónde debe llegar.
 */
function dosificar(el, { cd, mezcla }, terminar) {
  const ing = mezcla?.length ? mezcla : [{ nombre: 'Pólvora', color: '#444', pct: 100 }];
  const { velocidad } = reglasDosificar(cd);
  const vel = velocidad * lento();
  const objetivos = [];
  let acum = 0;
  for (const x of ing) { acum += x.pct; objetivos.push(acum); }
  setHtml(el, html`<div class="fj-dos">
    <div class="fj-dos__bol" aria-hidden="true">
      <div class="fj-dos__capas" data-capas>${ing.map(() => html`<span class="fj-dos__capa" data-capa></span>`)}</div>
      ${objetivos.map((o) => html`<span class="fj-dos__marca" data-marca="${o}"></span>`)}
    </div>
    <ol class="fj-dos__lista">${ing.map((x, i) => html`<li data-ing="${i}"><span class="fj-dos__color" data-color="${i}"></span> ${x.nombre} <small class="muted">hasta la marca ${i + 1} (${x.pct} %)</small> <b data-real="${i}"></b></li>`)}</ol>
    <p class="fj-dos__aviso" aria-live="polite" data-aviso>Vierte: ${ing[0].nombre}.</p>
  </div>
  <button type="button" class="btn btn--gold btn--lg fj-accion" data-accion>Mantén para verter</button>`);
  const capas = [...el.querySelectorAll('[data-capa]')];
  capas.forEach((c, i) => { c.style.background = ing[i].color; c.style.height = '0%'; });
  el.querySelectorAll('[data-color]').forEach((c) => { c.style.background = ing[Number(c.dataset.color)].color; });
  el.querySelectorAll('[data-marca]').forEach((m) => { m.style.bottom = `${Number(m.dataset.marca) * 0.85}%`; });
  const reales = ing.map(() => 0);
  let i = 0;
  let vertiendo = false;
  let raf = 0;
  let last = 0;
  let vivo = true;
  const boton = el.querySelector('[data-accion]');
  const aviso = el.querySelector('[data-aviso]');
  const total = () => reales.reduce((t, x) => t + x, 0);
  const tick = (now) => {
    if (!vivo || !vertiendo) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    reales[i] = Math.min(reales[i] + vel * dt, 100 - (total() - reales[i]));
    capas[i].style.height = `${reales[i] * 0.85}%`;
    if (total() >= 100) return soltar();
    raf = requestAnimationFrame(tick);
  };
  const apretar = (e) => {
    if (!vivo || vertiendo) return;
    e?.preventDefault?.();
    vertiendo = true;
    last = performance.now();
    boton.classList.add('is-on');
    raf = requestAnimationFrame(tick);
  };
  function soltar() {
    if (!vivo || !vertiendo) return;
    vertiendo = false;
    cancelAnimationFrame(raf);
    boton.classList.remove('is-on');
    el.querySelector(`[data-real="${i}"]`).textContent = `${Math.round(reales[i])} %`;
    i += 1;
    if (i >= ing.length || total() >= 100) {
      vivo = false;
      boton.disabled = true;
      const pedidos = ing.map((x) => x.pct);
      const p = puntosDosificar(reales, pedidos, cd);
      terminar(p, `(${ing.map((x, k) => `${x.nombre.toLowerCase()} ${Math.round(reales[k])}/${x.pct} %`).join(' · ')})`);
      return;
    }
    aviso.textContent = `Vierte: ${ing[i].nombre}.`;
  }
  boton.addEventListener('pointerdown', apretar);
  boton.addEventListener('pointerup', soltar);
  boton.addEventListener('pointerleave', soltar);
  boton.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) apretar(e); });
  boton.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); soltar(); } });
  boton.addEventListener('click', (e) => e.preventDefault());
  boton.focus();
  return () => { vivo = false; cancelAnimationFrame(raf); };
}
