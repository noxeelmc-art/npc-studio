"""
NPC Studio — make_rig.py : the bendable player rig and the Java editor's Look switches.
Run it after make_fx.py (README, step 6). Safe to run again: every step checks what is already there.

What it does
  1. NPC properties (an entity can hold 32 and the NPC already used all of them):
       - npcstudio:locked moves to a dynamic property (scripts only, the client never needed it)
       - npcstudio:slim moves into npcstudio:flags bit 20
       - new npcstudio:bends (elbows and knees, 4 x 6 bits, angle = (v - 8) * 3 degrees)
       - new npcstudio:look  (hidden parts, glow outline + colour, mob variant, hurt flash strength)
       - npcstudio:flags grows to 24 bits
  2. Elbows and knees: each arm and leg of the player, outline and silhouette models is cut in two at
     its middle. The lower half is a new child bone (rightForearm, leftForearm, rightShin, leftShin)
     that turns at the joint. The skin keeps its exact pixels: the upper half reads the top of the
     limb's texture strip, the lower half the bottom, and the hand / foot keeps its own bottom face.
     Held items move to the forearm, so a sword follows a bent elbow.
  3. The freepose animation turns the new bones from npcstudio:bends.
  4. Render controllers: slim read from flags, hidden parts (part_visibility), the glow outline in
     Minecraft's 16 team colours (the silhouette drawn in the glow colour when the NPC is not
     selected), and the hurt flash strength.

npcstudio:look bits
  0-5    hidden: head, body, right arm, left arm, right leg, left leg (all six = invisible body, gear stays)
  6      reserved
  7      glow outline
  8-11   glow colour, stored as 15 - colour (Minecraft's 16 text colours; 0 stored = white)
  12-15  mob variant (texture), read by make_mobs.py
  16-17  hurt flash strength (0 vanilla 0.5, 1 soft 0.25, 2 strong 0.7, 3 full 0.9)
  18-19  opacity (0 solid, 1 = 75 %, 2 = 50 %, 3 = 25 %): Minecraft's see-through entity material
Copyright (c) 2026 NoxeelMC.
"""
import json, os
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
P = lambda *a: os.path.join(ROOT, *a)

FL = "query.property('npcstudio:flags')"
LK = "query.property('npcstudio:look')"
BD = "query.property('npcstudio:bends')"
SLIM_OLD = "query.property('npcstudio:slim')"
SLIM_NEW = f"(math.mod(math.floor({FL} / 1048576), 2) == 1)"
bit = lambda prop, n: f"math.mod(math.floor({prop} / {2 ** n}), 2)"

BEND_DEFAULT = 0  # every joint straight. 0 MUST mean straight: NPCs made before V4 can load with 0
# each joint is 6 bits s = (angle / 3) mod 64, read back as ((s + 8) mod 64 - 8) * 3 degrees (-24 .. 165)
# limb -> (lower bone, bends slot, sign: forearms bend forward (-x), shins backward (+x))
LIMBS = {
    "rightArm": ("rightForearm", 0, -1),
    "leftArm": ("leftForearm", 1, -1),
    "rightLeg": ("rightShin", 2, 1),
    "leftLeg": ("leftShin", 3, 1),
}
# outer layers ride with their limb half
LAYERS = {"rightSleeve": ("rightArm", "rightForesleeve"), "leftSleeve": ("leftArm", "leftForesleeve"),
          "rightPants": ("rightLeg", "rightShinPants"), "leftPants": ("leftLeg", "leftShinPants")}
ITEMS = {"rightItem": "rightArm", "leftItem": "leftArm"}
PART_BONES = [  # look bits 0-5
    ["head", "hat"],
    ["body", "jacket"],
    ["rightArm", "rightSleeve", "rightForearm", "rightForesleeve"],
    ["leftArm", "leftSleeve", "leftForearm", "leftForesleeve"],
    ["rightLeg", "rightPants", "rightShin", "rightShinPants"],
    ["leftLeg", "leftPants", "leftShin", "leftShinPants"],
]
# Minecraft's 16 text / team colours (§0 - §f)
GLOW = ["000000", "0000AA", "00AA00", "00AAAA", "AA0000", "AA00AA", "FFAA00", "AAAAAA",
        "555555", "5555FF", "55FF55", "55FFFF", "FF5555", "FF55FF", "FFFF55", "FFFFFF"]
GLOW_NAMES = ["Black", "Dark Blue", "Dark Green", "Dark Aqua", "Dark Red", "Dark Purple", "Gold", "Gray",
              "Dark Gray", "Blue", "Green", "Aqua", "Red", "Light Purple", "Yellow", "White"]


def load(path):
    return json.load(open(path, encoding="utf-8"))


def save(path, obj):
    indent = 2
    if os.path.exists(path):  # keep the file's own layout, so a re-run only shows real changes
        lines = open(path, encoding="utf-8").read().split("\n", 2)
        if len(lines) > 1 and lines[1].startswith(" "):
            indent = len(lines[1]) - len(lines[1].lstrip(" "))
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, indent=indent)


# ---------- 1. properties ----------
def patch_properties():
    path = P("BP", "entities", "npc_studio.json")
    e = load(path)
    props = e["minecraft:entity"]["description"]["properties"]
    props.pop("npcstudio:slim", None)
    props.pop("npcstudio:locked", None)
    props["npcstudio:flags"]["range"] = [0, 16777215]
    # anim: 0-63 = which animation (32+ = the mob's own), / 64 = frozen frame + 1 (Java's frame slider)
    props["npcstudio:anim"]["range"] = [0, 65535]
    props["npcstudio:bends"] = {"type": "int", "range": [0, 16777215], "default": BEND_DEFAULT, "client_sync": True}
    props.setdefault("npcstudio:look", {"type": "int", "range": [0, 16777215], "default": 0, "client_sync": True})
    assert len(props) <= 32, f"too many entity properties: {len(props)}"
    save(path, e)
    return len(props)


# ---------- 2. elbows and knees ----------
def cut(cube, uv_box):
    """Split one 12-high limb cube at its middle. Returns (upper, lower, cap) cubes."""
    (x, y, z), (w, h, d) = cube["origin"], cube["size"]
    half = h // 2 if h % 2 == 0 else h / 2
    upper = {**cube, "origin": [x, y + half, z], "size": [w, half, d]}
    lower = {**cube, "origin": [x, y, z], "size": [w, half, d]}
    cap = None
    if uv_box:
        u, v = cube["uv"]
        upper["uv"] = [u, v]  # top + the top half of every side strip
        lower["uv"] = [u, v + half]  # the bottom half of every side strip
        # the lower box would read its bottom face from the wrong pixels; a paper-thin cap just
        # below it shows the limb's real bottom face (hand / foot)
        cap = {"origin": [x, y - 0.01, z], "size": [w, 0, d], "uv": {"down": {"uv": [u + d + w, v], "uv_size": [w, d]}}}
        if "inflate" in cube:
            cap["inflate"] = cube["inflate"]
    return upper, lower, cap


def split_geometry(g, skin):
    """skin=True: the textured player model (box UV, caps, layers, items). Else outline / silhouette."""
    bones = g["bones"]
    names = {b["name"] for b in bones}
    if "rightForearm" in names:
        return False
    by = {b["name"]: b for b in bones}
    out = []
    joint = {}
    for b in bones:
        out.append(b)
        if b["name"] in LIMBS and b.get("cubes"):
            lower_name = LIMBS[b["name"]][0]
            c = b["cubes"][0]
            uv_box = skin and isinstance(c.get("uv"), list)
            upper, lower, cap = cut(c, uv_box)
            b["cubes"] = [upper]
            jy = upper["origin"][1]
            px = b["pivot"][0]
            joint[b["name"]] = jy
            nb = {"name": lower_name, "parent": b["name"], "pivot": [px, jy, 0], "cubes": [lower] + ([cap] if cap else [])}
            out.append(nb)
        elif b["name"] in LIMBS and not b.get("cubes"):  # the prop model: an empty skeleton
            lower_name = LIMBS[b["name"]][0]
            jy = b["pivot"][1] - 6 + (0 if "Leg" in b["name"] else 2)  # arm pivot 22 -> joint 18; leg 12 -> 6
            joint[b["name"]] = jy
            out.append({"name": lower_name, "parent": b["name"], "pivot": [b["pivot"][0], jy, 0]})
    # outer layers: the lower half moves to a child of the lower limb
    final = []
    for b in out:
        final.append(b)
        if b["name"] in LAYERS and b.get("cubes"):
            limb, lname = LAYERS[b["name"]]
            c = b["cubes"][0]
            upper, lower, cap = cut(c, isinstance(c.get("uv"), list))
            b["cubes"] = [upper]
            final.append({"name": lname, "parent": LIMBS[limb][0], "pivot": [b["pivot"][0], upper["origin"][1], 0],
                          "cubes": [lower] + ([cap] if cap else [])})
    for b in final:
        if b["name"] in ITEMS and b.get("parent") == ITEMS[b["name"]] and ITEMS[b["name"]] in joint:
            b["parent"] = LIMBS[ITEMS[b["name"]]][0]
    g["bones"] = final
    return True


WHOLE = "Whole"  # suffix: the uncut limb / layer cube, shown while its joint is straight


def add_whole(g):
    """V4.37 seamless limbs: a cut limb shows a thin line at the joint. Each limb (and its sleeve /
    pants layer) gets one more child bone with the original uncut cube; the render controller shows
    it while the joint is straight and the two halves only once it bends."""
    bones = g["bones"]
    by = {b["name"]: b for b in bones}
    pairs = [(limb, low) for limb, (low, _k, _s) in LIMBS.items()]
    pairs += [(layer, lname) for layer, (_limb, lname) in LAYERS.items()]
    added = False
    for upper_name, lower_name in pairs:
        up, low = by.get(upper_name), by.get(lower_name)
        if not up or not low or not up.get("cubes") or not low.get("cubes") or upper_name + WHOLE in by:
            continue
        u, l = up["cubes"][0], low["cubes"][0]
        whole = {**u, "origin": list(l["origin"]), "size": [u["size"][0], u["size"][1] + l["size"][1], u["size"][2]]}
        bones.append({"name": upper_name + WHOLE, "parent": upper_name, "pivot": list(up["pivot"]), "cubes": [whole]})
        added = True
    return added


def patch_models():
    done = 0
    for fn, skin in (("npcstudio_player.geo.json", True), ("npcstudio_outline.geo.json", False),
                     ("npcstudio_silhouette.geo.json", False), ("npcstudio_prop.geo.json", False)):
        path = P("RP", "models", "entity", fn)
        d = load(path)
        for g in d["minecraft:geometry"]:
            done += split_geometry(g, skin)
            done += add_whole(g)
        save(path, d)
    return done


# ---------- 3. freepose ----------
def patch_freepose():
    path = P("RP", "animations", "npcstudio.freepose.json")
    d = load(path)
    bones = d["animations"]["animation.npcstudio.freepose"]["bones"]
    for limb, (lower, k, sign) in LIMBS.items():
        v = f"math.mod(math.floor({BD} / {64 ** k}), 64)" if k else f"math.mod({BD}, 64)"
        bones[lower] = {"rotation": [f"{'-' if sign < 0 else ''}(math.mod({v} + 8, 64) - 8) * 3", 0, 0]}
    save(path, d)


# ---------- 3b. player animations: stand still on a frame (V4.37) ----------
ANIM_T = "variable.npcs_t"
def patch_procedural():
    """The player animations ran on query.life_time (always moving). They now read variable.npcs_t:
    the real time while Play is on (npcstudio:anim / 64 == 1023), else the chosen frame x 0.05 s."""
    path = P("RP", "animations", "npcstudio.procedural.json")
    d = load(path)
    d = deep_replace(d, "query.life_time", ANIM_T)
    save(path, d)
    path = P("RP", "entity", "npc_studio.json")
    e = load(path)
    sc = e["minecraft:client_entity"]["description"]["scripts"]
    f = "math.floor(query.property('npcstudio:anim') / 64)"
    sc["pre_animation"] = [f"{ANIM_T} = {f} == 1023 ? query.life_time : {f} * 0.05;"]
    save(path, e)


# ---------- 4. render controllers ----------
def bend_of(limb):
    k = LIMBS[limb][1]
    return f"math.mod(math.floor({BD} / {64 ** k}), 64)" if k else f"math.mod({BD}, 64)"


def part_visibility(extra_hide=None):
    vis = [{"*": True}]
    limb_of = {**{l: l for l in LIMBS}, **{low: l for l, (low, _k, _s) in LIMBS.items()},
               **{lay: limb for lay, (limb, _n) in LAYERS.items()}, **{n: limb for _lay, (limb, n) in LAYERS.items()}}
    for i, group in enumerate(PART_BONES):
        for bone in group:
            shown = f"{bit(LK, i)} == 0"
            limb = limb_of.get(bone)
            if limb:
                # the two halves only while the joint is bent; straight = the uncut cube (no seam)
                vis.append({bone: f"{shown} && {bend_of(limb)} != 0"})
                if bone in LIMBS or bone in LAYERS:
                    vis.append({bone + WHOLE: f"{shown} && {bend_of(limb)} == 0"})
            else:
                vis.append({bone: shown})
    return vis


def overlay():
    hurt, frost = bit(FL, 18), bit(FL, 19)
    strength = f"math.mod(math.floor({LK} / 65536), 4)"
    a_hurt = f"({strength} == 0 ? 0.5 : ({strength} == 1 ? 0.25 : ({strength} == 2 ? 0.7 : 0.9)))"
    return {"r": f"{hurt} ? 1.0 : 0.6", "g": f"{hurt} ? 0.0 : 0.86", "b": f"{hurt} ? 0.0 : 1.0",
            "a": f"{hurt} ? {a_hurt} : ({frost} ? 0.45 : 0.0)"}


def deep_replace(o, old, new):
    if isinstance(o, str):
        return o.replace(old, new)
    if isinstance(o, list):
        return [deep_replace(x, old, new) for x in o]
    if isinstance(o, dict):
        return {k: deep_replace(v, old, new) for k, v in o.items()}
    return o


def patch_render_controllers():
    path = P("RP", "render_controllers", "npcstudio.rc.json")
    rc = deep_replace(load(path), SLIM_OLD, SLIM_NEW)
    rcs = rc["render_controllers"]
    for k in ("default", "bright", "outline", "outline_sil"):
        rcs[f"controller.render.npcstudio.{k}"]["part_visibility"] = part_visibility()
    for k in ("default", "bright", "cape", "custom_model", "custom_model_bright", "mob", "mob_bright"):
        c = rcs.get(f"controller.render.npcstudio.{k}")
        if c is not None:
            c["overlay_color"] = overlay()
    # opacity (Java's Opacity slider): the body is drawn with the see-through material, alpha from look bits 18-19
    op = f"math.mod(math.floor({LK} / 262144), 4)"
    alpha = f"{op} == 0 ? 1.0 : ({op} == 1 ? 0.75 : ({op} == 2 ? 0.5 : 0.25))"
    for k in ("default", "bright", "custom_model", "custom_model_bright"):
        c = rcs[f"controller.render.npcstudio.{k}"]
        c.setdefault("arrays", {})["materials"] = {"Array.op": ["Material.default", "Material.ghost"]}
        c["materials"] = [{"*": f"Array.op[{op} > 0 ? 1 : 0]"}]
        c["color"] = {"r": 1.0, "g": 1.0, "b": 1.0, "a": alpha}
    for k in ("mob", "mob_bright"):
        c = rcs[f"controller.render.npcstudio.{k}"]
        mats = c["arrays"].setdefault("materials", {"Array.mat": ["Material.default", "Material.mob_glow"]})
        if "Material.ghost" not in mats["Array.mat"]:
            mats["Array.mat"].append("Material.ghost")
        glow_idx = c["materials"][0]["*"]
        if "Material" not in glow_idx and "? 2 :" not in glow_idx:
            inner = glow_idx[len("Array.mat["):-1]
            c["materials"] = [{"*": f"Array.mat[{op} > 0 ? 2 : ({inner})]"}]
        c["color"] = {"r": 1.0, "g": 1.0, "b": 1.0, "a": alpha}
    sil = rcs["controller.render.npcstudio.outline_sil"]
    sil.setdefault("arrays", {})["textures"] = {"Array.glow": [f"Texture.glow{i}" for i in range(16)] + ["Texture.outline_sil"]}
    # selected: the cyan selection colour; only glowing: the glow colour
    # the colour is stored as 15 - colour, so a new NPC (look = 0) glows white like Java's default
    sil["textures"] = [f"Array.glow[{bit(FL, 0)} == 1 ? 16 : 15 - math.mod(math.floor({LK} / 256), 16)]"]
    save(path, rc)

    # the client entity: glow textures + the outline condition
    path = P("RP", "entity", "npc_studio.json")
    ce = load(path)
    de = ce["minecraft:client_entity"]["description"]
    for i in range(16):
        de["textures"][f"glow{i}"] = f"textures/entity/npcstudio/glow{i}"
    # V4.37: plain entity_alphablend ignores the render controller's colour alpha (tested in game).
    # Minecraft's warden fades its glowing layers with exactly that alpha, so its material does too.
    de["materials"]["ghost"] = "warden_bioluminescent_layer"
    old = de["render_controllers"]
    cond_sil = (f"(query.property('npcstudio:skin_index') < 32) && {bit(FL, 6)} == 0 && "
                f"((math.mod({FL}, 2) == 1 && {bit(FL, 9)} == 0) || {bit(LK, 7)} == 1)")
    de["render_controllers"] = [({"controller.render.npcstudio.outline_sil": cond_sil}
                                 if "controller.render.npcstudio.outline_sil" in r else r) for r in old]
    de["render_controllers"] = deep_replace(de["render_controllers"], SLIM_OLD, SLIM_NEW)
    # the animation number lives in the low 6 bits of npcstudio:anim (the rest is the frozen frame)
    de["scripts"] = deep_replace(de["scripts"], "query.property('npcstudio:anim') ==", "math.mod(query.property('npcstudio:anim'), 64) ==")
    save(path, ce)
    for i, hexc in enumerate(GLOW):
        c = tuple(int(hexc[j:j + 2], 16) for j in (0, 2, 4))
        Image.new("RGBA", (4, 4), c + (255,)).save(P("RP", "textures", "entity", "npcstudio", f"glow{i}.png"))


# ---------- 5. never cut off on screen ----------
# Minecraft skips drawing an entity when its "visible bounds" box is off screen. The old 6 x 6 box was too
# small for a posed / moved / scaled NPC (and 3 x 3 for a camera), so they vanished at some angles.
BOUNDS = {"npcstudio_player": (14, 14, 5), "npcstudio_outline": (14, 14, 5), "npcstudio_silhouette": (14, 14, 5),
          "npcstudio_prop": (14, 14, 5), "npcstudio_cape": (14, 14, 5), "npcstudio_mobs": (16, 16, 5),
          "npcstudio_camera": (8, 8, 1), "npcstudio_fx": (10, 10, 1.5), "npcstudio_gizmo": (10, 10, 1)}


def patch_bounds():
    n = 0
    folder = P("RP", "models", "entity")
    for fn in sorted(os.listdir(folder)):
        key = fn.replace(".geo.json", "")
        b = BOUNDS.get(key) or ((14, 14, 5) if key.startswith("npcstudio_custom_model") else None)
        if not b:
            continue
        path = os.path.join(folder, fn)
        d = load(path)
        for g in d["minecraft:geometry"]:
            de = g["description"]
            de["visible_bounds_width"] = max(de.get("visible_bounds_width", 0), b[0])
            de["visible_bounds_height"] = max(de.get("visible_bounds_height", 0), b[1])
            de["visible_bounds_offset"] = [0, b[2], 0]
            n += 1
        save(path, d)
    return n


def check_no_slim_left():
    left = []
    for top in ("RP", "BP"):
        for dp, _, fs in os.walk(P(top)):
            for f in fs:
                if f.endswith(".json"):
                    s = open(os.path.join(dp, f), encoding="utf-8").read()
                    if "npcstudio:slim'" in s or "npcstudio:locked'" in s:
                        left.append(os.path.join(dp, f))
    return left


def main():
    n = patch_properties()
    m = patch_models()
    patch_freepose()
    patch_procedural()
    patch_render_controllers()
    patch_bounds()
    left = check_no_slim_left()
    if left:
        raise SystemExit("still reading the old slim / locked properties: " + ", ".join(left))
    print(f"rig: {n} NPC properties, {m} models given elbows and knees, glow colours + hidden parts in the render controllers")


if __name__ == "__main__":
    main()
