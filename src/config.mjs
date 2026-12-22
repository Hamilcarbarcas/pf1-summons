/**
 * Summon config model and storage. DESIGN.md §4.2, §5.
 *
 * Item-level config at the item's `flags.pf1-summons.config`. An action that has its own config
 * keeps it at the action's `flags.pf1-summons.config` (PF1 v12 actions have flags), so PF1's own
 * duplicate and delete carry it. v13 kept these on the item, keyed by action id; `migrate-v14.mjs`
 * moves them.
 */

import { MODULE_ID } from "./const.mjs";

export const MODES = {
  "": "PF1SUM.Sheet.Mode.None",
  fixed: "PF1SUM.Sheet.Mode.Fixed",
  list: "PF1SUM.Sheet.Mode.List",
};

export const PICKS = { all: "PF1SUM.Sheet.Pick.All", one: "PF1SUM.Sheet.Pick.One" };

export const DISPOSITIONS = {
  summoner: "PF1SUM.Sheet.Disposition.Summoner",
  friendly: "TOKEN.DISPOSITION.FRIENDLY",
  neutral: "TOKEN.DISPOSITION.NEUTRAL",
  hostile: "TOKEN.DISPOSITION.HOSTILE",
  secret: "TOKEN.DISPOSITION.SECRET",
};

export const OWNERSHIP_MODES = {
  none: "PF1SUM.Sheet.Ownership.None",
  caster: "PF1SUM.Sheet.Ownership.Caster",
  summonerOwners: "PF1SUM.Sheet.Ownership.SummonerOwners",
};

export const COMBAT_MODES = {
  default: "PF1SUM.Sheet.Combat.Default",
  add: "PF1SUM.Sheet.Combat.Add",
  group: "PF1SUM.Sheet.Combat.Group",
  skip: "PF1SUM.Sheet.Combat.Skip",
};

/** Duration units; blank = the action's own duration. */
export const DURATION_UNITS = {
  "": "PF1SUM.Sheet.Duration.FromAction",
  round: "PF1.Time.Period.round.Label",
  minute: "PF1.Time.Period.minute.Label",
  hour: "PF1.Time.Period.hour.Label",
  day: "PF1.Time.Period.day.Label",
  perm: "PF1.Time.Period.perm.Label",
};

export const itemBase = () => `flags.${MODULE_ID}.config`;
/** Where an action's own config lives, relative to the action. Written through `action.update`. */
export const actionBase = () => `flags.${MODULE_ID}.config`;

export function defaultConfig() {
  return {
    mode: "",
    fixed: { entries: [], pick: "all", upTo: false },
    // Empty `lists` = every list of the family.
    list: { family: "", level: "@sl", lists: [] },
    skipDialog: false,
    duration: { value: "", units: "" },
    range: "",
    disposition: "summoner",
    ownership: { mode: "none" },
    combat: "default",
    items: [],
    data: { cl: "", saveDC: "", extra: [] },
    animation: { summon: "", dismiss: "" },
  };
}

export const newEntry = (actor = {}) => ({
  id: foundry.utils.randomID(8),
  actor: { name: actor.name ?? "", uuid: actor.uuid ?? null },
  quantity: "1",
  linked: !!actor.linked,
});

/** Stored config merged over defaults, arrays guaranteed. */
export function normalize(raw) {
  const cfg = foundry.utils.mergeObject(defaultConfig(), raw ?? {}, { inplace: false, insertKeys: true });
  if (!Array.isArray(cfg.fixed.entries)) cfg.fixed.entries = [];
  cfg.fixed.entries = cfg.fixed.entries.map((e) => foundry.utils.mergeObject(newEntry(), e ?? {}, { inplace: false }));
  if (!Array.isArray(cfg.list.lists)) cfg.list.lists = [];
  if (!Array.isArray(cfg.items)) cfg.items = [];
  if (!Array.isArray(cfg.data.extra)) cfg.data.extra = [];
  delete cfg.override;
  return cfg;
}

export const readItemConfig = (item) => normalize(item?.flags?.[MODULE_ID]?.config);

/** The action's own config, which replaces the item's, or null when it follows the item. */
export function readActionOverride(action) {
  const raw = action?.flags?.[MODULE_ID]?.config;
  return raw ? normalize(raw) : null;
}

/** Config governing a use of this action, or null when it doesn't summon. */
export function effectiveConfig(item, actionId) {
  const action = actionId ? item?.actions?.get(actionId) : null;
  const cfg = readActionOverride(action) ?? readItemConfig(item);
  return cfg.mode ? cfg : null;
}
