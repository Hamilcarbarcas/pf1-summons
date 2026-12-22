# Changelog

All notable changes to this module are documented here. Release notes are taken from the section
matching each release tag.

## [Unreleased]

**Needs Foundry v14 and PF1 v12.1.** An action's own summon settings now belong to the action, so
duplicating it copies them. Ones made on v13 move by themselves at the first GM load; for
compendiums, a GM runs the update call in the README.

### Added
- **Compendium Sources** settings menu: pick and order the Actor compendiums summoned creatures
  come from and the Item compendiums templates and summon items come from. The first compendium
  holding a name wins.
- Summon cache: compendium actors are imported into a world folder on first use. The folder name is
  configurable, and a **Clear cache** button removes cached actors that no token is using.
- Settings for the summon and dismiss animations, dismissing summons at 0 HP, and adding summons
  to combat.
- **Summoning** section on an item's Advanced tab and an action's Misc tab: summon specific
  creatures (dropped actors or names), with quantity formulas, duration, range, disposition,
  ownership, combat, items added to each summon, data passed to summons, and animations. Actions
  can use the item's settings or their own.
- Using a configured item rolls the quantity (animated with Dice So Nice), adds a **Summons** section
  with the roll to the item's chat card, then places each creature on the map within range, on
  the Level being viewed, with Foundry's own token placement: the creature's token follows the
  cursor and snaps to the grid. **Place remaining** on the chat card resumes an interrupted placement.
- Summons read casting values as `@summonInfo.cl`, `.sl`, `.saveDC` and any named values configured.
- Summons carry a **Summoned** buff with the duration, and leave when it ends or is removed, at 0 hit
  points, or from the token HUD's **Dismiss** button or the chat card's **Dismiss all**.
- Summons join the active combat right after their summoner.
- Linked creatures (a bonded mount) are placed as themselves, or moved if already on the scene.
- API at `game.pf1Summons` and hooks for other modules.
- **Summoning from lists**: pick a summon type (Summon Monster, Summon Nature's Ally), and when used
  choose a level, which sets the quantity (1, 1d3 or 1d4+1), and a creature. Celestial or fiendish
  templates follow the caster's alignment, and neutral casters choose.
- Summon Monster and Summon Nature's Ally lists for levels 1–9.
- **Summon Lists** settings menu: edit lists, summon types and templates as JSON on top of the
  shipped ones, with import and export.
- With Astora's grouped initiative, summons join their summoner's group and act on its turn. A
  summon's **Combat** choice can add them after the summoner or grouped with them.
- **Summon Augment** section on feats, class features and buffs: add items to summons, add
  creatures, or lengthen the duration, for any summon or chosen ones, always or as a checkbox when
  summoning.
- Augment Summoning, Superior Summoning and Extend Spell work without setup.
- Duration multipliers from several sources combine like critical multipliers.
- `game.pf1Summons.setInfo(shared, name, value)` sets `@summonInfo` values from a script call, and
  `getInfo(shared)` reads them back.
- Summon Augments can add extra summon lists (for feats like Summon Good Monster). Their creatures
  are marked `*`, `**`… in the summon menu with a key at the bottom, and the feat's items can be
  limited to them.
- The summon menu has a **Quantity** box, filled in from the chosen level and open to your own formula.
- With Item Hints, items that summon or carry a Summon Augment show an icon on the character sheet.

---

Earlier releases: see [GitHub Releases](https://github.com/Hamilcarbarcas/pf1-summons/releases).

### Fixed
- **Summons lasting days stay for their whole duration.** PF1 buffs count no days, so a summon
  lasting 1 day left as soon as it arrived. Its Summoned buff now counts the time in hours; the
  chat card still says days.
- **Adding or changing an entry in a sheet section no longer jumps the sheet back to the top of
  the tab.** Sections from the shared sheet kit now restore the scroll position once they have
  drawn.
- **Summons land on the surface you point at.** With PF1 Cover and Sight's sight over walls (formerly Astora's), a summon placed
  from a roof down to the street lands in the street instead of hanging at roof height, and a spot
  is refused only if the summoner can't see the ground there or the top of the creature. Linked
  summons follow the same rule. Range counts the drop as well, so spots near the edge of the range
  ring can be out of range from high up. The placement label shows the elevation you're targeting.

### Changed
- **Summoning** and **Summon Augment** are hidden on items that don't use them. Tick them under **Optional Sections** on the same tab to show them (shared sheet kit 1.8.0).
