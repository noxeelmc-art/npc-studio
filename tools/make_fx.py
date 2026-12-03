"""
NPC Studio — FX Lab: frozen projectiles and effects that look exactly like vanilla Minecraft.

  python3 npc-studio/tools/make_fx.py [--src <bedrock-samples>/resource_pack]

How it stays 1:1 with vanilla:
- Projectiles use Minecraft's OWN models, textures and materials by name (geometry.arrow +
  textures/entity/arrows + material "arrow", geometry.item_sprite + textures/items/snowball, ...).
  The game loads them from its own files; nothing of them is copied into the pack.
- Effects (crits, smoke, explosion, hearts, totem, snow, splash, fire, sonic boom) are Minecraft's
  real particle sprites, tinted with the same colour math the vanilla particle files use, but frozen
  in place (each sprite turns to face the camera like a particle does). The sprites are cut from
  the vanilla atlases into one small sheet: RP/textures/entity/npcstudio/fx_atlas.png.
- Lightning is drawn by the game engine in vanilla (no model file), so it is rebuilt from layered
  translucent boxes in the bolt's colour.

Writes:
  BP/entities/fx.json, RP/entity/fx.json, RP/models/entity/npcstudio_fx.geo.json,
  RP/animations/npcstudio.fx.json, RP/render_controllers/npcstudio_fx.rc.json,
  RP/textures/entity/npcstudio/fx_atlas.png, BP/scripts/fxdata.js
Vanilla source images are cached in art/vanilla_fx/ (read once from bedrock-samples with --src).
"""
import argparse, json, math, os, random, shutil
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
CACHE = os.path.join(ROOT, "art", "vanilla_fx")
SOURCES = ["textures/particle/particles.png", "textures/particle/sonic_explosion.png", "textures/blocks/fire_0.png",
           "textures/blocks/soul_fire_0.png", "textures/blocks/ice.png", "textures/particle/soul.png",
           "textures/particle/campfire_smoke.png"]
FX_ID = "npcstudio:fx"
P = lambda name: f"query.property('npcstudio:{name}')"
KIND, VAR, YAW, PITCH, SCALE = P("fx_kind"), P("fx_var"), P("fx_yaw"), P("fx_pitch"), P("fx_scale")

# ------------------------------------------------------------------------------------------------
# Atlas: vanilla particle cells, multiplied by vanilla tints (same maths as particle_appearance_tinting)
# ------------------------------------------------------------------------------------------------
AT_W, AT_H = 256, 128
CELLS = {}  # name -> (u, v, w, h)


def build_atlas():
    src = {os.path.basename(s)[:-4]: Image.open(os.path.join(CACHE, os.path.basename(s))).convert("RGBA") for s in SOURCES}
    pt = src["particles"]
    at = Image.new("RGBA", (AT_W, AT_H), (0, 0, 0, 0))

    def put(name, img, x, y, tint=(1, 1, 1)):
        img = img.copy()
        px = img.load()
        for j in range(img.height):
            for i in range(img.width):
                r, g, b, a = px[i, j]
                px[i, j] = (round(r * tint[0]), round(g * tint[1]), round(b * tint[2]), a)
        at.alpha_composite(img, (x, y))
        CELLS[name] = (x, y, img.width, img.height)

    cell = lambda u, v, s=8: pt.crop((u, v, u + s, v + s))
    # smoke flipbook (row 0, frames run right to left: frame f at x = 56 - 8f)
    smoke = [cell(56 - 8 * f, 0) for f in range(8)]
    for t, (name, tint) in enumerate([("smoke_dark", (.25, .25, .25)), ("smoke_mid", (.45, .45, .45)),
                                      ("smoke_white", (.75, .75, .75)), ("snow", (.8745, .898, .9294))]):
        for f in range(8):
            put(f"{name}{f}", smoke[f], 64 * t + 8 * f, 0, tint)
    for t, (name, tint) in enumerate([("portal", (.55, .3, .85)), ("dust", (.73, .62, .48))]):
        for f in range(8):
            put(f"{name}{f}", smoke[f], 64 * t + 8 * f, 8, tint)
    # crit flipbook (row 72) — vanilla start colour (light) and end colour (brown)
    for t, (name, tint) in enumerate([("crit", (.82, .78, .78)), ("critb", (.8, .5, .3))]):
        for f in range(8):
            put(f"{name}{f}", cell(8 * f, 72), 64 * t + 8 * f, 16, tint)
    # magic crit (cell 16,32), start and end colour
    put("magic", cell(16, 32), 128, 16, (.75, .72, .8))
    put("magicb", cell(16, 32), 136, 16, (.5, .5, .8))
    # single cells
    put("heart", cell(0, 40), 144, 16)
    put("angry", cell(8, 40), 152, 16)
    put("flame", cell(0, 24), 160, 16)
    put("soulflame", cell(16, 24), 168, 16)
    for i in range(4):
        put(f"splash{i}", cell(24 + 8 * i, 8), 176 + 8 * i, 16)
    # totem flipbook (row 88), the five vanilla gradient colours
    for t, tint in enumerate([(.1, .4, 0), (.6, .6, 0), (.3, .6, .2), (.8, .8, .2), (0, .8, 0)]):
        for f in range(4):
            put(f"totem{t}_{f}", cell(8 * (f + 3), 88), 32 * t + 8 * f, 24, tint)
    # explosion flipbook (row 80, 16 frames), light and mid grey
    for t, (name, tint) in enumerate([("boom", (.95, .95, .95)), ("boomm", (.62, .62, .62))]):
        for f in range(16):
            put(f"{name}{f}", cell(8 * f, 80), 128 * t + 8 * f, 32, tint)
    # block textures (first frame of the animated strips), ice
    put("fire", src["fire_0"].crop((0, 0, 16, 16)), 0, 48)
    put("soulfire", src["soul_fire_0"].crop((0, 0, 16, 16)), 16, 48)
    put("ice", src["ice"].crop((0, 0, 16, 16)), 32, 48)
    # lightning: flat colour cells (outer glow, core), vanilla bolt colour
    put("bolt_glow", Image.new("RGBA", (4, 4), (115, 115, 140, 120)), 48, 48)
    put("bolt_core", Image.new("RGBA", (4, 4), (235, 235, 255, 235)), 52, 48)
    # sonic boom frames (32x32, vertical strip in vanilla), tint 0.85
    son = src["sonic_explosion"]
    for f in range(8):
        put(f"sonic{f}", son.crop((0, 32 * (f * 2), 32, 32 * (f * 2) + 32)), 32 * f, 64, (.85, .85, .85))
    # V4.38 still particles (Particle Props): more of Minecraft's sprites, rows 96+ of the atlas
    put("happy", cell(16, 40), 0, 96)
    for i, tint in enumerate([(.2, 1, .2), (1, .3, .6), (.3, .8, 1), (1, .85, .2)]):  # music note colours
        put(f"note{i}", cell(0, 32), 8 + 8 * i, 96, tint)
    for f in range(4):
        put(f"endrod{f}", cell(56 - 8 * f, 88), 40 + 8 * f, 96)
    put("lava", pt.crop((10, 26, 14, 30)), 72, 96)
    put("spark", cell(16, 48), 80, 96, (1, .9, 1))
    for f in range(3):
        put(f"dragon{f}", cell(40 + 8 * f, 0), 88 + 8 * f, 96, (.8, 0, .9))
    for f in range(4):
        put(f"soul{f}", src["soul"].crop((0, 16 * f, 16, 16 * f + 16)), 112 + 16 * f, 96)
    for f in range(4):
        put(f"campsmoke{f}", src["campfire_smoke"].crop((0, 16 * f, 16, 16 * f + 16)), 176 + 16 * f, 96)
    os.makedirs(os.path.join(ROOT, "RP", "textures", "entity", "npcstudio"), exist_ok=True)
    at.save(os.path.join(ROOT, "RP", "textures", "entity", "npcstudio", "fx_atlas.png"))


# ------------------------------------------------------------------------------------------------
# Geometry for the frozen effects
# ------------------------------------------------------------------------------------------------
def sprite(i, name, pos, size):
    u, v, w, h = CELLS[name]
    x, y, z = pos
    return {"name": f"s{i}", "parent": "fx", "pivot": [round(x, 3), round(y, 3), round(z, 3)],
            "cubes": [{"origin": [round(x - size / 2, 3), round(y - size / 2, 3), round(z, 3)], "size": [round(size, 3), round(size, 3), 0],
                       "uv": {"north": {"uv": [u, v], "uv_size": [w, h]}, "south": {"uv": [u + w, v], "uv_size": [-w, h]}}}]}


def geo(key, bones, vb=(4, 4)):
    return {"description": {"identifier": f"geometry.npcstudio.fx.{key}", "texture_width": AT_W, "texture_height": AT_H,
                            "visible_bounds_width": vb[0], "visible_bounds_height": vb[1], "visible_bounds_offset": [0, vb[1] / 2 - 0.5, 0]},
            "bones": [{"name": "fx", "pivot": [0, 0, 0]}] + bones}


def cloud(rng, n, names, center, radius, size, squash=(1, 1, 1)):
    out = []
    for i in range(n):
        th, ph = rng.uniform(0, 2 * math.pi), math.acos(rng.uniform(-1, 1))
        r = radius * rng.uniform(0.25, 1) ** 0.5
        pos = (center[0] + r * math.sin(ph) * math.cos(th) * squash[0], center[1] + r * math.cos(ph) * squash[1], center[2] + r * math.sin(ph) * math.sin(th) * squash[2])
        out.append(sprite(i, rng.choice(names), pos, rng.uniform(*size)))
    return out


def effects():
    """key -> (bones, sprite bone count, visible bounds). Sizes follow the vanilla particle sizes (px, 16 = 1 block)."""
    R = random.Random
    E = {}
    E["crit"] = cloud(R(1), 22, [f"crit{f}" for f in range(3, 8)] + [f"critb{f}" for f in range(3, 8)], (0, 0, 0), 12, (3.2, 4.8))
    E["magic"] = cloud(R(2), 22, ["magic", "magicb"], (0, 0, 0), 12, (2.4, 4.0))
    rng = R(3)
    boom = [sprite(i, rng.choice([f"boom{f}" for f in range(2, 9)] + [f"boomm{f}" for f in range(2, 9)]),
                   (rng.uniform(-22, 22), rng.uniform(-14, 22), rng.uniform(-22, 22)), rng.uniform(22, 34)) for i in range(16)]
    boom += [sprite(16 + i, rng.choice([f"smoke_dark{f}" for f in range(0, 4)]), (rng.uniform(-30, 30), rng.uniform(-10, 30), rng.uniform(-30, 30)), rng.uniform(4, 8)) for i in range(14)]
    E["explosion"] = boom
    E["smoke"] = cloud(R(4), 16, [f"smoke_white{f}" for f in range(0, 4)], (0, 4, 0), 10, (3.2, 14))
    rng = R(5)
    E["hearts"] = [sprite(i, "heart", (rng.uniform(-9, 9), rng.uniform(0, 12), rng.uniform(-9, 9)), rng.uniform(6.4, 9.6)) for i in range(7)]
    E["angry"] = [sprite(i, "angry", (rng.uniform(-6, 6), rng.uniform(0, 8), rng.uniform(-6, 6)), 4.5) for i in range(5)]
    rng = R(6)
    tot = []
    for i in range(80):
        a, y = rng.uniform(0, 2 * math.pi), rng.uniform(0, 40)
        r = rng.uniform(6, 18)
        tot.append(sprite(i, f"totem{rng.randrange(5)}_{rng.randrange(4)}", (r * math.cos(a), y, r * math.sin(a)), rng.uniform(1.6, 3.2)))
    E["totem"] = tot
    rng = R(7)
    E["snow"] = [sprite(i, f"snow{rng.randrange(2, 6)}", (rng.uniform(-18, 18), rng.uniform(0, 44), rng.uniform(-18, 18)), rng.uniform(2.4, 4)) for i in range(30)]
    rng = R(8)
    spl = []
    for i in range(22):
        a, r = rng.uniform(0, 2 * math.pi), rng.uniform(3, 14)
        spl.append(sprite(i, f"splash{rng.randrange(4)}", (r * math.cos(a), rng.uniform(0, 10) * (1 - r / 16) + 1, r * math.sin(a)), 3.2))
    E["splash"] = spl
    rng = R(9)
    E["dust"] = [sprite(i, f"dust{rng.randrange(1, 5)}", (rng.uniform(-10, 10), rng.uniform(0, 6), rng.uniform(-10, 10)), rng.uniform(4, 8)) for i in range(18)]
    # still particles (Particle Props), sized like the vanilla ones
    rng = R(10)
    E["happy"] = [sprite(i, "happy", (rng.uniform(-10, 10), rng.uniform(0, 22), rng.uniform(-10, 10)), 2.3) for i in range(14)]
    rng = R(11)
    E["notes"] = [sprite(i, f"note{rng.randrange(4)}", (rng.uniform(-8, 8), rng.uniform(4, 20), rng.uniform(-8, 8)), rng.uniform(4, 5.5)) for i in range(7)]
    E["endrod"] = cloud(R(12), 16, [f"endrod{f}" for f in range(4)], (0, 6, 0), 14, (1.8, 3.2))
    rng = R(13)
    E["lava"] = [sprite(i, "lava", (rng.uniform(-8, 8), rng.uniform(0, 12), rng.uniform(-8, 8)), rng.uniform(1.2, 2.8)) for i in range(14)]
    E["spark"] = cloud(R(14), 16, ["spark"], (0, 4, 0), 12, (1.6, 2.6))
    E["dragon"] = cloud(R(15), 26, [f"dragon{f}" for f in range(3)], (0, 2, 0), 12, (1.6, 2.4), (1, 0.4, 1))
    E["soul"] = cloud(R(16), 8, [f"soul{f}" for f in range(4)], (0, 6, 0), 12, (2.4, 4.2))
    E["campsmoke"] = [sprite(i, f"campsmoke{i % 4}", (math.sin(i * 1.7) * 3, 6 + i * 7, math.cos(i * 1.3) * 3), 10 + i * 2.5) for i in range(6)]
    # single sprites (trail pieces)
    E["crit1"] = [sprite(0, "crit6", (0, 0, 0), 4.2)]
    E["smoke1"] = [sprite(0, "smoke_mid2", (0, 0, 0), 5)]
    E["portal1"] = [sprite(0, "portal3", (0, 0, 0), 3.2)]
    E["sonic1"] = [sprite(0, "sonic0", (0, 0, 0), 48)]
    return E


def fire_geo(key, cell):
    u, v, w, h = CELLS[cell]
    pl = lambda n, r: {"name": n, "parent": "fx", "pivot": [0, 0, 0], "rotation": [0, r, 0],
                       "cubes": [{"origin": [-8, 0, 0], "size": [16, 16, 0], "uv": {"north": {"uv": [u, v], "uv_size": [w, h]}, "south": {"uv": [u + w, v], "uv_size": [-w, h]}}}]}
    return geo(key, [pl("a", 45), pl("b", -45)], (2, 2))


def ice_geo():
    u, v, w, h = CELLS["ice"]
    face = {f: {"uv": [u, v], "uv_size": [w, h]} for f in ("north", "south", "east", "west", "up", "down")}
    return geo("ice", [{"name": "ice", "parent": "fx", "pivot": [0, 0, 0], "cubes": [
        {"origin": [-8, 0, -8], "size": [16, 16, 16], "uv": face}, {"origin": [-8, 16, -8], "size": [16, 16, 16], "uv": face}]}], (2, 3))


def lightning_geo(n):
    """A bolt from the ground up, built as a chain of bones so every segment starts where the last ends."""
    rng = random.Random(100 + n)
    g, c = CELLS["bolt_glow"], CELLS["bolt_core"]
    fc = lambda cell: {f: {"uv": [cell[0], cell[1]], "uv_size": [cell[2], cell[3]]} for f in ("north", "south", "east", "west", "up", "down")}
    bones, ang = [], [0.0, 0.0]

    def seg(name, parent, base, length, rot, width):
        return {"name": name, "parent": parent, "pivot": base, "rotation": rot, "cubes": [
            {"origin": [base[0] - width * 1.6, base[1], base[2] - width * 1.6], "size": [width * 3.2, length, width * 3.2], "uv": fc(g)},
            {"origin": [base[0] - width / 2, base[1], base[2] - width / 2], "size": [width, length, width], "uv": fc(c)}]}

    parent, y, chain = "fx", 0.0, []
    for i in range(14):
        L = rng.uniform(40, 80)
        want = [rng.uniform(-28, 28), rng.uniform(-28, 28)]
        rot = [round(want[0] - ang[0], 2), 0, round(want[1] - ang[1], 2)]
        ang = want
        name = f"b{i}"
        bones.append(seg(name, parent, [0, round(y, 2), 0], round(L, 2), rot, 1.6))
        chain.append((name, y, L))
        parent, y = name, y + L
    for k, j in enumerate((3, 7, 10)):
        par, yy, LL = chain[j]
        p2, by = par, yy + LL * 0.6
        for s in range(3):
            L = rng.uniform(24, 44)
            bones.append(seg(f"r{k}_{s}", p2, [0, round(by, 2), 0], round(L, 2), [rng.uniform(-30, 30), 0, (1 if k % 2 else -1) * rng.uniform(35, 70) if s == 0 else rng.uniform(-25, 25)], 0.9))
            p2, by = f"r{k}_{s}", by + L
    return geo(f"bolt{n}", bones, (24, 72))


# ------------------------------------------------------------------------------------------------
# The kinds the scripts can spawn
# ------------------------------------------------------------------------------------------------
POTIONS = [("Water", "default"), ("Healing", "heal"), ("Harming", "harm"), ("Poison", "poison"), ("Regeneration", "regeneration"),
           ("Swiftness", "moveSpeed"), ("Slowness", "moveSlowdown"), ("Strength", "damageBoost"), ("Weakness", "weakness"),
           ("Fire Resistance", "fireResistance"), ("Invisibility", "invisibility"), ("Night Vision", "nightVision"),
           ("Leaping", "jump"), ("Slow Falling", "slowFall"), ("Levitation", "levitation"), ("Wither", "wither")]
SHULKERS = [("Shulker", "undyed"), ("White", "white"), ("Orange", "orange"), ("Magenta", "magenta"), ("Light Blue", "light_blue"),
            ("Yellow", "yellow"), ("Lime", "lime"), ("Pink", "pink"), ("Gray", "gray"), ("Light Gray", "silver"), ("Cyan", "cyan"),
            ("Purple", "purple"), ("Blue", "blue"), ("Brown", "brown"), ("Green", "green"), ("Red", "red"), ("Black", "black")]


def prop_spec(name):
    """Props: geometry, textures, material and the pose of each bone (fx_var picks the variant)."""
    S = f"{SCALE}"
    if name == "cracks":  # the block-breaking overlay on a block (Java's hammer overlay)
        face = {"uv": [0, 0], "uv_size": [16, 16]}
        g = {"description": {"identifier": "geometry.npcstudio.fx.cracks", "texture_width": 16, "texture_height": 16,
                             "visible_bounds_width": 3, "visible_bounds_height": 3, "visible_bounds_offset": [0, 0.5, 0]},
             "bones": [{"name": "fx", "pivot": [0, 0, 0], "cubes": [{"origin": [-8, 0, -8], "size": [16, 16, 16], "inflate": 0.01,
                                                                    "uv": {f: dict(face) for f in ("north", "south", "east", "west", "up", "down")}}]}]}
        return {"own_geo": g, "geometry": ("cracks", "geometry.npcstudio.fx.cracks"),
                "tex": [(f"crack{i}", f"textures/environment/destroy_stage_{i}") for i in range(10)], "tex_index": f"math.clamp({VAR}, 0, 9)",
                "mat": ("crack", "npcstudio_crack"), "bones": {"fx": {"scale": 1}}}
    if name == "shulker":  # a shulker box: the shulker's shell, the lid rises and turns when open
        open_ = f"({VAR} >= {len(SHULKERS)})"
        return {"geometry": ("shulker", "geometry.shulker.v1.8"),
                "tex": [(f"shulker_{k}", f"textures/entity/shulker/shulker_{k}") for _, k in SHULKERS], "tex_index": f"math.mod({VAR}, {len(SHULKERS)})",
                "mat": ("shulker", "shulker"),
                "bones": {"base": {"rotation": [0, f"-{YAW}", 0], "scale": S}, "head": {"scale": 0},
                          "lid": {"position": [0, f"{open_} ? 8 : 0", 0], "rotation": [0, f"{open_} ? -90 : 0", 0]}}}
    if name == "crystal":  # Minecraft's own end crystal, spinning and bobbing like in game
        return {"geometry": ("ender_crystal", "geometry.ender_crystal"),
                "tex": [("endercrystal", "textures/entity/endercrystal/endercrystal")], "tex_index": "0",
                "mat": ("ender_crystal", "ender_crystal"), "vanilla_anims": {"crystal_move": "animation.ender_crystal.move"},
                "bones": {"outerglass": {"scale": S}, "base": {"scale": f"{VAR} == 1 ? 0 : {S}"}}}
    raise ValueError(name)


# id, key, name, group, kind of render, options
KINDS = [
    (1, "arrow", "Arrow", "proj", {"vanilla": ("geometry.arrow", "arrows", "textures/entity/arrows", "arrow"), "aim": "body", "trail": 40, "scale": [0.7, 0.7, 0.9]}),
    (2, "trident", "Trident", "proj", {"vanilla": ("geometry.trident", "trident", "textures/entity/trident", "alpha"), "aim": "pole", "trident": True, "trail": 40,
                                       "vars": ["Normal", "Enchanted"]}),
    (3, "ghast_fireball", "Ghast Fireball", "proj", {"vanilla": ("geometry.fireball", "fireball", "textures/items/fireball", "fireball"), "bb": 2.0, "trail": 41, "lit": False}),
    (4, "blaze_fireball", "Blaze Fireball", "proj", {"vanilla": ("geometry.fireball", "fireball", "textures/items/fireball", "fireball"), "bb": 0.5, "trail": 41, "lit": False}),
    (5, "dragon_fireball", "Dragon Fireball", "proj", {"vanilla": ("geometry.fireball", "dragon_fireball", "textures/items/dragon_fireball", "fireball"), "bb": 2.0, "trail": 42, "lit": False}),
    (6, "snowball", "Snowball", "proj", {"vanilla": ("geometry.item_sprite", "snowball", "textures/items/snowball", "snowball"), "bb": 1.0}),
    (7, "egg", "Egg", "proj", {"vanilla": ("geometry.item_sprite", "egg", "textures/items/egg", "egg"), "bb": 1.0, "vars": ["White", "Brown", "Blue"],
                               "tex_vars": [("egg", "textures/items/egg"), ("egg_brown", "textures/items/brown_egg"), ("egg_blue", "textures/items/blue_egg")]}),
    (8, "ender_pearl", "Ender Pearl", "proj", {"vanilla": ("geometry.item_sprite", "ender_pearl", "textures/items/ender_pearl", "ender_pearl"), "bb": 1.0, "trail": 42}),
    (9, "wind_charge", "Wind Charge", "proj", {"vanilla": ("geometry.wind_charge", "wind_charge", "textures/entity/wind_charge", "breeze_wind"), "aim": "bone", "lit": False}),
    (10, "splash_potion", "Splash Potion", "proj", {"vanilla": ("geometry.item_sprite", "potion", "textures/items/potion_bottle_splash", "splash"), "bb": 1.0, "glint": True,
                                                    "vars": [p[0] for p in POTIONS],
                                                    "tex_vars": [(f"potion_{k}", "textures/items/potion_bottle_splash" + ("" if k == "default" else "_" + k)) for _, k in POTIONS]}),
    (11, "xp_bottle", "Bottle o' Enchanting", "proj", {"vanilla": ("geometry.item_sprite", "xp_bottle", "textures/items/experience_bottle", "xp"), "bb": 1.0, "glint": True}),
    (12, "firework", "Firework Rocket", "proj", {"vanilla": ("geometry.fireworks_rocket", "fireworks", "textures/entity/fireworks", "fireworks_rocket"), "aim": "body",
                                                 "scale": [0.6, 0.6, 0.6], "pos": [0, -3.5, 0], "trail": 41}),
    (20, "crit", "Critical Hit", "fx", {"sprites": "crit", "lit": False}),
    (21, "magic", "Magic Critical Hit", "fx", {"sprites": "magic", "lit": False}),
    (22, "explosion", "Explosion", "fx", {"sprites": "explosion"}),
    (23, "smoke", "Smoke Puff", "fx", {"sprites": "smoke"}),
    (24, "hearts", "Hearts", "fx", {"sprites": "hearts", "lit": False}),
    (25, "angry", "Angry Cloud", "fx", {"sprites": "angry", "lit": False}),
    (26, "totem", "Totem Pop", "fx", {"sprites": "totem", "lit": False}),
    (27, "snow", "Snowflakes", "fx", {"sprites": "snow"}),
    (28, "splash", "Water Splash", "fx", {"sprites": "splash"}),
    (29, "dust", "Dust Kick", "fx", {"sprites": "dust"}),
    (30, "fire", "Fire", "fx", {"block": "fire", "lit": False}),
    (31, "soul_fire", "Soul Fire", "fx", {"block": "soulfire", "lit": False}),
    (32, "lightning", "Lightning Bolt", "fx", {"bolt": 4, "lit": False, "vars": ["Bolt 1", "Bolt 2", "Bolt 3", "Bolt 4"]}),
    (33, "ice", "Ice Block", "fx", {"ice": True}),
    (34, "happy", "Happy Sparkles", "fx", {"sprites": "happy", "lit": False}),
    (35, "notes", "Music Notes", "fx", {"sprites": "notes", "lit": False}),
    (36, "endrod", "End Rod Glow", "fx", {"sprites": "endrod", "lit": False}),
    (37, "lava", "Lava Pops", "fx", {"sprites": "lava", "lit": False}),
    (38, "spark", "Electric Spark", "fx", {"sprites": "spark", "lit": False}),
    (39, "dragon", "Dragon Breath", "fx", {"sprites": "dragon", "lit": False}),
    (44, "soul", "Soul", "fx", {"sprites": "soul", "lit": False}),
    (45, "campsmoke", "Campfire Smoke", "fx", {"sprites": "campsmoke"}),
    (40, "crit1", "Crit (trail)", "part", {"sprites": "crit1", "lit": False}),
    (41, "smoke1", "Smoke (trail)", "part", {"sprites": "smoke1"}),
    (42, "portal1", "Portal (trail)", "part", {"sprites": "portal1", "lit": False}),
    (43, "sonic1", "Sonic Boom ring", "part", {"sprites": "sonic1", "lit": False, "frames": 8}),
    # props (Java's block model types): Minecraft's own models and textures
    (50, "cracks", "Block Cracks", "prop", {"prop": "cracks", "vars": [f"Stage {i + 1}" for i in range(10)]}),
    (51, "shulker_box", "Shulker Box", "prop", {"prop": "shulker", "vars": [f"{n}" for n, _ in SHULKERS] + [f"{n} (open)" for n, _ in SHULKERS]}),
    (52, "end_crystal", "End Crystal", "prop", {"prop": "crystal", "lit": False, "vars": ["With base", "No base"]}),
]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", help="<bedrock-samples>/resource_pack (only needed the first time)")
    a = ap.parse_args()
    os.makedirs(CACHE, exist_ok=True)
    for s in SOURCES:
        dst = os.path.join(CACHE, os.path.basename(s))
        if a.src:
            shutil.copy(os.path.join(a.src, s), dst)
        elif not os.path.exists(dst):
            raise SystemExit(f"missing {dst}: run once with --src <bedrock-samples>/resource_pack")
    build_atlas()

    E = effects()
    geos = [geo(k, b, (8, 6) if k in ("explosion", "sonic1") else (4, 4)) for k, b in E.items()]
    geos += [fire_geo("fire", "fire"), fire_geo("soulfire", "soulfire"), ice_geo()] + [lightning_geo(n) for n in range(4)]

    client = {"identifier": FX_ID, "materials": {"arrow": "arrow", "fireball": "fireball", "snowball": "snowball", "egg": "egg", "ender_pearl": "ender_pearl",
                                                 "breeze_wind": "breeze_wind", "fireworks_rocket": "fireworks_rocket", "splash": "splash_potion_enchanted",
                                                 "xp": "xp_bottle", "alpha": "entity_alphatest", "glint": "entity_alphatest_glint", "blend": "entity_alphablend"},
              "textures": {"atlas": "textures/entity/npcstudio/fx_atlas", "enchanted": "textures/misc/enchanted_item_glint"},
              "geometry": {}, "render_controllers": [], "animations": {"billboard": "animation.actor.billboard"},
              "scripts": {"pre_animation": [f"v.k = {KIND};"], "animate": []}}
    rcs, anims, data, bb_conds = {}, {}, [], []
    S = f"{SCALE}"

    for kid, key, name, group, o in KINDS:
        cond = f"v.k == {kid}"
        lit = o.get("lit", True)
        entry = {"id": kid, "key": key, "name": name, "group": group, "vars": o.get("vars", []), "trail": o.get("trail", 0),
                 "aim": bool(o.get("aim")), "frames": o.get("frames", 0)}
        data.append(entry)
        if "prop" in o:
            p = prop_spec(o["prop"])
            gk, gid = p["geometry"]
            client["geometry"][gk] = gid
            if p.get("own_geo"):
                geos.append(p["own_geo"])
            for tk, tp in p["tex"]:
                client["textures"][tk] = tp
            mk, mat = p["mat"]
            client["materials"][mk] = mat
            rc = {"geometry": f"Geometry.{gk}", "materials": [{"*": f"Material.{mk}"}], "textures": [f"Array.t[{p['tex_index']}]"],
                  "arrays": {"textures": {"Array.t": [f"Texture.{tk}" for tk, _ in p["tex"]]}}}
            if not lit or o["prop"] == "cracks":
                rc["ignore_lighting"] = True
            rcs[f"controller.render.npcstudio.fx.{key}"] = rc
            client["render_controllers"].append({f"controller.render.npcstudio.fx.{key}": cond})
            an = f"animation.npcstudio.fx.{key}"
            anims[an] = {"loop": True, "bones": p["bones"]}
            client["animations"][key] = an
            client["scripts"]["animate"].append({key: cond})
            for vk, vid in p.get("vanilla_anims", {}).items():
                client["animations"][vk] = vid
                client["scripts"]["animate"].append({vk: cond})
        elif "vanilla" in o:
            g, tkey, tpath, mat = o["vanilla"]
            gk = g.split(".")[-1]
            client["geometry"][gk] = g
            if "tex_vars" in o:
                for tk, tp in o["tex_vars"]:
                    client["textures"][tk] = tp
                tex = [f"Array.t[math.clamp({VAR}, 0, {len(o['tex_vars']) - 1})]"]
                arrays = {"textures": {"Array.t": [f"Texture.{tk}" for tk, _ in o["tex_vars"]]}}
            else:
                client["textures"][tkey] = tpath
                tex, arrays = [f"Texture.{tkey}"], None
            if o.get("glint"):
                tex.append("Texture.enchanted")
            rc = {"geometry": f"Geometry.{gk}", "materials": [{"*": f"Material.{mat}"}], "textures": tex}
            if arrays:
                rc["arrays"] = arrays
            if o.get("trident"):  # second render controller with the enchant glint
                rcg = dict(rc, materials=[{"*": "Material.glint"}], textures=tex + ["Texture.enchanted"])
                rcs[f"controller.render.npcstudio.fx.{key}_glint"] = rcg
                client["render_controllers"].append({f"controller.render.npcstudio.fx.{key}_glint": f"{cond} && {VAR} == 1"})
                cond_rc = f"{cond} && {VAR} != 1"
            else:
                cond_rc = cond
            if not lit:
                rc["ignore_lighting"] = True
            if key == "wind_charge":
                rc["light_color_multiplier"] = 1.6
            rcs[f"controller.render.npcstudio.fx.{key}"] = rc
            client["render_controllers"].append({f"controller.render.npcstudio.fx.{key}": cond_rc})
            # pose: aimed (yaw/pitch properties) or billboard (faces the camera like vanilla), plus size
            an = f"animation.npcstudio.fx.{key}"
            if "bb" in o:
                bone = {"scale": f"{S} * {o['bb']}"}
                anims[an] = {"loop": True, "bones": {"body": bone}}
                bb_conds.append(cond)
            else:
                sc = o.get("scale", [1, 1, 1])
                rotx = f"-{PITCH}" if not o.get("trident") else f"-90 - {PITCH}"
                bone = {"rotation": [rotx, f"-{YAW}", 0], "scale": [f"{S} * {sc[0]}", f"{S} * {sc[1]}", f"{S} * {sc[2]}"]}
                if o.get("pos"):
                    bone["position"] = o["pos"]
                anims[an] = {"loop": True, "bones": {o["aim"]: bone}}
            client["animations"][key] = an
            client["scripts"]["animate"].append({key: cond})
        else:
            # our sprite / block / bolt geometries on the vanilla-cut atlas
            if "sprites" in o:
                gks = [o["sprites"]]
            elif "block" in o:
                gks = [o["block"]]
            elif "ice" in o:
                gks = ["ice"]
            else:
                gks = [f"bolt{n}" for n in range(o["bolt"])]
            for gk in gks:
                client["geometry"][f"fx_{gk}"] = f"geometry.npcstudio.fx.{gk}"
            rc = {"geometry": f"Geometry.fx_{gks[0]}" if len(gks) == 1 else f"Array.g[math.clamp({VAR}, 0, {len(gks) - 1})]",
                  "materials": [{"*": "Material.blend" if ("ice" in o or "bolt" in o) else "Material.alpha"}], "textures": ["Texture.atlas"]}
            if len(gks) > 1:
                rc["arrays"] = {"geometries": {"Array.g": [f"Geometry.fx_{g}" for g in gks]}}
            if not lit:
                rc["ignore_lighting"] = True
            if o.get("frames"):  # sonic boom: pick the frame by fx_var
                rc["uv_anim"] = {"offset": [f"math.clamp({VAR}, 0, {o['frames'] - 1}) * {32 / AT_W}", 0], "scale": [1, 1]}
            rcs[f"controller.render.npcstudio.fx.{key}"] = rc
            client["render_controllers"].append({f"controller.render.npcstudio.fx.{key}": cond})
            an = f"animation.npcstudio.fx.{key}"
            bones = {"fx": {"scale": S}}
            if "sprites" in o:  # every sprite faces the camera, like a particle
                for b in E[o["sprites"]]:
                    bones[b["name"]] = {"rotation": ["query.camera_rotation(0)", "query.camera_rotation(1)", 0]}
            elif "bolt" in o or "block" in o or "ice" in o:
                bones["fx"]["rotation"] = [0, f"-{YAW}", 0]
            anims[an] = {"loop": True, "bones": bones}
            client["animations"][key] = an
            client["scripts"]["animate"].append({key: cond})

    client["scripts"]["animate"].insert(0, {"billboard": " || ".join(bb_conds)})  # vanilla billboard for item-sprite projectiles
    out = lambda *p: os.path.join(ROOT, *p)
    json.dump({"format_version": "1.12.0", "minecraft:geometry": geos}, open(out("RP", "models", "entity", "npcstudio_fx.geo.json"), "w"), indent=1)
    json.dump({"format_version": "1.10.0", "animations": anims}, open(out("RP", "animations", "npcstudio.fx.json"), "w"), indent=1)
    json.dump({"format_version": "1.10.0", "render_controllers": rcs}, open(out("RP", "render_controllers", "npcstudio_fx.rc.json"), "w"), indent=1)
    json.dump({"format_version": "1.10.0", "minecraft:client_entity": {"description": client}}, open(out("RP", "entity", "fx.json"), "w"), indent=1)

    prop = lambda t, rng, d: {"type": t, "range": rng, "default": d, "client_sync": True}
    bp = {"format_version": "1.21.0", "minecraft:entity": {
        "description": {"identifier": FX_ID, "is_spawnable": False, "is_summonable": True, "is_experimental": False,
                        "properties": {"npcstudio:fx_kind": prop("int", [0, 63], 0), "npcstudio:fx_var": prop("int", [0, 63], 0),
                                       "npcstudio:fx_yaw": prop("float", [-180.0, 180.0], 0.0), "npcstudio:fx_pitch": prop("float", [-90.0, 90.0], 0.0),
                                       "npcstudio:fx_scale": prop("float", [0.1, 10.0], 1.0)}},
        "components": {
            "minecraft:type_family": {"family": ["npcstudio_fx", "inanimate"]},
            "minecraft:collision_box": {"width": 0.4, "height": 0.4},
            "minecraft:physics": {"has_gravity": False, "has_collision": False},
            "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
            "minecraft:damage_sensor": {"triggers": {"cause": "all", "deals_damage": "no"}},
            "minecraft:health": {"value": 1, "max": 1},
            "minecraft:fire_immune": True,
            "minecraft:knockback_resistance": {"value": 1.0},
            "minecraft:body_rotation_blocked": {},
            "minecraft:persistent": {},
            "minecraft:nameable": {"always_show": False, "allow_name_tag_renaming": False}}}}
    json.dump(bp, open(out("BP", "entities", "fx.json"), "w"), indent=1)

    js = ("// Generated by tools/make_fx.py — FX Lab kinds (frozen vanilla projectiles and effects).\n"
          f"export const FX_ID = \"{FX_ID}\";\nexport const FX_FAMILY = \"npcstudio_fx\";\n"
          f"export const FX_KINDS = {json.dumps(data, indent=1)};\n")
    open(out("BP", "scripts", "fxdata.js"), "w").write(js)
    patch_npc(out)
    patch_backdrop(out)
    # Block Cracks: Minecraft's block-breaking blend (2 x crack texture x what is behind it)
    mp = out("RP", "materials", "entity.material")
    mats = json.load(open(mp))
    mats["materials"]["npcstudio_crack:entity_alphatest"] = {"+states": ["Blending", "DisableDepthWrite"], "blendSrc": "DestColor", "blendDst": "SourceColor"}
    json.dump(mats, open(mp, "w"), indent=2)
    print(f"FX Lab: {len(KINDS)} kinds, {len(geos)} geometries, atlas {AT_W}x{AT_H}")


def patch_npc(out):
    """NPC side of FX Lab (safe to run again):
    - real vanilla burning: the NPC is no longer fire immune (its damage sensor still cancels all damage)
    - npcstudio:flags needs at least 20 bits; bit 18 = hurt flash, bit 19 = frozen
    The hurt / frozen tint itself (overlay_color) is written by make_rig.py, which runs next."""
    bp_path = out("BP", "entities", "npc_studio.json")
    e = json.load(open(bp_path))
    ent = e["minecraft:entity"]
    ent["components"].pop("minecraft:fire_immune", None)
    rng = ent["description"]["properties"]["npcstudio:flags"]["range"]
    rng[1] = max(rng[1], 1048575)
    json.dump(e, open(bp_path, "w"), indent=2)


def patch_backdrop(out):
    """Color screens: adds a red screen next to green, black, white and blue."""
    Image.new("RGBA", (4, 4), (255, 0, 0, 255)).save(out("RP", "textures", "entity", "npcstudio", "backdrop_red.png"))
    ce_path = out("RP", "entity", "backdrop.json")
    ce = json.load(open(ce_path))
    ce["minecraft:client_entity"]["description"]["textures"]["red"] = "textures/entity/npcstudio/backdrop_red"
    json.dump(ce, open(ce_path, "w"), indent=2)
    rc_path = out("RP", "render_controllers", "npcstudio_backdrop.rc.json")
    rc = json.load(open(rc_path))
    arr = rc["render_controllers"]["controller.render.npcstudio.backdrop"]["arrays"]["textures"]["Array.bd"]
    if "Texture.red" not in arr:
        arr.append("Texture.red")
    json.dump(rc, open(rc_path, "w"), indent=2)
    bp_path = out("BP", "entities", "backdrop.json")
    bp = json.load(open(bp_path))
    bp["minecraft:entity"]["description"]["properties"]["npcstudio:color"]["range"] = [0, len(arr) - 1]
    json.dump(bp, open(bp_path, "w"), indent=2)


if __name__ == "__main__":
    main()
