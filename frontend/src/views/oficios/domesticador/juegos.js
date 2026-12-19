// Minijuegos de doma (AgSt 2.62): uno por familia de criaturas, cada uno con
// su manera de ganarse a la bestia. Dan un puntaje de 0 a 1 → de −1 a +3 a la
// tirada (domain/oficios/domesticador/juegos.js). Siempre se puede domar sin
// jugar (+0). Botones táctiles y teclado (Espacio, flechas). Lo que se mueve
// se mueve con propiedades de estilo desde JS o atributos SVG (sin estilos en
// línea en el HTML: CSP).
import { html, setHtml } from '../../../ui/dom.js';
import { openDialog } from '../../../ui/feedback.js';
import { FAMILIAS } from '../../../domain/oficios/domesticador/datos.js';
import { bonoDeJuego, TEXTO_BONO, dificultad, secuenciasManada, COMIDAS, comidaPreferida } from '../../../domain/oficios/domesticador/juegos.js';

const reducido = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
const signo = (n) => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);

/** Preferencia del jugador: ¿minijuego al domar? (por navegador) */
const CLAVE = 'agarias.domesticador.juego';
export function juegoActivo() {
  try { return globalThis.localStorage?.getItem(CLAVE) !== 'no'; } catch { return true; }
}
export function activarJuego(on) {
  try { globalThis.localStorage?.setItem(CLAVE, on ? 'si' : 'no'); } catch { /* sin almacenamiento */ }
}

/**
 * Juega una sesión de doma. → { bono, texto } (o null si se cerró).
 * { animal, especie } — la familia de la especie elige el juego.
 */
export function jugarDoma({ animal, especie, seed = '' }) {
  const fam = FAMILIAS[especie.familia] ?? FAMILIAS.canido;
  const juego = JUEGOS[fam.juego] ?? manada;
  return openDialog({
    title: `${fam.icono} ${fam.titulo}: ${animal.nombre}`,
    size: 'md',
    className: 'dialog--dom-juego',
    render(body, close) {
      setHtml(body, html`<div class="dom-juego dom-juego--${fam.juego}">
        <p class="muted"><small>${fam.texto} Lo bien que lo hagas suma a la tirada (de −1 a +3).</small></p>
        <div class="dom-juego__zona" data-zona></div>
        <p class="dom-juego__estado" data-estado aria-live="polite"></p>
        <div class="dom-juego__pie">
          <button type="button" class="btn btn--ghost btn--sm" data-saltar>Domar sin minijuego (+0)</button>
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
        nivel: especie.nivel ?? 1,
        dif: dificultad(especie.nivel),
        especie,
        seed: `${seed}:${animal.id}`,
        vivo: () => body.isConnected,
        estado: (t) => { estadoEl.textContent = t; },
        tecla: (tipo, key, f) => teclas.set(`${tipo}:${key}`, f),
        fin: (puntos, detalle = '') => {
          const bono = bonoDeJuego(puntos);
          estadoEl.textContent = `${detalle ? `${detalle} · ` : ''}${TEXTO_BONO[bono]}: ${signo(bono)} a la tirada.`;
          seguir.hidden = false;
          seguir.focus();
          seguir.onclick = () => close({ bono, texto: `${fam.titulo}: ${TEXTO_BONO[bono]} (${signo(bono)})` });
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
const esperar = (ms) => new Promise((res) => { setTimeout(res, reducido() ? ms * 1.4 : ms); });

/** Un botón que se mantiene apretado (ratón, dedo o tecla). → { apretado() } */
function mantener(boton, ctx, key) {
  let on = false;
  const set = (v) => { on = v; boton.classList.toggle('is-on', v); };
  boton.addEventListener('pointerdown', (e) => { e.preventDefault(); boton.setPointerCapture?.(e.pointerId); set(true); });
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) boton.addEventListener(t, () => set(false));
  if (key) { ctx.tecla('keydown', key, () => set(true)); ctx.tecla('keyup', key, () => set(false)); }
  return { apretado: () => on };
}

// ── 1. Manada (cánidos): repetir la secuencia de órdenes ─────────────────

const ORDENES = [['🖐️', 'Quieto'], ['👇', 'Sentado'], ['👉', 'Ven'], ['✊', 'Firme']];

function manada(ctx) {
  const rondas = secuenciasManada(ctx.nivel, ctx.seed);
  setHtml(ctx.zona, html`<div class="dom-manada">
    <div class="dom-manada__bestia" data-bestia>${ctx.especie.icono}</div>
    <div class="dom-manada__ordenes">${ORDENES.map(([ic, n], i) => html`<button type="button" class="dom-orden" data-orden="${i}" disabled><span aria-hidden="true">${ic}</span>${n}<small>${i + 1}</small></button>`)}</div>
  </div>`);
  const botones = [...ctx.zona.querySelectorAll('[data-orden]')];
  const bestia = ctx.zona.querySelector('[data-bestia]');
  let puntos = 0;
  let cancelado = false;
  let entrada = null;
  botones.forEach((b, i) => { b.onclick = () => entrada?.(i); });
  ORDENES.forEach((_, i) => ctx.tecla('keydown', String(i + 1), () => entrada?.(i)));
  const mostrar = async (seq) => {
    botones.forEach((b) => { b.disabled = true; });
    const t = 650 - 250 * ctx.dif;
    for (const i of seq) {
      if (cancelado || !ctx.vivo()) return;
      botones[i].classList.add('is-on');
      await esperar(t);
      botones[i].classList.remove('is-on');
      await esperar(160);
    }
    botones.forEach((b) => { b.disabled = false; });
  };
  (async () => {
    for (let k = 0; k < rondas.length; k += 1) {
      const seq = rondas[k];
      ctx.estado(`Ronda ${k + 1} de ${rondas.length}: mira las órdenes…`);
      await esperar(500);
      await mostrar(seq);
      if (cancelado || !ctx.vivo()) return;
      ctx.estado(`Ronda ${k + 1}: ahora tú (${seq.length} órdenes).`);
      const bien = await new Promise((res) => {
        let pos = 0;
        entrada = (i) => {
          botones[i].classList.add('is-pulsado');
          setTimeout(() => botones[i].classList.remove('is-pulsado'), 150);
          if (i !== seq[pos]) { entrada = null; res(pos / seq.length); return; }
          pos += 1;
          if (pos === seq.length) { entrada = null; res(1); }
        };
      });
      puntos += bien;
      bestia.classList.toggle('is-contenta', bien === 1);
      bestia.classList.toggle('is-gruñe', bien < 1);
      ctx.estado(bien === 1 ? '🐾 ¡Te obedece!' : '😾 Titubeaste: te mira con desconfianza.');
      await esperar(700);
    }
    botones.forEach((b) => { b.disabled = true; });
    ctx.fin(puntos / rondas.length, `${Math.round((puntos / rondas.length) * 100)} % de las órdenes`);
  })();
  return () => { cancelado = true; };
}

// ── 2. Acecho paciente (felinos): avanzar sólo cuando no mira ──────────

function acecho(ctx) {
  setHtml(ctx.zona, html`<div class="dom-acecho">
    <div class="dom-acecho__pista"><span class="dom-acecho__tu" data-tu>🧍</span><span class="dom-acecho__bestia" data-bestia>${ctx.especie.icono}<b data-ojos>💤</b></span></div>
    <button type="button" class="btn btn--primary dom-acecho__btn" data-avanzar>👣 Avanzar (mantén apretado · Espacio)</button>
  </div>`);
  const tu = ctx.zona.querySelector('[data-tu]');
  const ojos = ctx.zona.querySelector('[data-ojos]');
  const btn = mantener(ctx.zona.querySelector('[data-avanzar]'), ctx, ' ');
  let progreso = 0;
  let pillado = 0;
  let t = 0;
  let fase = 'come';
  let cambio = 1.5 + Math.random() * 1.5;
  const limite = 30;
  const vel = 0.16 - 0.05 * ctx.dif;
  ctx.estado('Acércate mientras come. Cuando levante las orejas 👂, ¡quieto!');
  return bucle(ctx, (dt) => {
    t += dt;
    cambio -= dt;
    if (cambio <= 0) {
      if (fase === 'come') { fase = 'orejas'; cambio = 0.55 - 0.25 * ctx.dif; } else if (fase === 'orejas') { fase = 'mira'; cambio = 1 + Math.random() * 1.2; } else { fase = 'come'; cambio = 1.2 + Math.random() * (2 - ctx.dif); }
      ojos.textContent = { come: '💤', orejas: '👂', mira: '👀' }[fase];
    }
    if (btn.apretado()) {
      if (fase === 'mira') {
        pillado += 1;
        progreso = Math.max(0, progreso - 0.2);
        fase = 'come';
        cambio = 1.2;
        ojos.textContent = '💢';
        ctx.estado(`😾 ¡Te vio moverte! Retrocede (${pillado}).`);
      } else progreso = Math.min(1, progreso + vel * dt);
    }
    tu.style.left = `${4 + progreso * 76}%`;
    if (progreso >= 1) { ctx.fin(Math.max(0, 1 - pillado * 0.25), `Llegaste a su lado${pillado ? ` (te vio ${pillado} ${pillado === 1 ? 'vez' : 'veces'})` : ' sin que te viera'}`); return false; }
    if (t >= limite) { ctx.fin(progreso * 0.5, 'Se acabó el tiempo: se fue a dormir lejos'); return false; }
    return true;
  });
}

// ── 3. Rodeo (monturas): mantener el equilibrio ────────────────────────

function rodeo(ctx) {
  const zonaAncho = 0.42 - 0.18 * ctx.dif;
  setHtml(ctx.zona, html`<div class="dom-rodeo">
    <div class="dom-rodeo__bestia" data-bestia>${ctx.especie.icono}</div>
    <div class="dom-rodeo__barra"><i class="dom-rodeo__zona" data-zona-ok></i><b class="dom-rodeo__marca" data-marca>🤠</b></div>
    <div class="dom-rodeo__btns"><button type="button" class="btn btn--primary" data-izq>◀ Inclinarte</button><span data-tiempo>12</span><button type="button" class="btn btn--primary" data-der>Inclinarte ▶</button></div>
  </div>`);
  ctx.zona.querySelector('[data-zona-ok]').style.width = `${zonaAncho * 50}%`;
  ctx.zona.querySelector('[data-zona-ok]').style.left = `${50 - zonaAncho * 25}%`;
  const marca = ctx.zona.querySelector('[data-marca]');
  const bestia = ctx.zona.querySelector('[data-bestia]');
  const tiempo = ctx.zona.querySelector('[data-tiempo]');
  const izq = mantener(ctx.zona.querySelector('[data-izq]'), ctx, 'ArrowLeft');
  const der = mantener(ctx.zona.querySelector('[data-der]'), ctx, 'ArrowRight');
  let x = 0;
  let v = 0;
  let t = 0;
  let dentro = 0;
  let sacudida = 0.4;
  const total = 12;
  ctx.estado('¡Corcovea! Inclínate al lado contrario para seguir en el centro.');
  return bucle(ctx, (dt) => {
    t += dt;
    sacudida -= dt;
    if (sacudida <= 0) {
      v += (Math.random() < 0.5 ? -1 : 1) * (0.3 + Math.random() * (0.25 + 0.35 * ctx.dif));
      sacudida = 0.7 + Math.random() * (1 - 0.4 * ctx.dif);
      bestia.classList.toggle('is-salta');
    }
    v += ((der.apretado() ? 1.8 : 0) - (izq.apretado() ? 1.8 : 0)) * dt;
    v *= 1 - 1.6 * dt;
    x += v * dt;
    if (Math.abs(x) <= zonaAncho / 2) dentro += dt;
    marca.style.left = `${50 + Math.max(-1, Math.min(1, x)) * 46}%`;
    tiempo.textContent = String(Math.max(0, Math.ceil(total - t)));
    if (Math.abs(x) >= 1) { ctx.fin((dentro / total) * 0.8, '¡Te tiró al suelo!'); return false; }
    if (t >= total) { ctx.fin(dentro / total, `Aguantaste en el centro el ${Math.round((dentro / total) * 100)} % del tiempo`); return false; }
    return true;
  });
}

// ── 4. Señuelo (voladores): soltarlo en su punto del vuelo ─────────────

function senuelo(ctx) {
  setHtml(ctx.zona, html`<div class="dom-senuelo">
    <svg viewBox="0 0 320 170" class="dom-senuelo__cielo" role="img" aria-label="El vuelo de la criatura">
      <rect x="0" y="0" width="320" height="170" class="dom-senuelo__fondo"/>
      <rect y="0" width="40" height="170" class="dom-senuelo__marca" data-marca/>
      <text x="-30" y="85" class="dom-senuelo__ave" data-ave>${ctx.especie.icono}</text>
      <text x="150" y="160" class="dom-senuelo__tu">🧤</text>
    </svg>
    <button type="button" class="btn btn--primary" data-soltar>🪶 Soltar el señuelo (Espacio)</button>
  </div>`);
  const ave = ctx.zona.querySelector('[data-ave]');
  const marca = ctx.zona.querySelector('[data-marca]');
  const pasadas = 3;
  const dur = 2.6 - 1.1 * ctx.dif;
  let k = 0;
  let t = 0;
  let objetivo = 0;
  let soltado = false;
  const notas = [];
  const nueva = () => { objetivo = 70 + Math.random() * 180; marca.setAttribute('x', String(objetivo - 20)); t = 0; soltado = false; };
  nueva();
  const posX = () => -30 + (t / dur) * 380;
  const soltar = () => {
    if (soltado) return;
    soltado = true;
    const d = Math.abs(posX() + 12 - objetivo);
    const nota = Math.max(0, 1 - d / 60);
    notas.push(nota);
    ctx.estado(nota > 0.8 ? '🦅 ¡Lo atrapa al vuelo!' : nota > 0.4 ? '🪶 Lo persigue, casi.' : '💨 Ni lo miró.');
  };
  ctx.zona.querySelector('[data-soltar]').onclick = soltar;
  ctx.tecla('keydown', ' ', soltar);
  ctx.estado(`Pasada 1 de ${pasadas}: suelta cuando cruce la franja.`);
  return bucle(ctx, (dt) => {
    t += dt;
    const x = posX();
    ave.setAttribute('x', x.toFixed(1));
    ave.setAttribute('y', (78 + Math.sin((t / dur) * Math.PI * (2 + ctx.dif * 2)) * 45).toFixed(1));
    if (x > 330) {
      if (!soltado) { notas.push(0); ctx.estado('💨 Pasó de largo: no soltaste.'); }
      k += 1;
      if (k >= pasadas) { const p = notas.reduce((s, n) => s + n, 0) / pasadas; ctx.fin(p, `Puntería media ${Math.round(p * 100)} %`); return false; }
      nueva();
      ctx.estado(`Pasada ${k + 1} de ${pasadas}.`);
    }
    return true;
  });
}

// ── 5. Ofrenda (grandes bestias): la comida justa y acercarse despacio ──

const PISTAS = { carne: 'olfatea el aire buscando sangre', pescado: 'no deja de mirar el agua', miel: 'busca algo dulce entre los árboles', bayas: 'mordisquea los arbustos' };

function ofrenda(ctx) {
  const quiere = comidaPreferida(ctx.especie.id);
  let puntosComida = 0;
  let gruñidos = 0;
  setHtml(ctx.zona, html`<div class="dom-ofrenda">
    <div class="dom-ofrenda__bestia" data-bestia>${ctx.especie.icono}</div>
    <p><small>Pista: ${PISTAS[quiere]}.</small></p>
    <div class="dom-ofrenda__comidas" data-comidas>${COMIDAS.map((c) => html`<button type="button" class="dom-orden" data-comida="${c.id}"><span aria-hidden="true">${c.icono}</span>${c.nombre}</button>`)}</div>
    <div class="dom-ofrenda__acercar" data-acercar hidden>
      <label><small>Acerca la ofrenda despacio (arrastra o usa las flechas):</small><input type="range" min="0" max="100" value="0" data-mano></label>
    </div>
  </div>`);
  const bestia = ctx.zona.querySelector('[data-bestia]');
  const mano = ctx.zona.querySelector('[data-mano]');
  let ult = 0;
  let ultT = performance.now();
  const limite = 70 - 30 * ctx.dif;
  ctx.estado('Elige qué ofrecerle.');
  for (const b of ctx.zona.querySelectorAll('[data-comida]')) {
    b.onclick = () => {
      const ok = b.dataset.comida === quiere;
      puntosComida = ok ? 0.4 : 0.1;
      ctx.zona.querySelector('[data-comidas]').hidden = true;
      ctx.zona.querySelector('[data-acercar]').hidden = false;
      ctx.estado(ok ? '😋 ¡Le interesa! Ahora acércala sin gestos bruscos.' : '😒 No le interesa mucho… acércala igual, con cuidado.');
      mano.focus();
      ultT = performance.now();
    };
  }
  mano.oninput = () => {
    const ahora = performance.now();
    const v = Number(mano.value);
    const vel = ((v - ult) / Math.max(16, ahora - ultT)) * 1000;
    if (vel > limite && v > ult) {
      gruñidos += 1;
      mano.value = String(Math.max(0, ult - 15));
      bestia.classList.add('is-gruñe');
      setTimeout(() => bestia.classList.remove('is-gruñe'), 400);
      ctx.estado(`😾 ¡Gruñe! Demasiado rápido (${gruñidos}).`);
    }
    ult = Number(mano.value);
    ultT = ahora;
    if (ult >= 100) {
      mano.disabled = true;
      ctx.fin(puntosComida + 0.6 * Math.max(0, 1 - gruñidos * 0.2), `${puntosComida >= 0.4 ? 'Comida justa' : 'Comida equivocada'}${gruñidos ? `, gruñó ${gruñidos} ${gruñidos === 1 ? 'vez' : 'veces'}` : ', sin un gruñido'}`);
    }
  };
  return () => {};
}

// ── 6. Calor y calma (reptiles): la temperatura en la franja ───────────

function calor(ctx) {
  const ancho = 30 - 12 * ctx.dif;
  const bajo = 50 - ancho / 2;
  setHtml(ctx.zona, html`<div class="dom-calor">
    <div class="dom-calor__bestia" data-bestia>${ctx.especie.icono}</div>
    <div class="dom-calor__termo"><i class="dom-calor__franja" data-franja></i><b class="dom-calor__nivel" data-nivel></b></div>
    <div class="dom-calor__btns"><button type="button" class="btn btn--primary" data-avivar>🔥 Avivar las brasas (Espacio)</button><span data-tiempo>12</span></div>
  </div>`);
  const franja = ctx.zona.querySelector('[data-franja]');
  franja.style.bottom = `${bajo}%`;
  franja.style.height = `${ancho}%`;
  const nivel = ctx.zona.querySelector('[data-nivel]');
  const bestia = ctx.zona.querySelector('[data-bestia]');
  const tiempo = ctx.zona.querySelector('[data-tiempo]');
  let temp = 30;
  let impulso = 0;
  let t = 0;
  let dentro = 0;
  let racha = 2;
  const total = 12;
  const avivar = () => { impulso += 14; };
  ctx.zona.querySelector('[data-avivar]').onclick = avivar;
  ctx.tecla('keydown', ' ', avivar);
  ctx.estado('Se enfría sola: aviva las brasas, pero sin pasarte.');
  return bucle(ctx, (dt) => {
    t += dt;
    racha -= dt;
    if (racha <= 0) { temp -= 6 + Math.random() * 10 * (0.5 + ctx.dif); racha = 1.2 + Math.random() * 1.5; }
    const sube = Math.min(impulso, 40 * dt);
    impulso -= sube;
    temp = Math.max(0, Math.min(100, temp + sube - (7 + 5 * ctx.dif) * dt));
    const ok = temp >= bajo && temp <= bajo + ancho;
    if (ok) dentro += dt;
    nivel.style.height = `${temp}%`;
    bestia.classList.toggle('is-contenta', ok);
    bestia.classList.toggle('is-gruñe', temp > bajo + ancho);
    tiempo.textContent = String(Math.max(0, Math.ceil(total - t)));
    if (t >= total) { ctx.fin(dentro / total, `En la franja buena el ${Math.round((dentro / total) * 100)} % del tiempo`); return false; }
    return true;
  });
}

// ── 7. Corriente (criaturas de agua): nadar a su ritmo ─────────────────

function corriente(ctx) {
  setHtml(ctx.zona, html`<div class="dom-corriente">
    <div class="dom-corriente__agua"><i class="dom-corriente__marca"></i><b class="dom-corriente__ola" data-ola>${ctx.especie.icono}</b></div>
    <button type="button" class="btn btn--primary" data-brazada>🏊 Brazada (Espacio)</button>
  </div>`);
  const ola = ctx.zona.querySelector('[data-ola]');
  const golpes = 8;
  const periodo = 1.15 - 0.4 * ctx.dif;
  let t = 0;
  let n = 0;
  let puntos = 0;
  let marcado = false;
  const brazada = () => {
    if (marcado) return;
    marcado = true;
    const fase = (t % periodo) / periodo;
    const d = Math.abs(fase - 0.5);
    const p = d < 0.07 ? 1 : d < 0.15 ? 0.5 : 0;
    puntos += p;
    ola.classList.toggle('is-bien', p === 1);
    ctx.estado(p === 1 ? '🌊 ¡Justo a su ritmo!' : p ? '〰️ Casi.' : '💦 A destiempo.');
  };
  ctx.zona.querySelector('[data-brazada]').onclick = brazada;
  ctx.tecla('keydown', ' ', brazada);
  ctx.estado(`Da una brazada cuando pase por la marca (${golpes} veces).`);
  return bucle(ctx, (dt) => {
    const antes = Math.floor(t / periodo);
    t += dt;
    const ahora = Math.floor(t / periodo);
    if (ahora > antes) {
      if (!marcado) ctx.estado('💦 Te quedaste atrás.');
      marcado = false;
      n += 1;
      if (n >= golpes) { ctx.fin(puntos / golpes, `${Math.round((puntos / golpes) * 100)} % de brazadas a tiempo`); return false; }
    }
    ola.style.left = `${((t % periodo) / periodo) * 92}%`;
    return true;
  });
}

const JUEGOS = { manada, acecho, rodeo, senuelo, ofrenda, calor, corriente };
export const NOMBRES_JUEGO = Object.keys(JUEGOS);
