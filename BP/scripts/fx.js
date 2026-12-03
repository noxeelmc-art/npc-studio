/**
 * NPC Studio V3 — fx.js : FX Lab, frozen projectiles and effects that look exactly like vanilla.
 *
 * Every effect is one "npcstudio:fx" entity (tools/make_fx.py). Projectiles show Minecraft's own
 * models and textures; effects show Minecraft's own particle sprites, frozen in place. Nothing moves
 * until you move it, so a screenshot always catches the full effect.
 *  - Spawn: look at a spot (or at an NPC) and pick an effect. On an NPC, hits land on the chest,
 *    hearts above the head, fire and ice around the feet, sized to the NPC.
 *  - Edit: tap or hit an effect with the Director's Baton (or FX Lab > Edit Nearest).
 *  - Trails: projectiles can leave their vanilla trail behind them (crits, smoke, portal sparks):
 *    small frozen particles that belong to the projectile and move with it.
 * Copyright (c) 2026 NoxeelMC.
 */
import { world, system, menu, msg, sfx, actionbar, ICON, NPC_FAMILY, toDeg, toRad, clamp, getJson, setJson } from "./core.js";
import { FX_ID, FX_FAMILY, FX_KINDS } from "./fxdata.js";
import { getSelection, isHurt, setHurt, isFrozen, setFrozen } from "./selection.js";
import { getScale } from "./rig.js";
import { isOnFire, setOnFire } from "./extras.js";
import { startFxGizmo } from "./poseEditor.js";

const KIND = new Map(FX_KINDS.map((k) => [k.id, k]));
const BY_KEY = new Map(FX_KINDS.map((k) => [k.key, k]));
const PARENT = "npcstudio:fx_parent";
export const FX_PARENT = PARENT;
const TRAIL = "npcstudio:fx_trail";
const ANCHOR = "npcstudio:fx_anchor";
const OFFSET = "npcstudio:fx_off";
const SONIC = BY_KEY.get("sonic1").id;
const ARROW = BY_KEY.get("arrow").id;
const DEFAULT_TRAIL = { 1: 5, 2: 5, 3: 6, 4: 4, 5: 6, 8: 4, 12: 6 };
// vanilla item / block pictures for the menu buttons
const PIC = {
  arrow: "textures/items/arrow", trident: "textures/items/trident", ghast_fireball: "textures/items/fireball", blaze_fireball: "textures/items/fireball",
  dragon_fireball: "textures/items/dragon_fireball", snowball: "textures/items/snowball", egg: "textures/items/egg", ender_pearl: "textures/items/ender_pearl",
  wind_charge: "textures/items/wind_charge", splash_potion: "textures/items/potion_bottle_splash", xp_bottle: "textures/items/experience_bottle",
  firework: "textures/items/fireworks", totem: "textures/items/totem", snow: "textures/items/snowball", ice: "textures/blocks/ice",
  splash: "textures/items/bucket_water", explosion: "textures/blocks/tnt_side", lightning: "textures/blocks/lightning_rod",
  cracks: "textures/items/iron_pickaxe", shulker_box: "textures/blocks/shulker_top_purple", end_crystal: "textures/items/end_crystal",
  crit: "textures/items/diamond_sword", magic: "textures/items/book_enchanted", smoke: "textures/items/campfire", hearts: "textures/ui/heart_new",
  angry: "textures/items/redstone_dust", dust: "textures/blocks/dirt", fire: "textures/items/blaze_powder", soul_fire: "textures/items/soul_campfire",
  happy: "textures/items/emerald", notes: "textures/items/record_cat", endrod: "textures/blocks/end_rod", lava: "textures/items/bucket_lava",
  spark: "textures/items/copper_ingot", dragon: "textures/items/dragons_breath", soul: "textures/blocks/soul_torch", campsmoke: "textures/items/campfire"
};
export const fxPic = (key) => PIC[key] ?? ICON("fx_burst");
const pic = (k) => PIC[k.key] ?? ICON("fx_burst");
const wrap180 = (a) => ((((a + 180) % 360) + 360) % 360) - 180;

// ---------- small vector helpers ----------
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const mul = (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
/** Minecraft yaw / pitch (degrees) -> direction. Yaw 0 looks south (+z), pitch 90 looks down. */
export function dirOf(yaw, pitch) {
  const y = toRad(yaw), p = toRad(pitch);
  return { x: -Math.sin(y) * Math.cos(p), y: -Math.sin(p), z: Math.cos(y) * Math.cos(p) };
}
export function anglesOf(d) {
  const len = Math.hypot(d.x, d.y, d.z) || 1;
  return { yaw: toDeg(Math.atan2(-d.x, d.z)), pitch: clamp(toDeg(-Math.asin(d.y / len)), -90, 90) };
}

// ---------- reading / writing an effect ----------
const prop = (e, n, d) => {
  try {
    return e.getProperty(`npcstudio:${n}`) ?? d;
  } catch {
    return d;
  }
};
const setP = (e, n, v) => {
  try {
    e.setProperty(`npcstudio:${n}`, v);
  } catch {
    /* gone */
  }
};
export const fxKind = (e) => KIND.get(Number(prop(e, "fx_kind", 0)));
export const isFx = (e) => e?.typeId === FX_ID;
export function readFx(e) {
  return { kind: Number(prop(e, "fx_kind", 0)), var: Number(prop(e, "fx_var", 0)), yaw: Number(prop(e, "fx_yaw", 0)), pitch: Number(prop(e, "fx_pitch", 0)), scale: Number(prop(e, "fx_scale", 1)) };
}
export function writeFx(e, o) {
  if (o.kind !== undefined) setP(e, "fx_kind", o.kind);
  if (o.var !== undefined) setP(e, "fx_var", clamp(Math.round(o.var), 0, 63));
  if (o.yaw !== undefined) setP(e, "fx_yaw", clamp(((((o.yaw + 180) % 360) + 360) % 360) - 180, -180, 180));
  if (o.pitch !== undefined) setP(e, "fx_pitch", clamp(o.pitch, -90, 90));
  if (o.scale !== undefined) setP(e, "fx_scale", clamp(o.scale, 0.1, 10));
}
function spawnRaw(dim, loc, o) {
  const e = dim.spawnEntity(FX_ID, loc);
  try {
    e.setRotation({ x: 0, y: 0 }); // the model turns by its own properties, the entity never turns
  } catch {
    /* ignore */
  }
  writeFx(e, o);
  return e;
}

// ---------- trails (and the sonic boom's ring line) ----------
export function childrenOf(fx) {
  try {
    return fx.dimension.getEntities({ type: FX_ID, location: fx.location, maxDistance: 64 }).filter((c) => c.getDynamicProperty(PARENT) === fx.id);
  } catch {
    return [];
  }
}
/** Rebuild the trail behind a projectile (or the rings in front of a sonic boom). */
export function rebuildChain(fx) {
  for (const c of childrenOf(fx)) c.remove();
  const o = readFx(fx), k = KIND.get(o.kind);
  const n = Number(fx.getDynamicProperty(TRAIL) ?? 0);
  if (!k || n <= 0) return;
  const sonic = o.kind === SONIC;
  const trailKind = sonic ? SONIC : k.trail;
  if (!trailKind) return;
  const d = dirOf(o.yaw, o.pitch);
  const step = sonic ? 1.0 * o.scale : 0.32 * o.scale;
  for (let i = 1; i <= n; i++) {
    const at = add(fx.location, mul(d, sonic ? step * i : -step * i));
    // vanilla particles are a little different each: size jitter, and the ring picture moves on
    const c = spawnRaw(fx.dimension, at, {
      kind: trailKind, scale: o.scale * (sonic ? 1 : 0.85 + ((i * 37) % 30) / 100), yaw: o.yaw, pitch: o.pitch,
      var: sonic ? 4 + ((o.var - 4 + i) % 4 + 4) % 4 : 0
    });
    c.setDynamicProperty(PARENT, fx.id);
  }
}
function removeFx(fx) {
  for (const c of childrenOf(fx)) c.remove();
  fx.remove();
}

// ---------- where to put things ----------
function lookedAtNpc(player) {
  try {
    for (const hit of player.getEntitiesFromViewDirection({ maxDistance: 24 })) if (hit.entity.matches({ families: [NPC_FAMILY] })) return hit.entity;
  } catch {
    /* ignore */
  }
  return undefined;
}
function targetNpc(player) {
  return lookedAtNpc(player) ?? getSelection(player)[0];
}
/** The point in front of you: where you look, at most `max` blocks, stopping before a wall. */
function aimPoint(player, max = 4) {
  const head = player.getHeadLocation(), d = player.getViewDirection();
  let reach = max;
  try {
    const hit = player.getBlockFromViewDirection({ maxDistance: max + 1 });
    if (hit) reach = Math.min(max, dist(head, add(blockAt(hit.block), hit.faceLocation ?? { x: 0.5, y: 0.5, z: 0.5 })) - 0.4);
  } catch {
    /* ignore */
  }
  return add(head, mul(d, Math.max(1, reach)));
}
const blockAt = (b) => ({ x: Number(b.x ?? b.location?.x), y: Number(b.y ?? b.location?.y), z: Number(b.z ?? b.location?.z) });
/** The ground you look at (top of the block), or below the aim point. */
function groundPoint(player) {
  try {
    const hit = player.getBlockFromViewDirection({ maxDistance: 24 });
    if (hit) {
      const b = blockAt(hit.block);
      if ([b.x, b.y, b.z].every(Number.isFinite)) return { x: b.x + 0.5, y: b.y + 1, z: b.z + 0.5 };
    }
  } catch {
    /* ignore */
  }
  const p = aimPoint(player);
  return { x: p.x, y: Math.floor(p.y), z: p.z };
}
const npcSize = (npc) => getScale(npc) / 0.9375; // 1 = normal player size
const GROUND = new Set(["splash", "dust", "fire", "soul_fire", "lightning", "ice", "totem", "snow", "shulker_box", "end_crystal", "campsmoke", "lava"]);
/** Block Cracks sit exactly on the block you look at (its bottom centre). */
function blockSpot(player) {
  try {
    const hit = player.getBlockFromViewDirection({ maxDistance: 24 });
    if (hit) {
      const b = blockAt(hit.block);
      if ([b.x, b.y, b.z].every(Number.isFinite)) return { x: b.x + 0.5, y: b.y, z: b.z + 0.5 };
    }
  } catch {
    /* ignore */
  }
  const p = aimPoint(player);
  return { x: Math.floor(p.x) + 0.5, y: Math.floor(p.y), z: Math.floor(p.z) + 0.5 };
}
const HEAD = new Set(["hearts", "angry", "notes"]);

// =====================================================================================
// Spawning
// =====================================================================================
export function spawnFx(player, key, opts = {}) {
  const k = BY_KEY.get(key);
  if (!k) return;
  const npc = opts.noNpc ? undefined : targetNpc(player);
  const view = anglesOf(player.getViewDirection());
  let loc, scale = 1;
  if (k.group === "proj" || k.id === SONIC) {
    loc = aimPoint(player, 3.5);
  } else if (k.group === "prop") {
    loc = key === "cracks" ? blockSpot(player) : groundPoint(player);
  } else if (npc) {
    const s = npcSize(npc), l = npc.location;
    scale = s;
    if (GROUND.has(key)) loc = { x: l.x, y: l.y, z: l.z };
    else if (HEAD.has(key)) loc = { x: l.x, y: l.y + 2.05 * s, z: l.z };
    else loc = { x: l.x, y: l.y + 1.15 * s, z: l.z };
    if (key === "ice") scale = s * 1.05;
  } else {
    loc = GROUND.has(key) ? groundPoint(player) : aimPoint(player, 3.5);
  }
  // props face you, square to the world like blocks; cracks start half broken
  const yaw = k.group === "prop" ? wrap180(Math.round(view.yaw / 90) * 90 + 180) : view.yaw;
  const fx = spawnRaw(player.dimension, loc, { kind: k.id, scale, yaw, pitch: view.pitch, var: k.id === SONIC ? 5 : key === "cracks" ? 5 : 0 });
  setJson(fx, ANCHOR, loc);
  const trail = k.id === SONIC ? 8 : DEFAULT_TRAIL[k.id] ?? 0;
  if (trail) {
    fx.setDynamicProperty(TRAIL, trail);
    rebuildChain(fx);
  }
  if (key === "ice" && npc) setFrozen(npc, true);
  sfx(player, "click");
  actionbar(player, `§7Placed §f${k.name}§7. Tap it with the Baton to edit.`);
  return fx;
}

/** Arrow rain: a volley of vanilla arrows flying the way you look. */
export function arrowRain(player, count = 7) {
  const view = anglesOf(player.getViewDirection());
  const base = aimPoint(player, 5), d = dirOf(view.yaw, view.pitch);
  const side = { x: Math.cos(toRad(view.yaw)), y: 0, z: Math.sin(toRad(view.yaw)) };
  for (let i = 0; i < count; i++) {
    const r = (n) => (Math.sin((i + 1) * n * 12.9898) * 43758.5453) % 1;
    const at = add(add(base, mul(side, (i - (count - 1) / 2) * 0.7 + r(1) * 0.3)), add(mul(d, r(2) * 1.6), { x: 0, y: r(3) * 0.9, z: 0 }));
    const fx = spawnRaw(player.dimension, at, { kind: ARROW, scale: 1, yaw: view.yaw + r(4) * 4, pitch: view.pitch + r(5) * 4 });
    setJson(fx, ANCHOR, at);
  }
  sfx(player, "click");
  actionbar(player, `§7${count} arrows placed. Tap one with the Baton to edit it.`);
}

// =====================================================================================
// Menus
// =====================================================================================
export function openFxMenu(player, back) {
  const self = () => openFxMenu(player, back);
  const npc = targetNpc(player);
  const where = npc ? `§7On §f${npc.nameTag || "the NPC"}§7.` : "§7At the spot you look at. Look at an NPC to put effects on it.";
  const m = menu("FX Lab", `§7Frozen vanilla effects for your shots. ${where}`).reopen(self);
  m.section("proj", "Projectiles", ICON("fx_arrow"));
  const place = (key, opts) => {
    const onNpc = !opts?.noNpc && !!npc;
    const fx = spawnFx(player, key, opts);
    if (fx) startFxGizmo(player, fx, self, onNpc ? "select" : "pos");
    else self();
  };
  for (const k of FX_KINDS.filter((x) => x.group === "proj")) m.btn(k.name, pic(k), () => place(k.key, { noNpc: true }));
  m.btn("Arrow Rain", "textures/items/arrow", () => (arrowRain(player), self()));
  m.section("fx", "Effects", ICON("fx_burst"));
  for (const k of FX_KINDS.filter((x) => x.group === "fx")) m.btn(k.name, pic(k), () => place(k.key));
  m.btn("Sonic Boom", "textures/items/echo_shard", () => place("sonic1", { noNpc: true }));
  // Java's block props: Minecraft's own models, posed and frozen
  m.section("props", "Props", ICON("fx_crack"));
  for (const k of FX_KINDS.filter((x) => x.group === "prop")) m.btn(k.name, pic(k), () => place(k.key, { noNpc: true }));
  m.section("npc", "On The NPC", ICON("bright"));
  if (npc) {
    m.toggle("Hurt Flash", isHurt(npc), () => (setHurt(npc, !isHurt(npc)), self()));
    m.toggle("Frozen", isFrozen(npc), () => (setFrozen(npc, !isFrozen(npc)), self()));
    m.toggle("On Fire", isOnFire(npc), () => (setOnFire(npc, !isOnFire(npc)), self()));
  } else m.btn("§7Look at an NPC or select one first", ICON("outline"), self);
  // every effect around you, nearest first, like the NPC list: tap one to edit it
  const placed = fxNear(player);
  m.section("list", `Your Effects (${placed.length})`, ICON("fx_list"));
  if (!placed.length) m.btn("§7None placed near you yet", ICON("fx_list"), self);
  for (const { e, k, d } of placed.slice(0, 30)) m.btn(`${k?.name ?? "Effect"}${k?.vars?.length ? ` · ${k.vars[readFx(e).var] ?? ""}` : ""} §8${d.toFixed(0)}m`, k ? pic(k) : ICON("fx_burst"), () => (e.isValid ? openFxEditor(player, e, self) : self()));
  m.btn("§cRemove All Effects Near Me", ICON("clear_x"), () => {
    let n = 0;
    for (const e of player.dimension.getEntities({ type: FX_ID, location: player.location, maxDistance: 16 })) (e.remove(), n++);
    msg(player, `§aRemoved ${n} effect${n === 1 ? "" : "s"}.`);
    self();
  });
  if (back) m.back(back);
  m.show(player);
}

/** The effects within 32 blocks (not trail pieces), nearest first. */
function fxNear(player) {
  const out = [];
  try {
    for (const e of player.dimension.getEntities({ type: FX_ID, location: player.location, maxDistance: 32 })) {
      if (e.getDynamicProperty(PARENT) !== undefined) continue;
      out.push({ e, k: KIND.get(readFx(e).kind), d: dist(e.location, player.location) });
    }
  } catch {
    /* ignore */
  }
  return out.sort((a, b) => a.d - b.d);
}
/** The effect itself, or the projectile a trail piece belongs to. */
export function fxOwner(e) {
  const pid = e.getDynamicProperty(PARENT);
  if (pid === undefined) return e;
  try {
    return e.dimension.getEntities({ type: FX_ID, location: e.location, maxDistance: 64 }).find((x) => x.id === pid) ?? e;
  } catch {
    return e;
  }
}

/** A copy of an effect (with its trail), half a block to the side. */
export function duplicateFx(fx) {
  if (!fx?.isValid) return undefined;
  const p = add(fx.location, { x: 0.5, y: 0, z: 0.5 });
  const c = spawnRaw(fx.dimension, p, readFx(fx));
  setJson(c, ANCHOR, p);
  const n = fx.getDynamicProperty(TRAIL);
  if (n) (c.setDynamicProperty(TRAIL, n), rebuildChain(c));
  return c;
}

/** Editor for one effect: look, size, angle, trail, position. Every change shows at once. */
export function openFxEditor(player, fxIn, back) {
  const fx = fxOwner(fxIn);
  if (!fx?.isValid) return back?.();
  const self = () => openFxEditor(player, fx, back);
  const o = readFx(fx), k = KIND.get(o.kind);
  if (!k) return back?.();
  const sonic = o.kind === SONIC;
  const anchor = getJson(fx, ANCHOR, fx.location);
  const off = getJson(fx, OFFSET, { x: 0, y: 0, z: 0 });
  const moveTo = (p) => {
    try {
      fx.teleport(p);
    } catch {
      /* ignore */
    }
  };
  const after = () => system.run(() => fx.isValid && rebuildChain(fx));
  const hasChain = sonic || !!k.trail;
  const m = menu(`FX · ${sonic ? "Sonic Boom" : k.name}`, "§7Gizmo: look around to move, turn or size it. The rows below are for exact values.").reopen(self);
  m.btn("§lGizmo §r§8(move · turn · size)", ICON("gizmo"), () => startFxGizmo(player, fx, self));

  m.section("look", "Look", pic(k));
  if (k.vars.length) m.cycle("Style", k.vars[o.var] ?? k.vars[0], (d) => (writeFx(fx, { var: (o.var + d + k.vars.length) % k.vars.length }), after()));
  if (sonic) m.cycle("Ring", `${o.var - 3}`, (d) => (writeFx(fx, { var: 4 + (((o.var - 4 + d) % 4) + 4) % 4 }), after()));
  m.slider("Size", Math.round(o.scale * 100), { min: 10, max: 500, step: 10, unit: "%" }, (v) => (writeFx(fx, { scale: v / 100 }), after()));
  if (hasChain) {
    const n = Number(fx.getDynamicProperty(TRAIL) ?? 0);
    m.slider(sonic ? "Rings" : "Trail", n, { min: 0, max: sonic ? 16 : 12, step: 1 }, (v) => (fx.setDynamicProperty(TRAIL, v), after()));
  }

  if (k.aim || sonic || k.group === "fx" || (k.group === "prop" && k.key !== "cracks")) {
    m.section("aim", k.aim || sonic ? "Aim" : "Turn", ICON("turn"));
    m.slider(k.aim || sonic ? "Yaw" : "Turn", Math.round(o.yaw), { min: -180, max: 180, step: 5, unit: "°" }, (v) => (writeFx(fx, { yaw: v }), after()));
    if (k.aim || sonic) {
      m.slider("Pitch", Math.round(o.pitch), { min: -90, max: 90, step: 5, unit: "°" }, (v) => (writeFx(fx, { pitch: v }), after()));
      m.btn("Point Where I Look", ICON("eye"), () => {
        writeFx(fx, anglesOf(player.getViewDirection()));
        after();
        self();
      });
      m.btn("Aim At The NPC", ICON("rotator"), () => {
        const npc = targetNpc(player);
        if (!npc) return (msg(player, "§cLook at an NPC or select one first."), self());
        const s = npcSize(npc);
        const to = { x: npc.location.x, y: npc.location.y + 1.15 * s, z: npc.location.z };
        writeFx(fx, anglesOf({ x: to.x - fx.location.x, y: to.y - fx.location.y, z: to.z - fx.location.z }));
        after();
        self();
      });
    }
  }

  m.section("move", "Position", ICON("move"));
  for (const axis of ["x", "y", "z"]) {
    m.slider(`Move ${axis.toUpperCase()}`, Math.round(off[axis] * 100) / 100, { min: -4, max: 4, step: 0.1 }, (v) => {
      off[axis] = v;
      setJson(fx, OFFSET, off);
      moveTo(add(anchor, off));
      after();
    });
  }
  m.btn("Move To Where I Look", ICON("teleporter"), () => {
    const p = k.key === "cracks" ? blockSpot(player) : GROUND.has(k.key) ? groundPoint(player) : aimPoint(player, 3.5);
    setJson(fx, ANCHOR, p);
    setJson(fx, OFFSET, { x: 0, y: 0, z: 0 });
    moveTo(p);
    after();
    self();
  });

  m.section("copy", "Copy & Remove", ICON("crowd"));
  m.btn("Duplicate", ICON("plus"), () => {
    const c = duplicateFx(fx);
    if (c) startFxGizmo(player, c, () => openFxEditor(player, c, back), "pos");
  });
  m.btn("§cDelete", ICON("delete"), () => {
    removeFx(fx);
    actionbar(player, "§7Effect removed.");
    back?.();
  });
  if (back) m.back(back);
  m.show(player);
}

// Trail pieces left alone (their projectile was removed with /kill or by an older version): clean up.
system.runInterval(() => {
  for (const p of world.getAllPlayers()) {
    try {
      const all = p.dimension.getEntities({ type: FX_ID, location: p.location, maxDistance: 48 });
      const ids = new Set(all.map((e) => e.id));
      for (const e of all) {
        const pid = e.getDynamicProperty(PARENT);
        if (pid !== undefined && !ids.has(String(pid))) e.remove();
      }
    } catch {
      /* ignore */
    }
  }
}, 200);

export { FX_ID, FX_FAMILY };
