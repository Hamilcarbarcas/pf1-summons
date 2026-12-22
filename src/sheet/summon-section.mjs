/**
 * The Summoning section: item Advanced tab and action Misc tab. DESIGN.md §4, §5.
 *
 * Plain fields persist through the kit's `bindFields` without a re-render. Row lists (entries,
 * items, extra data) save the whole array; adding or removing a row draws the section again.
 * Both sections are kit sections (`registerSheetSection`), registered when this file loads.
 */

import { CSS, MODULE_ID, TEMPLATES } from "../const.mjs";
import {
  COMBAT_MODES,
  DISPOSITIONS,
  DURATION_UNITS,
  MODES,
  OWNERSHIP_MODES,
  PICKS,
  actionBase,
  itemBase,
  newEntry,
  normalize,
  readActionOverride,
  readItemConfig,
} from "../config.mjs";
import { registerSheetSection } from "../common/sheet/inject.mjs";
import { makeCollapsible } from "../common/sheet/collapse.mjs";
import { bindFields } from "../common/sheet/field-bind.mjs";
import { attachFormulaPreview } from "../common/sheet/formula-preview.mjs";
import { listsFor, registry } from "../lists.mjs";

const M = `${CSS}summon`;
const FALLBACK_IMG = "icons/svg/mystery-man.svg";

const FIELDS = {
  mode: { type: "text" },
  "fixed.pick": { type: "text" },
  "fixed.upTo": { type: "checkbox" },
  skipDialog: { type: "checkbox" },
  "duration.value": { type: "text" },
  "duration.units": { type: "text" },
  range: { type: "text" },
  disposition: { type: "text" },
  "ownership.mode": { type: "text" },
  combat: { type: "text" },
  "data.cl": { type: "text" },
  "data.saveDC": { type: "text" },
  "animation.summon": { type: "text" },
  "animation.dismiss": { type: "text" },
  "list.level": { type: "text" },
  "list.lists": { type: "set" },
};

function badgeFor(cfg, useItem, reg) {
  if (useItem) return game.i18n.localize("PF1SUM.Sheet.ItemBadge");
  if (cfg.mode === "list") return reg?.families.get(cfg.list.family)?.label ?? "";
  if (cfg.mode !== "fixed") return "";
  const entries = cfg.fixed.entries;
  if (entries.length === 1) return entries[0].actor.name || "";
  return entries.length || "";
}

function context(cfg, { isAction, useItem }, reg) {
  const families = Object.fromEntries([...reg.families.values()].map((f) => [f.id, f.label ?? f.id]));
  const familyLists = cfg.list.family
    ? listsFor(reg, cfg.list.family).map((l) => ({ id: l.id, label: l.label ?? l.id }))
    : [];
  return {
    m: M,
    isAction,
    useItem,
    cfg,
    isFixed: cfg.mode === "fixed",
    isList: cfg.mode === "list",
    families,
    familyLists,
    multi: cfg.fixed.entries.length > 1,
    modes: MODES,
    picks: PICKS,
    dispositions: DISPOSITIONS,
    ownerships: OWNERSHIP_MODES,
    combats: COMBAT_MODES,
    units: DURATION_UNITS,
    entries: cfg.fixed.entries.map((e, index) => {
      const doc = e.actor.uuid ? fromUuidSync(e.actor.uuid) : null;
      return {
        index,
        name: e.actor.name,
        uuid: e.actor.uuid,
        img: doc?.img ?? FALLBACK_IMG,
        missing: !!e.actor.uuid && !doc,
        quantity: e.quantity,
      };
    }),
    items: cfg.items.map((r, index) => ({
      index,
      name: r.name,
      uuid: r.uuid ?? null,
      img: r.uuid ? fromUuidSync(r.uuid)?.img ?? null : null,
    })),
    extra: cfg.data.extra.map((r, index) => ({ index, name: r.name ?? "", value: r.value ?? "" })),
  };
}

/**
 * Wire one rendered section. `doc` is what the config is saved on, the item or the action, and
 * `base` the config's path in it. `rerender` draws this section again from the saved config.
 */
function activate({ section, doc, base, cfg, rollData, rerender }) {
  const save = (path, value) => doc.update({ [`${base}.${path}`]: value }, { render: false });

  bindFields(section, {
    doc,
    base,
    values: foundry.utils.flattenObject(cfg),
    fields: {
      ...FIELDS,
      mode: { type: "text", onChange: rerender },
      // A new family's lists differ, so the narrowing resets.
      "list.family": { type: "text", onChange: async () => (await save("list.lists", []), rerender()) },
    },
  });

  // Row inputs: rewrite the whole array.
  for (const input of section.querySelectorAll("[data-array]")) {
    input.addEventListener("change", async (event) => {
      event.stopPropagation();
      const path = input.dataset.array;
      const index = Number(input.closest("[data-index]")?.dataset.index);
      const rows = foundry.utils.deepClone(foundry.utils.getProperty(cfg, path) ?? []);
      if (!rows[index]) return;
      foundry.utils.setProperty(rows[index], input.dataset.key, input.value.trim());
      if (input.dataset.key === "actor.name") rows[index].actor.uuid = null;
      foundry.utils.setProperty(cfg, path, rows);
      await save(path, rows);
    });
  }

  for (const input of section.querySelectorAll("input[data-formula]")) {
    attachFormulaPreview(input, rollData);
  }

  const edit = async (path, fn) => {
    const rows = foundry.utils.deepClone(foundry.utils.getProperty(cfg, path) ?? []);
    fn(rows);
    await save(path, rows);
    rerender();
  };
  const indexOf = (el) => Number(el.closest("[data-index]")?.dataset.index);

  const actions = {
    "add-entry": () => edit("fixed.entries", (rows) => rows.push(newEntry())),
    "remove-entry": (el) => edit("fixed.entries", (rows) => rows.splice(indexOf(el), 1)),
    "clear-actor": (el) =>
      edit("fixed.entries", (rows) => {
        const row = rows[indexOf(el)];
        if (row) row.actor.uuid = null;
      }),
    "add-item": () => edit("items", (rows) => rows.push({ name: "", uuid: null })),
    "remove-item": (el) => edit("items", (rows) => rows.splice(indexOf(el), 1)),
    "add-extra": () => edit("data.extra", (rows) => rows.push({ name: "", value: "" })),
    "remove-extra": (el) => edit("data.extra", (rows) => rows.splice(indexOf(el), 1)),
  };

  for (const el of section.querySelectorAll("[data-pfsum-action]")) {
    el.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      actions[el.dataset.pfsumAction]?.(el);
    });
  }

  for (const el of section.querySelectorAll("[data-pfsum-open]")) {
    el.addEventListener("click", async (event) => {
      event.preventDefault();
      (await fromUuid(el.dataset.pfsumOpen))?.sheet?.render(true);
    });
  }

  // Drops: an Actor onto a row fills it, onto the list adds one; an Item onto the item list.
  for (const zone of section.querySelectorAll("[data-pfsum-drop]")) {
    zone.addEventListener("dragover", (event) => event.preventDefault());
    zone.addEventListener("drop", async (event) => {
      const kind = zone.dataset.pfsumDrop;
      const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
      const wantActor = kind === "entry" || kind === "entries";
      if (data?.type !== (wantActor ? "Actor" : "Item")) return;
      event.preventDefault();
      event.stopPropagation();

      const doc = await fromUuid(data.uuid);
      if (!doc) return;
      const ref = { name: doc.name, uuid: doc.uuid };

      if (kind === "entry") {
        const index = Number(zone.dataset.index);
        await edit("fixed.entries", (rows) => {
          if (rows[index]) rows[index].actor = ref;
        });
      } else if (kind === "entries") {
        await edit("fixed.entries", (rows) => rows.push(newEntry(ref)));
      } else {
        await edit("items", (rows) => rows.push(ref));
      }
    });
  }
}

async function render(cfg, flags, reg) {
  const html = await foundry.applications.handlebars.renderTemplate(`${TEMPLATES}/summon-section.hbs`, context(cfg, flags, reg));
  const holder = document.createElement("div");
  holder.innerHTML = html;
  return holder.firstElementChild;
}

/* -------------------------------------------- */
/*  Item sheet: Advanced tab                    */
/* -------------------------------------------- */

const itemOf = (app) => app.document ?? app.item;

/** The item's config and the list registry, read once per render and reused by `activate`. */
const itemRenders = new WeakMap();

/** @type {{refresh: (app) => Promise<void>}|null} */
let itemSection = null;

const ITEM_SECTION = {
  id: `${MODULE_ID}.summon`,
  host: "item",
  part: "advanced",
  // Anything that can have actions.
  when: (app) => itemOf(app)?.system?.actions !== undefined,
  render: async (app) => {
    const cfg = readItemConfig(itemOf(app));
    const reg = await registry();
    const section = await render(cfg, { isAction: false, useItem: false }, reg);
    itemRenders.set(section, { cfg, reg });
    return section;
  },
  activate: (app, section, { editable }) => {
    const item = itemOf(app);
    const { cfg, reg } = itemRenders.get(section);
    if (editable) {
      const rerender = () => itemSection.refresh(app);
      activate({ section, doc: item, base: itemBase(), cfg, rollData: item.getRollData(), rerender });
    }
    makeCollapsible(app, section, {
      key: "summon",
      marker: M,
      configured: !!cfg.mode,
      badge: badgeFor(cfg, false, reg),
      niche: true,
    });
  },
};

/* -------------------------------------------- */
/*  Action sheet: Misc tab                      */
/* -------------------------------------------- */

const actionRenders = new WeakMap();

/** @type {{refresh: (app) => Promise<void>}|null} */
let actionSection = null;

const ACTION_SECTION = {
  id: `${MODULE_ID}.summon-action`,
  host: "action",
  part: "misc",
  when: (app) => !!app.action?.id && !!app.item,
  render: async (app) => {
    const override = readActionOverride(app.action);
    const useItem = !override;
    const cfg = override ?? normalize({});
    const reg = await registry();
    const section = await render(cfg, { isAction: true, useItem }, reg);
    actionRenders.set(section, { cfg, reg, useItem });
    return section;
  },
  activate: (app, section, { editable }) => {
    const { item, action } = app;
    const { cfg, reg, useItem } = actionRenders.get(section);
    const rerender = () => actionSection.refresh(app);

    if (editable) {
      section.querySelector("[data-pfsum-use-item]")?.addEventListener("change", async (event) => {
        // Its own config starts as a copy of the item's.
        const value = event.currentTarget.checked ? _del : readItemConfig(item);
        await action.update({ [actionBase()]: value }, { render: false });
        rerender();
      });
      if (!useItem) activate({ section, doc: action, base: actionBase(), cfg, rollData: action.getRollData(), rerender });
    }

    makeCollapsible(app, section, {
      key: "summon",
      marker: M,
      configured: !useItem && !!cfg.mode,
      badge: badgeFor(cfg, useItem, reg),
      niche: true,
      // Following the item's summon still summons.
      inUse: useItem ? !!readItemConfig(item).mode : !!cfg.mode,
    });
  },
};

/** Called at init. */
export function registerSheetHooks() {
  itemSection = registerSheetSection(ITEM_SECTION);
  actionSection = registerSheetSection(ACTION_SECTION);
}
