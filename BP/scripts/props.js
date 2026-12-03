/**
 * NPC Studio V3 — props.js : ideas from the Java NPC Studio, done the Bedrock way.
 *
 * - Block & item props: an NPC in "prop mode" (body hidden) holding a block or item. Move, turn,
 *   scale, clone and stamp it like any NPC: floating debris, tilted blocks, a giant sword...
 * - Particle props: a spot that keeps playing a particle (fire, smoke, hearts, sparks...).
 * - Crowds: copy one NPC into a grid, line or circle, with random turns and poses.
 * - Scene presets: save every NPC, mob, prop and camera around you and place the scene elsewhere.
 * - Tools: NPC Stamp (copy / paste), NPC Rotator (face me), Teleporter (go where you look).
 * - Studio World Rules: one tap for a calm filming world.
 * Copyright (c) 2026 NoxeelMC.
 */
import { ItemStack, StructureSaveMode } from "@minecraft/server";
import {
  world, system, menu, modal, msg, confirm, sfx, ICON, NPC_ID, NPC_FAMILY, MOB_TAG, CAMERA_ID, STAMP_ID, ROTATOR_ID, TELEPORTER_ID,
  MONITOR_ID, forward, right, toDeg, getJson, setJson, npcLabel, npcsNear, isLocked
} from "./core.js";
import { applyPose, expandPreset, setRot, setScale, getScale } from "./rig.js";
import { mobOf, setSkin, PREMADE } from "./skins.js";
import { setVariant } from "./look.js";
import { POSE_CATEGORIES } from "./poses.js";
import { equipBasic, searchItems } from "./wardrobe.js";
import { setProp, select, getSelection } from "./selection.js";

const blockOf = (l) => ({ x: Math.floor(l.x), y: Math.floor(l.y), z: Math.floor(l.z) });

// =====================================================================================
// Block & item props
// =====================================================================================
// [block id, the game's texture for its button] (block ids and texture names differ a lot)
const BLOCK_SHORTCUTS = [
  ["grass_block", "grass_side_carried"], ["dirt", "dirt"], ["stone", "stone"], ["cobblestone", "cobblestone"], ["oak_planks", "planks_oak"],
  ["oak_log", "log_oak"], ["glass", "glass"], ["tnt", "tnt_side"], ["sand", "sand"], ["gravel", "gravel"], ["obsidian", "obsidian"],
  ["diamond_block", "diamond_block"], ["gold_block", "gold_block"], ["iron_block", "iron_block"], ["netherite_block", "netherite_block"],
  ["crafting_table", "crafting_table_front"], ["chest", "chest_front"], ["bookshelf", "bookshelf"], ["barrel", "barrel_side"],
  ["anvil", "anvil_top_damaged_0"], ["netherrack", "netherrack"], ["end_stone", "end_stone"], ["ice", "ice"],
  ["deepslate", "deepslate/deepslate"], ["bedrock", "bedrock"], ["beacon", "beacon"]
];

export function spawnProp(player, itemId) {
  const rot = player.getRotation();
  const f = forward(rot.y);
  const loc = { x: player.location.x + f.x * 2.5, y: player.location.y + 0.5, z: player.location.z + f.z * 2.5 };
  const npc = player.dimension.spawnEntity(NPC_ID, loc);
  npc.setRotation({ x: 0, y: rot.y + 180 });
  applyPose(npc, {});
  setProp(npc, true);
  if (!equipBasic(npc, "Mainhand", itemId)) {
    npc.remove();
    return msg(player, `§cCouldn't hold ${itemId}.`);
  }
  // arm straight out so the held item sits upright in front of the (hidden) body
  setRot(npc, "right_arm", [-90, 0, 0]);
  setScale(npc, 2);
  npc.nameTag = "";
  npc.setDynamicProperty("npcstudio:prop_item", itemId);
  select(player, npc);
  sfx(player, "ok");
  msg(player, `§aProp placed: ${itemId.replace("minecraft:", "").replace(/_/g, " ")}. §7Edit it like an NPC: Pose > Right Arm turns it, Size scales it.`);
  return npc;
}

export function openPropMenu(player, back) {
  const self = () => openPropMenu(player, back);
  const m = menu("Block & Item Props", "§7A floating block or item you can move, turn and scale.");
  m.btn("Use The Item In My Hand", ICON("equip"), () => {
    let held;
    try {
      held = player.getComponent("minecraft:inventory")?.container?.getItem(player.selectedSlotIndex);
    } catch {
      held = undefined;
    }
    if (!held) return msg(player, "§cHold a block or item first.");
    spawnProp(player, held.typeId);
  });
  m.btn("Search Block / Item", ICON("fov"), () =>
    modal("Search").text("q", "Type a block or item", "e.g. tnt, diamond sword, oak log").show(player, ({ q }) => {
      const hits = searchItems(String(q ?? ""));
      if (!hits.length) return msg(player, `§cNothing found for "${q}".`);
      const r = menu(`Results: ${q}`);
      hits.forEach((h) => r.btn(h.name.replace(/_/g, " "), `textures/items/${h.name}`, () => spawnProp(player, h.id)));
      r.back(self).show(player);
    }, self)
  );
  BLOCK_SHORTCUTS.forEach(([b, tex]) => m.btn(b.replace(/_/g, " "), `textures/blocks/${tex}`, () => spawnProp(player, `minecraft:${b}`)));
  if (back) m.back(back);
  m.show(player);
}

// =====================================================================================
// Particle props
// =====================================================================================
export const PARTICLES = [
  ["Fire", "minecraft:basic_flame_particle", "textures/items/blaze_powder"],
  ["Soul Fire", "minecraft:blue_flame_particle", "textures/items/soul_campfire"],
  ["Campfire Smoke", "minecraft:campfire_smoke_particle", "textures/items/campfire"],
  ["Hearts", "minecraft:heart_particle", "textures/ui/heart_new"],
  ["Angry", "minecraft:villager_angry", "textures/items/redstone_dust"],
  ["Happy Sparkles", "minecraft:villager_happy", "textures/items/emerald"],
  ["Crit Sparks", "minecraft:critical_hit_emitter", "textures/items/diamond_sword"],
  ["End Rod Glow", "minecraft:endrod", "textures/blocks/end_rod"],
  ["Totem Burst", "minecraft:totem_particle", "textures/items/totem"],
  ["Music Notes", "minecraft:note_particle", "textures/items/record_cat"],
  ["Explosion", "minecraft:large_explosion", "textures/items/gunpowder"],
  ["Lava Pops", "minecraft:lava_particle", "textures/items/bucket_lava"],
  ["Snow", "minecraft:snowflake_particle", "textures/items/snowball"],
  ["Electric Spark", "minecraft:electric_spark_particle", "textures/items/copper_ingot"],
  ["Dragon Breath", "minecraft:dragon_breath_trail", "textures/items/dragons_breath"],
  ["Soul", "minecraft:soul_particle", "textures/blocks/soul_torch"]
];
const PKEY = "npcstudio:particle_props";
let particleCache;

function particleProps() {
  if (!particleCache) particleCache = getJson(world, PKEY, []);
  return particleCache;
}
function saveParticles(list) {
  particleCache = list;
  setJson(world, PKEY, list);
}

// V4.38: particles as still pictures around the NPC (Minecraft's own sprites, frozen like a photo)
const STILL = [
  ["Fire", "fire"], ["Soul Fire", "soul_fire"], ["Campfire Smoke", "campsmoke"], ["Hearts", "hearts"], ["Angry", "angry"],
  ["Happy Sparkles", "happy"], ["Crit Sparks", "crit"], ["Magic Sparks", "magic"], ["End Rod Glow", "endrod"], ["Totem Burst", "totem"],
  ["Music Notes", "notes"], ["Explosion", "explosion"], ["Lava Pops", "lava"], ["Snow", "snow"], ["Electric Spark", "spark"],
  ["Dragon Breath", "dragon"], ["Soul", "soul"], ["Smoke Puff", "smoke"], ["Water Splash", "splash"], ["Dust Kick", "dust"]
];

// fx: { spawnFx, fxPic, fxKind, FX_ID } handed over by the panel. props.js must not import fx.js:
// that extra module link stopped the whole add-on from starting in Minecraft (V4.38 / 4.39).
export function openParticleMenu(player, back, fx) {
  const self = () => openParticleMenu(player, back, fx);
  const { spawnFx, fxPic, fxKind, FX_ID } = fx;
  const list = particleProps();
  const near = list.filter((p) => p.dim === player.dimension.id && Math.hypot(p.x - player.location.x, p.z - player.location.z) < 48);
  const npc = getSelection(player)[0];
  const m = menu("Particle Props", npc?.isValid
    ? `§7Still particles go around §f${npc.nameTag || "the NPC"}§7, frozen like a picture. Tap one with the Baton to move, turn or size it.`
    : "§7Still particles go where you look (select or look at an NPC to put them around it). Tap one with the Baton to edit it.").reopen(self);
  m.section("still", "Still (frozen, like a picture)", ICON("fx_burst"));
  for (const [name, key] of STILL)
    m.btn(name, fxPic(key), () => {
      const fx = spawnFx(player, key);
      if (fx) msg(player, `§a${name} placed${npc?.isValid ? " around the NPC" : ""}. §7It stays still. Tap it with the Baton to move or size it.`);
      self();
    }, { wide: true });
  m.btn("§cRemove Still Particles Near Me", ICON("clear_x"), () => {
    let n = 0;
    for (const e of player.dimension.getEntities({ type: FX_ID, location: player.location, maxDistance: 16 }))
      if (STILL.some(([, k]) => fxKind(e)?.key === k)) (e.remove(), n++);
    msg(player, `§aRemoved ${n}.`);
    self();
  }, { wide: true });
  // the old moving ones, for anyone who wants motion
  m.section("live", "Moving (live particles)", ICON("play"));
  PARTICLES.forEach(([name, id, icon]) =>
    m.btn(`Moving ${name}`, icon ?? ICON("plus"), () => {
      const f = forward(player.getRotation().y);
      const p = { id, name, dim: player.dimension.id, x: player.location.x + f.x * 2, y: player.location.y + 1, z: player.location.z + f.z * 2, every: 4 };
      saveParticles([...particleProps(), p]);
      msg(player, `§aPlaced moving ${name}. §7It plays 2 blocks in front of where you stood.`);
      self();
    }, { wide: true })
  );
  if (near.length) {
    m.section("remove", "Remove Moving Particles", ICON("delete"));
    m.btn("§cRemove Nearest", ICON("delete"), () => {
      const all = particleProps();
      let best = -1, bd = Infinity;
      all.forEach((p, i) => {
        if (p.dim !== player.dimension.id) return;
        const d = Math.hypot(p.x - player.location.x, p.y - player.location.y, p.z - player.location.z);
        if (d < bd) (bd = d), (best = i);
      });
      if (best >= 0) {
        const [gone] = all.splice(best, 1);
        saveParticles(all);
        msg(player, `§aRemoved ${gone.name}.`);
      }
      self();
    });
    m.btn("§cRemove All Near Me", ICON("clear_x"), () => {
      saveParticles(particleProps().filter((p) => !near.includes(p)));
      self();
    });
  }
  if (back) m.back(back);
  m.show(player);
}

system.runInterval(() => {
  const list = particleProps();
  if (!list.length) return;
  const t = system.currentTick;
  const players = world.getAllPlayers();
  for (const p of list) {
    if (t % (p.every ?? 4) !== 0) continue;
    if (!players.some((pl) => pl.dimension.id === p.dim && Math.hypot(pl.location.x - p.x, pl.location.z - p.z) < 64)) continue;
    try {
      world.getDimension(p.dim).spawnParticle(p.id, { x: p.x, y: p.y, z: p.z });
    } catch {
      /* chunk not loaded / unknown particle on this version */
    }
  }
}, 2);

// =====================================================================================
// Crowds (duplicate one NPC into a formation)
// =====================================================================================
function copyTo(src) {
  const id = "npcstudio:crowd_src";
  const b = blockOf(src.location);
  try {
    world.structureManager.delete(id);
  } catch {
    /* none */
  }
  world.structureManager.createFromWorld(id, src.dimension, b, b, { includeBlocks: false, includeEntities: true, saveMode: StructureSaveMode.Memory });
  return id;
}

// Java's duplicate recipe, the Bedrock way: snap to the ground, skip spots inside blocks, face a target,
// mixed looks, rings and a little size noise
const PASSABLE = /air|grass|fern|flower|tulip|dandelion|poppy|orchid|allium|bluet|daisy|lily|rose|bush|sapling|snow_layer|carpet|vine|torch|button|pressure_plate|rail|sign|banner|mushroom|leaf_litter|petals|moss_carpet|seagrass|kelp|water|lava/;
function blocked(dim, at) {
  for (const dy of [0, 1]) {
    try {
      const b = dim.getBlock({ x: at.x, y: at.y + dy, z: at.z });
      if (b && !b.isAir && !b.isLiquid && !PASSABLE.test(b.typeId)) return true;
    } catch {
      return true; // not loaded
    }
  }
  return false;
}
function groundY(dim, loc) {
  try {
    const hit = dim.getBlockFromRay({ x: loc.x, y: loc.y + 4, z: loc.z }, { x: 0, y: -1, z: 0 }, { maxDistance: 16, includeLiquidBlocks: true, includePassableBlocks: false });
    if (hit) return Number(hit.block.y ?? hit.block.location?.y) + 1;
  } catch {
    /* not loaded */
  }
  return loc.y;
}
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const PLANT = /short_grass|tall_grass|^minecraft:grass$|fern|flower|tulip|dandelion|poppy|orchid|allium|bluet|daisy|lily_of|rose_bush|bush|sapling|mushroom$|leaf_litter|petals|lilac|peony|sunflower|seagrass/;
function clearPlants(dim, at) {
  for (const dy of [0, 1]) {
    try {
      const b = dim.getBlock({ x: at.x, y: at.y + dy, z: at.z });
      if (b && PLANT.test(b.typeId)) b.setType("minecraft:air");
    } catch {
      /* not loaded */
    }
  }
}
function onLiquid(dim, at) {
  try {
    const b = dim.getBlock(at), below = dim.getBlock({ x: at.x, y: at.y - 1, z: at.z });
    return !!(b?.isLiquid || below?.isLiquid || /water|lava/.test(below?.typeId ?? ""));
  } catch {
    return false;
  }
}
export const CROWD_DEFAULTS = { layout: 0, count: 9, gap: 15, rings: 1, face: 0, turn: 15, size: 0, poses: 0, looks: 0, ground: true, free: true, dry: true, plants: false };

export function openCrowdMenu(player, src, back) {
  if (!src?.isValid) return msg(player, "§cPick an NPC first (it becomes the crowd's look).");
  const LAYOUTS = ["Grid", "Line", "Circle (facing in)", "Circle (facing out)", "Random scatter"];
  const POSE_SETS = ["Keep the same pose", "Random: Basic", "Random: Action", "Random: Emotes", "Random: Bendy", "Random: everything"];
  const POSE_CAT = [null, "Basic", "Action", "Emotes", "Bendy", "*"];
  const FACE = ["Formation", "Look at me", "Same way as this NPC", "Away from me"];
  const mob = mobOf(src);
  const LOOKS = ["Same look", mob?.variants ? "Random mob variants" : "Random premade skins"];
  modal(`Crowd from ${npcLabel(src)}`)
    .dropdown("layout", "Formation", LAYOUTS, 0)
    .slider("count", "How many copies", 2, 50, 1, 9)
    .slider("gap", "Spacing (blocks x10)", 8, 60, 2, 15)
    .slider("rings", "Circle rings", 1, 5, 1, 1)
    .dropdown("face", "Facing", FACE, 0)
    .slider("turn", "Random turn (degrees)", 0, 180, 5, 15)
    .slider("size", "Random size (+/- %)", 0, 30, 1, 0)
    .dropdown("poses", "Poses", POSE_SETS, 0)
    .dropdown("looks", "Looks", LOOKS, 0)
    .toggle("ground", "Stand on the ground", true)
    .toggle("free", "Skip spots inside blocks", true)
    .submit("Make Crowd")
    .show(player, (v) => (makeCrowd(player, src, v), back?.()), back);
}

/** Java's Duplicate: copies of an NPC in a line, square or circle. v = the crowd settings (see CROWD_DEFAULTS). */
export function makeCrowd(player, src, v) {
  if (!src?.isValid) return msg(player, "§cPick an NPC first (it becomes the crowd's look).");
  if (isLocked(src)) return msg(player, "§cThat NPC is locked. Unlock it first (Display > More).");
  v = { ...CROWD_DEFAULTS, ...v };
  const POSE_CAT = [null, "Basic", "Action", "Emotes", "Bendy", "*"];
  const mob = mobOf(src);
  const gap = v.gap / 10;
  const yaw0 = src.getRotation().y;
  const f = forward(yaw0), r = right(yaw0);
  const c0 = src.location;
  const dim = src.dimension;
  const spots = [];
  const n = v.count;
  const rings = Math.max(1, Math.min(5, v.rings | 0));
  // circle rings: copies spread over the rings by their length, inner ring first
  const ringOf = [];
  if (v.layout === 2 || v.layout === 3) {
    const base = Math.max(gap * 1.2, (gap * Math.ceil(n / rings)) / (2 * Math.PI));
    const radii = [...Array(rings).keys()].map((k) => base + k * gap * 1.2);
    const total = radii.reduce((a, b) => a + b, 0);
    let given = 0;
    radii.forEach((rad, k) => {
      const cnt = k === rings - 1 ? n - given : Math.max(1, Math.round((n * rad) / total));
      for (let j = 0; j < cnt && given < n; j++, given++) ringOf.push({ rad, j, cnt });
    });
  }
  for (let i = 0; i < n; i++) {
    let dx = 0, dz = 0, yaw = yaw0;
    if (v.layout === 0) {
      const cols = Math.ceil(Math.sqrt(n + 1));
      const k = i + 1;
      const col = (k % cols) - (cols - 1) / 2, row = Math.floor(k / cols);
      dx = r.x * col * gap - f.x * row * gap;
      dz = r.z * col * gap - f.z * row * gap;
    } else if (v.layout === 1) {
      dx = r.x * (i + 1) * gap;
      dz = r.z * (i + 1) * gap;
    } else if (v.layout === 2 || v.layout === 3) {
      const { rad, j, cnt } = ringOf[i];
      const a = (j / cnt) * 360 + (rad % 2) * 15; // rings a little offset, so rows don't line up
      const p = forward(a);
      dx = p.x * rad;
      dz = p.z * rad;
      yaw = toDeg(Math.atan2(dx, -dz)) + (v.layout === 3 ? 180 : 0);
    } else {
      const radius = gap * Math.sqrt(n) * 1.2;
      dx = (Math.random() * 2 - 1) * radius;
      dz = (Math.random() * 2 - 1) * radius;
    }
    const loc = { x: c0.x + dx, y: c0.y, z: c0.z + dz };
    if (v.ground) loc.y = groundY(dim, loc);
    if (v.face === 1 || v.face === 3) yaw = toDeg(Math.atan2(-(player.location.x - loc.x), player.location.z - loc.z)) + (v.face === 3 ? 180 : 0);
    else if (v.face === 2) yaw = yaw0;
    yaw += (Math.random() * 2 - 1) * v.turn;
    spots.push({ loc, yaw });
  }
  const cat = POSE_CAT[v.poses];
  const pool = !cat ? null : cat === "*" ? POSE_CATEGORIES.flatMap((c) => Object.values(c.poses)) : Object.values(POSE_CATEGORIES.find((c) => c.name === cat)?.poses ?? {});
  let made = 0, skipped = 0;
  let id;
  try {
    id = copyTo(src);
  } catch (e) {
    return msg(player, `§cCouldn't copy that NPC: ${e}`);
  }
  const srcScale = getScale(src);
  for (const s of spots) {
    const at = blockOf(s.loc);
    if (v.free && blocked(dim, at)) {
      skipped++;
      continue;
    }
    if (v.dry && onLiquid(dim, at)) {
      skipped++;
      continue;
    }
    if (v.plants) clearPlants(dim, at);
    try {
      const before = new Set([...dim.getEntities({ families: [NPC_FAMILY], location: { x: at.x + 0.5, y: at.y + 0.5, z: at.z + 0.5 }, maxDistance: 2 })].map((e) => e.id));
      world.structureManager.place(id, dim, at, { includeBlocks: false, includeEntities: true });
      const fresh = [...dim.getEntities({ families: [NPC_FAMILY], location: { x: at.x + 0.5, y: at.y + 0.5, z: at.z + 0.5 }, maxDistance: 2 })].filter((e) => !before.has(e.id));
      for (const c of fresh) {
        c.teleport(s.loc, { rotation: { x: 0, y: s.yaw } });
        c.nameTag = "";
        c.setDynamicProperty("npcstudio:timeline", undefined);
        if (pool?.length && !mob) applyPose(c, expandPreset(pick(pool))); // player poses: not on mobs
        if (v.size) setScale(c, srcScale * (1 + ((Math.random() * 2 - 1) * v.size) / 100));
        if (v.looks === 1) {
          if (mob?.variants) setVariant(c, Math.floor(Math.random() * mob.variants.length));
          else setSkin(c, Math.floor(Math.random() * PREMADE.length));
        }
        made++;
      }
    } catch (e) {
      console.warn(`[NPC Studio] crowd copy: ${e}`);
    }
  }
  msg(player, `§aCrowd made: ${made} copies of ${npcLabel(src)} (gear, trims and skin included).${skipped ? ` §7${skipped} spots were inside blocks, skipped.` : ""}`);
}


// =====================================================================================
// Scene presets
// =====================================================================================
const SCENE_PREFIX = "npcstudio:scene:";
const sceneStruct = (name) => `npcstudio:scene_${name.toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 40)}`;

export function listScenes() {
  return world.getDynamicPropertyIds().filter((k) => k.startsWith(SCENE_PREFIX)).map((k) => k.slice(SCENE_PREFIX.length)).sort();
}

function saveScene(player, name, radius) {
  const c = blockOf(player.location);
  const from = { x: c.x - radius, y: Math.max(-64, c.y - 8), z: c.z - radius };
  const to = { x: c.x + radius, y: Math.min(319, c.y + 24), z: c.z + radius };
  try {
    world.structureManager.delete(sceneStruct(name));
  } catch {
    /* none */
  }
  const ents = [
    ...player.dimension.getEntities({ families: [NPC_FAMILY], location: player.location, maxDistance: radius * 1.5 }),
    ...player.dimension.getEntities({ tags: [MOB_TAG], location: player.location, maxDistance: radius * 1.5 }),
    ...player.dimension.getEntities({ type: CAMERA_ID, location: player.location, maxDistance: radius * 1.5 })
  ];
  world.structureManager.createFromWorld(sceneStruct(name), player.dimension, from, to, { includeBlocks: false, includeEntities: true, saveMode: StructureSaveMode.World });
  setJson(world, SCENE_PREFIX + name, { radius, dy: c.y - from.y, count: ents.length, made: Date.now() });
  msg(player, `§aScene "${name}" saved: ${ents.length} NPCs, mobs, props and cameras.`);
}

function placeScene(player, name) {
  const d = getJson(world, SCENE_PREFIX + name, undefined);
  if (!d) return;
  const c = blockOf(player.location);
  const at = { x: c.x - d.radius, y: c.y - (d.dy ?? 8), z: c.z - d.radius };
  try {
    world.structureManager.place(sceneStruct(name), player.dimension, at, { includeBlocks: false, includeEntities: true });
    msg(player, `§aPlaced scene "${name}" around you.`);
  } catch (e) {
    msg(player, `§cCouldn't place the scene: ${e}`);
  }
}

export function openScenesMenu(player, back) {
  const self = () => openScenesMenu(player, back);
  const names = listScenes();
  const m = menu("Scene Presets", "§7Save everything around you (NPCs, mobs, props, cameras) and place it anywhere.");
  m.btn("+ Save Scene Around Me", ICON("save"), () =>
    modal("Save Scene")
      .text("n", "Scene name", "castle_battle")
      .slider("r", "Radius (blocks)", 4, 31, 1, 16)
      .show(player, ({ n, r }) => {
        n = String(n ?? "").trim().slice(0, 40);
        if (n) saveScene(player, n, r);
        self();
      }, self)
  );
  for (const n of names) {
    const d = getJson(world, SCENE_PREFIX + n, {});
    m.btn(`${n}`, ICON("preset"), () =>
      menu(n, `§7${d.count ?? "?"} things · radius ${d.radius} blocks`)
        .btn("Place Here (centred on me)", ICON("spawn"), () => placeScene(player, n))
        .btn("§cDelete Scene", ICON("delete"), () =>
          confirm(player, "Delete scene?", `Delete "${n}"?`, "Delete", () => {
            world.setDynamicProperty(SCENE_PREFIX + n, undefined);
            try {
              world.structureManager.delete(sceneStruct(n));
            } catch {
              /* ignore */
            }
            self();
          }, self)
        )
        .back(self)
        .show(player)
    );
  }
  if (back) m.back(back);
  m.show(player);
}

// =====================================================================================
// Tools
// =====================================================================================
export function giveTool(player, id) {
  try {
    player.getComponent("minecraft:inventory")?.container?.addItem(new ItemStack(id, 1));
    msg(player, "§aAdded to your inventory.");
  } catch {
    msg(player, "§cYour inventory is full.");
  }
}

export function openToolsMenu(player, back) {
  menu("Studio Tools")
    .btn("Preview Viewer", "textures/items/npcstudio_monitor", () => giveTool(player, MONITOR_ID))
    .btn("NPC Stamp", "textures/items/npcstudio_stamp", () => giveTool(player, STAMP_ID))
    .btn("NPC Rotator", "textures/items/npcstudio_rotator", () => giveTool(player, ROTATOR_ID))
    .btn("Teleporter", "textures/items/npcstudio_teleporter", () => giveTool(player, TELEPORTER_ID))
    .back(back)
    .show(player);
}

// Stamp: tap an NPC = copy it, tap anywhere else = paste where you look.
const stamped = new Map(); // player.id -> structure id
export function stampCopy(player, npc) {
  const id = `npcstudio:stamp_${player.id.replace(/[^a-zA-Z0-9]/g, "")}`.slice(0, 60);
  const b = blockOf(npc.location);
  try {
    try {
      world.structureManager.delete(id);
    } catch {
      /* none */
    }
    world.structureManager.createFromWorld(id, npc.dimension, b, b, { includeBlocks: false, includeEntities: true, saveMode: StructureSaveMode.Memory });
    stamped.set(player.id, { id, yaw: npc.getRotation().y });
    sfx(player, "ok");
    msg(player, `§aStamp loaded: ${npcLabel(npc)}. §7Tap where you want a copy.`);
  } catch (e) {
    msg(player, `§cCouldn't copy: ${e}`);
  }
}
export function stampPaste(player) {
  const s = stamped.get(player.id);
  if (!s) return msg(player, "§7Tap an NPC with the Stamp to copy it first.");
  const hit = player.getBlockFromViewDirection({ maxDistance: 48 });
  if (!hit) return msg(player, "§cLook at a block to paste on.");
  const at = { x: hit.block.x, y: hit.block.y + 1, z: hit.block.z };
  try {
    const before = new Set(npcsNear(player, 96).map((e) => e.id));
    world.structureManager.place(s.id, player.dimension, at, { includeBlocks: false, includeEntities: true });
    const fresh = npcsNear(player, 96).filter((e) => !before.has(e.id));
    for (const c of fresh) {
      c.teleport({ x: at.x + 0.5, y: at.y, z: at.z + 0.5 }, { rotation: { x: 0, y: player.getRotation().y + 180 } });
      c.setDynamicProperty("npcstudio:timeline", undefined);
    }
    sfx(player, "pose");
  } catch (e) {
    msg(player, `§cCouldn't paste: ${e}`);
  }
}

// Rotator: the NPC you look at (or your selection) turns to face you.
export function rotateToMe(player, target) {
  const list = target ? [target] : getSelection(player);
  if (!list.length) return msg(player, "§7Look at an NPC (or select some) and tap.");
  for (const n of list) {
    if (!n.isValid || isLocked(n)) continue;
    const dx = player.location.x - n.location.x, dz = player.location.z - n.location.z;
    n.setRotation({ x: 0, y: toDeg(Math.atan2(-dx, dz)) });
  }
  sfx(player, "pose");
}

// Teleporter: go to the block you look at.
export function teleportLook(player) {
  const hit = player.getBlockFromViewDirection({ maxDistance: 96 });
  if (!hit) return msg(player, "§7Look at a block (up to 96 blocks away).");
  player.teleport({ x: hit.block.x + 0.5, y: hit.block.y + 1, z: hit.block.z + 0.5 }, { keepVelocity: false });
  sfx(player, "click");
}

// =====================================================================================
// Studio World Rules
// =====================================================================================
const RULES = ["gamerule domobspawning false", "gamerule dotiledrops false", "gamerule dofiretick false", "gamerule keepinventory true",
  "gamerule doweathercycle false", "gamerule dodaylightcycle false", "gamerule mobgriefing false", "time set 6000", "weather clear 999999"];

export function openStudioRules(player, back) {
  confirm(
    player,
    "Studio World Rules",
    "Sets this world up for filming:\n§7• no mobs spawning\n• no block drops\n• no fire spread\n• keep inventory\n• weather and time stop (noon, clear)\n• mobs can't break blocks",
    "Apply",
    () => {
      for (const c of RULES) {
        try {
          player.dimension.runCommand(c);
        } catch {
          /* ignore */
        }
      }
      msg(player, "§aStudio rules applied.");
      back?.();
    },
    back
  );
}

