// Compras y ventas de la Tienda.
//
// Recalculan el precio con el mismo modelo que la interfaz (o el trato
// negociado vigente) y validan stock, monedas y caja. Devuelven el mundo del
// mercado y el PERSONAJE nuevos: el dinero sale de `equipment.coins` y el
// objeto entra en el inventario de la ficha. Quien llama guarda ambos.

import { pay, receiveCoins, coinsInCp, formatCp } from '../money.js';
import { quoteBuy, quoteSell } from './pricing.js';
import { cloneWorld, haggleKey, pushLedger } from './state.js';
import { shopClosure } from './simulation.js';
import { grantItem, takeItem, ownedUnits } from './inventory.js';
import { availability, shopRegion } from './presence.js';
import { remember } from './memory.js';
import { bumpProduct, bumpRenown, countInventionSale } from './popularity.js';
import { esPersonajeDm, NO_VENDE } from '../oficios/core/dm.js';

/** Desglose del total: unidades al precio del trato + resto a precio de lista. */
export function priceBreakdown(quote, qty) {
  const dealQty = quote.deal ? Math.min(qty, quote.deal.qty) : 0;
  const dealUnit = quote.deal?.unit ?? 0;
  const restQty = qty - dealQty;
  return { dealQty, dealUnit, restQty, listUnit: quote.listUnit, total: dealQty * dealUnit + restQty * quote.listUnit };
}

function ledgerEntry(world, { charId, charName, shopId, item, side, qty, breakdown }) {
  return {
    id: `${world.day}-${world.ledger.length}-${Math.random().toString(36).slice(2, 8)}`,
    day: world.day,
    at: new Date().toISOString(),
    charId,
    charName: charName ?? '',
    shopId,
    itemId: item.id,
    name: item.name,
    side,
    qty,
    total: breakdown.total,
    negotiated: breakdown.dealQty > 0,
    saved: breakdown.dealQty ? Math.abs(breakdown.listUnit - breakdown.dealUnit) * breakdown.dealQty : 0,
  };
}

/**
 * Comprobaciones comunes. `here` (ubicación del jugador) activa la regla de
 * presencia: sólo se comercia con quien está en el mismo sitio y atiende.
 */
function check(world, ctx, { shopId, qty, character, here, charId }) {
  const amount = Math.trunc(Number(qty));
  if (!Number.isInteger(amount) || amount < 1) return { error: 'Cantidad inválida.' };
  if (!character) return { error: 'Elige un personaje.' };
  const closure = shopClosure(world, ctx, shopId);
  if (closure) return { error: `${closure.name}: la tienda está cerrada hoy.` };
  if (here !== undefined && here !== null) {
    const keeper = ctx.keeperOf(shopId);
    const status = availability(world, ctx, keeper, { charId });
    if (status.location !== here) return { error: `${keeper?.short ?? 'El comerciante'} no está aquí.`, reason: 'absent' };
    if (!status.open) return { error: status.reason ?? 'Ahora no atiende.', reason: 'closed' };
  }
  return { amount };
}

export function buy(world, ctx, { charId = null, charName, shopId, itemId, qty = 1, character, profile = null, here = undefined }) {
  const ok = check(world, ctx, { shopId, qty, character, here, charId });
  if (ok.error) return ok;
  const quote = quoteBuy(world, ctx, { shopId, itemId, charId, profile });
  if (!quote) return { error: 'Este objeto no se vende aquí.' };
  if (quote.refused) return { error: quote.refused, reason: 'refused' };
  if (quote.locked) return { error: quote.locked, reason: 'locked' };
  if (quote.available < ok.amount) return { error: quote.available ? `Solo quedan ${quote.available}.` : 'Está agotado.' };

  const breakdown = priceBreakdown(quote, ok.amount);
  const payment = pay(character.equipment.coins, breakdown.total);
  if (!payment.ok) return { error: `No te alcanza: faltan ${formatCp(breakdown.total - coinsInCp(character.equipment.coins))}.`, reason: 'funds' };

  const item = ctx.item(itemId);
  let next = structuredClone(character);
  next.equipment.coins = payment.coins;
  next = grantItem(next, item, ok.amount);

  const w = cloneWorld(world);
  const shop = w.shops[shopId];
  if (!shop.stock[itemId].unlimited) shop.stock[itemId].qty -= ok.amount;
  shop.cash = (shop.cash ?? 0) + breakdown.total;
  if (breakdown.dealQty) w.deals[haggleKey(charId, shopId, itemId, 'buy')].qty -= breakdown.dealQty;
  const ledger = ledgerEntry(w, { charId, charName, shopId, item, side: 'buy', qty: ok.amount, breakdown });
  pushLedger(w, ledger);
  const keeper = ctx.keeperOf(shopId);
  remember(w, ctx, charId, keeper, 'bought');
  if (!breakdown.dealQty && quote.marketUnit && breakdown.total >= 1000 && quote.listUnit > quote.marketUnit * 1.15) remember(w, ctx, charId, keeper, 'overpaid');
  return { world: w, character: next, ledger };
}

export function sell(world, ctx, { charId = null, charName, shopId, itemId, qty = 1, character, profile = null, here = undefined }) {
  if (esPersonajeDm(character)) return { error: NO_VENDE, reason: 'dm' };
  const ok = check(world, ctx, { shopId, qty, character, here, charId });
  if (ok.error) return ok;
  const item = ctx.item(itemId);
  if (!item) return { error: 'La tienda no conoce ese objeto.' };
  if (ownedUnits(character, item) < ok.amount) return { error: item.bundle ? `Necesitas lotes completos de ${item.bundle}.` : 'No tienes tantas unidades.' };
  const quote = quoteSell(world, ctx, { shopId, itemId, charId, profile });
  if (!quote.unit) return { error: 'No le interesa comprar eso.' };
  if (quote.refused) return { error: quote.refused, reason: 'refused' };
  const breakdown = priceBreakdown(quote, ok.amount);
  if ((world.shops[shopId]?.cash ?? 0) < breakdown.total) {
    return { error: `Hoy no tiene tanto en caja (tiene ${formatCp(world.shops[shopId].cash)}).`, reason: 'cash' };
  }

  const taken = takeItem(character, item, ok.amount);
  if (taken.error) return taken;
  const next = taken.character;
  next.equipment.coins = receiveCoins(next.equipment.coins, breakdown.total);

  const w = cloneWorld(world);
  const shop = w.shops[shopId];
  const entry = shop.stock[itemId];
  if (entry) {
    if (!entry.unlimited) entry.qty += ok.amount;
  } else {
    shop.stock[itemId] = { qty: ok.amount, target: 0, consigned: true, since: w.day };
  }
  shop.cash -= breakdown.total;
  if (breakdown.dealQty) w.deals[haggleKey(charId, shopId, itemId, 'sell')].qty -= breakdown.dealQty;
  const ledger = ledgerEntry(w, { charId, charName, shopId, item, side: 'sell', qty: ok.amount, breakdown });
  pushLedger(w, ledger);
  remember(w, ctx, charId, ctx.keeperOf(shopId), 'sold');
  // Vender tus inventos los da a conocer en la región (y a ti como inventor).
  if (item.tags?.includes('invento')) {
    const region = shopRegion(w, ctx, shopId);
    bumpProduct(w, item.id, region, 3 * ok.amount);
    bumpRenown(w, charId, region, 0.5 * ok.amount);
    countInventionSale(w, charId, ok.amount);
  }
  return { world: w, character: next, ledger };
}
