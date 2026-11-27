import { ITEMS } from '../data/items.js';
import { lootTableFor, rollLoot } from '../data/loot.js';
import { HONOR_ACT, isInnocent } from '../social/Honor.js';

/**
 * Searching bodies (Part 17b). When an NPC dies a "Search body" prompt appears over it; pressing interact rolls its
 * faction's loot table (data/loot.js) into Eli's wallet and satchel. Searching an innocent costs honor (Bible §6,
 * "Loot a civilian body −0.5"). The prompt goes away once searched or when the corpse despawns.
 */
export const TUNING = { radius: 2.2 };

export function attachLoot(system, npc) {
  const g = system.game;
  if (!g.interact || npc.def?.noLoot || npc._loot) return null;
  npc._loot = g.interact.register({
    position: npc.position, radius: TUNING.radius, label: 'Search body', priority: 1,
    // not from the saddle, and never while E is busy with the lasso (hogtying, carrying someone)
    condition: (game) => { const L = game.get?.('combat')?.lasso; return npc.dead && game.player?.state !== 'mounted' && !(L && (L.carrying || L.target)); },
    onInteract: (game) => searchBody(game, npc),
  });
  return npc._loot;
}

export function detachLoot(system, npc) {
  if (npc._loot) { system.game.interact?.unregister(npc._loot); npc._loot = null; }
}

export function searchBody(g, npc) {
  if (!npc._loot) return null;
  g.interact.unregister(npc._loot); npc._loot = null; npc.searched = true;
  const { money, items } = rollLoot(lootTableFor(npc));
  if (money > 0) g.sys('wallet')?.add(money, 'loot');
  const inv = g.sys('inventory'), found = [];
  for (const [id, qty] of items) { if (!ITEMS[id]) continue; inv?.add(id, qty); found.push(qty > 1 ? `${ITEMS[id].name} ×${qty}` : ITEMS[id].name); }
  if (isInnocent(npc)) g.events.emit(HONOR_ACT, { action: 'lootCivilian' });
  const bits = [money > 0 ? `$${money.toFixed(2)}` : null, ...found].filter(Boolean);
  g.ui?.notify(bits.length ? `Found ${bits.join(', ')}.` : 'Nothing worth taking.', { duration: 3 });
  g.audio?.play?.('ui_click');
  return { money, items };
}
