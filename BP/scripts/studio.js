/**
 * NPC Studio V3 — studio.js : Peek, Photo Mode, Layer Shot, green screen and hide/show.
 *
 * Peek (Preview Viewer): tap = look through the selected camera, tap again = next camera,
 *   double-tap sneak / /exitcam = back to you. The action bar shows "‹ Camera 2 ›".
 * Photo Mode: 3-2-1, then everything disappears (HUD, hand, outlines, cameras, name tags) and the
 *   screen flashes: take your device screenshot. Tap to come back.
 * Layer Shot: three photos from the same camera so the layers line up in an editor:
 *   ① full shot  ② NPCs on a green screen  ③ background without NPCs.
 * Green screen: a big flat-colour box around the scene (npcstudio:backdrop, drawn from inside).
 *   Clean set (V4.32): the blocks inside the box are saved, swapped for air (invisible barrier under
 *   the NPCs' feet) and put back exactly when the backdrop goes. The restore is saved in the world, so
 *   a crash or save-and-quit puts the blocks back on the next load.
 * Add-ons can't take screenshots or save files, so the player presses their device's screenshot.
 * Copyright (c) 2026 NoxeelMC.
 */
import { HudVisibility, StructureSaveMode } from "@minecraft/server";
import { world, system, msg, sfx, actionbar, safeOn, NPC_FAMILY, MOB_TAG, CAMERA_ID, CAM_PRESET, getJson, setJson, forward, clamp } from "./core.js";
import { enterCinema, exitCinema, inCinema, hideHud, setCinemaTap } from "./cinema.js";
import { allCameras, getSelectedCamera, lookThrough, camState, isCamLocked } from "./camera.js";
import { getSelection, setOutlinesHidden, areOutlinesHidden } from "./selection.js";

const BACKDROP_ID = "npcstudio:backdrop";
export const BACKDROP_COLORS = ["Green Screen", "Black", "White", "Blue Screen", "Red Screen"];

// =====================================================================================
// Thirds guide (HUD overlay, RP/ui/hud_screen.json shows titles that start with "npcg:")
// =====================================================================================
// Guide styles like the Java camera guide: Off, Thirds, Cross (stored: false / true / "cross")
export const GUIDE_STYLES = ["Off", "Thirds", "Cross"];
export function guideStyle(player) {
  const v = player.getDynamicProperty("npcstudio:guides");
  return v === false ? 0 : v === "cross" ? 2 : 1;
}
export function setGuideStyle(player, i) {
  player.setDynamicProperty("npcstudio:guides", i === 0 ? false : i === 2 ? "cross" : true);
}
export function guidesOn(player) {
  return guideStyle(player) > 0;
}
export function setGuides(player, on) {
  if (on !== guidesOn(player)) setGuideStyle(player, on ? 1 : 0);
}
function showGuides(player, on) {
  try {
    if (on) player.onScreenDisplay.setTitle(guideStyle(player) === 2 ? "npcg:cross" : "npcg:thirds", { fadeInDuration: 0, stayDuration: 2000000, fadeOutDuration: 0 });
    else {
      player.onScreenDisplay.setTitle("npcg:", { fadeInDuration: 0, stayDuration: 1, fadeOutDuration: 0 });
      player.onScreenDisplay.clearTitle();
    }
  } catch {
    /* ignore */
  }
}

// =====================================================================================
// Peek through cameras (Preview Viewer)
// =====================================================================================
const peeking = new Map(); // player.id -> { list, i }

export function isPeeking(player) {
  return peeking.has(player.id);
}

/** Java-style camera readout: name + LOCKED, then the controls, then position / angles / FOV. */
function peekText(cam, i) {
  const name = cam.getDynamicProperty("npcstudio:shot_name") || cam.nameTag || `Camera ${i + 1}`;
  const st = camState(cam);
  const l = st.location;
  const f = (v) => (Math.round(v * 10) / 10).toFixed(1);
  const locked = isCamLocked(cam) ? "  §d[LOCKED]" : "";
  return (
    `§f${name}${locked}\n` +
    `§7Tap: next camera  |  Double-tap sneak: back  |  Grid: Layers tab\n` +
    `§8XYZ ${f(l.x)}, ${f(l.y)}, ${f(l.z)}  |  Yaw ${f(st.rotY)}  Pitch ${f(st.rotX)}  |  FOV ${Math.round(st.fov)}`
  );
}

export function peek(player) {
  const list = allCameras(player);
  if (!list.length) return msg(player, "§cNo cameras yet. Open the Cine Camera > Place Camera At My View.");
  const sel = getSelectedCamera(player);
  let i = Math.max(0, list.findIndex((c) => c.id === sel?.id));
  if (!inCinema(player)) {
    enterCinema(player, () => {
      peeking.delete(player.id);
      showGuides(player, false);
      actionbar(player, "");
    }, { keepText: true, quiet: true });
  }
  peeking.set(player.id, { list, i });
  const show = () => {
    const st = peeking.get(player.id);
    if (!st) return;
    st.list = st.list.filter((c) => c.isValid);
    if (!st.list.length) return exitCinema(player);
    st.i %= st.list.length;
    const cam = st.list[st.i];
    lookThrough(player, cam, { keepText: true, quiet: true });
    hideHud(player, true);
    showGuides(player, guidesOn(player));
    actionbar(player, peekText(cam, st.i));
    sfx(player, "click");
  };
  setCinemaTap(player, () => {
    const st = peeking.get(player.id);
    if (!st) return exitCinema(player);
    st.i = (st.i + 1) % st.list.length;
    show();
  });
  show();
  // the action bar fades after a few seconds: keep the camera name up while peeking
  const keep = system.runInterval(() => {
    const st = peeking.get(player.id);
    if (!st || !player.isValid) return system.clearRun(keep);
    const cam = st.list[st.i];
    if (cam?.isValid) actionbar(player, peekText(cam, st.i));
  }, 40);
}

// =====================================================================================
// Photo Mode
// =====================================================================================
function flash(player) {
  try {
    player.camera.fade({ fadeTime: { fadeInTime: 0.04, holdTime: 0.06, fadeOutTime: 0.35 }, fadeColor: { red: 1, green: 1, blue: 1 } });
  } catch {
    /* ignore */
  }
  sfx(player, "shutter");
}

/** Freeze the current first-person view as a camera (lens a little in front, so your own invisible head isn't in it). */
function holdCurrentView(player) {
  const eye = player.getHeadLocation();
  const r = player.getRotation();
  const f = forward(r.y);
  const loc = { x: eye.x + f.x * 0.6, y: eye.y, z: eye.z + f.z * 0.6 };
  try {
    player.camera.setCamera(CAM_PRESET, { location: loc, rotation: { x: r.x, y: r.y } });
  } catch {
    /* ignore */
  }
}

function countdown(player, then) {
  let n = 3;
  const tick = () => {
    if (!player.isValid) return;
    if (n > 0) {
      try {
        player.onScreenDisplay.setTitle(`§l§f${n}`, { fadeInDuration: 0, stayDuration: 12, fadeOutDuration: 2 });
      } catch {
        /* ignore */
      }
      sfx(player, "click");
      n--;
      system.runTimeout(tick, 14);
    } else {
      try {
        player.onScreenDisplay.clearTitle();
      } catch {
        /* ignore */
      }
      then();
    }
  };
  tick();
}

export function photoMode(player) {
  const fromPeek = isPeeking(player);
  if (!fromPeek && !inCinema(player)) msg(player, "§b§l» Photo Mode §r§7— after the flash, take your screenshot. §fTap the screen§7 to come back.");
  countdown(player, () => {
    if (!inCinema(player)) {
      enterCinema(player, undefined, { fade: false, quiet: true });
      holdCurrentView(player);
    }
    peeking.delete(player.id);
    showGuides(player, false);
    actionbar(player, "");
    hideHud(player, false);
    flash(player);
    setCinemaTap(player, () => exitCinema(player));
  });
}

// =====================================================================================
// Green screen (backdrop)
// =====================================================================================
const backdrops = new Map(); // player.id -> entity

function viewPoint(player) {
  // where the shot is taken from: the camera you're looking through, else your eyes
  if (inCinema(player) || isPeeking(player)) {
    const cam = getSelectedCamera(player);
    if (cam?.isValid) return camState(cam).location;
  }
  return player.getHeadLocation();
}

/** Centre of the scene: your selected NPCs, else NPCs near where you look. */
function sceneCenter(player, from) {
  let npcs = getSelection(player);
  if (!npcs.length) {
    npcs = [...player.dimension.getEntities({ families: [NPC_FAMILY], location: player.location, maxDistance: 24 })];
  }
  if (!npcs.length) {
    const f = forward(player.getRotation().y);
    return { x: from.x + f.x * 4, y: player.location.y, z: from.z + f.z * 4 };
  }
  const c = { x: 0, y: Infinity, z: 0 };
  for (const n of npcs) {
    c.x += n.location.x / npcs.length;
    c.z += n.location.z / npcs.length;
    c.y = Math.min(c.y, n.location.y);
  }
  return c;
}

// ---------- clean set: the blocks around the scene step aside while the backdrop is up ----------
const CLEAR_KEY = "npcstudio:gs_restore"; // world: [{ id, owner, dim, x, y, z }]
const clears = new Map(); // player.id -> record
const CLEAR_MAX = 30; // blocks from the scene centre (a structure is at most 64 wide)
export const cleanSetOn = (player) => player.getDynamicProperty("npcstudio:clean_set") !== false;
export function setCleanSet(player, on) {
  player.setDynamicProperty("npcstudio:clean_set", on);
}
const pendingSets = () => getJson(world, CLEAR_KEY, []);
const savePending = (list) => setJson(world, CLEAR_KEY, list.length ? list : undefined);

function clearSet(player, c, R) {
  const dim = player.dimension;
  const fy = Math.floor(c.y);
  const top = Math.min(fy + 24, (dim.heightRange?.max ?? 320) - 1);
  const min = { x: Math.floor(c.x) - R, y: fy - 1, z: Math.floor(c.z) - R };
  const max = { x: Math.floor(c.x) + R, y: top, z: Math.floor(c.z) + R };
  const id = `npcstudio:gs_${String(player.id).replace(/[^a-z0-9]/gi, "").slice(-12)}`;
  try {
    world.structureManager.delete(id);
  } catch {
    /* none */
  }
  world.structureManager.createFromWorld(id, dim, min, max, { includeBlocks: true, includeEntities: false, saveMode: StructureSaveMode.World });
  const rec = { id, owner: player.id, dim: dim.id, x: min.x, y: min.y, z: min.z };
  savePending([...pendingSets().filter((r) => r.id !== id), rec]); // saved BEFORE anything changes
  for (let y = min.y; y <= max.y; y++) dim.runCommand(`fill ${min.x} ${y} ${min.z} ${max.x} ${y} ${max.z} ${y === min.y ? "barrier" : "air"}`);
  return rec;
}
/** Put the saved blocks back. False if that spot isn't loaded yet (tried again later). */
function restoreSet(rec) {
  try {
    world.structureManager.place(rec.id, world.getDimension(rec.dim), { x: rec.x, y: rec.y, z: rec.z }, { includeEntities: false, includeBlocks: true });
  } catch {
    return false;
  }
  try {
    world.structureManager.delete(rec.id);
  } catch {
    /* gone */
  }
  savePending(pendingSets().filter((r) => r.id !== rec.id));
  return true;
}
/** Anything a crash, a leave or a save-and-quit left cleared: put it back. */
function restoreLeftovers() {
  for (const rec of pendingSets()) if (![...clears.values()].some((c) => c.id === rec.id)) restoreSet(rec);
}
system.runTimeout(restoreLeftovers, 30);
system.runInterval(restoreLeftovers, 200);

export function removeBackdrop(player) {
  const b = backdrops.get(player.id);
  backdrops.delete(player.id);
  try {
    if (b?.isValid) b.remove();
  } catch {
    /* ignore */
  }
  const rec = clears.get(player.id);
  clears.delete(player.id);
  if (rec && !restoreSet(rec)) msg(player, "§eThe blocks around the green screen come back as soon as that spot is loaded again.");
}
/** A player left: their backdrop and cleared blocks go away too. */
export function dropBackdrop(playerId) {
  const b = backdrops.get(playerId);
  backdrops.delete(playerId);
  try {
    if (b?.isValid) b.remove();
  } catch {
    /* ignore */
  }
  const rec = clears.get(playerId);
  clears.delete(playerId);
  if (rec) restoreSet(rec);
}
export function getBackdrop(player) {
  const b = backdrops.get(player.id);
  return b?.isValid ? b : undefined;
}

/** color: 0 green, 1 black, 2 white, 3 blue */
export function placeBackdrop(player, color = 0) {
  removeBackdrop(player);
  const from = viewPoint(player);
  const c = sceneCenter(player, from);
  const dist = Math.hypot(from.x - c.x, from.z - c.z);
  const hasNpcs = player.dimension.getEntities({ families: [NPC_FAMILY], location: c, maxDistance: 24 }).length > 0;
  if (!hasNpcs) msg(player, "§eNo NPCs near your view: the backdrop is up, but spawn or select an NPC for the shot.");
  let size = clamp(Math.ceil(dist * 2 + 12), 16, 200);
  let y = c.y + 0.02; // just above the ground (the ground would show through a floor at its height)
  if (cleanSetOn(player)) {
    // only the NPCs in front of the colour: the blocks around step aside for the shot
    const R = clamp(Math.ceil(dist + 4), 8, CLEAR_MAX);
    if (dist > CLEAR_MAX - 3)
      msg(player, `§eYour camera is ${Math.round(dist)} blocks from the NPCs. Come within ${CLEAR_MAX - 3} for a clean green screen (blocks further out stay).`);
    try {
      clears.set(player.id, clearSet(player, c, R));
      size = 2 * R + 1;
      y = Math.floor(c.y) - 0.05; // the floor sits under the feet now (no more cut feet)
    } catch (e) {
      msg(player, `§eCouldn't clear the blocks there (${e}). The backdrop is up without it.`);
    }
  }
  try {
    const b = player.dimension.spawnEntity(BACKDROP_ID, { x: c.x, y, z: c.z });
    b.setProperty("npcstudio:size", size);
    b.setProperty("npcstudio:color", color);
    b.setDynamicProperty("npcstudio:owner", player.id);
    backdrops.set(player.id, b);
    return b;
  } catch (e) {
    msg(player, `§cCouldn't place the backdrop: ${e}`);
  }
}

safeOn(() => world.afterEvents.entityLoad, (e) => {
  const t = e.entity?.typeId;
  if ((t === BACKDROP_ID || t === DEPTH_SKY_ID) && ![...backdrops.values(), ...[...depthState.values()].map((d) => d.sky)].some((x) => x?.id === e.entity.id)) {
    try {
      e.entity.remove();
    } catch {
      /* ignore */
    }
  }
}, "entityLoad (backdrops)");

// =====================================================================================
// Hide / show
// =====================================================================================
const HIDE_KEY = "npcstudio:hidden_at";

function sceneNpcs(player) {
  return [...player.dimension.getEntities({ families: [NPC_FAMILY], location: player.location, maxDistance: 128 })];
}

export function npcsHidden(player) {
  return !!player.getDynamicProperty("npcstudio:npcs_hidden");
}

/** NPCs are lifted far up out of sight and put back exactly (armor, items and name tags go with them). */
export function setNpcsHidden(player, on) {
  if (on) {
    const list = [];
    for (const n of sceneNpcs(player)) {
      if (n.getDynamicProperty(HIDE_KEY) !== undefined) continue;
      try {
        if (n.getComponent("minecraft:riding")) continue; // in a boat / minecart: leave it
      } catch {
        /* ignore */
      }
      const l = n.location;
      const r = n.getRotation();
      setJson(n, HIDE_KEY, { x: l.x, y: l.y, z: l.z, ry: r.y, dim: n.dimension.id });
      try {
        n.teleport({ x: l.x, y: Math.min(l.y + 220, 318), z: l.z });
        list.push(n.id);
      } catch {
        n.setDynamicProperty(HIDE_KEY, undefined);
      }
    }
    for (const m of player.dimension.getEntities({ tags: [MOB_TAG], location: player.location, maxDistance: 128 })) {
      try {
        m.addEffect("invisibility", 20 * 3600, { amplifier: 0, showParticles: false });
        m.setDynamicProperty("npcstudio:mob_hidden", true);
      } catch {
        /* ignore */
      }
    }
    player.setDynamicProperty("npcstudio:npcs_hidden", true);
  } else {
    showAllHidden(player.dimension);
    player.setDynamicProperty("npcstudio:npcs_hidden", undefined);
  }
}

// ---------- Deactivate NPC (Java's Visibility > Deactivate NPC): one NPC leaves the scene until you bring it back ----------
const DEACT_KEY = "npcstudio:deactivated_at";
export function deactivateNpc(npc) {
  if (!npc?.isValid || npc.getDynamicProperty(DEACT_KEY) !== undefined) return;
  const l = npc.location, r = npc.getRotation();
  setJson(npc, DEACT_KEY, { x: l.x, y: l.y, z: l.z, ry: r.y });
  try {
    npc.teleport({ x: l.x, y: Math.min(l.y + 240, 318), z: l.z }); // same chunk, far out of sight
  } catch {
    npc.setDynamicProperty(DEACT_KEY, undefined);
  }
}
export function reactivateNpc(npc) {
  const at = getJson(npc, DEACT_KEY, undefined);
  if (!at) return;
  try {
    npc.teleport({ x: at.x, y: at.y, z: at.z }, { rotation: { x: 0, y: at.ry } });
  } catch {
    /* ignore */
  }
  npc.setDynamicProperty(DEACT_KEY, undefined);
}
export function deactivatedNear(player) {
  try {
    return player.dimension.getEntities({ families: [NPC_FAMILY], location: player.location, maxDistance: 400 }).filter((n) => n.getDynamicProperty(DEACT_KEY) !== undefined);
  } catch {
    return [];
  }
}

function showAllHidden(dimension) {
  for (const n of dimension.getEntities({ families: [NPC_FAMILY] })) {
    const at = getJson(n, HIDE_KEY, undefined);
    if (!at) continue;
    try {
      n.teleport({ x: at.x, y: at.y, z: at.z }, { rotation: { x: 0, y: at.ry } });
    } catch {
      /* ignore */
    }
    n.setDynamicProperty(HIDE_KEY, undefined);
  }
  for (const m of dimension.getEntities({ tags: [MOB_TAG] })) {
    if (!m.getDynamicProperty("npcstudio:mob_hidden")) continue;
    try {
      m.removeEffect("invisibility");
    } catch {
      /* ignore */
    }
    m.setDynamicProperty("npcstudio:mob_hidden", undefined);
  }
}

export function camerasHidden(player) {
  return !!player.getDynamicProperty("npcstudio:cams_hidden");
}
export function setCamerasHidden(player, on) {
  for (const cam of player.dimension.getEntities({ type: CAMERA_ID })) {
    try {
      cam.setProperty("npcstudio:hidden", on);
      if (on) {
        if (cam.getDynamicProperty("npcstudio:shot_name") === undefined) cam.setDynamicProperty("npcstudio:shot_name", cam.nameTag || "");
        cam.nameTag = "";
      } else {
        const prev = cam.getDynamicProperty("npcstudio:shot_name");
        if (prev !== undefined) cam.nameTag = prev;
        cam.setDynamicProperty("npcstudio:shot_name", undefined);
      }
    } catch {
      /* ignore */
    }
  }
  player.setDynamicProperty("npcstudio:cams_hidden", on ? true : undefined);
}

export function nameTagsHidden(player) {
  return !!player.getDynamicProperty("npcstudio:tags_hidden");
}
export function setNameTagsHidden(player, on) {
  for (const n of sceneNpcs(player)) {
    try {
      if (on) {
        if (n.getDynamicProperty("npcstudio:layer_name") === undefined) n.setDynamicProperty("npcstudio:layer_name", n.nameTag || "");
        n.nameTag = "";
      } else {
        const prev = n.getDynamicProperty("npcstudio:layer_name");
        if (prev !== undefined) n.nameTag = prev;
        n.setDynamicProperty("npcstudio:layer_name", undefined);
      }
    } catch {
      /* ignore */
    }
  }
  player.setDynamicProperty("npcstudio:tags_hidden", on ? true : undefined);
}

export { areOutlinesHidden, setOutlinesHidden };

// =====================================================================================
// Layer Shot
// =====================================================================================
export function layerShot(player, color = 0) {
  if (!player.dimension.getEntities({ families: [NPC_FAMILY], location: player.location, maxDistance: 64 }).length)
    return msg(player, "§cLayer Shot needs NPCs in the scene. Spawn one first (Display > Get started).");
  if (inCinema(player)) return msg(player, "§cLeave the camera view first (tap the screen or /exitcam), then start the Layer Shot.");
  const cam = getSelectedCamera(player);
  const steps = [
    { name: "① Full shot", run: () => {} },
    { name: "② NPCs on " + BACKDROP_COLORS[color].toLowerCase(), run: () => placeBackdrop(player, color) },
    { name: "③ Background only", run: () => {
      removeBackdrop(player);
      setNpcsHidden(player, true);
    } }
  ];
  let i = 0;
  const cleanup = () => {
    removeBackdrop(player);
    if (npcsHidden(player)) setNpcsHidden(player, false);
  };
  msg(player, `§b§l» Layer Shot §r§7— 3 photos from ${cam ? `§f${cam.nameTag}` : "§fyour view"}§7. After each §fflash§7, take a screenshot, then §ftap the screen§7 for the next one.`);
  const shoot = () => {
    steps[i].run();
    hideHud(player, false);
    system.runTimeout(() => flash(player), 4);
  };
  countdown(player, () => {
    enterCinema(player, cleanup, { quiet: true });
    if (cam?.isValid) lookThrough(player, cam, { quiet: true });
    else holdCurrentView(player);
    peeking.delete(player.id);
    showGuides(player, false);
    setCinemaTap(player, () => {
      i++;
      if (i >= steps.length) {
        exitCinema(player);
        msg(player, "§aLayer Shot done: 3 photos that line up perfectly.");
        return;
      }
      shoot();
    });
    system.runTimeout(shoot, 8);
  });
}

// =====================================================================================
// Safety: after a reload, put back anything left hidden and remove stray backdrops
// =====================================================================================
system.runTimeout(() => {
  for (const d of ["overworld", "nether", "the_end"]) {
    try {
      const dim = world.getDimension(d);
      showAllHidden(dim);
      for (const b of dim.getEntities({ type: BACKDROP_ID })) b.remove();
    } catch {
      /* ignore */
    }
  }
}, 35);

// =====================================================================================
// Depth Map mode (a stand-in for Java's DMS shader): with the "NPC Studio Depth Map" resource pack on,
// every texture is white. This mode adds what DMS does with depth:
//   white until Gradient Start, then a straight fade to black over Max Distance (black fog), and a
//   black sky / background (a 512-block black box around your view). Noon + clear weather keep the
//   white even, outlines / name tags / cameras are hidden. Off puts everything back.
// /npcstudio:depth toggles it.
// =====================================================================================
const DEPTH_SKY_ID = "npcstudio:depth_sky";
const DEPTH_RESTORE = "npcstudio:depth_restore";
/** On (re)join: anything a save-and-quit left on (black depth fog, frozen noon, hidden tags / cameras,
 *  a backdrop) goes back to normal. */
export function restoreAfterQuit(player) {
  if (depthOn(player)) return;
  try {
    player.runCommand("fog @s remove npcstudio_depthmap");
  } catch {
    /* none */
  }
  const s = getJson(player, DEPTH_RESTORE, undefined);
  if (s) {
    player.setDynamicProperty(DEPTH_RESTORE, undefined);
    try {
      player.dimension.runCommand(`time set ${s.time}`);
      if (s.cycle) player.dimension.runCommand("gamerule dodaylightcycle true");
    } catch {
      /* ignore */
    }
    if (!s.names) setNameTagsHidden(player, false);
    if (!s.cams) setCamerasHidden(player, false);
    msg(player, "§7NPC Studio: the depth map was still on when you left, so the world is back to normal.");
  }
  if (!backdrops.has(player.id)) {
    try {
      for (const b of player.dimension.getEntities({ type: BACKDROP_ID })) if (b.getDynamicProperty("npcstudio:owner") === player.id) b.remove();
    } catch {
      /* ignore */
    }
  }
}
const depthState = new Map(); // player.id -> { restore, sky, loop }
export const DEPTH_STARTS = [0, 8, 16, 32, 48, 64, 96, 128]; // blocks (DMS "Gradient Start")
export const DEPTH_LENGTHS = [16, 32, 48, 64, 96, 128, 192, 256]; // blocks (DMS "Max. Distance")
export const chunks = (blocks) => `${blocks / 16} ch (${blocks} blocks)`;
export function depthOn(player) {
  return depthState.has(player.id);
}
function depthSetting(player, key, list, def) {
  const v = Number(player.getDynamicProperty(`npcstudio:depth_${key}`) ?? def);
  return list.includes(v) ? v : def;
}
export const depthStart = (player) => depthSetting(player, "start", DEPTH_STARTS, 0);
export const depthLength = (player) => depthSetting(player, "length", DEPTH_LENGTHS, 192); // DMS default: 12 chunks
export function setDepthStart(player, v) {
  player.setDynamicProperty("npcstudio:depth_start", v);
  if (depthOn(player)) depthFog(player, true);
}
export function setDepthLength(player, v) {
  player.setDynamicProperty("npcstudio:depth_length", v);
  if (depthOn(player)) depthFog(player, true);
}
function depthFog(player, on) {
  try {
    player.runCommand("fog @s remove npcstudio_depthmap");
    if (on) player.runCommand(`fog @s push npcstudio:depth_${depthStart(player)}_${depthLength(player)} npcstudio_depthmap`);
  } catch {
    /* ignore */
  }
  // the black sky box ends where the fog is fully black: everything past it is black anyway, and it
  // has to stay inside the render distance (the game doesn't draw anything farther)
  const sky = depthState.get(player.id)?.sky;
  if (on && sky?.isValid) {
    try {
      sky.setProperty("npcstudio:size", Math.min(512, depthStart(player) + depthLength(player) + 1));
    } catch {
      /* ignore */
    }
  }
}
function removeSkies(dim) {
  try {
    for (const e of dim.getEntities({ type: DEPTH_SKY_ID })) e.remove();
  } catch {
    /* ignore */
  }
}
// ---------- ground haze: soft white fog lying on the ground (the milky look of DMS's floor) ----------
// Flat particle layers on the ground around your view; the black depth fog darkens them with distance
// like everything else. Off / Light / Medium / Strong.
export const HAZE_LEVELS = ["Off", "Light", "Medium", "Strong"];
export function hazeLevel(player) {
  const v = Number(player.getDynamicProperty("npcstudio:depth_haze") ?? 2);
  return v >= 0 && v < HAZE_LEVELS.length ? v : 2;
}
export function setHazeLevel(player, v) {
  player.setDynamicProperty("npcstudio:depth_haze", v);
}
const HAZE_RADIUS = 24;
const HAZE_STEP = 4;
function groundY(dim, x, z, fallback) {
  try {
    const b = dim.getTopmostBlock?.({ x, z });
    if (b) return b.y + 1;
  } catch {
    /* unloaded */
  }
  return fallback;
}
function spawnHaze(player) {
  const level = hazeLevel(player);
  if (!level) return;
  const dim = player.dimension;
  const c = viewPoint(player);
  const cx = Math.round(c.x / HAZE_STEP) * HAZE_STEP;
  const cz = Math.round(c.z / HAZE_STEP) * HAZE_STEP;
  for (let dx = -HAZE_RADIUS; dx <= HAZE_RADIUS; dx += HAZE_STEP) {
    for (let dz = -HAZE_RADIUS; dz <= HAZE_RADIUS; dz += HAZE_STEP) {
      if (dx * dx + dz * dz > HAZE_RADIUS * HAZE_RADIUS) continue;
      const x = cx + dx;
      const z = cz + dz;
      const y = groundY(dim, x, z, c.y - 1.6);
      for (const h of [0.15, 0.9]) {
        try {
          dim.spawnParticle(`npcstudio:haze_${level}`, { x: x + 0.5, y: y + h, z: z + 0.5 });
        } catch {
          /* unloaded */
        }
      }
    }
  }
}

export function setDepth(player, on) {
  if (on === depthOn(player)) return;
  const dim = player.dimension;
  const run = (c) => {
    try {
      dim.runCommand(c);
    } catch {
      /* ignore */
    }
  };
  if (on) {
    let time = 6000;
    let cycle = true;
    try {
      time = world.getTimeOfDay();
      cycle = world.gameRules.doDayLightCycle !== false;
    } catch {
      /* ignore */
    }
    const st = { restore: { time, cycle, names: nameTagsHidden(player), cams: camerasHidden(player), outlines: areOutlinesHidden() } };
    depthState.set(player.id, st);
    setJson(player, DEPTH_RESTORE, st.restore); // survives a save-and-quit (see restoreAfterQuit)
    run("gamerule dodaylightcycle false");
    run("time set 6000");
    run("weather clear 999999");
    if (!nameTagsHidden(player)) setNameTagsHidden(player, true);
    if (!camerasHidden(player)) setCamerasHidden(player, true);
    setOutlinesHidden(true);
    depthFog(player, true);
    hideHud(player, true); // hotbar and HUD off like a shader capture (messages stay)
    // black sky: a huge black box that follows your view (camera view included)
    try {
      st.sky = dim.spawnEntity(DEPTH_SKY_ID, viewPoint(player));
      depthFog(player, true);
    } catch (e) {
      console.warn(`[NPC Studio] depth sky: ${e}`);
    }
    let tick = 0;
    st.loop = system.runInterval(() => {
      if (!player.isValid) return;
      if (tick++ % 3 === 0) spawnHaze(player); // every 1.5 s (particles live 2.4 s)
      if (st.sky?.isValid) {
        try {
          st.sky.teleport(viewPoint(player));
        } catch {
          /* ignore */
        }
      }
    }, 10);
    msg(player, "§bDepth map on. §7Needs the §fNPC Studio Depth Map§7 resource pack ON (above NPC Studio). Keep your render distance above Start + Max dist. /npcstudio:depth to leave.");
  } else {
    const st = depthState.get(player.id);
    depthState.delete(player.id);
    if (st.loop !== undefined) system.clearRun(st.loop);
    try {
      st.sky?.remove();
    } catch {
      /* ignore */
    }
    depthFog(player, false);
    if (!inCinema(player)) {
      try {
        player.onScreenDisplay.setHudVisibility(HudVisibility.Reset);
      } catch {
        /* ignore */
      }
    }
    const s = st.restore;
    player.setDynamicProperty(DEPTH_RESTORE, undefined);
    run(`time set ${s.time}`);
    if (s.cycle) run("gamerule dodaylightcycle true");
    if (!s.names) setNameTagsHidden(player, false);
    if (!s.cams) setCamerasHidden(player, false);
    setOutlinesHidden(s.outlines);
    msg(player, "§7Depth map off.");
  }
}
// after a /reload or rejoin no sky box should be left behind
system.runTimeout(() => ["overworld", "nether", "the_end"].forEach((d) => {
  try {
    removeSkies(world.getDimension(d));
  } catch {
    /* ignore */
  }
}), 40);
