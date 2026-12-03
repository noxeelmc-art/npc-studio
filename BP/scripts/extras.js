/**
 * NPC Studio V3.4 — extras.js : the Java editor's Display / World switches that Bedrock can do.
 *   Sneak, Living (breathing), On Fire (flames around the NPC), Look At, Flip,
 *   World Bright (night vision without particles), Gamerules.
 * Copyright (c) 2026 NoxeelMC.
 */
import { world, system, NPC_FAMILY, toDeg } from "./core.js";
import { getRot, getPos, setRot, setPos, getAnim, setAnim, pushUndo } from "./rig.js";
import { ALL_POSES } from "./poses.js";

// ---------- Sneak: the crouch pose on the bones it uses, the rest of the pose stays ----------
const SNEAK = ALL_POSES["Sneaking"] ?? { head: [-20], body: [30], right_leg: [-10], left_leg: [-10], root: [0, 0, 0, 0, -3, 0] };
export function isSneaking(npc) {
  return !!npc.getDynamicProperty("npcstudio:sneak");
}
export function setSneak(npc, on) {
  if (on === isSneaking(npc)) return;
  pushUndo(npc);
  if (on) {
    // remember what these bones had, so turning Sneak off gives the old pose back
    const before = {};
    for (const bone of Object.keys(SNEAK)) before[bone] = [...getRot(npc, bone), ...getPos(npc, bone)];
    npc.setDynamicProperty("npcstudio:sneak", JSON.stringify(before));
    for (const [bone, v] of Object.entries(SNEAK)) {
      setRot(npc, bone, [v[0] ?? 0, v[1] ?? 0, v[2] ?? 0]);
      setPos(npc, bone, [v[3] ?? 0, v[4] ?? 0, v[5] ?? 0]);
    }
    return;
  }
  let before = {};
  try {
    before = JSON.parse(String(npc.getDynamicProperty("npcstudio:sneak"))) ?? {};
  } catch {
    /* old save: back to standing */
  }
  for (const bone of Object.keys(SNEAK)) {
    const v = before[bone] ?? [];
    setRot(npc, bone, [v[0] ?? 0, v[1] ?? 0, v[2] ?? 0]);
    setPos(npc, bone, [v[3] ?? 0, v[4] ?? 0, v[5] ?? 0]);
  }
  npc.setDynamicProperty("npcstudio:sneak", undefined);
}

// ---------- Living: the breathing idle loop ----------
export const isLiving = (npc) => getAnim(npc) === 1;
export function setLiving(npc, on) {
  setAnim(npc, on ? 1 : 0, true); // breathing always moves
}

// ---------- Look At / Flip ----------
export function lookAtPlayer(npc, player) {
  const dx = player.location.x - npc.location.x;
  const dz = player.location.z - npc.location.z;
  npc.setRotation({ x: 0, y: toDeg(Math.atan2(-dx, dz)) });
}
export function flip(npc) {
  npc.setRotation({ x: 0, y: npc.getRotation().y + 180 });
}

// ---------- On Fire: Minecraft's own burning (the vanilla flames on the body, no damage) ----------
// The NPC really burns, so it shows exactly the fire a burning mob shows. Its damage sensor
// cancels every hit, so it never takes damage; the flames are topped up before they run out.
const FIRE_KEY = "npcstudio:on_fire";
const burning = new Map(); // npc.id -> npc
export function isOnFire(npc) {
  return !!npc.getDynamicProperty(FIRE_KEY);
}
function ignite(npc) {
  try {
    npc.setOnFire(20, false);
  } catch {
    /* in water, or an NPC from an older version (fire immune) */
  }
}
export function setOnFire(npc, on) {
  npc.setDynamicProperty(FIRE_KEY, on ? true : undefined);
  if (on) {
    burning.set(npc.id, npc);
    ignite(npc);
  } else {
    burning.delete(npc.id);
    try {
      npc.extinguishFire(false);
    } catch {
      /* not burning */
    }
  }
}
system.runInterval(() => {
  for (const [id, npc] of burning) {
    if (!npc.isValid) {
      burning.delete(id);
      continue;
    }
    ignite(npc);
  }
}, 100);
// after a reload / rejoin: find the NPCs that are still set on fire
system.runTimeout(() => {
  for (const d of ["overworld", "nether", "the_end"]) {
    try {
      for (const n of world.getDimension(d).getEntities({ families: [NPC_FAMILY] })) if (isOnFire(n)) burning.set(n.id, n);
    } catch {
      /* ignore */
    }
  }
}, 40);

// ---------- Gravity (Java's Modifiers > Gravity): the NPC falls to the ground and stays on it ----------
const GRAV_KEY = "npcstudio:gravity";
const falling = new Map(); // npc.id -> npc
export const hasGravity = (npc) => !!npc.getDynamicProperty(GRAV_KEY);
export function setGravity(npc, on) {
  npc.setDynamicProperty(GRAV_KEY, on ? true : undefined);
  if (on) falling.set(npc.id, npc);
  else falling.delete(npc.id);
}
function groundBelow(npc) {
  try {
    const l = npc.location;
    const hit = npc.dimension.getBlockFromRay({ x: l.x, y: l.y + 0.05, z: l.z }, { x: 0, y: -1, z: 0 }, { maxDistance: 64, includeLiquidBlocks: true, includePassableBlocks: false });
    return hit ? Number(hit.block.y ?? hit.block.location?.y) + 1 : undefined;
  } catch {
    return undefined;
  }
}
system.runInterval(() => {
  for (const [id, npc] of falling) {
    if (!npc.isValid) {
      falling.delete(id);
      continue;
    }
    const g = groundBelow(npc);
    const l = npc.location;
    if (g === undefined || l.y - g < 0.02 || npc.getDynamicProperty("npcstudio:hidden_at") !== undefined) continue;
    try {
      npc.teleport({ x: l.x, y: Math.max(g, l.y - 0.8), z: l.z }, { rotation: npc.getRotation() }); // falls ~16 blocks a second
    } catch {
      /* ignore */
    }
  }
}, 1);
system.runTimeout(() => {
  for (const d of ["overworld", "nether", "the_end"]) {
    try {
      for (const n of world.getDimension(d).getEntities({ families: [NPC_FAMILY] })) if (hasGravity(n)) falling.set(n.id, n);
    } catch {
      /* ignore */
    }
  }
}, 45);

// ---------- World Bright: everything fully lit for you (night vision, no particles) ----------
export function worldBright(player) {
  try {
    return !!player.getEffect("night_vision");
  } catch {
    return false;
  }
}
export function setWorldBright(player, on) {
  try {
    if (on) player.addEffect("night_vision", 20000000, { showParticles: false });
    else player.removeEffect("night_vision");
  } catch {
    /* ignore */
  }
}

// ---------- Gamerules (Java: World > Gamerules) ----------
export const GAMERULES = [
  ["Day cycle", "doDayLightCycle"],
  ["Weather cycle", "doWeatherCycle"],
  ["Mob spawn", "doMobSpawning"],
  ["Fire spread", "doFireTick"],
  ["Keep inventory", "keepInventory"],
  ["Block drops", "doTileDrops"]
];
export function ruleOn(name) {
  try {
    return world.gameRules[name] !== false && world.gameRules[name] !== undefined;
  } catch {
    return false;
  }
}
export function setRule(player, name, on) {
  try {
    world.gameRules[name] = on;
  } catch {
    try {
      player.dimension.runCommand(`gamerule ${name.toLowerCase()} ${on ? "true" : "false"}`);
    } catch {
      /* ignore */
    }
  }
}
