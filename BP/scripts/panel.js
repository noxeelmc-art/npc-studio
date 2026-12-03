/**
 * NPC Studio V3.1 — panel.js : the Studio editor (website layout).
 *   Display · Pose · Presets · World · Camera · Layers
 * Opened by the Director's Baton, tapping an NPC, /npcstudio:npc. Checkboxes flip in one tap; sliders and
 * steppers (- / +) change the NPC right away and redraw the panel, so the world stays in view.
 * Copyright (c) 2026 NoxeelMC.
 */
import { RELEASE } from "./version.js";
import { openLiveEditor, hasLiveEditor } from "./liveform.js";
import { CAPE_COUNT, FIRST_CUSTOM_CAPE, FIRST_JAVA_CAPE } from "./capes.js";
import { inCinema } from "./cinema.js";
import { itemStateRow } from "./itemstate.js";
import {
  isSneaking, setSneak, isLiving, setLiving, lookAtPlayer, flip, isOnFire, setOnFire, worldBright, setWorldBright, GAMERULES, ruleOn, setRule
} from "./extras.js";
import { menu, modal, msg, confirm, ICON, getNumInput, setNumInput, NUM_MODES, npcLabel, npcsNear, isLocked, setLocked, setEditorHooks, NPC_FAMILY } from "./core.js";
import { BONES, focusUndo, getRot, setRot, getAnim, setAnim, getAnimFrame, setAnimFrame, isAnimPlaying, setAnimPlaying, ANIM_FRAMES, readPose, applyPose, mirrorPose, pushUndo, undo, redo, historySize } from "./rig.js";
import { pickSkin, setSkin, skinLabel, npcHead, headIcon, pickModel, setModel, isCustomModel, isPlayerShaped, mobOf, pickMob, setMob, animList, animLabel, partLabel } from "./skins.js";
import { openWardrobe, openSlotMenu, getEquip, equipIcon, SLOTS } from "./wardrobe.js";
import { openPoseEditor, openPoseLibrary, openLoopAnims, startGizmo, poseWalkOn, setPoseWalk } from "./poseEditor.js";
import { openAnimator, playAllTimelines, stopAllTimelines } from "./animator.js";
import { openShotsMenu } from "./shots.js";
import { openRideMenu, isMounted } from "./mount.js";
import { openMobToolMenu } from "./mobs.js";
import { openHandbook } from "./handbook.js";
import {
  cloneNpc, savePreset, openSyncMenu, openSpawnMenu, openPresetsMenu, openBulkMenu, openMoveMenu, pickNpc, getLookedAtNPC, setLookAtPlayers, isLooking, bringToMe, lookAtMyView
} from "./npc.js";
import { placeCameraAtView, openCameraPanel, flyCam, allCameras, getSelectedCamera, openLiveCamera, exitView, isViewing } from "./camera.js";
import {
  select, selectMany, clearSelection, getSelection, isBright, setBright, getCape, setCape, capeLabel, capeIcon, isProp, areOutlinesHidden, setOutlinesHidden,
  getOutlineLook, setOutlineLook, THICKNESS, OUTLINE_STYLES, refreshOutline,
  isHurt, setHurt, isFrozen, setFrozen, isSlim, setSlim
} from "./selection.js";
import { poseRows, resetPart, transformRows, trimPage, timeRows, fogRows, setPoseBone, getPoseBone } from "./live.js";
import {
  peek, photoMode, layerShot, placeBackdrop, removeBackdrop, getBackdrop, BACKDROP_COLORS, npcsHidden, setNpcsHidden,
  camerasHidden, setCamerasHidden, nameTagsHidden, setNameTagsHidden, guidesOn, setGuides, guideStyle, setGuideStyle, GUIDE_STYLES,
  depthOn, setDepth, depthStart, depthLength, setDepthStart, setDepthLength, DEPTH_STARTS, DEPTH_LENGTHS, chunks,
  HAZE_LEVELS, hazeLevel, setHazeLevel, cleanSetOn, setCleanSet
} from "./studio.js";
import { openFxMenu, spawnFx, fxPic, fxKind, FX_ID } from "./fx.js";
import {
  PARTS, isPartHidden, setPartHidden, isBodyInvisible, setBodyInvisible, isGlowing, setGlowing, getGlowColor, setGlowColor, glowLabel,
  HURT_LEVELS, getHurtLevel, setHurtLevel, getVariant, setVariant, getOpacity, setOpacity, OPACITY,
  HORSE_ARMOR, hasSaddle, setSaddle, getHorseArmor, setHorseArmor
} from "./look.js";
import { openHologramMenu } from "./holo.js";
import { hasGravity, setGravity } from "./extras.js";
import { deactivateNpc, reactivateNpc, deactivatedNear } from "./studio.js";
import { KEY_MODES, getKeyMode, setKeyMode, keysOn, deviceName } from "./input.js";
import { openPropMenu, openParticleMenu, openCrowdMenu, openScenesMenu, openToolsMenu, openStudioRules, makeCrowd, CROWD_DEFAULTS } from "./props.js";

export const TABS = ["Display", "Pose", "Presets", "World", "Camera", "Layers"];
const lastTab = new Map(); // player.id -> tab

/** The NPC the editor works on: your selection, else the one you look at. */
function currentNpc(player) {
  const sel = getSelection(player);
  if (sel.length) return sel[0];
  const looked = getLookedAtNPC(player);
  if (looked) select(player, looked);
  return looked;
}

// ---------- the parts every editor screen shares: tabs, NPC heads, bottom tools ----------
setEditorHooks({
  grid: (player) => guideStyle(player),
  // camera view, Preview, Photo Mode and Depth map hide the HUD themselves: leave it to them
  hudBusy: (player) => inCinema(player) || depthOn(player),
  tabs: (player) => ({ names: TABS, active: lastTab.get(player.id) ?? 0, onTab: (i) => openStudio(player, i) }),
  rail: (player) => {
    const cur = getSelection(player)[0];
    const near = npcsNear(player, 48)
      .filter((n) => n.id !== cur?.id)
      .sort((a, b) => dist(player, a) - dist(player, b))
      .slice(0, cur ? 16 : 17);
    const list = cur?.isValid ? [cur, ...near] : near;
    // Spawn sits first so it never moves when the list grows; the rail scrolls
    const slots = [{ label: "Spawn", icon: ICON("plus"), fn: () => openSpawnMenu(player, () => openStudio(player)) }];
    for (const n of list) slots.push({
      label: (n.id === cur?.id ? "§b" : "") + npcLabel(n),
      icon: npcHead(n),
      fn: () => {
        select(player, n);
        openStudio(player, lastTab.get(player.id) === 1 ? 1 : 0);
      }
    });
    // cameras share the strip, like in the Java editor
    const selCam = getSelectedCamera(player);
    for (const c of allCameras(player).slice(0, 6)) slots.push({
      label: (selCam?.id === c.id ? "§b" : "") + (c.nameTag || "Camera"),
      icon: ICON("camera"),
      fn: () => openCameraPanel(player, c)
    });
    return slots;
  },
  bar: (player) => {
    const npc = () => getSelection(player)[0];
    const need = (fn) => () => {
      const n = npc();
      if (!n?.isValid) return msg(player, "§cSelect an NPC first (tap one with the Baton, or a head on the right).");
      fn(n);
    };
    return [
      { label: "Pose Mode", icon: ICON("gizmo"), fn: need((n) => startGizmo(player, n, () => openStudio(player, 1))) },
      { label: "Place Camera", icon: ICON("camera"), fn: () => placeCameraAtView(player) },
      { label: "Preview", icon: ICON("monitor"), fn: () => peek(player) },
      { label: "Photo Mode", icon: ICON("photo"), fn: () => photoMode(player) },
      { label: "Undo", icon: ICON("undo"), fn: need((n) => (undo(n), openStudio(player))) },
      { label: "Redo", icon: ICON("redo"), fn: need((n) => (redo(n), openStudio(player))) },
      { label: "Save", icon: ICON("save"), fn: need((n) => savePrompt(player, n)) },
      { label: "Delete", icon: ICON("delete"), fn: need((n) => deleteNpc(player, n, () => openStudio(player))) }
    ];
  }
});

const dist = (p, n) => Math.hypot(n.location.x - p.location.x, n.location.z - p.location.z);

export function openStudio(player, tab) {
  if (tab === undefined) tab = lastTab.get(player.id) ?? 0;
  lastTab.set(player.id, tab);
  const npc = currentNpc(player);
  if (npc) {
    refreshOutline(npc);
    focusUndo(npc); // its changes become undo steps
  }
  const self = () => openStudio(player, tab);
  const sel = getSelection(player).length;
  const body = npc
    ? `§7Editing §f${npcLabel(npc)}${sel > 1 ? `§7 +${sel - 1} more` : ""}${isLocked(npc) ? " §c(locked)" : ""}`
    : "§7No NPC selected. Tap an NPC with the Baton, or a head on the right.";
  const bodyV = `${body} §8NPC Studio ${RELEASE}`;
  const m = menu("NPC Studio", bodyV).reopen(self);
  if (npc && isLocked(npc) && (tab === 0 || tab === 1)) {
    m.btn("Unlock This NPC", ICON("lock"), () => {
      setLocked(npc, false);
      self();
    });
    return m.show(player);
  }
  if (npc && hasLiveEditor() && tab !== 2) {
    // one form that stays open: every tap changes the NPC at once, no reload (liveform.js)
    m.btn("Live Editor §8(no reload)", ICON("sliders"), () => openLive(player, npc, LIVE_TAB[tab]));
    if (tab === 0) m.toggle("Baton opens Live Editor", liveFirst(player), () => (player.setDynamicProperty("npcstudio:live_first", !liveFirst(player)), self()));
  }
  if (npc && (tab === 0 || tab === 1) && !isProp(npc)) {
    // the two quick ones from V2, always at the top (Display and Pose)
    m.btn("Come To Me", ICON("spawn"), () => (bringToMe(npc, player), self()));
    m.btn("Look Where I Look", ICON("eye"), () => (pushUndo(npc), lookAtMyView(npc, player), self()));
  }
  [displayTab, poseTab, presetsTab, worldTab, cameraTab, layersTab][tab](player, m, npc, self);
  m.show(player);
}

const LIVE_TAB = [0, 1, 0, 2, 3, 4]; // Studio tab -> Live Editor tab
const liveFirst = (player) => !!player.getDynamicProperty("npcstudio:live_first");
/** Live Editor; when it closes, go where the player asked (panel, Pose Mode, camera, preview) or stop. */
export function openLive(player, npc, tab = 0) {
  const ok = openLiveEditor(player, npc, (after) => {
    if (after === "panel") openStudio(player, 0);
    else if (after === "gizmo" && npc.isValid) startGizmo(player, npc, () => openLive(player, npc, 1));
    else if (after === "camera") placeCameraAtView(player);
    else if (after === "peek") peek(player);
  }, tab);
  if (!ok) {
    msg(player, "§eThis game version has no live forms. Opening the panel.");
    openStudio(player, 0);
  }
}

/** Opening on an NPC (Baton tap): select it and show Display (or Pose if you were posing). */
export function openStudioFor(player, npc) {
  select(player, npc);
  const t = lastTab.get(player.id);
  if (liveFirst(player) && hasLiveEditor()) return openLive(player, npc, t === 1 ? 1 : 0);
  openStudio(player, t === 1 ? 1 : 0);
}

function pickAndSelect(player, back) {
  pickNpc(player, "Pick an NPC", (n) => {
    select(player, n);
    back();
  }, back);
}

function noNpc(m, player, self) {
  m.section("start", "Get started", ICON("spawn"));
  m.btn("Spawn NPC", ICON("spawn"), () => openSpawnMenu(player, self));
  m.btn("Pick An NPC", ICON("manage"), () => pickAndSelect(player, self));
  m.btn("Handbook", ICON("debug"), () => openHandbook(player, self));
}

function savePrompt(player, npc) {
  modal("Save Preset").text("n", "Preset name", "knight_guard").show(player, ({ n }) => {
    n = String(n ?? "").trim().slice(0, 40);
    if (!npc.isValid) msg(player, "§cThat NPC is gone (deleted or unloaded), nothing saved.");
    else if (n) savePreset(player, npc, n);
    openStudio(player);
  }, () => openStudio(player));
}

function deleteNpc(player, npc, back) {
  confirm(player, "Delete?", `Delete ${npcLabel(npc)}? This can't be undone.`, "Delete", () => {
    npc.remove();
    msg(player, "§aDeleted.");
    back();
  }, back);
}

// =====================================================================================
// Display
// =====================================================================================
/** Cloak picker: cape pictures, 3 per row (studio, your pack, Minecraft capes). */
function pickCape(player, npc, back) {
  const now = getCape(npc);
  const tile = (c) => ({ label: String(c), icon: capeIcon(c), on: c === now, fn: () => (setCape(npc, c), back()) });
  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  const m = menu("Choose Cloak", "§7Your capes come from your own pack (Pack Builder website > Capes).");
  m.section("studio", "Studio capes", ICON("cape")).tiles(range(1, 8).map(tile));
  m.section("java", "Minecraft capes", ICON("cape")).tiles(range(FIRST_JAVA_CAPE, CAPE_COUNT - 1).map(tile));
  m.section("mine", "Your capes", ICON("cape")).tiles(range(FIRST_CUSTOM_CAPE, FIRST_JAVA_CAPE - 1).map(tile));
  m.btn("No cloak", ICON("clear"), () => (setCape(npc, 0), back()));
  m.back(back);
  m.show(player);
}

function displayTab(player, m, npc, self) {
  if (!npc) return noNpc(m, player, self);
  if (isProp(npc)) {
    m.section("prop", "Prop", ICON("prop"));
    transformRows(m, npc);
    m.btn("Turn The Prop", ICON("turn"), () => (setPoseBone(player, "right_arm"), openStudio(player, 1)));
    m.btn("Move / Turn", ICON("move"), () => openMoveMenu(player, npc, self));
    m.btn("Clone", ICON("clone"), () => (cloneNpc(player, npc), self()));
    return;
  }
  // Same order and names as the Java editor's Display tab: Model Settings, Inventory, Transform,
  // Modifiers, Duplicate (then our extras: Body Parts, Outline, More)
  const slim = isSlim(npc);
  const anim = getAnim(npc);
  const cape = getCape(npc);
  const slimTo = (v) => () => setSlim(npc, v);
  m.section("model", "Model Settings", ICON("skin"));
  const skinIdx = Number(npc.getProperty("npcstudio:skin_index") ?? 0);
  const model = !isPlayerShaped(npc); // custom 3D model or a mob: no cape, no slim arms
  const mob = mobOf(npc);
  // Java's Model row: the Steve / Alex faces (picture only, no name over it) and Mobs
  m.trio("Model", [
    { text: " ", icon: headIcon(0), on: !model && !slim, fn: () => (model ? setMob(npc, -1) : 0, setSlim(npc, false)), stay: true },
    { text: " ", icon: headIcon(1), on: !model && slim, fn: () => (model ? setMob(npc, -1) : 0, setSlim(npc, true)), stay: true },
    { text: "Mobs", on: !!mob, fn: () => pickMob(player, "Turn Into A Mob", (n) => (setMob(npc, n), self()), self) }
  ]);
  // a mob gets its own panel: only what a mob can do (no skin, cloak, sneak, body parts, outline)
  const biped = !mob || mob.parts?.right_arm === "Right arm";
  if (!mob)
    m.field("Skin", model ? "-" : skinLabel(skinIdx), npcHead(npc), () =>
      pickSkin(player, "Choose Skin", (i) => (setSkin(npc, i), self()), self),
      model ? undefined : () => setSkin(npc, 0)
    );
  else m.field("Mob", mob.name, headIcon(skinIdx), () => pickMob(player, "Turn Into A Mob", (n) => (setMob(npc, n), self()), self), () => setMob(npc, -1));
  // Java's mob variants: Minecraft's other textures for the same mob (wolf types, horse colours...)
  if (mob?.variants) {
    const n = mob.variants.length, v = Math.min(getVariant(npc), n - 1);
    m.cycle("Variant", mob.variants[v], (d) => setVariant(npc, (v + d + n) % n));
  }
  if (!model) m.field("Cloak", capeLabel(cape), cape ? capeIcon(cape) : ICON("cape"), () => pickCape(player, npc, self), cape ? () => setCape(npc, 0) : undefined);
  m.field("Nametag", npc.getDynamicProperty("npcstudio:real_name") !== undefined ? "Hidden" : npcLabel(npc), ICON("nametag"), () => openNameTag(player, npc, self));
  if (!model) m.toggle("Sneak", isSneaking(npc), () => (setSneak(npc, !isSneaking(npc)), self()));
  m.toggle("Living", isLiving(npc), () => (setLiving(npc, !isLiving(npc)), self()));
  m.field("Animation", animLabel(npc, anim), ICON("animate"), () => openLoopAnims(player, npc, self), anim ? () => setAnim(npc, 0) : undefined);
  // V4.37 (thumbnails): every animation stands still on the frame you pick; Play makes it move
  if (anim) {
    const own = animList(npc).find((a) => a.value === anim && a.own);
    const frames = own ? Math.max(1, Math.round(own.len * 20)) : ANIM_FRAMES;
    const playing = isAnimPlaying(npc);
    m.toggle("Play", playing, () => (setAnimPlaying(npc, !playing), self()));
    if (!playing) m.slider("Frame", Math.min(getAnimFrame(npc), frames), { min: 0, max: frames, step: 1 }, (v) => setAnimFrame(npc, v));
  }
  // custom 3D models from the player's own pack (Pack Builder website > Models)
  if (!mob) m.field("Custom", isCustomModel(npc) ? skinLabel(skinIdx) : "None", isCustomModel(npc) ? headIcon(skinIdx) : ICON("prop"), () =>
    pickModel(player, (n) => (setModel(npc, n), self()), self),
    isCustomModel(npc) ? () => setModel(npc, 0) : undefined
  );

  if (mob?.saddle || mob?.armor) {
    // V4.37 rideable mobs: their own inventory, like Minecraft's horse screen
    m.section("inv", "Inventory", ICON("equip"));
    if (mob.saddle) m.toggle("Saddle", hasSaddle(npc), () => (setSaddle(npc, !hasSaddle(npc)), self()));
    if (mob.armor) {
      const a = getHorseArmor(npc);
      m.cycle("Horse Armor", HORSE_ARMOR[a], (d) => setHorseArmor(npc, (a + d + HORSE_ARMOR.length) % HORSE_ARMOR.length));
    }
  }
  if (biped) {
    // animals can't hold or wear anything: no Inventory for them
    m.section("inv", "Inventory", ICON("equip"));
    const slot = (def) => ({ label: def.key, icon: equipIcon(npc, def.key), on: !!getEquip(npc, def.key), fn: () => openSlotMenu(player, npc, def.key, self) });
    m.tiles(SLOTS.map(slot), "Slots");
    itemStateRow(m, npc); // bow pull, crossbow charge, trident raise, shield block...
    m.btn("Wardrobe", ICON("equip"), () => openWardrobe(player, npc, self));
    if (!mob) m.btn("Trim Studio", ICON("trim"), () => trimPage(player, npc, self));
  }

  m.section("tr", "Transform", ICON("move"));
  const at = npc.location;
  // Manual mode (Pose › Tap a number): type X Y Z; Motion: the move menu
  const move = () => (getNumInput(player) === 1 ? typePosition(player, npc, self) : openMoveMenu(player, npc, self));
  m.trio("Position", [at.x, at.y, at.z].map((v) => ({ text: (Math.round(v * 100) / 100).toFixed(2), fn: move })));
  transformRows(m, npc);
  m.trio("Look At", [
    { text: "Look At", fn: () => lookAtPlayer(npc, player), stay: true },
    { text: "Head Look", on: isLooking(npc), fn: () => setLookAtPlayers(npc, !isLooking(npc)), stay: true },
    { text: "Flip", fn: () => flip(npc), stay: true }
  ]);

  m.section("fx", "Modifiers", ICON("tools"));
  // Java's Opacity: see-through NPC (held items and armor stay solid)
  m.cycle("Opacity", `${OPACITY[getOpacity(npc)]}%`, (d) => setOpacity(npc, (getOpacity(npc) + d + 4) % 4));
  m.toggle("Hit Overlay", isHurt(npc), () => (setHurt(npc, !isHurt(npc)), self()));
  if (isHurt(npc)) m.cycle("Strength", HURT_LEVELS[getHurtLevel(npc)], (d) => setHurtLevel(npc, (getHurtLevel(npc) + d + 4) % 4));
  if (!model) {
    // Java's Glowing: the outline in a team colour, for everyone, also while filming
    m.toggle("Glowing", isGlowing(npc), () => (setGlowing(npc, !isGlowing(npc)), self()));
    if (isGlowing(npc)) m.cycle("Glow Colour", glowLabel(getGlowColor(npc)), (d) => setGlowColor(npc, getGlowColor(npc) + d));
  }
  m.toggle("On Fire", isOnFire(npc), () => (setOnFire(npc, !isOnFire(npc)), self()));
  m.toggle("Frozen", isFrozen(npc), () => (setFrozen(npc, !isFrozen(npc)), self()));
  m.toggle("Bright", isBright(npc), () => (setBright(npc, !isBright(npc)), self()));
  m.toggle("Gravity", hasGravity(npc), () => (setGravity(npc, !hasGravity(npc)), self()));
  m.trio("Visibility", [{ text: "Deactivate NPC", fn: () => (deactivateNpc(npc), msg(player, "§7NPC deactivated (gone from the scene). Bring it back in Presets > Deactivated."), openStudio(player, 0)) }]);
  if (!model) {
    // Java's hidden parts / "invisible, keep gear": armor, items and the cloak stay
    m.section("parts", "Body Parts", ICON("eye"));
    m.toggle("Invisible (keep gear)", isBodyInvisible(npc), () => (setBodyInvisible(npc, !isBodyInvisible(npc)), self()));
    PARTS.forEach((p, i) => m.toggle(`Show ${p.label}`, !isPartHidden(npc, i), () => (setPartHidden(npc, i, !isPartHidden(npc, i)), self())));
  }

  duplicateRows(player, m, npc);

  if (!model) {
    const look = getOutlineLook();
    m.section("ol", "Outline", ICON("outline"));
    m.toggle("Show outline", !areOutlinesHidden(), () => (setOutlinesHidden(!areOutlinesHidden()), self()));
    m.choices("Thickness", THICKNESS, look.thick, (i) => setOutlineLook({ thick: i }));
    m.choices("Style", OUTLINE_STYLES, look.style, (i) => setOutlineLook({ style: i }));
  }

  m.section("more", "More", ICON("manage"));
  m.btn("Animator", ICON("record"), () => openAnimator(player, npc, self));
  m.btn(isMounted(npc) ? "§bRiding" : "Ride A Mob", ICON("ride"), () => openRideMenu(player, npc, self));
  m.btn("Cine Shot", ICON("film"), () => openShotsMenu(player, self, npc));
  m.btn("Clone", ICON("clone"), () => (cloneNpc(player, npc), self()));
  // Java's "Sync to primary": every other selected NPC takes on this one's skin, pose, gear...
  const others = getSelection(player).filter((n) => n.id !== npc.id);
  if (others.length) m.btn(`Sync ${others.length} Selected To This NPC`, ICON("crowd"), () => openSyncMenu(player, npc, others, self));
  m.btn("Lock", ICON("lock"), () => {
    setLocked(npc, true);
    msg(player, "§aLocked.");
    self();
  });
}

// Java's Duplicate section, right in the Display tab: shape, count, spacing, noise, ground rules, Make
const crowdOpts = new Map(); // player.id -> settings
const SHAPES = [["Line", 1], ["Square", 0], ["Circle", 2]];
const POSE_MIX = ["Same pose", "Random Basic", "Random Action", "Random Emotes", "Random Bendy", "Random any"];
function duplicateRows(player, m, npc) {
  let o = crowdOpts.get(player.id);
  if (!o) crowdOpts.set(player.id, (o = { ...CROWD_DEFAULTS }));
  m.section("dup", "Duplicate", ICON("crowd"));
  m.choices("Shape", SHAPES.map((x) => x[0]), Math.max(0, SHAPES.findIndex((x) => x[1] === (o.layout === 3 ? 2 : o.layout))), (i) => (o.layout = SHAPES[i][1]));
  m.slider("Count", o.count, { min: 1, max: 100, step: 1 }, (v) => (o.count = v));
  m.slider("Spacing", o.gap / 10, { min: 0.8, max: 6, step: 0.2 }, (v) => (o.gap = Math.round(v * 10)));
  if (o.layout === 2) m.slider("Rings", o.rings, { min: 1, max: 5, step: 1 }, (v) => (o.rings = v));
  m.slider("Noise: turn", o.turn, { min: 0, max: 180, step: 5, unit: "°" }, (v) => (o.turn = v));
  m.slider("Noise: size", o.size, { min: 0, max: 30, step: 1, unit: "%" }, (v) => (o.size = v));
  m.cycle("Poses", POSE_MIX[o.poses], (d) => (o.poses = (o.poses + d + POSE_MIX.length) % POSE_MIX.length));
  const mob = mobOf(npc);
  m.choices("Source", ["Primary", mob?.variants ? "Variants" : "Random Skins"], o.looks ? 1 : 0, (i) => (o.looks = i));
  m.toggle("Ground Snap", o.ground, () => ((o.ground = !o.ground), openStudio(player, 0)));
  m.toggle("No Inside Blocks", o.free, () => ((o.free = !o.free), openStudio(player, 0)));
  m.toggle("Avoid Water & Lava", o.dry, () => ((o.dry = !o.dry), openStudio(player, 0)));
  m.toggle("Clear Plants", o.plants, () => ((o.plants = !o.plants), openStudio(player, 0)));
  m.btn(`Make ${o.count} NPC${o.count === 1 ? "" : "s"}`, ICON("crowd"), () => {
    if (o.count > 40)
      return confirm(player, "Lots of NPCs", `${o.count} NPCs can slow the game down on phones. Make them anyway?`, "Make them", () => (makeCrowd(player, npc, o), openStudio(player, 0)), () => openStudio(player, 0));
    makeCrowd(player, npc, o);
    openStudio(player, 0);
  });
}

const TAG_COLORS = [["White", "§f"], ["Cyan", "§b"], ["Gold", "§6"], ["Red", "§c"], ["Green", "§a"], ["Purple", "§d"], ["Yellow", "§e"], ["Grey", "§7"], ["Blue", "§9"]];
function plainName(npc) {
  return String(npc.getDynamicProperty("npcstudio:real_name") ?? npc.nameTag ?? "").replace(/§./g, "");
}
function openNameTag(player, npc, back) {
  const hidden = npc.getDynamicProperty("npcstudio:real_name") !== undefined;
  menu("Name Tag", `§7Now: §f${hidden ? "(hidden) " : ""}${plainName(npc)}`)
    .btn("Rename + Colour", ICON("rename"), () =>
      modal("Name Tag")
        .text("n", "Name", "Knight", plainName(npc))
        .dropdown("c", "Colour", TAG_COLORS.map((c) => c[0]), 0)
        .toggle("b", "Bold", false)
        .show(player, (v) => {
          const name = String(v.n ?? "").trim();
          if (name) {
            const full = `${TAG_COLORS[v.c][1]}${v.b ? "§l" : ""}${name}`;
            if (hidden) npc.setDynamicProperty("npcstudio:real_name", full);
            else npc.nameTag = full;
          }
          back();
        }, back)
    )
    .toggle("Hide name", hidden, () => {
      if (hidden) {
        npc.nameTag = String(npc.getDynamicProperty("npcstudio:real_name"));
        npc.setDynamicProperty("npcstudio:real_name", undefined);
      } else {
        npc.setDynamicProperty("npcstudio:real_name", npc.nameTag || "");
        npc.nameTag = "";
      }
      back();
    })
    .back(back)
    .show(player);
}

// =====================================================================================
// Pose
// =====================================================================================
function poseTab(player, m, npc, self) {
  if (!npc) return noNpc(m, player, self);
  const h = historySize(npc);
  // Java's outliner: every part on its own row: edit it, show / hide it
  m.section("outl", "Outliner", ICON("pose_manual"));
  const editing = getPoseBone(player);
  const shaped = isPlayerShaped(npc);
  for (const b of BONES) {
    const pi = PARTS.findIndex((p) => p.key === b.key);
    const items = [{ text: editing === b.key ? "Editing" : "Edit", on: editing === b.key, fn: () => setPoseBone(player, b.key), stay: true }];
    if (shaped && pi >= 0) items.push({ text: isPartHidden(npc, pi) ? "Hidden" : "Shown", on: !isPartHidden(npc, pi), fn: () => setPartHidden(npc, pi, !isPartHidden(npc, pi)), stay: true });
    m.trio(partLabel(npc, b.key, b.label), items);
  }
  m.section("ptr", "Transform", ICON("sliders"));
  m.trio(" ", [
    { text: "Mirror", fn: () => (pushUndo(npc), applyPose(npc, mirrorPose(readPose(npc)))), stay: true },
    { text: "Invert", fn: () => {
      // Java's Invert: the selected part turns the opposite way
      const k = getPoseBone(player);
      pushUndo(npc);
      setRot(npc, k, /** @type {[number, number, number]} */ (getRot(npc, k).map((v) => -v)));
    }, stay: true }
  ]);
  poseRows(m, player, npc, false); // pick a part in the outliner, its sliders right below (like Java)
  m.btn("Reset This Part", ICON("clear_x"), () => (resetPart(player, npc), self()));
  m.section("tools", "Pose tools", ICON("gizmo"));
  m.toggle("Walk in Pose Mode", poseWalkOn(player), () => (setPoseWalk(player, !poseWalkOn(player)), self()));
  m.btn("Pose Mode", ICON("gizmo"), () => startGizmo(player, npc, () => openStudio(player, 1)));
  if (isPlayerShaped(npc)) m.btn("Pose Library", ICON("pose_preset"), () => openPoseLibrary(player, npc, self));
  m.btn(`Undo (${h.undo})`, ICON("undo"), () => (undo(npc), self()));
  m.btn(`Redo (${h.redo})`, ICON("redo"), () => (redo(npc), self()));
  m.btn("Mirror", ICON("mirror"), () => {
    pushUndo(npc);
    applyPose(npc, mirrorPose(readPose(npc)));
    self();
  });
  m.btn("Reset Pose", ICON("clear_x"), () => {
    pushUndo(npc);
    applyPose(npc, {});
    self();
  });
  m.section("adv", "More", ICON("pose_manual"));
  m.btn("Saved Poses", ICON("pose_manual"), () => openPoseEditor(player, npc, self));
}

// =====================================================================================
// Presets
// =====================================================================================
function presetsTab(player, m, npc, self) {
  m.section("saved", "Presets", ICON("preset"));
  m.btn("NPC Presets", ICON("preset"), () => openPresetsMenu(player, self));
  if (npc) m.btn("Save Preset", ICON("save"), () => savePrompt(player, npc));
  m.btn("Scene Presets", ICON("scene"), () => openScenesMenu(player, self));
  m.section("dup", "Duplicate", ICON("crowd"));
  if (npc) m.btn("Make A Crowd", ICON("crowd"), () => openCrowdMenu(player, npc, self));
  m.btn("Select Nearby", ICON("outline"), () => {
    const list = npcsNear(player, 24);
    selectMany(player, list);
    msg(player, `§b${list.length} NPCs selected.`);
    self();
  });
  if (getSelection(player).length) m.btn("Deselect", ICON("clear"), () => (clearSelection(player), self()));
  m.btn("Bulk Tools", ICON("bulkequip"), () => openBulkMenu(player, self));
  m.section("props", "Props", ICON("prop"));
  m.btn("Block Props", ICON("prop"), () => openPropMenu(player, self));
  m.btn("FX Lab", ICON("fxlab"), () => openFxMenu(player, self));
  m.btn("Holograms", ICON("holo"), () => openHologramMenu(player, self));
  const off = deactivatedNear(player);
  if (off.length) {
    m.section("deact", `Deactivated (${off.length})`, ICON("eye"));
    for (const n of off.slice(0, 12)) m.btn(`Bring Back ${npcLabel(n)}`, npcHead(n), () => (reactivateNpc(n), self()));
  }
  m.btn("Particles", ICON("particle"), () => openParticleMenu(player, self, { spawnFx, fxPic, fxKind, FX_ID }));
  m.btn("Mob Props", "textures/items/npcstudio_mob_tool", () => openMobToolMenu(player, self));
  m.section("tools", "Tools", ICON("tools"));
  m.btn("Studio Tools", ICON("tools"), () => openToolsMenu(player, self));
  m.btn("Handbook", ICON("debug"), () => openHandbook(player, self));
}

// =====================================================================================
// World
// =====================================================================================
function keyHelp(player, back) {
  menu("Keybinds", [
    `§7Now: §f${deviceName(player)} §7· keybinds §f${keysOn(player) ? "§aon" : "§7off"}`,
    "",
    "§bEverywhere§f: the Baton opens the panel · tap a number in the panel, then turn your view to change it (§fA / D§7 on PC§f)",
    "§bGizmo§f: §e1-9§f pick the tools (Select, Move, Rotate, Scale, Axis, Snap, Undo, Options, Done)",
    "  §6Move§f: §eW S A D§f · §eSpace§f up · §eShift§f down",
    "  §bRotate§f: §eA D§f turn · §eW S§f tilt · §eSpace Shift§f roll · elbows / knees: §eW S§f bend",
    "  §dScale§f: §eW§f bigger · §eS§f smaller",
    "§bLook slider§f: §eA D§f change · §eShift§f done · §eSpace§f undo",
    "",
    "§7Phones and controllers don't need any of this: everything works with taps and your view. Keybinds only add shortcuts."
  ].join("\n")).back(back).show(player);
}

function worldTab(player, m, npc, self) {
  const run = (cmd) => () => {
    try {
      player.dimension.runCommand(cmd);
    } catch {
      /* ignore */
    }
    self();
  };
  // Controls: phones use taps and the view; PC players can add keyboard shortcuts (input.js)
  m.section("ctl", "Controls", ICON("tools"));
  m.field("Playing on", deviceName(player), ICON("tools"), self);
  m.cycle("PC keybinds", KEY_MODES[getKeyMode(player)], (d) => setKeyMode(player, (getKeyMode(player) + d + 3) % 3));
  m.btn("Keybind Help", ICON("debug"), () => keyHelp(player, self));
  m.choices("Tap a number", NUM_MODES.map((x) => x.split(" ")[0]), getNumInput(player), (i) => setNumInput(player, i));
  m.toggle("Baton opens Live Editor", !!player.getDynamicProperty("npcstudio:live_first"), () => (player.setDynamicProperty("npcstudio:live_first", !player.getDynamicProperty("npcstudio:live_first")), self()));
  m.section("time", "Time and weather", ICON("day"));
  timeRows(m, player, self);
  m.btn("Sunrise", ICON("sunset"), run("time set 23000"));
  m.btn("Noon", ICON("day"), run("time set 6000"));
  m.btn("Sunset", ICON("sunset"), run("time set 12000"));
  m.btn("Night", ICON("night"), run("time set 18000"));
  m.section("rules", "Gamerules", ICON("rules"));
  for (const [label, name] of GAMERULES) m.toggle(label, ruleOn(name), () => (setRule(player, name, !ruleOn(name)), self()));
  m.section("light", "Lighting", ICON("bright"));
  m.toggle("World Bright", worldBright(player), () => (setWorldBright(player, !worldBright(player)), self()));
  if (npc) m.toggle("NPC Bright", isBright(npc), () => (setBright(npc, !isBright(npc)), self()));
  m.section("fog", "Depth fog", ICON("fog"));
  fogRows(m, player, self);
  m.section("scene", "Scene", ICON("rules"));
  m.btn("World Rules", ICON("rules"), () => openStudioRules(player, self));
  m.btn("Play All", ICON("play"), () => (playAllTimelines(player), self()));
  m.btn("Stop All", ICON("clear_x"), () => (stopAllTimelines(player), self()));
}

// =====================================================================================
// Camera
// =====================================================================================
function cameraTab(player, m, npc, self) {
  const sel = getSelectedCamera(player);
  m.section("fly", "Camera", ICON("camera"));
  if (isViewing(player)) m.btn("Exit Camera View", ICON("exit"), () => exitView(player));
  m.btn("Fly Cam", ICON("flycam"), () => flyCam(player, "camera"));
  m.btn("Fly Cam Path", ICON("waypoint"), () => flyCam(player, "path"));
  m.btn("Place Camera", ICON("plus"), () => placeCameraAtView(player));
  m.btn("Preview", ICON("monitor"), () => peek(player));
  m.choices("Guide", GUIDE_STYLES, guideStyle(player), (i) => setGuideStyle(player, i));
  if (sel) m.field("Lens", `${sel.nameTag || "Camera"}`, ICON("fov"), () => openLiveCamera(player, sel, self));
  m.btn("Cine Shots", ICON("film"), () => openShotsMenu(player, self));
  const cams = allCameras(player).slice(0, 30);
  if (cams.length) {
    m.section("list", "Cameras", ICON("camera"));
    for (const c of cams) {
      const name = c.getDynamicProperty("npcstudio:shot_name") || c.nameTag || "Camera";
      m.btn(sel?.id === c.id ? `§b${name}` : name, ICON("camera"), () => openCameraPanel(player, c));
    }
  }
}

// =====================================================================================
// Layers
// =====================================================================================
function layersTab(player, m, npc, self) {
  m.section("show", "Show", ICON("eye"));
  m.toggle("NPCs", !npcsHidden(player), () => (setNpcsHidden(player, !npcsHidden(player)), self()));
  m.toggle("Cameras", !camerasHidden(player), () => (setCamerasHidden(player, !camerasHidden(player)), self()));
  m.toggle("Outline", !areOutlinesHidden(), () => (setOutlinesHidden(!areOutlinesHidden()), self()));
  m.toggle("Name tags", !nameTagsHidden(player), () => (setNameTagsHidden(player, !nameTagsHidden(player)), self()));
  m.toggle("Grid", guidesOn(player), () => (setGuides(player, !guidesOn(player)), self()));
  m.section("depth", "Depth map", ICON("fog"));
  m.toggle("Depth map", depthOn(player), () => (setDepth(player, !depthOn(player)), self()));
  // the two settings of the DMS shader, in chunks like DMS
  const step = (list, cur, d) => list[Math.max(0, Math.min(list.length - 1, list.indexOf(cur) + d))];
  m.cycle("Start", chunks(depthStart(player)), (d) => setDepthStart(player, step(DEPTH_STARTS, depthStart(player), d)));
  m.cycle("Max dist.", chunks(depthLength(player)), (d) => setDepthLength(player, step(DEPTH_LENGTHS, depthLength(player), d)));
  m.cycle("Ground fog", HAZE_LEVELS[hazeLevel(player)], (d) => setHazeLevel(player, Math.max(0, Math.min(HAZE_LEVELS.length - 1, hazeLevel(player) + d))));
  const bd = getBackdrop(player);
  const cur = bd ? bd.getProperty("npcstudio:color") : -1;
  m.section("bd", "Backdrop", ICON("backdrop"));
  // Java's green screen shows only the NPCs: the blocks around step aside and come back after
  m.toggle("Only NPCs (blocks come back after)", cleanSetOn(player), () => (setCleanSet(player, !cleanSetOn(player)), self()));
  BACKDROP_COLORS.forEach((name, i) =>
    m.toggle(name, cur === i, () => {
      if (cur === i) removeBackdrop(player);
      else placeBackdrop(player, i);
      self();
    })
  );
  m.section("photo", "Photo", ICON("photo"));
  m.btn("Layer Shot (3 photos)", ICON("layers"), () => layerShot(player, 0));
  m.btn("Photo Mode", ICON("photo"), () => photoMode(player));
}

/** Exact world position: X Y Z typed (tutorials give the numbers). */
function typePosition(player, npc, back) {
  const at = npc.location;
  const f = modal("Position");
  ["x", "y", "z"].forEach((k) => f.text(k, k.toUpperCase(), "0", String(Math.round(at[k] * 100) / 100)));
  f.show(player, (v) => {
    if (!npc.isValid) return back();
    const n = (k) => {
      const x = parseFloat(String(v[k] ?? "").replace(",", "."));
      return Number.isFinite(x) ? x : at[k];
    };
    try {
      pushUndo(npc);
      npc.teleport({ x: n("x"), y: n("y"), z: n("z") });
    } catch (e) {
      msg(player, `§cCan't go there: ${e}`);
    }
    back();
  }, back);
}
