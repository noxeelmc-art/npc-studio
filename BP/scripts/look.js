/**
 * NPC Studio V4 — look.js : the Java editor's Modifiers, on one NPC property (npcstudio:look).
 *   Hidden parts (all six = invisible body, gear stays), Glowing + glow colour, Hit Overlay strength,
 *   mob texture variant. tools/make_rig.py writes the render controller side.
 *
 * npcstudio:look bits
 *   0-5    hidden: head, body, right arm, left arm, right leg, left leg
 *   7      glowing (the outline drawn in the glow colour)
 *   8-11   glow colour, stored as 15 - colour so a new NPC glows white
 *   12-15  mob variant
 *   18-19  opacity (0 solid, 1 = 75 %, 2 = 50 %, 3 = 25 %)
 *   16-17  hurt flash strength
 *   6      saddle (horse, camel)          20-22  horse armor (0 none, then HORSE_ARMOR)
 * Copyright (c) 2026 NoxeelMC.
 */
import { refreshOutline } from "./selection.js";

export const PARTS = [
  { key: "head", label: "Head" },
  { key: "body", label: "Body" },
  { key: "right_arm", label: "Right Arm" },
  { key: "left_arm", label: "Left Arm" },
  { key: "right_leg", label: "Right Leg" },
  { key: "left_leg", label: "Left Leg" }
];
const ALL_PARTS = 63;
// Minecraft's 16 text colours, in § code order (Java's glow uses the team colour)
export const GLOW_COLORS = [
  ["Black", "§0"], ["Dark Blue", "§1"], ["Dark Green", "§2"], ["Dark Aqua", "§3"], ["Dark Red", "§4"], ["Dark Purple", "§5"],
  ["Gold", "§6"], ["Gray", "§7"], ["Dark Gray", "§8"], ["Blue", "§9"], ["Green", "§a"], ["Aqua", "§b"], ["Red", "§c"],
  ["Light Purple", "§d"], ["Yellow", "§e"], ["White", "§f"]
];
export const HURT_LEVELS = ["Vanilla", "Soft", "Strong", "Full"];

export function getLook(npc) {
  try {
    return Number(npc.getProperty("npcstudio:look") ?? 0);
  } catch {
    return 0;
  }
}
function setLook(npc, v) {
  try {
    if (getLook(npc) !== v) npc.setProperty("npcstudio:look", v);
  } catch {
    /* NPC from an older version that hasn't reloaded yet */
  }
}
/** Write `value` into the bits `mask << shift`. */
function setBits(npc, shift, mask, value) {
  const v = getLook(npc);
  setLook(npc, (v & ~(mask << shift)) | ((value & mask) << shift));
}
const bits = (npc, shift, mask) => (getLook(npc) >> shift) & mask;

// ---------- hidden parts ----------
export const isPartHidden = (npc, i) => bits(npc, i, 1) === 1;
export function setPartHidden(npc, i, on) {
  setBits(npc, i, 1, on ? 1 : 0);
}
export const hiddenCount = (npc) => PARTS.filter((_, i) => isPartHidden(npc, i)).length;
/** Java's "invisible, keep gear": every body part hidden, armor and held items still show. */
export const isBodyInvisible = (npc) => bits(npc, 0, ALL_PARTS) === ALL_PARTS;
export function setBodyInvisible(npc, on) {
  setBits(npc, 0, ALL_PARTS, on ? ALL_PARTS : 0);
}

// ---------- glowing ----------
export const isGlowing = (npc) => bits(npc, 7, 1) === 1;
export function setGlowing(npc, on) {
  setBits(npc, 7, 1, on ? 1 : 0);
  refreshOutline(npc); // the silhouette fits the armor / skin layers while glowing too
}
export const getGlowColor = (npc) => 15 - bits(npc, 8, 15);
export function setGlowColor(npc, c) {
  setBits(npc, 8, 15, 15 - (((c % 16) + 16) % 16));
}
export const glowLabel = (c) => `${GLOW_COLORS[c][1]}${GLOW_COLORS[c][0]}`;

// ---------- opacity (Java's Opacity slider): Minecraft's see-through material ----------
export const OPACITY = [100, 75, 50, 25];
export const getOpacity = (npc) => bits(npc, 18, 3);
export function setOpacity(npc, n) {
  setBits(npc, 18, 3, Math.max(0, Math.min(3, n | 0)));
}

// ---------- mob gear (V4.37): saddle and horse armor ----------
export const HORSE_ARMOR = ["None", "Leather", "Iron", "Gold", "Diamond", "Copper", "Netherite"];
export const HORSE_ARMOR_ITEMS = [undefined, "leather_horse_armor", "iron_horse_armor", "golden_horse_armor", "diamond_horse_armor", "copper_horse_armor", "netherite_horse_armor"];
export const hasSaddle = (npc) => bits(npc, 6, 1) === 1;
export function setSaddle(npc, on) {
  setBits(npc, 6, 1, on ? 1 : 0);
}
export const getHorseArmor = (npc) => Math.min(bits(npc, 20, 7), HORSE_ARMOR.length - 1);
export function setHorseArmor(npc, n) {
  setBits(npc, 20, 7, Math.max(0, Math.min(HORSE_ARMOR.length - 1, n | 0)));
}

// ---------- hurt flash strength / mob variant ----------
export const getHurtLevel = (npc) => bits(npc, 16, 3);
export function setHurtLevel(npc, n) {
  setBits(npc, 16, 3, Math.max(0, Math.min(3, n | 0)));
}
export const getVariant = (npc) => bits(npc, 12, 15);
export function setVariant(npc, n) {
  setBits(npc, 12, 15, Math.max(0, Math.min(15, n | 0)));
}

/** Everything above, for presets and share codes. */
export function readLook(npc) {
  return getLook(npc);
}
export function applyLook(npc, v) {
  setLook(npc, Math.max(0, Math.min(16777215, Number(v) | 0)));
  refreshOutline(npc);
}
