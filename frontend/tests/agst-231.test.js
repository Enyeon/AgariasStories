// AgSt 2.31: Cocinero, fase 1a — cocina medieval, técnicas, utensilios,
// combustible, recetas, rangos F–SSS, platos Únicos y comer.
import { describe, it, expect } from 'vitest';
import C from '../src/data/oficios/cocinero.json';
import INDICE from '../src/data/oficios/index.json';
import { createCharacter } from '../src/domain/schema.js';
import { DEF, tipoIngrediente, leerPlato, platoId, unicaDe, receta } from '../src/domain/oficios/cocinero/datos.js';
import { normalizarCocinero } from '../src/domain/oficios/cocinero/estado.js';
import { recetasConocidas, cocinasHoy, utensiliosHoy } from '../src/domain/oficios/cocinero/perfil.js';
import {
  ingredientesDisponibles, combustibleDisponible, motivoTecnica, planCombustible, cocinar, experimentar, comer, duracion, hayUnica, comidaActiva,
} from '../src/domain/oficios/cocinero/cocina.js';
import { alquilarCocina, comprarUtensilio, alquilarUtensilio, comprarRecetario } from '../src/domain/oficios/cocinero/compras.js';
import { OFICIO_DEFS } from '../src/domain/shop/propios.js';
import { normalizarOficios } from '../src/domain/oficios/core/estado.js';
import { materialesEnInventario, pasarAlInventario } from '../src/domain/oficios/core/recompensas.js';

/** PJ de cocina: cocinas y utensilios del día, recetas por rango. */
function pj({ B = 20, cocinas = ['fogata', 'alquilada'], utensilios = [], rango = 0, esp = [], recetas } = {}) {
  return {
    B, inspiracion: false, esp: new Set(esp), cocinas, utensilios: new Set(utensilios), rango: { indice: rango, bono: 0 },
    recetas: recetas ?? recetasConocidas({ recetas: [], recetarios: [] }, rango),
  };
}
/** Personaje con bolsas. */
function conBolsas(bolsas) {
  const c = createCharacter();
  c.oficios = { bolsas: Object.fromEntries(Object.entries(bolsas).map(([o, contenido]) => [o, { contenido }])) };
  return c;
}
const despensa = {
  caza: { 'carne|comun': 6, 'carne|fina': 2, 'piel|comun': 3 },
  ganadero: { 'huevos|comun': 4, 'leche|comun': 2, 'miel|comun': 2, 'cera|comun': 5, 'huevo-roc|comun': 1 },
  agricultura: { 'trigo|comun': 6, 'zanahoria|comun': 4, 'cebolla|comun': 2, 'pimienta|comun': 3, 'belladona|comun': 2, 'lino|comun': 2 },
  recolector: { 'champinon|comun': 3, 'amanita|comun': 2 },
  mineria: { 'carbon|comun': 10 },
  lenador: { 'lena-seca|comun': 6, 'cedro|comun': 2 },
};

describe('catálogo y registro', () => {
  it('el oficio está disponible y registrado', () => {
    expect(INDICE.oficios.find((o) => o.id === 'cocinero').estado).toBe('disponible');
    expect(OFICIO_DEFS.cocinero).toBeTruthy();
    expect(normalizarOficios({ estado: { cocinero: { recetas: ['tortilla-setas', 'inventada', 'pan-campesino'] } } }).estado.cocinero.recetas).toEqual(['tortilla-setas']);
  });
  it('recetas coherentes: técnica, tipos y efecto existen; rangos de F a SSS', () => {
    expect(C.rangos).toEqual(['F', 'E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS']);
    expect(new Set(C.recetas.map((r) => r.id)).size).toBe(C.recetas.length);
    for (const r of C.recetas) {
      expect(C.tecnicas[r.tecnica], r.id).toBeTruthy();
      expect(C.efectos[r.efecto], r.id).toBeTruthy();
      for (const i of r.ingredientes) expect(C.tipos[i.tipo], `${r.id}:${i.tipo}`).toBeTruthy();
      expect(r.tope).toBeLessThanOrEqual(8);
      expect(r.tope).toBeGreaterThanOrEqual(r.nivel);
    }
    for (const rr of C.recetarios) for (const id of rr.recetas) expect(receta(id), id).toBeTruthy();
    // Dos recetas por descubrir no pueden tener la misma combinación.
    const firmas = C.recetas.filter((r) => r.fuente === 'descubrir').map((r) => `${r.tecnica}:${r.ingredientes.flatMap((i) => Array(i.n).fill(i.tipo)).sort()}`);
    expect(new Set(firmas).size).toBe(firmas.length);
  });
  it('los platos son recursos de la Despensa con nombre y valor según el rango', () => {
    expect(leerPlato(platoId('estofado-cazador', 'B'))).toMatchObject({ tipo: 'plato', rango: 'B' });
    expect(leerPlato('plato-nada-B')).toBeNull();
    expect(DEF.nombreDe('plato-estofado-cazador-B')).toBe('Estofado del cazador (rango B)');
    expect(DEF.valorCp('plato-estofado-cazador-SSS')).toBeGreaterThan(DEF.valorCp('plato-estofado-cazador-F') * 10);
    expect(DEF.nombreDe('unica-ing-huevo-roc')).toBe('Tortilla del Roc (Único)');
    expect(DEF.nombreMaterial('plato-pan-campesino-C', 'comun')).toBe('Pan de campesino (rango C)');
    expect(DEF.stackOf('unica-ing-huevo-roc')).toBe(1);
  });
  it('un plato va al inventario como ración y se reconoce allí', () => {
    const ch = conBolsas({ cocinero: { 'plato-asado-espeton-B|comun': 3 } });
    const r = pasarAlInventario(ch, { oficio: 'cocinero', def: DEF, recurso: 'plato-asado-espeton-B', calidad: 'comun', n: 2 });
    expect(r.error).toBeUndefined();
    const inv = materialesEnInventario(r.character, 'cocinero', DEF);
    expect(inv).toEqual([expect.objectContaining({ recurso: 'plato-asado-espeton-B', n: 2 })]);
    expect(inv[0].item.name).toBe('Asado al espetón (rango B)');
  });
});

describe('ingredientes y combustible de los demás oficios', () => {
  it('clasifica lo comestible y deja fuera lo venenoso y lo que no se come', () => {
    expect(tipoIngrediente('caza', 'carne')).toBe('carne');
    expect(tipoIngrediente('caza', 'piel')).toBeNull();
    expect(tipoIngrediente('ganadero', 'miel')).toBe('dulce');
    expect(tipoIngrediente('ganadero', 'cera')).toBeNull();
    expect(tipoIngrediente('agricultura', 'pimienta')).toBe('hierba');
    expect(tipoIngrediente('agricultura', 'belladona')).toBeNull();
    expect(tipoIngrediente('agricultura', 'lino')).toBeNull();
    expect(tipoIngrediente('recolector', 'amanita')).toBeNull();
    expect(tipoIngrediente('recolector', 'champinon')).toBe('hongo');
    expect(tipoIngrediente('pesca', 'trucha-arroyo')).toBe('pescado');
    const ch = conBolsas(despensa);
    const tipos = new Set(ingredientesDisponibles(ch).map((x) => x.tipo));
    expect([...tipos].sort()).toEqual(['carne', 'cereal', 'dulce', 'exotico', 'hierba', 'hongo', 'hortaliza', 'huevo', 'lacteo']);
    const f = combustibleDisponible(ch);
    expect(f.total).toEqual({ carbon: 10, lena: 6 }); // el cedro (madera noble) no se quema
  });
  it('carbón para fuego alto y plancha; leña para ahumar; el lento gasta el doble', () => {
    const f = { total: { carbon: 10, lena: 6 } };
    expect(planCombustible('alto', 1, 'alquilada', f, pj())).toMatchObject({ tipo: 'carbon', unidades: 1 });
    expect(planCombustible('ahumar', 6, 'alquilada', f, pj()).error).toMatch(/leña/);
    expect(planCombustible('lento', 3, 'alquilada', f, pj())).toMatchObject({ tipo: 'lena', unidades: 6 });
    expect(planCombustible('lento', 3, 'alquilada', f, pj({ esp: ['guisandero'] }))).toMatchObject({ unidades: 3 });
    expect(planCombustible('lento', 4, 'alquilada', f, pj())).toMatchObject({ tipo: 'carbon', unidades: 4 }); // no alcanza la leña
    expect(planCombustible('hervir', 2, 'fogata', { total: { carbon: 0, lena: 0 } }, pj())).toMatchObject({ tipo: null, unidades: 0 });
    expect(planCombustible('frio', 1, 'alquilada', { total: { carbon: 0, lena: 0 } }, pj())).toMatchObject({ unidades: 0 });
  });
  it('técnicas: la fogata es simple; horno, plancha y ahumadero hacen falta aparte', () => {
    expect(motivoTecnica('brasa', 'fogata', pj())).toBe('');
    expect(motivoTecnica('alto', 'fogata', pj())).toMatch(/no se puede/);
    expect(motivoTecnica('freir', 'fogata', pj())).toMatch(/sartén/);
    expect(motivoTecnica('freir', 'fogata', pj({ utensilios: ['sarten'] }))).toBe('');
    expect(motivoTecnica('horno', 'alquilada', pj())).toMatch(/horno de barro/i);
    expect(motivoTecnica('horno', 'alquilada', pj({ utensilios: ['horno'] }))).toBe('');
    expect(motivoTecnica('horno', 'fogata', pj({ utensilios: ['horno'] }))).toMatch(/fogata/);
    expect(motivoTecnica('hervir', 'alquilada', pj({ cocinas: ['fogata'] }))).toMatch(/Alquila/);
    expect(motivoTecnica('hervir', 'propia', pj())).toMatch(/Posada/);
  });
  it('los utensilios de la Tienda del inventario cuentan', () => {
    const items = [{ ref: 'sarten', quantity: 1 }, { ref: 'cuchillo-cocina', quantity: 1 }, { ref: 'olla-hierro', quantity: 0 }];
    const u = utensiliosHoy({}, 1, items);
    expect([...u].sort()).toEqual(['cuchillos', 'sarten']);
  });
});

describe('cocinar', () => {
  const ch = conBolsas(despensa);
  it('sale un rango según receta, ingredientes y tirada, con tope', () => {
    // Una semilla sin 1 natural (que lo quemaría).
    let r = null;
    for (let i = 0; i < 20 && (!r || r.arruinado); i += 1) r = cocinar({ character: ch, pj: pj(), recetaId: 'asado-espeton', cocinaId: 'alquilada', seed: `s${i}` });
    expect(r.error).toBeUndefined();
    expect(C.rangos).toContain(r.rango);
    expect(C.rangos.indexOf(r.rango)).toBeLessThanOrEqual(receta('asado-espeton').tope);
    expect(r.lotes[0]).toMatchObject({ recurso: platoId('asado-espeton', r.rango), calidad: 'comun' });
    expect(r.lotes[0].n).toBeGreaterThanOrEqual(3);
    expect(r.gasta).toEqual(expect.arrayContaining([expect.objectContaining({ oficio: 'caza', recurso: 'carne', n: 2 }), expect.objectContaining({ oficio: 'lenador', recurso: 'lena-seca', n: 2 })]));
  });
  it('con fogata, como mucho rango C y sin combustible', () => {
    for (let i = 0; i < 10; i += 1) {
      const r = cocinar({ character: ch, pj: pj({ B: 40 }), recetaId: 'caldo-huesos', cocinaId: 'fogata', seed: `f${i}` });
      expect(C.rangos.indexOf(r.rango)).toBeLessThanOrEqual(3);
      expect(r.gasta.some((g) => g.oficio === 'mineria' || g.oficio === 'lenador')).toBe(false);
    }
  });
  it('mejores ingredientes, mejor rango', () => {
    const elegidos = (k) => ({ 0: k });
    const peor = cocinar({ character: ch, pj: pj({ B: 40 }), recetaId: 'asado-espeton', cocinaId: 'alquilada', elegidos: elegidos('caza:carne|comun'), seed: 'x' });
    const mejor = cocinar({ character: ch, pj: pj({ B: 40 }), recetaId: 'asado-espeton', cocinaId: 'alquilada', elegidos: elegidos('caza:carne|fina'), seed: 'x' });
    expect(C.rangos.indexOf(mejor.rango)).toBeGreaterThan(C.rangos.indexOf(peor.rango));
    expect(peor.gasta).toEqual(expect.arrayContaining([expect.objectContaining({ recurso: 'carne', calidad: 'comun', n: 2 })]));
  });
  it('fallar por mucho quema el plato', () => {
    const r = cocinar({ character: ch, pj: pj({ B: -30 }), recetaId: 'asado-espeton', cocinaId: 'alquilada', seed: 's' });
    expect(r.arruinado).toBe(true);
    expect(r.lotes).toEqual([]);
    expect(r.gasta.length).toBeGreaterThan(0); // los ingredientes se pierden igual
  });
  it('pide receta sabida, ingredientes y combustible', () => {
    expect(cocinar({ character: ch, pj: pj(), recetaId: 'banquete-real', cocinaId: 'alquilada', seed: 's' }).error).toMatch(/No conoces/);
    expect(cocinar({ character: conBolsas({ mineria: { 'carbon|comun': 5 } }), pj: pj(), recetaId: 'asado-espeton', cocinaId: 'alquilada', seed: 's' }).error).toMatch(/Faltan/);
    expect(cocinar({ character: conBolsas({ caza: { 'carne|comun': 3 }, agricultura: { 'pimienta|comun': 1 } }), pj: pj(), recetaId: 'asado-espeton', cocinaId: 'alquilada', seed: 's' }).error).toMatch(/combustible/);
  });
  it('el recetario crece con la maestría', () => {
    expect(recetasConocidas({}, 0).some((r) => r.id === 'estofado-cazador')).toBe(false);
    expect(recetasConocidas({}, 1).some((r) => r.id === 'estofado-cazador')).toBe(true);
    expect(recetasConocidas({ recetarios: ['recetario-taberna'] }, 0).some((r) => r.id === 'pan-especias')).toBe(true);
    expect(recetasConocidas({ recetas: ['tortilla-setas'] }, 0).some((r) => r.id === 'tortilla-setas')).toBe(true);
  });
  it('una receta de maestro da un Único que no se repite hasta comerlo', () => {
    const conMaestro = recetasConocidas({ recetarios: ['secretos-maestro'] }, 3);
    const bolsas = { ...despensa, caza: { 'carne|comun': 8 }, lenador: { 'lena-seca|comun': 40 } };
    const ch2 = conBolsas(bolsas);
    const r = cocinar({ character: ch2, pj: pj({ B: 40, recetas: conMaestro }), recetaId: 'festin-gigantes', cocinaId: 'alquilada', seed: 'm' });
    expect(r.unica?.nombre).toBe('Festín de los gigantes');
    expect(r.lotes).toEqual([{ recurso: 'unica-rec-festin-gigantes', calidad: 'comun', n: 1 }]);
    const ch3 = conBolsas({ ...bolsas, cocinero: { 'unica-rec-festin-gigantes|comun': 1 } });
    expect(hayUnica(ch3, 'unica-rec-festin-gigantes')).toBe(true);
    expect(cocinar({ character: ch3, pj: pj({ B: 40, recetas: conMaestro }), recetaId: 'festin-gigantes', cocinaId: 'alquilada', seed: 'm' }).error).toMatch(/Único/);
    const ch4 = conBolsas(bolsas);
    ch4.equipment.items.push({ ref: 'oficio-cocinero-unica-rec-festin-gigantes-comun', quantity: 1 });
    expect(hayUnica(ch4, 'unica-rec-festin-gigantes')).toBe(true);
  });
  it('un SSS con 20 natural da una porción de leyenda', () => {
    expect(unicaDe('leyenda-banquete-real').nombre).toBe('Banquete del rey de leyenda');
    // Buscamos una semilla con 20 natural en una receta con tope SSS.
    const conLibro = recetasConocidas({ recetarios: ['recetario-banquetes'] }, 2);
    const bolsas = conBolsas({ caza: { 'carne|excepcional': 3 }, agricultura: { 'zanahoria|excepcional': 2, 'manzana|excepcional': 2 }, ganadero: { 'miel|excepcional': 1 }, lenador: { 'lena-seca|comun': 10 } });
    let r = null;
    for (let i = 0; i < 400 && !r?.leyenda; i += 1) r = cocinar({ character: bolsas, pj: pj({ B: 40, recetas: conLibro, utensilios: ['horno'] }), recetaId: 'banquete-real', cocinaId: 'alquilada', seed: `l${i}` });
    expect(r.leyenda?.nombre).toBe('Banquete del rey de leyenda');
    expect(r.rango).toBe('SSS');
    expect(r.lotes.map((l) => l.recurso)).toEqual(['plato-banquete-real-SSS', 'unica-leyenda-banquete-real']);
  });
});

describe('experimentar', () => {
  it('con la combinación justa se descubre la receta', () => {
    const ch = conBolsas({ ganadero: { 'huevos|comun': 4 }, recolector: { 'champinon|comun': 2 }, mineria: { 'carbon|comun': 4 } });
    const r = experimentar({ character: ch, pj: pj({ B: 30 }), tecnicaId: 'freir', cocinaId: 'alquilada', keys: ['ganadero:huevos|comun', 'ganadero:huevos|comun', 'recolector:champinon|comun'], seed: 'e' });
    expect(r.descubre).toBe('tortilla-setas');
    expect(r.lotes[0].recurso).toMatch(/^plato-tortilla-setas-/);
    expect(experimentar({ character: ch, pj: pj({ B: 30 }), tecnicaId: 'freir', cocinaId: 'alquilada', keys: ['ganadero:huevos|comun'], seed: 'e' }).error).toMatch(/al menos/);
    expect(experimentar({ character: ch, pj: pj({ B: 30 }), tecnicaId: 'freir', cocinaId: 'alquilada', keys: ['recolector:champinon|comun', 'recolector:champinon|comun', 'recolector:champinon|comun'], seed: 'e' }).error).toMatch(/faltan/);
  });
  it('con un ingrediente exótico y buen resultado, un plato Único', () => {
    const ch = conBolsas({ ganadero: { 'huevo-roc|comun': 1, 'leche|comun': 1 }, mineria: { 'carbon|comun': 4 } });
    const r = experimentar({ character: ch, pj: pj({ B: 40 }), tecnicaId: 'hervir', cocinaId: 'alquilada', keys: ['ganadero:huevo-roc|comun', 'ganadero:leche|comun'], seed: 'u' });
    expect(r.unica?.nombre).toBe('Tortilla del Roc');
  });
  it('si no, algo improvisado (como mucho rango D)', () => {
    const ch = conBolsas({ caza: { 'carne|comun': 2 }, agricultura: { 'zanahoria|comun': 2 } });
    const r = experimentar({ character: ch, pj: pj({ B: 40 }), tecnicaId: 'brasa', cocinaId: 'fogata', keys: ['caza:carne|comun', 'agricultura:zanahoria|comun'], seed: 'i' });
    expect(r.lotes[0].recurso).toMatch(/^plato-improvisado-(F|E|D)$/);
    expect(DEF.nombreDe(r.lotes[0].recurso)).toMatch(/Plato improvisado/);
  });
});

describe('comer', () => {
  it('PG temporales y duración según el rango', () => {
    const r = comer('plato-pan-campesino-C', { dia: 3, hora: 10, seed: 'c' });
    expect(r.pgTemp).toBe(C.efectos.vigor.valores[3]);
    expect(r.comida.hasta).toEqual({ dia: 3, hora: 14 });
    expect(r.texto).toMatch(/comida del día/);
    expect(duracion('SSS', { dia: 3, hora: 10 })).toEqual({ dia: 4, hora: 10 });
    expect(duracion('S', { dia: 3, hora: 10 })).toEqual({ dia: 3, hora: 24 });
    expect(duracion('B', { dia: 3, hora: 20 })).toEqual({ dia: 4, hora: 4 });
    expect(comidaActiva(r.comida, { dia: 3, hora: 13 })).toBe(true);
    expect(comidaActiva(r.comida, { dia: 3, hora: 14 })).toBe(false);
  });
  it('un plato reparador cura; uno de rango bajo con beneficio de texto da algo de vigor', () => {
    expect(comer('plato-caldo-huesos-B', { dia: 1, hora: 8, seed: 'k' }).cura).toBeGreaterThan(0);
    const bajo = comer('plato-asado-espeton-E', { dia: 1, hora: 8, seed: 'k' });
    expect(bajo.pgTemp).toBe(C.efectos.vigor.valores[1]);
    expect(comer('plato-asado-espeton-B', { dia: 1, hora: 8, seed: 'k' }).comida.efecto).toMatch(/Fuerza/);
    expect(comer('nada', { dia: 1, hora: 8, seed: 'k' }).error).toBeTruthy();
  });
  it('los Únicos tienen su efecto propio y duran 24 horas', () => {
    const u = comer('unica-ing-huevo-roc', { dia: 1, hora: 8, seed: 'k' });
    expect(u.pgTemp).toBe(25);
    expect(u.comida.hasta).toEqual({ dia: 2, hora: 8 });
  });
});

describe('cocina y compras', () => {
  it('alquilar los fogones por día, comprar o alquilar utensilios, recetarios', () => {
    const e = normalizarCocinero({});
    const a = alquilarCocina(e, { dia: 5, dineroCp: 1000 });
    expect(a.gastoCp).toBe(C.cocinas.alquilada.cpPorDia);
    expect(cocinasHoy(a.estado, 5)).toEqual(['fogata', 'alquilada']);
    expect(cocinasHoy(a.estado, 6)).toEqual(['fogata']);
    expect(alquilarCocina(a.estado, { dia: 5, dineroCp: 1000 }).error).toMatch(/Ya/);
    expect(cocinasHoy(e, 6, { posada: true })).toEqual(['fogata', 'propia']);
    const h = alquilarUtensilio(e, 'horno', { dia: 5, dineroCp: 1000 });
    expect(utensiliosHoy(h.estado, 5).has('horno')).toBe(true);
    expect(utensiliosHoy(h.estado, 6).has('horno')).toBe(false);
    const c = comprarUtensilio(e, 'plancha', { dineroCp: 5000 });
    expect(utensiliosHoy(c.estado, 99).has('plancha')).toBe(true);
    expect(comprarRecetario(e, 'secretos-maestro', { dineroCp: 1e7, rangoIndice: 1 }).error).toMatch(/maestría/);
    expect(comprarRecetario(e, 'recetario-taberna', { dineroCp: 10 }).error).toMatch(/dinero/);
    expect(comprarRecetario(e, 'recetario-taberna', { dineroCp: 3000 }).estado.recetarios).toEqual(['recetario-taberna']);
  });
  it('el estado se normaliza sin confiar en lo que llega', () => {
    const n = normalizarCocinero({ utensilios: { horno: true, cohete: true }, alquiler: { cocina: '4', nave: 3 }, recetarios: ['secretos-maestro', 'x'], comida: { plato: 'p', desde: { dia: 1, hora: 2 }, hasta: { dia: 1, hora: 6 } }, diario: [{ dia: 1, texto: 'Hola' }, 'basura'] });
    expect(n.utensilios).toEqual({ horno: true });
    expect(n.alquiler).toEqual({ cocina: 4 });
    expect(n.recetarios).toEqual(['secretos-maestro']);
    expect(n.comida.hasta).toEqual({ dia: 1, hora: 6 });
    expect(n.diario).toEqual([{ dia: 1, texto: 'Hola' }]);
  });
});
