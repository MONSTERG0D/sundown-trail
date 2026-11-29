/**
 * Loot tables (Part 17b): what Eli finds when he searches a body. GAME_BIBLE §6 keeps valuables at $5–80.
 * Each table: money [min, max] in dollars, `rolls` draws from `pool`, each draw hits with `chance`.
 * Pool entries are [itemId, weight, [minQty, maxQty]]. Mission NPCs can opt out with def.noLoot.
 */
export const LOOT = Object.freeze({
  civilian: { money: [0.1, 3], rolls: 1, chance: 0.45, pool: [
    ['canned_beans', 4, [1, 1]], ['jerky', 3, [1, 2]], ['apple', 3, [1, 2]], ['cornbread', 2, [1, 1]], ['coffee', 2, [1, 1]],
    ['tin_harmonica', 2, [1, 1]], ['ivory_comb', 2, [1, 1]], ['brass_compass', 1, [1, 1]], ['silver_locket', 1, [1, 1]], ['cameo_brooch', 1, [1, 1]],
    ['pocket_watch', 1, [1, 1]], ['pearl_earrings', 0.5, [1, 1]]] },
  law: { money: [1, 6], rolls: 1, chance: 0.6, pool: [
    ['ammo_revolver', 4, [6, 12]], ['ammo_repeater', 3, [6, 12]], ['coffee', 2, [1, 1]], ['health_tonic', 1, [1, 1]], ['chewing_tobacco', 2, [1, 1]],
    ['pocket_watch', 1, [1, 1]], ['silver_flask', 1, [1, 1]], ['gun_parts', 1.5, [1, 2]]] },
  outlaw: { money: [0.5, 8], rolls: 2, chance: 0.55, pool: [
    ['ammo_revolver', 5, [4, 12]], ['ammo_repeater', 2, [4, 10]], ['ammo_shotgun', 1, [2, 6]], ['jerky', 3, [1, 2]], ['salt_pork', 2, [1, 1]],
    ['snake_oil', 2, [1, 1]], ['chewing_tobacco', 2, [1, 1]], ['deck_of_cards', 3, [1, 1]], ['gold_tooth', 2, [1, 2]], ['silver_flask', 1, [1, 1]],
    ['gold_ring', 0.6, [1, 1]], ['gold_pocket_watch', 0.4, [1, 1]], ['gold_nugget', 0.2, [1, 1]], ['gun_parts', 2.5, [1, 2]]] },
  cinder: { money: [1, 10], rolls: 2, chance: 0.6, pool: [
    ['ammo_revolver', 4, [6, 12]], ['ammo_repeater', 3, [6, 12]], ['ammo_shotgun', 2, [4, 8]], ['sardines', 2, [1, 2]], ['snake_oil', 2, [1, 1]],
    ['deck_of_cards', 2, [1, 1]], ['gold_tooth', 2, [1, 2]], ['turquoise_bracelet', 1, [1, 1]], ['gold_ring', 1, [1, 1]], ['gold_nugget', 0.4, [1, 1]], ['gun_parts', 2.5, [1, 2]]] },
  blackstone: { money: [2, 12], rolls: 2, chance: 0.55, pool: [
    ['ammo_repeater', 4, [6, 12]], ['ammo_rifle', 2, [3, 6]], ['ammo_revolver', 3, [6, 12]], ['canned_peaches', 2, [1, 1]], ['chocolate_bar', 1, [1, 1]],
    ['silver_cufflinks', 2, [1, 1]], ['silver_flask', 2, [1, 1]], ['gold_pocket_watch', 1, [1, 1]], ['gold_ring', 0.8, [1, 1]], ['gun_parts', 2, [1, 3]]] },
});
/** Factions without their own table (missions add 'ally' and more) fall back to this one. */
export const LOOT_FALLBACK = 'civilian';
/** Bounty hunters carry what an outlaw carries. */
export function lootTableFor(npc) {
  if (npc?.def?.bountyHunter) return LOOT.outlaw;
  return LOOT[npc?.faction] || LOOT[LOOT_FALLBACK];
}

/** Rolls a table. rnd is injectable for tests. Returns { money (2 dp), items: [[id, qty], …] } with ids merged. */
export function rollLoot(table, rnd = Math.random) {
  const money = Math.round((table.money[0] + rnd() * (table.money[1] - table.money[0])) * 100) / 100;
  const total = table.pool.reduce((a, e) => a + e[1], 0), got = new Map();
  for (let i = 0; i < table.rolls; i++) {
    if (rnd() >= table.chance) continue;
    let r = rnd() * total, pick = table.pool[table.pool.length - 1];
    for (const e of table.pool) { if ((r -= e[1]) < 0) { pick = e; break; } }
    const [id, , [a, b]] = pick, qty = a + Math.floor(rnd() * (b - a + 1));
    got.set(id, (got.get(id) || 0) + qty);
  }
  return { money, items: [...got] };
}
