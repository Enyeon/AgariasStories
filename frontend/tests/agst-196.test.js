// AgSt 1.96: Buzón del DM (pedidos del mercado en un solo sitio).
import { describe, it, expect } from 'vitest';
import { pendientesMercado } from '../src/views/campaign-buzon.js';

const world = () => ({
  day: 14,
  maestros: { solicitudes: [{ id: 'sol1', estado: 'pendiente', charId: 'pc1', charName: 'Ana', maestroId: 'belmor', maestro: 'Belmor', profesion: 'forja', dia: 13 }, { id: 'sol2', estado: 'aprobada', charName: 'Bru', dia: 2 }] },
  forja: { solicitudes: [{ id: 'f1', estado: 'pendiente', charName: 'Bru', nombre: 'Espada', otros: [{ texto: 'brilla', rareza: 'raro', via: 'magia' }], dia: 10 }] },
  investigacion: { hallazgos: [{ id: 'h1', estado: 'pendiente', charName: 'Ana', titulo: 'Un mapa', clase: 'mapa', dia: 12 }] },
  alquimia: { inventadas: [], biomancia: { proyectos: [{ id: 'bio-aaaa', estado: 'revision', nombre: 'Lobito', charName: 'Ana', dia: 5 }] }, injertos: [] },
});

describe('buzón del DM', () => {
  it('reúne los pendientes del mercado, los más nuevos primero', () => {
    const p = pendientesMercado(world());
    expect(p.map((x) => x.key)).toEqual(['maestro:sol1', 'hallazgo:h1', 'forja:f1', 'bio:bio-aaaa']);
    expect(pendientesMercado(null)).toEqual([]);
  });
  it('lo que necesita el Homebrew no tiene botones (se avisa dónde hacerlo)', () => {
    const bio = pendientesMercado(world()).find((x) => x.key === 'bio:bio-aaaa');
    expect(bio.acciones).toEqual([]);
    expect(bio.nota).toMatch(/Alquimia/);
  });
  it('aprobar un aprendiz lo resuelve en el mundo', () => {
    const it0 = pendientesMercado(world()).find((x) => x.key === 'maestro:sol1');
    const res = it0.decidir(world(), 'si');
    expect(res.error).toBeUndefined();
    expect(res.world.maestros.solicitudes.find((s) => s.id === 'sol1').estado).toBe('aprobada');
    expect(pendientesMercado(res.world).some((x) => x.key === 'maestro:sol1')).toBe(false);
  });
  it('hallazgo: real, poca cosa o nada', () => {
    const h = pendientesMercado(world()).find((x) => x.key === 'hallazgo:h1');
    expect(h.decidir(world(), 'menor').world.investigacion.hallazgos[0].estado).toBe('menor');
  });
  it('forja: se aprueba con la rareza propuesta', () => {
    const f = pendientesMercado(world()).find((x) => x.key === 'forja:f1');
    const s = f.decidir(world(), 'si').world.forja.solicitudes[0];
    expect(s.estado).toBe('aprobada');
    expect(s.rarezas).toEqual(['raro']);
  });
});
