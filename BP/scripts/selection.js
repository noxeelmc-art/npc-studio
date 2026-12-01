/**
 * NPC Studio V3 — selection.js : selected NPCs + the cyan outline everyone sees.
 * Copyright (c) 2026 NoxeelMC.
 *
 * The outline, "NPC Bright" and the cape share one entity property (npcstudio:flags):
 *   bit 0 (1)        outline visible
 *   bit 1 (2)        NPC Bright (ignores world lighting)
 *   bits 2-5 (4..60) cape number (0 = none, 1-8)
 *   bit 6 (64)       prop mode: body hidden, only the held block/item shows
 *   bits 7-8         outline thickness (0 thin, 1 medium, 2 thick)
 *   bit 9 (512)      outline style: 0 silhouette (custom material), 1 wireframe boxes
 *   bit 10 (1024)    wears armor (silhouette sits outside the armor)
 *   bit 14 (16384)   outline hugs the head (the skin has no hat layer)
 *   bit 15 (32768)   outline hugs body and limbs (the skin has no jacket / sleeve layer)
 *   bits 11-13       Item State picture (bow pulling 0-3, crossbow 0-5), read by RP/attachables
 *   bits 16-17       cloak number high bits
 *   bit 18           FX Lab hurt flash (the vanilla red, held still), bit 19 FX Lab frozen (ice tint)
 *   bit 20           slim (Alex) arms
 * The glow outline (look.js) reuses the silhouette: a glowing NPC keeps its armor / layer bits.
 * Outlines are hidden for everyone while anybody is filming (camera view, peek, Photo Mode),
 * so a selection never ends up in a shot.
 */
import { world, system, NPC_FAMILY } from "./core.js";
import { SKIN_LAYERS } from "./skinmeta.js";
import { CAPE_COUNT, CAPE_LIST } from "./capes.js";
import { setUndoWatchSource } from "./rig.js";

const selections = new Map(); // player.id -> Map(npc.id -> npc)
const filming = new Set(); // player ids currently looking through a camera / taking a photo
let outlinesHidden = false; // Layers tab: "Outline" switch

// ---------- flags ----------
export function getFlags(npc) {
  try {
    return Number(npc.getProperty("npcstudio:flags") ?? 0);
  } catch {
    return 0;
  }
}
function setFlags(npc, v) {
  try {
    if (getFlags(npc) !== v) npc.setProperty("npcstudio:flags", v);
  } catch {
    /* NPC from an older version that hasn't reloaded yet */
  }
}
export function isBright(npc) {
  return (getFlags(npc) & 2) !== 0;
}
export function setBright(npc, on) {
  const f = getFlags(npc);
  setFlags(npc, on ? f | 2 : f & ~2);
}
// cloak value 0-63: low 4 bits in flags bits 2-5, high 2 bits in bits 16-17 (Java capes are 16+)
export function getCape(npc) {
  const f = getFlags(npc);
  return ((f >> 2) & 15) | (((f >> 16) & 3) << 4);
}
export function setCape(npc, n) {
  const c = Math.max(0, Math.min(CAPE_COUNT - 1, n | 0));
  setFlags(npc, (getFlags(npc) & ~(60 | (3 << 16))) | ((c & 15) << 2) | ((c >> 4) << 16));
}
// ---------- outline look (shared by everyone, stored per NPC; set from the editor) ----------
export const THICKNESS = ["Thin", "Medium", "Thick"];
export const OUTLINE_STYLES = ["Silhouette", "Wireframe"];
const outlineLook = { thick: 0, style: 0 }; // world default (thin silhouette), changed in the editor
export function getOutlineLook() {
  return { ...outlineLook };
}
export function setOutlineLook(look) {
  Object.assign(outlineLook, look);
  try {
    world.setDynamicProperty("npcstudio:outline_look", JSON.stringify(outlineLook));
  } catch {
    /* ignore */
  }
  refreshAll();
}
function lookBits(npc) {
  // the wardrobe remembers what each NPC wears (equipment can't be read from non-player entities)
  const armored = ["head", "chest", "legs", "feet"].some((k) => npc.getDynamicProperty(`npcstudio:equip_${k}`) !== undefined);
  // premade skins without an outer layer get a tight outline; custom slots are unknown, so theirs
  // stays outside where a layer could be
  const layers = SKIN_LAYERS[Number(npc.getProperty("npcstudio:skin_index") ?? 0)] ?? [true, true];
  return (outlineLook.thick << 7) | (outlineLook.style << 9) | (armored ? 1024 : 0) | (layers[0] ? 0 : 16384) | (layers[1] ? 0 : 32768);
}
system.runTimeout(() => {
  try {
    Object.assign(outlineLook, JSON.parse(String(world.getDynamicProperty("npcstudio:outline_look") ?? "{}")));
  } catch {
    /* ignore */
  }
}, 5);

/** Prop mode (bit 6): body hidden, only the held item shows (block / item props). */
export function isProp(npc) {
  return (getFlags(npc) & 64) !== 0;
}
export function setProp(npc, on) {
  const f = getFlags(npc);
  setFlags(npc, on ? f | 64 : f & ~64);
}
/** FX Lab: the vanilla red hurt flash held still (bit 18), and a frozen ice tint (bit 19). */
const HURT_BIT = 1 << 18;
const FROST_BIT = 1 << 19;
export const isHurt = (npc) => (getFlags(npc) & HURT_BIT) !== 0;
export const isFrozen = (npc) => (getFlags(npc) & FROST_BIT) !== 0;
export function setHurt(npc, on) {
  const f = getFlags(npc);
  setFlags(npc, on ? f | HURT_BIT : f & ~HURT_BIT);
}
export function setFrozen(npc, on) {
  const f = getFlags(npc);
  setFlags(npc, on ? f | FROST_BIT : f & ~FROST_BIT);
}
/** Slim (Alex) arms (bit 20). */
const SLIM_BIT = 1 << 20;
export const isSlim = (npc) => (getFlags(npc) & SLIM_BIT) !== 0;
export function setSlim(npc, on) {
  const f = getFlags(npc);
  setFlags(npc, on ? f | SLIM_BIT : f & ~SLIM_BIT);
}
/** Item State picture for bows / crossbows held by this NPC (RP/attachables read it). */
export function getItemFrame(npc) {
  return (getFlags(npc) >> 11) & 7;
}
export function setItemFrame(npc, n) {
  setFlags(npc, (getFlags(npc) & ~(7 << 11)) | ((n & 7) << 11));
}
export { CAPE_COUNT };
export const capeIcon = (c) => `textures/ui/npcstudio/capes/cape${c}`;
// capes 9-15 are custom slots a player's pack fills (tools/make_custom.py); their names come from the pack
export function capeLabel(c) {
  return CAPE_LIST[c] ?? { rawtext: [{ translate: `npcstudio.cape.${c}` }] };
}

// ---------- selection ----------
function mapOf(player) {
  let m = selections.get(player.id);
  if (!m) selections.set(player.id, (m = new Map()));
  return m;
}
// the undo watcher follows every selected NPC
setUndoWatchSource(() => {
  const all = new Map();
  for (const m of selections.values()) for (const [id, n] of m) all.set(id, n);
  return [...all.values()];
});
export function getSelection(player) {
  const m = mapOf(player);
  for (const [id, npc] of m) if (!npc.isValid) m.delete(id);
  return [...m.values()];
}
export function isSelected(player, npc) {
  return mapOf(player).has(npc.id);
}
/** Select one NPC (replacing the selection) or add it (additive). */
export function select(player, npc, additive = false) {
  const m = mapOf(player);
  const before = [...m.values()];
  if (!additive) m.clear();
  m.set(npc.id, npc);
  refresh([...before, npc]);
}
export function toggleSelect(player, npc) {
  const m = mapOf(player);
  if (m.has(npc.id)) m.delete(npc.id);
  else m.set(npc.id, npc);
  refresh([npc]);
}
export function selectMany(player, npcs) {
  const m = mapOf(player);
  const before = [...m.values()];
  m.clear();
  npcs.forEach((n) => m.set(n.id, n));
  refresh([...before, ...npcs]);
}
export function clearSelection(player) {
  const m = mapOf(player);
  const before = [...m.values()];
  m.clear();
  refresh(before);
}
export function dropPlayer(player) {
  clearSelection(player);
  selections.delete(player.id);
  setFilming(player, false);
}

function selectedByAnyone(npc) {
  for (const m of selections.values()) if (m.has(npc.id)) return true;
  return false;
}
function glowing(npc) {
  try {
    return ((Number(npc.getProperty("npcstudio:look") ?? 0) >> 7) & 1) === 1;
  } catch {
    return false;
  }
}
function refresh(npcs) {
  const show = !outlinesHidden && filming.size === 0;
  for (const npc of npcs) {
    if (!npc?.isValid) continue;
    const f = getFlags(npc) & ~(1 | (3 << 7) | 512 | 1024 | 16384 | 32768);
    // a glowing NPC that isn't selected: the silhouette in its glow colour, still fitted to its armor
    setFlags(npc, show && selectedByAnyone(npc) ? f | 1 | lookBits(npc) : glowing(npc) ? f | (lookBits(npc) & ~512) : f);
  }
}
function refreshAll() {
  const all = new Map();
  for (const m of selections.values()) for (const [id, n] of m) all.set(id, n);
  refresh([...all.values()]);
}

// ---------- filming / layers ----------
export function setFilming(player, on) {
  const had = filming.has(player.id);
  if (on) filming.add(player.id);
  else filming.delete(player.id);
  if (had !== on) refreshAll();
}
export function areOutlinesHidden() {
  return outlinesHidden;
}
export function setOutlinesHidden(on) {
  outlinesHidden = on;
  refreshAll();
}

// After a /reload nobody has a selection any more: clear leftover outline bits.
system.runTimeout(() => {
  for (const d of ["overworld", "nether", "the_end"]) {
    try {
      for (const n of world.getDimension(d).getEntities({ families: [NPC_FAMILY] })) {
        const f = getFlags(n);
        if (f & 1) setFlags(n, f & ~1);
      }
    } catch {
      /* ignore */
    }
  }
}, 30);

/** Re-apply the outline look (e.g. after the NPC put armor on). */
export function refreshOutline(npc) {
  refresh([npc]);
}
