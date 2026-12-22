/**
 * Placing one summon. DESIGN.md §7.3–7.5.
 *
 * Core's own token placement (`canvas.tokens.placeTokens`) shows the creature's token at the cursor,
 * snaps it by its own size and shape, and turns it with the mouse wheel. This file adds the range
 * ring, the label, the green or red footprint, and refuses a click out of range or out of sight.
 * Nothing is created here: the token is built by `spawn.mjs` and created through the GM relay.
 */

import { MODULE_ID } from "./const.mjs";

const HIGHLIGHT = `${MODULE_ID}-placement`;
const VALID = 0x33cc66;
const INVALID = 0xcc3333;

/** Range measured to the footprint's center gets half the footprint as slack. */
function rangeLimit(range, document) {
  if (!Number.isFinite(range) || range <= 0) return null;
  return range + (Math.min(document.width, document.height) * canvas.grid.distance) / 2;
}

/** pf1-cover-and-sight's answer for a spot, `{ elevation, clear }`, or null when it has none. §7.3 */
function landingAt(token, point, actor) {
  const mod = game.modules.get("pf1-cover-and-sight");
  if (!mod?.active) return null;
  return mod.api?.sightOverWalls?.landing?.(token, point, { actor }) ?? null;
}

/** The placement label, with the height the summon would land at once there is one. §7.3 */
function labelAt(label, landing) {
  if (!landing) return label;
  return game.i18n.format("PF1SUM.Place.LabelElevation", { label, elevation: landing.elevation, units: canvas.grid.units });
}

/**
 * The height a summon stands at on the viewed Level: where pf1-cover-and-sight lands it, else the
 * summoner's own height when the summoner is on this Level, else the Level's floor.
 */
function elevationAt(landing, summonerToken, level) {
  if (landing) return landing.elevation;
  if (summonerToken && summonerToken.level === level.id) return summonerToken.elevation;
  return level.elevation.base;
}

/**
 * Range and line-of-sight test for a preview token where it stands now, with the landing found
 * there and the height it would stand at. Always valid when the summoner isn't on the scene (§7.3).
 */
function makeValidator(actor, summonerToken, range, level) {
  const token = summonerToken?.object ?? null;
  const origin = token?.center ?? null;

  return (document) => {
    const center = document.getCenterPoint();
    const landing = origin ? landingAt(token, center, actor) : null;
    const elevation = elevationAt(landing, summonerToken, level);
    if (!origin) return { valid: true, landing, elevation };

    // Feet to feet, so a summon on another floor counts the climb.
    const limit = rangeLimit(range, document);
    const path = [
      { x: origin.x, y: origin.y, elevation: summonerToken.elevation },
      { x: center.x, y: center.y, elevation },
    ];
    let valid = limit === null || canvas.grid.measurePath(path).distance <= limit;
    if (valid && landing) valid = landing.clear;
    else if (valid) {
      valid = !CONFIG.Canvas.polygonBackends.sight.testCollision(origin, center, {
        type: "sight",
        mode: "any",
        source: { object: token, elevation: summonerToken.elevation },
      });
    }
    return { valid, landing, elevation };
  };
}

/** Range ring, footprint highlight and label, drawn over the canvas while one summon is placed. */
function createOverlay(summonerToken, range, label) {
  const container = new PIXI.Container();
  container.eventMode = "none";

  const origin = summonerToken?.object?.center;
  if (origin && Number.isFinite(range) && range > 0) {
    const ring = new PIXI.Graphics();
    ring.lineStyle(3, 0x33bbff, 0.8).drawCircle(origin.x, origin.y, (range * canvas.grid.size) / canvas.grid.distance);
    container.addChild(ring);
  }

  const text = new foundry.canvas.containers.PreciseText(label, CONFIG.canvasTextStyle.clone());
  text.anchor.set(0.5, 0);
  text.visible = false;
  container.addChild(text);
  canvas.interface.addChild(container);

  const grid = canvas.interface.grid;
  grid.addHighlightLayer(HIGHLIGHT);

  return {
    /** Move the label and recolor the footprint for the preview's current spot. */
    update(document, spot) {
      const { width, height } = document.getSize();
      text.text = labelAt(label, spot.landing);
      text.position.set(document.x + width / 2, document.y + height + 4);
      text.visible = true;

      grid.clearHighlightLayer(HIGHLIGHT);
      const color = spot.valid ? VALID : INVALID;
      if (canvas.grid.isGridless) {
        const shape = new PIXI.Rectangle(document.x, document.y, width, height);
        grid.highlightPosition(HIGHLIGHT, { shape, color, alpha: 0.35 });
        return;
      }
      for (const offset of document.getOccupiedGridSpaceOffsets()) {
        const { x, y } = canvas.grid.getTopLeftPoint(offset);
        grid.highlightPosition(HIGHLIGHT, { x, y, color, alpha: 0.35 });
      }
    },
    // A floor switch or scene change ends the placement and may already have torn these down.
    destroy() {
      if (!grid.destroyed) grid.destroyHighlightLayer(HIGHLIGHT);
      if (!container.destroyed) container.destroy({ children: true });
    },
  };
}

/**
 * Preview data for core's placement tool, which refuses tokens the user does not own. The copy is
 * unlinked and owned by this user; it is never saved.
 */
async function previewData(actor, level) {
  const doc = await actor.getTokenDocument({ level: level.id }, { parent: canvas.scene });
  const data = doc.toObject();
  if (game.user.isGM) return data;
  const OWNER = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
  data.actorLink = false;
  data.delta = { ...(data.delta ?? {}), ownership: { ...(data.delta?.ownership ?? {}), [game.user.id]: OWNER } };
  return data;
}

/**
 * Place one summon on the viewed Level.
 * @param {object} args
 * @param {Actor} args.actor
 * @param {TokenDocument|null} args.summonerToken  On this scene, or null.
 * @param {number|null} args.range                 In scene units.
 * @param {string} args.label
 * @returns {Promise<{x: number, y: number, rotation: number, level: string, elevation: number}|null>}
 *   The token's top-left, turn, Level and height; null when the user finishes early (right-click,
 *   or the dismiss key).
 */
export async function placeOne({ actor, summonerToken, range, label }) {
  const level = canvas.level;
  const data = await previewData(actor, level);
  const check = makeValidator(actor, summonerToken, range, level);
  const overlay = createOverlay(summonerToken, range, label);
  let spot = null;

  try {
    const [placed] = await canvas.tokens.placeTokens([data], {
      create: false,
      onChange: ({ document }) => {
        spot = check(document);
        overlay.update(document, spot);
      },
      preConfirm: ({ document }) => {
        spot = check(document);
        if (spot.valid) return true;
        ui.notifications.warn("PF1SUM.Place.Invalid", { localize: true });
        return false;
      },
    });
    if (!placed) return null;
    const { x, y, rotation } = placed._source;
    return { x, y, rotation, level: level.id, elevation: spot?.elevation ?? elevationAt(null, summonerToken, level) };
  } finally {
    overlay.destroy();
  }
}
