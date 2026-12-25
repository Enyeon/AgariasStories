// Cuadrícula de un terreno personal (AgSt 2.74): ver la distribución, colocar
// y mover construcciones, aparcar vehículos o guardarlos en un edificio, y
// elegir dónde levantar una obra. Toda la validación está en
// domain/territorio/cuadricula.js y domain/shop/estate.js; aquí sólo se
// pinta y se pide.
import { h } from './dom.js';
import { sitiosValidos, ladoDe, textoTamano, puedeGuardar } from '../../domain/territorio/cuadricula.js';
import { vehiculosEn } from '../../domain/shop/estate.js';

/** Lo que se está colocando en cada terreno: { tipo: 'edificio'|'vehiculo'|'obra', ... } */
const modos = new Map();
const CLASE = { tierra: 'de tierra', agua: 'de agua', aire: 'que vuela' };

/**
 * @param {object} p        propiedad (de service.myProperties())
 * @param {object} opts     { service, run, rerender, toast }
 */
export function gridBlock(p, { service, run, rerender, toast }) {
  if (p.prop.rental) return null;
  const g = service.terrainGrid(p.plot.id);
  if (!g) return null;
  const ctx = service.ctx;
  const plotId = p.plot.id;
  const modo = modos.get(plotId) ?? null;
  const vehiculos = service.myVehicles();
  const def = (id) => ctx.estate.buildings.get(id);
  const L = g.lado;

  const ladoModo = !modo ? 0
    : modo.tipo === 'edificio' ? ladoDe(def(p.prop.buildings[modo.index])?.tamano)
      : modo.tipo === 'obra' ? ladoDe(def(modo.buildingId)?.tamano)
        : ladoDe(vehiculos.find((v) => v.uid === modo.uid)?.tamano);
  const ignorar = modo?.tipo === 'edificio' ? `b${modo.index}` : modo?.tipo === 'vehiculo' ? `v:${modo.uid}` : null;
  const validos = ladoModo ? sitiosValidos(ladoModo, g.elementos, L, { ignorar }) : new Set();
  const salir = () => { modos.delete(plotId); rerender(); };

  const colocar = async (x, y) => {
    if (!modo) return;
    if (!validos.has(`${x},${y}`)) return toast('Ahí no cabe: elige una casilla resaltada (deja una casilla libre alrededor de lo demás).', 'error');
    let ok;
    if (modo.tipo === 'edificio') ok = await run('place', { plotId, index: modo.index, x, y });
    else if (modo.tipo === 'vehiculo') ok = await run('park', { plotId, uid: modo.uid, x, y });
    else ok = await run('build', { plotId, buildingId: modo.buildingId, orden: modo.orden ?? 'comun', pos: { x, y } });
    if (ok) { modos.delete(plotId); rerender(); }
  };

  // ── la rejilla ──
  const celdas = [];
  for (let y = 0; y < L; y += 1) for (let x = 0; x < L; x += 1) {
    const ok = validos.has(`${x},${y}`);
    celdas.push(h('button', {
      type: 'button', class: ['terr-cell', ok && 'is-valid'], style: `grid-column:${x + 1};grid-row:${y + 1}`,
      'aria-label': `Casilla ${x + 1}, ${y + 1}${ok ? ': se puede colocar aquí' : ''}`, tabindex: modo ? '0' : '-1',
      onclick: () => colocar(x, y),
    }));
  }
  const sel = modos.get(`${plotId}:sel`) ?? null;
  const piezas = g.elementos.map((e) => h('button', {
    type: 'button', class: ['terr-item', `terr-item--${e.tipo}`, sel === e.id && 'is-selected', modo && 'is-ghosted'],
    style: `grid-column:${e.x + 1} / span ${e.lado};grid-row:${e.y + 1} / span ${e.lado}`,
    title: `${e.nombre} · ${e.lado}×${e.lado}`,
    onclick: () => { if (modo) return; modos.set(`${plotId}:sel`, sel === e.id ? null : e.id); rerender(); },
  }, h('span', { class: 'terr-item__icon', 'aria-hidden': 'true' }, e.icono ?? '▫️'), e.lado > 1 ? h('span', { class: 'terr-item__name' }, e.nombre) : null,
  e.tipo === 'edificio' && vehiculosEn(p.prop, e.index).length ? h('span', { class: 'terr-item__badge', title: 'Vehículos guardados' }, `🛞${vehiculosEn(p.prop, e.index).length}`) : null));
  const usadas = g.elementos.reduce((t, e) => t + e.lado * e.lado, 0);

  const mapa = h('div', { class: ['terr-grid', modo && 'is-placing'], style: `--terr-n:${L}`, role: 'group', 'aria-label': `Cuadrícula de ${L} × ${L} casillas` }, celdas, piezas);

  // ── lo elegido ──
  const elegido = g.elementos.find((e) => e.id === sel) ?? null;
  const panelElegido = () => {
    if (!elegido || modo) return null;
    if (elegido.tipo === 'edificio') {
      const b = def(p.prop.buildings[elegido.index]);
      const dentro = vehiculosEn(p.prop, elegido.index);
      const candidatos = vehiculos.filter((v) => v.donde?.en !== elegido.index || v.donde?.plotId !== plotId);
      const pick = h('select', { class: 'sort-select', 'aria-label': 'Vehículo para guardar' }, [h('option', { value: '' }, 'Guardar un vehículo aquí…'),
        ...candidatos.map((v) => { const ok = puedeGuardar(b, v, dentro); return h('option', { value: v.uid, disabled: !ok.ok, title: ok.motivo ?? '' }, `${v.icono} ${v.nombre} · ${textoTamano(v.tamano)}${ok.ok ? '' : ' (no cabe)'}`); })]);
      return h('div', { class: 'terr-panel' },
        h('p', { class: 'small' }, h('b', {}, `${b.icon} ${b.label}`), ` · ${textoTamano(b.tamano)}${b.vehiculos?.length ? ` · para vehículos ${b.vehiculos.map((c) => CLASE[c]).join(' y ')}` : ''}`),
        dentro.length ? h('ul', { class: 'small' }, dentro.map((v) => h('li', {}, `${v.icono} ${v.nombre} · ${textoTamano(v.tamano)} `,
          h('button', { class: 'btn btn-sm btn-ghost', onclick: () => run('unpark', { plotId, uid: v.uid }) }, 'Sacar')))) : null,
        h('div', { class: 'talk-controls' },
          h('button', { class: 'btn btn-sm', onclick: () => { modos.set(plotId, { tipo: 'edificio', index: elegido.index }); rerender(); } }, '✥ Mover'),
          h('button', { class: 'btn btn-sm btn-ghost', onclick: () => run('unplace', { plotId, index: elegido.index }) }, 'Retirar del mapa'),
          candidatos.length ? [pick, h('button', { class: 'btn btn-sm', onclick: () => (pick.value ? run('park', { plotId, uid: pick.value, en: elegido.index }) : toast('Elige un vehículo.', 'error')) }, 'Guardar')] : null),
        h('p', { class: 'small muted' }, b.vehiculos?.length
          ? 'Edificio para vehículos: guarda los que quepan en su superficie, sin la regla del triple.'
          : `Un edificio normal guarda vehículos de tierra si su superficie es al menos el triple de la de todos los que guarda (${ladoDe(b.tamano) ** 2} casillas: hasta ${Math.floor(ladoDe(b.tamano) ** 2 / 3)} de vehículos).`));
    }
    if (elegido.tipo === 'vehiculo') {
      return h('div', { class: 'terr-panel' }, h('p', { class: 'small' }, h('b', {}, `${elegido.icono} ${elegido.nombre}`), ` · ${elegido.lado}×${elegido.lado} · aparcado`),
        h('div', { class: 'talk-controls' },
          h('button', { class: 'btn btn-sm', onclick: () => { modos.set(plotId, { tipo: 'vehiculo', uid: elegido.uid }); rerender(); } }, '✥ Mover'),
          h('button', { class: 'btn btn-sm btn-ghost', onclick: () => run('unpark', { plotId, uid: elegido.uid }) }, 'Sacar del terreno')));
    }
    return h('div', { class: 'terr-panel' }, h('p', { class: 'small' }, `${elegido.icono} ${elegido.nombre}: ${elegido.tipo === 'obra' ? 'la obra ocupa su sitio hasta que termine.' : 'se repara desde «Construir».'}`));
  };

  // ── sin colocar y vehículos ──
  const sinColocar = g.sinColocar.length ? h('div', { class: 'terr-list' }, h('p', { class: 'small' }, h('b', {}, '📦 Sin colocar'), ' · siguen funcionando; colócalos cuando quieras:'),
    h('ul', { class: 'small' }, g.sinColocar.map(({ index, building: b }) => h('li', {}, `${b.icon} ${b.label} · ${textoTamano(b.tamano)} `,
      h('button', { class: 'btn btn-sm', onclick: () => { modos.set(plotId, { tipo: 'edificio', index }); rerender(); } }, 'Colocar'))))) : null;

  const misVeh = vehiculos.length ? h('div', { class: 'terr-list' }, h('p', { class: 'small' }, h('b', {}, '🛞 Tus vehículos')),
    h('ul', { class: 'small' }, vehiculos.map((v) => {
      const aqui = v.donde?.plotId === plotId;
      const donde = !v.donde ? 'contigo' : !aqui ? `en otro terreno tuyo` : Number.isInteger(v.donde.en) ? `guardado en ${def(p.prop.buildings[v.donde.en])?.label ?? 'un edificio'}` : 'aparcado aquí';
      return h('li', {}, `${v.icono} ${v.nombre} · ${textoTamano(v.tamano)}${v.motor === 'patas' ? ' · con patas' : ''} · ${donde} `,
        h('button', { class: 'btn btn-sm', disabled: v.clase === 'agua' && !g.rio, title: v.clase === 'agua' && !g.rio ? 'Un barco sólo queda fuera en un terreno con río' : 'Elige la casilla en el mapa', onclick: () => { modos.set(plotId, { tipo: 'vehiculo', uid: v.uid }); rerender(); } }, aqui && !Number.isInteger(v.donde?.en) ? '✥ Mover' : 'Aparcar aquí'),
        aqui ? h('button', { class: 'btn btn-sm btn-ghost', onclick: () => run('unpark', { plotId, uid: v.uid }) }, 'Sacar') : null);
    })), h('p', { class: 'small muted' }, 'Para guardar uno dentro de un edificio, toca el edificio en el mapa.')) : null;

  const aviso = modo ? h('div', { class: 'terr-mode callout small' },
    `${modo.tipo === 'obra' ? `🏗️ Elige dónde levantar ${def(modo.buildingId)?.label}` : modo.tipo === 'edificio' ? `✥ Elige dónde poner ${def(p.prop.buildings[modo.index])?.label}` : `🛞 Elige dónde aparcar ${vehiculos.find((v) => v.uid === modo.uid)?.nombre ?? 'el vehículo'}`}: ${validos.size ? 'toca una casilla resaltada (es la esquina de arriba a la izquierda).' : 'no queda ningún sitio válido.'} `,
    h('button', { class: 'btn btn-sm btn-ghost', onclick: salir }, 'Cancelar')) : null;

  return h('details', { class: 'terr-block', open: Boolean(modo || sel || modos.get(`${plotId}:open`)), ontoggle: (ev) => modos.set(`${plotId}:open`, ev.target.open) },
    h('summary', { class: 'small' }, `🗺️ Distribución · ${L}×${L} casillas · ${usadas} ocupadas, ${L * L - usadas} libres${g.sinColocar.length ? ` · ${g.sinColocar.length} sin colocar` : ''}`),
    aviso, mapa, panelElegido(), sinColocar, misVeh,
    h('p', { class: 'small muted' }, 'Cada casilla es un solar de unos 10 m. Entre dos cosas colocadas tiene que quedar al menos una casilla libre, también en diagonal; un vehículo guardado dentro de un edificio no cuenta.'));
}

/** Pide a la cuadrícula que elija sitio para una obra. */
export function elegirSitioObra(plotId, buildingId, orden) {
  modos.set(plotId, { tipo: 'obra', buildingId, orden });
  modos.set(`${plotId}:open`, true);
}
