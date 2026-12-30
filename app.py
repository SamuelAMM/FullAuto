"""Full Auto list builder. Run this file, then the site opens in your browser.

All game content lives in JSON files under factions/ and in special_rules.json, re-read
every time the page loads: edit a file, refresh the browser, done.
"""
import json
import re
import socket
import sys
import threading
import webbrowser
from pathlib import Path

try:
    from flask import Flask, render_template
except ImportError:
    sys.exit(
        "Flask is not installed for this Python interpreter:\n"
        f"  {sys.executable}\n"
        "Install it with:\n"
        f'  "{sys.executable}" -m pip install -r requirements.txt'
    )

import json_loose

ROOT = Path(__file__).resolve().parent
FACTIONS_DIR = ROOT / "factions"
RULES_FILE = ROOT / "special_rules.json"
HOST = "127.0.0.1"
PORT = 5000

NUMBER = (int, float, type(None))
STATISTICS = ["Guts", "Luck", "Initiative"]  # in the order shown

# Allowed fields and their types. Anything else in a file is reported on the page.
FACTION_FIELDS = {"name": str, "order": int, "army_special_rules": list}
UNIT_FIELDS = {
    "name": str, "slot": str, "description": str, "models": int,
    "details": dict, "movement": dict, "points": (*NUMBER, dict), "stats": dict,
    "options": list, "upgrades": list, "special_rules": list,
    "weapons": list, "special_statistics": dict, "transport": (int, str),
}
PLATOON_FIELDS = {
    "name": str, "description": str, "platoon_special_rules": list, "slots": list,
}
RULE_FIELDS = {"name": str, "text": str, "movement": dict}
UNIT_RULE_FIELDS = {**RULE_FIELDS, "points": (*NUMBER, dict), "requires": str, "only_for": list}
CHOICE_FIELDS = {
    "name": str, "points": (*NUMBER, dict), "special_rules": list, "special_statistics": dict,
    "weapons": list,
}
OPTION_FIELDS = {
    "name": str, "note": str, "points": (*NUMBER, dict), "limit": (int, type(None)),
    "per": str, "choices": list, "adds_models": bool, "replaces": str, "requires": str, "only_for": list,
    "special_rules": list, "gear": str, "for": str, "special_statistics": dict,
    "weapons": list,
}
UPGRADE_FIELDS = {
    "name": str, "note": str, "points": (*NUMBER, dict), "only_for": list, "special_rules": list,
    "special_statistics": dict, "weapons": list,
}
WEAPON_FIELDS = {
    "name": str, "range": (*NUMBER, str), "shots": (*NUMBER, str), "pen": (*NUMBER, str),
    "special_rules": list,
}
SLOT_FIELDS = {
    "slot": str, "units": list, "label": str, "min": int, "max": (int, type(None)),
    "symbol": str, "size": int,
}
# Which fields hold a list of objects, and what those objects look like.
ITEM_FIELDS = {
    "army_special_rules": (RULE_FIELDS, "name"),
    "platoon_special_rules": (RULE_FIELDS, "name"),
    "special_rules": (UNIT_RULE_FIELDS, "name"),
    "choices": (CHOICE_FIELDS, "name"),
    "options": (OPTION_FIELDS, "name"),
    "upgrades": (UPGRADE_FIELDS, "name"),
    "slots": (SLOT_FIELDS, "slot"),
    "weapons": (WEAPON_FIELDS, "name"),
}
RULE_LISTS = {"army_special_rules", "platoon_special_rules", "special_rules"}


def rule_key(text):
    """Lets "Heavy Weapon", "heavy_weapon" and "heavy-weapon" all match."""
    return re.sub(r"[\s_-]+", " ", text).strip().lower()


def find_rule(reference, rules):
    """Look up a shared rule: "blast", or "blast (3)" to fill in {x} with 3."""
    if rules is None:  # the rules file is broken, which is already reported
        return {"name": reference, "text": f"*{RULES_FILE.name} has an error in it: see the top of the page.*"}
    rule, value = rules.get(rule_key(reference)), None
    if not rule:
        match = re.fullmatch(r"(.+?)\s*\((.*)\)\s*", reference)
        if match:
            rule, value = rules.get(rule_key(match[1])), match[2].strip()
    if not rule:  # not every rule needs a description, so this is not a problem
        return {"name": reference}
    return {
        **rule,
        "name": f'{rule["name"]} ({value})' if value else rule["name"],
        "text": rule.get("text", "").replace("{x}", value or "X"),
    }


def as_list(value):
    """A single item where a list belongs, as in "special_rules": "Assault"."""
    if isinstance(value, str):
        return [value] if value.strip() else []
    return [value] if isinstance(value, dict) else value


def expand_rules(data, rules):
    """Replace references in every list of special rules with the rules themselves."""
    if isinstance(data, list):
        return [expand_rules(item, rules) for item in data]
    if not isinstance(data, dict):
        return data
    result = {}
    for key, value in data.items():
        if key in RULE_LISTS:
            value = as_list(value)
        if key in RULE_LISTS and isinstance(value, list):
            value = [{"rule": item} if isinstance(item, str) else item for item in value]
            result[key] = [
                {**find_rule(item["rule"], rules),
                 **{k: v for k, v in item.items() if k != "rule"}}
                if isinstance(item, dict) and isinstance(item.get("rule"), str) else item
                for item in value
            ]
        else:
            result[key] = expand_rules(value, rules)
    return result


def unquote(value, types):
    """Read "10" as 10 where a field wants a number."""
    types = types if isinstance(types, tuple) else (types,)
    if isinstance(value, str) and str not in types and int in types:
        for kind in (int, float):
            if kind in types:
                try:
                    return kind(value)
                except ValueError:
                    pass
    return value


def clean_statistics(data, where, problems):
    """{"guts": "+1"} as {"Guts": 1}."""
    result = {}
    for key, value in data.items():
        name = next((s for s in STATISTICS if s.lower() == key.strip().lower()), None)
        value = 0 if value is None else unquote(value, int)
        if not name:
            problems.append(f'{where}: "{key}" is not a special statistic. Use {", ".join(STATISTICS)}')
        elif type(value) is not int:
            problems.append(f'{where}: special statistic "{key}" needs a whole number')
        else:
            result[name] = value
    return result


def clean(data, fields, required, where, problems):
    """Return data with only valid fields, or None if it is unusable."""
    if not isinstance(data, dict):
        problems.append(f"{where}: expected an object in {{ }}")
        return None
    result = {}
    for key, value in data.items():
        value = unquote(value, fields.get(key, ()))
        if fields.get(key) is list:
            value = as_list(value)
        if key not in fields:
            problems.append(f'{where}: unknown field "{key}" was ignored')
        elif not isinstance(value, fields[key]):
            problems.append(f'{where}: "{key}" has the wrong type of value')
        elif key in ITEM_FIELDS:
            item_fields, item_required = ITEM_FIELDS[key]
            items = (
                clean(item, item_fields, [item_required], f"{where}, {key} #{i}", problems)
                for i, item in enumerate(value, 1)
            )
            result[key] = [item for item in items if item]
        elif key == "special_statistics":
            result[key] = clean_statistics(value, where, problems)
        else:
            result[key] = value
    missing = [key for key in required if not result.get(key)]
    if missing:
        problems.append(f"{where}: missing {', '.join(missing)}, so it was skipped")
        return None
    return result


def read_json(path, problems):
    where = path.relative_to(ROOT).as_posix()
    try:
        return json_loose.loads(path.read_text(encoding="utf-8-sig"))
    except json.JSONDecodeError as error:
        problems.append(f"{where}: JSON error on line {error.lineno}: {error.msg}")
    except (OSError, UnicodeDecodeError) as error:
        problems.append(f"{where}: could not be read ({error})")
    return None


def load_file(path, fields, required, problems, rules):
    data = read_json(path, problems)
    if data is None:
        return None
    where = path.relative_to(ROOT).as_posix()
    data = expand_rules(data, rules)
    return clean(data, fields, required, where, problems)


def load_folder(folder, fields, required, problems, rules):
    """Load every .json in a folder. The file name (without .json) is the id."""
    loaded = {}
    for path in sorted(folder.glob("*.json")):
        data = load_file(path, fields, required, problems, rules)
        if data:
            loaded[path.stem] = data
    return loaded


def load_rules(problems):
    """The shared special rules by name, or None if the file cannot be read."""
    data = read_json(RULES_FILE, problems)
    if data is None:
        return None
    if not isinstance(data, list):
        problems.append(f"{RULES_FILE.name}: expected a list of rules in [ ]")
        return None
    rules = {}
    for i, item in enumerate(data, 1):
        rule = clean(item, RULE_FIELDS, ["name"], f"{RULES_FILE.name}, rule #{i}", problems)
        if not rule:
            continue
        if rule_key(rule["name"]) in rules:
            problems.append(f'{RULES_FILE.name}: "{rule["name"]}" is in the file twice')
        rules[rule_key(rule["name"])] = rule
    return rules


def complete_replaces(unit):
    """Let an option's "replaces" be short: "Mk22" for the weapon "Mk22 (Barrett MRAD)"."""
    names = [weapon["name"] for weapon in unit.get("weapons", [])]
    for option in unit.get("options", []):
        short = option.get("replaces", "").strip()
        if not short or short.lower() in (name.lower() for name in names):
            continue
        pattern = re.compile(rf"(?<!\w){re.escape(short)}(?!\w)", re.IGNORECASE)
        matches = [name for name in names if pattern.search(name)]
        if len(matches) == 1:
            option["replaces"] = matches[0]


def find_units(slot, units, folder, where, problems):
    """Turn a slot's "units", given by file name or by name, into unit ids."""
    where = f'{where}: slot "{slot["slot"]}"'
    if "units" not in slot:
        problems.append(f'{where} has no "units", so nothing can go in it')
    ids = {rule_key(unit["name"]): unit_id for unit_id, unit in units.items()}
    ids.update({rule_key(unit_id): unit_id for unit_id in units})
    files = {rule_key(path.stem) for path in (folder / "units").glob("*.json")}
    found = []
    for reference in slot.get("units", []):
        key = rule_key(str(reference).removesuffix(".json"))
        if key in ids:
            found.append(ids[key])
        elif key not in files:  # a file that would not load is already reported
            problems.append(f'{where}: no unit called "{reference}"')
    return list(dict.fromkeys(found))


def load_factions():
    factions, problems = {}, []
    rules = load_rules(problems)
    for folder in sorted(p for p in FACTIONS_DIR.iterdir() if p.is_dir()):
        faction = load_file(folder / "faction.json", FACTION_FIELDS, ["name"], problems, rules)
        if not faction:
            continue
        faction["units"] = load_folder(
            folder / "units", UNIT_FIELDS, ["name", "slot"], problems, rules)
        for unit in faction["units"].values():
            base = unit.get("special_statistics", {})
            complete_replaces(unit)
            unit["special_statistics"] = {name: base.get(name, 0) for name in STATISTICS}
        faction["platoons"] = load_folder(
            folder / "platoons", PLATOON_FIELDS, ["name", "slots"], problems, rules)
        for platoon_id, platoon in faction["platoons"].items():
            where = f"factions/{folder.name}/platoons/{platoon_id}.json"
            for slot in platoon["slots"]:
                slot["units"] = find_units(slot, faction["units"], folder, where, problems)
                if slot.get("max") is not None and slot["max"] < slot.get("min", 0):
                    problems.append(f'{where}: slot "{slot["slot"]}" has max below min')
        factions[folder.name] = faction
    ordered = sorted(factions.items(), key=lambda f: (f[1].get("order", 999), f[1]["name"]))
    return [{"id": key, **faction} for key, faction in ordered], problems


# Vercel serves everything in public/ itself; elsewhere Flask serves it from there.
app = Flask(__name__, static_folder="public/static", static_url_path="/static")
# Keep the order used in the JSON files (the template filter sorts keys by default).
app.jinja_env.policies["json.dumps_kwargs"] = {"sort_keys": False}
app.config["TEMPLATES_AUTO_RELOAD"] = True
app.config["SEND_FILE_MAX_AGE_DEFAULT"] = 0


@app.get("/")
def index():
    factions, problems = load_factions()
    return render_template("index.html", data={"factions": factions, "problems": problems})


def free_port(start):
    """First port nothing is listening on, in case another project uses 5000."""
    for port in range(start, start + 20):
        with socket.socket() as probe:
            probe.settimeout(0.3)
            if probe.connect_ex((HOST, port)) != 0:
                return port
    sys.exit(f"No free port between {start} and {start + 19}.")


if __name__ == "__main__":
    port = free_port(PORT)
    url = f"http://{HOST}:{port}/"
    print(f"Full Auto is running at {url}")
    threading.Timer(0.8, webbrowser.open, [url]).start()
    app.run(host=HOST, port=port)
