/**
 * NPC Studio — skins.js : skin slots, custom slot names, classic/slim arms.
 *
 * Bedrock can only load textures from resource packs, so a script can never import a PNG at
 * runtime. What we CAN do: 20 custom slots whose names come from a language key, so a small
 * "skin pack" (made with tools/skin-pack-builder.html, right on your phone) can replace the
 * pictures AND the names without touching NPC Studio's files. Names can also be set in-game.
 * Copyright (c) 2026 NoxeelMC.
 */
import { world, menu, modal, msg, ICON } from "./core.js";
import { MOB_FIRST, MOBS, MOB_ANIM_FIRST } from "./mobdata.js";
import { LOOP_ANIMS } from "./poses.js";
import { setSlim } from "./selection.js";
import { setVariant } from "./look.js";
import { fixOldBends } from "./rig.js";

export const PREMADE = ["Steve", "Alex", "Dream", "Technoblade", "Warden", "Soldier", "Knight", "Mage", "Assassin", "NoxeelMC", "Mercenary", "Scientist"];
export const CUSTOM_COUNT = 20;
/** Head icon made from the skin itself (tools/make_icons.py; skin packs can override it). */
// mobs use the game's own spawn egg picture (crisp, everyone knows it); players / models their face
export const headIcon = (i) =>
  i >= MOB_FIRST && i < MOB_FIRST + MOBS.length ? `textures/items/spawn_eggs/spawn_egg_${MOBS[i - MOB_FIRST].key}` : `textures/ui/npcstudio/heads/skin${i}`;
export const npcHead = (npc) => headIcon(npc.getProperty("npcstudio:skin_index") ?? 0);
export const SKIN_COUNT = PREMADE.length + CUSTOM_COUNT; // must match RP texture count (32)
// skin_index 32-41 = custom 3D models (tools/make_custom.py); a player's pack replaces model + texture
export const MODEL_FIRST = 32, MODEL_COUNT = 10;
export const isModelIndex = (i) => i >= MODEL_FIRST && i < MODEL_FIRST + MODEL_COUNT;
export const isCustomModel = (npc) => isModelIndex(Number(npc.getProperty("npcstudio:skin_index") ?? 0));
// skin_index 42+ = posable mobs (tools/make_mobs.py): Minecraft's own mob models and textures
export { MOB_FIRST, MOBS };
export const isMobIndex = (i) => i >= MOB_FIRST && i < MOB_FIRST + MOBS.length;
const skinOf = (npc) => Number(npc.getProperty("npcstudio:skin_index") ?? 0);
/** The mob this NPC is ({ key, name, parts }), or undefined for a player-shaped NPC. */
export const mobOf = (npc) => (isMobIndex(skinOf(npc)) ? MOBS[skinOf(npc) - MOB_FIRST] : undefined);
/** True for skins (player model with cape / slim arms / outline); false for 3D models and mobs. */
export const isPlayerShaped = (npc) => skinOf(npc) < MODEL_FIRST;
/** Every animation this NPC can play: [{ value, name, len? }] (the mob's own ones too). */
export function animList(npc) {
  const out = [{ value: 0, name: "None (hold pose)" }, ...LOOP_ANIMS.map((name, i) => ({ value: i + 1, name }))];
  const mob = npc?.isValid ? mobOf(npc) : undefined;
  (mob?.anims ?? []).forEach((a, n) => out.push({ value: MOB_ANIM_FIRST + n, name: `${mob.name}: ${a.name}`, len: a.len, own: true }));
  return out;
}
export function animLabel(npc, a) {
  return animList(npc).find((x) => x.value === a)?.name.replace("None (hold pose)", "Idle") ?? "Idle";
}
/** Name of a pose part on this NPC: "Front right leg" on a cow, "Right Arm" on a player. */
export function partLabel(npc, key, fallback) {
  const mob = npc?.isValid ? mobOf(npc) : undefined;
  if (!mob || key === "root") return fallback;
  return mob.parts[key] ?? `${fallback} (none)`;
}
const BEFORE_MODEL = "npcstudio:skin_before_model";
const SLIM_BY_DEFAULT = new Set([1]); // Alex

const nameKey = (i) => `npcstudio:skinname:${i}`;

/** Button label: in-game name > skin-pack language name > default. */
export function skinLabel(i) {
  const custom = world.getDynamicProperty(nameKey(i));
  if (custom) return String(custom);
  if (i < PREMADE.length) return PREMADE[i];
  if (isMobIndex(i)) return MOBS[i - MOB_FIRST].name;
  return { rawtext: [{ translate: `npcstudio.skin.${i}` }] };
}
export function skinPlainName(i) {
  const custom = world.getDynamicProperty(nameKey(i));
  if (custom) return String(custom);
  if (isModelIndex(i)) return `Custom model ${i - MODEL_FIRST + 1}`;
  if (isMobIndex(i)) return MOBS[i - MOB_FIRST].name;
  return i < PREMADE.length ? PREMADE[i] : `Custom ${i - PREMADE.length + 1}`;
}

/** Show custom model n (1-10) instead of the player model; 0 goes back to the skin it had before. */
export function setModel(npc, n) {
  const now = Number(npc.getProperty("npcstudio:skin_index") ?? 0);
  if (n > 0) {
    if (now < MODEL_FIRST) npc.setDynamicProperty(BEFORE_MODEL, now);
    npc.setProperty("npcstudio:skin_index", MODEL_FIRST + Math.min(n, MODEL_COUNT) - 1);
    return;
  }
  const before = Number(npc.getDynamicProperty(BEFORE_MODEL) ?? 0);
  npc.setProperty("npcstudio:skin_index", before < MODEL_FIRST ? before : 0);
  npc.setDynamicProperty(BEFORE_MODEL, undefined);
}

/** Turn the NPC into mob n (0-based in MOBS); -1 goes back to the skin it had before. Poses stay. */
export function setMob(npc, n) {
  const now = skinOf(npc);
  if (n >= 0) {
    if (now < MODEL_FIRST) npc.setDynamicProperty(BEFORE_MODEL, now);
    npc.setProperty("npcstudio:skin_index", MOB_FIRST + Math.min(n, MOBS.length - 1));
    setVariant(npc, 0); // each mob starts with its own texture
    return;
  }
  setModel(npc, 0);
}

/** Pick a posable mob (face buttons); calls onPick(n). */
export function pickMob(player, title, onPick, back) {
  const m = menu(title, "§7Minecraft's own mobs, posed part by part like an NPC (Pose tab, Pose Mode, Live Editor).").grid();
  MOBS.forEach((mob, n) => m.btn(mob.name, headIcon(MOB_FIRST + n), () => onPick(n)));
  if (back) m.back(back);
  m.show(player);
}

/** Pick a custom model; calls onPick(n) with n = 1-10. */
export function pickModel(player, onPick, back) {
  const self = () => pickModel(player, onPick, back);
  const m = menu("Custom Models", "§7Models come from your own pack (Pack Builder website).").grid();
  for (let n = 1; n <= MODEL_COUNT; n++) m.btn(skinLabel(MODEL_FIRST + n - 1), headIcon(MODEL_FIRST + n - 1), () => onPick(n));
  m.btn("How to add models", ICON("debug"), () => showModelHelp(player, self));
  if (back) m.back(back);
  m.show(player);
}

function showModelHelp(player, back) {
  menu(
    "Add Your Own Models",
    [
      "§fMake a model in §bBlockbench§f (Bedrock Entity), then §bFile > Export > Export Bedrock Geometry§f and save its texture PNG.",
      "",
      "§e1.§f Open §bnoxeelmc-art.github.io/npc-studio-skins§f > §bModels§f.",
      "§e2.§f Add the .geo.json and the PNG to a slot and name it.",
      "§e3.§f Download the pack, open it, activate it §lABOVE§r§f NPC Studio.",
      "",
      "§7Name bones head, body, rightArm, leftArm, rightLeg, leftLeg and the Pose tab moves them. Position, rotation and scale work on any model.",
      "§7Custom models have no outline and no cape."
    ].join("\n")
  )
    .back(back)
    .show(player);
}

// ---------- V4 update: slim arms moved from their own property into npcstudio:flags ----------
// Minecraft forgets a removed property, so an NPC from an older world gets its skin's usual arms back once.
const V4 = "npcstudio:v4";
export function migrateV4(npc) {
  fixOldBends(npc);
  try {
    if (!npc?.isValid || npc.getDynamicProperty(V4)) return;
    const i = Number(npc.getProperty("npcstudio:skin_index") ?? 0);
    if (i < MODEL_FIRST) {
      const slimPref = world.getDynamicProperty(`npcstudio:skinslim:${i}`);
      setSlim(npc, slimPref !== undefined ? !!slimPref : SLIM_BY_DEFAULT.has(i));
    }
    npc.setDynamicProperty(V4, true);
  } catch {
    /* not loaded yet */
  }
}

/** A newly made NPC already has the V4 layout: only remember that. */
export function markV4(npc) {
  try {
    if (npc?.isValid) {
      npc.setDynamicProperty(V4, true);
      npc.setDynamicProperty("npcstudio:bends2", true);
    }
  } catch {
    /* removed */
  }
}

export function setSkin(npc, i, autoSlim = true) {
  npc.setProperty("npcstudio:skin_index", i);
  if (i < MODEL_FIRST) npc.setDynamicProperty(BEFORE_MODEL, undefined);
  if (autoSlim) {
    const slimPref = world.getDynamicProperty(`npcstudio:skinslim:${i}`);
    setSlim(npc, slimPref !== undefined ? !!slimPref : SLIM_BY_DEFAULT.has(i));
  }
}

/** Pick a skin; calls onPick(index). V3: one grid of heads (12 premade + 20 custom slots). */
export function pickSkin(player, title, onPick, back) {
  const self = () => pickSkin(player, title, onPick, back);
  const m = menu(title, "§7Custom slots come from your own skin pack (Skin Pack Builder).").grid();
  for (let i = 0; i < SKIN_COUNT; i++) m.btn(skinLabel(i), headIcon(i), () => onPick(i));
  m.btn("My Skins?", ICON("debug"), () => showSkinHelp(player, self));
  m.btn("Rename Slot", ICON("rename"), () => renameSlot(player, self));
  if (back) m.back(back);
  m.show(player);
}

function showSkinHelp(player, back) {
  menu(
    "Add Your Own Skins",
    [
      "§fMinecraft doesn't let add-ons load pictures while the game is running, so skins have to come in a resource pack. It only takes a minute:",
      "",
      "§e1.§f Open §bnoxeelmc-art.github.io/npc-studio-skins§f in your browser (free Skin Pack Builder).",
      "§e2.§f Pick up to 20 skin PNGs (normal 64x64 Minecraft skins) and name them.",
      "§e3.§f Tap §aDownload .mcpack§f and open it — Minecraft imports it.",
      "§e4.§f Activate it in this world's Resource Packs, §lABOVE§r§f NPC Studio.",
      "",
      "§7Your skins show up as Custom Slots 1-20 with the names you chose. Update the pack any time — NPCs keep their slot.",
      "§7Slim (Alex-style) arms: Studio panel > Display > Slim arms."
    ].join("\n")
  )
    .back(back)
    .show(player);
}

function renameSlot(player, back) {
  const opts = [];
  for (let i = PREMADE.length; i < SKIN_COUNT; i++) opts.push(`Slot ${i - PREMADE.length + 1}: ${skinPlainName(i)}`);
  modal("Rename Custom Slot")
    .dropdown("slot", "Which slot", opts, 0)
    .text("name", "New name (leave empty to reset)", "Ninja")
    .toggle("slim", "This skin uses slim (Alex) arms", false)
    .show(player, (v) => {
      const i = PREMADE.length + v.slot;
      const name = String(v.name ?? "").trim();
      world.setDynamicProperty(nameKey(i), name || undefined);
      world.setDynamicProperty(`npcstudio:skinslim:${i}`, v.slim);
      msg(player, `§aSlot ${v.slot + 1} is now "${skinPlainName(i)}".`);
      back();
    }, back);
}
