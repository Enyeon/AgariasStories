// AgSt 2.74: Construcción ampliada (estructuras de todo tipo con tamaño
// unificado, vehículos con patas), cuadrícula de los Terrenos personales con
// separación y garajes, y el Tablón de empleo en la Tienda › Gremio.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createCharacter } from '../src/domain/schema.js';
import { createWorld, advanceDays } from '../src/domain/shop/simulation.js';
import { buildShopContext } from '../src/services/shop.js';
import * as estate from '../src/domain/shop/estate.js';
import { OFICIO_DEFS } from '../src/domain/shop/propios.js';
import { TAMANOS, validarSitio, primerSitio, puedeGuardar, sitiosValidos, rejillaDe, tamanoVehiculo, claseVehiculo, ocupacion } from '../src/domain/territorio/cuadricula.js';
import { CONS } from '../src/domain/oficios/construccion/datos.js';
import { patron } from '../src/domain/oficios/carpinteria/datos.js';
import estateData from '../src/data/shop/estate.json';

const ctx = buildShopContext();
const CHAR = 'pj-274';
const fresh = () => createWorld(ctx, { seed: 'agst274', warmupDays: 0 });
const SRC = (f) => readFileSync(join(process.cwd(), 'src', f), 'utf8');

function hero(gp = 20000) {
  const c = createCharacter();
  c.identity.name = 'Odo';
  c.equipment.coins = { cp: 0, sp: 0, gp, pp: 0 };
  c.settings = { ...(c.settings ?? {}), personajeDm: true };
  return c;
}
function own(plotId, here) {
  const res = estate.buyPlot(fresh(), ctx, { charId: CHAR, plotId, character: hero(), here });
  expect(res.error).toBeUndefined();
  return res.world;
}
/** Construye y termina una obra. */
function levantar(world, plotId, buildingId, here, pos = null) {
  const r = estate.startWorks(world, ctx, { charId: CHAR, plotId, buildingId, character: hero(), here, pos });
  expect(r.error).toBeUndefined();
  const dias = r.world.estate.properties[plotId].works.ends - r.world.day + 1;
  return advanceDays(r.world, ctx, dias).world;
}
const veh = (uid, tamano, clase = 'tierra') => ({ uid, nombre: `Vehículo ${uid}`, icono: '🛞', tamano, clase });

describe('tamaños unificados', () => {
  it('pequeña 1×1 … gigante 5×5', () => {
    expect(Object.fromEntries(Object.entries(TAMANOS).map(([k, t]) => [k, t.lado]))).toEqual({ pequena: 1, mediana: 2, grande: 3, enorme: 4, gigante: 5 });
  });
  it('cada estructura con tamaño cuesta y dura al menos lo de su tamaño', () => {
    for (const b of estateData.buildings.filter((x) => x.tamano)) {
      const t = TAMANOS[b.tamano];
      expect(t, b.id).toBeTruthy();
      expect(b.cost, b.id).toBeGreaterThanOrEqual(t.costeMin);
      expect(b.days, b.id).toBeGreaterThanOrEqual(t.diasMin);
    }
  });
  it('hay estructuras de las cinco funciones y de los cinco tamaños, con materiales distintos', () => {
    const b = estateData.buildings;
    for (const f of ['residencial', 'comercial', 'militar', 'productiva', 'especial']) expect(b.some((x) => x.funcion === f), f).toBe(true);
    for (const t of Object.keys(TAMANOS)) expect(b.some((x) => x.tamano === t), t).toBe(true);
    const recetas = new Set(b.map((x) => (x.materials ?? []).map((m) => m.recurso).sort().join('+')));
    expect(recetas.size).toBeGreaterThan(b.length * 0.7);
    for (const x of b) for (const m of x.materials ?? []) expect(OFICIO_DEFS[m.oficio].valorCp(m.recurso, 'comun'), `${x.id}: ${m.recurso}`).toBeGreaterThan(0);
  });
  it('las construcciones que ya existían siguen con su id, coste y efectos', () => {
    const local = estateData.buildings.find((x) => x.id === 'local');
    expect(local).toMatchObject({ cost: 20000, days: 6, effects: { business: true, slots: 4 } });
    expect(estateData.buildings.find((x) => x.id === 'escaparate').tamano).toBeUndefined();
  });
});

describe('vehículos', () => {
  it('todos tienen tamaño y motor; los de patas van de mediano a gigante', () => {
    for (const t of CONS.vehiculos.tipos) {
      expect(TAMANOS[t.tamano], t.id).toBeTruthy();
      expect(CONS.territorio.motores[t.motor], t.id).toBeTruthy();
      for (const p of t.piezas) expect(patron(p.patron), `${t.id}: ${p.patron}`).toBeTruthy();
      for (const m of t.materiales) expect(OFICIO_DEFS[m.oficio].valorCp(m.recurso, 'comun'), `${t.id}: ${m.recurso}`).toBeGreaterThan(0);
    }
    const patas = CONS.vehiculos.tipos.filter((t) => t.motor === 'patas').map((t) => t.tamano);
    expect(patas).toEqual(['mediana', 'grande', 'enorme', 'gigante']);
  });
  it('los de siempre no cambiaron (casillas, días, piezas)', () => {
    const carreta = CONS.vehiculos.tipos.find((t) => t.id === 'carreta');
    expect(carreta).toMatchObject({ objetos: 40, armas: 6, dias: 4, maestria: 1 });
  });
  it('más grande, más días y más rango', () => {
    const patas = CONS.vehiculos.tipos.filter((t) => t.motor === 'patas');
    for (let i = 1; i < patas.length; i += 1) {
      expect(patas[i].dias).toBeGreaterThan(patas[i - 1].dias);
      expect(patas[i].maestria).toBeGreaterThanOrEqual(patas[i - 1].maestria);
    }
  });
  it('Homebrew: el tamaño D&D se traduce', () => {
    expect(tamanoVehiculo(null, { stats: { tamano: 'Gargantuesco' } })).toBe('grande');
    expect(claseVehiculo(null, { medio: 'aire' })).toBe('aire');
    expect(tamanoVehiculo({ tamano: 'enorme' })).toBe('enorme');
  });
  it('el servidor conoce los caminantes', () => {
    const sql = readFileSync(join(process.cwd(), '..', 'supabase', 'migrations', '20261226000000_vehiculos_caminantes.sql'), 'utf8');
    const kinds = JSON.parse(/select '(\{.*?\})'::jsonb/.exec(sql)[1]);
    for (const t of CONS.vehiculos.tipos) expect(kinds[t.id], t.id).toEqual([t.clase, t.objetos, t.armas]);
  });
});

describe('cuadrícula', () => {
  const casa = { id: 'a', x: 2, y: 2, lado: 2, nombre: 'la casa' };
  it('no se sale, no pisa y deja una casilla libre (también en diagonal)', () => {
    expect(validarSitio({ x: 7, y: 0, lado: 2 }, [], 8).motivo).toMatch(/Se sale/);
    expect(validarSitio({ x: 3, y: 3, lado: 1 }, [casa], 8).motivo).toMatch(/Choca con la casa/);
    expect(validarSitio({ x: 4, y: 2, lado: 1 }, [casa], 8).motivo).toMatch(/pegado a la casa/);
    expect(validarSitio({ x: 4, y: 4, lado: 1 }, [casa], 8).motivo).toMatch(/pegado/);
    expect(validarSitio({ x: 5, y: 2, lado: 1 }, [casa], 8).ok).toBe(true);
    expect(validarSitio({ x: 0, y: 0, lado: 1 }, [casa], 8).ok).toBe(true);
  });
  it('primer sitio y sitios válidos', () => {
    expect(primerSitio(5, [], 6)).toEqual({ x: 0, y: 0 });
    expect(primerSitio(5, [{ id: 'b', x: 0, y: 0, lado: 1 }], 6)).toBeNull();
    expect(sitiosValidos(1, [casa], 8).has('4,4')).toBe(false);
    expect(ocupacion([casa], 8)).toEqual({ total: 64, ocupadas: 4, libres: 60 });
  });
  it('rejilla por tamaño de terreno', () => {
    expect([rejillaDe('pequeño'), rejillaDe('mediano'), rejillaDe('grande'), rejillaDe('enorme')]).toEqual([20, 30, 45, 60]);
  });
  it('regla del triple en edificios normales; los de vehículos sólo miran que quepa', () => {
    const grande = { tamano: 'grande' }; // 9 casillas
    expect(puedeGuardar(grande, veh('a', 'pequena')).ok).toBe(true); // 1 × 3 = 3 ≤ 9
    expect(puedeGuardar(grande, veh('b', 'mediana')).ok).toBe(false); // 4 × 3 = 12 > 9
    expect(puedeGuardar(grande, veh('c', 'pequena'), [veh('a', 'pequena'), veh('x', 'pequena')]).ok).toBe(true); // 3 × 3 = 9
    expect(puedeGuardar(grande, veh('d', 'pequena'), [veh('a', 'pequena'), veh('x', 'pequena'), veh('y', 'pequena')]).motivo).toMatch(/3 veces/);
    const cochera = { tamano: 'mediana', vehiculos: ['tierra'] };
    expect(puedeGuardar(cochera, veh('e', 'mediana')).ok).toBe(true);
    expect(puedeGuardar(cochera, veh('f', 'grande')).motivo).toMatch(/más grande/);
    expect(puedeGuardar(cochera, veh('g', 'pequena', 'agua')).motivo).toMatch(/agua/);
    expect(puedeGuardar({ tamano: 'enorme' }, veh('h', 'pequena', 'agua')).ok).toBe(false);
    expect(puedeGuardar({}, veh('i', 'pequena')).motivo).toMatch(/anexo/);
  });
});

describe('Terrenos con cuadrícula', () => {
  const PLOT = 'plaza-patio'; // mediano: 30 × 30
  const HERE = 'plaza-mayor';
  it('una obra nueva elige sitio y la construcción queda colocada', () => {
    let w = own(PLOT, HERE);
    const q = estate.quoteWorks(w, ctx, { charId: CHAR, plotId: PLOT, buildingId: 'casa', character: hero() });
    expect(q.error).toBeNull();
    expect(q.pos).toEqual({ x: 0, y: 0 });
    w = levantar(w, PLOT, 'casa', HERE);
    const prop = w.estate.properties[PLOT];
    expect(prop.buildings).toEqual(['casa']);
    expect(prop.posiciones).toEqual([{ x: 0, y: 0 }]);
    // La siguiente no puede ir pegada.
    const mal = estate.quoteWorks(w, ctx, { charId: CHAR, plotId: PLOT, buildingId: 'vivienda', character: hero(), pos: { x: 2, y: 0 } });
    expect(mal.error).toMatch(/pegado/);
    const bien = estate.quoteWorks(w, ctx, { charId: CHAR, plotId: PLOT, buildingId: 'vivienda', character: hero(), pos: { x: 3, y: 0 } });
    expect(bien.error).toBeNull();
  });
  it('la obra en marcha ocupa su sitio', () => {
    const w = own(PLOT, HERE);
    const r = estate.startWorks(w, ctx, { charId: CHAR, plotId: PLOT, buildingId: 'casa', character: hero(), here: HERE, pos: { x: 4, y: 4 } });
    expect(r.error).toBeUndefined();
    expect(estate.elementosTerreno(ctx, r.world.estate.properties[PLOT]).map((e) => e.id)).toEqual(['obra']);
  });
  it('si no queda sitio, no deja empezar', () => {
    const w = own('fraguas-cobertizo', 'barrio-fraguas'); // pequeño: 20 × 20
    const q1 = estate.quoteWorks(w, ctx, { charId: CHAR, plotId: 'fraguas-cobertizo', buildingId: 'castillo', character: hero() });
    expect(q1.error).toBeNull();
    // Cien torres de vigía en las casillas pares: no queda ni una casilla con su separación.
    const prop = w.estate.properties['fraguas-cobertizo'];
    prop.buildings = []; prop.posiciones = [];
    for (let y = 0; y < 20; y += 2) for (let x = 0; x < 20; x += 2) { prop.buildings.push('torre-vigia'); prop.posiciones.push({ x, y }); }
    const q2 = estate.quoteWorks(w, ctx, { charId: CHAR, plotId: 'fraguas-cobertizo', buildingId: 'cabana', character: hero() });
    expect(q2.error).toMatch(/No queda sitio/);
  });
  it('lo construido antes queda sin colocar, funcionando, y se coloca después', () => {
    let w = own(PLOT, HERE);
    w.estate.properties[PLOT].buildings = ['local', 'escaparate'];
    w.estate.properties[PLOT].qualities = ['comun', 'comun'];
    const prop = w.estate.properties[PLOT];
    expect(estate.sinColocar(ctx, prop).map((x) => x.building.id)).toEqual(['local']); // el escaparate es anexo
    expect(estate.effectsOf(ctx, prop).business).toBe(true);
    const r = estate.placeBuilding(w, ctx, { charId: CHAR, plotId: PLOT, index: 0, x: 6, y: 6 });
    expect(r.error).toBeUndefined();
    expect(r.world.estate.properties[PLOT].posiciones).toEqual([{ x: 6, y: 6 }, null]);
    expect(estate.placeBuilding(r.world, ctx, { charId: CHAR, plotId: PLOT, index: 1, x: 0, y: 0 }).error).toMatch(/rodea/);
    expect(estate.placeBuilding(r.world, ctx, { charId: CHAR, plotId: PLOT, index: 0, x: 29, y: 29 }).error).toMatch(/Se sale/);
    w = estate.unplaceBuilding(r.world, ctx, { charId: CHAR, plotId: PLOT, index: 0 }).world;
    expect(estate.sinColocar(ctx, w.estate.properties[PLOT])).toHaveLength(1);
  });
  it('vehículos: aparcar con separación, guardar con la regla del triple, mover y sacar', () => {
    let w = own(PLOT, HERE);
    w = levantar(w, PLOT, 'posada', HERE, { x: 0, y: 0 }); // grande 3×3 = 9
    let r = estate.placeVehicle(w, ctx, { charId: CHAR, plotId: PLOT, vehiculo: veh('v1', 'pequena'), x: 3, y: 0 });
    expect(r.error).toMatch(/pegado/);
    r = estate.placeVehicle(w, ctx, { charId: CHAR, plotId: PLOT, vehiculo: veh('v1', 'pequena'), x: 4, y: 0 });
    expect(r.error).toBeUndefined();
    w = r.world;
    // Dentro de la posada (9 casillas): uno pequeño sí; uno mediano no (4 × 3 = 12).
    r = estate.placeVehicle(w, ctx, { charId: CHAR, plotId: PLOT, vehiculo: veh('v1', 'pequena'), en: 0 });
    expect(r.error).toBeUndefined();
    w = r.world;
    const p = w.estate.properties[PLOT];
    expect(p.vehiculos).toEqual([{ ...veh('v1', 'pequena'), en: 0 }]);
    // Guardado no cuenta para la separación: ahora (3, 0)… sigue pegado a la posada; (4, 0) queda libre.
    expect(estate.elementosTerreno(ctx, p).some((e) => e.tipo === 'vehiculo')).toBe(false);
    expect(estate.placeVehicle(w, ctx, { charId: CHAR, plotId: PLOT, vehiculo: veh('v2', 'mediana'), en: 0 }).error).toMatch(/3 veces/);
    // Barcos: no quedan fuera sin río.
    expect(estate.placeVehicle(w, ctx, { charId: CHAR, plotId: PLOT, vehiculo: veh('b1', 'pequena', 'agua'), x: 5, y: 5 }).error).toMatch(/río/);
    // Retirar la posada saca lo que guardaba.
    const u = estate.unplaceBuilding(w, ctx, { charId: CHAR, plotId: PLOT, index: 0 });
    expect(u.world.estate.properties[PLOT].vehiculos).toEqual([]);
    expect(estate.removeVehicle(w, ctx, { charId: CHAR, plotId: PLOT, uid: 'v1' }).world.estate.properties[PLOT].vehiculos).toEqual([]);
  });
  it('rango: las estructuras grandes piden rango en Construcción (el PJ del DM no)', () => {
    const w = own(PLOT, HERE);
    const novato = { ...hero(), settings: {} };
    expect(estate.quoteWorks(w, ctx, { charId: CHAR, plotId: PLOT, buildingId: 'fortaleza', character: novato }).error).toMatch(/Experto/);
    expect(estate.quoteWorks(w, ctx, { charId: CHAR, plotId: PLOT, buildingId: 'fortaleza', character: hero() }).error).toBeNull();
  });
  it('la atarazana sólo en un terreno con río', () => {
    const w = own(PLOT, HERE);
    expect(estate.quoteWorks(w, ctx, { charId: CHAR, plotId: PLOT, buildingId: 'atarazana', character: hero() }).error).toMatch(/río/);
  });
});

describe('Tablón de empleo', () => {
  it('ya no está en Terrenos: vive en la Tienda › Gremio (un solo componente)', () => {
    expect(SRC('views/shop/estate-panels.js')).not.toMatch(/service\.jobBoard\(\)/);
    expect(SRC('views/shop/job-board.js')).toMatch(/service\.jobBoard\(\)/);
    expect(SRC('views/shop/guild-panel.js')).toMatch(/\['empleo', '🧑‍💼 Empleo'\]/);
    expect(SRC('views/shop/guild-panel.js')).toMatch(/jobBoardSection\(service/);
    expect(SRC('views/shop/shop-view.js')).toMatch(/openGuilds\(root, service/);
    expect(SRC('views/shop/guilds-dialog.js')).toMatch(/jobBoardSection\(service/);
  });
});
