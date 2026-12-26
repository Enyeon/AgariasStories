// AgSt 2.80: disolver un Clan y el editor del Clan sin desbordarse.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ApiError } from '../src/services/api.js';
import { campaignError } from '../src/services/campaign-play.js';

const css = (p) => readFileSync(join(__dirname, '../src', p), 'utf8');
const sql = readFileSync(join(__dirname, '../../supabase/migrations/20261229000000_disolver_clan.sql'), 'utf8');

describe('disolver un Clan', () => {
  it('el servidor pide el DM y el nombre, y no borra lo de los jugadores', () => {
    expect(sql).toMatch(/role_for\(campaign_id, dm_key\) is distinct from 'dm'/);
    expect(sql).toMatch(/<> lower\(x\.name\)/);
    expect(sql).toMatch(/c\.mueble is not null[\s\S]*fail\('in_use'\)/);
    expect(sql).toMatch(/insert into agarias\.shared_ledger[\s\S]*'clan_disuelto'/);
  });

  it('«in_use» y la migración que falta tienen texto para la persona', () => {
    expect(campaignError(new ApiError('in_use', 'in_use')).userMessage).toMatch(/recojan/);
    const e = campaignError(Object.assign(new ApiError('server_not_ready', 'x'), { rpc: 'alliance_dissolve' }));
    expect(e.userMessage).toMatch(/20261229000000_disolver_clan\.sql/);
  });
});

describe('editor del Clan', () => {
  it('los estilos de campos de la Tienda no salen de la Tienda', () => {
    const shop = css('views/shop/shop.css');
    expect(shop).not.toMatch(/^\.field input/m);
    expect(shop).not.toMatch(/^\.field \{/m);
  });
  it('los fieldset no desbordan y las opciones largas se reparten', () => {
    const c = css('styles/components.css');
    expect(c).toMatch(/:where\(fieldset\.field\) \{ min-width: 0;/);
    expect(c).toMatch(/\.check--bloque \{/);
  });
});
