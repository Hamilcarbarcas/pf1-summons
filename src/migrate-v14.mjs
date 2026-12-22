/**
 * v14 cutover: per-action summon configs move onto their actions.
 *
 * v13 kept an action's own config on the item, at `flags.pf1-summons.actions.<actionId>` with
 * `override: true`, because PF1 v11 actions had no flags. PF1 v12 actions do, so each one moves to
 * `system.actions.<id>.flags.pf1-summons.config`, without `override`. Entries for actions that no
 * longer exist, and entries that never overrode anything, are dropped with the old key. An action
 * that already has a config of its own keeps it. Safe to run twice: the old key is deleted, so a
 * second run finds nothing.
 *
 * The world part runs by itself once, for the active GM, after PF1 has migrated the world.
 * Compendiums are left to the GM, at cutover:
 *
 *   await game.pf1Summons.migrateV14()                                // dry run, world
 *   await game.pf1Summons.migrateV14({ dryRun: false, packs: true })  // also every unlocked Item/Actor pack
 *
 * This needs the action ids v13 stored: `keepIds()` at init keeps them through PF1's conversion.
 */

import { MODULE_ID } from "./const.mjs";

/** Bumped when a new step is added; the world part runs while the stored value is lower. */
const DATA_VERSION = 1;
export const VERSION_KEY = "dataVersion";

/** The update moving one item's per-action configs, from its source data, or null. */
function itemUpdate(source) {
  const legacy = source.flags?.[MODULE_ID]?.actions;
  if (legacy === undefined) return null;
  const actions = source.system?.actions ?? {};
  const update = { _id: source._id, [`flags.${MODULE_ID}.actions`]: _del };
  let moved = 0;
  for (const [id, raw] of Object.entries(legacy ?? {})) {
    if (!raw?.override || !actions[id]) continue;
    if (actions[id].flags?.[MODULE_ID]?.config !== undefined) continue;
    const { override, ...config } = raw;
    update[`system.actions.${id}.flags.${MODULE_ID}.config`] = config;
    moved++;
  }
  return { update, moved };
}

/** Updates for a list of items; `only` limits it to these ids (a token's own items). */
function itemUpdates(items, only = null) {
  const updates = [];
  let moved = 0;
  for (const item of items) {
    if (only && !only.has(item.id)) continue;
    const result = itemUpdate(item._source ?? item);
    if (!result) continue;
    updates.push(result.update);
    moved += result.moved;
  }
  return { updates, moved };
}

/**
 * Move v13 per-action configs onto their actions. GM only.
 * @param {object} [options]
 * @param {boolean} [options.dryRun=true]           Report only.
 * @param {boolean|string[]} [options.packs=false]  Also packs: true for every unlocked Item and Actor
 *   pack, or a list of pack ids. A locked pack is reported and skipped.
 * @returns {Promise<{document: string, items: number, moved: number}[]>}
 */
export async function migrateV14(options = {}) {
  return (await migrate(options)).rows;
}

/** @returns {Promise<{rows: object[], failed: string[]}>} */
async function migrate({ dryRun = true, packs = false } = {}) {
  if (!game.user.isGM) {
    ui.notifications.warn("PF1SUM.Migration.GMOnly", { localize: true });
    return { rows: [], failed: [] };
  }
  const rows = [];
  const failed = [];

  const run = async (label, items, commit, only = null) => {
    try {
      const { updates, moved } = itemUpdates(items, only);
      if (!updates.length) return;
      rows.push({ document: label, items: updates.length, moved });
      if (!dryRun) await commit(updates);
    } catch (err) {
      failed.push(label);
      console.error(`${MODULE_ID} | v14 migration: "${label}" failed`, err);
    }
  };

  await run("World items", game.items, (u) => Item.implementation.updateDocuments(u));
  for (const actor of game.actors) {
    await run(`Actor: ${actor.name}`, actor.items, (u) => actor.updateEmbeddedDocuments("Item", u));
  }
  for (const scene of game.scenes) {
    for (const token of scene.tokens) {
      if (token.actorLink || !token.actor) continue;
      // Only the items the token's delta holds: the rest are the world actor's, done above.
      const own = new Set((token.delta?._source.items ?? []).map((i) => i._id));
      if (!own.size) continue;
      const actor = token.actor;
      await run(`Token: ${token.name} (${scene.name})`, actor.items, (u) => actor.updateEmbeddedDocuments("Item", u), own);
    }
  }

  if (packs) {
    const wanted = Array.isArray(packs) ? new Set(packs) : null;
    for (const pack of game.packs) {
      if (wanted ? !wanted.has(pack.collection) : !["Item", "Actor"].includes(pack.documentName)) continue;
      if (pack.locked) {
        rows.push({ document: `Pack (locked, skipped): ${pack.collection}`, items: 0, moved: 0 });
        continue;
      }
      const docs = await pack.getDocuments();
      if (pack.documentName === "Item") {
        await run(`Pack: ${pack.collection}`, docs, (u) => Item.implementation.updateDocuments(u, { pack: pack.collection }));
      } else if (pack.documentName === "Actor") {
        for (const actor of docs) {
          await run(`Pack: ${pack.collection} / ${actor.name}`, actor.items, (u) => actor.updateEmbeddedDocuments("Item", u));
        }
      }
    }
  }

  if (rows.length) console.table(rows);
  const items = rows.reduce((n, r) => n + r.items, 0);
  const moved = rows.reduce((n, r) => n + r.moved, 0);
  console.log(`${MODULE_ID} | v14 migration${dryRun ? " (dry run)" : ""}: ${items} item(s), ${moved} action config(s) moved.`);
  if (failed.length) ui.notifications.warn(game.i18n.format("PF1SUM.Migration.Failed", { count: failed.length }));
  return { rows, failed };
}

/** The world part, once per world, by the active GM, once PF1's own migration is done. */
async function runWorldMigration() {
  if (!game.user.isActiveGM) return;
  if (game.settings.get(MODULE_ID, VERSION_KEY) >= DATA_VERSION) return;
  // PF1 did not finish migrating (an error, or a development build): try again at the next load.
  if (pf1.migrations.check().need) return;
  const { rows, failed } = await migrate({ dryRun: false });
  // Anything that failed is tried again at the next load.
  if (!failed.length) await game.settings.set(MODULE_ID, VERSION_KEY, DATA_VERSION);
  const moved = rows.reduce((n, r) => n + r.moved, 0);
  if (moved) ui.notifications.info(game.i18n.format("PF1SUM.Migration.Done", { count: moved }));
}

/** Called at init. PF1 fires `pf1.ready` once its own migration is over, or wasn't needed. */
export function registerMigration() {
  game.settings.register(MODULE_ID, VERSION_KEY, { scope: "world", config: false, type: Number, default: 0 });
  Hooks.once("pf1.ready", () => runWorldMigration().catch((err) => console.error(`${MODULE_ID} | v14 migration failed`, err)));
}
