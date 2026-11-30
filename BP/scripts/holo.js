/**
 * NPC Studio V4.33 — holo.js : holograms (floating text, like Java NPC Studio's text displays).
 * A hologram is an invisible entity whose name tag always shows. Several lines, 16 colours, bold;
 * put it where you look, above an NPC, carry it with your view, edit or delete it from the list.
 * Copyright (c) 2026 NoxeelMC.
 */
import { system, menu, modal, msg, sfx, actionbar, ICON, NPC_FAMILY } from "./core.js";
import { getSelection } from "./selection.js";
import { getScale } from "./rig.js";
import { GLOW_COLORS } from "./look.js";

export const HOLO_ID = "npcstudio:hologram";
const TEXT = "npcstudio:holo_text"; // { lines, color, bold } so editing starts from the plain text
const BOLD = "§l";

function aimPoint(player, max = 6) {
  const head = player.getHeadLocation(), d = player.getViewDirection();
  let reach = max;
  try {
    const hit = player.getBlockFromViewDirection({ maxDistance: max + 1 });
    if (hit) {
      const b = hit.block, f = hit.faceLocation ?? { x: 0.5, y: 0.5, z: 0.5 };
      const p = { x: Number(b.x ?? b.location?.x) + f.x, y: Number(b.y ?? b.location?.y) + f.y, z: Number(b.z ?? b.location?.z) + f.z };
      reach = Math.min(max, Math.hypot(p.x - head.x, p.y - head.y, p.z - head.z) - 0.5);
    }
  } catch {
    /* ignore */
  }
  reach = Math.max(1.5, reach);
  return { x: head.x + d.x * reach, y: head.y + d.y * reach, z: head.z + d.z * reach };
}
function readText(e) {
  try {
    return JSON.parse(String(e.getDynamicProperty(TEXT) ?? "")) ?? { lines: [e.nameTag], color: 15, bold: false };
  } catch {
    return { lines: [String(e.nameTag ?? "")], color: 15, bold: false };
  }
}
function writeText(e, t) {
  const code = GLOW_COLORS[t.color]?.[1] ?? "§f";
  e.nameTag = t.lines.map((l) => `${code}${t.bold ? BOLD : ""}${l}`).join("\n");
  e.setDynamicProperty(TEXT, JSON.stringify(t));
}
const above = (npc) => ({ x: npc.location.x, y: npc.location.y + 2.25 * (getScale(npc) / 0.9375), z: npc.location.z });
export function hologramsNear(player, radius = 32) {
  try {
    return [...player.dimension.getEntities({ type: HOLO_ID, location: player.location, maxDistance: radius })];
  } catch {
    return [];
  }
}

/** The text form: one line per box (empty boxes are skipped). */
function textForm(player, title, t, onDone, back) {
  const f = modal(title);
  for (let i = 0; i < 4; i++) f.text(`l${i}`, `Line ${i + 1}`, i === 0 ? "Welcome to my world!" : "", t.lines[i] ?? "");
  f.dropdown("c", "Colour", GLOW_COLORS.map((c) => c[0]), t.color ?? 15).toggle("b", "Bold", !!t.bold);
  f.show(player, (v) => {
    const lines = [0, 1, 2, 3].map((i) => String(v[`l${i}`] ?? "").trim()).filter(Boolean);
    if (!lines.length) {
      msg(player, "§cWrite at least one line.");
      return back?.();
    }
    onDone({ lines, color: v.c, bold: !!v.b });
  }, back);
}

export function addHologram(player, back) {
  const npc = getSelection(player)[0];
  textForm(player, "New Hologram", { lines: [], color: 15, bold: false }, (t) => {
    try {
      const at = npc?.isValid ? above(npc) : aimPoint(player);
      const e = player.dimension.spawnEntity(HOLO_ID, at);
      writeText(e, t);
      sfx(player, "click");
      msg(player, `§aHologram placed ${npc?.isValid ? "above the selected NPC" : "where you look"}. Holograms in the list below to edit it.`);
    } catch (err) {
      msg(player, `§cCouldn't place it here: ${err}`);
    }
    back?.();
  }, back);
}

/** Carry a hologram with your view (it floats where your crosshair is); Sneak = drop it. */
const carrying = new Map();
export const isCarryingHolo = (player) => carrying.has(player.id);
export function carryHologram(player, e, back) {
  const head = player.getHeadLocation();
  const dist = Math.max(1.5, Math.min(12, Math.hypot(e.location.x - head.x, e.location.y - head.y, e.location.z - head.z)));
  let sneak = player.isSneaking;
  const run = system.runInterval(() => {
    if (!player.isValid || !e.isValid) return drop();
    const h = player.getHeadLocation(), d = player.getViewDirection();
    try {
      e.teleport({ x: h.x + d.x * dist, y: h.y + d.y * dist, z: h.z + d.z * dist });
    } catch {
      /* ignore */
    }
    actionbar(player, "§fCarrying the hologram  ·  look where it should float  ·  §aSneak§f or tap to drop");
    if (player.isSneaking && !sneak) return drop();
    sneak = player.isSneaking;
  }, 1);
  const drop = () => {
    system.clearRun(run);
    carrying.delete(player.id);
    if (player.isValid) actionbar(player, "§aHologram placed.");
    system.runTimeout(() => back?.(), 4);
  };
  carrying.set(player.id, drop);
}
export function dropHologram(player) {
  const d = carrying.get(player.id);
  if (d) d();
  return !!d;
}

export function openHologram(player, e, back) {
  if (!e?.isValid) return back?.();
  const self = () => openHologram(player, e, back);
  const t = readText(e);
  const m = menu("Hologram", `§7${t.lines.join(" / ")}`).reopen(self);
  m.section("edit", "Text", ICON("holo"));
  m.btn("Edit Text, Colour, Bold", ICON("rename"), () => textForm(player, "Edit Hologram", t, (n) => (writeText(e, n), self()), self));
  m.cycle("Colour", GLOW_COLORS[t.color]?.[0] ?? "White", (d) => writeText(e, { ...t, color: (t.color + d + 16) % 16 }));
  m.toggle("Bold", !!t.bold, () => (writeText(e, { ...t, bold: !t.bold }), self()));
  m.section("place", "Place", ICON("move"));
  m.btn("Carry It (look to place)", ICON("move"), () => carryHologram(player, e, self));
  m.btn("Move To Where I Look", ICON("teleporter"), () => (e.teleport(aimPoint(player)), self()));
  const npc = getSelection(player)[0] ?? player.dimension.getEntities({ families: [NPC_FAMILY], location: e.location, maxDistance: 6 })[0];
  if (npc) m.btn("Put Above The NPC", ICON("spawn"), () => (e.teleport(above(npc)), self()));
  m.slider("Height", Math.round(e.location.y * 4) / 4, { min: Math.floor(e.location.y) - 8, max: Math.floor(e.location.y) + 8, step: 0.25 }, (v) =>
    e.teleport({ x: e.location.x, y: v, z: e.location.z })
  );
  m.section("more", "More", ICON("manage"));
  m.btn("Duplicate", ICON("clone"), () => {
    const c = e.dimension.spawnEntity(HOLO_ID, { x: e.location.x, y: e.location.y - 0.3, z: e.location.z });
    writeText(c, t);
    openHologram(player, c, back);
  });
  m.btn("§cDelete", ICON("delete"), () => (e.remove(), back?.()));
  if (back) m.back(back);
  m.show(player);
}

export function openHologramMenu(player, back) {
  const self = () => openHologramMenu(player, back);
  const list = hologramsNear(player).sort((a, b) => dist(a, player) - dist(b, player));
  const m = menu("Holograms", "§7Floating text for your builds and shots. Select an NPC first to put it above that NPC.").reopen(self);
  m.section("add", "New", ICON("holo"));
  m.btn("Add Hologram", ICON("plus"), () => addHologram(player, self));
  m.section("list", `Your Holograms (${list.length})`, ICON("fx_list"));
  if (!list.length) m.btn("§7None near you yet", ICON("holo"), self);
  for (const e of list.slice(0, 30)) m.btn(`${readText(e).lines[0]} §8${dist(e, player).toFixed(0)}m`, ICON("holo"), () => openHologram(player, e, self));
  if (list.length)
    m.btn("§cDelete All Near Me", ICON("clear_x"), () => {
      list.forEach((e) => e.remove());
      msg(player, `§aDeleted ${list.length} hologram${list.length === 1 ? "" : "s"}.`);
      self();
    });
  if (back) m.back(back);
  m.show(player);
}
const dist = (e, p) => Math.hypot(e.location.x - p.location.x, e.location.y - p.location.y, e.location.z - p.location.z);
