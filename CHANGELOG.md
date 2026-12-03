# NPC Studio — Changelog

## V4 (4.40.0): the Java-style update
*Compared with V3 (4.28.0)*

The biggest NPC Studio update yet. It adds bendable limbs, one gizmo for everything, frozen FX,
mob animations and gear, a Java-style Studio panel, and full phone + PC support.
Still **no experiments needed**.

---

### ✨ New features

#### Posing
- **Bendable elbows and knees** on every player NPC. Use the Elbow / Knee sliders, the Live Editor, or grab the joint with the gizmo. A straight limb stays one seamless piece.
- **New Pose Mode gizmo (Blender style)**: one gizmo for body parts, whole NPCs and FX Lab effects.
  - Hotbar tools: Select, Move, Rotate, **Scale**, Axis, **Snap**, Undo, **Options**, Done.
  - Options: Local / Global axes, snap steps, speed, type exact numbers, duplicate-and-move, reset move / turn / size, drop to ground, walk while posing.
  - **Symmetry**: edit one side and the other side follows.
  - **Groups**: grabbing a whole NPC moves every selected NPC with it.
  - It only grabs what you selected, or the effect you started it on, so nearby NPCs and props never steal it.
- **Tap a number: Motion or Manual.** Motion: tap a value and look left / right to change it, with the world still in view. Manual: type the exact value.
- **Type All Numbers**: one form with Tilt, Turn, Roll, Move X / Y / Z and Elbow / Knee, for copying a tutorial's pose exactly. In Manual mode you can also type an NPC's X Y Z position.
- **Pose tab Outliner** like Java: every part with Edit / Shown, plus **Mirror** and **Invert**.
- **Full undo / redo** of the whole NPC: pose, size, skin, cloak, glow, effects, animation and place. It records on its own, and a gizmo drag counts as one step.
- New **Bendy** pose group.

#### Animations
- **Animations stand still on a frame** by default, which is made for thumbnails. The **Frame** slider picks the exact moment and **Play** makes it move. This works for player and mob animations.
- **Mobs use Minecraft's own animations** (27 of the 29 mobs):
  - **Warden**: roar, sniff, emerge, dig, sonic boom, attack, tendrils.
  - **Others**: wolf sit and shake, fox sit / sleep / pounce, horse rear and eat grass, camel sit / dash, piglin celebrate and admire gold, allay dance, axolotl play dead, frog jump, creeper swell, enderman scary face, evoker spell, golem flower and more.
- Hit a mob with the Baton to step through its own animations.

#### Mobs
- **Mob variants**: wolf, horse, axolotl, frog, fox, mooshroom, skeleton (stray, bogged), cave spider.
- **Mob inventory**: horses take a **saddle** and **horse armor** (leather, iron, gold, diamond, copper, netherite); camels take a saddle.
- **Mob panel**: a mob only shows the options it can use.
- **Spawn egg pictures** on every mob button.

#### Inventory
- **Tap to equip, like an armor stand**: tap an NPC while holding armor, a weapon or any item and it wears / holds it. Tap a horse with a saddle or horse armor. **Sneak + tap** opens the NPC's menu.
- **Glint on any item Minecraft can enchant**, in any slot: tools, weapons, armor, elytra, books, compasses and more.

#### Display: Java-style Modifiers
- **Hide body parts**, or make the body invisible while the gear stays.
- **Glowing** outline in Minecraft's 16 colours.
- **Hit overlay** strength, **Opacity** (100 / 75 / 50 / 25 %), **On Fire** (Minecraft's real burning, no damage), **Frozen** tint, **Bright**.
- **Gravity**: the NPC falls to the ground and stays there.
- **Deactivate NPC**: take it out of the scene, then bring it back from Presets › Props.
- **Duplicate / crowds** like Java:
  - shape, count, spacing, noise, ground snap;
  - no NPCs inside blocks; avoids water and lava; clears plants;
  - random size, skins or mob variants; Bendy poses.
- **Sync Selected To This NPC**: copy skin, pose, animation, facing, size, gear and look to every selected NPC.

#### FX Lab (new)
- **Frozen vanilla projectiles** using Minecraft's own models: arrow, trident, ghast / blaze / dragon fireball, snowball, egg, ender pearl, wind charge, splash potions, Bottle o' Enchanting, firework rocket. **Arrow Rain** places a whole volley.
- **Frozen effects**: critical hit, magic crit, explosion, smoke, hearts, angry, totem pop, snow, water splash, dust, fire, soul fire, ice block, lightning, sonic boom rings, and trails (crit, smoke, portal).
- **Props**: Block Cracks (10 stages), Shulker Box (17 colours, open or shut), End Crystal.
- **Projectiles are easy to aim**: Move carries a projectile pointing where you look; Rotate points it at whatever your crosshair is on.
- **Your Effects** list: every effect near you, tap to edit.
- NPC tints: **Hurt Flash**, **Frozen**, **On Fire**.

#### Props
- **Still particles around your NPC**: 20 particles placed as Minecraft's own particle pictures, frozen like a photo: fire, soul fire, campfire smoke, hearts, angry, happy sparkles, crits, magic, end rod, totem, music notes, explosion, lava, snow, electric spark, dragon breath, soul, smoke, splash, dust. Move or resize them with the Baton. Moving particles are still there if you want motion.
- **Holograms**: floating text with up to 4 lines, 16 colours and bold. Carry it with your view, put it above an NPC, set the height, duplicate it.

#### Studio panel
- **Java-style layout**: every section open (tap a header to fold just that one), Java's order and names, roomier rows, bigger tabs, Java's guide line.
- The panel **remembers your page** after every tap.
- **Green screen: only NPCs**: the blocks around your NPCs are saved, cleared and put back afterwards, even after a crash or save-and-quit.
- In-game **Handbook chapter: New In V4**.

#### Phone and PC
- Touch first: everything works with taps and your view.
- **Optional PC keybinds** in World › Controls (Auto / Always on / Off):
  - gizmo: WASD + Space / Shift to move, turn, bend or size;
  - look slider: A / D.

---

### 🐛 Bugs fixed (from V3)
- **Held items only worked on the first NPC.** Every NPC now gets them, and nearby NPCs can't grab the copy.
- **Checkboxes showed the wrong tick** after a tap, and two quick changes could undo each other.
- **The panel jumped back to page 1** after every tap, so you had to press Next page again.
- **NPCs, cameras and effects disappeared** at some view angles.
- **The green screen showed blocks** behind NPCs and **cut off their feet**.
- **The screen stayed black** after save-and-quit during a green screen / depth shot. Rejoining now resets everything.
- **Sneak didn't look like a real player crouch.** It now uses Minecraft's own crouch.
- **Undo missed changes** (skin, cloak, effects, place). It now remembers the whole NPC.
- **Gizmo Duplicate** copied the gizmo marker along with the NPC.
- **Block prop buttons showed missing (magenta) textures** for grass, planks, logs, TNT and others.
- **The particle menu showed only a green "+"** with no names.
- **Player poses twisted mobs and block props** (quick-pose hits, Pose Library, Bulk Pose, crowds). Mobs now use their own animations.
- **Seam lines** on arms and legs. Straight limbs are one piece again.
- **Errors instead of messages** for missing or locked NPCs, Layer Shot without NPCs, duplicating a locked NPC, or a backdrop with no NPCs. These now show a clear message.
- **Lag**: idle NPC checks went from about 25,600 reads every 10 s to 0 (with 40 NPCs); gizmo picking is 5× lighter; Fly Cam and riding mobs do less work every tick.

---

### ℹ️ Notes
- Old worlds and presets keep working. NPCs made in V3 load straight and keep their slim arms.
- Glint only works on items Minecraft can enchant (not blocks, food or sticks).
- Opacity uses a see-through material that can glow a little at night.
- Ideas from the Java NPC Studio (MIT) were studied and rebuilt the Bedrock way, with no code copied. Vanilla models, textures and animations are used by name from Minecraft's own resource pack.
