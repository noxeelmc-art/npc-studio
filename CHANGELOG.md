# NPC Studio — Changelog

## V4 (4.38.0) — the Java-style update

The biggest NPC Studio update yet. Bendable limbs, one gizmo for everything, mob animations,
FX Lab, a Java-style panel, and full phone + PC support. No experiments needed.

### Posing
- **Bendable elbows and knees** on every player NPC (Pose tab, Live Editor or the gizmo). Straight limbs stay one seamless piece.
- **One Blender-style gizmo** for body parts, whole NPCs and FX Lab effects: Select, Move, Rotate, Scale, Axis, Snap, Undo, Options.
  - Local / Global axes, snap steps, duplicate-and-move, drop to ground, symmetry (edit one side, the other follows).
  - Move several selected NPCs together.
  - It only grabs what you selected, so props and other NPCs never get in the way.
- **Tap a number: Motion or Manual.** Motion: look left / right to change a value. Manual: type it. **Type All Numbers** copies a tutorial's values exactly, and you can type X Y Z positions too.
- **Pose tab Outliner** like Java: Edit / Shown for every part, plus Mirror and Invert.
- **Full undo / redo**: the whole NPC (pose, size, skin, glow, gear look, animation, place). A gizmo drag counts as one step.
- **Player-exact sneak**, matching Minecraft's own crouch.
- New **Bendy** pose group.

### Animations
- Every animation **stands still on a frame** by default, which is made for thumbnails. The **Frame** slider picks the moment; turn on **Play** to make it move.
- **27 of the 29 mobs have their own Minecraft animations**: warden roar / sniff / emerge / dig / sonic boom, wolf and fox sit, horse rear, camel sit, piglin celebrate, allay dance, axolotl play dead, frog jump, creeper swell and more.
- Hit a mob with the Baton to step through its animations. Quick poses stay for player NPCs.

### Mobs
- Mob **variants**: wolf, horse, axolotl, frog, fox, mooshroom, skeleton (stray, bogged), cave spider.
- **Mob inventory**: horses get a saddle and horse armor (leather, iron, gold, diamond, copper, netherite); camels get a saddle.
- Mob panel shows only what fits the mob. Mob buttons use Minecraft's spawn egg pictures.

### Inventory
- **Tap to equip, like an armor stand**: tap an NPC while holding armor, a weapon or any item and it wears or holds it. **Sneak + tap** opens its menu.
- **Glint on any item Minecraft can enchant**, in any slot.
- Held items work on every NPC (fixed: only the first NPC got them).

### Display — Java-style Modifiers
- Hide body parts, or make the body invisible while the gear stays.
- **Glowing** in Minecraft's 16 colours.
- Hit overlay strength, **Opacity**, On Fire (real burning, no damage), Frozen, Bright, **Gravity**.
- **Deactivate NPC**: take it out of the scene and bring it back later.
- **Duplicate / crowds** like Java: shape, count, spacing, noise, ground snap, no NPCs inside blocks, avoids water and lava, random size / skins / mob variants.
- **Sync Selected To This NPC**: copy skin, pose, animation, facing, size, gear and look.

### FX Lab and props
- **Frozen vanilla projectiles**: arrow, trident, fireballs, snowball, egg, ender pearl, wind charge, potions, fireworks. Carry and aim them with the gizmo.
- **Frozen effects**: crits, explosion, smoke, hearts, totem, snow, splash, fire, soul fire, ice, sonic boom, lightning. Trails and Arrow Rain.
- **Block Cracks** (10 stages), **Shulker Box** (17 colours), **End Crystal**.
- **Holograms**: floating text, 4 lines, 16 colours, bold. Carry it with your view or put it above an NPC.
- **Still particles around your NPC**: fire, soul fire, campfire smoke, hearts, angry, happy sparkles, crits, magic, end rod, totem, music notes, explosion, lava, snow, electric spark, dragon breath, soul, smoke, splash, dust. These are Minecraft's own particle pictures frozen in place like a photo. Move, turn or size them with the Baton. (Moving particles are still there if you want motion.)
- **Block props** with real textures on every button.

### Studio panel
- Java-style layout: every section open, Java's order and names, roomier rows, and it remembers your page.
- Checkboxes always show the right state.
- **Green screen: only NPCs** clears the blocks around them and puts everything back, even after a crash or save-and-quit. No more cut feet.
- NPCs, cameras and effects no longer vanish at some view angles.
- New in-game **Handbook chapter: New In V4**.

### Phone and PC
- Made for touch first; everything works with taps and your view.
- **Optional PC keybinds** (World > Controls: Auto / Always on / Off):
  - Gizmo: WASD + Space / Shift move, turn or size.
  - Look slider: A / D.
- **Big lag cuts**: with 40 NPCs, idle work dropped from 25,600 reads per 10 s to 0.

### Fixes
- Wolf and fox Sit no longer push the mob underground.
- Older NPCs no longer load with twisted elbows, knees or swords.
- The gizmo's Duplicate no longer copies the gizmo itself.
- Player poses no longer twist mobs and block props: Pose Library, quick poses, Bulk Pose and crowds skip them.
- Block-prop buttons show real block textures; the particle menu shows names and pictures.
- Missing NPCs, locked NPCs and empty scenes now show clear messages instead of errors.

Ideas from the Java NPC Studio (MIT) were studied and rebuilt the Bedrock way, with no code copied.
Vanilla models, textures and animations are used by name from Minecraft's own resource pack.
