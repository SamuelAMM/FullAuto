/* Points and legality. Nothing here touches the page.

   list    { id, name, faction, platoons: [{ id, selector, units: [entry] }] }
           (`selector` is the id of one of the faction's platoons)
   entry   { id, unit, quality, options: { name: count },
             choices: { option: [choice] }, upgrades: [name], rules: [name] } */
const Rules = (() => {
  const number = (value) => Number(value) || 0;
  const isTiered = (points) => points !== null && typeof points === "object";
  const qualities = (unit) => (isTiered(unit.points) ? Object.keys(unit.points) : []);
  const cost = (points, quality) => number(isTiered(points) ? points[quality] : points);
  const sum = (items, value) => items.reduce((total, item) => total + value(item), 0);

  function newEntry(id, unitId, unit) {
    return { id, unit: unitId, quality: qualities(unit)[0] ?? "", options: {}, choices: {}, upgrades: [], rules: [] };
  }

  const taken = (entry, option) => entry.options[option.name] ?? 0;

  function models(unit, entry) {
    return (unit.models ?? 1)
      + sum((unit.options ?? []).filter((o) => o.adds_models), (o) => taken(entry, o));
  }

  /* The kinds of model in the squad: "1 Sergeant, 4 Infantrymen" as [{ name, listed, count }].
     `listed` is the number the name was written for; `count` includes added models. */
  function kinds(unit, entry) {
    const size = unit.models ?? 1;
    const groups = composition(unit) ?? [{ listed: size, name: size === 1 ? unit.name : "Models" }];
    const all = groups.map((group) => ({ ...group, count: group.listed }));
    for (const option of (unit.options ?? []).filter((o) => o.adds_models)) {
      let kind = option.for ? all.find((k) => isKind(k.name, option.for)) : all.at(-1);
      // A kind that is not in the starting squad.
      if (!kind) all.push(kind = { name: singular(option.for.trim()), listed: 1, count: 0 });
      kind.count += taken(entry, option);
    }
    return all;
  }

  /* Does the kind of model named in an option's `for` exist? */
  const hasKind = (unit, entry, name) => kinds(unit, entry).some((kind) => isKind(kind.name, name));

  /* Can the squad never have more than one of this option? Then it is a checkbox. */
  function isSingle(unit, entry, option) {
    if (option.limit === 1) return true;
    if (!option.for || option.adds_models) return false;
    const grows = (unit.options ?? []).some((o) => o.adds_models
      && isKind(o.for || kinds(unit, entry).at(-1).name, option.for));
    return !grows && eligible(unit, entry, option) === 1;
  }

  /* How many models an option is open to: all, or only the kind named in `for`. */
  const eligible = (unit, entry, option) => (option.for
    ? sum(kinds(unit, entry).filter((kind) => isKind(kind.name, option.for)), (kind) => kind.count)
    : models(unit, entry));

  /* Can this option or upgrade be used by this entry at all? */
  function available(choice, entry) {
    if (choice.only_for && !choice.only_for.includes(entry.quality)) return false;
    return !choice.requires || entry.upgrades.includes(choice.requires)
      || entry.rules.includes(choice.requires);
  }

  /* Options with a "choices" list: pick one of several, or up to `limit` of them. */
  const picked = (entry, option) => entry.choices[option.name] ?? [];

  /* Take or drop one choice. When full, a new pick pushes out the oldest. */
  function pick(entry, option, name) {
    const names = picked(entry, option);
    entry.choices[option.name] = names.includes(name)
      ? names.filter((n) => n !== name)
      : [...names, name].slice(-(option.limit ?? 1));
  }

  /* A special rule with points has to be bought; the others always apply. */
  const isBought = (rule) => rule.points !== undefined && rule.points !== null;

  /* The most of an option this entry may take right now. */
  function optionMax(unit, entry, option) {
    if (!available(option, entry)) return 0;
    let max = option.limit ?? Infinity;
    if (!option.adds_models) {
      // Each model has one of the weapon to swap, so options replacing it share the models.
      const rivals = option.replaces
        ? unit.options.filter((o) => o !== option && o.replaces === option.replaces)
        : [];
      const sameKind = rivals.filter((o) => option.for && isKind(o.for, option.for));
      // One kind can never use up more models than it has, even just after some were removed.
      const used = sum(rivals.filter((o) => !o.for), (o) => taken(entry, o))
        + sum(kinds(unit, entry), (kind) => Math.min(kind.count,
          sum(rivals.filter((o) => isKind(kind.name, o.for)), (o) => taken(entry, o))));
      // Only some models may have the weapon to swap.
      const weapon = standardWeapons(unit).find((w) => w.name.toLowerCase() === option.replaces?.toLowerCase());
      const holders = weapon?.kind ? sum(kinds(unit, entry), (kind) =>
        (isKind(kind.name, weapon.kind) ? Math.min(kind.count, weapon.count) : 0)) : models(unit, entry);
      max = Math.min(max,
        holders - used,
        eligible(unit, entry, option) - sum(sameKind, (o) => taken(entry, o)));
    }
    return Math.max(0, max);
  }

  /* Drop anything an entry may no longer have, e.g. after its quality changed. */
  function tidy(unit, entry) {
    // Lists saved by older versions have no rules or choices.
    entry.rules ??= [];
    entry.choices ??= {};
    const tiers = qualities(unit);
    if (!tiers.includes(entry.quality)) entry.quality = tiers[0] ?? "";
    entry.upgrades = (unit.upgrades ?? [])
      .filter((u) => entry.upgrades.includes(u.name) && available(u, entry))
      .map((u) => u.name);
    entry.rules = (unit.special_rules ?? [])
      .filter((r) => isBought(r) && entry.rules.includes(r.name) && available(r, entry))
      .map((r) => r.name);
    const choices = {};
    for (const option of (unit.options ?? []).filter((o) => o.choices && available(o, entry))) {
      const names = picked(entry, option)
        .filter((name) => option.choices.some((c) => c.name === name))
        .slice(0, option.limit ?? 1);
      if (names.length) choices[option.name] = names;
    }
    entry.choices = choices;
    const names = (unit.options ?? []).filter((o) => !o.choices).map((o) => o.name);
    for (const name of Object.keys(entry.options)) {
      if (!names.includes(name)) delete entry.options[name];
    }
    // Extra models first, because the other limits depend on squad size.
    const ordered = [...(unit.options ?? [])].sort((a, b) => !!b.adds_models - !!a.adds_models);
    for (const option of ordered) {
      const count = Math.min(taken(entry, option), optionMax(unit, entry, option));
      if (count > 0) entry.options[option.name] = count;
      else delete entry.options[option.name];
    }
  }

  function entryPoints(unit, entry) {
    if (!unit) return 0;
    const upgrades = (unit.upgrades ?? []).filter((u) => entry.upgrades.includes(u.name));
    const rules = (unit.special_rules ?? []).filter((r) => entry.rules.includes(r.name));
    const choices = (unit.options ?? []).flatMap((o) =>
      (o.choices ?? []).filter((c) => picked(entry, o).includes(c.name)));
    return cost(unit.points, entry.quality)
      + sum([...rules, ...choices], (item) => cost(item.points, entry.quality))
      + sum(unit.options ?? [], (o) => taken(entry, o) * cost(o.points, entry.quality))
      + models(unit, entry) * sum(upgrades, (u) => cost(u.points, entry.quality));
  }

  /* The "Unit Composition" detail as [{ listed, name }], or null if it cannot be read. */
  function composition(unit) {
    const parts = String(unit.details?.["Unit Composition"] ?? "").trim()
      .split(/\s*(?:[,;&+]|\band\b)+\s*(?=\d)/i)
      .map((part) => part.match(/^(\d+)\s*x?\s+(.+?)\.?$/i));
    return parts.every(Boolean) ? parts.map(([, count, name]) => ({ listed: Number(count), name })) : null;
  }

  const singular = (name) => name.replace(/men$/i, "man").replace(/ies$/, "y")
    .replace(/(ch|sh|x)es$/, "$1").replace(/([^s])s$/, "$1");
  const plural = (name) => (/man$/.test(name) ? name.replace(/man$/, "men")
    : /[^aeiou]y$/.test(name) ? name.replace(/y$/, "ies") : /(ch|sh|x|s)$/.test(name) ? `${name}es` : `${name}s`);

  /* "Infantrymen", "infantryman": the same kind of model. */
  const isKind = (name, other) => !!name && !!other
    && singular(name.trim()).toLowerCase() === singular(other.trim()).toLowerCase();

  /* What the models start with, from the "Standard Weapon" detail, as [{ name, kind, count }].
     Every model has it, unless it ends in who does: "M3E1 Carl Gustaf (one Infantryman)". */
  const standardWeapons = (unit) => Object.entries(unit.details ?? {})
    .filter(([label]) => /^standard weapons?$/i.test(label.trim()))
    .flatMap(([, value]) => String(value ?? "").split(/\s*(?:[,;&+]|\band\b)+\s*/i))
    // "1 DShk" is the weapon "DShk".
    .map((name) => name.trim().replace(/^1\s*x?\s+/i, "")).filter((name) => /\w/.test(name))
    .map((text) => {
      const [, name, amount, kind] = text.match(/^(.+?)\s*\((?:(\d+|one|two|three|four|five)\s+)?([^()]+)\)$/i) ?? [];
      if (!(composition(unit) ?? []).some((group) => isKind(group.name, kind))) return { name: text, count: Infinity };
      const word = ["one", "two", "three", "four", "five"].indexOf(amount?.toLowerCase()) + 1;
      return { name, kind, count: amount ? word || Number(amount) : Infinity };
    });

  /* Does a model start with this weapon? `index` is its place among the models of its kind. */
  const startsWith = (weapon, kindName, index) =>
    !weapon.kind || (isKind(kindName, weapon.kind) && index < weapon.count);

  /* The unit's weapons that an option's name mentions, apart from the one replaced. */
  function weaponsIn(unit, option) {
    let text = option.name;
    const found = [];
    // Longest first, so that "M4" is not found inside "M4 Carbine".
    const names = (unit.weapons ?? []).map((w) => w.name).sort((a, b) => b.length - a.length);
    for (const name of names) {
      const pattern = new RegExp(`(?<!\\w)${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\w)`, "i");
      const at = text.search(pattern);
      if (at < 0) continue;
      text = text.replace(pattern, (match) => " ".repeat(match.length));
      if (name.toLowerCase() !== option.replaces?.toLowerCase()) found.push({ name, at });
    }
    return found.sort((x, y) => x.at - y.at).map((f) => f.name);
  }

  /* What something does to the special statistics, as "+1 Guts, \u22121 Luck". */
  const statChanges = (item) => Object.entries(item.special_statistics ?? {}).filter(([, by]) => by)
    .map(([name, by]) => `${by < 0 ? "\u2212" : "+"}${Math.abs(by)} ${name}`).join(", ");

  /* What an option puts in a model's hands: the weapons in its name. Failing that, the special
     rules or statistics it gives, or the words after "with" or "take a". */
  function gear(unit, option) {
    if (option.gear) return [option.gear];
    const weapons = weaponsIn(unit, option);
    if (weapons.length) return weapons;
    if (option.weapons?.length) return option.weapons.map((weapon) => weapon.name);
    if (option.special_rules?.length) return option.special_rules.map((rule) => rule.name);
    if (statChanges(option)) return [statChanges(option)];
    return [option.name.match(/\b(?:replace\b.*?\bwith|(?:may|can|must) (?:take|have|carry)) (?:an? |the )?(.+)$/i)?.[1]
      ?? option.name];
  }

  /* Everything the unit has taken, as [{ item, count }]. */
  const bought = (unit, entry) => [
    ...(unit.options ?? []).map((item) => ({ item, count: item.choices ? picked(entry, item).length : taken(entry, item) })),
    ...(unit.options ?? []).flatMap((o) => (o.choices ?? []).filter((c) => picked(entry, o).includes(c.name)))
      .map((item) => ({ item, count: 1 })),
    ...(unit.upgrades ?? []).filter((u) => entry.upgrades.includes(u.name)).map((item) => ({ item, count: 1 })),
  ].filter(({ count }) => count > 0);

  /* The weapon profiles in use: the unit's own, then those added by what it has taken.
     One of its own is left out only if it has to be bought and was not, or was swapped away. */
  function weapons(unit, entry) {
    const lower = (list) => new Set(list.map((name) => name.toLowerCase()));
    const taken = bought(unit, entry).map(({ item }) => item);
    const carried = lower([...squad(unit, entry).flatMap((person) => person.gear),
      ...taken.flatMap((item) => weaponsIn(unit, item))]);
    const optional = lower([...standardWeapons(unit).map((w) => w.name),
      ...(unit.options ?? []).filter((o) => !o.adds_models)
        .flatMap((o) => [o, ...(o.choices ?? [])]).flatMap((item) => gear(unit, item)),
      ...(unit.upgrades ?? []).flatMap((u) => weaponsIn(unit, u))]);
    const own = (unit.weapons ?? []).filter(({ name }) =>
      !optional.has(name.toLowerCase()) || carried.has(name.toLowerCase()));
    const all = [...own, ...taken.flatMap((item) => item.weapons ?? [])];
    return all.filter((weapon, i) => all.findIndex((w) => w.name === weapon.name) === i);
  }

  /* Special statistics as [name, number]: the unit's own, changed by what it has taken. */
  const statistics = (unit, entry) => Object.entries(unit.special_statistics ?? {}).map(([name, base]) =>
    [name, Math.max(0, base + sum(bought(unit, entry), ({ item, count }) => count * (item.special_statistics?.[name] ?? 0)))]);

  /* Special rules the unit gains from what it has taken, then those of the weapons it carries. */
  function addedRules(unit, entry) {
    const names = (unit.special_rules ?? [])
      .filter((r) => !isBought(r) || entry.rules.includes(r.name)).map((r) => r.name);
    const added = bought(unit, entry).flatMap(({ item }) => item.special_rules ?? []).filter((rule) => {
      const isNew = !names.includes(rule.name);
      names.push(rule.name);
      return isNew;
    });

    const fromWeapons = [];
    for (const weapon of weapons(unit, entry)) {
      for (const rule of (weapon.special_rules ?? []).filter((r) => !names.includes(r.name))) {
        names.push(rule.name);
        fromWeapons.push(rule);
      }
    }
    return [...added, ...fromWeapons];
  }

  /* Every model with what it carries: [{ group, gear: [name] }].
     Options go to models in the order of the unit composition. */
  function squad(unit, entry) {
    const people = kinds(unit, entry).flatMap((group) =>
      Array.from({ length: group.count }, (_, i) => ({
        group, replaced: [],
        gear: standardWeapons(unit).filter((w) => startsWith(w, group.name, i)).map((w) => w.name),
      })));

    const give = (option, count, names) => {
      const isNamed = (person) => isKind(person.group.name, option.per);
      const has = (person) => person.gear.some((name) => name.toLowerCase() === option.replaces?.toLowerCase());
      people.filter((p) => !option.for || isKind(p.group.name, option.for))
        .filter((p) => !option.replaces || !p.replaced.includes(option.replaces))
        .sort((a, b) => isNamed(b) - isNamed(a) || has(b) - has(a))
        .slice(0, count)
        .forEach((person) => {
          const old = option.replaces
            ? person.gear.findIndex((name) => name.toLowerCase() === option.replaces.toLowerCase()) : -1;
          if (old >= 0) person.gear.splice(old, 1, ...names);
          else person.gear.push(...names);
          if (option.replaces) person.replaced.push(option.replaces);
        });
    };
    // Options for one kind of model go first, so that the others cannot use those models up.
    const ordered = [...(unit.options ?? [])].sort((a, b) => !!b.for - !!a.for);
    for (const option of ordered) {
      if (option.choices) {
        if (picked(entry, option).length) {
          give(option, 1, option.choices.filter((c) => picked(entry, option).includes(c.name))
            .flatMap((c) => (c.gear || c.weapons?.length || weaponsIn(unit, c).length ? gear(unit, c) : [c.name])));
        }
      } else if (!option.adds_models) give(option, taken(entry, option), gear(unit, option));
    }

    return people;
  }

  /* [name, printed value, value now] for each kind of movement. A rule on a weapon that
     is carried can change it, once per rule however many of the weapons there are. */
  function movement(unit, entry) {
    const rules = weapons(unit, entry).flatMap((w) => w.special_rules ?? []).filter((r) => r.movement);
    const changes = [...new Map(rules.map((r) => [r.name, r])).values()].flatMap((r) => Object.entries(r.movement));
    return Object.entries(unit.movement ?? {}).map(([name, value]) => {
      const text = String(value ?? "").trim();
      const change = changes.filter(([key]) => key.toLowerCase() === name.toLowerCase())
        .reduce((sum, [, by]) => sum + (Number(by) || 0), 0);
      return [name, value, change && /^\d+(\.\d+)?$/.test(text) ? Math.max(0, Number(text) + change) : value];
    });
  }

  /* The squad as it stands, a line per kind of model: "1x Sergeant \u2013 Sig Spear, Body Armour". */
  function loadout(unit, entry) {
    const lines = [];
    for (const person of squad(unit, entry)) {
      const same = lines.find((l) => l.group === person.group && l.gear.join("\n") === person.gear.join("\n"));
      if (same) same.count += 1;
      else lines.push({ group: person.group, gear: person.gear, count: 1 });
    }
    const upgrades = (unit.upgrades ?? []).map((u) => u.name).filter((name) => entry.upgrades.includes(name));
    return lines.map(({ group, gear: items, count }) => {
      const name = count === 1 && group.listed > 1 ? singular(group.name)
        : count > 1 && group.listed === 1 ? plural(group.name) : group.name;
      const all = [...items, ...upgrades];
      return `${count}x ${name}${all.length ? ` \u2013 ${all.join(", ")}` : ""}`;
    });
  }

  const platoonPoints = (faction, platoon) =>
    sum(platoon.units, (entry) => entryPoints(faction.units[entry.unit], entry));
  const listPoints = (faction, list) => sum(list.platoons, (p) => platoonPoints(faction, p));

  const allows = (slot, unitId) => (slot.units ?? []).includes(unitId);

  /* Which slot each unit of a platoon takes, as a Map of entry -> slot. A unit that several
     slots allow takes one that still needs units, then one with room, then the first. */
  function assign(faction, platoon) {
    const slots = faction.platoons[platoon.selector]?.slots ?? [];
    const taken = new Map();
    const count = (slot) => [...taken.values()].filter((s) => s === slot).length;
    for (const entry of platoon.units) {
      const allowed = slots.filter((slot) => faction.units[entry.unit] && allows(slot, entry.unit));
      const slot = allowed.find((s) => count(s) < (s.min ?? 0))
        ?? allowed.find((s) => count(s) < (s.max ?? Infinity)) ?? allowed[0];
      if (slot) taken.set(entry, slot);
    }
    return taken;
  }

  const filled = (faction, platoon, slot) =>
    [...assign(faction, platoon).values()].filter((s) => s === slot).length;

  /* The entries for which a platoon has no space: those after the first `max` of a slot. */
  function surplus(faction, platoon) {
    const assigned = [...assign(faction, platoon)];
    return new Set(assigned.filter(([, slot], i) =>
      assigned.slice(0, i).filter(([, other]) => other === slot).length >= (slot.max ?? Infinity))
      .map(([entry]) => entry));
  }

  /* Is there room in a platoon for one more of this unit? */
  const hasRoom = (faction, platoon, unitId) => (faction.platoons[platoon.selector]?.slots ?? [])
    .some((slot) => allows(slot, unitId) && filled(faction, platoon, slot) < (slot.max ?? Infinity));

  const slotLabel = (slot) => slot.label || slot.slot;

  function platoonProblems(faction, platoon) {
    const selector = faction.platoons[platoon.selector];
    if (!selector) return ["This platoon no longer exists."];
    const problems = [];
    for (const slot of selector.slots) {
      const count = filled(faction, platoon, slot);
      const min = slot.min ?? 0;
      if (count < min) problems.push(`Needs ${min - count} more ${slotLabel(slot)}.`);
      if (count > (slot.max ?? Infinity)) {
        problems.push(`Has ${count - slot.max} too many ${slotLabel(slot)}.`);
      }
    }
    for (const entry of platoon.units) {
      const unit = faction.units[entry.unit];
      if (!unit) problems.push(`Unit "${entry.unit}" no longer exists.`);
      else if (!selector.slots.some((s) => allows(s, entry.unit))) {
        problems.push(`${unit.name} is not allowed in this platoon.`);
      }
    }
    return problems;
  }

  function listProblems(faction, list) {
    if (!list.platoons.length) return ["Add at least one platoon."];
    return list.platoons.flatMap((platoon, i) =>
      platoonProblems(faction, platoon).map((text) => {
        const name = faction.platoons[platoon.selector]?.name ?? platoon.selector;
        return `${list.platoons.length > 1 ? `${i + 1}. ` : ""}${name}: ${text}`;
      }));
  }

  return {
    number, isTiered, qualities, cost, newEntry, taken, picked, pick, isBought, models, hasKind, isSingle, singular, available, optionMax, tidy,
    entryPoints, statChanges, statistics, addedRules, weapons, movement, loadout, platoonPoints, listPoints, allows, assign, filled, surplus, hasRoom, slotLabel, platoonProblems, listProblems,
  };
})();
