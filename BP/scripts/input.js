/**
 * NPC Studio V4.34 — input.js : PC keybinds that never get in a phone's way.
 *
 * Mobile / controller: everything works with taps and your view, no keys needed.
 * PC (keyboard + mouse): optional shortcuts on top, chosen in World > Controls:
 *   Auto  = on while you play with keyboard and mouse, off on touch / controller (default)
 *   On    = always on      Off = never (taps and view only, like mobile)
 * The keys (Minecraft only tells add-ons about the movement keys, Jump and Sneak; the hotbar keys
 * 1-9 already pick the gizmo tools):
 *   Gizmo Move     W / S forward / back · A / D left / right · Space up · Shift down
 *   Gizmo Rotate   A / D turn · W / S tilt · Space / Shift roll  (elbows / knees: W / S bend)
 *   Gizmo Scale    W or Space bigger · S or Shift smaller
 *   Look slider    A / D down / up (hold to keep going)
 * Copyright (c) 2026 NoxeelMC.
 */
import { InputMode, InputButton, ButtonState } from "@minecraft/server";

const KEY = "npcstudio:keys"; // 0 auto, 1 on, 2 off
export const KEY_MODES = ["Auto (PC only)", "Always on", "Off (taps only)"];
export const getKeyMode = (player) => {
  const v = Number(player.getDynamicProperty(KEY) ?? 0);
  return v >= 0 && v <= 2 ? v : 0;
};
export function setKeyMode(player, m) {
  player.setDynamicProperty(KEY, m === 0 ? undefined : m);
}

/** Is this player on keyboard and mouse right now? */
export function onKeyboard(player) {
  try {
    return player.inputInfo?.lastInputModeUsed === InputMode.KeyboardAndMouse;
  } catch {
    return false;
  }
}
export const deviceName = (player) => {
  try {
    const m = player.inputInfo?.lastInputModeUsed;
    return m === InputMode.KeyboardAndMouse ? "PC (keyboard + mouse)" : m === InputMode.Touch ? "Mobile (touch)" : m === InputMode.Gamepad ? "Controller" : "Unknown";
  } catch {
    return "Unknown";
  }
};
/** Shortcuts active for this player? */
export function keysOn(player) {
  const m = getKeyMode(player);
  return m === 1 || (m === 0 && onKeyboard(player));
}

/** What the player is pressing: { x: A/D (-1 .. 1, D = +), y: W/S (W = +), up: Space, down: Shift }. */
export function keys(player) {
  const out = { x: 0, y: 0, up: false, down: false, any: false };
  try {
    const info = player.inputInfo;
    const v = info.getMovementVector();
    out.x = -(v.x ?? 0); // Minecraft's movement x is + for A (left)
    out.y = v.y ?? 0;
    out.up = info.getButtonState(InputButton.Jump) === ButtonState.Pressed;
    out.down = info.getButtonState(InputButton.Sneak) === ButtonState.Pressed;
  } catch {
    /* older game version */
  }
  out.any = Math.abs(out.x) > 0.2 || Math.abs(out.y) > 0.2 || out.up || out.down;
  return out;
}
