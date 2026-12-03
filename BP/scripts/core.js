/**
 * NPC Studio — core.js (shared constants + helpers)
 * Copyright (c) 2026 NoxeelMC.
 */
import { world, system, InputPermissionCategory, HudVisibility, Entity } from "@minecraft/server";
import { ActionFormData, ModalFormData, MessageFormData } from "@minecraft/server-ui";
import * as ui from "@minecraft/server-ui";
import { keysOn, keys } from "./input.js";

export const NPC_ID = "npcstudio:npc";
export const NPC_FAMILY = "npcstudio_npc";

// ---------- entity properties read back right after they change ----------
// Minecraft applies setProperty on the NEXT tick: reading it in the same tick still gives the old value.
// The panel redraws at once after a tap, so a checkbox could show the old state, and two changes to the
// same packed property in one tick (look, flags) could undo each other. Every add-on read now sees the
// value it just wrote, until the game has caught up.
const pendingProps = new Map(); // `${entity.id}|${key}` -> { v, t }
try {
  const realSet = Entity.prototype.setProperty;
  const realGet = Entity.prototype.getProperty;
  Entity.prototype.setProperty = function (key, value) {
    realSet.call(this, key, value);
    pendingProps.set(`${this.id}|${key}`, { v: value, t: system.currentTick });
  };
  Entity.prototype.getProperty = function (key) {
    const k = `${this.id}|${key}`;
    const p = pendingProps.get(k);
    if (p) {
      if (system.currentTick - p.t <= 2) return p.v;
      pendingProps.delete(k);
    }
    return realGet.call(this, key);
  };
  system.runInterval(() => {
    const now = system.currentTick;
    for (const [k, p] of pendingProps) if (now - p.t > 2) pendingProps.delete(k);
  }, 40);
} catch (e) {
  console.warn(`[NPC Studio] property cache off: ${e}`);
}
export const WAND_ID = "npcstudio:wand";
export const CAMERA_ID = "npcstudio:camera_marker";
export const CAMERA_TOOL_ID = "npcstudio:camera_tool";
export const MOB_TOOL_ID = "npcstudio:mob_tool";
export const MOB_TAG = "npcstudio_mob";
export const HANDBOOK_ID = "npcstudio:handbook";
export const MONITOR_ID = "npcstudio:monitor";
export const STAMP_ID = "npcstudio:stamp";
export const ROTATOR_ID = "npcstudio:rotator";
export const TELEPORTER_ID = "npcstudio:teleporter";
export const TOOL_IDS = [WAND_ID, CAMERA_TOOL_ID, MOB_TOOL_ID, HANDBOOK_ID, MONITOR_ID, STAMP_ID, ROTATOR_ID, TELEPORTER_ID];
export const CAM_PRESET = "npcstudio:cam_free";

// Every feature button uses NPC Studio's own drawn icon set (tools/make_icons.py).
export const ICON = (name) => `textures/ui/npcstudio/icon_${name}`;

// ---------- sound effects ----------
const SOUNDS = {
  error: ["mob.villager.no", 1, 1],
  ok: ["random.orb", 0.35, 1.6],
  click: ["random.click", 0.25, 1.4],
  shutter: ["camera.take_picture", 0.9, 1],
  open: ["item.book.page_turn", 0.6, 1.1],
  equip: ["armor.equip_diamond", 0.8, 1],
  trim: ["smithing_table.use", 0.7, 1],
  pose: ["random.pop", 0.4, 1.3],
  start: ["beacon.activate", 0.5, 1.4],
  bell: ["note.bell", 0.6, 1.2]
};
export function sfx(player, kind) {
  const s = SOUNDS[kind];
  if (!s) return;
  try {
    player.playSound(s[0], { volume: s[1], pitch: s[2] });
  } catch {
    /* ignore */
  }
}

// ---------- safe event subscription: one missing/renamed API must never kill the whole script ----------
export function safeOn(getEvent, handler, label) {
  try {
    const ev = getEvent();
    if (ev && typeof ev.subscribe === "function") {
      ev.subscribe((e) => {
        try {
          handler(e);
        } catch (err) {
          console.warn(`[NPC Studio] ${label} handler error: ${err}`);
        }
      });
    } else {
      console.warn(`[NPC Studio] Event "${label}" isn't available on this game version — skipped.`);
    }
  } catch (e) {
    console.warn(`[NPC Studio] Failed to subscribe to "${label}": ${e}`);
  }
}

// ---------- math ----------
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const round = (v, step) => Math.round(v / step) * step;
export const wrapDeg = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
export const toRad = (d) => (d * Math.PI) / 180;
export const toDeg = (r) => (r * 180) / Math.PI;

export const EASE = {
  linear: (t) => t,
  smooth: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
  in: (t) => t * t * t,
  out: (t) => 1 - Math.pow(1 - t, 3),
  inout: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  back: (t) => {
    const c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  snap: (t) => 1 - Math.pow(1 - t, 6)
};
export const EASE_KEYS = ["smooth", "linear", "in", "out", "inout", "back", "snap"];
export const EASE_LABELS = ["Smooth (in-out sine)", "Linear", "Ease in", "Ease out", "Strong in-out", "Overshoot", "Snap"];

export const v3 = (x, y, z) => ({ x, y, z });
export const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const scale3 = (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s });
export const lerp3 = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) });
export const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Minecraft yaw convention: forward(yaw) = (-sin, cos). */
export function forward(yawDeg) {
  const r = toRad(yawDeg);
  return { x: -Math.sin(r), z: Math.cos(r) };
}
export function right(yawDeg) {
  const r = toRad(yawDeg);
  return { x: -Math.cos(r), z: -Math.sin(r) };
}
/** Point on a horizontal circle around `center`, where angle uses the same convention as yaw. */
export function orbitPoint(center, radius, angleDeg, dy = 0) {
  const f = forward(angleDeg);
  return { x: center.x + f.x * radius, y: center.y + dy, z: center.z + f.z * radius };
}
/** Catmull-Rom interpolation between p1 and p2. */
export function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return { x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y), z: f(p0.z, p1.z, p2.z, p3.z) };
}

// ---------- json dynamic-property helpers ----------
export function getJson(holder, key, fallback) {
  try {
    const raw = holder.getDynamicProperty(key);
    return raw === undefined ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}
export function setJson(holder, key, value) {
  holder.setDynamicProperty(key, value === undefined ? undefined : JSON.stringify(value));
}

export function niceId(id) {
  return String(id ?? "").replace("minecraft:", "").replace(/_/g, " ");
}

// Locked NPCs ignore taps and the wand (V4: a dynamic property, the entity property slot went to the elbows)
export function isLocked(npc) {
  try {
    return !!npc.getDynamicProperty("npcstudio:locked");
  } catch {
    return false;
  }
}
export function setLocked(npc, on) {
  try {
    npc.setDynamicProperty("npcstudio:locked", on ? true : undefined);
  } catch {
    /* removed */
  }
}

export function npcsNear(player, radius = 64) {
  return [...player.dimension.getEntities({ families: [NPC_FAMILY], location: player.location, maxDistance: radius })];
}

export function npcLabel(npc) {
  return npc?.nameTag || "NPC";
}

// ---------- forms ----------
// Shows a form and retries while the player is busy (chat open, just used an item, etc.),
// which is the #1 reason "the menu didn't open" on mobile.
function showWithRetry(form, player, tries = 0) {
  return form.show(player).then((res) => {
    if (res.canceled && res.cancelationReason === "UserBusy" && tries < 40) {
      return new Promise((resolve) => system.runTimeout(resolve, 2)).then(() => showWithRetry(form, player, tries + 1));
    }
    if (tries > 0) tapLog(player, `§8[menu] opened after ${tries} busy ${tries === 1 ? "retry" : "retries"}`);
    return res;
  });
}

// ---------- tap log (/npcstudio:debug): what the game really sent for each tap, in chat ----------
const debugOn = new Set();
export function toggleDebug(player) {
  if (debugOn.has(player.id)) debugOn.delete(player.id);
  else debugOn.add(player.id);
  return debugOn.has(player.id);
}
function tapLog(player, text) {
  if (!debugOn.has(player.id)) return;
  try {
    player.sendMessage(text);
  } catch {
    /* player left */
  }
}

/**
 * Button menu where each button carries its own callback — no fragile index math.
 * menu(title, body).btn(text, icon, fn).back(fn).show(player)
 */
// Button labels: just the name. V3 panel: light text on dark buttons, so most colour codes are
// removed; §b (cyan) = active / on, §c (red) = delete. §a (green, "active" in V2) becomes cyan.
// Descriptions ("\n..." lines, "§8(...)" hints, trailing "(...)") are removed: the Handbook explains features.
export function cleanLabel(text) {
  if (typeof text !== "string") return text; // translated/raw labels (skin names)
  let t = text.split("\n")[0].replace(/§r/g, "");
  t = t.replace(/\s+(§[0-9a-fl])*§8.*$/, ""); // "Name §8(hint)"
  t = t.replace(/\s*\([^)]*\)\s*$/, ""); // "Name (hint)"
  t = t.replace(/§a/g, "§b").replace(/§([^bcl])/g, "");
  return t.trim();
}

// V3.2 editor: every NPC Studio menu uses one fixed button layout that RP/ui/server_form.json draws
// like the website editor (tools/make_ui.py):
//   0-5 tabs · 6-29 NPC heads (right rail, scrolls) · 30-37 bottom tools · 38+ rows, 4 buttons per row
// Each row is [main, a, b, c]. An empty label hides a slot. The tag at the start of a label picks the look.
// Every look has ONE tag of its own, because Bedrock's UI gets long and/or conditions wrong:
//   main: §o§r button row · §j§r§h§r open section · §j§r§i§r folded section · §e§r slot tile
//         §w§r checkbox (whole row is its button) · §q§r + §f§r field · §s§r slider · §t§r stepper
//         (§q§r rows: the row button covers only the label column, the controls sit right of it;
//          buttons must never overlap: overlapping live buttons crashed the game)
//   a:    §k§r small button (minus / previous)
//   b:    §y§r value box between a and c (slider: its picture is the track; field: the "Choose" box)
//   c:    §m§r small button (plus / next)
// Every form entry gets exactly ONE button in the UI: rows with 3 stacked buttons on one entry
// crashed the game (4.3-4.10).
const EDITOR_TAG = "§n§p§s§r";
export const TAB_MARK = "§u§r";
const PLAIN = "§o§r", HDR_OPEN = "§j§r§h§r", HDR_SHUT = "§j§r§i§r", TILE = "§e§r";
const CHECK = "§w§r", FIELD = "§q§r§f§r", SLIDE = "§q§r§s§r", STEP = "§q§r§t§r";
const A_SMALL = "§k§r", B_WIDE = "§y§r", C_SMALL = "§m§r";
// §a§r in a, b and c: three equal buttons across the control column (choices like Line / Square /
// Circle, slot tiles with an icon, X / Y / Z boxes)
const THIRD = "§a§r";
// 2 columns: the main entry (§d§r) is an empty spacer; a = left half, c = right half (§v§r)
const DUO = "§d§r", HALF = "§v§r";
const HALF_MAX = 13; // longest label that fits half a row
// Values start with §f: text that starts with a digit after the tag ("100%", "1.0") showed nothing
// in game (the UI formula seems to treat it as a number)
const V = "§f";
const RAIL_N = 24, BAR_N = 8, ROW_N = 22; // ROW_N must match tools/make_ui.py ROWN; + button 38 = hide / show the panel; rows start at 39
// Body tags (the body is a global binding, so the UI can read them anywhere):
//   §g§r  thirds grid over the free space      §x§r  panel hidden (only the › handle, grid, hint)
const GRID_TAG = "§g§r", MINI_TAG = "§x§r", CROSS_TAG = "§t§r"; // hooks.grid: 0 off, 1 thirds, 2 cross
const guideTag = (player) => ["", GRID_TAG, CROSS_TAG][Number(hooks.grid(player)) || 0] ?? "";

export const CHECKBOX = (on) => ICON(on ? "check_on" : "check_off");
export const SWITCH = CHECKBOX;
const TRACK = (frac) => `textures/ui/npcstudio/slider/s${String(clamp(Math.round(frac * 20), 0, 20)).padStart(2, "0")}`;

/** panel.js fills these in: default tabs, the NPC heads on the right and the bottom tools. */
const hooks = { tabs: (_player) => null, rail: (_player) => [], bar: (_player) => [], grid: (_player) => false, hudBusy: (_player) => false };
export function setEditorHooks(h) {
  Object.assign(hooks, h);
}

// Accordion: one section open at a time per screen. The open rows fit without scrolling, so a redraw
// (every tap closes the menu and opens a new one) never loses your place.
const pageMem = new Map(); // `${player.id}|${screen}|${sections}` -> page shown last
const openSection = new Map(); // `${player.id}|${screen}` -> Set of folded section ids (all open by default)

// The HUD (hotbar, touch buttons, crosshair) is hidden for as long as you stay in the editor, so it
// doesn't flash up in the short gap between two menus. It comes back a moment after the last one closes.
const hudHidden = new Set();
function editorHud(player, hide) {
  try {
    if (hide) {
      if (hudHidden.has(player.id) || hooks.hudBusy(player)) return;
      hudHidden.add(player.id);
      player.onScreenDisplay.setHudVisibility(HudVisibility.Hide);
    } else if (hudHidden.delete(player.id) && !hooks.hudBusy(player)) {
      player.onScreenDisplay.setHudVisibility(HudVisibility.Reset);
    }
  } catch {
    /* player left */
  }
}
/** Give the HUD back now (rejoin safety net, or a mode that needs the hotbar at once). */
export function editorHudReset(player) {
  hudHidden.delete(player.id);
  try {
    if (!hooks.hudBusy(player)) player.onScreenDisplay.setHudVisibility(HudVisibility.Reset);
  } catch {
    /* player left */
  }
}

// ---------- free look: while the Studio panel is open you can turn your view in the free space on the
// right (the menu screen lets touches through, RP/ui/server_form.json) but not walk, jump, break,
// place or hit. Tapping an NPC there selects it (viewport.js). ----------
const editing = new Set(); // player ids with the Studio panel open
const lockedByEditor = new Map(); // player.id -> categories we switched off
const LOCK_CATS = [InputPermissionCategory.LateralMovement, InputPermissionCategory.Jump, InputPermissionCategory.Sneak];
export function isEditing(player) {
  return editing.has(player.id);
}
const LOCK_INPUT = false; // free look is off until the panel works in game (it only matters with free look)
export function editorLock(player, on) {
  if (on) {
    editing.add(player.id);
    editorHud(player, true);
  } else {
    editing.delete(player.id);
    // still no menu a moment later = the player left the editor
    system.runTimeout(() => {
      if (player.isValid && !editing.has(player.id)) editorHud(player, false);
    }, 6);
  }
  if (!LOCK_INPUT) return;
  try {
    const perms = player.inputPermissions;
    if (on) {
      if (lockedByEditor.has(player.id)) return;
      // only switch off what is on now, so Pose Mode / camera view keep their own locks
      const cats = LOCK_CATS.filter((c) => perms.isPermissionCategoryEnabled(c));
      cats.forEach((c) => perms.setPermissionCategory(c, false));
      lockedByEditor.set(player.id, cats);
    } else {
      const cats = lockedByEditor.get(player.id) ?? [];
      lockedByEditor.delete(player.id);
      cats.forEach((c) => perms.setPermissionCategory(c, true));
    }
  } catch {
    /* player left */
  }
}

/** Marks a button action that keeps the player on the same screen (no onLeave). */
export function keep(fn) {
  fn.stay = true;
  return fn;
}

/** Numbers on value boxes: whole numbers stay whole, others get up to 2 decimals. */
export function fmtNum(v) {
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100);
}

/**
 * menu(title, body)
 *   .section(id, title, icon)              foldable section header; rows after it belong to it
 *   .btn(text, icon, fn)                   button row
 *   .field(label, value, icon, fn)         caption + "Choose" button showing the value
 *   .toggle(text, on, fn)                  caption + checkbox
 *   .slider(label, value, opts, set)       caption, -, track, +, value box; opts {min,max,step,unit}
 *   .cycle(label, value, step)             caption, <, value, >; step(dir) with dir = -1 / +1
 *   .reopen(fn)                            how to redraw after a slider / cycle tap (default: show again)
 *   .onLeave(fn)                           runs when the player leaves this screen (close, or any other button)
 *   .tabs(names, active, onTab) · .back(fn) · .grid() (kept for old callers) · .show(player)
 * Sliders and steppers redraw the same screen at once, so the NPC changes in the world while the
 * panel stays open on the left.
 */
/**
 * One live drag slider (DDUI CustomForm): set(value) runs while the player drags, done() when it closes.
 * Returns false when this game version has no live forms (the caller types the number instead).
 */
const HAS_DRAG = typeof ui.CustomForm === "function" && typeof ui.ObservableNumber === "function";
// ---------- look slider (V4.32): tap a number, the panel steps aside, turn your view to change it ----------
// The world stays in full view while the NPC changes (Mojang's live form covers the whole screen and
// no pack can move it). Turn left / right; Sneak or a Baton tap = done, Jump = back to where it was.
const lookDrags = new Map(); // player.id -> state
// V4.37 what tapping a number does: 0 Motion (look left / right to change it), 1 Manual (type the exact value)
const NUM_KEY = "npcstudio:num_input";
export const NUM_MODES = ["Motion (look)", "Manual (type)"];
export const getNumInput = (player) => (Number(player?.getDynamicProperty?.(NUM_KEY) ?? 0) === 1 ? 1 : 0);
export function setNumInput(player, m) {
  player.setDynamicProperty(NUM_KEY, m === 1 ? 1 : undefined);
}
export const inLookDrag = (player) => lookDrags.has(player.id);
export function endLookDrag(player, reopen = true) {
  const st = lookDrags.get(player.id);
  if (!st) return false;
  lookDrags.delete(player.id);
  system.clearRun(st.run);
  st.feet?.(true);
  try {
    player.onScreenDisplay.setActionBar(" ");
  } catch {
    /* left */
  }
  if (reopen) system.runTimeout(st.done, 2);
  return true;
}
function lookDrag(player, label, value, min, max, step, unit, set, done) {
  if (!player?.isValid || typeof player.getRotation !== "function") return false;
  endLookDrag(player, false);
  const r0 = player.getRotation();
  const st = { v: value, yaw: r0.y, sneak: player.isSneaking, jump: player.isJumping, done, run: 0, ko: 0, t: 0 };
  const pc = keysOn(player);
  const feet = (on) => {
    try {
      player.inputPermissions.setPermissionCategory(InputPermissionCategory.LateralMovement, on);
    } catch {
      /* older version */
    }
  };
  if (pc) feet(false); // A / D change the value, they don't walk you away
  st.feet = pc ? feet : undefined;
  const per = Math.max(1.5, 160 / Math.max(1, (max - min) / step)); // the whole range in about half a turn
  st.run = system.runInterval(() => {
    if (!player.isValid) return endLookDrag(player, false);
    const d = wrapDeg(player.getRotation().y - st.yaw);
    if (pc && st.t++ % 3 === 0) {
      // PC: A / D step the value down / up (hold to keep going)
      const k = keys(player);
      if (k.x > 0.2) st.ko++;
      else if (k.x < -0.2) st.ko--;
    }
    const n = clamp(Math.round((value + (Math.round(d / per) + st.ko) * step) / step) * step, min, max);
    if (n !== st.v) {
      st.v = n;
      try {
        set(n);
      } catch (e) {
        console.warn(`[NPC Studio] look slider ${label}: ${e}`);
      }
    }
    const fill = Math.round(((n - min) / (max - min || 1)) * 14);
    actionbar(player, `§f${label}  §8[§b${"|".repeat(fill)}§8${"|".repeat(14 - fill)}§8]  §b${fmtNum(n)}${unit}\n§7${pc ? "A / D or turn" : "turn left / right"}  ·  §aSneak§7 done  ·  §cJump§7 undo`);
    if (player.isSneaking && !st.sneak) return endLookDrag(player);
    if (player.isJumping && !st.jump) {
      try {
        set(value);
      } catch {
        /* ignore */
      }
      return endLookDrag(player);
    }
    st.sneak = player.isSneaking;
    st.jump = player.isJumping;
  }, 1);
  lookDrags.set(player.id, st);
  return true;
}

function dragSlider(player, label, value, min, max, step, unit, set, done, tries = 0) {
  if (!HAS_DRAG || !player) return false;
  try {
    const form = new ui.CustomForm(player, `${label}${unit ? ` (${unit})` : ""}`);
    const o = new ui.ObservableNumber(value, { clientWritable: true });
    let last = value;
    o.subscribe((v) => {
      const n = clamp(Math.round(v / step) * step, min, max);
      if (n === last) return;
      last = n;
      try {
        set(n);
      } catch (e) {
        console.warn(`[NPC Studio] drag ${label}: ${e}`);
      }
    });
    form.slider(label, o, min, max, { step });
    form.closeButton();
    form
      .show()
      .then((reason) => {
        if (reason === "UserBusy" && tries < 40) return void system.runTimeout(() => dragSlider(player, label, last, min, max, step, unit, set, done, tries + 1), 2);
        system.runTimeout(done, 2); // a new form can't open in the tick the old one closed
      })
      .catch(() => done());
    return true;
  } catch (e) {
    console.warn(`[NPC Studio] drag slider unavailable: ${e}`);
    return false;
  }
}

/** The panel tucked away: only a › handle on the left, the thirds grid and a hint. */
function showMini(player, reopen) {
  const form = new ActionFormData().title(EDITOR_TAG + "Studio").body(MINI_TAG + guideTag(player) + "Panel hidden");
  for (let i = 0; i < 38; i++) form.button("");
  form.button(" ", ICON("next"));
  editorLock(player, true);
  showWithRetry(form, player)
    .then((res) => {
      editorLock(player, false);
      if (!res.canceled && res.selection === 38) {
        sfx(player, "click");
        reopen();
      }
    })
    .catch((e) => {
      editorLock(player, false);
      console.warn(`[NPC Studio] hidden panel: ${e}`);
    });
}

export function menu(title, body) {
  const rows = []; // {kind, text, icon, fn, sec, a, b, c}
  let section = null;
  let ownTabs = null;
  let page = -1; // -1 = the page this screen was last on
  let redraw = null;
  let leave = null;
  const api = {
    grid() {
      return api;
    },
    tabs(names, active, onTab) {
      ownTabs = { names, active, onTab };
      return api;
    },
    reopen(fn) {
      redraw = fn;
      return api;
    },
    onLeave(fn) {
      leave = fn;
      return api;
    },
    /** Show this screen again (after a form opened from it closes). */
    again() {
      again();
    },
    section(id, text, icon) {
      section = id;
      rows.push({ kind: "hdr", id, text, icon });
      return api;
    },
    btn(text, icon, fn, opts) {
      const label = cleanLabel(text);
      // translated labels (skin names) are RawMessages: put the tag in front as plain text
      const tagged = typeof label === "string" ? PLAIN + (label || " ") : { rawtext: [{ text: PLAIN }, label] };
      // opts.wide: always a full row (never shares it with the next short button)
      rows.push({ kind: "row", text: tagged, icon, fn, sec: section, plain: typeof label === "string" && !opts?.wide ? label : undefined });
      return api;
    },
    /** Up to 4 square tiles in one row: [{ icon, on, fn }] (inventory slots). */
    /** Up to 3 equal buttons right of the caption: [{ text, icon, on, fn, stay }] (Java-style choice row). */
    trio(label, items) {
      const t = items.slice(0, 3).map((it) => {
        const fn = it.stay ? keep(() => stay(it.fn)) : it.fn;
        return { text: THIRD + (it.on ? "§b" : V) + (String(it.text ?? "").replace(/§./g, "") || " "), icon: it.icon, fn };
      });
      rows.push({ kind: "row", text: FIELD + (label || " "), fn: t[0]?.fn, sec: section, a: t[0], b: t[1], c: t[2] });
      return api;
    },
    /** Pick one of up to 3 options; the active one is cyan. pick(i) changes it, the panel redraws. */
    choices(label, options, active, pick) {
      return api.trio(label, options.map((o, i) => ({ text: o, on: i === active, fn: () => pick(i), stay: true })));
    },
    /** Item slots as tiles with their icon, 3 per row: [{ label, icon, on, fn }]. */
    tiles(items, caption = "") {
      for (let i = 0; i < items.length; i += 3) {
        // icon-only tiles like Java (a name would sit on top of the icon)
        api.trio(i === 0 ? caption : "", items.slice(i, i + 3).map((it) => ({ text: it.icon ? " " : it.label, icon: it.icon, on: it.on, fn: it.fn })));
      }
      return api;
    },
    field(label, value, _icon, fn, onClear) {
      const v = typeof value === "object" && value ? value : String(value).replace(/§./g, "") || "None";
      const c = onClear ? { text: C_SMALL + " ", icon: ICON("delete"), fn: keep(() => stay(onClear)) } : undefined;
      rows.push({ kind: "row", text: FIELD + label, fn, sec: section, b: { text: typeof v === "object" ? { rawtext: [{ text: B_WIDE + V }, v] } : B_WIDE + V + v, fn }, c });
      return api;
    },
    toggle(text, on, fn) {
      rows.push({ kind: "row", text: CHECK + (on ? "§b" : "") + cleanLabel(text).replace(/^§b/, ""), icon: CHECKBOX(on), fn, sec: section });
      return api;
    },
    slider(label, value, opts, set) {
      const { min, max, step, unit = "" } = opts;
      const v = clamp(value, min, max);
      const to = (n) => keep(() => stay(() => set(clamp(Math.round(n / step) * step, min, max))));
      // tap the number: a real drag slider (Mojang's live form, the NPC changes while you drag);
      // typing the number is the fallback on game versions without it
      const typed = () =>
        modal(label)
          .text("v", `${label} (${fmtNum(min)} to ${fmtNum(max)})`, fmtNum(v), fmtNum(v))
          .show(lastPlayer, ({ v: t }) => {
            const n = parseFloat(String(t ?? "").replace(",", "."));
            if (Number.isFinite(n)) set(clamp(n, min, max));
            again();
          }, again);
      // the number: look slider (world stays in view); the label: type an exact value
      const exact = keep(() => getNumInput(lastPlayer) === 1 ? typed() : (lookDrag(lastPlayer, label, v, min, max, step, unit, set, again) ? undefined : dragSlider(lastPlayer, label, v, min, max, step, unit, set, again) ? undefined : typed()));
      const typeIt = keep(typed);
      rows.push({
        kind: "row", text: SLIDE + label, fn: typeIt, sec: section,
        a: { text: A_SMALL + " ", icon: ICON("dec"), fn: to(v - step) },
        b: { text: B_WIDE + V + fmtNum(v) + unit, icon: TRACK((v - min) / (max - min || 1)), fn: exact },
        c: { text: C_SMALL + " ", icon: ICON("inc"), fn: to(v + step) }
      });
      return api;
    },
    cycle(label, value, step) {
      const go = (d) => keep(() => stay(() => step(d)));
      rows.push({
        kind: "row", text: STEP + label, fn: go(1), sec: section,
        a: { text: A_SMALL + " ", icon: ICON("prev"), fn: go(-1) },
        // value: plain text, or a translated name ({ rawtext }) that a player's pack can change
        b: { text: typeof value === "object" && value ? { rawtext: [{ text: B_WIDE + V }, value] } : B_WIDE + V + (String(value).replace(/§./g, "") || "None"), fn: go(1) },
        c: { text: C_SMALL + " ", icon: ICON("next"), fn: go(1) }
      });
      return api;
    },
    back(fn, label = "Back") {
      section = null; // outside every section, so it never folds away
      rows.push({ kind: "row", text: PLAIN + label, icon: ICON("back"), fn, sec: null });
      return api;
    },
    show(player) {
      lastPlayer = player;
      const form = new ActionFormData().title(EDITOR_TAG + title);
      const grid = guideTag(player);
      if (body || grid) form.body(grid + (body ?? ""));
      const actions = [];
      const add = (label, icon, fn) => {
        if (icon) form.button(label, icon);
        else form.button(label);
        actions.push(fn);
      };
      const slot = (s) => add(s ? s.text : "", s?.icon, s?.fn);
      // 0-5 tabs
      const t = ownTabs ?? hooks.tabs(player);
      for (let i = 0; i < 6; i++) {
        const name = t?.names?.[i];
        add(name ? `${TAB_MARK}${i === t.active ? "§b" : ""}${name}` : "", undefined, name ? () => t.onTab(i) : undefined);
      }
      // 6-29 NPC heads, 30-37 tools
      const rail = hooks.rail(player) ?? [];
      for (let i = 0; i < RAIL_N; i++) add(rail[i] ? rail[i].label || " " : "", rail[i]?.icon, rail[i]?.fn);
      const bar = hooks.bar(player) ?? [];
      for (let i = 0; i < BAR_N; i++) add(bar[i] ? bar[i].label || " " : "", bar[i]?.icon, bar[i]?.fn);
      // 38 hide the panel (see the whole view), the › handle brings it back
      add(" ", ICON("eye"), keep(() => showMini(player, again)));
      // 39+ rows, 4 buttons each. V4.35 (Java style): every section is open unless you fold it; tap a
      // header to fold / unfold just that one, the others stay as they are.
      const secIds = rows.filter((r) => r.kind === "hdr").map((r) => r.id);
      const secKey = `${player.id}|${title}|${secIds.join(",")}`;
      let folded = openSection.get(secKey);
      if (!(folded instanceof Set)) openSection.set(secKey, (folded = new Set()));
      const isOpen = (id) => !folded.has(id);
      const shown = rows.filter((r) => r.kind === "hdr" || !r.sec || isOpen(r.sec));
      // two short buttons in a row share it (2 columns)
      const pairable = (r) => r && r.kind === "row" && r.plain !== undefined && r.plain.replace(/§./g, "").length <= HALF_MAX;
      const visible = [];
      for (let i = 0; i < shown.length; i++) {
        const r = shown[i];
        const n = shown[i + 1];
        if (pairable(r) && pairable(n) && r.sec === n.sec) {
          const half = (x) => ({ text: HALF + (x.plain || " "), icon: x.icon, fn: x.fn });
          visible.push({ kind: "row", text: DUO + " ", sec: r.sec, a: half(r), c: half(n) });
          i++;
        } else visible.push(r);
      }
      const per = ROW_N - 2;
      const pages = Math.max(1, Math.ceil(visible.length / per));
      // V4.36: a tap redraws the panel; it comes back on the page you were on (not page 1)
      if (page === -1) page = pageMem.get(secKey) ?? 0;
      page = Math.max(0, Math.min(page, pages - 1));
      pageMem.set(secKey, page);
      const slice = visible.slice(page * per, page * per + per);
      const row = (r) => {
        slot(r);
        slot(r.a);
        slot(r.b);
        slot(r.c);
      };
      if (page > 0) row({ text: PLAIN + "Previous page", icon: ICON("back"), fn: keep(() => stay(() => pageMem.set(secKey, (page -= 1)), true)) });
      for (const r of slice) {
        if (r.kind === "hdr") {
          const shut = !isOpen(r.id);
          row({ text: `${shut ? HDR_SHUT : HDR_OPEN}${r.text}`, icon: r.icon, fn: keep(() => stay(() => (shut ? folded.delete(r.id) : folded.add(r.id)), true)) });
        } else row({ ...r, text: r.text || PLAIN + " " });
      }
      if (page < pages - 1) row({ text: PLAIN + "Next page", icon: ICON("play"), fn: keep(() => stay(() => pageMem.set(secKey, (page += 1)), true)) });
      editorLock(player, true);
      return showWithRetry(form, player)
        .then((res) => {
          editorLock(player, false); // before the action, so Pose Mode / camera view can set their own locks
          if (res.canceled) {
            tapLog(player, `§8[menu] "${title}" closed: ${res.cancelationReason}`);
            if (res.cancelationReason !== "UserBusy") runLeave();
            return;
          }
          const fn = actions[res.selection];
          tapLog(player, `§8[tap] #${res.selection} "${title}" ${fn ? (fn.stay ? "redraw" : "open") : "§cno action"}`);
          if (!fn) return runLeave();
          sfx(player, "click");
          if (!fn.stay) runLeave();
          fn();
        })
        .catch((e) => {
          editorLock(player, false);
          console.warn(`[NPC Studio] menu "${title}" error: ${e}`);
        });
    }
  };
  // slider / stepper / fold taps stay on this screen; everything else leaves it
  let lastPlayer = null;
  function again() {
    if (!lastPlayer) return;
    if (redraw) redraw();
    else api.show(lastPlayer);
  }
  function stay(change, sameMenu = false) {
    try {
      change();
    } catch (e) {
      console.warn(`[NPC Studio] ${title}: ${e}`);
    }
    if (sameMenu) api.show(lastPlayer);
    else again();
  }
  function runLeave() {
    const fn = leave;
    leave = null;
    try {
      fn?.();
    } catch (e) {
      console.warn(`[NPC Studio] ${title} leave: ${e}`);
    }
  }
  return api;
}

/**
 * Modal form with named fields. Reads results by name so adding a field never
 * shifts the others. Only input controls are used (no labels) to keep indices stable.
 */
export function modal(title) {
  // the editor tag puts this form in the dark left panel too (RP/ui/server_form.json, npcs_custom)
  const form = new ModalFormData().title(EDITOR_TAG + title);
  const names = [];
  let submitText = null;
  const api = {
    slider(name, label, min, max, step, def) {
      form.slider(label, min, max, { valueStep: step, defaultValue: clamp(def ?? min, min, max) });
      names.push(name);
      return api;
    },
    toggle(name, label, def) {
      form.toggle(label, { defaultValue: !!def });
      names.push(name);
      return api;
    },
    dropdown(name, label, options, def) {
      form.dropdown(label, options, { defaultValueIndex: clamp(def ?? 0, 0, options.length - 1) });
      names.push(name);
      return api;
    },
    text(name, label, placeholder, def) {
      form.textField(label, placeholder, def !== undefined ? { defaultValue: String(def) } : undefined);
      names.push(name);
      return api;
    },
    submit(text) {
      submitText = text;
      form.submitButton(text);
      return api;
    },
    show(player, onSubmit, onCancel) {
      if (!submitText) form.submitButton("Apply");
      editorLock(player, true);
      return showWithRetry(form, player)
        .then((res) => {
          editorLock(player, false);
          if (res.canceled) {
            if (onCancel) onCancel();
            return;
          }
          const vals = res.formValues ?? [];
          // Some versions include placeholders for non-input rows — filter them out defensively.
          const inputs = vals.length === names.length ? vals : vals.filter((v) => v !== undefined);
          const out = {};
          names.forEach((n, i) => (out[n] = inputs[i]));
          onSubmit(out);
        })
        .catch((e) => {
          editorLock(player, false);
          console.warn(`[NPC Studio] modal "${title}" error: ${e}`);
        });
    }
  };
  return api;
}

export function confirm(player, title, body, yesText, onYes, onNo) {
  const form = new MessageFormData().title(title).body(body).button1("Cancel").button2(yesText);
  return showWithRetry(form, player).then((res) => {
    if (!res.canceled && res.selection === 1) onYes();
    else if (onNo) onNo();
  });
}

export function msg(player, text) {
  try {
    player.sendMessage(text);
    // red text = something went wrong (villager "hmm"), green = done
    if (text.startsWith("§c")) sfx(player, "error");
    else if (text.startsWith("§a")) sfx(player, "ok");
  } catch {
    /* player left */
  }
}

export function actionbar(player, text) {
  try {
    player.onScreenDisplay.setActionBar(text);
  } catch {
    /* ignore */
  }
}

/**
 * Small readout in the top-right corner (transparent, no background). Uses a title that starts
 * with "npcs:" — RP/ui/hud_screen.json hides those from the middle of the screen and shows them
 * in the corner instead.
 */
const cornerCache = new Map();
export function corner(player, text) {
  if (cornerCache.get(player.id) === text) return;
  cornerCache.set(player.id, text);
  try {
    player.onScreenDisplay.setTitle(`npcs:${text}`, { fadeInDuration: 0, stayDuration: 2000000, fadeOutDuration: 0 });
  } catch {
    /* ignore */
  }
}
export function clearCorner(player) {
  cornerCache.delete(player.id);
  try {
    player.onScreenDisplay.setTitle("npcs:", { fadeInDuration: 0, stayDuration: 1, fadeOutDuration: 0 });
    player.onScreenDisplay.clearTitle();
  } catch {
    /* ignore */
  }
}

export { world, system };
