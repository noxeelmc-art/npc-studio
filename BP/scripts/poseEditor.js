/**
 * NPC Studio — poseEditor.js : Blender-style posing.
 *
 * LIVE GIZMO (like G / R / S in Blender): select a body part, a whole NPC or an FX Lab effect, then
 * just LOOK AROUND — it follows your view. Hotbar toolbar: Select, Move, Rotate, Scale, Axis, Snap,
 * Undo, Options, Done (frozen mode: Sneak = apply, Jump = cancel). Walk around while posing,
 * red / green / blue axes at the feet. Works on touch, controller and mouse.
 * Plus precise sliders, nudge pad, mirror, copy/paste, undo/redo, pose library, scale.
 * Copyright (c) 2026 NoxeelMC.
 */
import { InputPermissionCategory } from "@minecraft/server";
import { world, system, menu, modal, msg, sfx, editorHudReset, actionbar, corner, clearCorner, ICON, clamp, wrapDeg, round, getJson, setJson, forward, right } from "./core.js";
import { partLabel, isPlayerShaped, animList, animLabel, mobOf, npcHead as headIcon } from "./skins.js";
import { getSelection, isProp } from "./selection.js";
import { keysOn, keys } from "./input.js";
import { BONES, getRot, setRot, getPos, setPos, getScale, setScale, readPose, applyPose, mirrorPose, expandPreset, pushUndo, undo, redo, historySize, snapPos, POS_LIMIT, getAnim, setAnim,
  JOINTS, getBend, setBend, BEND_MIN, BEND_MAX } from "./rig.js";
import { POSE_CATEGORIES } from "./poses.js";
import { swapHotbar, restoreHotbar } from "./hotbar.js";
import { NPC_FAMILY } from "./core.js";
import { FX_ID, FX_PARENT, fxKind, readFx, writeFx, rebuildChain, childrenOf, duplicateFx, anglesOf } from "./fx.js";
import { cloneNpc } from "./npc.js";

const editorState = new Map(); // player.id -> { bone, sens, snap }
const clipboard = new Map(); // player.id -> pose
function stateFor(player) {
  let s = editorState.get(player.id);
  if (!s) {
    s = { bone: 2, sens: 1, snap: false, space: "local", snapMove: 1, snapRot: 1, snapScale: 1, sym: false };
    editorState.set(player.id, s);
  }
  return s;
}

const fmt = (a) => a.map((v) => (Math.round(v * 10) / 10).toString()).join(" / ");


// =====================================================================================
// POSE EDITOR HUB
// =====================================================================================
export function openPoseEditor(player, npc, back) {
  if (!npc.isValid) return;
  const self = () => openPoseEditor(player, npc, back);
  const h = historySize(npc);
  menu("Pose Editor", "§7Tip: §fPose Mode§7 is the fastest way — look at an arm, tap Rotate, look around, sneak when it looks right.")
    .btn("§lPose Mode (Gizmo)\n§r§8look at a body part, tap Rotate or Move", ICON("gizmo"), () => startGizmo(player, npc, self))
    .btn("Pose Library §8(45+ poses)", ICON("pose_preset"), () => openPoseLibrary(player, npc, self))
    .btn("My Saved Poses", ICON("save"), () => openMyPoses(player, npc, self))
    .btn(`Undo §8(${h.undo})`, ICON("undo"), () => {
      if (!undo(npc)) msg(player, "§cNothing to undo.");
      self();
    })
    .btn(`Redo §8(${h.redo})`, ICON("redo"), () => {
      if (!redo(npc)) msg(player, "§cNothing to redo.");
      self();
    })
    .btn("Mirror Pose §8(left <-> right)", ICON("mirror"), () => {
      pushUndo(npc);
      applyPose(npc, mirrorPose(readPose(npc)));
      self();
    })
    .btn("Copy Pose", ICON("clone"), () => {
      clipboard.set(player.id, readPose(npc));
      msg(player, "§aPose copied. Open another NPC's Pose Editor and tap Paste.");
      self();
    })
    .btn(clipboard.has(player.id) ? "Paste Pose" : "§8Paste Pose (nothing copied)", ICON("paste"), () => {
      const p = clipboard.get(player.id);
      if (p) {
        pushUndo(npc);
        applyPose(npc, p);
      }
      self();
    })
    .btn("Reset Whole Pose", ICON("clear_x"), () => {
      pushUndo(npc);
      applyPose(npc, {});
      self();
    })
    .btn("Size / Height", ICON("scale"), () => openScaleMenu(player, npc, self))
    .btn(`Animation: §b${animLabel(npc, getAnim(npc))}`, ICON("animate"), () => openLoopAnims(player, npc, self))
    .btn("Advanced §8(exact numbers, nudge, settings)", ICON("sliders"), () => openAdvanced(player, npc, self))
    .back(back)
    .show(player);
}

function openAdvanced(player, npc, back) {
  const self = () => openAdvanced(player, npc, back);
  const st = stateFor(player);
  const bone = BONES[st.bone];
  menu("Advanced Posing", `§fBody part: §b${partLabel(npc, bone.key, bone.label)}\n§7Rotation: §f${fmt(getRot(npc, bone.key))}\n§7Position: §f${fmt(getPos(npc, bone.key))} px`)
    .btn(`Body part: ${partLabel(npc, bone.key, bone.label)} §8(change)`, ICON("pose_manual"), () => pickBone(player, npc, self))
    .btn("Exact Sliders", ICON("sliders"), () => openSliders(player, npc, self))
    .btn("Nudge Pad (buttons)", ICON("move"), () => openNudge(player, npc, self))
    .btn(`Reset ${partLabel(npc, bone.key, bone.label)}`, ICON("clear"), () => {
      pushUndo(npc);
      setRot(npc, bone.key, [0, 0, 0]);
      setPos(npc, bone.key, [0, 0, 0]);
      self();
    })
    .btn(`Gizmo speed: ${st.sens}x  Snap: ${st.snap ? "ON" : "off"}`, ICON("fov"), () => {
      modal("Gizmo Settings")
        .slider("sens", "Speed (x0.1)", 2, 30, 1, Math.round(st.sens * 10))
        .toggle("snap", "Snap (5 degrees / 1 pixel)", st.snap)
        .show(player, (v) => {
          st.sens = v.sens / 10;
          st.snap = v.snap;
          self();
        }, self);
    })
    .back(back)
    .show(player);
}

function pickBone(player, npc, back) {
  const st = stateFor(player);
  const m = menu("Select Bone");
  BONES.forEach((b, i) => m.btn(`${i === st.bone ? "§a> " : ""}${partLabel(npc, b.key, b.label)}`, ICON("pose_manual"), () => {
    st.bone = i;
    back();
  }));
  m.back(back).show(player);
}

function openSliders(player, npc, back) {
  const st = stateFor(player);
  const bone = BONES[st.bone];
  const r = getRot(npc, bone.key);
  const p = getPos(npc, bone.key);
  modal(`${partLabel(npc, bone.key, bone.label)}: exact values`)
    .slider("rx", "Rotate X (tilt forward/back)", -180, 180, 1, Math.round(r[0]))
    .slider("ry", "Rotate Y (turn left/right)", -180, 180, 1, Math.round(r[1]))
    .slider("rz", "Rotate Z (roll sideways)", -180, 180, 1, Math.round(r[2]))
    .slider("px", "Move X (side, pixels)", -POS_LIMIT, POS_LIMIT, 0.25, p[0])
    .slider("py", "Move Y (up/down, pixels)", -POS_LIMIT, POS_LIMIT, 0.25, p[1])
    .slider("pz", "Move Z (forward/back, pixels)", -POS_LIMIT, POS_LIMIT, 0.25, p[2])
    .submit("Apply")
    .show(player, (v) => {
      if (!npc.isValid) return;
      pushUndo(npc);
      setRot(npc, bone.key, [v.rx, v.ry, v.rz]);
      setPos(npc, bone.key, [v.px, v.py, v.pz]);
      back();
    }, back);
}

const NUDGE_STEPS = [1, 5, 15, 45];
function openNudge(player, npc, back, stepIdx = 1) {
  if (!npc.isValid) return;
  const st = stateFor(player);
  const bone = BONES[st.bone];
  const step = NUDGE_STEPS[stepIdx];
  const pstep = step >= 15 ? 2 : step >= 5 ? 1 : 0.25;
  const self = () => openNudge(player, npc, back, stepIdx);
  const rot = (axis, d) => () => {
    pushUndo(npc);
    const r = getRot(npc, bone.key);
    r[axis] = wrapDeg(r[axis] + d);
    setRot(npc, bone.key, r);
    self();
  };
  const mov = (axis, d) => () => {
    pushUndo(npc);
    const p = getPos(npc, bone.key);
    p[axis] = snapPos(p[axis] + d);
    setPos(npc, bone.key, p);
    self();
  };
  menu(`Nudge: ${partLabel(npc, bone.key, bone.label)}`, `§7Rot: §f${fmt(getRot(npc, bone.key))}\n§7Pos: §f${fmt(getPos(npc, bone.key))} px`)
    .btn(`Step: ${step} deg / ${pstep} px §8(tap to change)`, ICON("fov"), () => openNudge(player, npc, back, (stepIdx + 1) % NUDGE_STEPS.length))
    .btn(`Rotate X +${step}`, ICON("turn"), rot(0, step))
    .btn(`Rotate X -${step}`, ICON("turn"), rot(0, -step))
    .btn(`Rotate Y +${step}`, ICON("turn"), rot(1, step))
    .btn(`Rotate Y -${step}`, ICON("turn"), rot(1, -step))
    .btn(`Rotate Z +${step}`, ICON("turn"), rot(2, step))
    .btn(`Rotate Z -${step}`, ICON("turn"), rot(2, -step))
    .btn(`Move Up`, ICON("move"), mov(1, pstep))
    .btn(`Move Down`, ICON("move"), mov(1, -pstep))
    .btn(`Move Left`, ICON("move"), mov(0, pstep))
    .btn(`Move Right`, ICON("move"), mov(0, -pstep))
    .btn(`Move Forward`, ICON("move"), mov(2, -pstep))
    .btn(`Move Back`, ICON("move"), mov(2, pstep))
    .btn("§aDone", ICON("done"), back)
    .show(player);
}

export function openPoseLibrary(player, npc, back) {
  if (npc?.isValid && (!isPlayerShaped(npc) || isProp(npc))) {
    // the library is player poses: on a cow or a block prop they twist it into nonsense
    msg(player, "§eThe Pose Library is for player NPCs. Pose mobs part by part (Pose tab / Pose Mode) or use their own animations.");
    return back?.();
  }
  const m = menu("Pose Library", "§7Pick a category. Every pose can be tweaked after with the Live Gizmo.");
  for (const cat of POSE_CATEGORIES) {
    m.btn(`${cat.name} §8(${Object.keys(cat.poses).length})`, ICON("pose_preset"), () => {
      const mm = menu(cat.name);
      for (const [name, preset] of Object.entries(cat.poses)) {
        mm.btn(name, ICON("pose_preset"), () => {
          if (!npc.isValid) return;
          pushUndo(npc);
          applyPose(npc, expandPreset(preset));
          sfx(player, "pose");
          msg(player, `§aPose: ${name}`);
          openPoseLibrary(player, npc, back);
        });
      }
      mm.back(() => openPoseLibrary(player, npc, back)).show(player);
    });
  }
  m.back(back).show(player);
}

// ---------- my poses (world storage, shared by every NPC) ----------
const POSE_PREFIX = "npcstudio:pose:";
export function listMyPoses() {
  return world.getDynamicPropertyIds().filter((k) => k.startsWith(POSE_PREFIX)).map((k) => k.slice(POSE_PREFIX.length)).sort();
}
function openMyPoses(player, npc, back) {
  const self = () => openMyPoses(player, npc, back);
  const names = listMyPoses();
  const m = menu("My Saved Poses", names.length ? "§7Tap to apply." : "§7No saved poses yet.");
  m.btn("+ Save Current Pose", ICON("plus"), () =>
    modal("Save Pose").text("name", "Pose name", "my_pose").show(player, ({ name }) => {
      name = String(name ?? "").trim().slice(0, 32);
      if (!name) return self();
      setJson(world, POSE_PREFIX + name, readPose(npc));
      msg(player, `§aSaved pose "${name}".`);
      self();
    }, self)
  );
  for (const n of names) {
    m.btn(n, ICON("pose_manual"), () => {
      menu(n)
        .btn("Apply", ICON("done"), () => {
          pushUndo(npc);
          applyPose(npc, getJson(world, POSE_PREFIX + n, {}));
          self();
        })
        .btn("Apply Mirrored", ICON("mirror"), () => {
          pushUndo(npc);
          applyPose(npc, mirrorPose(getJson(world, POSE_PREFIX + n, {})));
          self();
        })
        .btn("Delete", ICON("delete"), () => {
          world.setDynamicProperty(POSE_PREFIX + n, undefined);
          self();
        })
        .back(self)
        .show(player);
    });
  }
  m.back(back).show(player);
}

// ---------- scale ----------
export function openScaleMenu(player, npc, back) {
  const set = (s, label) => () => {
    pushUndo(npc);
    setScale(npc, s);
    msg(player, `§aSize: ${label}`);
    back();
  };
  menu("Size / Height", `§7Current: §f${Math.round(getScale(npc) * 100)}%\n§7Players are drawn at 93.75% — "Player Size" makes the NPC exactly as tall as you.`)
    .btn("Player Size (matches you)", ICON("scale"), set(0.9375, "player size"))
    .btn("Full Block Size (100%)", ICON("scale"), set(1.0, "100%"))
    .btn("Baby (50%)", ICON("scale"), set(0.5, "baby"))
    .btn("Tiny (25%)", ICON("scale"), set(0.25, "tiny"))
    .btn("Tall (125%)", ICON("scale"), set(1.25, "tall"))
    .btn("Giant (200%)", ICON("scale"), set(2.0, "giant"))
    .btn("Titan (400%)", ICON("scale"), set(4.0, "titan"))
    .btn("Custom...", ICON("sliders"), () =>
      modal("Custom Size")
        .slider("pct", "Size in %", 10, 500, 5, Math.round(getScale(npc) * 100))
        .show(player, (v) => set(v.pct / 100, `${v.pct}%`)(), back)
    )
    .back(back)
    .show(player);
}

export function openLoopAnims(player, npc, back) {
  if (!npc?.isValid) return msg(player, "§cThat NPC is gone.");
  const cur = getAnim(npc);
  const list = animList(npc);
  const mob = mobOf(npc);
  const m = menu("Animation", mob?.anims ? `§7${mob.name}s have their own Minecraft animations at the top. It stands still: pick the frame in Display > Frame, or turn on Play.` : "§7Stands still on frame 0 on top of the pose: pick the frame with Display > Frame, or turn on Play.");
  const pick = (a) => () => {
    if (!npc.isValid) return;
    pushUndo(npc);
    setAnim(npc, a.value);
    back();
  };
  if (mob?.anims) {
    m.section("own", `${mob.name} Animations`, headIcon(npc));
    for (const a of list.filter((x) => x.own)) m.btn(`${cur === a.value ? "§a> " : ""}${a.name.replace(`${mob.name}: `, "")}`, ICON("animate"), pick(a));
  }
  m.section("all", "Studio Loops", ICON("animate"));
  for (const a of list.filter((x) => !x.own)) m.btn(`${cur === a.value ? "§a> " : ""}${a.name}`, a.value ? ICON("animate") : ICON("clear_x"), pick(a));
  m.back(back).show(player);
}

// =====================================================================================
// LIVE GIZMO
// =====================================================================================
// =====================================================================================
// GIZMO V4 — one gizmo for body parts, whole NPCs and FX Lab effects (Blender / Java style).
//   Hotbar: 1 Select · 2 Move · 3 Rotate · 4 Scale · 5 Axis · 6 Snap · 7 Undo · 8 Options · 9 Done
//   Select: look at a body part, at an NPC's feet (the whole NPC) or at an effect.
//   Move / Rotate / Scale: just look around and the selection follows your view (Blender's G / R / S).
//   Axis locks X / Y / Z, Snap jumps in steps, Options has Local / Global, exact numbers, duplicate,
//   reset, drop to ground and cancel. Every grab is one undo step.
// =====================================================================================
const AXES = ["§fFree", "§cX", "§aY", "§9Z"];
const gizmos = new Map(); // player.id -> session

export function isInGizmo(player) {
  return gizmos.has(player.id);
}

/** V3.3: walk around the NPC while posing (default on). Off = the old frozen Pose Mode. */
export function poseWalkOn(player) {
  return player.getDynamicProperty("npcstudio:pose_walk") !== false;
}
export function setPoseWalk(player, on) {
  player.setDynamicProperty("npcstudio:pose_walk", on);
}

function setWalk(player, allowed) {
  try {
    player.inputPermissions.setPermissionCategory(InputPermissionCategory.LateralMovement, allowed);
  } catch {
    /* older versions: player can still walk, gizmo still works */
  }
}

// snap steps (Options > Snap steps), like the Java editor's configurable steps
const SNAP_MOVE = [1 / 16, 0.25, 0.5, 1];
const SNAP_MOVE_LABEL = ["1 pixel", "1/4 block", "1/2 block", "1 block"];
const SNAP_ROT = [5, 15, 45, 90];
const SNAP_SCALE = [0.05, 0.1, 0.25];
const SENS = [0.5, 1, 1.6]; // gizmo speed presets (the Advanced menu can set any value)
const SENS_LABEL = ["Slow", "Normal", "Fast"];

// ---------- the visible gizmo (red/green/blue arrows = move, rings = rotate, cubes = scale) ----------
const GIZMO_ID = "npcstudio:gizmo";
// bone pivot in model pixels: [side (+ = NPC's left), up, forward/back]
const PIVOTS = { head: [0, 24, 0], body: [0, 24, 0], right_arm: [-5, 22, 0], left_arm: [5, 22, 0], right_leg: [-1.9, 12, 0], left_leg: [1.9, 12, 0], root: [0, 0, 0] };
// where each part "is" when you look at it (model pixels); root = the feet = the whole NPC
const CENTERS = { head: [0, 28, 0], body: [0, 18, 0], right_arm: [-6, 16, 0], left_arm: [6, 16, 0], right_leg: [-2, 6, 0], left_leg: [2, 6, 0], root: [0, 0.5, 0] };

function gizmoWorldPos(npc, boneKey, pos) {
  const sc = getScale(npc);
  const yaw = npc.getRotation().y;
  const f = forward(yaw);
  const r = right(yaw);
  const pv = PIVOTS[boneKey] ?? [0, 0, 0];
  const side = -(pv[0] + pos[0]) / 16 * sc; // model +x = NPC's left
  const upDist = (pv[1] + pos[1]) / 16 * sc;
  const fwd = -(pv[2] + pos[2]) / 16 * sc;
  const l = npc.location;
  return { x: l.x + r.x * side + f.x * fwd, y: l.y + upDist, z: l.z + r.z * side + f.z * fwd };
}

// ---------- what can be selected ----------
const ROOT_I = BONES.findIndex((b) => b.key === "root");
const tBone = (npc, i) => ({ kind: "bone", npc, i, key: BONES[i].key, id: `${npc.id}:${BONES[i].key}` });
const tNpc = (npc) => ({ kind: "npc", npc, id: `${npc.id}:all` });
const tFx = (fx) => ({ kind: "fx", fx, id: `fx:${fx.id}` });
/** An elbow or knee (Java's bendable player): rotating it bends the joint. */
const tJoint = (npc, k) => ({ kind: "joint", npc, k, key: JOINTS[k].key, limb: JOINTS[k].limb, id: `${npc.id}:${JOINTS[k].key}` });
const limbI = (key) => BONES.findIndex((b) => b.key === key);
const tEntity = (t) => (t.kind === "fx" ? t.fx : t.npc);
const tValid = (t) => {
  try {
    return !!tEntity(t)?.isValid;
  } catch {
    return false;
  }
};
function tName(t) {
  if (t.kind === "fx") return fxKind(t.fx)?.name ?? "Effect";
  if (t.kind === "npc") return `${t.npc.nameTag || "NPC"}`;
  if (t.kind === "joint") return JOINTS[t.k].label;
  return partLabel(t.npc, t.key, BONES[t.i].label);
}
// ---------- where a part really is (follows its rotation, so you can grab a raised arm or a bent knee) ----------
const D2R = Math.PI / 180;
/** Turn a point (model pixels: +x = NPC's left, -z = front) by a Bedrock bone rotation: X, then Y, then Z. */
/** @param {number[]} p @param {number[]} r @returns {number[]} */
function rotPt(p, r) {
  const [x, y, z] = p;
  const a = -r[0] * D2R, b = -r[1] * D2R, c = -r[2] * D2R;
  const y1 = y * Math.cos(a) - z * Math.sin(a), z1 = y * Math.sin(a) + z * Math.cos(a);
  const x2 = x * Math.cos(b) + z1 * Math.sin(b), z2 = -x * Math.sin(b) + z1 * Math.cos(b);
  return [x2 * Math.cos(c) - y1 * Math.sin(c), x2 * Math.sin(c) + y1 * Math.cos(c), z2];
}
/** @type {(a: number[], b: number[]) => number[]} */
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/** @type {(a: number[], b: number[]) => number[]} */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
// per limb: from its pivot to its middle, to the joint, and from the joint to the lower half's middle
const LIMB = {
  right_arm: { mid: [-1, -2, 0], joint: [-1, -4, 0], low: [0, -3, 0], bend: -1 },
  left_arm: { mid: [1, -2, 0], joint: [1, -4, 0], low: [0, -3, 0], bend: -1 },
  right_leg: { mid: [0, -3, 0], joint: [0, -6, 0], low: [0, -3, 0], bend: 1 },
  left_leg: { mid: [0, -3, 0], joint: [0, -6, 0], low: [0, -3, 0], bend: 1 }
};
/** A point on a part (model pixels), after its own and its parent's (body) rotation. */
function partPoint(npc, key, local) {
  const piv = add(PIVOTS[key], getPos(npc, key));
  let p = add(piv, rotPt(local, getRot(npc, key)));
  if (key === "head" || key.endsWith("arm")) {
    const bp = add(PIVOTS.body, getPos(npc, "body"));
    p = add(bp, rotPt(sub(p, add(PIVOTS.body, [0, 0, 0])), getRot(npc, "body")));
  }
  return p;
}
function tPoint(t) {
  if (t.kind === "fx") return t.fx.location;
  if (t.kind === "npc") return gizmoWorldPos(t.npc, "root", CENTERS.root);
  let p;
  if (t.kind === "joint") {
    const L = LIMB[t.limb];
    p = partPoint(t.npc, t.limb, add(L.joint, rotPt(L.low, [L.bend * getBend(t.npc, t.k), 0, 0])));
  } else if (LIMB[t.key]) p = partPoint(t.npc, t.key, LIMB[t.key].mid);
  else p = partPoint(t.npc, t.key, sub(CENTERS[t.key], PIVOTS[t.key]));
  return gizmoWorldPos(t.npc, "root", p);
}
function candidates(player, s) {
  const vd = player.getViewDirection();
  const turned = !s.candDir || vd.x * s.candDir.x + vd.y * s.candDir.y + vd.z * s.candDir.z < 0.95; // looked somewhere else
  if (s.cand && !turned && system.currentTick - s.candTick < 6) return s.cand;
  s.candDir = vd;
  const out = [];
  const dim = player.dimension, at = player.location;
  try {
    const eye = player.getHeadLocation(), dir = player.getViewDirection();
    const inFront = (l) => {
      const v = { x: l.x - eye.x, y: l.y + 1 - eye.y, z: l.z - eye.z };
      const len = Math.hypot(v.x, v.y, v.z) || 1;
      return len < 2.5 || (v.x * dir.x + v.y * dir.y + v.z * dir.z) / len > 0.6; // within ~50 degrees of the crosshair
    };
    const fxOnly = s.scopeFx !== undefined;
    const mine = new Set();
    if (!fxOnly) {
      for (const n of getSelection(player)) if (n?.isValid) mine.add(n.id);
      if (s.startNpc) mine.add(s.startNpc);
    }
    const ok = (n) => !mine.size || mine.has(n.id);
    if (!fxOnly)
      for (const n of dim.getEntities({ families: [NPC_FAMILY], location: at, maxDistance: 24 }).filter((n) => ok(n) && inFront(n.location)).slice(0, 16)) {
        BONES.forEach((b, i) => out.push(i === ROOT_I ? tNpc(n) : tBone(n, i)));
        if (isPlayerShaped(n)) JOINTS.forEach((_, k) => out.push(tJoint(n, k)));
      }
    if (fxOnly || !mine.size)
      for (const e of dim.getEntities({ type: FX_ID, location: at, maxDistance: 24 }))
        if (e.getDynamicProperty(FX_PARENT) === undefined && (!fxOnly || e.id === s.scopeFx)) out.push(tFx(e));
  } catch {
    /* ignore */
  }
  s.cand = out;
  s.candTick = system.currentTick;
  return out;
}
/** What the crosshair points at: the target with the smallest angle (a bit sticky, so it doesn't flicker). */
function pickUnderCrosshair(player, s) {
  const eye = player.getHeadLocation();
  const dir = player.getViewDirection();
  const ang = (t) => {
    const p = tPoint(t);
    const v = { x: p.x - eye.x, y: p.y - eye.y, z: p.z - eye.z };
    const len = Math.hypot(v.x, v.y, v.z) || 1;
    return (Math.acos(clamp((v.x * dir.x + v.y * dir.y + v.z * dir.z) / len, -1, 1)) * 180) / Math.PI;
  };
  let best, bestAng = 12;
  for (const t of candidates(player, s)) {
    if (!tValid(t)) continue;
    const a = ang(t) - (s.target && t.id === s.target.id ? 1.5 : 0);
    if (a < bestAng) (bestAng = a), (best = t);
  }
  return best;
}

// ---------- reading, writing and remembering a selection ----------
/** @returns {any} */
function readT(t) {
  if (t.kind === "fx") return { loc: { ...t.fx.location }, ...readFx(t.fx) };
  if (t.kind === "npc") return { loc: { ...t.npc.location }, rot: getRot(t.npc, "root"), scale: getScale(t.npc) };
  if (t.kind === "joint") return { bend: getBend(t.npc, t.k) };
  return { rot: getRot(t.npc, t.key), pos: getPos(t.npc, t.key) };
}
/** Undo snapshot: the whole NPC (pose, size, place) or the whole effect. */
function snap(t) {
  if (t.kind === "fx") return { t, loc: { ...t.fx.location }, fx: readFx(t.fx) };
  return { t, loc: { ...t.npc.location }, pose: readPose(t.npc), scale: getScale(t.npc) };
}
function restore(sn) {
  for (const g of sn.group ?? []) restore(g); // the other selected NPCs of a group move
  if (!tValid(sn.t)) return;
  const e = tEntity(sn.t);
  try {
    e.teleport(sn.loc);
  } catch {
    /* ignore */
  }
  if (sn.t.kind === "fx") {
    writeFx(e, sn.fx);
    rebuildChain(e);
  } else {
    applyPose(e, sn.pose);
    setScale(e, sn.scale);
  }
}
const sameEntity = (a, b) => a && b && tEntity(a)?.id === tEntity(b)?.id;

function moveEntity(s, e, to) {
  const from = e.location;
  try {
    e.teleport(to);
  } catch {
    return;
  }
  if (s.target.kind === "fx") {
    // the trail moves with its projectile
    const d = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
    for (const c of childrenOf(e)) {
      try {
        c.teleport({ x: c.location.x + d.x, y: c.location.y + d.y, z: c.location.z + d.z });
      } catch {
        /* ignore */
      }
    }
  }
}

// ---------- gizmo entities ----------
function feetPos(npc) {
  const l = npc.location;
  return { x: l.x, y: l.y + 0.02, z: l.z };
}
function syncFeet(s) {
  const npc = s.target?.kind === "bone" ? s.target.npc : undefined;
  if (!npc) {
    if (s.feet?.isValid) s.feet.remove();
    s.feet = undefined;
    return;
  }
  try {
    if (!s.feet?.isValid) {
      s.feet = npc.dimension.spawnEntity(GIZMO_ID, feetPos(npc));
      s.feet.setProperty("npcstudio:gmode", 3);
    }
    const f = s.feet;
    if (Math.abs((f.getProperty("npcstudio:gscale") ?? 1) - clamp(getScale(npc), 0.3, 4)) > 0.01) f.setProperty("npcstudio:gscale", clamp(getScale(npc), 0.3, 4));
    const p = feetPos(npc), o = f.location;
    if (Math.abs(p.x - o.x) + Math.abs(p.y - o.y) + Math.abs(p.z - o.z) > 0.005) f.teleport(p, { rotation: { x: 0, y: npc.getRotation().y } });
  } catch {
    /* ignore */
  }
}
function gizmoPlace(s) {
  const t = s.target;
  if (!t) return undefined;
  if (t.kind === "fx") return { pos: t.fx.location, yaw: s.space === "local" ? Number(readFx(t.fx).yaw) : 0, scale: clamp(Number(readFx(t.fx).scale) * 0.9, 0.3, 4) };
  if (t.kind === "npc") return { pos: gizmoWorldPos(t.npc, "root", [0, 0.2, 0]), yaw: s.space === "local" ? t.npc.getRotation().y : 0, scale: clamp(getScale(t.npc) * 1.8, 0.3, 5) };
  if (t.kind === "joint") {
    const L = LIMB[t.limb];
    return { pos: gizmoWorldPos(t.npc, "root", partPoint(t.npc, t.limb, L.joint)), yaw: s.space === "local" ? t.npc.getRotation().y : 0, scale: clamp(getScale(t.npc) * 0.6, 0.1, 4) };
  }
  return { pos: gizmoWorldPos(t.npc, t.key, getPos(t.npc, t.key)), yaw: s.space === "local" ? t.npc.getRotation().y : 0, scale: clamp(getScale(t.npc) * (t.key === "body" ? 1.1 : 0.8), 0.1, 4) };
}
const GMODE = { pos: 0, rot: 1, select: 2, scale: 4 };
function syncGizmo(s) {
  const place = gizmoPlace(s);
  if (!place) {
    if (s.gizmo?.isValid) s.gizmo.remove();
    s.gizmo = undefined;
    return;
  }
  try {
    if (!s.gizmo?.isValid) s.gizmo = player0(s).dimension.spawnEntity(GIZMO_ID, place.pos);
    const g = s.gizmo;
    const mode = GMODE[s.mode];
    if (g.getProperty("npcstudio:gmode") !== mode) g.setProperty("npcstudio:gmode", mode);
    if (g.getProperty("npcstudio:gaxis") !== s.axis) g.setProperty("npcstudio:gaxis", s.axis);
    if (Math.abs((g.getProperty("npcstudio:gscale") ?? 1) - place.scale) > 0.01) g.setProperty("npcstudio:gscale", place.scale);
    const o = g.location, p = place.pos;
    if (Math.abs(p.x - o.x) + Math.abs(p.y - o.y) + Math.abs(p.z - o.z) > 0.005 || Math.abs(g.getRotation().y - place.yaw) > 0.5) g.teleport(p, { rotation: { x: 0, y: place.yaw } });
  } catch {
    /* ignore */
  }
}
const player0 = (s) => s.player;

/** Remove leftover gizmos (e.g. after a crash or someone leaving mid-edit). */
export function cleanupGizmos() {
  for (const d of ["overworld", "nether", "the_end"]) {
    try {
      for (const g of world.getDimension(d).getEntities({ type: GIZMO_ID })) {
        if (![...gizmos.values()].some((s) => s.gizmo?.id === g.id || s.feet?.id === g.id)) g.remove();
      }
    } catch {
      /* ignore */
    }
  }
}

// ---------- start / select / modes ----------
const TOOLS = ["npcstudio:tool_select", "npcstudio:tool_move", "npcstudio:tool_rotate", "npcstudio:tool_scale", "npcstudio:tool_axis", "npcstudio:tool_snap", "npcstudio:tool_undo", "npcstudio:tool_options", "npcstudio:tool_done"];
const MODE_SLOT = { select: 0, pos: 1, rot: 2, scale: 3 };

function begin(player, target, back, mode = "select") {
  if (gizmos.has(player.id)) return;
  if (!swapHotbar(player, TOOLS)) {
    msg(player, "§cThe gizmo needs your hotbar for its tools. Free up some inventory space (up to 9 slots) and try again.");
    return;
  }
  editorHudReset(player); // the gizmo needs the hotbar at once
  const r0 = player.getRotation();
  const s = {
    player, target, mode: "select", axis: 0, last: { x: r0.x, y: r0.y }, sneak: player.isSneaking, jump: player.isJumping,
    back, grace: 4, walk: poseWalkOn(player), undo: [], first: new Map(), grab: undefined, dirty: new Set(), space: stateFor(player).space,
    // V4.37 scope: the gizmo only grabs what you chose. Started on an effect = that effect only;
    // otherwise the NPC it started on + your selected NPCs / mobs / block props (nothing selected = any)
    scopeFx: target?.kind === "fx" ? target.fx.id : undefined, startNpc: target?.npc?.id
  };
  gizmos.set(player.id, s);
  if (!s.walk) setWalk(player, false);
  player.setDynamicProperty("npcstudio:gizmo", true);
  setMode(player, s, mode);
  try {
    player.selectedSlotIndex = MODE_SLOT[s.mode];
  } catch {
    /* ignore */
  }
  sfx(player, "start");
  s.run = system.runInterval(() => tickGizmo(player, s), 1);
  return s;
}
/** Pose Mode on an NPC (starts on its last body part). */
export function startGizmo(player, npc, back) {
  const st = stateFor(player);
  const i = st.bone === ROOT_I ? 2 : st.bone;
  return begin(player, npc ? tBone(npc, i) : undefined, back);
}
/** The gizmo on a FX Lab effect. mode "pos" grabs it at once (like Blender after adding an object). */
export function startFxGizmo(player, fx, back, mode = "select") {
  return begin(player, tFx(fx), back, mode);
}

function endGrab(s) {
  if (!s.grab) return;
  s.grab = undefined;
  for (const id of s.dirty) {
    const t = s.target && tEntity(s.target)?.id === id ? s.target : undefined;
    if (t && t.kind === "fx" && tValid(t)) rebuildChain(t.fx);
  }
  s.dirty.clear();
}
function setMode(player, s, mode) {
  endGrab(s);
  if (s.mode === mode) return;
  if (mode === "scale" && (s.target?.kind === "bone" || s.target?.kind === "joint")) {
    // body parts have no size of their own: scale the whole NPC
    s.target = tNpc(s.target.npc);
    actionbar(player, "§7Scale works on the whole NPC or an effect.");
  }
  if (mode === "pos" && s.target?.kind === "joint") {
    // a joint only bends: moving it moves its arm / leg
    s.target = tBone(s.target.npc, limbI(s.target.limb));
    actionbar(player, "§7Elbows and knees bend with Rotate; Move moves the whole arm / leg.");
  }
  s.mode = mode;
  const r = player.getRotation();
  s.last = { x: r.x, y: r.y };
  s.grace = 3;
  sfx(player, "click");
}
function backToModeSlot(player, s) {
  try {
    player.selectedSlotIndex = MODE_SLOT[s.mode];
  } catch {
    /* ignore */
  }
}

// ---------- the readout in the corner ----------
function gizmoReadout(s) {
  const st = stateFor(s.player);
  const t = s.target;
  const mode = { select: "§eSELECT", pos: "§6MOVE", rot: "§bROTATE", scale: "§dSCALE" }[s.mode];
  const flags = `${s.mode === "select" ? "" : ` ${AXES[s.axis]}`} §8· §7${s.space === "local" ? "Local" : "Global"}${st.snap ? " §8· §eSnap" : ""}`;
  const more = t?.kind === "npc" ? groupOf(s.player, t).length : 0;
  const sym = st.sym && (t?.kind === "joint" || PAIR[t?.key]) ? " §8· §dSymmetry" : "";
  const head = t && tValid(t) ? `§f§l${tName(t).toUpperCase()}§r${t.kind === "npc" ? ` §7(whole${more ? ` +${more} selected` : ""})` : ""} ${mode}${flags}${sym}` : `§7Nothing selected ${mode}`;
  let vals = "§7look at a body part, an elbow / knee, an NPC's feet or an effect";
  if (t && tValid(t) && isProj(t) && s.axis === 0 && (s.mode === "pos" || s.mode === "rot")) {
    vals = s.mode === "pos" ? "§6CARRY§f: it floats in front of you and flies the way you look" : "§bAIM§f: it points at whatever your crosshair is on";
  } else if (t && tValid(t) && s.mode !== "select") {
    const v = readT(t);
    if (t.kind === "joint") vals = `§fBend §b${Math.round(v.bend)}°`;
    else if (s.mode === "scale") vals = `§fSize §b${Math.round((t.kind === "fx" ? v.scale : v.scale) * 100)}%`;
    else if (s.mode === "rot") vals = t.kind === "fx" ? `§fTurn §b${Math.round(v.yaw)}° §fTilt §b${Math.round(v.pitch)}°` : `§cX§f${Math.round(v.rot[0])} §aY§f${Math.round(v.rot[1])} §9Z§f${Math.round(v.rot[2])}`;
    else if (t.kind === "bone") vals = `§cX§f${v.pos[0].toFixed(1)} §aY§f${v.pos[1].toFixed(1)} §9Z§f${v.pos[2].toFixed(1)}`;
    else vals = `§cX§f${v.loc.x.toFixed(2)} §aY§f${v.loc.y.toFixed(2)} §9Z§f${v.loc.z.toFixed(2)}`;
  }
  const pc = keysOn(s.player);
  const keys = s.mode === "select" ? "§72 Move · 3 Rotate · 4 Scale · 8 Options · 9 Done"
    : pc ? `§7${{ pos: "WASD move · Space / Shift up / down", rot: "A / D turn · W / S tilt · Space / Shift roll", scale: "W bigger · S smaller" }[s.mode]} · or look around · 9 Done`
    : "§7look around · 5 Axis · 6 Snap · 7 Undo · 9 Done";
  return `${head}\n${vals}\n${keys}`;
}

// ---------- hotbar ----------
/** Tapping a hotbar slot. */
export function gizmoHotbar(player, slot) {
  const s = gizmos.get(player.id);
  if (!s) return false;
  if (slot === MODE_SLOT[s.mode]) return true;
  switch (slot) {
    case 0: setMode(player, s, "select"); break;
    case 1: setMode(player, s, "pos"); break;
    case 2: setMode(player, s, "rot"); break;
    case 3: setMode(player, s, "scale"); break;
    case 4: gizmoToolUse(player, "npcstudio:tool_axis"); backToModeSlot(player, s); break;
    case 5: gizmoToolUse(player, "npcstudio:tool_snap"); backToModeSlot(player, s); break;
    case 6: gizmoToolUse(player, "npcstudio:tool_undo"); backToModeSlot(player, s); break;
    case 7: backToModeSlot(player, s); openGizmoOptions(player, s); break;
    case 8: endGizmo(player, true); break;
    default: backToModeSlot(player, s);
  }
  return true;
}

/** Tapping the screen while holding a tool (handy on mobile). */
export function gizmoToolUse(player, itemId) {
  const s = gizmos.get(player.id);
  if (!s) return;
  const st = stateFor(player);
  switch (itemId) {
    case "npcstudio:tool_select": setMode(player, s, "select"); break;
    case "npcstudio:tool_move": setMode(player, s, "pos"); break;
    case "npcstudio:tool_rotate": setMode(player, s, "rot"); break;
    case "npcstudio:tool_scale": setMode(player, s, "scale"); break;
    case "npcstudio:tool_axis":
      endGrab(s);
      s.axis = (s.axis + 1) % AXES.length;
      sfx(player, "click");
      break;
    case "npcstudio:tool_snap":
      endGrab(s);
      st.snap = !st.snap;
      actionbar(player, st.snap ? `§eSnap on§7: ${SNAP_MOVE_LABEL[st.snapMove]} · ${SNAP_ROT[st.snapRot]}° · ${Math.round(SNAP_SCALE[st.snapScale] * 100)}%` : "§7Snap off: moves freely.");
      sfx(player, "click");
      break;
    case "npcstudio:tool_undo":
      undoStep(player, s);
      break;
    case "npcstudio:tool_options":
      openGizmoOptions(player, s);
      break;
    case "npcstudio:tool_done":
      endGizmo(player, true);
      break;
    case "npcstudio:tool_cancel":
      endGizmo(player, false);
      break;
  }
}

function undoStep(player, s) {
  endGrab(s);
  const sn = s.undo.pop();
  if (!sn) return sfx(player, "error");
  restore(sn);
  sfx(player, "pose");
}

// ---------- the transform ----------
const camRight = (yaw) => {
  const y = (yaw * Math.PI) / 180;
  return { x: -Math.cos(y), y: 0, z: -Math.sin(y) };
};
/** The axis a transform runs along: world X / Y / Z (Global) or the NPC's / effect's own (Local). */
function axisVec(s, a) {
  if (a === 2) return { x: 0, y: 1, z: 0 };
  let yaw = 0;
  if (s.space === "local") yaw = s.target.kind === "fx" ? Number(readFx(s.target.fx).yaw) : tEntity(s.target).getRotation().y;
  const r = right(yaw), f = forward(yaw);
  return a === 1 ? { x: -r.x, y: 0, z: -r.z } : { x: f.x, y: 0, z: f.z };
}
const snapTo = (v, step) => Math.round(v / step) * step;

// ---------- symmetry (Java's pose symmetry): edit one side, the other side mirrors it ----------
const PAIR = { right_arm: "left_arm", left_arm: "right_arm", right_leg: "left_leg", left_leg: "right_leg" };
function mirrorEdit(st, t) {
  if (!st.sym || !t?.npc?.isValid) return;
  if (t.kind === "joint") return setBend(t.npc, t.k ^ 1, getBend(t.npc, t.k));
  const o = t.kind === "bone" ? PAIR[t.key] : undefined;
  if (!o) return;
  const r = getRot(t.npc, t.key), p = getPos(t.npc, t.key);
  setRot(t.npc, o, [r[0], -r[1], -r[2]]);
  setPos(t.npc, o, [-p[0], p[1], p[2]]);
}

// ---------- groups (Java's Apply To: all selected): a whole NPC brings the other selected NPCs along ----------
function groupOf(player, t) {
  if (t?.kind !== "npc") return [];
  try {
    const sel = getSelection(player);
    if (!sel.some((n) => n.id === t.npc.id)) return [];
    return sel.filter((n) => n.isValid && n.id !== t.npc.id);
  } catch {
    return [];
  }
}

function startGrab(s) {
  const t = s.target;
  const sn = snap(t);
  const group = groupOf(s.player, t);
  sn.group = group.map((n) => snap(tNpc(n)));
  s.undo.push(sn);
  if (s.undo.length > 40) s.undo.shift();
  if (!s.first.has(tEntity(t).id)) s.first.set(tEntity(t).id, sn);
  for (const g of sn.group) if (!s.first.has(g.t.npc.id)) s.first.set(g.t.npc.id, g);
  if (t.kind !== "fx") pushUndo(t.npc); // the panel's Undo works too
  for (const n of group) pushUndo(n);
  s.grab = { base: readT(t), acc: [0, 0, 0], group: group.map((n) => ({ n, loc: { ...n.location }, rot: getRot(n, "root"), scale: getScale(n) })) };
}

// ---------- projectiles: carry and aim (no fiddling with angles) ----------
const isProj = (t) => t?.kind === "fx" && fxKind(t.fx)?.group === "proj";
/** Free axis on a projectile: Move carries it in front of you, pointing the way you look;
 *  Rotate points it at whatever is under your crosshair (a block, an NPC, a mob). */
function projAim(player, s, t) {
  const e = t.fx, k = fxKind(e), eye = player.getHeadLocation(), dir = player.getViewDirection();
  if (s.mode === "pos") {
    if (s.grab.carry === undefined) s.grab.carry = clamp(Math.hypot(e.location.x - eye.x, e.location.y - eye.y, e.location.z - eye.z), 1.5, 12);
    const c = s.grab.carry;
    moveEntity(s, e, { x: eye.x + dir.x * c, y: eye.y + dir.y * c, z: eye.z + dir.z * c });
    if (k?.aim) writeFx(e, anglesOf(dir));
  } else {
    let to;
    try {
      const hit = player.getEntitiesFromViewDirection({ maxDistance: 64 }).find((h) => h.entity.typeId !== FX_ID && h.entity.typeId !== GIZMO_ID);
      if (hit) to = { x: hit.entity.location.x, y: hit.entity.location.y + 1.1, z: hit.entity.location.z };
    } catch {
      /* ignore */
    }
    if (!to)
      try {
        const hit = player.getBlockFromViewDirection({ maxDistance: 64 });
        if (hit) {
          const b = hit.block, f = hit.faceLocation ?? { x: 0.5, y: 0.5, z: 0.5 };
          to = { x: Number(b.x ?? b.location?.x) + f.x, y: Number(b.y ?? b.location?.y) + f.y, z: Number(b.z ?? b.location?.z) + f.z };
        }
      } catch {
        /* ignore */
      }
    if (!to || ![to.x, to.y, to.z].every(Number.isFinite)) to = { x: eye.x + dir.x * 32, y: eye.y + dir.y * 32, z: eye.z + dir.z * 32 };
    const d = { x: to.x - e.location.x, y: to.y - e.location.y, z: to.z - e.location.z };
    if (Math.hypot(d.x, d.y, d.z) < 0.3) return;
    writeFx(e, anglesOf(d));
  }
  s.dirty.add(e.id);
}

function applyDelta(player, s, dPitch, dYaw) {
  const st = stateFor(player);
  const t = s.target;
  if (!s.grab) startGrab(s);
  if (isProj(t) && s.axis === 0 && (s.mode === "pos" || s.mode === "rot")) return projAim(player, s, t);
  const g = s.grab, k = Number(st.sens) || 1;
  if (s.mode === "scale") {
    g.acc[0] += (dYaw - dPitch) * 0.01 * k;
    let v = g.base.scale * Math.exp(g.acc[0]);
    if (st.snap) v = snapTo(v, SNAP_SCALE[st.snapScale]);
    if (t.kind === "fx") {
      writeFx(t.fx, { scale: v });
      s.dirty.add(t.fx.id);
    } else {
      setScale(t.npc, clamp(v, 0.1, 5));
      for (const m of g.group) if (m.n.isValid) setScale(m.n, clamp(m.scale * (v / (g.base.scale || 1)), 0.1, 5));
    }
    return;
  }
  if (t.kind === "joint") {
    // any axis bends; looking up folds the joint
    g.acc[0] += (s.axis === 0 ? -dPitch : -(dPitch + dYaw)) * k;
    const step = st.snap ? SNAP_ROT[st.snapRot] : 0;
    setBend(t.npc, t.k, clamp(g.base.bend + (step ? snapTo(g.acc[0], step) : g.acc[0]), BEND_MIN, BEND_MAX));
    mirrorEdit(st, t);
    return;
  }
  if (s.mode === "rot") {
    if (t.kind === "fx") {
      if (s.axis === 3) return actionbar(player, "§7Effects turn (Y) and tilt (X), they don't roll.");
      if (s.axis === 0 || s.axis === 2) g.acc[1] += (s.axis === 0 ? dYaw : dYaw + dPitch) * k;
      if (s.axis === 0 || s.axis === 1) g.acc[0] += (s.axis === 0 ? dPitch : dYaw + dPitch) * k;
      const step = st.snap ? SNAP_ROT[st.snapRot] : 0;
      const q = (v) => (step ? snapTo(v, step) : v);
      writeFx(t.fx, { yaw: g.base.yaw + q(g.acc[1]), pitch: clamp(g.base.pitch + q(g.acc[0]), -90, 90) });
      s.dirty.add(t.fx.id);
      return;
    }
    if (s.axis === 0) {
      g.acc[0] += dPitch * k;
      g.acc[1] += dYaw * k;
    } else g.acc[s.axis - 1] += (dPitch + dYaw) * k;
    const step = st.snap ? SNAP_ROT[st.snapRot] : 0;
    const rot = g.base.rot.map((b, i) => clamp(b + (step ? snapTo(g.acc[i], step) : g.acc[i]), -180, 180));
    setRot(t.npc, t.kind === "npc" ? "root" : t.key, /** @type {[number, number, number]} */ (rot));
    for (const m of g.group)
      if (m.n.isValid) setRot(m.n, "root", /** @type {[number, number, number]} */ (m.rot.map((b, i) => clamp(b + rot[i] - g.base.rot[i], -180, 180))));
    mirrorEdit(st, t);
    return;
  }
  // move
  if (t.kind === "bone") {
    const m = 0.12 * k;
    if (s.axis === 0) {
      g.acc[0] -= dYaw * m;
      g.acc[1] -= dPitch * m;
    } else g.acc[s.axis - 1] += (dPitch + dYaw) * m;
    const step = st.snap ? SNAP_MOVE[st.snapMove] * 16 : 0; // pixels
    const pos = g.base.pos.map((b, i) => clamp(b + (step ? snapTo(g.acc[i], step) : g.acc[i]), -POS_LIMIT, POS_LIMIT));
    setPos(t.npc, t.key, /** @type {[number, number, number]} */ (pos.map(snapPos)));
    mirrorEdit(st, t);
    return;
  }
  // whole NPC / effect: the thing stays under your crosshair (moves as far as your view turns at its distance)
  const e = tEntity(t), eye = player.getHeadLocation();
  const dist = Math.max(1, Math.hypot(e.location.x - eye.x, e.location.y - eye.y, e.location.z - eye.z));
  const m = ((dist * Math.PI) / 180) * k;
  const R = camRight(player.getRotation().y);
  let d;
  if (s.axis === 0) d = { x: R.x * dYaw * m, y: -dPitch * m, z: R.z * dYaw * m };
  else {
    const ax = axisVec(s, s.axis);
    const sx = ax.x * R.x + ax.z * R.z, sy = ax.y;
    const n = Math.hypot(sx, sy);
    const amt = n > 0.25 ? ((dYaw * sx - dPitch * sy) / n) * m : -dPitch * m;
    d = { x: ax.x * amt, y: ax.y * amt, z: ax.z * amt };
  }
  g.acc[0] += d.x;
  g.acc[1] += d.y;
  g.acc[2] += d.z;
  const step = st.snap ? SNAP_MOVE[st.snapMove] : 0;
  const q = (v) => (step ? snapTo(v, step) : v);
  moveEntity(s, e, { x: g.base.loc.x + q(g.acc[0]), y: g.base.loc.y + q(g.acc[1]), z: g.base.loc.z + q(g.acc[2]) });
  for (const m of g.group) {
    try {
      if (m.n.isValid) m.n.teleport({ x: m.loc.x + q(g.acc[0]), y: m.loc.y + q(g.acc[1]), z: m.loc.z + q(g.acc[2]) });
    } catch {
      /* ignore */
    }
  }
}

/** PC keys on the selection, every tick they are held (one undo step per grab, like the mouse). */
function keyNudge(player, s, k) {
  const t = s.target;
  if (!tValid(t)) return;
  if (!s.grab) startGrab(s);
  const st = stateFor(player), sp = Number(st.sens) || 1;
  const fwdKey = k.y > 0.2 ? 1 : k.y < -0.2 ? -1 : 0, sideKey = k.x > 0.2 ? 1 : k.x < -0.2 ? -1 : 0, upKey = k.up ? 1 : k.down ? -1 : 0;
  if (s.mode === "scale") {
    const dir = fwdKey || upKey;
    if (!dir) return;
    const f = 1 + 0.012 * sp * dir;
    if (t.kind === "fx") {
      writeFx(t.fx, { scale: clamp(Number(readFx(t.fx).scale) * f, 0.1, 10) });
      s.dirty.add(t.fx.id);
    } else {
      setScale(t.npc, clamp(getScale(t.npc) * f, 0.1, 5));
      for (const m of s.grab.group ?? []) if (m.n.isValid) setScale(m.n, clamp(getScale(m.n) * f, 0.1, 5));
    }
    return;
  }
  if (s.mode === "rot") {
    const a = 2 * sp;
    if (t.kind === "joint") {
      if (fwdKey) setBend(t.npc, t.k, clamp(getBend(t.npc, t.k) + fwdKey * 3, BEND_MIN, BEND_MAX));
      return mirrorEdit(st, t);
    }
    if (t.kind === "fx") {
      const o = readFx(t.fx);
      writeFx(t.fx, { yaw: Number(o.yaw) + sideKey * a, pitch: clamp(Number(o.pitch) - fwdKey * a, -90, 90) });
      s.dirty.add(t.fx.id);
      return;
    }
    const bone = t.kind === "npc" ? "root" : t.key;
    const r = getRot(t.npc, bone), d = [-fwdKey * a, sideKey * a, upKey * a];
    setRot(t.npc, bone, /** @type {[number, number, number]} */ (r.map((v, i) => clamp(v + d[i], -180, 180))));
    if (t.kind === "npc")
      for (const m of s.grab.group ?? []) if (m.n.isValid) setRot(m.n, "root", /** @type {[number, number, number]} */ (getRot(m.n, "root").map((v, i) => clamp(v + d[i], -180, 180))));
    return mirrorEdit(st, t);
  }
  // move: W / S along your view, A / D sideways, Space / Shift up / down
  const step = 0.06 * sp, yaw = player.getRotation().y, f = forward(yaw), r = right(yaw);
  const d = { x: (f.x * fwdKey + r.x * sideKey) * step, y: upKey * step, z: (f.z * fwdKey + r.z * sideKey) * step };
  if (t.kind === "npc" || t.kind === "fx") {
    const e = tEntity(t);
    moveEntity(s, e, { x: e.location.x + d.x, y: e.location.y + d.y, z: e.location.z + d.z });
    if (t.kind === "npc")
      for (const m of s.grab.group ?? []) {
        try {
          if (m.n.isValid) m.n.teleport({ x: m.n.location.x + d.x, y: m.n.location.y + d.y, z: m.n.location.z + d.z });
        } catch {
          /* ignore */
        }
      }
    return;
  }
  // a body part: the same move in the NPC's own pixels
  const npc = t.npc, key = t.kind === "joint" ? t.limb : t.key, sc = getScale(npc) || 1, ny = npc.getRotation().y;
  const nr = right(ny), nf = forward(ny);
  const px = (-(d.x * nr.x + d.z * nr.z) * 16) / sc, py = (d.y * 16) / sc, pz = (-(d.x * nf.x + d.z * nf.z) * 16) / sc;
  const p = getPos(npc, key);
  setPos(npc, key, /** @type {[number, number, number]} */ ([p[0] + px, p[1] + py, p[2] + pz].map((v) => clamp(v, -POS_LIMIT, POS_LIMIT))));
  mirrorEdit(st, t.kind === "joint" ? tBone(npc, limbI(t.limb)) : t);
}

function tickGizmo(player, s) {
  if (!player.isValid) return endGizmo(player, false);
  if (s.target && !tValid(s.target)) s.target = undefined;
  const rot = player.getRotation();
  const dPitch = rot.x - s.last.x;
  const dYaw = wrapDeg(rot.y - s.last.y);
  s.last = { x: rot.x, y: rot.y };

  if (s.hold && Math.abs(rot.x - s.hold.x) + Math.abs(wrapDeg(rot.y - s.hold.y)) > 10) s.hold = undefined;
  if (s.grace > 0) s.grace--;
  else if (s.mode === "select" && !s.hold) {
    const t = system.currentTick % 2 === 0 ? pickUnderCrosshair(player, s) : undefined; // every other tick is plenty
    if (t && t.id !== s.target?.id) {
      s.target = t;
      if (t.kind === "bone") stateFor(player).bone = t.i;
      sfx(player, "click");
    }
  } else if (s.target && (dPitch !== 0 || dYaw !== 0 || (s.grab && s.mode === "pos" && s.axis === 0 && isProj(s.target)))) applyDelta(player, s, dPitch, dYaw); // a carried projectile also follows you while you walk

  // PC keybinds (World > Controls): WASD / Space / Shift move, turn or size the selection
  const pcKeys = s.mode !== "select" && keysOn(player);
  if (pcKeys !== !!s.keyLock) {
    s.keyLock = pcKeys;
    setWalk(player, !pcKeys && s.walk); // the keys work the gizmo, not your feet
  }
  if (pcKeys && s.target && s.grace === 0) {
    const k = keys(player);
    if (k.any) keyNudge(player, s, k);
  }
  // Sneak = done, Jump = cancel (rising edges) — only in the frozen mode; walking needs both keys
  if (s.grace === 0 && !s.walk && !pcKeys) {
    const sneaking = player.isSneaking;
    const jumping = player.isJumping;
    if (sneaking && !s.sneak) return endGizmo(player, true);
    if (jumping && !s.jump) return endGizmo(player, false);
    s.sneak = sneaking;
    s.jump = jumping;
  }
  syncGizmo(s);
  syncFeet(s);
  if (system.currentTick % 2 === 0) corner(player, gizmoReadout(s));
}

// ---------- Options (slot 8) ----------
/** Choose a target from a menu: the crosshair leaves it alone until you look somewhere else. */
function choose(player, s, t) {
  s.target = t;
  if (t?.npc) s.startNpc = t.npc.id; // picked from the list: it is yours to grab now
  else if (t?.kind === "fx" && s.scopeFx !== undefined) s.scopeFx = t.fx.id;
  const r = player.getRotation();
  s.hold = { x: r.x, y: r.y };
}
function openGizmoOptions(player, s) {
  endGrab(s);
  const st = stateFor(player);
  const t = s.target && tValid(s.target) ? s.target : undefined;
  const resume = () => {
    const r = player.getRotation();
    s.last = { x: r.x, y: r.y };
    s.grace = 3;
    backToModeSlot(player, s);
  };
  const again = () => openGizmoOptions(player, s);
  const m = menu("Gizmo Options", t ? `§7Selected: §f${tName(t)}${t.kind === "npc" ? " §7(whole NPC)" : ""}` : "§7Nothing selected.").reopen(again);
  m.btn("Back To The Gizmo", ICON("gizmo"), resume);
  if (t) {
    m.section("sel", "Selection", ICON("move"));
    if (t.kind === "bone" || t.kind === "joint") m.btn("Select The Whole NPC", ICON("crowd"), () => (choose(player, s, tNpc(t.npc)), resume()));
    if (t.kind === "joint") m.btn(`Select The ${BONES[limbI(t.limb)].label}`, ICON("pose_manual"), () => (choose(player, s, tBone(t.npc, limbI(t.limb))), resume()));
    if (t.kind === "bone" && JOINTS.some((j) => j.limb === t.key) && isPlayerShaped(t.npc))
      m.btn(`Select The ${t.key.endsWith("arm") ? "Elbow" : "Knee"}`, ICON("pose_manual"), () => (choose(player, s, tJoint(t.npc, JOINTS.findIndex((j) => j.limb === t.key))), resume()));
    m.btn("Type Exact Numbers", ICON("sliders"), () => typeExact(player, s, t, resume));
    const whole = t.kind === "npc" || t.kind === "fx";
    if (whole) m.btn("Duplicate And Move It", ICON("clone"), () => duplicate(player, s, t, resume));
    if (whole) m.btn("Drop To The Ground", ICON("spawn"), () => (dropToGround(s, t), resume()));
    m.trio("Reset", [
      { text: "Move", fn: () => (resetPart(s, t, "pos"), resume()) },
      { text: "Turn", fn: () => (resetPart(s, t, "rot"), resume()) },
      { text: "Size", fn: () => (resetPart(s, t, "scale"), resume()) }
    ]);
  }
  m.section("view", "Axes, Snap & Symmetry", ICON("tool_axis"));
  m.toggle("Symmetry (left = right)", st.sym, () => ((st.sym = !st.sym), mirrorEdit(st, t), again()));
  m.choices("Axes", ["Local", "Global"], s.space === "local" ? 0 : 1, (i) => {
    s.space = st.space = i === 0 ? "local" : "global";
  });
  m.toggle("Snap", st.snap, () => ((st.snap = !st.snap), again()));
  m.cycle("Move step", SNAP_MOVE_LABEL[st.snapMove], (d) => (st.snapMove = (st.snapMove + d + SNAP_MOVE.length) % SNAP_MOVE.length));
  m.cycle("Turn step", `${SNAP_ROT[st.snapRot]}°`, (d) => (st.snapRot = (st.snapRot + d + SNAP_ROT.length) % SNAP_ROT.length));
  m.cycle("Size step", `${Math.round(SNAP_SCALE[st.snapScale] * 100)}%`, (d) => (st.snapScale = (st.snapScale + d + SNAP_SCALE.length) % SNAP_SCALE.length));
  const near = SENS.reduce((b, v, i) => (Math.abs(v - st.sens) < Math.abs(SENS[b] - st.sens) ? i : b), 1);
  m.choices("Speed", SENS_LABEL, near, (i) => (st.sens = SENS[i]));
  m.section("exit", "Finish", ICON("done"));
  m.toggle("Walk While Posing", s.walk, () => {
    s.walk = !s.walk;
    setPoseWalk(player, s.walk);
    setWalk(player, s.walk);
    again();
  });
  m.btn("§cCancel All Changes", ICON("clear_x"), () => endGizmo(player, false));
  m.btn("Done", ICON("done"), () => endGizmo(player, true));
  m.show(player);
}

function remember(s, t) {
  const sn = snap(t);
  s.undo.push(sn);
  if (!s.first.has(tEntity(t).id)) s.first.set(tEntity(t).id, sn);
  if (t.kind !== "fx") pushUndo(t.npc);
}
function resetPart(s, t, what) {
  remember(s, t);
  if (t.kind === "joint") {
    setBend(t.npc, t.k, 0);
    mirrorEdit(stateFor(s.player), t);
  } else if (t.kind === "bone") {
    if (what === "rot") setRot(t.npc, t.key, [0, 0, 0]);
    else if (what === "pos") setPos(t.npc, t.key, [0, 0, 0]);
    else setScale(t.npc, 0.9375);
    mirrorEdit(stateFor(s.player), t);
  } else if (t.kind === "npc") {
    if (what === "rot") setRot(t.npc, "root", [0, 0, 0]);
    else if (what === "scale") setScale(t.npc, 0.9375);
    else setPos(t.npc, "root", [0, 0, 0]);
  } else {
    if (what === "rot") writeFx(t.fx, { yaw: 0, pitch: 0 });
    else if (what === "scale") writeFx(t.fx, { scale: 1 });
    rebuildChain(t.fx);
  }
}
function dropToGround(s, t) {
  const e = tEntity(t);
  try {
    const hit = e.dimension.getBlockFromRay(e.location, { x: 0, y: -1, z: 0 }, { maxDistance: 64, includeLiquidBlocks: false });
    if (!hit) return;
    remember(s, t);
    const b = hit.block;
    s.target = t;
    s.grab = undefined;
    moveEntity(s, e, { x: e.location.x, y: Number(b.y ?? b.location?.y) + 1, z: e.location.z });
  } catch {
    /* ignore */
  }
}
function duplicate(player, s, t, resume) {
  if (t.kind === "fx") {
    const c = duplicateFx(t.fx);
    if (c) {
      s.target = tFx(c);
      if (s.scopeFx !== undefined) s.scopeFx = c.id; // the copy is what you work on now
      s.cand = undefined;
      setMode(player, s, "pos");
    }
    return resume();
  }
  const before = new Set(t.npc.dimension.getEntities({ families: [NPC_FAMILY], location: t.npc.location, maxDistance: 6 }).map((n) => n.id));
  cloneNpc(player, t.npc);
  system.runTimeout(() => {
    cleanupGizmos(); // the copy is a structure of the NPC's spot: it may carry a copy of the gizmo too
    const copy = t.npc.dimension.getEntities({ families: [NPC_FAMILY], location: t.npc.location, maxDistance: 6 }).find((n) => !before.has(n.id));
    if (copy) {
      s.target = tNpc(copy);
      s.startNpc = copy.id;
      s.cand = undefined;
      setMode(player, s, "pos");
    }
    resume();
  }, 2);
}
function typeExact(player, s, t, resume) {
  const v = readT(t);
  const f = modal(`Exact numbers · ${tName(t)}`);
  if (t.kind === "fx") {
    f.slider("yaw", "Turn (°)", -180, 180, 1, Math.round(v.yaw)).slider("pitch", "Tilt (°)", -90, 90, 1, Math.round(v.pitch)).slider("scale", "Size (%)", 10, 1000, 5, Math.round(v.scale * 100));
  } else if (t.kind === "npc") {
    ["X", "Y", "Z"].forEach((a, i) => f.slider(`r${i}`, `Rotation ${a} (°)`, -180, 180, 1, Math.round(v.rot[i])));
    f.slider("scale", "Size (%)", 10, 500, 5, Math.round(v.scale * 100));
  } else if (t.kind === "joint") {
    f.slider("bend", "Bend (°)", BEND_MIN, BEND_MAX, 3, Math.round(v.bend));
  } else {
    ["X", "Y", "Z"].forEach((a, i) => f.slider(`r${i}`, `Rotation ${a} (°)`, -180, 180, 1, Math.round(v.rot[i])));
    ["X", "Y", "Z"].forEach((a, i) => f.slider(`p${i}`, `Move ${a} (px)`, -POS_LIMIT, POS_LIMIT, 0.25, v.pos[i]));
  }
  f.show(player, (r) => {
    if (!tValid(t)) return resume();
    remember(s, t);
    if (t.kind === "fx") {
      writeFx(t.fx, { yaw: r.yaw, pitch: r.pitch, scale: r.scale / 100 });
      rebuildChain(t.fx);
    } else if (t.kind === "npc") {
      setRot(t.npc, "root", [r.r0, r.r1, r.r2]);
      setScale(t.npc, r.scale / 100);
    } else if (t.kind === "joint") {
      setBend(t.npc, t.k, Number(r.bend));
      mirrorEdit(stateFor(player), t);
    } else {
      setRot(t.npc, t.key, [r.r0, r.r1, r.r2]);
      setPos(t.npc, t.key, /** @type {[number, number, number]} */ ([r.p0, r.p1, r.p2].map(snapPos)));
      mirrorEdit(stateFor(player), t);
    }
    resume();
  }, resume);
}

// ---------- finishing ----------
export function endGizmo(player, apply) {
  const s = gizmos.get(player.id);
  if (!s) return;
  endGrab(s);
  gizmos.delete(player.id);
  system.clearRun(s.run);
  for (const e of [s.gizmo, s.feet]) {
    try {
      if (e?.isValid) e.remove();
    } catch {
      /* ignore */
    }
  }
  if (!apply) for (const sn of s.first.values()) restore(sn);
  if (player.isValid) {
    clearCorner(player);
    restoreHotbar(player);
    setWalk(player, true);
    player.setDynamicProperty("npcstudio:gizmo", undefined);
    actionbar(player, apply ? "§aDone." : "§cCancelled — changes undone.");
    sfx(player, apply ? "ok" : "click");
  }
  if (!player.isValid) return;
  const npc = s.target?.kind !== "fx" && s.target ? s.target.npc : undefined;
  system.runTimeout(() => {
    if (s.back) return s.back();
    if (npc?.isValid) openPoseEditor(player, npc);
  }, 6);
}

/** Safety net: if someone left the world mid-edit, give walking and their hotbar back. */
export function restoreAfterRejoin(player) {
  if (gizmos.has(player.id)) return;
  if (player.getDynamicProperty("npcstudio:gizmo")) {
    setWalk(player, true);
    player.setDynamicProperty("npcstudio:gizmo", undefined);
  }
  restoreHotbar(player);
}
