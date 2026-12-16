// Manual de armas de fuego (AgSt 2.46; 2.47: vive en la Forja → ⚙️ Armamentística):
// pólvoras, balas, puntas, calibres por el peso del arma y cada familia de armas
// con sus variantes, sus números y lo que dispara. Sólo consulta: las reglas
// viven en domain/armas-fuego.js.

import { html, setHtml } from '../../ui/dom.js';
import {
  POLVORAS, BALAS, PUNTAS, CALIBRES, CLASES, GRUPOS, CARGAS, FAMILIAS,
  armaFuego, textoMunicion, reglasDe, calibreDe, polvoraDe, grupoDe,
} from '../../domain/armas-fuego.js';
import './armas-fuego.css';

// El filtro se conserva al salir y volver.
const estado = { grupo: 'todos', texto: '' };

const norm = (t) => String(t ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const armasDe = (f) => (f.variantes?.length ? f.variantes.map((v) => armaFuego(f.id, v.id)) : [armaFuego(f.id)]);
const usanCalibre = (c) => FAMILIAS.filter((f) => armasDe(f).some((a) => a.calibres.includes(c))).map((f) => f.nombre);
const polvoraTxt = (a) => (a.polvoras.length === POLVORAS.length ? 'Negra o blanca' : `Sólo ${polvoraDe(a.polvoras[0]).nombre.replace('Pólvora ', '')}`);

function polvoras() {
  return html`<section class="af-sec" aria-labelledby="af-polvora"><h2 id="af-polvora">Pólvora</h2>
    <p class="muted">De la pólvora depende qué armas pueden usar el cartucho.</p>
    <div class="af-grid">${POLVORAS.map((p) => html`<article class="af-card">
      <h3>${p.nombre}</h3><p>${p.descripcion}</p><p class="af-regla">${p.regla}</p>
      <p class="muted"><small>Taller: ${p.taller.nivel > 1 ? `pide Ingeniero ${p.taller.nivel}` : 'cualquier Ingeniero'}.</small></p>
    </article>`)}</div></section>`;
}

function balas() {
  return html`<section class="af-sec" aria-labelledby="af-balas"><h2 id="af-balas">Balas</h2>
    <div class="af-grid">${BALAS.map((b) => html`<article class="af-card">
      <h3>${b.nombre}</h3><p>${b.descripcion}</p>
      ${b.regla ? html`<p class="af-regla">${b.regla}</p>` : ''}
      <p class="muted"><small>Calibres: ${b.calibres.map((c) => calibreDe(c).nombre).join(', ')} · ${b.polvoras.length === POLVORAS.length ? 'pólvora negra o blanca' : 'sólo pólvora blanca'}${b.puntas ? ` · ${PUNTAS.map((p) => p.nombre).join(' o ')} (las de escopeta no llevan punta)` : ''} · Taller: ${b.taller.complejidad.toLowerCase()}.</small></p>
    </article>`)}</div>
    <h3 class="af-sub">Puntas (cartuchos metálicos)</h3>
    <ul class="af-reglas">${PUNTAS.map((p) => html`<li><b>${p.nombre[0].toUpperCase()}${p.nombre.slice(1)}:</b> ${p.descripcion}${p.regla ? html` <span class="muted">${p.regla}</span>` : ''}</li>`)}</ul>
  </section>`;
}

function calibres() {
  return html`<section class="af-sec" aria-labelledby="af-calibres"><h2 id="af-calibres">Calibres</h2>
    <p class="muted"><small>Según el peso del arma, la bala: ${CLASES.map((k) => `${k.nombre.toLowerCase()} (${k.descripcion.toLowerCase().replace(/\.$/, '')})`).join('; ')}.</small></p>
    <div class="table-wrap"><table class="table af-tabla">
      <thead><tr><th scope="col">Calibre</th><th scope="col">Peso</th><th scope="col">Qué es</th><th scope="col">Lo usan</th></tr></thead>
      <tbody>${CALIBRES.map((c) => html`<tr><td class="af-nombre">${c.nombre[0].toUpperCase()}${c.nombre.slice(1)}</td><td>${c.clase[0].toUpperCase()}${c.clase.slice(1)}</td><td>${c.descripcion}</td><td>${usanCalibre(c.id).join(', ')}</td></tr>`)}</tbody>
    </table></div>
    <p class="muted"><small>Un arma sólo dispara la munición de su calibre, de una bala que admite y de una pólvora que aguanta. Las autocargables sólo aguantan pólvora blanca.</small></p>
  </section>`;
}

function fichaFamilia(f) {
  const armas = armasDe(f);
  const [a0] = armas;
  return html`<article class="card af-familia" id="af-${f.id}">
    <header class="af-familia__cab">
      <h3>${f.nombre}</h3>
      <span class="chips chips--static"><span class="badge">${grupoDe(f.grupo).nombre}</span><span class="badge badge--accent">${CARGAS[f.carga].nombre}</span><span class="badge">${f.complejidad}</span></span>
    </header>
    <p>${f.descripcion}</p>
    <p class="af-mun"><b>Munición:</b> ${textoMunicion(a0)}${armas.some((a) => textoMunicion(a) !== textoMunicion(a0)) ? ' (cambia en algunas variantes)' : ''}.</p>
    <div class="table-wrap"><table class="table af-tabla">
      <thead><tr><th scope="col">${armas.length > 1 ? 'Variante' : 'Arma'}</th><th scope="col">Daño</th><th scope="col">Alcance</th><th scope="col">Recarga</th><th scope="col">Pólvora</th><th scope="col">Peso</th></tr></thead>
      <tbody>${armas.map((a) => html`<tr>
        <td class="af-nombre">${a.nombre}${a.rafaga ? html` <span class="badge badge--warning">Ráfaga</span>` : ''}</td>
        <td>${a.dano}</td><td>${a.alcance} pies</td><td>${a.recarga}</td><td>${polvoraTxt(a)}</td><td>${a.peso} lb</td>
      </tr>`)}</tbody>
    </table></div>
    ${f.variantes?.length ? html`<ul class="af-variantes">${f.variantes.map((v) => html`<li><b>${armaFuego(f.id, v.id).nombre}.</b> ${v.descripcion}</li>`)}</ul>` : ''}
    <ul class="af-reglas">${[...new Set(armas.flatMap(reglasDe))].map((r) => html`<li>${r}</li>`)}</ul>
  </article>`;
}

function armas() {
  const t = norm(estado.texto.trim());
  const visibles = FAMILIAS.filter((f) => (estado.grupo === 'todos' || f.grupo === estado.grupo)
    && (!t || norm([f.nombre, f.descripcion, ...(f.variantes ?? []).map((v) => `${v.nombre} ${v.descripcion}`)].join(' ')).includes(t)));
  return html`${GRUPOS.filter((g) => visibles.some((f) => f.grupo === g.id)).map((g) => html`<section class="af-grupo">
      <h3 class="af-grupo__tit">${g.nombre} <small class="muted">· ${g.descripcion}</small></h3>
      ${visibles.filter((f) => f.grupo === g.id).map(fichaFamilia)}
    </section>`)}
    ${visibles.length ? '' : html`<p class="muted">Ningún arma coincide con la búsqueda.</p>`}`;
}

function controles() {
  return html`<div class="af-controles">
    <label class="field af-buscar"><span class="field__label">Buscar</span>
      <input class="input" type="search" placeholder="Cerrojo, ráfaga, sin casquillo…" value="${estado.texto}" data-af-texto aria-label="Buscar armas"></label>
    <div class="chips" role="group" aria-label="Grupo">${[{ id: 'todos', nombre: 'Todas' }, ...GRUPOS].map((g) => html`<button type="button" class="chip-toggle ${estado.grupo === g.id ? 'is-on' : ''}" aria-pressed="${estado.grupo === g.id}" data-af-grupo="${g.id}">${g.nombre}</button>`)}</div>
  </div>`;
}

/** Llena `el` con el Manual y lo deja funcionando (filtros, búsqueda e índice). */
export function manualArmas(el) {
  setHtml(el, html`
    <header class="af-cab"><h3>📖 Manual de armas de fuego</h3><p class="muted"><small>Pólvoras, balas, calibres y cada arma de Agarias: lo que dispara, sus números y sus reglas.</small></p></header>
    <nav class="af-indice" aria-label="Secciones"><a href="#af-polvora">Pólvora</a> · <a href="#af-balas">Balas</a> · <a href="#af-calibres">Calibres</a> · <a href="#af-armas">Armas</a> · <a href="#af-conseguir">Cómo conseguirlas</a></nav>
    ${polvoras()}
    ${balas()}
    ${calibres()}
    <section class="af-sec" aria-labelledby="af-armas"><h2 id="af-armas">Armas</h2>
      <div data-af-controles>${controles()}</div>
      <div data-af-lista>${armas()}</div>
    </section>
    <section class="af-sec" aria-labelledby="af-conseguir"><h2 id="af-conseguir">Cómo conseguirlas</h2>
      <ul class="af-reglas">
        <li><b>Forja → ⚙️ Armamentística:</b> cada arma se diseña y se forja por partes (las más fuertes piden metales duros o raros). En la Polvorería se hace la pólvora en un bol de piedra y en la Cartuchería, las balas.</li>
        <li><b>Taller del Ingeniero:</b> cada arma es una receta (eliges la variante al construirla) y la «Munición de armas de fuego» se hace eligiendo calibre, bala, pólvora y punta.</li>
        <li><b>El DM:</b> puede darte cualquier arma o munición desde «Dar objeto».</li>
        <li><b>En la ficha:</b> «＋ Añadir arma» las tiene todas. Al disparar, se gasta sólo la munición que esa arma puede usar.</li>
      </ul>
    </section>`);

  const refrescar = () => setHtml(el.querySelector('[data-af-lista]'), armas());
  el.addEventListener('input', (e) => {
    if (!e.target.matches('[data-af-texto]')) return;
    estado.texto = e.target.value;
    refrescar();
  });
  el.addEventListener('click', (e) => {
    const g = e.target.closest('[data-af-grupo]');
    if (g) {
      estado.grupo = g.dataset.afGrupo;
      setHtml(el.querySelector('[data-af-controles]'), controles());
      refrescar();
      return;
    }
    // Los enlaces del índice bajan a su sección sin cambiar de ruta.
    const a = e.target.closest('.af-indice a');
    if (a) {
      e.preventDefault();
      el.querySelector(a.getAttribute('href'))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });
}
