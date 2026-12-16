// AgSt 2.46: armas de fuego de Agarias — pólvoras, balas, calibres, familias y
// variantes; munición con reglas reales; catálogo de la ficha, regalos del DM,
// Taller del Ingeniero, Forja y Manual de armas de fuego.
import { describe, it, expect } from 'vitest';
import {
  FAMILIAS, armaFuego, armaDeRef, refArma, todasLasArmas, todasLasMuniciones, municionValida, refMunicion,
  municionDeRef, nombreMunicion, compatible, municionesPara, crearMunicion, reglasDe, textoMunicion,
} from '../src/domain/armas-fuego.js';
import { catalogoArmas, armaDelCatalogo, municionDe, disponiblesPara, disparar, recargar, recargaDe, tieneRafaga, cdRafaga, recargarCon, etiquetaMunicion, TIPOS_SUGERIDOS } from '../src/domain/armas.js';
import { dmCatalogGifts, dmGiveCatalogItem } from '../src/domain/campaign-play.js';
import { planBuild, build, allRecipes } from '../src/domain/workshop.js';
import { tallerProducts } from '../src/domain/shop/sources.js';
import { interpretar } from '../src/domain/oficios/forja/interprete.js';
import { nuevoDiseno, calcular } from '../src/domain/oficios/forja/diseno.js';
import { forjaDe } from '../src/domain/oficios/forja/estado.js';
import { iniciarProyecto, entregarObra } from '../src/domain/oficios/forja/proyecto.js';
import { createCharacter, createDocument } from '../src/domain/schema.js';
import { parseDocument } from '../src/domain/validation.js';
import { manualArmas } from '../src/views/armas-fuego/manual.js';

const HERR = { toolNames: ['Herramientas de armero'] };
function ingeniero(nivel = 11) {
  const c = createCharacter();
  c.levels = Array.from({ length: nivel }, () => ({ classKey: 'ingeniero', hpRoll: 4, improvement: null, featureChoices: {} }));
  c.equipment.coins.gp = 5000;
  c.workshop = { materials: { placas: 60, precision: 60, engranajes: 60, muelles: 60, polvora: 20, 'polvora-blanca': 20, chatarra: 60, quimicos: 10, tela: 10 } };
  c.equipment.weapons = [];
  return c;
}
const conArma = (ref, items = []) => {
  const c = createCharacter();
  const a = armaDeRef(ref);
  c.equipment.weapons = [{ name: a.nombre, attackBonus: '+5', damage: a.dano, props: a.props, ref }];
  c.equipment.items = items;
  return c;
};
const mun = (calibre, bala, polvora, punta = null, n = 10) => crearMunicion({ calibre, bala, polvora, punta }, n);

describe('datos', () => {
  it('todas las familias del texto, con sus números y sin referencias rotas', () => {
    expect(FAMILIAS.map((f) => f.id)).toEqual(expect.arrayContaining([
      'trabuco', 'mosquete-avancarga', 'mosquete-retrocarga', 'cerrojo', 'semiautomatico', 'subametralladora', 'rifle-batalla',
      'ametralladora-ligera', 'ametralladora-mediana', 'ametralladora-pesada', 'tirador-designado', 'francotirador', 'antitanque',
      'antimaterial', 'defensa-personal', 'carabina', 'carabina-pistola', 'escopeta', 'palanca', 'pistola-automatica', 'revolver',
    ]));
    for (const a of todasLasArmas()) {
      expect(a.dano, a.ref).toMatch(/^\d+d\d+ (perforante|fuego)$/);
      expect(a.alcance, a.ref).toMatch(/^\d+\/\d+$/);
      expect(a.recarga, a.ref).toBeGreaterThan(0);
      expect(municionesPara(a).length, a.ref).toBeGreaterThan(0);
      expect(armaDeRef(a.ref)).toEqual(a);
      expect(reglasDe(a).length, a.ref).toBeGreaterThan(0);
    }
  });
  it('referencias: la primera variante no se escribe', () => {
    expect(refArma('cerrojo')).toBe('af:cerrojo');
    expect(refArma('cerrojo', 'rotativo')).toBe('af:cerrojo');
    expect(refArma('cerrojo', 'lineal')).toBe('af:cerrojo:lineal');
    expect(armaDeRef('af:cerrojo:nada')).toBeNull();
    expect(armaDeRef('cerrojo')).toBeNull();
  });
  it('las autocargables sólo aguantan pólvora blanca', () => {
    expect(armaFuego('cerrojo').polvoras).toEqual(['negra', 'blanca']);
    expect(armaFuego('cerrojo', 'hibrido').polvoras).toEqual(['blanca']);
    for (const a of todasLasArmas().filter((x) => x.autocarga)) expect(a.polvoras, a.ref).toEqual(['blanca']);
  });
  it('munición: combinaciones válidas, punta sólo en las metálicas que no son de escopeta', () => {
    expect(todasLasMuniciones()).toHaveLength(76);
    expect(refMunicion({ calibre: 'fusil', bala: 'metalica', polvora: 'negra' })).toBe('mun:fusil:metalica:negra:redonda');
    expect(refMunicion({ calibre: 'escopeta', bala: 'metalica', polvora: 'negra', punta: 'puntiaguda' })).toBe('mun:escopeta:metalica:negra');
    expect(municionValida({ calibre: 'fusil', bala: 'redonda', polvora: 'negra' })).toBeNull();
    expect(municionValida({ calibre: 'fusil', bala: 'sin-casquillo', polvora: 'negra' })).toBeNull();
    expect(municionDeRef('mun:mosquete:papel:negra')).toEqual({ calibre: 'mosquete', bala: 'papel', polvora: 'negra', punta: null });
    expect(nombreMunicion(municionDeRef('mun:fusil:metalica:blanca:puntiaguda'))).toBe('Cartuchos metálicos de fusil (pólvora blanca, punta puntiaguda)');
  });
  it('compatibilidad con motivo', () => {
    const smg = armaFuego('subametralladora');
    expect(compatible(smg, municionDeRef('mun:pistola:metalica:blanca:redonda')).ok).toBe(true);
    expect(compatible(smg, municionDeRef('mun:pistola:metalica:negra:redonda')).motivo).toMatch(/autocargable/);
    expect(compatible(smg, municionDeRef('mun:fusil:metalica:blanca:redonda')).motivo).toMatch(/calibre de pistola/);
    expect(compatible(armaFuego('mosquete-avancarga'), municionDeRef('mun:mosquete:papel:negra')).ok).toBe(true);
    expect(compatible(armaFuego('semiautomatico'), municionDeRef('mun:fusil:sin-casquillo:blanca')).ok).toBe(false);
    expect(compatible(armaFuego('semiautomatico', 'sin-casquillo'), municionDeRef('mun:fusil:sin-casquillo:blanca')).ok).toBe(true);
    expect(textoMunicion(armaFuego('escopeta'))).toBe('Cartuchos metálicos o cartuchos de papel de escopeta · pólvora negra o blanca');
  });
});

describe('la ficha: disparar sólo lo que el arma admite', () => {
  it('cuenta y gasta sólo la munición compatible, aunque haya otra', () => {
    const c = conArma('af:subametralladora:moderna', [
      mun('pistola', 'metalica', 'negra', 'redonda', 50),
      mun('fusil', 'metalica', 'blanca', 'redonda', 50),
      mun('pistola', 'metalica', 'blanca', 'puntiaguda', 12),
      { name: 'Balas modernas', quantity: 99, ref: 'fuego-balas-modernas' },
    ]);
    const w = c.equipment.weapons[0];
    expect(municionDe(w)).toBe('agarias');
    expect(etiquetaMunicion(w)).toBe('Cartuchos metálicos de pistola · sólo pólvora blanca');
    expect(disponiblesPara(c, w)).toBe(12);
    expect(tieneRafaga(w)).toBe(true);
    expect(cdRafaga(w)).toBe(16);
    expect(disparar(c, 0, 10)).toMatchObject({ ok: true, quedan: 2, cargados: 20 });
    expect(c.equipment.items.find((it) => it.ref === 'mun:pistola:metalica:blanca:puntiaguda').quantity).toBe(2);
    expect(c.equipment.items.find((it) => it.ref === 'mun:pistola:metalica:negra:redonda').quantity).toBe(50);
    expect(disparar(c, 0, 3).error).toMatch(/No te queda munición que dispare esta arma/);
  });
  it('avancarga: un disparo y recargar con la acción', () => {
    const c = conArma('af:mosquete-avancarga', [mun('mosquete', 'redonda', 'negra', null, 3)]);
    const w = c.equipment.weapons[0];
    expect(recargaDe(w)).toBe(1);
    expect(recargarCon(w)).toBe('accion');
    expect(disparar(c, 0).ok).toBe(true);
    expect(disparar(c, 0).error).toMatch(/descargada/);
    expect(recargar(c, 0)).toMatchObject({ ok: true, cargados: 1 });
  });
  it('las armas de antes no cambian', () => {
    const c = createCharacter();
    c.equipment.weapons = [{ name: 'Mosquete', attackBonus: '+4', damage: '1d12', ref: 'mosquete' }];
    expect(municionDe(c.equipment.weapons[0])).toBe('balas');
    expect(TIPOS_SUGERIDOS).not.toContain('Munición de armas de fuego');
  });
  it('«＋ Añadir arma» las tiene todas, por grupo', () => {
    const grupos = catalogoArmas().filter((g) => g.grupo.startsWith('Armas de fuego de Agarias'));
    expect(grupos).toHaveLength(7);
    expect(grupos.flatMap((g) => g.armas)).toHaveLength(todasLasArmas().length);
    expect(armaDelCatalogo('af:revolver:ruptura')).toMatchObject({ nombre: 'Revólver de ruptura', dano: '2d8 perforante', tipo: 'fuego' });
  });
  it('las referencias sobreviven a guardar y cargar la ficha', () => {
    const c = conArma('af:cerrojo:lineal', [mun('fusil', 'metalica', 'negra', 'puntiaguda', 5)]);
    const doc = parseDocument(JSON.parse(JSON.stringify(createDocument(c)))).character;
    expect(doc.equipment.weapons[0].ref).toBe('af:cerrojo:lineal');
    expect(doc.equipment.items[0]).toMatchObject({ ref: 'mun:fusil:metalica:negra:puntiaguda', cat: 'municion', quantity: 5 });
    expect(disponiblesPara(doc, doc.equipment.weapons[0])).toBe(5);
  });
});

describe('el DM las da', () => {
  it('armas y munición en «Dar objeto»', () => {
    const g = dmCatalogGifts();
    const armas = g.find((x) => x.label === 'Armas de fuego de Agarias');
    const muni = g.find((x) => x.label === 'Munición de armas de fuego de Agarias');
    expect(armas.entries).toHaveLength(todasLasArmas().length);
    expect(muni.entries).toHaveLength(76);
    let r = dmGiveCatalogItem(createCharacter(), 'agarias:af:escopeta:automatica', { quantity: 1 });
    expect(r.error).toBeUndefined();
    const it = r.character.equipment.items.at(-1);
    expect(it).toMatchObject({ name: 'Escopeta automática', ref: 'af:escopeta:automatica', cat: 'arma' });
    expect(it.notes).toMatch(/Munición: Cartuchos metálicos o cartuchos de papel de escopeta · sólo pólvora blanca/);
    r = dmGiveCatalogItem(r.character, 'agarias:mun:escopeta:papel:blanca', { quantity: 2 });
    r = dmGiveCatalogItem(r.character, 'agarias:mun:escopeta:papel:blanca', { quantity: 1 });
    expect(r.character.equipment.items.filter((x) => x.ref === 'mun:escopeta:papel:blanca')).toEqual([expect.objectContaining({ quantity: 30 })]);
    expect(dmGiveCatalogItem(createCharacter(), 'agarias:mun:fusil:redonda:negra').error).toMatch(/ya no existe/);
  });
});

describe('Taller del Ingeniero', () => {
  it('una receta por familia (las de antes conservan su id)', () => {
    const r = allRecipes(ingeniero());
    for (const f of FAMILIAS) expect(r.some((x) => x.familia === f.id), f.id).toBe(true);
    expect(r.find((x) => x.id === 'mosquete').familia).toBe('mosquete-avancarga');
    expect(tallerProducts().some((p) => p.id === 'taller-obra-municion-agarias')).toBe(false);
  });
  it('construye la variante elegida, con su referencia', () => {
    const r = build(ingeniero(), 'af-cerrojo', [], { ...HERR, variante: 'hibrido' });
    expect(r.errors).toEqual([]);
    expect(r.character.equipment.weapons.at(-1)).toMatchObject({ name: 'Rifle de cerrojo híbrido semiautomático', ref: 'af:cerrojo:hibrido', damage: '2d10 perforante' });
    expect(r.plan.recipe.complejidad).toBe('Intrincado');
    expect(planBuild(ingeniero(), 'af-cerrojo', [], { ...HERR, variante: 'nada' }).errors).toEqual(['Esa variante no existe.']);
  });
  it('munición: la bala fija la complejidad y la pólvora blanca pide Ingeniero 6', () => {
    const negra = planBuild(ingeniero(1), 'municion-agarias', [], { ...HERR, municion: { calibre: 'mosquete', bala: 'redonda', polvora: 'negra' } });
    expect(negra.errors).toEqual([]);
    expect(negra.recipe.complejidad).toBe('Trivial');
    expect(negra.materials).toEqual({ chatarra: 2, polvora: 1 });
    const blanca = planBuild(ingeniero(1), 'municion-agarias', [], { ...HERR, municion: { calibre: 'mosquete', bala: 'redonda', polvora: 'blanca' } });
    expect(blanca.errors.join(' ')).toMatch(/Pólvora blanca: necesitas Ingeniero 6/);
    const sin = planBuild(ingeniero(11), 'municion-agarias', [], { ...HERR, municion: { calibre: 'fusil', bala: 'sin-casquillo', polvora: 'blanca', punta: 'redonda' } });
    expect(sin.errors).toEqual([]);
    expect(sin.recipe.complejidad).toBe('Intrincado');
    expect(planBuild(ingeniero(), 'municion-agarias', [], { ...HERR, municion: { calibre: 'fusil', bala: 'redonda', polvora: 'negra' } }).errors[0]).toMatch(/vayan juntos/);
  });
  it('la munición sale como munición y el arma la dispara', () => {
    let c = build(ingeniero(), 'af-palanca', [], { ...HERR, variante: 'pistola' }).character;
    const r = build(c, 'municion-agarias', [], { ...HERR, municion: { calibre: 'pistola', bala: 'metalica', polvora: 'negra', punta: 'puntiaguda' } });
    c = r.character;
    expect(c.equipment.items.at(-1)).toMatchObject({ ref: 'mun:pistola:metalica:negra:puntiaguda', quantity: 20, cat: 'municion' });
    const pesada = build(c, 'municion-agarias', [], { ...HERR, municion: { calibre: 'pesado', bala: 'metalica', polvora: 'blanca' } });
    expect(pesada.character.equipment.items.at(-1).quantity).toBe(10);
    const i = c.equipment.weapons.findIndex((w) => w.ref === 'af:palanca:pistola');
    expect(disponiblesPara(c, c.equipment.weapons[i])).toBe(20);
  });
});

describe('Forja', () => {
  it('el intérprete reconoce cada arma y su variante', () => {
    expect(interpretar('un rifle de cerrojo lineal').forma).toBe('af-cerrojo--lineal');
    expect(interpretar('subametralladora moderna de acero').forma).toBe('af-subametralladora--moderna');
    expect(interpretar('una ametralladora de proposito general').forma).toBe('af-ametralladora-ligera--proposito-general');
    expect(interpretar('rifle de energia').forma).toBe('rifle-energia');
    expect(interpretar('mosquete').forma).toBe('mosquete');
  });
  it('la obra sale con su referencia, su daño y lo que dispara', () => {
    const d = nuevoDiseno({ forma: 'af-revolver--doble-accion', materiales: { canon: 'mineria:hierro', mecanismo: 'mineria:hierro', culata: 'lenador:roble' } });
    const calc = calcular(d, { rango: 6 });
    expect(calc.arma).toMatchObject({ damage: '2d8 perforante' });
    expect(calc.efectosTexto.join(' ')).toMatch(/Munición: Cartuchos metálicos de pistola/);
    let c = createCharacter();
    c.equipment.coins.gp = 500;
    c.oficios = { bolsas: { mineria: { contenido: { 'hierro|comun': 20 } }, lenador: { contenido: { 'roble|comun': 5 } } } };
    const ini = iniciarProyecto(c, { diseno: d, taller: 'alquilado', dia: 1, rango: 6 });
    expect(ini.error).toBeUndefined();
    c = ini.character;
    const p = forjaDe(c).proyectos[0];
    p.estado = 'terminado';
    p.q = [0.2];
    c.oficios.estado.forja.proyectos[0] = p;
    const fin = entregarObra(c, { proyectoId: p.id, dia: 2, rangoIndice: 6, autor: 'Brann' });
    expect(fin.error).toBeUndefined();
    expect(fin.item).toMatchObject({ ref: 'af:revolver:doble-accion', cat: 'arma' });
    expect(fin.item.forja).toBeTruthy();
  });
});

describe('Manual de armas de fuego', () => {
  it('muestra pólvoras, balas, calibres y cada familia; filtra por grupo y por texto', () => {
    const el = document.createElement('div');
    manualArmas(el);
    const txt = el.textContent;
    for (const t of ['Pólvora negra', 'Pólvora blanca', 'Cartucho de papel', 'Munición sin casquillo', 'Pesado (antimaterial)', 'Rifle antimaterial', 'Revólver de ruptura', 'Abanicar el martillo']) expect(txt).toContain(t);
    expect(el.querySelectorAll('.af-familia')).toHaveLength(FAMILIAS.length);
    el.querySelector('[data-af-grupo="ametralladoras"]').click();
    expect(el.querySelectorAll('.af-familia')).toHaveLength(5);
    el.querySelector('[data-af-grupo="todos"]').click();
    const input = el.querySelector('[data-af-texto]');
    input.value = 'sin casquillo';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect([...el.querySelectorAll('.af-familia h3')].map((h) => h.textContent)).toEqual(['Rifle semiautomático', 'Carabina', 'Rifle de asalto', 'Rifle de batalla']);
  });
});
