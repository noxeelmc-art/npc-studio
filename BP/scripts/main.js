/**
 * NPC Studio — main.js (entry point: events + tool wiring)
 * Copyright (c) 2026 NoxeelMC.
 * youtube.com/@NoxeelMC
 *
 * You may use this add-on freely and redistribute the packaged .mcaddon as-is with
 * credit intact. You may NOT copy, modify, or reuse this script file (in whole or in
 * part) in your own add-on/mod without written permission from NoxeelMC.
 * See LICENSE.md in this pack for full terms.
 */
import { ItemStack, EquipmentSlot, EntityComponentTypes, CommandPermissionLevel, CustomCommandStatus } from "@minecraft/server";
import { world, system, safeOn, msg, sfx, actionbar, toggleDebug, editorHudReset, NPC_ID, CAMERA_ID, WAND_ID, CAMERA_TOOL_ID, MOB_TOOL_ID, HANDBOOK_ID, MONITOR_ID, STAMP_ID, ROTATOR_ID, TELEPORTER_ID, MOB_TAG, TOOL_IDS, isLocked, isEditing, inLookDrag, endLookDrag } from "./core.js";
import { peek, setDepth, depthOn, restoreAfterQuit, dropBackdrop } from "./studio.js";
import { stampCopy, stampPaste, rotateToMe, teleportLook } from "./props.js";
import { openHandbook } from "./handbook.js";
import { openMainMenu, openManageMenu, getLookedAtNPC, startLookLoop } from "./npc.js";
import { openCameraToolMenu, openCameraPanel, camState, viewThrough, exitView, isViewing } from "./camera.js";
import { openMobToolMenu, openMobManageMenu, tryRide, tryDismount } from "./mobs.js";
import { quickEquip } from "./wardrobe.js";
import { isFx, openFxEditor } from "./fx.js";
import { isInGizmo, endGizmo, gizmoHotbar, gizmoToolUse, restoreAfterRejoin, cleanupGizmos } from "./poseEditor.js";
import { inCinema, exitCinema, restoreCinemaAfterRejoin, cinemaHotbar, cinemaTap } from "./cinema.js";
import { isStudioTempItem, purgeTempItems } from "./hotbar.js";
import { startMountLoop, reapplyMobPoses } from "./mount.js";
import { inFlyCam, flyCamLock, flyCamZoom } from "./flycam.js";
import { applyPose, expandPreset, pushUndo, getAnim, setAnim } from "./rig.js";
import { dropPlayer, isProp } from "./selection.js";
import { HORSE_ARMOR, HORSE_ARMOR_ITEMS, hasSaddle, setSaddle, getHorseArmor, setHorseArmor } from "./look.js";
// import "./viewport.js"; // free look handlers: back on together with NPCS_FREELOOK
import { restoreFog } from "./fog.js";
import { ALL_POSES, QUICK_CYCLE } from "./poses.js";
import { migrateV4, markV4, mobOf, isPlayerShaped, animList } from "./skins.js";
import { isCarryingHolo, dropHologram } from "./holo.js";

// V3.1: only two items. Everything else lives in the editor (Baton) and its bottom bar.
const STARTER_ITEMS = [WAND_ID, MONITOR_ID];

system.run(() => {
  world.sendMessage("§8[§bNPC Studio V4§8] §7Studio loaded — grab your baton and roll camera. §8by NoxeelMC");
});

startLookLoop();
startMountLoop();
system.runTimeout(cleanupGizmos, 20);
// after a /reload nobody is mid-edit any more: give everyone their hotbar back
system.runTimeout(() => world.getAllPlayers().forEach((p) => restoreAfterRejoin(p)), 25);
// the editor hides the HUD while its menus are open: make sure nobody is left without one after a reload
system.runTimeout(() => world.getAllPlayers().forEach((p) => !inCinema(p) && editorHudReset(p)), 30);

// V4: NPCs from older worlds get their slim arms back once (the property moved into npcstudio:flags)
system.runTimeout(() => {
  for (const d of ["overworld", "nether", "the_end"]) {
    try {
      world.getDimension(d).getEntities({ type: NPC_ID }).forEach(migrateV4);
    } catch {
      /* ignore */
    }
  }
}, 35);
safeOn(() => world.afterEvents.entityLoad, (e) => e.entity?.typeId === NPC_ID && migrateV4(e.entity), "entityLoad");
safeOn(() => world.afterEvents.entitySpawn, (e) => e.entity?.typeId === NPC_ID && markV4(e.entity), "entitySpawn");

// ---------- slash commands: /exitcam  /npc  /cameras ----------
safeOn(() => system.beforeEvents.startup, (ev) => {
  const reg = ev.customCommandRegistry;
  const add = (name, description, fn) => {
    try {
      reg.registerCommand({ name: `npcstudio:${name}`, description, permissionLevel: CommandPermissionLevel.Any, cheatsRequired: false }, (origin) => {
        const player = origin.sourceEntity;
        if (player?.typeId !== "minecraft:player") return { status: CustomCommandStatus.Failure, message: "Only players can use this." };
        system.run(() => fn(player));
        return { status: CustomCommandStatus.Success };
      });
    } catch (e) {
      console.warn(`[NPC Studio] couldn't register /${name}: ${e}`);
    }
  };
  add("depth", "Depth map view on / off (near white, far black)", (p) => setDepth(p, !depthOn(p)));
  add("debug", "Tap log on / off: shows in chat what each menu tap did", (p) => msg(p, toggleDebug(p) ? "§bTap log on. §7Every menu tap now shows a grey line in chat." : "§7Tap log off."));
  add("exitcam", "Leave NPC Studio camera view", (p) => {
    if (inCinema(p)) exitCinema(p);
    else {
      exitCinema(p, { fade: false });
      msg(p, "§7You're not in a camera view (reset anyway).");
    }
  });
  add("lockcam", "Fly Cam: lock the shot / finish the path", (p) => {
    if (!flyCamLock(p, true)) msg(p, "§cYou're not flying a Fly Cam. Open the Camera tool > Fly Cam.");
  });
  add("exit", "Leave NPC Studio camera view", (p) => exitCinema(p, { fade: inCinema(p) }));
  add("npc", "Open the NPC Studio menu", (p) => openMainMenu(p));
  add("handbook", "Open the NPC Studio Handbook", (p) => openHandbook(p));
  add("cameras", "Open the NPC Studio camera menu", (p) => openCameraToolMenu(p));
}, "startup");

// ---------- join: welcome + tools ----------
safeOn(() => world.afterEvents.playerSpawn, (ev) => {
  const player = ev.player;
  restoreAfterRejoin(player);
  restoreCinemaAfterRejoin(player);
  restoreFog(player);
  system.runTimeout(() => player.isValid && restoreAfterQuit(player), 20); // a save-and-quit can't leave the world black
  system.runTimeout(reapplyMobPoses, 60);
  if (!ev.initialSpawn) return;
  system.runTimeout(() => {
    if (!player.isValid) return;
    try {
      player.onScreenDisplay.setTitle("§l§bNPC STUDIO §fV4", { subtitle: "§fwelcome to §bStudio Mode", fadeInDuration: 10, stayDuration: 60, fadeOutDuration: 20 });
      player.playSound("random.levelup", { pitch: 0.8, volume: 0.6 });
    } catch {
      /* ignore */
    }
    msg(player, "§b§l» WELCOME TO NPC STUDIO V4");
    msg(player, "§fYou're the director now. §7Tap with the §bDirector's Baton§7 to open the editor; the §bPreview Viewer§7 looks through your cameras.");
    const inv = player.getComponent("minecraft:inventory")?.container;
    if (!inv) return;
    for (const itemId of STARTER_ITEMS) {
      let has = false;
      for (let i = 0; i < inv.size; i++) if (inv.getItem(i)?.typeId === itemId) has = true;
      if (!has) {
        try {
          inv.addItem(new ItemStack(itemId, 1));
        } catch {
          /* inventory full */
        }
      }
    }
  }, 40);
}, "playerSpawn");

safeOn(() => world.afterEvents.playerLeave, (ev) => {
  dropPlayer({ id: ev.playerId });
  dropBackdrop(ev.playerId); // their green screen goes and the blocks come back
}, "playerLeave");

// ---------- right-click with a tool ----------
safeOn(() => world.beforeEvents.itemUse, (ev) => {
  const itemId = ev.itemStack?.typeId;
  if (isCarryingHolo(ev.source)) {
    // a tap while carrying a hologram = drop it here
    ev.cancel = true;
    const p = ev.source;
    system.run(() => dropHologram(p));
    return;
  }
  if (inLookDrag(ev.source)) {
    // a tap while turning a look slider = done, back to the panel
    ev.cancel = true;
    const p = ev.source;
    system.run(() => endLookDrag(p));
    return;
  }
  if (isStudioTempItem(itemId)) {
    // tap the screen while filming / posing
    ev.cancel = true;
    const player = ev.source;
    system.run(() => {
      if (itemId === "npcstudio:cam_lock") {
        if (!flyCamLock(player, false)) exitCinema(player);
      } else if (itemId === "npcstudio:cam_exit") {
        if (!cinemaTap(player)) exitCinema(player);
      } else if (isInGizmo(player)) {
        gizmoToolUse(player, itemId);
      } else {
        purgeTempItems(player); // leftover tool item from an old session
      }
    });
    return;
  }
  if (!TOOL_IDS.includes(itemId)) return;
  ev.cancel = true;
  const player = ev.source;
  system.run(() => {
    if (isInGizmo(player)) return endGizmo(player, true);
    if (itemId === WAND_ID) {
      const npc = getLookedAtNPC(player);
      if (npc) openManageMenu(player, npc);
      else openMainMenu(player);
    } else if (itemId === CAMERA_TOOL_ID) {
      openCameraToolMenu(player);
    } else if (itemId === MOB_TOOL_ID) {
      openMobToolMenu(player);
    } else if (itemId === HANDBOOK_ID) {
      openHandbook(player);
    } else if (itemId === MONITOR_ID) {
      peek(player);
    } else if (itemId === STAMP_ID) {
      const npc = getLookedAtNPC(player);
      if (npc) stampCopy(player, npc);
      else stampPaste(player);
    } else if (itemId === ROTATOR_ID) {
      rotateToMe(player, getLookedAtNPC(player));
    } else if (itemId === TELEPORTER_ID) {
      teleportLook(player);
    }
  });
}, "itemUse");

/** Tap an NPC holding an item: saddle / horse armor on a horse, gear on anyone with hands. */
function tapEquip(player, npc, held) {
  if (isLocked(npc)) return msg(player, "§cThat NPC is locked.");
  const id = held.typeId.replace("minecraft:", "");
  const mob = mobOf(npc);
  if (id === "saddle" && mob?.saddle) {
    pushUndo(npc);
    setSaddle(npc, !hasSaddle(npc));
    sfx(player, "click");
    return actionbar(player, hasSaddle(npc) ? "§aSaddle on." : "§7Saddle off.");
  }
  const armor = HORSE_ARMOR_ITEMS.indexOf(id);
  if (armor > 0) {
    if (!mob?.armor) return actionbar(player, "§cOnly horses wear horse armor.");
    pushUndo(npc);
    setHorseArmor(npc, getHorseArmor(npc) === armor ? 0 : armor);
    sfx(player, "click");
    return actionbar(player, getHorseArmor(npc) ? `§a${HORSE_ARMOR[armor]} horse armor on.` : "§7Horse armor off.");
  }
  if (isProp(npc) || (mob && mob.parts?.right_arm !== "Right arm")) return openManageMenu(player, npc); // animals / block props: their menu
  quickEquip(player, npc, held, false);
}

// ---------- right-click directly on things ----------
safeOn(() => world.beforeEvents.playerInteractWithEntity, (ev) => {
  const { player, target } = ev;
  if (!target) return;
  if (target.typeId === CAMERA_ID) {
    ev.cancel = true;
    system.run(() => openCameraPanel(player, target));
  } else if (isFx(target)) {
    ev.cancel = true;
    system.run(() => openFxEditor(player, target));
  } else if (target.hasTag?.(MOB_TAG)) {
    ev.cancel = true;
    system.run(() => openMobManageMenu(player, target));
  } else if (target.typeId === NPC_ID) {
    // Always cancel so nothing native (container / npc dialogue) can hijack the click.
    ev.cancel = true;
    let held;
    try {
      held = player.getComponent(EntityComponentTypes.Equippable)?.getEquipment(EquipmentSlot.Mainhand);
    } catch {
      held = undefined;
    }
    const sneaking = player.isSneaking;
    system.run(() => {
      if (isInGizmo(player) || isEditing(player)) return; // the open panel picks the NPC instead
      // V4.37 like an armor stand: tap while holding gear = it wears / holds it (Sneak + tap = the menu)
      if (!sneaking && held && !TOOL_IDS.includes(held.typeId)) return tapEquip(player, target, held);
      if (held?.typeId === STAMP_ID) return stampCopy(player, target);
      if (held?.typeId === ROTATOR_ID) return rotateToMe(player, target);
      if (!held || held.typeId === WAND_ID || sneaking) openManageMenu(player, target);
    });
  }
}, "playerInteractWithEntity");

// ---------- left-click shortcuts ----------
safeOn(() => world.afterEvents.entityHitEntity, (ev) => {
  const attacker = ev.damagingEntity;
  const target = ev.hitEntity;
  if (attacker?.typeId !== "minecraft:player") return;
  if (isInGizmo(attacker) || inFlyCam(attacker)) return; // swing handled below
  let held;
  try {
    held = attacker.getComponent(EntityComponentTypes.Equippable)?.getEquipment(EquipmentSlot.Mainhand);
  } catch {
    held = undefined;
  }

  if (target?.typeId === CAMERA_ID) {
    if (isViewing(attacker)) {
      exitView(attacker);
      actionbar(attacker, "§7Left camera view.");
    } else {
      viewThrough(attacker, camState(target), true);
      actionbar(attacker, `§7Looking through ${target.nameTag}. Hit it again to exit.`);
    }
    return;
  }
  if (isFx(target) && (!held || held.typeId === WAND_ID)) {
    openFxEditor(attacker, target);
    return;
  }
  if (target?.hasTag?.(MOB_TAG) && held?.typeId === MOB_TOOL_ID) {
    if (tryDismount(attacker)) actionbar(attacker, "§7Dismounted.");
    else actionbar(attacker, tryRide(attacker, target) ? "§7Riding." : "§cCan't ride this mob.");
    return;
  }
  if (target?.typeId === NPC_ID && held?.typeId === WAND_ID) {
    if (isLocked(target)) return actionbar(attacker, "§cThat NPC is locked.");
    if (isProp(target)) return;
    // V4.37: the quick poses are player poses. A mob steps through its own animations instead
    if (!isPlayerShaped(target)) {
      const own = animList(target).filter((a) => a.own);
      if (!own.length) return actionbar(attacker, "§7Quick poses are for player NPCs. Pose this one in Pose Mode.");
      const at = own.findIndex((a) => a.value === getAnim(target));
      const next = own[(at + 1) % own.length];
      pushUndo(target);
      setAnim(target, next.value);
      sfx(attacker, "pose");
      return actionbar(attacker, `§7Animation: §f${next.name} §8(Display > Frame picks the moment)`);
    }
    const idx = ((target.getDynamicProperty("npcstudio:preset_cycle") ?? -1) + 1) % QUICK_CYCLE.length;
    const name = QUICK_CYCLE[idx];
    pushUndo(target);
    applyPose(target, expandPreset(ALL_POSES[name]));
    sfx(attacker, "pose");
    target.setDynamicProperty("npcstudio:preset_cycle", idx);
    actionbar(attacker, `§7Quick pose: §f${name} §8(${idx + 1}/${QUICK_CYCLE.length})`);
  }
}, "entityHitEntity");

// ---------- gizmo controls ----------
safeOn(() => world.afterEvents.playerHotbarSelectedSlotChange, (ev) => {
  if (flyCamZoom(ev.player, ev.newSlotSelected)) return;
  if (cinemaHotbar(ev.player, ev.newSlotSelected)) return;
  if (isInGizmo(ev.player)) gizmoHotbar(ev.player, ev.newSlotSelected);
}, "playerHotbarSelectedSlotChange");

safeOn(() => world.afterEvents.playerSwingStart, (ev) => {
  // (Fly Cam and the gizmo toolbar use tapping with their items instead of swings)
}, "playerSwingStart");

// ---------- chat fallback ----------
safeOn(() => world.beforeEvents.chatSend, (ev) => {
  const m = ev.message.trim().toLowerCase();
  if (m === "!npc") {
    ev.cancel = true;
    system.run(() => openMainMenu(ev.sender));
  } else if (m === "!lock" || m === "!lockcam") {
    ev.cancel = true;
    system.run(() => flyCamLock(ev.sender, true));
  } else if (m === "!exitcam" || m === "!exit") {
    ev.cancel = true;
    system.run(() => exitCinema(ev.sender));
  }
}, "chatSend");
