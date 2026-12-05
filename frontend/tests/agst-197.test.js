// AgSt 1.97: las alianzas de jugadores en Campaña → Mundo.
import { describe, it, expect } from 'vitest';
import { normalizeOrg } from '../src/domain/campaign-world.js';

describe('organización vinculada a una alianza de jugadores', () => {
  it('guarda el id de la alianza sólo si es válido', () => {
    expect(normalizeOrg({ tipo: 'alianza', alianzaId: 'pacto001' }).alianzaId).toBe('pacto001');
    expect(normalizeOrg({ tipo: 'alianza', alianzaId: 'NO VALE!' })).not.toHaveProperty('alianzaId');
    expect(normalizeOrg({ tipo: 'alianza' })).not.toHaveProperty('alianzaId');
  });
});
