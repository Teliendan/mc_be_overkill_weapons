"""Content of the Weapons Manual (make_manual.py): the weapons in tab order, the stats of each, and where every number
comes from. Texts are catalog keys (`tel_overkill.manual.*`); recipes and unlock items are read from the recipe files.
Design: docs/MANUAL.md.
"""
import json
import re
from pathlib import Path

MOD = Path(__file__).resolve().parents[1]
BP = MOD / "overkill_weapons_bp"
KEY = "tel_overkill.manual."

# Stats: (catalog key under stat.*, the values that fill its %s). ("key", "setting:<name>") = two texts, key.on and
# key.off, picked by the world setting when the manual opens.
WEAPONS = [
    {"id": "grenade", "stats": [
        ("damage_max", ["grenade_damage"]), ("blast_radius", ["grenade_range"]), ("stack", ["grenade_stack"]),
        ("breaks_blocks", "setting:tel_overkill:block_damage"), ("water_ok", [])]},
    {"id": "flamethrower", "stats": [
        ("damage_twice", ["flame_damage"]), ("burning", ["flame_burn"]), ("flame_reach", ["flame_reach"]),
        ("targets", ["flame_targets"]), ("tank", ["flame_tank"]),
        ("sets_fire", "setting:tel_overkill:flamethrower_fire"), ("water_no", [])]},
    {"id": "chainsaw", "stats": [
        ("damage_twice", ["saw_damage"]), ("targets", ["saw_targets"]), ("cuts", ["saw_cuts"]), ("tank", ["saw_tank"]),
        ("water_no", [])]},
    {"id": "fuel_can", "stats": [("fills", []), ("pouring", ["pour_seconds"])]},
    {"id": "railgun", "stats": [
        ("damage", ["rail_damage"]), ("beam_range", ["rail_range"]), ("targets", ["rail_targets"]),
        ("charge", ["rail_charge"]), ("shots", ["rail_shots"]), ("water_no", [])]},
    {"id": "charging_station", "stats": [("per_shot", ["station_shot"]), ("full_charge", ["station_full"])]},
]

# Texts whose grammar fits only these numbers ("4 bloky" but "6 bloků" in Czech) or that state the number in words
# ("twice a second"). A changed value stops the generator: reword the catalog entry in every locale, then change it here.
WORDED = {"grenade_range": 6, "flame_reach": 4, "rail_range": 64, "saw_cuts": 3, "station_full": 4,
          "flame_hits_per_second": 2, "saw_hits_per_second": 2}

# Vanilla ingredients: item id -> (texture, name key). Blocks show one flat face.
VANILLA = {
    "minecraft:gunpowder": ("textures/items/gunpowder", "item.gunpowder.name"),
    "minecraft:copper_nugget": ("textures/items/copper_nugget", "item.copper_nugget.name"),
    "minecraft:copper_ingot": ("textures/items/copper_ingot", "item.copper_ingot.name"),
    "minecraft:blaze_powder": ("textures/items/blaze_powder", "item.blaze_powder.name"),
    "minecraft:blaze_rod": ("textures/items/blaze_rod", "item.blaze_rod.name"),
    "minecraft:iron_ingot": ("textures/items/iron_ingot", "item.iron_ingot.name"),
    "minecraft:iron_chain": ("textures/items/chain", "tile.iron_chain.name"),
    "minecraft:flint_and_steel": ("textures/items/flint_and_steel", "item.flint_and_steel.name"),
    "minecraft:lightning_rod": ("textures/blocks/lightning_rod", "tile.lightning_rod.name"),
    "minecraft:spyglass": ("textures/items/spyglass", "item.spyglass.name"),
    "minecraft:diamond": ("textures/items/diamond", "item.diamond.name"),
    "minecraft:gold_ingot": ("textures/items/gold_ingot", "item.gold_ingot.name"),
    "minecraft:redstone_block": ("textures/blocks/redstone_block", "tile.redstone_block.name"),
    "minecraft:copper_block": ("textures/blocks/copper_block", "tile.copper_block.name"),
    "minecraft:amethyst_block": ("textures/blocks/amethyst_block", "tile.amethyst_block.name"),
}


def _json(rel):
    return json.loads((BP / rel).read_text(encoding="utf-8"))


def _const(script, name):
    text = (BP / "scripts" / script).read_text(encoding="utf-8")
    return float(re.search(r"^(?:export )?const {} = ([\d.]+);".format(name), text, re.M).group(1))


def _component(item, name):
    return _json("items/{}.json".format(item))["minecraft:item"]["components"][name]


def read_values():
    """Every number of the manual, from the pack files; a whole number as int."""
    tank = lambda item: _component(item, "minecraft:durability")["max_durability"]
    blast = _const("main.js", "DAMAGE_RANGE")
    shots = tank("railgun")
    v = {
        "grenade_damage": 7 * blast + 1,   # main.js damageEntity at the centre of the blast
        "grenade_range": blast, "grenade_stack": _component("grenade", "minecraft:max_stack_size"),
        "flame_damage": _const("flame_rules.js", "DAMAGE"), "flame_burn": _const("flame_rules.js", "BURN_SECONDS"),
        "flame_reach": _const("flame_rules.js", "MAX_RANGE"), "flame_targets": _const("flame_rules.js", "QUERY_CAP"),
        "flame_tank": tank("flamethrower") / 20,
        "flame_hits_per_second": 20 / (_const("flame_rules.js", "PULSE_TICKS") * _const("flame_rules.js", "DAMAGE_EVERY")),
        "saw_damage": _const("saw_rules.js", "DAMAGE"), "saw_targets": _const("saw_rules.js", "QUERY_CAP"),
        "saw_cuts": 20 // _const("saw_rules.js", "CUT_TICKS"), "saw_tank": tank("chainsaw") / 20,
        "saw_hits_per_second": 20 / (_const("saw_rules.js", "PULSE_TICKS") * _const("saw_rules.js", "MOB_EVERY")),
        "pour_seconds": tank("fuel_can") / _const("fuel_rules.js", "POUR_PER_TICK") / 20,
        "rail_damage": _const("rail_rules.js", "DAMAGE"), "rail_range": _const("rail_rules.js", "RANGE"),
        "rail_targets": _const("rail_rules.js", "TARGET_CAP"), "rail_charge": _const("rail_rules.js", "CHARGE_TICKS") / 20,
        "rail_shots": shots, "station_shot": _const("station_rules.js", "TICKS_PER_SHOT") / 20,
        "station_full": shots * _const("station_rules.js", "TICKS_PER_SHOT") / 20 / 60,
    }
    for name, value in v.items():
        assert value == int(value), "{} is {}: the manual shows whole numbers only".format(name, value)
        v[name] = int(value)
    for name, value in WORDED.items():
        assert v[name] == value, "{} is now {}: reword its texts, then WORDED (manual_spec.py)".format(name, v[name])
    return v


def recipe(weapon):
    """{grid: 9 item ids or None row by row, ingredients: [(count, id)] in grid order, unlock: [ids]}."""
    data = _json("recipes/{}.json".format(weapon))["minecraft:recipe_shaped"]
    assert data["result"] == {"item": "tel_overkill:" + weapon, "count": 1}, weapon
    grid = []
    for r in range(3):
        row = (data["pattern"][r] if r < len(data["pattern"]) else "").ljust(3)
        grid += [data["key"][ch]["item"] if ch != " " else None for ch in row]
    used = [i for i in grid if i]
    return {"grid": grid, "ingredients": [(used.count(i), i) for i in dict.fromkeys(used)],
            "unlock": [u["item"] for u in data["unlock"]]}


def item_key(item):
    if item in VANILLA:
        return VANILLA[item][1]
    return "tile.{}.name".format(item) if item == "tel_overkill:charging_station" else "item." + item
