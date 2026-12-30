# Full Auto list builder

Open this folder in PyCharm and run the **Full Auto** configuration. The site opens in your browser.
Needs Python 3.10+ and Flask (`pip install -r requirements.txt`).

All game content is JSON. After editing a file, just refresh the browser. Mistakes in a file
are listed at the top of the page with the file name.

**Contents:** [Files](#files) · [Unit](#unit) · [Option](#option) · [Squad upgrade](#squad-upgrade) ·
[Weapon](#weapon) · [Special rules](#special-rules) · [Platoon](#platoon) ·
[Faction](#faction) · [Current loadout](#current-loadout) · [Text formatting](#text-formatting) ·
[Common slips](#common-slips)

## Files

    special_rules.json               every special rule, by name
    factions/
      unit_template.json             example unit to copy (not loaded)
      united_states/
        faction.json                 name, menu order, army special rules
        units/*.json                 one file per unit
        platoons/*.json              one file per platoon

The file name is the unit's or platoon's id in saved lists, so renaming a file removes it from lists
that use it. Changing the `name` inside is safe.

How to read the tables below:

- **Example** is exactly what to type, including the quotes. Separate fields with commas.
- **Text** goes in quotes: `"Army Squad"`. **Numbers** do not: `5`. **Yes/no** is `true` or `false`.
- `[ ]` holds a list, and `{ }` holds named fields.
- Only fields marked **required** are needed. Leave out any others you do not use.

## Unit

One file per unit, in `factions/<faction>/units/`. Copy `unit_template.json` to start.

```json
{
  "name": "Army Squad",
  "slot": "Standard Infantry",
  "description": "The backbone of the army.",
  "models": 5,
  "details": {
    "Unit Composition": "1 Sergeant, 4 Infantrymen",
    "Unit Type": "Basic Infantry",
    "Base Size": "25mm",
    "Standard Weapon": "M4A1"
  },
  "movement": {"Advance": 6, "Run": 12},
  "points": {"Regular": 80, "Veteran": 95},
  "stats": {
    "Damage Value": ["4+", "5+"],
    "Morale Value": ["9+", "10+"]
  },
  "special_statistics": {"Guts": 2, "Luck": 1, "Initiative": 0},
  "options": [
    {"name": "One man may take a SAW", "points": 10, "limit": 1, "replaces": "M4A1"}
  ],
  "upgrades": [
    {"name": "Body Armour", "points": 3, "special_rules": ["Body Armour"]}
  ],
  "special_rules": ["Tough Fighters"],
  "weapons": [
    {"name": "M4A1", "range": 18, "shots": 2, "pen": "-", "special_rules": ["Assault"]},
    {"name": "SAW", "range": 24, "shots": 4, "pen": "-", "special_rules": ["Machine Gun"]}
  ]
}
```

<!-- fields: unit -->

| Field | Example | Meaning |
| --- | --- | --- |
| `name` **required** | `"name": "Army Squad"` | Shown as the title. |
| `slot` **required** | `"slot": "Standard Infantry"` | The type of unit, shown beside the title. Which platoons can take it is set in each [platoon](#platoon). |
| `description` | `"description": "The backbone of the army."` | Text in italics under the title. |
| `models` | `"models": 5` | How many models it starts with. Normally 1. |
| `details` | `"details": {"Base Size": "25mm"}` | Rows of label and text, in your order. `Unit Composition` and `Standard Weapon` also feed the [current loadout](#current-loadout). |
| `movement` | `"movement": {"Advance": 6, "Run": 12}` | Label and distance. A plain number is shown in inches. |
| `points` | `"points": {"Regular": 80, "Veteran": 95}` | Cost of the unit per quality. The names you use here become its qualities. For a unit without qualities, one number: `"points": 80`. |
| `stats` | `"stats": {"Damage Value": ["4+", "5+"]}` | One value per quality, in the same order as `points`. If every quality has the same value, give it once: `"stats": {"Damage Value": "8+ (Light Tank)"}`. |
| `transport` | `"transport": 6` | How many men it carries, shown below the stats as "6 men". For anything else, write text: `"transport": "6 men or 1 support team"`. Leave it out for units that carry nobody. |
| `special_statistics` | `"special_statistics": {"Guts": 2, "Luck": 1, "Initiative": 0}` | The unit's base Guts, Luck and Initiative. Any you leave out are 0. [Options](#option) can change them. |
| `options` | `"options": [{"name": "Take a SAW", "points": 10}]` | List of [options](#option). |
| `upgrades` | `"upgrades": [{"name": "Body Armour", "points": 3}]` | List of [squad upgrades](#squad-upgrade). |
| `special_rules` | `"special_rules": ["Tough Fighters"]` | List of [special rules](#special-rules). |
| `weapons` | `"weapons": [{"name": "M4A1", "range": 18}]` | List of [weapons](#weapon). One that an option or upgrade names, such as "One man may take a SAW", is shown only while someone carries it. So is the `Standard Weapon`. |

## Option

Something bought per model. Each one is a `{ }` in a unit's `options` list.

```json
{
  "name": "Replace M4A1 with M7A1 (Sig Spear)",
  "points": 4,
  "for": "Infantryman",
  "replaces": "M4A1"
}
```

<!-- fields: option -->

| Field | Example | Meaning |
| --- | --- | --- |
| `name` **required** | `"name": "One man may take a SAW"` | The text of the option. Each option in a unit needs a different name. |
| `points` | `"points": 10` | Cost of each one taken. Can differ per quality: `"points": {"Regular": 1, "Veteran": 2}`. |
| `limit` | `"limit": 1` | The most the squad may take. 1 gives a checkbox, more gives − and + buttons. Leave it out for one per model. |
| `for` | `"for": "Sergeant"` | The only kind of model that may take it, as named in `Unit Composition`. With `adds_models`, the kind that is added. |
| `replaces` | `"replaces": "M4A1"` | The weapon swapped out. Options replacing the same weapon share the squad's models. |
| `special_rules` | `"special_rules": ["Inexperienced"]` | [Rules](#special-rules) the unit gains when it is taken. They are written out under the option, and join the unit's Special Rules while it is taken. |
| `special_statistics` | `"special_statistics": {"Guts": 1}` | What it adds to the unit's Guts, Luck or Initiative, for each one taken. To subtract: `"special_statistics": {"Guts": -1}`. |
| `weapons` | `"weapons": [{"name": "TOW Launcher", "range": 48}]` | [Weapons](#weapon) shown only while this is taken. Use it when the name here does not contain the weapon's name; otherwise the unit's own `weapons` is enough. |
| `note` | `"note": "No Mixed Quality"` | Small text in brackets after the name. |
| `gear` | `"gear": "SAW"` | What the [current loadout](#current-loadout) calls it. Only needed if the site guesses wrong. |
| `adds_models` | `"adds_models": true` | Each one taken adds a model to the squad: the last kind in `Unit Composition`, or the kind in `for`, which can be a new one. |
| `requires` | `"requires": "Body Armour"` | A squad upgrade, or a special rule bought with points, that must be taken first. |
| `only_for` | `"only_for": ["Veteran"]` | The qualities that may take it. |
| `per` | `"per": "Officer"` | The last word of the limit, as in "1 per Officer". Normally "squad". |
| `choices` | `"choices": [{"name": "Guts", "points": 10}]` | Makes it a "pick from these" option, as below. |

`for` is about the kind of model, `only_for` is about its quality.

Common kinds of option:

```json
[
  {"name": "Add Infantrymen", "points": {"Regular": 16, "Veteran": 19}, "limit": 5, "adds_models": true},
  {"name": "The Sergeant may take a SAW", "points": 10, "for": "Sergeant", "replaces": "M4A1"},
  {"name": "The Lieutenant may be Inexperienced", "points": -15, "for": "Lieutenant", "special_rules": ["Inexperienced"]},
  {
    "name": "The Sergeant may take *one* of the following:",
    "limit": 1,
    "per": "Sergeant",
    "choices": [
      {"name": "Guts", "points": 10, "special_statistics": {"Guts": 1}},
      {"name": "Medic", "points": 15}
    ]
  }
]
```

With `choices`, `limit` is how many may be picked (normally 1) and the points go on each choice:

<!-- fields: choice -->

| Field | Example | Meaning |
| --- | --- | --- |
| `name` **required** | `"name": "Guts"` | The text of the choice. |
| `points` | `"points": 10` | Its cost. |
| `special_rules` | `"special_rules": ["Tough Fighters"]` | [Rules](#special-rules) the unit gains when it is picked. |
| `special_statistics` | `"special_statistics": {"Guts": 1}` | What it adds to the unit's Guts, Luck or Initiative. To subtract: `"special_statistics": {"Guts": -1}`. |
| `weapons` | `"weapons": [{"name": "TOW Launcher", "range": 48}]` | [Weapons](#weapon) shown only while this is taken. Use it when the name here does not contain the weapon's name; otherwise the unit's own `weapons` is enough. |

## Squad upgrade

Something the whole squad takes or does not. Each one is a `{ }` in a unit's `upgrades` list.

```json
{
  "name": "Body Armour",
  "points": 3,
  "special_rules": ["Body Armour"]
}
```

<!-- fields: upgrade -->

| Field | Example | Meaning |
| --- | --- | --- |
| `name` **required** | `"name": "Body Armour"` | The text of the upgrade. |
| `points` | `"points": 3` | Cost **per model**: 3 costs a squad of five 15 points. |
| `special_rules` | `"special_rules": ["Body Armour"]` | [Rules](#special-rules) the unit gains when it is taken, as for options. If the only one has the same name as the upgrade, it reads "**Body Armour** – what it does". |
| `special_statistics` | `"special_statistics": {"Guts": 1}` | What it adds to the unit's Guts, Luck or Initiative. To subtract: `"special_statistics": {"Guts": -1}`. |
| `weapons` | `"weapons": [{"name": "TOW Launcher", "range": 48}]` | [Weapons](#weapon) shown only while this is taken. Use it when the name here does not contain the weapon's name; otherwise the unit's own `weapons` is enough. |
| `note` | `"note": "Regular squads only"` | Small text in brackets after the name. |
| `only_for` | `"only_for": ["Regular"]` | The qualities that may take it. |

## Weapon

Each one is a `{ }` in a unit's `weapons` list.

```json
{"name": "SAW", "range": 24, "shots": 4, "pen": "-", "special_rules": ["Assault", "Machine Gun"]}
```

<!-- fields: weapon -->

| Field | Example | Meaning |
| --- | --- | --- |
| `name` **required** | `"name": "SAW"` | Use the same name in options, so that the loadout can find it. |
| `range` | `"range": 24` | A plain number is shown in inches. Text works too: `"range": "6-48"`. |
| `shots` | `"shots": 4` | A number, or text such as `"shots": "D6"`. |
| `pen` | `"pen": "+1"` | Always in quotes when it has a + sign. Use `"-"` for none. |
| `special_rules` | `"special_rules": ["Assault"]` | [Rules](#special-rules) shown as boxes to click. They also join the unit's Special Rules while a model carries the weapon. |

## Special rules

### Writing a rule

Every rule is written once, as a `{ }` in the list in `special_rules.json`:

```json
[
  {
    "name": "Tough Fighters",
    "text": "*Tough Fighters* roll one additional Die when making attacks in Close Combat."
  },
  {
    "name": "Blast",
    "text": "Hits every model within {x} of the target."
  }
]
```

<!-- fields: rule -->

| Field | Example | Meaning |
| --- | --- | --- |
| `name` **required** | `"name": "Blast"` | What other files call it. Use each name once. |
| `text` | `"text": "Hits every model within {x} of the target."` | What it does. `{x}` is filled in by whatever uses the rule. |
| `movement` | `"movement": {"Advance": -2, "Run": -4}` | For a weapon's rule: changes the movement of a unit carrying it, once however many it carries. |

### Using a rule

Put its name in any of these lists. Capitals do not matter.

| List | File |
| --- | --- |
| `army_special_rules` | `faction.json` |
| `platoon_special_rules` | a platoon |
| `special_rules` | a unit, or any weapon, option or upgrade in it |

An entry in one of those lists can be written in four ways:

| Entry | Result |
| --- | --- |
| `"Tough Fighters"` | The rule from `special_rules.json`. |
| `"Blast (3\")"` | The same, shown as Blast (3") with `{x}` replaced by 3". |
| `{"rule": "Tough Fighters", "points": 5}` | The same, with extra settings (below). |
| `{"name": "Lucky", "text": "Re-roll one die."}` | A one-off rule that is not in `special_rules.json`. |

In a **unit's** own `special_rules`, the last two can also have:

<!-- fields: unit_rule -->

| Field | Example | Meaning |
| --- | --- | --- |
| `points` | `"points": 5` | Makes it something the player ticks to buy, at this price for the whole unit. |
| `requires` | `"requires": "Body Armour"` | A squad upgrade, or another bought rule, that must be taken first. |
| `only_for` | `"only_for": ["Veteran"]` | The qualities that may buy it. |

## Platoon

One file per platoon, in `factions/<faction>/platoons/`. The picture is drawn from this file.

```json
{
  "name": "United States Army Platoon",
  "description": "",
  "platoon_special_rules": ["Tough Fighters"],
  "slots": [
    {"slot": "Commander", "units": ["lieutenant"], "label": "Commander (LT)", "min": 1, "max": 1, "symbol": "hq", "size": 1},
    {"slot": "Standard Infantry", "units": ["army_squad"], "min": 2, "max": 2, "symbol": "infantry", "size": 2},
    {"slot": "Armored Vehicle", "units": ["bradley_ifv"], "min": 0, "max": 2, "symbol": "mechanized", "size": 1}
  ]
}
```

<!-- fields: selector -->

| Field | Example | Meaning |
| --- | --- | --- |
| `name` **required** | `"name": "United States Army Platoon"` | Shown as the title. |
| `slots` **required** | `"slots": [{"slot": "Commander", "units": ["lieutenant"], "min": 1, "max": 1}]` | The units it allows, one `{ }` per line of the picture. |
| `description` | `"description": "A standard rifle platoon."` | Text under the title. |
| `platoon_special_rules` | `"platoon_special_rules": ["Tough Fighters"]` | List of [special rules](#special-rules). |

Each slot:

<!-- fields: slot -->

| Field | Example | Meaning |
| --- | --- | --- |
| `slot` **required** | `"slot": "Standard Infantry"` | The name of the slot. |
| `units` **required** | `"units": ["army_squad", "USMC_squad"]` | The units that can go in it, by file name (without `.json`) or by `name`. Capitals do not matter. For a slot with no units yet: `"units": []`. |
| `label` | `"label": "Commander (LT)"` | Shown instead of the `slot` text. |
| `min` | `"min": 2` | How many are mandatory. Normally 0. |
| `max` | `"max": 5` | The most allowed; those above `min` are optional. Leave it out for no limit. |
| `symbol` | `"symbol": "infantry"` | One of `infantry`, `armor`, `mechanized`, `recon`, `medic`, `transport`, `artillery`, `hq`. |
| `size` | `"size": 2` | Dots above the symbol, 0 to 5. |

## Faction

To add a faction, copy a faction folder and edit the files inside. It appears on the start page.
Its `faction.json`:

```json
{
  "name": "United States",
  "order": 1,
  "army_special_rules": ["Tough Fighters"]
}
```

<!-- fields: faction -->

| Field | Example | Meaning |
| --- | --- | --- |
| `name` **required** | `"name": "United States"` | Shown on the start page. |
| `order` | `"order": 1` | Position on the start page, lowest first. |
| `army_special_rules` | `"army_special_rules": ["Tough Fighters"]` | List of [special rules](#special-rules). |

## Current loadout

The site writes this from two of the unit's `details` and whatever the player has taken:

    "Unit Composition": "1 Sergeant, 4 Infantrymen"
    "Standard Weapon": "M4A1"

With one SAW, that gives:

    1x Sergeant – M4A1
    1x Infantryman – SAW
    3x Infantrymen – M4A1

- Write the composition as numbers and names, separated by commas or "and".
- Every model starts with the standard weapon. An option whose `replaces` matches it takes its place.
  A `1` in front, as in `"1 DShk"`, is ignored here.
- To give a weapon to only some models, say who in brackets: `"M4A1, M3E1 Carl Gustaf (one Infantryman)"`. Use `one` to `five` or a number,
  and a name from the composition. Without a number, `(Sergeant)`, every model of that kind has it.
- The site finds the weapon by looking for one of the unit's `weapons` in the option's name:
  "One man may take a SAW" gives "SAW". Failing that, it uses the special rules the option gives. Set `gear` if it guesses wrong.
- Options go to models in the order of the composition. Use `for` to choose which kind gets one.

## Text formatting

Works in descriptions, special rules, notes, details, movement, stats, and option and upgrade names.

| Type | Get |
| --- | --- |
| `*text*` or `_text_` | *italics* |
| `**text**` or `__text__` | **bold** |
| `***text***` | ***both*** |
| `~~text~~` | ~~struck out~~ |
| `\n` | new line (`\n\n` leaves a gap) |
| `\n- text` | bullet point |
| `\*` | a plain * with no formatting |

## Common slips

The site copes with these, though PyCharm may underline them in red:

- An inch mark typed directly: `"range 12" or less"`. Strictly, JSON wants `\"` there.
- A missing comma between two `{ }` blocks, or an extra one after the last item in a list.
- A number in quotes: `"points": "10"`.
- A list of one without its brackets: `"special_rules": "Assault"`.

Anything else, such as a missing comma between two fields or a missing bracket, is reported at the top
of the page with the file and line. A misspelt field name is reported too. A special rule that is not in
`special_rules.json` is not: only its name is shown, so check the spelling if a description is missing.
